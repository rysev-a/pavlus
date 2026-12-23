use crate::{Message, Store, dispatch};
use axum::{
    Router,
    extract::{
        State, WebSocketUpgrade,
        ws::{Message as Frame, WebSocket},
    },
    http::{HeaderMap, StatusCode, header},
    response::{Html, IntoResponse, Response},
    routing::get,
};
use serde_json::{Value, json};
use std::io;
use tokio::net::TcpListener;

const JS: [(header::HeaderName, &str); 1] = [(header::CONTENT_TYPE, "text/javascript")];

pub async fn serve(listener: TcpListener, store: Store) -> io::Result<()> {
    let routes = Router::new()
        .route("/", get(page))
        .route(
            "/live.js",
            get(async || (JS, include_str!("../dist/live.js"))),
        )
        .route(
            "/preview.js",
            get(async || (JS, include_str!("../dist/preview.js"))),
        )
        .route("/live", get(connect))
        .route("/preview", get(module))
        .with_state(store);
    axum::serve(listener, routes).await
}

async fn page(State(store): State<Store>) -> Html<String> {
    let count = store.borrow().to_string();
    Html(include_str!("../dist/index.html").replace("__COUNT__", &count))
}

fn local(headers: &HeaderMap) -> bool {
    matches!(
        headers.get(header::ORIGIN).and_then(|v| v.to_str().ok()),
        Some("http://127.0.0.1:5202" | "http://localhost:5202")
    )
}

// A separate one-shot binary transfer keeps the normal /live protocol intact.
// The client can only request this one bundled module.
async fn module(headers: HeaderMap, ws: WebSocketUpgrade) -> Response {
    if !local(&headers) {
        return StatusCode::FORBIDDEN.into_response();
    }
    ws.on_upgrade(async |mut socket| {
        let bytes = include_bytes!("../dist/preview.wasm");
        let _ = socket.send(Frame::Binary(bytes.as_slice().into())).await;
        let _ = socket.send(Frame::Close(None)).await;
    })
}

async fn connect(State(store): State<Store>, headers: HeaderMap, ws: WebSocketUpgrade) -> Response {
    if !local(&headers) {
        return StatusCode::FORBIDDEN.into_response();
    }
    ws.max_message_size(1024)
        .max_frame_size(1024)
        .on_upgrade(move |socket| session(socket, store))
}

fn patch(value: i32) -> Value {
    // The compiler resolved the single text binding at build time.
    let id = include_str!("../dist/count.id");
    json!({"slot": "counter", "patches": [{"op": "text", "id": id, "text": value.to_string()}]})
}

fn on_event(store: &Store, event: &str) -> Option<Value> {
    let message = match event {
        "increment" => Message::Add(1),
        "decrement" => Message::Add(-1),
        "reset" => Message::Reset,
        "preview" => return Some(json!({"blocks": [], "plugins": ["preview"]})),
        _ => return None,
    };
    // A successful write goes out to every browser through the change feed.
    dispatch(store, message)
        .err()
        .map(|reason| json!({"blocks": [], "notice": reason}))
}

async fn session(mut socket: WebSocket, store: Store) {
    let mut updates = store.subscribe();
    let mut joined = false;
    loop {
        let frame = tokio::select! {
            result = updates.changed(), if joined => {
                if result.is_err() { break; }
                let count = *updates.borrow_and_update();
                json!({"blocks": [patch(count)]})
            }
            incoming = socket.recv() => {
                let text = match incoming {
                    Some(Ok(Frame::Text(text))) => text,
                    Some(Ok(Frame::Ping(_) | Frame::Pong(_))) => continue,
                    _ => break,
                };
                let Ok(msg) = serde_json::from_str::<Value>(&text) else { break };
                match msg["id"].as_str() {
                    Some("join") if !joined => {
                        joined = true;
                        // The count may have changed since we sent the HTML.
                        let count = *updates.borrow_and_update();
                        let mut blocks = Vec::new();
                        let rendered = msg["version"].as_str().and_then(|v| v.parse().ok());
                        if rendered != Some(count) { blocks.push(patch(count)); }
                        json!({"ready": true, "blocks": blocks})
                    }
                    Some("event") if joined => {
                        let Some(event) = msg["event"].as_str() else { break };
                        let Some(frame) = on_event(&store, event) else { continue };
                        frame
                    }
                    _ => break,
                }
            }
        };
        if socket
            .send(Frame::Text(frame.to_string().into()))
            .await
            .is_err()
        {
            break;
        }
    }
}
