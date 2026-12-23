mod browser;
mod crm;
mod forge;
mod model;
mod nodum;
mod orbit;

use anyhow::{Result, bail, ensure};
use axum::{
    Router,
    extract::{
        OriginalUri, Path, State, WebSocketUpgrade,
        ws::{Message as Frame, WebSocket},
    },
    http::{HeaderMap, StatusCode, header},
    response::{Html, IntoResponse, Redirect, Response},
    routing::get,
};
use model::*;
use serde_json::{Value as V, json};
use std::{
    collections::HashMap,
    fs,
    sync::{
        Arc, Mutex,
        atomic::{AtomicUsize, Ordering},
    },
    time::{Duration, Instant},
};
use tokio::sync::broadcast;
use views::escape;

struct Hub {
    db: Mutex<Db>,
    updates: broadcast::Sender<String>,
    modules: HashMap<&'static str, pavlus_live::Catalog>,
    origin: String,
    port: u16,
}
type Shared = Arc<Hub>;
fn actor(headers: &HeaderMap) -> i64 {
    headers
        .get("cookie")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.split(';').find_map(|s| s.trim().strip_prefix("actor=")))
        .and_then(|id| id.parse().ok())
        .filter(|n| (1..=6).contains(n))
        .unwrap_or(1)
}
async fn profile(Path(id): Path<i64>, headers: HeaderMap, State(hub): State<Shared>) -> Response {
    if !(1..=6).contains(&id) {
        return StatusCode::NOT_FOUND.into_response();
    }
    let back = headers
        .get("referer")
        .and_then(|h| h.to_str().ok())
        .and_then(|h| h.strip_prefix(&hub.origin))
        .filter(|p| normalize(p).is_ok())
        .unwrap_or("/");
    (
        [(
            header::SET_COOKIE,
            format!("actor={id}; HttpOnly; SameSite=Lax; Path=/"),
        )],
        Redirect::to(back),
    )
        .into_response()
}
fn present(p: &Page) -> Result<V> {
    let (brand, mark, home, placeholder, search, mut v) = match p.app.as_str() {
        "orbit" => (
            "Orbit",
            "O",
            "/orbit",
            "Search people and posts",
            "/orbit",
            orbit::view(p)?,
        ),
        "forge" => (
            "Forge",
            "F",
            "/forge",
            "Search issues",
            "/forge/issues",
            forge::view(p)?,
        ),
        "crm" => (
            "Pipeline",
            "P",
            "/crm",
            "Search deals and contacts",
            "/crm",
            crm::view(p)?,
        ),
        _ => (
            "Nodum",
            "N",
            "/",
            "Search topics and replies",
            "/",
            nodum::view(p)?,
        ),
    };
    let mut me = person(p.me);
    me["self"] = json!(true);
    let common = json!({"brand":brand,"mark":mark,"home":home,"placeholder":placeholder,"search":search,"me":me,"users":p.users(),"q":p.q,"url":p.url()});
    v["navigation"] = common.clone();
    for key in ["url", "q", "me", "users"] {
        v[key] = common[key].clone();
    }
    Ok(v)
}
async fn page(
    State(hub): State<Shared>,
    headers: HeaderMap,
    OriginalUri(uri): OriginalUri,
) -> Response {
    let url = uri.to_string();
    let result = (|| -> Result<_> {
        let mut p = hub.db.lock().unwrap().load(&url, actor(&headers))?;
        // Count the viewer in the initial response, just as on socket join.
        if !p.online.contains(&p.me) {
            p.online.push(p.me);
        }
        let v = present(&p)?;
        let app = &p.app;
        let catalog = &hub.modules[app.as_str()];
        let build = &catalog.build;
        let canonical = format!("{}{}", hub.origin, p.path);
        let title = escape(s(&v, "title"));
        let desc = escape(s(&v, "description"));
        let mut meta = String::new();
        if app != "nodum" || !p.q.is_empty() || p.path == "/new" || p.path == "/saved" {
            meta.push_str("<meta name=\"robots\" content=\"noindex\">");
        }
        if let Some(mut schema) = nodum::schema(&v) {
            schema["url"] = json!(canonical);
            for comment in schema["comment"].as_array_mut().unwrap() {
                comment["url"] = json!(format!("{}{}", hub.origin, s(comment, "url")));
            }
            meta += &format!(
                "<script type=\"application/ld+json\">{}</script>",
                schema.to_string().replace('<', "\\u003c")
            );
        }
        let html = browser::render(&p, &v);
        let scripts = catalog.scripts(&v);
        Ok(format!(
            r#"<!doctype html><html lang="en" data-app="{app}" data-build="{build}"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title><meta name="description" content="{desc}"><link rel="canonical" href="{canonical}">{meta}
<link rel="icon" href="data:,"><link rel="stylesheet" href="/site.css"></head><body class="{app}"><div id="app">{html}</div><div role="status" id="notice"></div>{scripts}</body></html>"#
        ))
    })();
    match result {
        Ok(html) => ([(header::CACHE_CONTROL, "private, no-store")], Html(html)).into_response(),
        Err(_) => (StatusCode::NOT_FOUND, "Page not found").into_response(),
    }
}
async fn media(Path(file): Path<String>) -> Response {
    if !file.ends_with(".jpg")
        || !file
            .trim_end_matches(".jpg")
            .chars()
            .all(|c| c.is_ascii_alphanumeric())
    {
        return StatusCode::NOT_FOUND.into_response();
    }
    match fs::read(format!("../orbit/public/media/{file}")) {
        Ok(bytes) => (
            [
                (header::CONTENT_TYPE, "image/jpeg"),
                (header::CACHE_CONTROL, "public, max-age=86400"),
            ],
            bytes,
        )
            .into_response(),
        Err(_) => StatusCode::NOT_FOUND.into_response(),
    }
}
async fn download(State(hub): State<Shared>, Path(key): Path<i64>) -> Response {
    let result = hub
        .db
        .lock()
        .unwrap()
        .load("/", 1)
        .and_then(|p| nodum::transcript(&p, key, &hub.origin));
    match result {
        Ok(text) => (
            [
                (
                    header::CONTENT_TYPE,
                    "text/plain; charset=utf-8".to_string(),
                ),
                (
                    header::CONTENT_DISPOSITION,
                    format!("attachment; filename=nodum-{key}.txt"),
                ),
                (header::CACHE_CONTROL, "no-store".to_string()),
            ],
            text,
        )
            .into_response(),
        Err(_) => StatusCode::NOT_FOUND.into_response(),
    }
}
async fn sitemap(State(hub): State<Shared>) -> StringResponse {
    let mut body = format!(
        "<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\"><url><loc>{}/</loc></url>",
        hub.origin
    );
    if let Ok(p) = hub.db.lock().unwrap().load("/", 1) {
        for t in p.all("topic") {
            body += &format!(
                "<url><loc>{}{}</loc></url>",
                hub.origin,
                escape(&nodum::link(t))
            );
        }
    }
    (
        [(header::CONTENT_TYPE, "application/xml")],
        body + "</urlset>",
    )
}
type StringResponse = ([(header::HeaderName, &'static str); 1], String);
async fn connect(State(hub): State<Shared>, headers: HeaderMap, ws: WebSocketUpgrade) -> Response {
    let origin = headers
        .get(header::ORIGIN)
        .and_then(|h| h.to_str().ok())
        .unwrap_or_default();
    if origin != hub.origin && origin != format!("http://localhost:{}", hub.port) {
        return StatusCode::FORBIDDEN.into_response();
    }
    upgrade(hub, ws, actor(&headers), Client::Browser)
}

#[derive(Clone, Copy, PartialEq)]
enum Client {
    Browser,
    Nodum,
}

// Native clients render their own views. A versioned, JSON-only endpoint
// keeps browser cookies and the browser's same-origin checks separate.
async fn native(State(hub): State<Shared>, headers: HeaderMap, ws: WebSocketUpgrade) -> Response {
    let profile = headers
        .get("x-nodum-profile")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.parse::<i64>().ok());
    let Some(me @ 1..=6) = profile else {
        return StatusCode::FORBIDDEN.into_response();
    };
    upgrade(hub, ws, me, Client::Nodum)
}

fn upgrade(hub: Shared, ws: WebSocketUpgrade, me: i64, client: Client) -> Response {
    ws.max_message_size(65536)
        .on_upgrade(move |mut socket| async move {
            static NEXT: AtomicUsize = AtomicUsize::new(1);
            let key = NEXT.fetch_add(1, Ordering::Relaxed);
            let _ = session(&mut socket, &hub, key, me, client).await;
            if let Some(peer) = hub.db.lock().unwrap().peers.remove(&key) {
                let _ = hub.updates.send(peer.app);
            }
        })
}

fn event(h: &Hub, id: usize, me: i64, url: &str, msg: &V) -> Result<Option<String>> {
    let mut db = h.db.lock().unwrap();
    let p = db.load(url, me)?;
    ensure!(msg["url"] == p.url(), "Page changed. Try again.");
    let m = Msg(&msg["message"]);
    let effects = match p.app.as_str() {
        "nodum" => nodum::handle(&p, m)?,
        "orbit" => orbit::handle(&p, m)?,
        "forge" => forge::handle(&p, m)?,
        _ => crm::handle(&p, m)?,
    };
    db.apply(id, &p, effects)
}

async fn send_frames(ws: &mut WebSocket, frames: Vec<pavlus_live::Frame>) -> Result<()> {
    for frame in frames {
        ws.send(match frame {
            pavlus_live::Frame::Text(text) => Frame::Text(text.into()),
            pavlus_live::Frame::Binary(data) => Frame::Binary(data),
        })
        .await?;
    }
    Ok(())
}

async fn session(ws: &mut WebSocket, h: &Shared, id: usize, me: i64, client: Client) -> Result<()> {
    let Some(Ok(Frame::Text(text))) =
        tokio::time::timeout(Duration::from_secs(8), ws.recv()).await?
    else {
        bail!("join")
    };
    let join: V = serde_json::from_str(&text)?;
    ensure!(join["id"] == "join", "join required");
    let mut url = s(&join, "url").to_string();
    let (path, _) = normalize(&url)?;
    let app = area(&path);
    let mut delivery = if client == Client::Nodum {
        ensure!(app == "nodum", "Expected a Nodum route");
        None
    } else if let Some(delivery) = h.modules[app].join(&join) {
        Some(delivery)
    } else {
        ws.send(Frame::Text(json!({"reload":true}).to_string().into()))
            .await?;
        return Ok(());
    };
    let mut changes = h.updates.subscribe();
    h.db.lock().unwrap().peers.insert(
        id,
        Peer {
            url: path,
            app: app.into(),
            who: me,
            typing: None,
            quote: None,
        },
    );
    let _ = h.updates.send(app.into());
    let mut last = V::Null;
    let mut reset = false;
    let mut dirty = true;
    let mut ack = V::Null;
    let mut push = false;
    let mut notice = String::new();
    loop {
        if dirty {
            let p = {
                let db = h.db.lock().unwrap();
                let mut p = db.load(&url, me)?;
                p.quote = db.peers.get(&id).and_then(|peer| peer.quote);
                p
            };
            let mut v = present(&p)?;
            if client == Client::Nodum {
                v.as_object_mut().unwrap().remove("navigation");
            }
            let first = last.is_null();
            let reuse =
                client == Client::Browser && first && pavlus_live::matches_snapshot(&join, &v);
            let changes = if reuse {
                V::Null
            } else if reset {
                // Skipped screens must never be the base of a later delta.
                pavlus_live::changes(&V::Null, &v)
            } else {
                pavlus_live::changes(&last, &v)
            };
            if first || !changes.is_null() || !ack.is_null() || !notice.is_empty() || push {
                let frame = json!({"reset":reset || (first && !reuse),"changes":changes,"ack":ack,"push":push,"notice":notice});
                tokio::time::timeout(Duration::from_secs(10), async {
                    if let Some(delivery) = &mut delivery {
                        send_frames(ws, delivery.frames(browser::screen(&p), frame)).await?;
                    } else {
                        ws.send(Frame::Text(frame.to_string().into())).await?;
                    }
                    Ok::<_, anyhow::Error>(())
                })
                .await??;
            }
            last = v;
            reset = false;
            dirty = false;
            push = false;
            notice.clear();
            ack = V::Null;
        }
        let text = tokio::select! {
            update=changes.recv()=>{
                dirty=update.is_err() || update.as_deref()==Ok(app);
                continue;
            }
            incoming=ws.recv()=>match incoming {
                Some(Ok(Frame::Text(text)))=>text,
                Some(Ok(Frame::Ping(_) | Frame::Pong(_)))=>continue,
                _=>break,
            }
        };
        let msg: V = serde_json::from_str(&text)?;
        let dest = match s(&msg, "id") {
            "module" => {
                if let Some(delivery) = &mut delivery {
                    let frames = delivery.child_frames(&msg);
                    tokio::time::timeout(Duration::from_secs(10), send_frames(ws, frames))
                        .await??;
                }
                continue;
            }
            "navigate" => {
                if let Some(delivery) = &mut delivery {
                    let Some(nav) = msg["nav"].as_u64() else {
                        continue;
                    };
                    delivery.navigate(nav);
                    reset = true;
                }
                Some(s(&msg, "url").to_owned())
            }
            "typing" if app == "nodum" => {
                if let Some(peer) = h.db.lock().unwrap().peers.get_mut(&id) {
                    peer.typing = Some(Instant::now());
                }
                let _ = h.updates.send(app.into());
                continue;
            }
            "event" => {
                dirty = true;
                ack = msg["seq"].clone();
                match event(h, id, me, &url, &msg) {
                    Ok(next) => {
                        let _ = h.updates.send(app.into());
                        next
                    }
                    Err(e) => {
                        notice = e.to_string();
                        continue;
                    }
                }
            }
            _ => continue,
        };
        if let Some(next) = dest {
            dirty = true;
            let (path, _) = normalize(&next)?;
            ensure!(area(&path) == app, "application changed");
            let page = h.db.lock().unwrap().load(&next, me)?;
            if present(&page).is_err() {
                notice = "Page unavailable".into();
                continue;
            }
            url = next;
            if let Some(peer) = h.db.lock().unwrap().peers.get_mut(&id) {
                peer.url = path;
                peer.typing = None;
                peer.quote = None;
            }
            push = msg["pop"] != true;
        }
    }
    Ok(())
}

#[tokio::main]
async fn main() -> Result<()> {
    std::env::set_current_dir(concat!(env!("CARGO_MANIFEST_DIR"), "/.."))?;
    let port = std::env::var("PORT").unwrap_or("5210".into()).parse()?;
    let listener = tokio::net::TcpListener::bind(("127.0.0.1", port)).await?;
    let port = listener.local_addr()?.port();
    let modules = browser::catalogs()?;
    let dir = forge::dir();
    fs::create_dir_all(&dir)?;
    forge::init()?;
    let origin = format!("http://127.0.0.1:{port}");
    let hub = Arc::new(Hub {
        modules,
        origin: origin.clone(),
        port,
        db: Mutex::new(Db::open(&format!("{dir}/store.sqlite"))?),
        updates: broadcast::channel(128).0,
    });
    let h = hub.clone();
    tokio::spawn(async move {
        loop {
            tokio::time::sleep(Duration::from_secs(1)).await;
            for peer in h.db.lock().unwrap().peers.values_mut() {
                if peer.typing.is_some_and(|t| t.elapsed().as_secs() >= 4) {
                    peer.typing = None;
                    let _ = h.updates.send(peer.app.clone());
                }
            }
        }
    });
    let routes = Router::new()
        .route("/live", get(connect))
        .route("/api/nodum/v1/live", get(native))
        .route("/as/{id}", get(profile))
        .route("/media/{file}", get(media))
        .route("/live.js", get(browser::bootstrap))
        .route("/pavlus-assets/{file}", get(browser::asset))
        .route(
            "/site.css",
            get(async || {
                (
                    [(header::CONTENT_TYPE, "text/css")],
                    include_str!("../../public/site.css"),
                )
            }),
        )
        .route("/case/{key}", get(download))
        .route("/sitemap.xml", get(sitemap))
        .fallback(get(page))
        .with_state(hub);
    println!("Pavlus Rust + Wasm at {origin}");
    axum::serve(listener, routes).await?;
    Ok(())
}
