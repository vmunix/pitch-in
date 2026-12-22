//! Pitch In. Same page, requests and published shift records as the Worker.
use axum::{
    Json, Router,
    body::to_bytes,
    extract::{Request, State},
    http::{Method, StatusCode},
    response::{Html, IntoResponse, Response},
};
use icu_normalizer::ComposingNormalizer;
use ramdb_objects::{Objects, service::Batched, valid_id};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{env, path::PathBuf};

#[derive(Default, Serialize, Deserialize)]
struct Shift {
    title: String,
    limit: u8,
    names: Vec<String>,
}

enum Command {
    Create(String, u8),
    Join(String),
    Cancel(String),
}

fn normalize(text: &Value, max: usize) -> Option<String> {
    let text = ComposingNormalizer::new_nfc().normalize(text.as_str()?);
    // Match ECMAScript whitespace and length in UTF-16 code units.
    let words = text.split(|c: char| c == '\u{feff}' || (c.is_whitespace() && c != '\u{85}'));
    let value = words
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join(" ");
    (!value.is_empty() && value.encode_utf16().count() <= max).then_some(value)
}

fn parse(action: &str, body: &Value) -> Option<Command> {
    match action {
        "create" => {
            let limit = body["limit"].as_f64()?;
            if limit.fract() != 0. || !(1.0..=24.0).contains(&limit) {
                return None;
            }
            Some(Command::Create(normalize(&body["title"], 80)?, limit as u8))
        }
        "join" => Some(Command::Join(normalize(&body["name"], 40)?)),
        "cancel" => Some(Command::Cancel(normalize(&body["name"], 40)?)),
        _ => None,
    }
}

type Reply = (u16, Value);

fn decide(shift: &mut Shift, command: Command) -> Reply {
    let (name, cancel) = match command {
        Command::Create(title, limit) => {
            if !shift.title.is_empty() {
                return (409, json!({"error":"This link is already in use."}));
            }
            shift.title = title;
            shift.limit = limit;
            return (201, json!({"shift":shift}));
        }
        Command::Join(name) => (name, false),
        Command::Cancel(name) => (name, true),
    };
    if shift.title.is_empty() {
        return missing();
    }
    let lower = name.to_lowercase();
    let index = shift.names.iter().position(|n| n.to_lowercase() == lower);
    let message = match (cancel, index) {
        (true, Some(i)) => {
            shift.names.remove(i);
            "Signup cancelled."
        }
        (true, None) => "Name already absent.",
        (false, Some(_)) => "This name is already signed up.",
        (false, None) => {
            if shift.names.len() >= shift.limit as usize {
                return (409, json!({"shift":shift,"error":"This shift is full."}));
            }
            shift.names.push(name);
            "You're on the list!"
        }
    };
    (200, json!({"shift":shift,"message":message}))
}

fn missing() -> Reply {
    (404, json!({"error":"Shift not found."}))
}

fn respond((code, body): Reply) -> Response {
    (
        StatusCode::from_u16(code).unwrap(),
        [("cache-control", "no-store")],
        Json(body),
    )
        .into_response()
}

async fn handle(State(shifts): State<Batched<Shift>>, req: Request) -> Response {
    let path = req.uri().path();
    let valid = |id: &str| id.len() <= 34 && valid_id(id);
    if path == "/" || path.strip_prefix("/s/").is_some_and(valid) {
        return Html(include_str!("index.html")).into_response();
    }
    if path == "/health" {
        return Json(true).into_response();
    }
    let unknown = || respond((404, json!({"error":"Unknown route."})));
    let Some(rest) = path.strip_prefix("/api/") else {
        return unknown();
    };
    let (slug, action) = rest
        .split_once('/')
        .map_or((rest, None), |(s, a)| (s, Some(a)));
    if !valid(slug) || !matches!(action, None | Some("create" | "join" | "cancel")) {
        return unknown();
    }
    if req.method()
        != if action.is_some() {
            Method::POST
        } else {
            Method::GET
        }
    {
        return respond((405, json!({"error":"Wrong method."})));
    }
    let id = format!("shift-{slug}");
    let result = if let Some(action) = action {
        let action = action.to_owned();
        let input = to_bytes(req.into_body(), 65536)
            .await
            .ok()
            .and_then(|bytes| serde_json::from_slice(&bytes).ok());
        let Some(command) = input.and_then(|value| parse(&action, &value)) else {
            return respond((400, json!({"error":"Check your entry and try again."})));
        };
        shifts
            .update(&id, move |shift| Ok(decide(shift, command)))
            .await
    } else {
        shifts.read(&id).await.map(|shift| {
            if shift.title.is_empty() {
                missing()
            } else {
                (200, json!({"shift":shift}))
            }
        })
    };
    respond(result.unwrap_or_else(|_| {
        (
            503,
            json!({"error":"Couldn't confirm the result. Check the roster before trying again."}),
        )
    }))
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let port = env::var("PORT")
        .unwrap_or_else(|_| "8787".into())
        .parse::<u16>()?;
    let socket = std::net::TcpListener::bind(("127.0.0.1", port))?;
    socket.set_nonblocking(true)?;
    let args: Vec<_> = env::args().skip(1).collect();
    let shifts = match args.as_slice() {
        [dir] if !dir.starts_with("--") => {
            let root = PathBuf::from(dir);
            std::fs::create_dir_all(&root)?;
            Objects::open(root.join("db"), root.join("bucket"))?
        }
        #[cfg(feature = "s3")]
        [mode, expected] if mode == "--bucket" => {
            let (epoch, lsn) = expected.split_once(':').ok_or("expected epoch:lsn")?;
            Objects::takeover(
                &env::var("RAMDB_BUCKET")?,
                &env::var("RAMDB_PREFIX")?,
                epoch.parse()?,
                Some(lsn.parse()?),
                env::temp_dir(),
            )?
        }
        _ => {
            return Err("usage: pitch-in LOCAL_DIR | --bucket EXPECTED_EPOCH:LSN".into());
        }
    };
    let app = Router::new()
        .fallback(handle)
        .with_state(Batched::start(shifts, 32)?);
    tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()?
        .block_on(async {
            let listener = tokio::net::TcpListener::from_std(socket)?;
            println!("Pitch In on http://{}", listener.local_addr()?);
            axum::serve(listener, app).await
        })?;
    Ok(())
}
