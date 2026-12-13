//! Yahoo Finance bridge for the stock widget.
//!
//! Yahoo's chart endpoint has no CORS headers, so the browser cannot read it
//! directly. This proxy returns a normalised quote with a sparkline. No key
//! and no credentials.

use axum::{
    extract::Query,
    http::{header, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

const BASE: &str = "https://query1.finance.yahoo.com/v8/finance/chart/";

#[derive(Deserialize)]
pub struct QuoteQuery {
    symbol: Option<String>,
    range: Option<String>,
}

#[derive(Serialize)]
struct Point {
    t: i64,
    c: f64,
}

#[derive(Serialize)]
pub struct Quote {
    symbol: String,
    name: String,
    currency: String,
    exchange: String,
    price: Option<f64>,
    previous: Option<f64>,
    change: Option<f64>,
    #[serde(rename = "changePercent")]
    change_percent: Option<f64>,
    #[serde(rename = "marketTime")]
    market_time: i64,
    points: Vec<Point>,
}

fn interval(range: &str) -> &'static str {
    match range {
        "1d" => "5m",
        "5d" => "30m",
        "1y" => "1wk",
        "5y" => "1mo",
        _ => "1d",
    }
}

fn valid_range(range: &str) -> bool {
    matches!(range, "1d" | "5d" | "1mo" | "3mo" | "6mo" | "1y" | "5y")
}

/// Rounds like the old JavaScript bridge: `Math.round(value * 10^n) / 10^n`.
fn round(value: Option<f64>, digits: u32) -> Option<f64> {
    let value = value?;
    if !value.is_finite() {
        return None;
    }
    let factor = 10f64.powi(digits as i32);
    Some((value * factor).round() / factor)
}

fn text(value: Option<&Value>) -> Option<String> {
    value.and_then(|value| value.as_str()).map(|value| value.to_string())
}

fn number(value: Option<&Value>) -> Option<f64> {
    value.and_then(|value| value.as_f64())
}

fn normalise(payload: &Value, symbol: &str) -> Result<Quote, String> {
    let chart = payload.get("chart").ok_or("Keine Kursdaten gefunden")?;
    let result = chart
        .get("result")
        .and_then(|result| result.get(0))
        .ok_or_else(|| {
            text(chart.get("error").and_then(|error| error.get("description")))
                .unwrap_or_else(|| String::from("Keine Kursdaten gefunden"))
        })?;
    let meta = result.get("meta").ok_or("Keine Kursdaten gefunden")?;

    let closes: Vec<Value> = result
        .get("indicators")
        .and_then(|indicators| indicators.get("quote"))
        .and_then(|quote| quote.get(0))
        .and_then(|quote| quote.get("close"))
        .and_then(|close| close.as_array())
        .cloned()
        .unwrap_or_default();
    let stamps: Vec<Value> = result
        .get("timestamp")
        .and_then(|timestamp| timestamp.as_array())
        .cloned()
        .unwrap_or_default();

    let mut points = Vec::new();
    for (index, stamp) in stamps.iter().enumerate() {
        let Some(close) = closes.get(index).and_then(|close| close.as_f64()) else {
            continue;
        };
        let Some(time) = stamp.as_i64() else { continue };
        points.push(Point { t: time, c: close });
    }

    let price = round(number(meta.get("regularMarketPrice")), 2)
        .or_else(|| round(points.last().map(|point| point.c), 2));
    let previous = round(
        number(meta.get("chartPreviousClose")).or_else(|| number(meta.get("previousClose"))),
        2,
    )
    .or_else(|| {
        points
            .iter()
            .rev()
            .nth(1)
            .map(|point| point.c)
            .and_then(|close| round(Some(close), 2))
    });
    let change = match (price, previous) {
        (Some(price), Some(previous)) => round(Some(price - previous), 2),
        _ => None,
    };
    let change_percent = match (change, previous) {
        (Some(change), Some(previous)) if previous != 0.0 => {
            round(Some(change / previous * 100.0), 3)
        }
        _ => round(number(meta.get("regularMarketChangePercent")), 3),
    };

    Ok(Quote {
        symbol: text(meta.get("symbol")).unwrap_or_else(|| symbol.to_string()).to_uppercase(),
        name: text(meta.get("longName"))
            .or_else(|| text(meta.get("shortName")))
            .or_else(|| text(meta.get("symbol")))
            .unwrap_or_else(|| symbol.to_string()),
        currency: text(meta.get("currency")).unwrap_or_default(),
        exchange: text(meta.get("fullExchangeName"))
            .or_else(|| text(meta.get("exchangeName")))
            .unwrap_or_default(),
        price,
        previous,
        change,
        change_percent,
        market_time: number(meta.get("regularMarketTime"))
            .map(|time| (time * 1000.0) as i64)
            .unwrap_or_else(now_ms),
        points,
    })
}

fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_millis() as i64)
        .unwrap_or(0)
}

fn valid_symbol(symbol: &str) -> bool {
    !symbol.is_empty()
        && symbol.len() <= 24
        && symbol
            .chars()
            .all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || matches!(c, '.' | '^' | '=' | '-'))
}

pub async fn quote(Query(query): Query<QuoteQuery>) -> Response {
    let symbol = query
        .symbol
        .unwrap_or_default()
        .trim()
        .to_uppercase();
    if !valid_symbol(&symbol) {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "Invalid symbol" })),
        )
            .into_response();
    }
    let range = query
        .range
        .filter(|range| valid_range(range))
        .unwrap_or_else(|| String::from("1mo"));

    let client = match reqwest::Client::builder()
        .user_agent(
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 \
             (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
        )
        .build()
    {
        Ok(client) => client,
        Err(error) => return gateway(error.to_string()),
    };
    let url = format!(
        "{BASE}{}?range={}&interval={}",
        url_encode(&symbol),
        range,
        interval(&range)
    );
    let response = match client
        .get(url)
        .header(reqwest::header::ACCEPT, "application/json")
        .send()
        .await
    {
        Ok(response) => response,
        Err(error) => return gateway(error.to_string()),
    };
    let status = response.status();
    if !status.is_success() {
        let code = if status == reqwest::StatusCode::NOT_FOUND {
            StatusCode::NOT_FOUND
        } else {
            StatusCode::BAD_GATEWAY
        };
        return (
            code,
            Json(json!({ "error": format!("Yahoo Finance answered with {}", status.as_u16()) })),
        )
            .into_response();
    }
    let payload: Value = match response.json().await {
        Ok(payload) => payload,
        Err(error) => return gateway(error.to_string()),
    };
    match normalise(&payload, &symbol) {
        Ok(quote) => (
            StatusCode::OK,
            [(header::CACHE_CONTROL, "public, max-age=30")],
            Json(quote),
        )
            .into_response(),
        Err(message) => gateway(message),
    }
}

fn gateway(message: impl Into<String>) -> Response {
    (StatusCode::BAD_GATEWAY, Json(json!({ "error": message.into() }))).into_response()
}

/// Percent-encodes a symbol for the Yahoo path (same as `encodeURIComponent`).
fn url_encode(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for byte in value.bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.' | b'!' | b'~' | b'*' | b'\'' | b'(' | b')') {
            out.push(byte as char);
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
    }
    out
}
