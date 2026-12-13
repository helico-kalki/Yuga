//! IMAP/SMTP bridge for the mail app.
//!
//! Browsers cannot open IMAP connections, so this module exposes the same JSON
//! API the old Vite plugin had. Credentials live only in this process and are
//! gone when the server stops.

use std::io::{Read, Write};

use axum::{
    extract::{Query, State},
    http::StatusCode,
    response::{IntoResponse, Response},
    Json,
};
use mail_parser::MimeHeaders;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tokio::sync::RwLock;

use crate::AppState;

#[derive(Clone, Debug)]
pub struct MailConfig {
    pub host: String,
    pub port: u16,
    pub secure: bool,
    pub user: String,
    pub pass: String,
    pub smtp_host: String,
    pub smtp_port: u16,
    pub smtp_secure: bool,
}

#[derive(Default)]
pub struct MailState {
    pub config: RwLock<Option<MailConfig>>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigInput {
    host: Option<String>,
    port: Option<u16>,
    secure: Option<bool>,
    user: Option<String>,
    pass: Option<String>,
    smtp_host: Option<String>,
    smtp_port: Option<u16>,
    smtp_secure: Option<bool>,
}

impl ConfigInput {
    fn into_config(self) -> Result<MailConfig, String> {
        let host = self.host.unwrap_or_default().trim().to_string();
        let user = self.user.unwrap_or_default().trim().to_string();
        let pass = self.pass.unwrap_or_default();
        if host.is_empty() || user.is_empty() || pass.is_empty() {
            return Err(String::from("host, user and password are required"));
        }
        let smtp_secure = self.smtp_secure.unwrap_or(true);
        Ok(MailConfig {
            host: host.clone(),
            port: self.port.unwrap_or(993),
            secure: self.secure.unwrap_or(true),
            user,
            pass,
            smtp_host: self
                .smtp_host
                .map(|value| value.trim().to_string())
                .filter(|value| !value.is_empty())
                .unwrap_or(host),
            smtp_port: self.smtp_port.unwrap_or(if smtp_secure { 465 } else { 587 }),
            smtp_secure,
        })
    }
}

// ---------------------------------------------------------------- responses

fn error(status: StatusCode, message: impl Into<String>) -> Response {
    (status, Json(json!({ "error": message.into() }))).into_response()
}

fn join_error(join: tokio::task::JoinError) -> Response {
    error(StatusCode::INTERNAL_SERVER_ERROR, join.to_string())
}

async fn account(app: &AppState) -> Option<MailConfig> {
    app.mail.config.read().await.clone()
}

// --------------------------------------------------------------- endpoints

pub async fn status(State(app): State<std::sync::Arc<AppState>>) -> Response {
    let config = account(&app).await;
    Json(json!({
        "configured": config.is_some(),
        "account": config.map(|config| config.user),
    }))
    .into_response()
}

pub async fn config(
    State(app): State<std::sync::Arc<AppState>>,
    Json(input): Json<ConfigInput>,
) -> Response {
    let next = match input.into_config() {
        Ok(config) => config,
        Err(message) => return error(StatusCode::BAD_REQUEST, message),
    };
    let probe = next.clone();
    match tokio::task::spawn_blocking(move || test_connection(&probe)).await {
        Ok(Ok(())) => {
            let user = next.user.clone();
            app.mail.config.write().await.replace(next);
            Json(json!({ "configured": true, "account": user })).into_response()
        }
        Ok(Err(message)) => error(StatusCode::BAD_GATEWAY, message),
        Err(join) => join_error(join),
    }
}

pub async fn disconnect(State(app): State<std::sync::Arc<AppState>>) -> Response {
    app.mail.config.write().await.take();
    Json(json!({ "configured": false })).into_response()
}

pub async fn folders(State(app): State<std::sync::Arc<AppState>>) -> Response {
    let Some(config) = account(&app).await else {
        return error(StatusCode::UNAUTHORIZED, "No IMAP account connected.");
    };
    match tokio::task::spawn_blocking(move || list_folders(&config)).await {
        Ok(Ok(folders)) => Json(folders).into_response(),
        Ok(Err(message)) => error(StatusCode::BAD_GATEWAY, message),
        Err(join) => join_error(join),
    }
}

#[derive(Deserialize)]
pub struct ListQuery {
    folder: Option<String>,
    limit: Option<u32>,
}

pub async fn messages(
    State(app): State<std::sync::Arc<AppState>>,
    Query(query): Query<ListQuery>,
) -> Response {
    let Some(config) = account(&app).await else {
        return error(StatusCode::UNAUTHORIZED, "No IMAP account connected.");
    };
    let folder = query.folder.unwrap_or_else(|| String::from("inbox"));
    let limit = query.limit.unwrap_or(80).min(200) as usize;
    let folder_out = folder.clone();
    match tokio::task::spawn_blocking(move || list_messages(&config, &folder, limit)).await {
        Ok(Ok(messages)) => Json(json!({ "folder": folder_out, "messages": messages })).into_response(),
        Ok(Err(message)) => error(StatusCode::BAD_GATEWAY, message),
        Err(join) => join_error(join),
    }
}

#[derive(Deserialize)]
pub struct MessageQuery {
    folder: Option<String>,
    uid: Option<u32>,
}

pub async fn message(
    State(app): State<std::sync::Arc<AppState>>,
    Query(query): Query<MessageQuery>,
) -> Response {
    let Some(config) = account(&app).await else {
        return error(StatusCode::UNAUTHORIZED, "No IMAP account connected.");
    };
    let folder = query.folder.unwrap_or_else(|| String::from("inbox"));
    let Some(uid) = query.uid else {
        return error(StatusCode::BAD_REQUEST, "uid is required");
    };
    match tokio::task::spawn_blocking(move || read_message(&config, &folder, uid)).await {
        Ok(Ok(body)) => Json(body).into_response(),
        Ok(Err(message)) => error(StatusCode::BAD_GATEWAY, message),
        Err(join) => join_error(join),
    }
}

#[derive(Deserialize)]
pub struct ActionInput {
    folder: Option<String>,
    uid: u32,
    action: String,
}

pub async fn action(
    State(app): State<std::sync::Arc<AppState>>,
    Json(input): Json<ActionInput>,
) -> Response {
    let Some(config) = account(&app).await else {
        return error(StatusCode::UNAUTHORIZED, "No IMAP account connected.");
    };
    let folder = input.folder.unwrap_or_else(|| String::from("inbox"));
    let uid = input.uid.to_string();
    let action = input.action;
    match tokio::task::spawn_blocking(move || apply_action(&config, &folder, &uid, &action)).await {
        Ok(Ok(())) => Json(json!({ "ok": true })).into_response(),
        Ok(Err(message)) => error(StatusCode::BAD_GATEWAY, message),
        Err(join) => join_error(join),
    }
}

#[derive(Deserialize)]
pub struct SendInput {
    to: Option<String>,
    cc: Option<String>,
    bcc: Option<String>,
    subject: Option<String>,
    text: Option<String>,
}

pub async fn send(
    State(app): State<std::sync::Arc<AppState>>,
    Json(input): Json<SendInput>,
) -> Response {
    let Some(config) = account(&app).await else {
        return error(StatusCode::UNAUTHORIZED, "No IMAP account connected.");
    };
    match tokio::task::spawn_blocking(move || send_mail(&config, input)).await {
        Ok(Ok(())) => Json(json!({ "ok": true })).into_response(),
        Ok(Err(message)) => error(StatusCode::BAD_GATEWAY, message),
        Err(join) => join_error(join),
    }
}

// ------------------------------------------------------------ imap helpers

fn tls_session(config: &MailConfig) -> Result<imap::Session<impl Read + Write>, String> {
    let connector = native_tls::TlsConnector::builder()
        .build()
        .map_err(|error| error.to_string())?;
    let client = imap::connect(
        (config.host.as_str(), config.port),
        config.host.as_str(),
        &connector,
    )
    .map_err(|error| error.to_string())?;
    client
        .login(&config.user, &config.pass)
        .map_err(|(error, _)| error.to_string())
}

fn plain_session(config: &MailConfig) -> Result<imap::Session<impl Read + Write>, String> {
    let stream = std::net::TcpStream::connect((config.host.as_str(), config.port))
        .map_err(|error| error.to_string())?;
    let mut client = imap::Client::new(stream);
    client.read_greeting().map_err(|error| error.to_string())?;
    client
        .login(&config.user, &config.pass)
        .map_err(|(error, _)| error.to_string())
}

/// Runs a block against a fresh session. The TLS and plain branches have
/// different stream types, so each branch calls the same body with its own
/// concrete session and logs out afterwards.
macro_rules! with_imap {
    ($config:expr, |$session:ident| $body:block) => {{
        let config = $config;
        if config.secure {
            let mut $session = tls_session(config)?;
            let result = (|| $body)();
            let _ = $session.logout();
            result
        } else {
            let mut $session = plain_session(config)?;
            let result = (|| $body)();
            let _ = $session.logout();
            result
        }
    }};
}

fn test_connection(config: &MailConfig) -> Result<(), String> {
    with_imap!(config, |session| {
        session
            .list(Some(""), Some("*"))
            .map_err(|error| error.to_string())?;
        Ok(())
    })
}

#[derive(Serialize)]
struct FolderRow {
    id: String,
    path: String,
    name: String,
    unseen: u32,
    count: u32,
}

fn attribute_text(attribute: &imap::types::NameAttribute) -> String {
    format!("{attribute:?}").to_lowercase()
}

fn folder_id(special: &[String], path: &str) -> Option<String> {
    if path.eq_ignore_ascii_case("INBOX") {
        return Some(String::from("inbox"));
    }
    for attribute in special {
        let id = if attribute.contains("inbox") {
            "inbox"
        } else if attribute.contains("sent") {
            "sent"
        } else if attribute.contains("draft") {
            "drafts"
        } else if attribute.contains("junk") || attribute.contains("spam") {
            "junk"
        } else if attribute.contains("trash") || attribute.contains("deleted") {
            "trash"
        } else if attribute.contains("archive") || attribute.contains("all") {
            "archive"
        } else {
            continue;
        };
        return Some(id.to_string());
    }
    let name = path.to_lowercase();
    let id = if name.contains("gesendet") || name.contains("sent") {
        "sent"
    } else if name.contains("entwurf") || name.contains("draft") {
        "drafts"
    } else if name.contains("junk") || name.contains("spam") {
        "junk"
    } else if name.contains("papierkorb") || name.contains("trash") || name.contains("gelöscht") {
        "trash"
    } else if name.contains("archiv") || name.contains("archive") {
        "archive"
    } else {
        return None;
    };
    Some(id.to_string())
}

fn list_folders(config: &MailConfig) -> Result<Vec<FolderRow>, String> {
    with_imap!(config, |session| {
        let names = session
            .list(Some(""), Some("*"))
            .map_err(|error| error.to_string())?;
        let mut rows = Vec::new();
        for name in names.iter() {
            let path = name.name().to_string();
            let special: Vec<String> = name
                .attributes()
                .iter()
                .map(attribute_text)
                .collect();
            let Some(id) = folder_id(&special, &path) else {
                continue;
            };
            let (mut unseen, mut count) = (0, 0);
            if let Ok(status) = session.status(&path, "(MESSAGES UNSEEN)") {
                unseen = status.unseen.unwrap_or(0) as u32;
                count = status.exists as u32;
            }
            rows.push(FolderRow {
                id,
                path: path.clone(),
                name: folder_name(&path),
                unseen,
                count,
            });
        }
        Ok(rows)
    })
}

fn folder_name(path: &str) -> String {
    path.rsplit('/')
        .next()
        .unwrap_or(path)
        .rsplit('.')
        .next()
        .unwrap_or(path)
        .to_string()
}

fn resolve_path<S: Read + Write>(
    session: &mut imap::Session<S>,
    folder: &str,
) -> Result<String, String> {
    if folder.eq_ignore_ascii_case("inbox") {
        return Ok(String::from("INBOX"));
    }
    let names = session
        .list(Some(""), Some("*"))
        .map_err(|error| error.to_string())?;
    for name in names.iter() {
        let path = name.name().to_string();
        let special: Vec<String> = name
            .attributes()
            .iter()
            .map(attribute_text)
            .collect();
        if folder_id(&special, &path).as_deref() == Some(folder) {
            return Ok(path);
        }
    }
    Ok(folder.to_string())
}

#[derive(Serialize)]
struct Address {
    name: String,
    address: String,
}

#[derive(Serialize)]
struct MessageRow {
    uid: u32,
    subject: String,
    from: Address,
    to: Vec<String>,
    cc: Vec<String>,
    date: i64,
    read: bool,
    starred: bool,
    size: u32,
}

fn envelope_addresses(addresses: Option<&[imap_proto::types::Address<'_>]>) -> Vec<Address> {
    addresses
        .map(|list| {
            list.iter()
                .map(|address| Address {
                    name: String::from_utf8_lossy(address.name.unwrap_or_default()).to_string(),
                    address: format!(
                        "{}@{}",
                        String::from_utf8_lossy(address.mailbox.unwrap_or_default()),
                        String::from_utf8_lossy(address.host.unwrap_or_default())
                    ),
                })
                .collect()
        })
        .unwrap_or_default()
}

fn flag_set(flags: &[imap::types::Flag], wanted: imap::types::Flag) -> bool {
    flags.iter().any(|flag| flag == &wanted)
}

fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_millis() as i64)
        .unwrap_or(0)
}

