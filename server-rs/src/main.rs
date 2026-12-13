//! Yuga local server.
//!
//! Replaces the two Vite middleware plugins (`server/mailBridge.mjs` and
//! `server/stockBridge.mjs`) and the `vite preview` static host.
//!
//! - `/api/mail/*`  IMAP/SMTP bridge; credentials stay in this process only.
//! - `/api/stocks`  Yahoo Finance chart proxy for the stock widget.
//! - everything else is served from `--static <dir>` with an SPA fallback.
//!
//! Usage: `yuga-server [--host 127.0.0.1] [--port 8788] [--static dist]`

mod mail;
mod stocks;

use axum::{
    extract::DefaultBodyLimit,
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::{any, get, post},
    Json, Router,
};
use serde_json::json;
use std::{net::SocketAddr, path::PathBuf, sync::Arc};
use tokio::net::TcpListener;
use tower_http::cors::CorsLayer;
use tower_http::services::{ServeDir, ServeFile};

pub struct AppState {
    pub mail: mail::MailState,
    pub static_dir: Option<PathBuf>,
}

#[tokio::main]
async fn main() {
    let mut host = String::from("127.0.0.1");
    let mut port: u16 = 8788;
    let mut static_dir: Option<PathBuf> = None;

    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--host" => host = args.next().unwrap_or(host),
            "--port" => {
                port = args
                    .next()
                    .and_then(|value| value.parse().ok())
                    .unwrap_or(port)
            }
            "--static" => static_dir = args.next().map(PathBuf::from),
            "--help" | "-h" => {
                println!("yuga-server [--host 127.0.0.1] [--port 8788] [--static dist]");
                return;
            }
            other => {
                eprintln!("unknown argument: {other}");
                std::process::exit(2);
            }
        }
    }

    let state = Arc::new(AppState {
        mail: mail::MailState::default(),
        static_dir: static_dir.clone(),
    });

    let api = Router::new()
        .route("/api/mail/status", get(mail::status))
        .route("/api/mail/config", post(mail::config))
        .route("/api/mail/disconnect", post(mail::disconnect))
        .route("/api/mail/folders", get(mail::folders))
        .route("/api/mail/messages", get(mail::messages))
        .route("/api/mail/message", get(mail::message))
        .route("/api/mail/action", post(mail::action))
        .route("/api/mail/send", post(mail::send))
        .route("/api/stocks", get(stocks::quote))
        .route("/api/{*rest}", any(api_not_found))
        .layer(DefaultBodyLimit::max(256 * 1024))
        .layer(CorsLayer::permissive())
        .with_state(state.clone());

    let app = match static_dir {
        Some(dir) => {
            let index = dir.join("index.html");
            api.fallback_service(ServeDir::new(dir).fallback(ServeFile::new(index)))
        }
        None => api.fallback(|| async {
            Json(json!({ "ok": true, "service": "yuga-server" })).into_response()
        }),
    };

    let addr: SocketAddr = format!("{host}:{port}")
        .parse()
        .unwrap_or_else(|_| panic!("invalid bind address {host}:{port}"));
    let listener = TcpListener::bind(addr)
        .await
        .unwrap_or_else(|error| panic!("cannot bind {addr}: {error}"));
    println!("yuga-server listening on http://{addr}");
    if let Some(dir) = state.static_dir.as_ref() {
        println!("serving static files from {}", dir.display());
    }

    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await
        .expect("server error");
}

async fn api_not_found() -> Response {
    (
        StatusCode::NOT_FOUND,
        Json(json!({ "error": "Unknown endpoint." })),
    )
        .into_response()
}

async fn shutdown_signal() {
    let _ = tokio::signal::ctrl_c().await;
}
