// The application owns the route table and the trusted files. Both SSR and
// the socket use this same selection, including after server-side redirects.
use crate::{Shared, model::Page};
use anyhow::Result;
use axum::{
    body::Bytes,
    extract::{Path, State},
    http::{HeaderMap, StatusCode, header},
    response::{IntoResponse, Response},
};
use pavlus_live::{BOOTSTRAP, Catalog, Child, Mode, Screen, gzip};
use serde_json::Value;
use std::collections::HashMap;
use std::fs;
use std::sync::LazyLock;

pub fn catalogs() -> Result<HashMap<&'static str, Catalog>> {
    let mode = match std::env::var("PAVLUS_DELIVERY").as_deref() {
        Ok("websocket") => Mode::WebSocket,
        Ok("hybrid") | Err(std::env::VarError::NotPresent) => Mode::Hybrid,
        _ => anyhow::bail!("PAVLUS_DELIVERY must be hybrid or websocket for Nodum"),
    };
    let composer = (
        "composer.js",
        include_bytes!("../../browser/composer.js").as_slice(),
    );
    let relay = (
        "relay.js",
        include_bytes!("../../browser/relay.js").as_slice(),
    );
    Ok(HashMap::from([
        (
            "nodum",
            Catalog::for_mode(
                mode,
                &[
                    ("feed.js", include_bytes!("../../browser/feed.js")),
                    ("feed.wasm", &fs::read("dist/feed.wasm")?),
                    ("ask.js", include_bytes!("../../browser/ask.js")),
                    ("ask.wasm", &fs::read("dist/ask.wasm")?),
                    ("thread.js", include_bytes!("../../browser/thread.js")),
                    ("thread.wasm", &fs::read("dist/thread.wasm")?),
                    composer,
                    ("preview.js", include_bytes!("../../browser/preview.js")),
                    ("preview.wasm", &fs::read("dist/preview.wasm")?),
                    ("panel.js", include_bytes!("../../browser/panel.js")),
                ],
                &[Child {
                    parent: "thread.js",
                    name: "preview",
                    app: "preview.js",
                    view: Some("preview.wasm"),
                    plugins: &["panel.js"],
                }],
            ),
        ),
        (
            "orbit",
            Catalog::new(&[
                relay,
                ("orbit.wasm", &fs::read("dist/orbit.wasm")?),
                composer,
            ]),
        ),
        (
            "forge",
            Catalog::new(&[relay, ("forge.wasm", &fs::read("dist/forge.wasm")?)]),
        ),
        (
            "crm",
            Catalog::new(&[
                relay,
                ("crm.wasm", &fs::read("dist/crm.wasm")?),
                ("board.js", include_bytes!("../../browser/board.js")),
            ]),
        ),
    ]))
}

pub fn screen(page: &Page) -> Screen {
    let path = page.path.as_str();
    match page.app.as_str() {
        "orbit" => Screen {
            app: "relay.js",
            view: "orbit.wasm",
            plugins: if path.starts_with("/orbit/messages/") {
                &["composer.js"]
            } else {
                &[]
            },
        },
        "forge" => Screen {
            app: "relay.js",
            view: "forge.wasm",
            plugins: &[],
        },
        "crm" => Screen {
            app: "relay.js",
            view: "crm.wasm",
            plugins: if path == "/crm" { &["board.js"] } else { &[] },
        },
        _ if path == "/new" => Screen {
            app: "ask.js",
            view: "ask.wasm",
            plugins: &[],
        },
        _ if path.starts_with("/topic/") => Screen {
            app: "thread.js",
            view: "thread.wasm",
            plugins: &["composer.js"],
        },
        _ => Screen {
            app: "feed.js",
            view: "feed.wasm",
            plugins: &[],
        },
    }
}

pub fn render(page: &Page, model: &Value) -> String {
    let render = match screen(page).view {
        "feed.wasm" => views::feed::render,
        "ask.wasm" => views::ask::render,
        "thread.wasm" => views::thread::render,
        "orbit.wasm" => views::orbit::render,
        "forge.wasm" => views::forge::render,
        "crm.wasm" => views::crm::render,
        _ => unreachable!("missing native renderer"),
    };
    views::html(&render(model))
}

pub async fn bootstrap(headers: HeaderMap) -> Response {
    static GZIP: LazyLock<Bytes> = LazyLock::new(|| gzip(BOOTSTRAP.as_bytes()));
    serve(
        &headers,
        "text/javascript",
        "no-cache",
        Bytes::from_static(BOOTSTRAP.as_bytes()),
        GZIP.clone(),
    )
}

pub async fn asset(
    State(hub): State<Shared>,
    Path(file): Path<String>,
    headers: HeaderMap,
) -> Response {
    let Some(asset) = hub
        .modules
        .values()
        .find_map(|catalog| catalog.http_assets().get(&file))
    else {
        return StatusCode::NOT_FOUND.into_response();
    };
    serve(
        &headers,
        asset.mime,
        "public, max-age=31536000, immutable",
        asset.body.clone(),
        asset.gzip.clone(),
    )
}

fn serve(
    headers: &HeaderMap,
    mime: &'static str,
    cache: &'static str,
    body: Bytes,
    compressed: Bytes,
) -> Response {
    let accepts = headers
        .get(header::ACCEPT_ENCODING)
        .and_then(|h| h.to_str().ok())
        .unwrap_or_default();
    let common = [
        (header::CONTENT_TYPE, mime),
        (header::VARY, "Accept-Encoding"),
        (header::CACHE_CONTROL, cache),
    ];
    if accepts.split(',').any(|s| s.trim() == "gzip") {
        (common, [(header::CONTENT_ENCODING, "gzip")], compressed).into_response()
    } else {
        (common, body).into_response()
    }
}
