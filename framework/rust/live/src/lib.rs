//! A trusted build selects each screen and its lazy children. Deliver the same
//! application from static files, a live socket, or both.
mod wire;
pub use wire::changes;

use bytes::Bytes;
use flate2::{Compression, write::GzEncoder};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};
use std::io::Write;

pub const BOOTSTRAP: &str = concat!(
    include_str!("../browser/boot.js"),
    include_str!("../browser/binary.js"),
    include_str!("../browser/socket.js")
);
const HYBRID: &str = concat!(
    include_str!("../browser/boot.js"),
    include_str!("../browser/http.js"),
    include_str!("../browser/hybrid.js"),
    include_str!("../browser/socket.js")
);
const STATIC: &str = concat!(
    include_str!("../browser/boot.js"),
    include_str!("../browser/http.js"),
    include_str!("../browser/static.js")
);

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Mode {
    /// The socket carries both JSON messages and compressed module bytes.
    WebSocket,
    /// The socket carries JSON. HTTP carries fingerprinted modules.
    Hybrid,
    /// The document declares its screen and child graph. No server session.
    Static,
}

pub struct Asset {
    pub mime: &'static str,
    pub body: Bytes,
    pub gzip: Bytes,
}

impl Asset {
    fn new(name: Name, data: &[u8], gzip: Bytes) -> Self {
        Self {
            mime: if name.ends_with(".wasm") {
                "application/wasm"
            } else {
                "text/javascript"
            },
            body: Bytes::copy_from_slice(data),
            gzip,
        }
    }
}

fn fingerprint(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

const RUNTIME: &[(&str, &str)] = &[
    ("core.js", include_str!("../browser/core.js")),
    ("session.js", include_str!("../browser/session.js")),
];
const STORE: (Name, &str) = ("store.js", include_str!("../browser/store.js"));
const DOM: (Name, &str) = ("dom.js", include_str!("../browser/dom.js"));
const PLUGINS: &[(Name, &str)] = &[
    STORE,
    DOM,
    (
        "events.js",
        concat!(
            include_str!("../browser/bindings.js"),
            include_str!("../browser/events.js")
        ),
    ),
    ("router.js", include_str!("../browser/router.js")),
];
const STATIC_PLUGINS: &[(Name, &str)] = &[
    STORE,
    DOM,
    (
        "events.js",
        concat!(
            include_str!("../browser/bindings.js"),
            include_str!("../browser/static-events.js")
        ),
    ),
];

impl Mode {
    fn plugins(self) -> &'static [(Name, &'static str)] {
        match self {
            Self::Static => STATIC_PLUGINS,
            Self::Hybrid | Self::WebSocket => PLUGINS,
        }
    }
}

const MODULES: Name = "modules.js";

/// Each edge in the application tree is allowlisted by the server.
/// The browser asks for a logical child name, never a filename.
#[derive(Clone, Copy, Debug)]
pub struct Child {
    pub parent: Name,
    pub name: Name,
    pub app: Name,
    pub view: Option<Name>,
    pub plugins: &'static [Name],
}

pub fn gzip(data: &[u8]) -> Bytes {
    let mut encoder = GzEncoder::new(Vec::new(), Compression::best());
    encoder.write_all(data).expect("in-memory gzip");
    encoder.finish().expect("in-memory gzip").into()
}

type Name = &'static str;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub struct Screen {
    pub app: Name,
    pub view: Name,
    pub plugins: &'static [Name],
}

impl Screen {
    pub fn descriptor(self) -> Value {
        self.describe(Mode::WebSocket, false)
    }

    fn describe(self, mode: Mode, lazy: bool) -> Value {
        let plugins = mode
            .plugins()
            .iter()
            .map(|(name, _)| *name)
            .collect::<Vec<_>>();
        let local = self
            .plugins
            .iter()
            .copied()
            .chain(lazy.then_some(MODULES))
            .collect::<Vec<_>>();
        json!({"app":self.app,"view":self.view,"plugins":plugins,"local":local})
    }

    fn files(self) -> impl Iterator<Item = Name> {
        RUNTIME
            .iter()
            .chain(PLUGINS)
            .map(|(name, _)| *name)
            .chain([self.app, self.view])
            .chain(self.plugins.iter().copied())
    }
}

/// One immutable build per application. Generate the pins once at startup.
/// Only trusted build artifacts belong here, never database or URL values.
pub struct Catalog {
    mode: Mode,
    http: BTreeMap<String, Asset>,
    entry: String,
    files: BTreeMap<Name, Bytes>,
    children: &'static [Child],
    manifest: String,
    pub build: String,
}