fn list_messages(config: &MailConfig, folder: &str, limit: usize) -> Result<Vec<MessageRow>, String> {
    with_imap!(config, |session| {
        let path = resolve_path(&mut session, folder)?;
        session.select(&path).map_err(|error| error.to_string())?;
        let fetches = session
            .fetch("1:*", "(UID FLAGS ENVELOPE RFC822.SIZE)")
            .map_err(|error| error.to_string())?;
        let mut rows: Vec<MessageRow> = fetches
            .iter()
            .map(|fetch| {
                let envelope = fetch.envelope();
                let from = envelope_addresses(envelope.and_then(|item| item.from.as_deref()))
                    .into_iter()
                    .next()
                    .unwrap_or(Address {
                        name: String::new(),
                        address: String::new(),
                    });
                let to = envelope_addresses(envelope.and_then(|item| item.to.as_deref()))
                    .into_iter()
                    .map(|item| item.address)
                    .filter(|item| !item.is_empty() && item != "@")
                    .collect();
                let cc = envelope_addresses(envelope.and_then(|item| item.cc.as_deref()))
                    .into_iter()
                    .map(|item| item.address)
                    .filter(|item| !item.is_empty() && item != "@")
                    .collect();
                MessageRow {
                    uid: fetch.uid.unwrap_or(0),
                    subject: envelope
                        .and_then(|item| item.subject)
                        .map(|subject| String::from_utf8_lossy(subject).to_string())
                        .filter(|subject| !subject.trim().is_empty())
                        .unwrap_or_else(|| String::from("(no subject)")),
                    from,
                    to,
                    cc,
                    date: fetch
                        .internal_date()
                        .map(|date| date.timestamp_millis())
                        .unwrap_or_else(now_ms),
                    read: flag_set(fetch.flags(), imap::types::Flag::Seen),
                    starred: flag_set(fetch.flags(), imap::types::Flag::Flagged),
                    size: fetch.size.unwrap_or(0),
                }
            })
            .collect();
        rows.retain(|row| row.uid != 0);
        rows.sort_by(|a, b| b.date.cmp(&a.date));
        rows.truncate(limit);
        Ok(rows)
    })
}

