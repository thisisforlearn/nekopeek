//! nekopeek backend: discovers the local OpenCode V2 service, proxies its
//! session API to the web frontend, and forwards live events.
//!
//! The frontend never talks to OpenCode directly: the shared service may
//! require auth headers, and CORS applies in a WebView. All HTTP goes
//! through the helpers in this file over loopback only.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use base64::{engine::general_purpose::STANDARD, Engine as _};
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager, State};

const USER_AGENT: &str = "nekopeek/0.1.0";
const DISCOVERY_TTL: Duration = Duration::from_secs(30);
const MAX_PROMPT_CHARS: usize = 8000;

// ---------------------------------------------------------------------------
// DTOs shared with the frontend
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SessionView {
    pub id: String,
    pub title: String,
    pub agent: String,
    pub model_id: String,
    pub is_running: bool,
    pub state_type: String,
    pub busy_ms: Option<i64>,
    pub created_ms: Option<i64>,
    pub updated_ms: Option<i64>,
    pub tokens_input: i64,
    pub tokens_output: i64,
    pub directory_name: String,
    pub directory: String,
    pub has_parent: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct Snapshot {
    pub online: bool,
    pub endpoint: Option<String>,
    pub version: Option<String>,
    pub pending_permissions: u64,
    pub sessions: Vec<SessionView>,
    pub error: Option<String>,
    pub server_now_ms: i64,
}

// ---------------------------------------------------------------------------
// Endpoint discovery
// ---------------------------------------------------------------------------

#[derive(Clone)]
struct Endpoint {
    base_url: String,
    /// Service password -> HTTP Basic `opencode:<password>` (the V2
    /// shared-service auth; see docs/research/api-contract.md).
    password: Option<String>,
    token: Option<String>,
    source: &'static str,
}

impl Endpoint {
    fn headers(&self) -> Vec<(String, String)> {
        let mut h = vec![
            ("accept".into(), "application/json".into()),
            ("user-agent".into(), USER_AGENT.into()),
        ];
        if let Some(p) = &self.password {
            if !p.is_empty() {
                let basic = STANDARD.encode(format!("opencode:{p}"));
                h.push(("authorization".into(), format!("Basic {basic}")));
            }
        } else if let Some(t) = &self.token {
            if !t.is_empty() {
                h.push(("authorization".into(), format!("Bearer {t}")));
            }
        }
        h
    }
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

/// Recursively pull a plausible base URL (or port), auth token, and
/// service password from a service-registration JSON document of
/// unknown exact shape. Returns (url, token, password, port).
fn parse_registration(
    doc: &Value,
) -> (Option<String>, Option<String>, Option<String>, Option<u16>) {
    let mut url: Option<String> = None;
    let mut token: Option<String> = None;
    let mut password: Option<String> = None;
    let mut port: Option<u16> = None;

    fn walk(
        v: &Value,
        url: &mut Option<String>,
        token: &mut Option<String>,
        password: &mut Option<String>,
        port: &mut Option<u16>,
    ) {
        match v {
            Value::Object(map) => {
                for (k, val) in map {
                    let key = k.to_ascii_lowercase();
                    match val {
                        Value::String(s)
                            if url.is_none()
                                && (key.contains("url")
                                    || key == "endpoint"
                                    || key.contains("address"))
                                && (s.starts_with("http://") || s.starts_with("https://")) =>
                        {
                            *url = Some(s.trim_end_matches('/').to_string());
                        }
                        Value::String(s)
                            if password.is_none()
                                && matches!(
                                    key.as_str(),
                                    "password" | "passwd" | "servicepassword" | "service_password"
                                ) =>
                        {
                            if !s.is_empty() {
                                *password = Some(s.clone());
                            }
                        }
                        Value::String(s)
                            if token.is_none()
                                && matches!(
                                    key.as_str(),
                                    "token"
                                        | "authtoken"
                                        | "auth_token"
                                        | "accesstoken"
                                        | "access_token"
                                        | "secret"
                                        | "key"
                                ) =>
                        {
                            if !s.is_empty() {
                                *token = Some(s.clone());
                            }
                        }
                        Value::Number(n) if port.is_none() && key == "port" => {
                            if let Some(p) = n.as_u64().filter(|p| *p > 0 && *p < 65536) {
                                *port = Some(p as u16);
                            }
                        }
                        _ => {}
                    }
                    walk(val, url, token, password, port);
                }
            }
            Value::Array(items) => {
                for item in items {
                    if url.is_none() {
                        if let Value::String(s) = item {
                            if s.starts_with("http://") || s.starts_with("https://") {
                                *url = Some(s.trim_end_matches('/').to_string());
                                continue;
                            }
                        }
                    }
                    walk(item, url, token, password, port);
                }
            }
            _ => {}
        }
    }
    walk(doc, &mut url, &mut token, &mut password, &mut port);
    (url, token, password, port)
}

fn registration_candidates() -> Vec<PathBuf> {
    let mut paths = Vec::new();
    let local = std::env::var_os("LOCALAPPDATA");
    let appdata = std::env::var_os("APPDATA");
    let home = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME"));
    let xdg_runtime = std::env::var_os("XDG_RUNTIME_DIR");
    let xdg_state = std::env::var_os("XDG_STATE_HOME");

    let rel = ["opencode", "service.json"];
    if let Some(l) = &local {
        paths.push(PathBuf::from(l).join(rel[0]).join(rel[1]));
    }
    if let Some(a) = &appdata {
        paths.push(PathBuf::from(a).join(rel[0]).join(rel[1]));
    }
    if let Some(h) = &home {
        // The live shared-service registration lives in .local/state on
        // this machine (fields: id, version, url, pid, password).
        paths.push(PathBuf::from(h).join(".local/state/opencode/service.json"));
        paths.push(PathBuf::from(h).join(".local/share/opencode/service.json"));
        paths.push(PathBuf::from(h).join(".config/opencode/service.json"));
    }
    if let Some(x) = &xdg_runtime {
        paths.push(PathBuf::from(x).join("opencode/service.json"));
    }
    if let Some(x) = &xdg_state {
        paths.push(PathBuf::from(x).join("opencode/service.json"));
    }
    // NOTE: no %TEMP% or home-root candidates. Those locations are
    // world-writable/plantable; a planted service.json there must never
    // be allowed to harvest the Basic-auth password (round1 F-01).
    paths
}

/// True only for loopback hosts. Registration/CLI candidates MUST pass
/// this before any password is sent to them; the env override is the
/// single explicit exception (the user configured it themselves).
fn is_loopback_url(url: &str) -> bool {
    // Strict parse (round2 F-01): no userinfo (http://127.0.0.1@evil),
    // no DNS names that merely start with "127.", host must be exactly
    // 127.0.0.1 / localhost / [::1].
    let Some((scheme, rest)) = url.split_once("://") else {
        return false;
    };
    if !scheme.eq_ignore_ascii_case("http") && !scheme.eq_ignore_ascii_case("https") {
        return false;
    }
    let authority = rest.split('/').next().unwrap_or("");
    if authority.is_empty() || authority.contains('@') {
        return false;
    }
    let host = if let Some(stripped) = authority.strip_prefix('[') {
        stripped.split(']').next().unwrap_or("")
    } else {
        authority.split(':').next().unwrap_or("")
    };
    host.eq_ignore_ascii_case("localhost") || host == "127.0.0.1" || host == "::1"
}

fn discover_from_files() -> Option<Endpoint> {
    if let Ok(url) = std::env::var("NEKOPEEK_OPENCODE_URL") {
        let url = url.trim().trim_end_matches('/');
        if url.starts_with("http://") || url.starts_with("https://") {
            return Some(Endpoint {
                base_url: url.to_string(),
                // Only the PASSWORD var is honored (round2): it is sent
                // as Basic opencode:<password>. No token conflation.
                password: std::env::var("NEKOPEEK_OPENCODE_PASSWORD")
                    .ok()
                    .filter(|s| !s.is_empty()),
                token: None,
                source: "env",
            });
        }
    }
    // Password and URL must come from the SAME file. Cross-file pairing
    // would let a planted file harvest the real password (round1 F-01).
    for path in registration_candidates() {
        let Ok(text) = std::fs::read_to_string(&path) else {
            continue;
        };
        if text.len() > 64 * 1024 {
            continue;
        }
        let Ok(doc) = serde_json::from_str::<Value>(&text) else {
            continue;
        };
        let (url, token, password, port) = parse_registration(&doc);
        if let Some(mut u) = url {
            // The service binds 0.0.0.0 but loopback is the safe dial target.
            if u.contains("://0.0.0.0") {
                u = u.replace("://0.0.0.0", "://127.0.0.1");
            }
            if !is_loopback_url(&u) {
                continue;
            }
            return Some(Endpoint {
                base_url: u,
                password,
                token,
                source: "registration",
            });
        }
        if let Some(p) = port {
            return Some(Endpoint {
                base_url: format!("http://127.0.0.1:{p}"),
                password,
                token,
                source: "registration",
            });
        }
    }
    None
}

async fn discover_from_cli() -> Option<Endpoint> {
    // Bounded (2s) and async: a hung `opencode` must never stall a poll.
    let mut cmd = tokio::process::Command::new("opencode");
    cmd.args(["service", "status"])
        // Timeout must actually kill the child (round2 F-04).
        .kill_on_drop(true);
    if let Some(home) = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME")) {
        cmd.current_dir(home);
    }
    let out = tokio::time::timeout(Duration::from_secs(2), cmd.output())
        .await
        .ok()?
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&out.stdout);
    for line in text.lines() {
        let line = line.trim();
        if (line.starts_with("http://") || line.starts_with("https://")) && is_loopback_url(line) {
            return Some(Endpoint {
                base_url: line.trim_end_matches('/').to_string(),
                password: None,
                token: None,
                source: "cli",
            });
        }
    }
    None
}