impl Catalog {
    pub fn new(files: &[(Name, &[u8])]) -> Self {
        Self::with_children(files, &[])
    }

    pub fn with_children(files: &[(Name, &[u8])], children: &'static [Child]) -> Self {
        Self::for_mode(Mode::WebSocket, files, children)
    }

    pub fn for_mode(mode: Mode, files: &[(Name, &[u8])], children: &'static [Child]) -> Self {
        let mut assets = BTreeMap::new();
        let mut http = BTreeMap::new();
        let mut pins = BTreeMap::new();
        for (name, data) in RUNTIME
            .iter()
            .chain(mode.plugins())
            .map(|(name, code)| (*name, code.as_bytes()))
            .chain(
                (!children.is_empty())
                    .then_some((MODULES, include_str!("../browser/modules.js").as_bytes())),
            )
            .chain(files.iter().copied())
        {
            assert!(
                name.bytes()
                    .all(|c| c.is_ascii_alphanumeric() || b"-_.".contains(&c))
            );
            assert!(name.ends_with(".js") || name.ends_with(".wasm"));
            let compressed = gzip(data);
            let hash = if mode == Mode::WebSocket {
                fingerprint(&compressed)
            } else {
                let hash = fingerprint(data);
                http.insert(
                    format!("{hash}-{name}"),
                    Asset::new(name, data, compressed.clone()),
                );
                hash
            };
            pins.insert(name, hash);
            assert!(
                assets.insert(name, compressed).is_none(),
                "duplicate asset {name}"
            );
        }
        let mut edges = BTreeSet::new();
        for child in children {
            assert!(
                !child.name.is_empty()
                    && child
                        .name
                        .bytes()
                        .all(|c| c.is_ascii_alphanumeric() || b"-_".contains(&c))
            );
            assert!(edges.insert((child.parent, child.name)), "duplicate child");
            if let Some(view) = child.view {
                assert!(
                    view.ends_with(".wasm") && assets.contains_key(view),
                    "unknown child view {view}"
                );
            }
            for file in [child.parent, child.app].iter().chain(child.plugins) {
                assert!(
                    file.ends_with(".js") && assets.contains_key(file),
                    "unknown child dependency {file}"
                );
            }
        }
        let boot = match mode {
            Mode::WebSocket => BOOTSTRAP,
            Mode::Hybrid => HYBRID,
            Mode::Static => STATIC,
        };
        let entry = if mode == Mode::WebSocket {
            "/live.js".to_string()
        } else {
            let file = format!("{}-boot.js", fingerprint(boot.as_bytes()));
            http.insert(
                file.clone(),
                Asset::new("boot.js", boot.as_bytes(), gzip(boot.as_bytes())),
            );
            file
        };
        let manifest = serde_json::to_string(&pins).unwrap();
        let build = format!(
            "{:x}",
            Sha256::new()
                .chain_update(boot)
                .chain_update(&manifest)
                .chain_update(format!("{children:?}"))
                .finalize()
        );
        Self {
            mode,
            http,
            entry,
            files: assets,
            children,
            manifest,
            build,
        }
    }

    /// Embed the very same model that produced the server HTML. The digest
    /// above the JSON is calculated before escaping the script element.
    pub fn scripts(&self, model: &Value) -> String {
        assert_ne!(
            self.mode,
            Mode::Static,
            "use static_scripts for a static page"
        );
        self.tags(model, "/pavlus-assets/")
    }

    /// Serve only exact fingerprinted filenames, or export the raw bodies to disk.
    pub fn http_assets(&self) -> &BTreeMap<String, Asset> {
        &self.http
    }

    fn has_children(&self, screen: Screen) -> bool {
        self.children.iter().any(|c| c.parent == screen.app)
    }

    /// A static page resolves children from the build graph locally.
    pub fn static_scripts(&self, screen: Screen, model: &Value) -> String {
        assert_eq!(self.mode, Mode::Static);
        let descriptor = screen.describe(self.mode, self.has_children(screen));
        for name in [screen.app, screen.view].iter().chain(screen.plugins) {
            assert!(
                self.files.contains_key(name),
                "unknown static dependency {name}"
            );
        }
        let mut children = json!({});
        for c in self.children {
            children[c.parent][c.name] = json!({"app":c.app,"view":c.view,"plugins":c.plugins});
        }
        self.tags(
            &json!({"screen":descriptor, "children":children, "state":model}),
            "./pavlus-assets/",
        )
    }