#[derive(Serialize)]
struct Attachment {
    name: String,
    size: usize,
}

fn read_message(config: &MailConfig, folder: &str, uid: u32) -> Result<Value, String> {
    with_imap!(config, |session| {
        let path = resolve_path(&mut session, folder)?;
        session.select(&path).map_err(|error| error.to_string())?;
        let fetches = session
            .uid_fetch(uid.to_string(), "(RFC822)")
            .map_err(|error| error.to_string())?;
        let body = fetches
            .iter()
            .find_map(|fetch| fetch.body())
            .ok_or_else(|| String::from("message not found"))?;
        let parsed = mail_parser::MessageParser::default()
            .parse(body)
            .ok_or_else(|| String::from("cannot parse message"))?;

        let from = parsed
            .from()
            .and_then(|address| address.first())
            .map(|address| Address {
                name: address.name().unwrap_or_default().to_string(),
                address: address.address().unwrap_or_default().to_string(),
            })
            .unwrap_or(Address {
                name: String::new(),
                address: String::new(),
            });
        let addresses = |address: Option<&mail_parser::Address>| -> Vec<String> {
            address
                .map(|address| {
                    address
                        .iter()
                        .filter_map(|entry| entry.address())
                        .map(|value| value.to_string())
                        .collect()
                })
                .unwrap_or_default()
        };
        let attachments: Vec<Attachment> = parsed
            .attachments()
            .map(|part| Attachment {
                name: part.attachment_name().unwrap_or("Attachment").to_string(),
                size: part.contents().len(),
            })
            .collect();

        Ok(json!({
            "subject": parsed
                .subject()
                .map(|subject| subject.to_string())
                .filter(|subject| !subject.trim().is_empty())
                .unwrap_or_else(|| String::from("(no subject)")),
            "from": from,
            "to": addresses(parsed.to()),
            "cc": addresses(parsed.cc()),
            "date": parsed
                .date()
                .map(|date| date.to_timestamp() * 1000)
                .unwrap_or_else(now_ms),
            "text": parsed.body_text(0).map(|text| text.to_string()).unwrap_or_default(),
            "html": parsed.body_html(0).map(|html| html.to_string()).unwrap_or_default(),
            "attachments": attachments,
        }))
    })
}