const MISS_TTL_MS: i64 = 10_000;
const MAX_BODY_BYTES: usize = 4 * 1024 * 1024;

struct ClientState {
    http: reqwest::Client,
    /// Dedicated client for the SSE stream: NO total timeout (the stream
    /// is long-lived by design); idle detection is done in the loop.
    stream_http: reqwest::Client,
    cached: Mutex<Option<(Endpoint, String, i64)>>,
    miss_until_ms: Mutex<i64>,
    /// Single-flight discovery lock (round2): concurrent snapshot calls
    /// must not race discovery or clobber a peer's fresh cache entry.
    discovery_lock: tokio::sync::Mutex<()>,
}

impl ClientState {
    fn new() -> Self {
        // Redirects disabled: a redirect must never launder trust
        // (round2) nor carry the Authorization header elsewhere.
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(4))
            .connect_timeout(Duration::from_secs(2))
            .redirect(reqwest::redirect::Policy::none())
            .user_agent(USER_AGENT)
            .build()
            .unwrap_or_default();
        let stream_http = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(5))
            .redirect(reqwest::redirect::Policy::none())
            .user_agent(USER_AGENT)
            .build()
            .unwrap_or_default();
        Self {
            http,
            stream_http,
            cached: Mutex::new(None),
            miss_until_ms: Mutex::new(0),
            discovery_lock: tokio::sync::Mutex::new(()),
        }
    }

    /// Drop the cached endpoint so the next call re-discovers at once
    /// (failure-driven invalidation; round2 stale-endpoint recovery).
    fn invalidate(&self) {
        if let Ok(mut cache) = self.cached.lock() {
            *cache = None;
        }
        if let Ok(mut miss) = self.miss_until_ms.lock() {
            *miss = 0;
        }
    }

    async fn verify(&self, ep: &Endpoint) -> Option<String> {
        let url = format!("{}/api/info", ep.base_url);
        let mut req = self.http.get(&url);
        for (k, v) in ep.headers() {
            req = req.header(k, v);
        }
        let resp = req.send().await.ok()?;
        if !resp.status().is_success() {
            return None;
        }
        let body = read_limited(resp, 256 * 1024).await.ok()?;
        let doc: Value = serde_json::from_slice(&body).ok()?;
        // Strict: a real OpenCode V2 service reports a numeric version
        // like "2.5.1". Any 2xx JSON is NOT enough (round1 F-03).
        let version = doc.get("version")?.as_str()?;
        if version.is_empty() || !version.starts_with(|c: char| c.is_ascii_digit()) {
            return None;
        }
        Some(version.to_string())
    }

    async fn try_candidate(&self, cand: Endpoint) -> Option<(Endpoint, String)> {
        // Loopback allowlist for everything except the explicit
        // env override (round1 F-01 / round2 strict parse).
        if cand.source != "env" && !is_loopback_url(&cand.base_url) {
            return None;
        }
        let version = self.verify(&cand).await?;
        if let Ok(mut cache) = self.cached.lock() {
            *cache = Some((cand.clone(), version.clone(), now_ms()));
        }
        Some((cand, version))
    }

    async fn endpoint(&self) -> Option<(Endpoint, Option<String>)> {
        // Fast path: clone the cached endpoint out of the lock BEFORE
        // any await. A fresh hit is trusted for the TTL window WITHOUT
        // a network verify (round1 C-03); dead endpoints are evicted
        // by failure-driven invalidation in get_snapshot.
        let cached_hit: Option<(Endpoint, String)> = match self.cached.lock() {
            Ok(cache) => cache.as_ref().and_then(|(ep, ver, at)| {
                if now_ms() - at < DISCOVERY_TTL.as_millis() as i64 {
                    Some((ep.clone(), ver.clone()))
                } else {
                    None
                }
            }),
            Err(_) => None,
        };
        if let Some((ep, ver)) = cached_hit {
            return Some((ep, Some(ver)));
        }
        let miss_until = self.miss_until_ms.lock().map(|g| *g).unwrap_or(0);
        if now_ms() < miss_until {
            return None;
        }
        // Single-flight discovery (round2): one caller discovers, the
        // rest re-check the cache after acquiring the lock.
        let _guard = self.discovery_lock.lock().await;
        let cached_hit: Option<(Endpoint, String)> = match self.cached.lock() {
            Ok(cache) => cache.as_ref().and_then(|(ep, ver, at)| {
                if now_ms() - at < DISCOVERY_TTL.as_millis() as i64 {
                    Some((ep.clone(), ver.clone()))
                } else {
                    None
                }
            }),
            Err(_) => None,
        };
        if let Some((ep, ver)) = cached_hit {
            return Some((ep, Some(ver)));
        }
        let miss_until = self.miss_until_ms.lock().map(|g| *g).unwrap_or(0);
        if now_ms() < miss_until {
            return None;
        }
        // Lazy sequence (round2): CLI is spawned ONLY if the
        // registration-file candidate is missing or fails verify.
        if let Some(e) = discover_from_files() {
            if let Some((ep, ver)) = self.try_candidate(e).await {
                return Some((ep, Some(ver)));
            }
        }
        if let Some(e) = discover_from_cli().await {
            if let Some((ep, ver)) = self.try_candidate(e).await {
                return Some((ep, Some(ver)));
            }
        }
        let default_ep = Endpoint {
            base_url: "http://127.0.0.1:4096".into(),
            password: None,
            token: None,
            source: "default-port",
        };
        if let Some((ep, ver)) = self.try_candidate(default_ep).await {
            return Some((ep, Some(ver)));
        }
        if let Ok(mut miss) = self.miss_until_ms.lock() {
            *miss = now_ms() + MISS_TTL_MS;
        }
        if let Ok(mut cache) = self.cached.lock() {
            *cache = None;
        }
        None
    }

    async fn get_json(&self, ep: &Endpoint, path: &str) -> Result<Value, String> {
        let url = format!("{}{}", ep.base_url, path);
        let mut req = self.http.get(&url);
        for (k, v) in ep.headers() {
            req = req.header(k, v);
        }
        let resp = req.send().await.map_err(|e| e.to_string())?;
        let status = resp.status();
        let bytes = read_limited(resp, MAX_BODY_BYTES)
            .await
            .map_err(|e| format!("{path}: {e}"))?;
        if !status.is_success() {
            return Err(format!(
                "{path} -> HTTP {status}: {}",
                truncate(&String::from_utf8_lossy(&bytes), 200)
            ));
        }
        serde_json::from_slice(&bytes).map_err(|e| format!("{path}: invalid JSON: {e}"))
    }

    async fn post_json(&self, ep: &Endpoint, path: &str, payload: &Value) -> Result<Value, String> {
        let url = format!("{}{}", ep.base_url, path);
        let mut req = self.http.post(&url).json(payload);
        for (k, v) in ep.headers() {
            req = req.header(k, v);
        }
        let resp = req.send().await.map_err(|e| e.to_string())?;
        let status = resp.status();
        let bytes = read_limited(resp, MAX_BODY_BYTES)
            .await
            .map_err(|e| format!("{path}: {e}"))?;
        if !status.is_success() {
            return Err(format!(
                "{path} -> HTTP {status}: {}",
                truncate(&String::from_utf8_lossy(&bytes), 300)
            ));
        }
        if bytes.is_empty() {
            return Ok(Value::Null);
        }
        Ok(serde_json::from_slice(&bytes).unwrap_or(Value::Null))
    }
}