    fn tags(&self, model: &Value, base: &str) -> String {
        let src = if self.mode == Mode::WebSocket {
            self.entry.clone()
        } else {
            format!("{base}{}", self.entry)
        };
        let bootstrap = if self.mode == Mode::Static {
            // The pre-rendered document remains usable from a local file.
            format!(
                r#"<script type="module">if (location.protocol !== "file:") await import("{src}")</script>"#
            )
        } else {
            format!(r#"<script type="module" src="{src}"></script>"#)
        };
        let data = model.to_string();
        let snapshot = digest(&data);
        let escaped = data.replace('<', "\\u003c");
        let manifest = &self.manifest;
        format!(
            r#"<script type="application/json" id="initial" data-snapshot="{snapshot}">{escaped}</script>
<script type="application/json" id="modules">{manifest}</script>
{bootstrap}"#
        )
    }

    pub fn join(&self, join: &Value) -> Option<Delivery<'_>> {
        if self.mode == Mode::Static || join["build"] != self.build {
            return None;
        }
        let have = join["have"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Value::as_str)
            .filter_map(|name| self.files.get_key_value(name).map(|(&key, _)| key))
            .collect();
        Some(Delivery {
            catalog: self,
            have,
            active: None,
            nav: 0,
        })
    }
}

fn digest(data: &str) -> String {
    format!("{:x}", Sha256::digest(data.as_bytes()))
}

/// An HTTP snapshot can only replace the first model on the initial join.
pub fn matches_snapshot(join: &Value, model: &Value) -> bool {
    join["snapshot"]
        .as_str()
        .is_some_and(|id| id == digest(&model.to_string()))
}

pub enum Frame {
    Text(String),
    Binary(Bytes),
}

/// Per-connection inventory and current screen.
pub struct Delivery<'a> {
    catalog: &'a Catalog,
    have: BTreeSet<Name>,
    active: Option<Screen>,
    nav: u64,
}