fn apply_action(config: &MailConfig, folder: &str, uid: &str, action: &str) -> Result<(), String> {
    with_imap!(config, |session| {
        let path = resolve_path(&mut session, folder)?;
        session.select(&path).map_err(|error| error.to_string())?;
        match action {
            "read" => session
                .uid_store(uid, "+FLAGS (\\Seen)")
                .map(|_| ())
                .map_err(|error| error.to_string()),
            "unread" => session
                .uid_store(uid, "-FLAGS (\\Seen)")
                .map(|_| ())
                .map_err(|error| error.to_string()),
            "star" => session
                .uid_store(uid, "+FLAGS (\\Flagged)")
                .map(|_| ())
                .map_err(|error| error.to_string()),
            "unstar" => session
                .uid_store(uid, "-FLAGS (\\Flagged)")
                .map(|_| ())
                .map_err(|error| error.to_string()),
            "trash" | "archive" | "inbox" => {
                let target = resolve_path(&mut session, action)?;
                session
                    .uid_mv(uid, target)
                    .map(|_| ())
                    .map_err(|error| error.to_string())
            }
            other => Err(format!("unknown action {other}")),
        }
    })
}

fn send_mail(config: &MailConfig, input: SendInput) -> Result<(), String> {
    use lettre::transport::smtp::authentication::Credentials;
    use lettre::transport::smtp::client::{Tls, TlsParameters};
    use lettre::{Message, SmtpTransport, Transport};

    let split = |value: Option<String>| -> Vec<String> {
        value
            .unwrap_or_default()
            .split([',', ';'])
            .map(|item| item.trim().to_string())
            .filter(|item| item.contains('@'))
            .collect()
    };
    let to = split(input.to);
    let cc = split(input.cc);
    let bcc = split(input.bcc);
    if to.is_empty() && cc.is_empty() && bcc.is_empty() {
        return Err(String::from("at least one recipient is required"));
    }

    let mut builder = Message::builder().from(
        config
            .user
            .parse()
            .map_err(|error| format!("invalid sender: {error}"))?,
    );
    for address in &to {
        builder = builder.to(address
            .parse()
            .map_err(|error| format!("invalid recipient {address}: {error}"))?);
    }
    for address in &cc {
        builder = builder.cc(address
            .parse()
            .map_err(|error| format!("invalid cc {address}: {error}"))?);
    }
    for address in &bcc {
        builder = builder.bcc(address
            .parse()
            .map_err(|error| format!("invalid bcc {address}: {error}"))?);
    }
    let message = builder
        .subject(
            input
                .subject
                .filter(|subject| !subject.trim().is_empty())
                .unwrap_or_else(|| String::from("(no subject)")),
        )
        .body(input.text.unwrap_or_default())
        .map_err(|error| error.to_string())?;

    let tls = if config.smtp_secure || config.smtp_port == 587 {
        let parameters = TlsParameters::new(config.smtp_host.clone())
            .map_err(|error| error.to_string())?;
        if config.smtp_secure {
            Tls::Wrapper(parameters)
        } else {
            Tls::Required(parameters)
        }
    } else {
        Tls::None
    };
    let mailer = SmtpTransport::builder_dangerous(&config.smtp_host)
        .port(config.smtp_port)
        .tls(tls)
        .credentials(Credentials::new(config.user.clone(), config.pass.clone()))
        .build();
    mailer
        .send(&message)
        .map(|_| ())
        .map_err(|error| error.to_string())
}