/// Read a response body with a hard cap enforced DURING streaming
/// (round2): memory stays bounded no matter what the peer sends.
async fn read_limited(mut resp: reqwest::Response, cap: usize) -> Result<Vec<u8>, String> {
    let mut buf: Vec<u8> = Vec::new();
    while let Some(chunk) = resp.chunk().await.map_err(|e| e.to_string())? {
        if buf.len() + chunk.len() > cap {
            return Err(format!("response too large (>{cap} bytes)"));
        }
        buf.extend_from_slice(&chunk);
    }
    Ok(buf)
}

/// Session ids are server-issued (`ses_...`); anything else (path
/// separators, `?`, `#`, `%`, spaces, dots) is rejected outright and
/// the id is additionally percent-encoded before hitting the URL.
fn valid_session_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 128
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
}

fn truncate(s: &str, n: usize) -> String {
    s.chars().take(n).collect()
}

fn urlencode(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char)
            }
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

// ---------------------------------------------------------------------------
// Payload parsing (tolerant to envelope differences)
// ---------------------------------------------------------------------------

fn data_array(v: &Value) -> Vec<Value> {
    match v {
        Value::Array(a) => a.clone(),
        Value::Object(m) => match m.get("data") {
            Some(Value::Array(a)) => a.clone(),
            Some(Value::Object(_)) => vec![v.clone()],
            _ => vec![v.clone()],
        },
        _ => Vec::new(),
    }
}