impl Delivery<'_> {
    /// Keep downloaded files across visits, even when revisiting the same URL.
    pub fn navigate(&mut self, nav: u64) {
        self.nav = nav;
        self.active = None;
    }

    fn announce(&mut self, files: impl Iterator<Item = Name>) -> Vec<Frame> {
        let mut frames = Vec::new();
        if self.catalog.mode != Mode::WebSocket {
            return frames;
        }
        let names = files
            .filter(|&name| self.have.insert(name))
            .collect::<Vec<_>>();
        if !names.is_empty() {
            frames.push(Frame::Text(json!({"load":names}).to_string()));
            for name in names {
                frames.push(Frame::Binary(self.catalog.files[name].clone()));
            }
        }
        frames
    }

    /// The final message commits a screen only after its assets arrive.
    pub fn frames(&mut self, screen: Screen, mut update: Value) -> Vec<Frame> {
        let mut frames = Vec::new();
        if self.active != Some(screen) {
            self.active = Some(screen);
            let lazy = self.catalog.has_children(screen);
            frames = self.announce(screen.files().chain(lazy.then_some(MODULES)));
            update["screen"] = screen.describe(self.catalog.mode, lazy);
        }
        update["nav"] = json!(self.nav);
        frames.push(Frame::Text(update.to_string()));
        frames
    }

    fn resolve(&self, path: &str) -> Option<Child> {
        let mut parent = self.active?.app;
        let mut found = None;
        for name in path.split('.') {
            let child = self
                .catalog
                .children
                .iter()
                .find(|c| c.parent == parent && c.name == name)?;
            parent = child.app;
            found = Some(*child);
        }
        found
    }

    pub fn child_frames(&mut self, request: &Value) -> Vec<Frame> {
        if request["nav"] != self.nav {
            return vec![];
        }
        let Some(ticket) = request["ticket"].as_str().filter(|t| t.len() <= 64) else {
            return vec![];
        };
        let mut frames = Vec::new();
        let mut result = json!({"nav":self.nav, "ticket":ticket});
        if let Some(child) = request["name"]
            .as_str()
            .filter(|n| n.len() <= 256)
            .and_then(|path| self.resolve(path))
        {
            frames = self.announce(
                std::iter::once(child.app)
                    .chain(child.view)
                    .chain(child.plugins.iter().copied()),
            );
            result["child"] = json!({"app":child.app,"view":child.view,"plugins":child.plugins});
        }
        frames.push(Frame::Text(result.to_string()));
        frames
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const HOME: Screen = Screen {
        app: "home.js",
        view: "home.wasm",
        plugins: &[],
    };
    const EDIT: Screen = Screen {
        app: "edit.js",
        view: "edit.wasm",
        plugins: &["keys.js"],
    };
    fn catalog(text: &[u8]) -> Catalog {
        Catalog::new(&[
            ("home.js", text),
            ("home.wasm", b"a"),
            ("edit.js", b"b"),
            ("edit.wasm", b"c"),
            ("keys.js", b"d"),
        ])
    }

    fn packet(frame: &Frame) -> Value {
        let Frame::Text(message) = frame else {
            panic!("expected JSON")
        };
        serde_json::from_str(message).unwrap()
    }

    fn verify(c: &Catalog, frames: &[Frame]) -> Vec<String> {
        let pins: Value = serde_json::from_str(&c.manifest).unwrap();
        let names: Vec<String> =
            serde_json::from_value(packet(&frames[0])["load"].clone()).unwrap();
        assert_eq!(names.len() + 2, frames.len());
        for (name, frame) in names.iter().zip(&frames[1..]) {
            let Frame::Binary(data) = frame else {
                panic!("expected bytes")
            };
            assert_eq!(pins[name], format!("{:x}", Sha256::digest(data)));
        }
        names
    }

    #[test]
    fn only_missing_assets_cross_the_socket() {
        let c = catalog(b"home");
        let mut delivery = c
            .join(&json!({"build":c.build,"have":["unknown.js"]}))
            .unwrap();
        let first = delivery.frames(HOME, json!({}));
        assert_eq!(verify(&c, &first).len(), RUNTIME.len() + PLUGINS.len() + 2);
        let update = delivery.frames(HOME, json!({}));
        assert_eq!(update.len(), 1);
        assert!(packet(&update[0])["screen"].is_null());
        let next = delivery.frames(EDIT, json!({}));
        assert_eq!(verify(&c, &next), ["edit.js", "edit.wasm", "keys.js"]);
        assert_eq!(delivery.frames(HOME, json!({})).len(), 1);
        delivery.navigate(2);
        let revisit = delivery.frames(HOME, json!({}));
        assert_eq!(revisit.len(), 1);
        assert_eq!(packet(&revisit[0])["nav"], 2);
        assert_eq!(packet(&revisit[0])["screen"]["app"], HOME.app);
        let have = c.files.keys().collect::<Vec<_>>();
        let mut resumed = c.join(&json!({"build":c.build, "have":have})).unwrap();
        assert_eq!(resumed.frames(EDIT, json!({})).len(), 1);
    }

    #[test]
    fn lazy_children_are_scoped_by_parent_and_visit() {
        let c = Catalog::with_children(
            &[
                ("home.js", b"a"),
                ("home.wasm", b"b"),
                ("edit.js", b"c"),
                ("edit.wasm", b"d"),
                ("keys.js", b"e"),
                ("admin.js", b"f"),
                ("users.js", b"g"),
                ("chart.js", b"h"),
                ("users.wasm", b"v"),
            ],
            &[
                Child {
                    parent: "edit.js",
                    name: "admin",
                    app: "admin.js",
                    view: None,
                    plugins: &[],
                },
                Child {
                    parent: "admin.js",
                    name: "users",
                    app: "users.js",
                    view: Some("users.wasm"),
                    plugins: &["chart.js"],
                },
            ],
        );
        let mut d = c.join(&json!({"build":c.build})).unwrap();
        let request = |name: &str, nav: u64| json!({"ticket":"abc","name":name,"nav":nav});
        let first = d.frames(HOME, json!({}));
        assert!(!verify(&c, &first).contains(&MODULES.to_owned()));
        assert!(packet(&d.child_frames(&request("admin", 0))[0])["child"].is_null());
        d.navigate(1);
        let edit = d.frames(EDIT, json!({}));
        assert_eq!(
            verify(&c, &edit),
            ["edit.js", "edit.wasm", "keys.js", MODULES]
        );
        assert!(d.child_frames(&request("admin", 0)).is_empty());
        for name in ["users", "users.js", "../admin", "admin.keys"] {
            assert!(packet(&d.child_frames(&request(name, 1))[0])["child"].is_null());
        }
        assert_eq!(
            verify(&c, &d.child_frames(&request("admin", 1))),
            ["admin.js"]
        );
        let users = d.child_frames(&request("admin.users", 1));
        assert_eq!(verify(&c, &users), ["users.js", "users.wasm", "chart.js"]);
        let done = packet(users.last().unwrap());
        assert_eq!(done["ticket"], "abc");
        assert_eq!(done["child"]["plugins"], json!(["chart.js"]));
        assert_eq!(d.child_frames(&request("admin.users", 1)).len(), 1);
    }

    fn http_catalog(mode: Mode, code: &[u8], wasm: &[u8]) -> Catalog {
        Catalog::for_mode(
            mode,
            &[
                ("home.js", code),
                ("home.wasm", wasm),
                ("child.js", b"child"),
            ],
            &[Child {
                parent: "home.js",
                name: "details",
                app: "child.js",
                view: None,
                plugins: &[],
            }],
        )
    }

    #[test]
    fn hybrid_sends_descriptors_and_keeps_bytes_off_the_socket() {
        let c = http_catalog(Mode::Hybrid, b"code", b"view");
        let mut delivery = c.join(&json!({"build":c.build})).unwrap();
        let initial = delivery.frames(HOME, json!({}));
        assert_eq!(initial.len(), 1);
        assert_eq!(
            packet(&initial[0])["screen"]["local"],
            json!(["modules.js"])
        );
        let request = json!({"nav":0,"ticket":"first","name":"details"});
        let reply = delivery.child_frames(&request);
        assert_eq!(reply.len(), 1);
        assert_eq!(packet(&reply[0])["child"]["app"], "child.js");
        delivery.navigate(1);
        assert!(delivery.child_frames(&request).is_empty());
        for (path, asset) in c.http_assets() {
            assert!(path.starts_with(&fingerprint(&asset.body)));
            assert_eq!(asset.gzip, gzip(&asset.body));
        }
        assert!(
            c.scripts(&json!({}))
                .contains(&format!("/pavlus-assets/{}", c.entry))
        );
    }

    #[test]
    fn http_file_urls_change_only_when_their_content_changes() {
        let old = http_catalog(Mode::Hybrid, b"a", b"v1");
        for (current, name) in [
            (http_catalog(Mode::Hybrid, b"b", b"v1"), "home.js"),
            (http_catalog(Mode::Hybrid, b"a", b"v2"), "home.wasm"),
        ] {
            assert!(current.join(&json!({"build":old.build})).is_none());
            let removed = old
                .http
                .keys()
                .filter(|key| !current.http.contains_key(*key))
                .collect::<Vec<_>>();
            assert_eq!(removed.len(), 1);
            assert!(removed[0].ends_with(name));
            assert_eq!(old.http.len(), current.http.len());
        }
    }

    #[test]
    fn static_exports_only_local_plugins_and_has_no_session_endpoint() {
        let c = http_catalog(Mode::Static, b"app", b"view");
        assert!(c.join(&json!({"build":c.build})).is_none());
        let scripts = c.static_scripts(HOME, &json!({"title":"</script>"}));
        assert_eq!(scripts.matches("</script>").count(), 3);
        assert!(scripts.contains("./pavlus-assets/"));
        assert!(scripts.contains(r#""details":{"app":"child.js""#));
        assert!(!scripts.contains("router.js"));
        assert!(!scripts.contains("/live.js"));
        for asset in c
            .http
            .values()
            .filter(|asset| asset.mime == "text/javascript")
        {
            assert!(
                !std::str::from_utf8(&asset.body)
                    .unwrap()
                    .contains("WebSocket")
            );
        }
    }

    #[test]
    fn embedded_snapshot_round_trips_even_with_closing_tags() {
        let c = catalog(b"home");
        let model = json!({"title":"</script><script>1</script>"});
        let scripts = c.scripts(&model);
        assert_eq!(scripts.matches("</script>").count(), 3);
        let id = scripts
            .split("data-snapshot=\"")
            .nth(1)
            .unwrap()
            .split('"')
            .next()
            .unwrap();
        let join = json!({"snapshot":id});
        assert!(matches_snapshot(&join, &model));
        assert!(!matches_snapshot(&join, &json!({"title":"new"})));
        assert!(!matches_snapshot(&json!({"snapshot":null}), &model));
    }

    #[test]
    fn changed_build_requires_fresh_html() {
        let old = catalog(b"old");
        let current = catalog(b"new");
        assert!(current.join(&json!({"build":old.build})).is_none());
        assert!(current.join(&json!({})).is_none());
    }
}