/// Active sessions arrive as {"data": {id: {"type": "running"}}} (V2.5.1
/// observed live) but also tolerate {"id": {...}} and bare arrays.
fn parse_active(v: &Value) -> HashMap<String, String> {
    let mut out = HashMap::new();
    let root = v.get("data").unwrap_or(v);
    match root {
        Value::Object(map) => {
            for (id, val) in map {
                let t = val
                    .get("type")
                    .and_then(Value::as_str)
                    .unwrap_or("running")
                    .to_string();
                out.insert(id.clone(), t);
            }
        }
        Value::Array(items) => {
            for item in items {
                match item {
                    Value::String(id) => {
                        out.insert(id.clone(), "running".into());
                    }
                    Value::Object(o) => {
                        if let Some(id) = o.get("id").and_then(Value::as_str) {
                            let t = o
                                .get("type")
                                .or_else(|| o.get("status"))
                                .and_then(Value::as_str)
                                .unwrap_or("running")
                                .to_string();
                            out.insert(id.to_string(), t);
                        }
                    }
                    _ => {}
                }
            }
        }
        _ => {}
    }
    out
}

fn get_i64(v: &Value, key: &str) -> Option<i64> {
    v.get(key)
        .and_then(Value::as_i64)
        .or_else(|| v.get(key).and_then(Value::as_u64).map(|n| n as i64))
}

fn parse_session(v: &Value, active: &HashMap<String, String>) -> Option<SessionView> {
    let id = v.get("id")?.as_str()?.to_string();
    let state_type = active.get(&id).cloned().unwrap_or_else(|| "idle".into());
    let tokens = v.get("tokens").cloned().unwrap_or(Value::Null);
    let time = v.get("time").cloned().unwrap_or(Value::Null);
    let model_id = v
        .get("model")
        .and_then(|m| m.get("id"))
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let directory_name = v
        .get("location")
        .and_then(|l| l.get("directory"))
        .and_then(Value::as_str)
        .map(|d| {
            d.rsplit(['\\', '/'])
                .next()
                .filter(|s| !s.is_empty())
                .unwrap_or(d)
                .to_string()
        })
        .unwrap_or_default();
    Some(SessionView {
        title: v
            .get("title")
            .and_then(Value::as_str)
            .unwrap_or("(untitled session)")
            .to_string(),
        agent: v
            .get("agent")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string(),
        is_running: state_type == "running",
        state_type,
        busy_ms: get_i64(&time, "busy"),
        created_ms: get_i64(&time, "created"),
        updated_ms: get_i64(&time, "updated"),
        tokens_input: get_i64(&tokens, "input").unwrap_or(0),
        tokens_output: get_i64(&tokens, "output").unwrap_or(0),
        directory_name,
        directory: v
            .get("location")
            .and_then(|l| l.get("directory"))
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_string(),
        has_parent: v
            .get("parentID")
            .is_some_and(|p| p.as_str().is_some_and(|s| !s.is_empty())),
        model_id,
        id,
    })
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

#[tauri::command]
async fn get_snapshot(state: State<'_, ClientState>) -> Result<Snapshot, String> {
    let server_now_ms = now_ms();
    let Some((ep, version)) = state.endpoint().await else {
        return Ok(Snapshot {
            online: false,
            endpoint: None,
            version: None,
            pending_permissions: 0,
            sessions: Vec::new(),
            error: Some("OpenCode service not found. Is OpenCode running?".into()),
            server_now_ms,
        });
    };
    let (active_res, sessions_res, perm_res) = tokio::join!(
        state.get_json(&ep, "/api/session/active"),
        state.get_json(&ep, "/api/session"),
        state.get_json(&ep, "/api/permission/request"),
    );
    let base = Snapshot {
        online: true,
        endpoint: Some(src_label(ep.source).to_string()),
        version,
        pending_permissions: 0,
        sessions: Vec::new(),
        error: None,
        server_now_ms,
    };
    let active = match &active_res {
        Ok(v) => parse_active(v),
        Err(_) => HashMap::new(),
    };
    let mut sessions: Vec<SessionView> = Vec::new();
    if let Ok(v) = &sessions_res {
        for item in data_array(v) {
            if let Some(s) = parse_session(&item, &active) {
                sessions.push(s);
            }
        }
    }
    // Running first, then most recently busy/updated.
    sessions.sort_by(|a, b| {
        b.is_running.cmp(&a.is_running).then_with(|| {
            b.busy_ms
                .or(b.updated_ms)
                .unwrap_or(0)
                .cmp(&a.busy_ms.or(a.updated_ms).unwrap_or(0))
        })
    });
    let mut pending_ids: std::collections::HashSet<String> = std::collections::HashSet::new();
    if let Ok(v) = &perm_res {
        for item in data_array(v) {
            pending_ids.insert(
                item.get("id")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_string(),
            );
        }
    }
    // Permission requests are location-scoped: also ask per distinct
    // running-session directory (capped), so a request in another
    // project still flips the cat to "worried".
    let mut dirs: Vec<String> = Vec::new();
    for s in sessions.iter().filter(|s| s.is_running) {
        if !s.directory.is_empty() && !dirs.contains(&s.directory) && dirs.len() < 5 {
            dirs.push(s.directory.clone());
        }
    }
    // Concurrent, not sequential (round1 C-04): five 4s-timeout calls
    // in series could add ~20s to one snapshot.
    let perm_futs: Vec<_> = dirs
        .iter()
        .map(|dir| {
            let path = format!(
                "/api/permission/request?location[directory]={}",
                urlencode(dir)
            );
            let client: &ClientState = state.inner();
            let ep_ref = &ep;
            async move { client.get_json(ep_ref, &path).await }
        })
        .collect();
    for v in futures_util::future::join_all(perm_futs)
        .await
        .into_iter()
        .flatten()
    {
        for item in data_array(&v) {
            pending_ids.insert(
                item.get("id")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_string(),
            );
        }
    }
    pending_ids.retain(|k| !k.is_empty());
    let pending = pending_ids.len() as u64;
    // Failure-driven invalidation (round2): if BOTH core fetches failed
    // against a cached endpoint, evict it so the next poll re-discovers
    // immediately instead of trusting a dead endpoint for the TTL.
    if active_res.is_err() && sessions_res.is_err() {
        state.invalidate();
    }
    let error = [active_res, sessions_res]
        .iter()
        .find_map(|r| r.as_ref().err().cloned());
    Ok(Snapshot {
        pending_permissions: pending,
        sessions,
        error,
        ..base
    })
}

fn src_label(source: &str) -> &str {
    match source {
        "env" => "env override",
        "registration" => "service file",
        "cli" => "opencode service",
        _ => "localhost:4096",
    }
}

#[tauri::command]
async fn send_prompt(
    state: State<'_, ClientState>,
    session_id: String,
    text: String,
) -> Result<(), String> {
    let text = text.trim();
    if text.is_empty() {
        return Err("Message is empty.".into());
    }
    if text.chars().count() > MAX_PROMPT_CHARS {
        return Err(format!(
            "Message is longer than {MAX_PROMPT_CHARS} characters."
        ));
    }
    if !valid_session_id(&session_id) {
        return Err("Unknown session.".into());
    }
    let (ep, _) = state
        .endpoint()
        .await
        .ok_or_else(|| "OpenCode service not found.".to_string())?;
    let payload = serde_json::json!({ "text": text });
    let path = format!("/api/session/{}/prompt", urlencode(&session_id));
    state.post_json(&ep, &path, &payload).await.map(|_| ())
}

#[tauri::command]
async fn interrupt_session(
    state: State<'_, ClientState>,
    session_id: String,
) -> Result<bool, String> {
    if !valid_session_id(&session_id) {
        return Err("Unknown session.".into());
    }
    let (ep, _) = state
        .endpoint()
        .await
        .ok_or_else(|| "OpenCode service not found.".to_string())?;
    let path = format!("/api/session/{}/interrupt", urlencode(&session_id));
    let resp = state.post_json(&ep, &path, &serde_json::json!({})).await?;
    Ok(resp
        .get("interrupted")
        .and_then(Value::as_bool)
        .unwrap_or(true))
}

#[tauri::command]
fn set_always_on_top(app: AppHandle, enabled: bool) -> Result<(), String> {
    if let Some(w) = app.get_webview_window("main") {
        w.set_always_on_top(enabled).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn set_click_through(app: AppHandle, enabled: bool) -> Result<(), String> {
    if let Some(w) = app.get_webview_window("main") {
        w.set_ignore_cursor_events(enabled)
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Resize keeping whichever screen edges the window is currently near
/// (within 48 physical px) fixed — so expanding from a top-right pill
/// grows leftwards/downwards instead of running off-screen.
#[tauri::command]
fn resize_window(app: AppHandle, width: u32, height: u32) -> Result<(), String> {
    let Some(w) = app.get_webview_window("main") else {
        return Ok(());
    };
    let monitor = w
        .current_monitor()
        .ok()
        .flatten()
        .or_else(|| w.primary_monitor().ok().flatten());
    let pos = w.outer_position().map_err(|e| e.to_string())?;
    let size = w.outer_size().map_err(|e| e.to_string())?;
    let scale = w.scale_factor().unwrap_or(1.0);
    let new_w = (width as f64 * scale) as i32;
    let new_h = (height as f64 * scale) as i32;
    w.set_size(tauri::PhysicalSize::new(
        new_w.max(1) as u32,
        new_h.max(1) as u32,
    ))
    .map_err(|e| e.to_string())?;
    if let Some(m) = monitor {
        let area = m.work_area();
        let origin = area.position;
        let a_size = area.size;
        const NEAR: i32 = 64;
        let near_right = (origin.x + a_size.width as i32) - (pos.x + size.width as i32) <= NEAR
            && (origin.x + a_size.width as i32) - (pos.x + size.width as i32) >= -NEAR;
        let near_bottom = (origin.y + a_size.height as i32) - (pos.y + size.height as i32) <= NEAR
            && (origin.y + a_size.height as i32) - (pos.y + size.height as i32) >= -NEAR;
        let mut x = pos.x;
        let mut y = pos.y;
        if near_right {
            x = origin.x + a_size.width as i32 - new_w - 12;
        }
        if near_bottom {
            y = origin.y + a_size.height as i32 - new_h - 12;
        }
        // Guard min<=max: clamp() panics if the widget is bigger than
        // the work area (round1 C-06).
        let max_x = origin.x + a_size.width as i32 - new_w.max(1);
        let max_y = origin.y + a_size.height as i32 - new_h.max(1);
        x = if max_x >= origin.x {
            x.clamp(origin.x, max_x)
        } else {
            origin.x
        };
        y = if max_y >= origin.y {
            y.clamp(origin.y, max_y)
        } else {
            origin.y
        };
        w.set_position(tauri::PhysicalPosition::new(x, y))
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn snap_corner(app: AppHandle, corner: String) -> Result<(), String> {
    let Some(w) = app.get_webview_window("main") else {
        return Ok(());
    };
    let monitor = w
        .current_monitor()
        .ok()
        .flatten()
        .or_else(|| w.primary_monitor().ok().flatten());
    let Some(m) = monitor else { return Ok(()) };
    // Work area (not full monitor) so bottom snaps clear the taskbar —
    // same basis as resize_window (round1 C-17/C-28).
    let area = m.work_area();
    let origin = area.position;
    let size = area.size;
    let win = w.outer_size().map_err(|e| e.to_string())?;
    let margin = 12i32;
    let right = origin.x + size.width as i32 - win.width as i32 - margin;
    let bottom = origin.y + size.height as i32 - win.height as i32 - margin;
    let (x, y) = match corner.as_str() {
        "top-left" => (origin.x + margin, origin.y + margin),
        "top-center" => (
            origin.x + ((size.width as i32 - win.width as i32) / 2).max(margin),
            origin.y + margin,
        ),
        "top-right" => (right, origin.y + margin),
        "bottom-left" => (origin.x + margin, bottom),
        "bottom-right" => (right, bottom),
        other => return Err(format!("unknown corner: {other}")),
    };
    w.set_position(tauri::PhysicalPosition::new(
        x.max(origin.x),
        y.max(origin.y),
    ))
    .map_err(|e| e.to_string())
}

// ---------------------------------------------------------------------------
// Live event stream -> frontend nudge (frontend then re-polls a snapshot)
// ---------------------------------------------------------------------------

fn spawn_event_stream(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let mut backoff = 2u64;
        loop {
            let Some(state) = app.try_state::<ClientState>() else {
                tokio::time::sleep(Duration::from_secs(2)).await;
                continue;
            };
            let Some((ep, _)) = state.endpoint().await else {
                tokio::time::sleep(Duration::from_secs(backoff)).await;
                backoff = (backoff * 2).min(15);
                continue;
            };
            let url = format!("{}/api/event", ep.base_url);
            // Dedicated no-total-timeout client (round1 C-01): the 4s
            // API client would kill this stream every few seconds.
            let mut req = state.stream_http.get(&url);
            for (k, v) in ep.headers() {
                req = req.header(k, v);
            }
            let resp = match req.send().await {
                Ok(r) if r.status().is_success() => r,
                _ => {
                    tokio::time::sleep(Duration::from_secs(backoff)).await;
                    backoff = (backoff * 2).min(15);
                    continue;
                }
            };
            // Backoff is NOT reset on headers alone (round2): an
            // accept-then-close peer would otherwise hot-loop at 2s.
            // It resets only after a connection that lived >=15s or
            // delivered real volume (decided when the stream ends).
            let connected_at = tokio::time::Instant::now();
            let mut bytes_total: u64 = 0;
            let mut last_emit_ms: i64 = 0;
            let mut stream = resp.bytes_stream();
            // Byte buffer: decode only complete lines, so a multi-byte
            // UTF-8 char split across chunks can't corrupt an event
            // (round1 C-09).
            let mut buffer: Vec<u8> = Vec::new();
            loop {
                // Idle timeout: no bytes for 45s => half-open socket;
                // drop and reconnect (which also re-reads discovery).
                let chunk = match tokio::time::timeout(Duration::from_secs(45), stream.next()).await
                {
                    Ok(Some(Ok(bytes))) => bytes,
                    _ => break,
                };
                bytes_total += chunk.len() as u64;
                buffer.extend_from_slice(&chunk);
                while let Some(idx) = buffer.iter().position(|b| *b == b'\n') {
                    let line_bytes: Vec<u8> = buffer.drain(..=idx).collect();
                    let line = String::from_utf8_lossy(&line_bytes);
                    let line = line.trim();
                    let Some(data) = line.strip_prefix("data:") else {
                        continue;
                    };
                    let data = data.trim();
                    if data.is_empty() {
                        continue;
                    }
                    let Ok(value) = serde_json::from_str::<Value>(data) else {
                        continue;
                    };
                    let ty = value
                        .get("type")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_string();
                    if ty.is_empty() {
                        continue;
                    }
                    let session_id = value
                        .get("sessionID")
                        .or_else(|| value.get("data").and_then(|d| d.get("sessionID")))
                        .or_else(|| value.get("sessionId"))
                        .or_else(|| value.get("data").and_then(|d| d.get("sessionId")))
                        .cloned()
                        .unwrap_or(Value::Null);
                    // Coalesce floods (round2): events are only a nudge
                    // to re-poll, so at most one emit per 200ms.
                    let now = now_ms();
                    if now - last_emit_ms < 200 {
                        continue;
                    }
                    last_emit_ms = now;
                    let _ = app.emit(
                        "opencode-event",
                        serde_json::json!({
                            "type": ty,
                            "sessionID": session_id,
                        }),
                    );
                }
                if buffer.len() > 1_048_576 {
                    buffer.clear();
                }
            }
            if connected_at.elapsed() >= Duration::from_secs(15) || bytes_total > 1_000_000 {
                backoff = 2;
            } else {
                backoff = (backoff * 2).min(15);
            }
            let jitter_ms = (now_ms() % 1000).unsigned_abs() % 500;
            tokio::time::sleep(Duration::from_millis(backoff * 1000 + jitter_ms)).await;
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            // Second launch: bring the existing cat to the front AND
            // turn click-through back off — relaunching is the user's
            // escape hatch from click-through lockout (round1 F-10).
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.set_ignore_cursor_events(false);
                let _ = w.show();
                let _ = w.set_focus();
                let _ = app.emit("clickthrough-reset", ());
            }
        }))
        .manage(ClientState::new())
        .invoke_handler(tauri::generate_handler![
            get_snapshot,
            send_prompt,
            interrupt_session,
            set_always_on_top,
            set_click_through,
            snap_corner,
            resize_window
        ])
        .setup(|app| {
            spawn_event_stream(app.handle().clone());
            let _ = snap_corner(app.handle().clone(), "top-right".into());
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.show();
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running nekopeek");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn active_map_shape() {
        let v: Value = serde_json::from_str(
            r#"{"data":{"ses_a":{"type":"running"},"ses_b":{"type":"idle"}}}"#,
        )
        .unwrap();
        let m = parse_active(&v);
        assert_eq!(m.get("ses_a").map(String::as_str), Some("running"));
        assert_eq!(m.get("ses_b").map(String::as_str), Some("idle"));
    }

    #[test]
    fn active_array_shape() {
        let v: Value = serde_json::from_str(r#"["ses_a","ses_b"]"#).unwrap();
        let m = parse_active(&v);
        assert_eq!(m.len(), 2);
        assert_eq!(m.get("ses_a").map(String::as_str), Some("running"));
    }

    #[test]
    fn active_empty() {
        let v: Value = serde_json::from_str(r#"{"data":{}}"#).unwrap();
        assert!(parse_active(&v).is_empty());
    }

    #[test]
    fn registration_url_and_token() {
        let v: Value =
            serde_json::from_str(r#"{"url":"http://127.0.0.1:9911/","token":"abc"}"#).unwrap();
        let (url, token, password, port) = parse_registration(&v);
        assert_eq!(url.as_deref(), Some("http://127.0.0.1:9911"));
        assert_eq!(token.as_deref(), Some("abc"));
        assert_eq!(password, None);
        assert_eq!(port, None);
    }

    #[test]
    fn registration_password_is_basic_auth() {
        let v: Value =
            serde_json::from_str(r#"{"url":"http://0.0.0.0:28894","password":"pw123"}"#).unwrap();
        let (url, _t, password, _p) = parse_registration(&v);
        assert_eq!(url.as_deref(), Some("http://0.0.0.0:28894"));
        assert_eq!(password.as_deref(), Some("pw123"));
        let ep = Endpoint {
            base_url: "http://127.0.0.1:28894".into(),
            password,
            token: None,
            source: "test",
        };
        let headers = ep.headers();
        let auth = headers.iter().find(|(k, _)| k == "authorization").unwrap();
        // base64("opencode:pw123") == "b3BlbmNvZGU6cHcxMjM="
        assert_eq!(auth.1, "Basic b3BlbmNvZGU6cHcxMjM=");
    }

    #[test]
    fn registration_port_only() {
        let v: Value = serde_json::from_str(r#"{"server":{"port":8787}}"#).unwrap();
        let (url, _t, _pw, port) = parse_registration(&v);
        assert_eq!(url, None);
        assert_eq!(port, Some(8787));
    }

    #[test]
    fn loopback_allowlist() {
        assert!(is_loopback_url("http://127.0.0.1:28894"));
        assert!(is_loopback_url("http://localhost:4096/x"));
        assert!(is_loopback_url("http://[::1]:4096"));
        assert!(is_loopback_url("https://LOCALHOST:4096"));
        assert!(!is_loopback_url("https://127.9.9.9"));
        assert!(!is_loopback_url("http://127.evil.com"));
        assert!(!is_loopback_url("http://127.0.0.1@evil.com"));
        assert!(!is_loopback_url("http://localhost:4096@evil.com"));
        assert!(!is_loopback_url("http://[::1]:4096@evil.com"));
        assert!(!is_loopback_url("http://0.0.0.0:28894"));
        assert!(!is_loopback_url("http://192.168.1.20:4096"));
        assert!(!is_loopback_url("https://evil.example.com"));
        assert!(!is_loopback_url("127.0.0.1:4096"));
        assert!(!is_loopback_url("http://localhost.evil.com"));
        assert!(!is_loopback_url("ftp://127.0.0.1:4096"));
        assert!(!is_loopback_url("http://2130706433:4096"));
        assert!(!is_loopback_url("http://0x7f.1:4096"));
    }

    #[test]
    fn session_id_validation() {
        assert!(valid_session_id("ses_d8cba3ae7ffe6pa45e8IEyUJwg"));
        assert!(!valid_session_id(""));
        assert!(!valid_session_id("../etc"));
        assert!(!valid_session_id("ses_1?x=1"));
        assert!(!valid_session_id("ses_1#frag"));
        assert!(!valid_session_id("ses 1"));
        assert!(!valid_session_id("ses%2f1"));
        assert!(!valid_session_id(&"a".repeat(129)));
    }

    #[test]
    fn urlencode_keeps_path_safe() {
        assert_eq!(urlencode("D:\\mes"), "D%3A%5Cmes");
        assert_eq!(urlencode("plain-1"), "plain-1");
    }

    #[test]
    fn session_parsing() {
        let v: Value = serde_json::from_str(
            r#"{"id":"ses_1","title":"Fix bug","agent":"build","model":{"id":"muse-ember-1.1-free"},"tokens":{"input":10,"output":20},"time":{"created":1000,"updated":2000,"busy":1500},"location":{"directory":"D:\\mes"}}"#,
        )
        .unwrap();
        let mut active = HashMap::new();
        active.insert("ses_1".to_string(), "running".to_string());
        let s = parse_session(&v, &active).expect("session");
        assert_eq!(s.title, "Fix bug");
        assert!(s.is_running);
        assert_eq!(s.busy_ms, Some(1500));
        assert_eq!(s.tokens_output, 20);
        assert_eq!(s.directory_name, "mes");
    }

    #[test]
    fn session_idle_without_active_entry() {
        let v: Value = serde_json::from_str(r#"{"id":"ses_2","title":"Old"}"#).unwrap();
        let s = parse_session(&v, &HashMap::new()).expect("session");
        assert!(!s.is_running);
        assert_eq!(s.state_type, "idle");
    }

    #[test]
    fn data_array_envelope() {
        let v: Value = serde_json::from_str(r#"{"data":[{"id":"a"}]}"#).unwrap();
        assert_eq!(data_array(&v).len(), 1);
        let v2: Value = serde_json::from_str(r#"[{"id":"a"},{"id":"b"}]"#).unwrap();
        assert_eq!(data_array(&v2).len(), 2);
    }
}
