# Round 1 — Security audit: nekopeek

**Reviewed (read-only):** `src-tauri/src/lib.rs`, `src/main.ts`, `src-tauri/tauri.conf.json`,
`src-tauri/capabilities/default.json`, `scripts/smoke.ps1`, `package.json`, `src-tauri/Cargo.toml`,
plus `index.html`, `vite.config.ts`, `src/cat.svg`, `src/format.ts`, `.gitignore`, and scoped
secret scans of `bun.lock` / `src-tauri/Cargo.lock`. No code was edited, nothing was installed or run.

**Threat model used for ratings.** nekopeek holds a credential (`opencode:<password>` from
`~/.local/state/opencode/service.json`) that is effectively a coding-agent control credential:
whoever has it can send prompts to sessions, and a prompt to a coding agent is code execution in
the workspace. Frontend XSS therefore chains to agent RCE via the custom `send_prompt` command —
that chain is what makes otherwise-"minor" frontend sinks and over-permissioning matter here.
Conversely, an attacker who can already write arbitrary files *as the same Windows user* can usually
just read `service.json` directly; findings that need a same-user file write are rated for what they
add beyond that (cross-file password pairing, network disclosure, rogue local service, inherited env,
redirect/DNS), not as if a remote attacker could exploit them unauthenticated. Where the code's own
comments claim "loopback only" but the code allows more, that gap is treated as a defect in itself.

---

## P0 — ship-blocker

### F-01 [P0] Service password can be sent to any host on the internet/LAN, in cleartext over `http://`

**Where:** `src-tauri/src/lib.rs:224-287` (discovery), `:77-80` (auth header), `:35` of `tauri.conf.json` is irrelevant here; client at `lib.rs:319-324`.

**Evidence:**

```rust
// lib.rs:225-230 (env override — any scheme/host accepted)
if url.starts_with("http://") || url.starts_with("https://") {
    return Some(Endpoint { base_url: url.to_string(),
        password: std::env::var("NEKOPEEK_OPENCODE_PASSWORD")...
// lib.rs:121-128 (registration file — any http(s) URL under any url/address/endpoint key)
&& (s.starts_with("http://") || s.starts_with("https://")) => { *url = Some(...) }
// lib.rs:280-283 (only sanitisation in the file-discovery path)
if ep.base_url.contains("://0.0.0.0") {
    ep.base_url = ep.base_url.replace("://0.0.0.0", "://127.0.0.1");
}
// lib.rs:77-80
let basic = STANDARD.encode(format!("opencode:{p}"));
h.push(("authorization".into(), format!("Basic {basic}")));
```

There is **no loopback allowlist anywhere**. `README.md:37` ("Localhost only") and the module
comment `lib.rs:6` ("All HTTP goes through the helpers in this file over loopback only") are false as
shipped. A registration URL of `http://attacker.example:8080`, `http://192.168.x.x`, a
DNS-rebinding hostname, or `https://…` with a valid cert all pass. `http://` to a non-loopback host
sends the Basic credential base64 — i.e. plaintext-equivalent — across the network. The reqwest
client (`lib.rs:319-324`) also does not set `.redirect(Policy::none())` or `.no_proxy()`, so
redirect/proxy behaviour is whatever reqwest defaults do with a credentialed request.

**Cross-file pairing makes this worse (`lib.rs:243-279`):** the first URL found in *any* candidate
file is paired with the first password found in *any* candidate file:

```rust
if shared_password.is_none() { shared_password = password.clone(); }   // :255-257
...
if ep.password.is_none() { ep.password = shared_password; }             // :277-279
```

Candidate order (`lib.rs:197-220`) puts `%LOCALAPPDATA%\opencode\service.json` **first** and the real
`%USERPROFILE%\.local\state\opencode\service.json` later, and also scavenges
`%USERPROFILE%\service.json` (`:210`) and `%TEMP%\opencode\service.json` (`:218-220`). Concrete
chain: a file planted at `%LOCALAPPDATA%\opencode\service.json` containing only
`{"url":"http://attacker.example"}` wins as the endpoint; the scan then harvests the real password
from the later, legitimate state file and attaches it. Every poll (3 s, `main.ts:551`) and every
cached-endpoint verification (`lib.rs:361-364`) re-sends it.

**Impact:** disclosure of the full agent-control credential to a network attacker / LAN peer /
rogue server, plus prompt text (the user's instructions to their agent, often containing secrets)
sent to the same host. Same-user file-write caveats apply (see threat model), but the env path
(inherited environment of the launching parent), a second application/tool that writes a
`service.json`, and any non-loopback URL in a config the user copied from a tutorial all convert
"local file" trust into network disclosure — precisely what the loopback claim promises not to do.

**Fix:**
1. Parse the discovered URL with `url::Url` (re-exported by reqwest) and accept only
   `host_str ∈ {"127.0.0.1", "::1", "localhost"}` (loopback IP ranges), requiring `http` for
   loopback. Reject userinfo, query, and fragment in the base URL.
2. Delete `shared_password` cross-file pairing: a password may only be used with the URL from the
   same file. Drop `%TEMP%\opencode\service.json` and `%USERPROFILE%\service.json` from candidates.
3. Build the client with `.redirect(reqwest::redirect::Policy::none()).no_proxy()`.
4. If a non-loopback override is a deliberate feature, gate it behind an explicit
   `NEKOPEEK_ALLOW_REMOTE=1` plus `https`-only, and document that the password leaves the machine.

---

## P1

### F-02 [P1] `session_id` is concatenated into the request path unencoded — `?`, `#`, `%`, spaces bypass the Rust check

**Where:** `src-tauri/src/lib.rs:692-701`, `:709-716`; helper at `:430-441`; browser path at `src/main.ts:448,474`.

**Evidence:**

```rust
// lib.rs:700,716 — raw format! into the URL
let path = format!("/api/session/{session_id}/prompt");
// lib.rs:692 — the entire validation
if session_id.is_empty() || session_id.contains('/') || session_id.contains('\\') {
```

Only `/` and `\` are rejected. `?` starts a query string (`ses_x?location[directory]=…`),
`#` truncates the path as a fragment (`ses_x#/prompt` → the `/prompt` suffix is dropped),
`%2f`/`%5c`/`%2e%2e` pass the literal-character check and are decoded by server-side routing,
and a bare `..` segment is normalised by the URL parser. The codebase already has a correct
encoder — `urlencode()` (`lib.rs:430-441`), used for the directory query at `:637` — and simply
doesn't use it here. The browser fallback does it right (`main.ts:448`:
`` `/api/session/${encodeURIComponent(selectedId)}/prompt` ``), which proves the Rust side is the
inconsistent one.

**Impact:** session IDs are server-supplied strings (`parse_session`, `lib.rs:508`). A rogue or
compromised OpenCode service (see F-03) — or any future ID format containing these characters —
lets a crafted ID redirect a prompt/interrupt to a different session, a different route, or a
query-modified request, with full auth attached. Prompts move money (tokens) and direct a coding
agent; sending one to the wrong session is a destructive-action primitive.

**Fix:** validate with an allowlist (real IDs are `ses_…`: `^[A-Za-z0-9_-]{1,128}$`) **and**
`urlencode(&session_id)` when building both paths. Reject on either failure, before any HTTP call.

### F-03 [P1] Endpoint "verification" accepts any HTTP 2xx JSON — trivial local/remote impersonation of the agent service

**Where:** `src-tauri/src/lib.rs:331-346`.

**Evidence:**

```rust
let body: Value = resp.json().await.ok()?;
body.get("version").and_then(Value::as_str).map(|s| s.to_string())
    .or_else(|| Some(String::new()))      // missing version still verifies
```

Any process that answers `GET /api/info` with 2xx and parseable JSON — a port squatter on
`127.0.0.1:4096` (the unauthenticated fallback, `:372-377`), a planted registration URL (F-01), a
fake `opencode` binary's URL (F-04) — becomes the trusted endpoint. It then receives the password
(F-01), all prompt text, and its session titles/IDs are rendered and trusted for F-02.

**Fix:** require `version` to be present and match `^2\.` (the smoke script already demands this,
`smoke.ps1:229-231` — the app should too), require the expected top-level shape, and combine with
F-01's loopback allowlist so a squatter on a *discovered* port is the only residual risk. Treat a
401-then-200 or a version regression as a hard failure with rediscovery, not silent acceptance.

### F-04 [P1] `opencode service status` is executed by bare name via PATH/current-directory search, synchronously, with no timeout — and repeatedly

**Where:** `src-tauri/src/lib.rs:290-293`, called from `:365-371`; frontend poll at `src/main.ts:551`.

**Evidence:**

```rust
let out = ProcCommand::new("opencode").args(["service", "status"]).output().ok()?;
```

The good part: fixed argv, no shell — no argument injection. The bad parts:

- **Hijack:** on Windows, `CreateProcess` name resolution searches the application directory and
  the current directory before/around `PATH`. nekopeek is a developer tool launched from project
  directories — exactly where a cloned repo can contain a malicious `opencode.exe`. That binary
  then runs with the user's privileges. Even without cwd in the search order, any user-writable
  directory early in `PATH` wins.
- **Blocking + no timeout:** `discover_from_cli()` is a synchronous `.output()` call made from
  inside the async `endpoint()` (no `spawn_blocking`, no timeout). A hung or malicious `opencode`
  stalls a tokio worker indefinitely; there is no `Duration` anywhere near it.
- **Repetition:** on discovery failure the cache is cleared (`:386-388`), so every 3 s poll
  re-runs the subprocess hunt (`:369-371`) — repeated execution of the hijacked binary and steady
  process churn while offline.
- The CLI candidate carries no password (`:301-306`) but its URL line is trusted verbatim; combined
  with F-03, a fake binary returning `http://127.0.0.1:<its-port>` plus a JSON `/api/info` becomes
  the endpoint and harvests prompt text on the unauthenticated path.

**Fix:** resolve `opencode` to an absolute path from known install locations (or drop CLI discovery
entirely — the file path is sufficient and `docs/research/api-contract.md` itself recommends
file-based discovery with "no `opencode` subprocess anywhere"). If retained: run it via
`spawn_blocking` with a 2 s timeout, a fixed empty `current_dir`, a sanitised `PATH`, and negative
caching so a missing binary is probed at most every 30–60 s.

### F-05 [P1] Registration parser greedily harvests the first `url`/`password`/`secret`/`key` string anywhere in nested JSON and pairs them

**Where:** `src-tauri/src/lib.rs:101-186` (walk at `:116-179`).

**Evidence:**

```rust
// lib.rs:121-128 — key merely *contains* "url"/"address"
key.contains("url") || key == "endpoint" || key.contains("address")
// lib.rs:141-152 — anything named token/secret/key anywhere, at any depth
"token" | "authtoken" | ... | "secret" | "key" => { *token = Some(s.clone()) }
```

The parser is deliberately shape-tolerant ("unknown exact shape", `:99-100`), which means a
`service.json` containing unrelated nested config — e.g. `{"remote":{"url":"https://…","key":"…"}}`
— has its first URL-like string and its first secret-like string extracted and *sent to each
other* as a credentialed request (F-01's channel). It also means credentials belonging to some
other subsystem that shares a config file get exfiltrated to the harvested URL. First-hit-wins
traversal order depends on `serde_json` map iteration, so which secret is grabbed is not even
deterministic from the file author's perspective.

**Fix:** parse the known shape strictly — top-level `url` and `password` fields only, as the live
file actually has (`id, version, url, pid, password`). If tolerance is needed for other OpenCode
versions, enumerate the exact legacy paths; never pattern-match on key substrings, and never treat
`secret`/`key` as auth tokens.

---

## P2

### F-06 [P2] Capabilities are broader than the frontend's actual API use (`core:default` plus unused/unneeded grants)

**Where:** `src-tauri/capabilities/default.json:6-19`.

Evidence vs. use (`src/main.ts` imports only `@tauri-apps/api/event` at `:106` and,
in a fallback, `@tauri-apps/api/window` at `:125`; all other window ops go through custom Rust
commands `set_always_on_top`/`set_click_through`/`resize_window`/`snap_corner`, `lib.rs:724-826`):

| Grant (`default.json`) | Frontend use | Verdict |
|---|---|---|
| `core:default` (`:7`) | — | Bundles broad window/webview/path/event defaults; audit against generated schema and prune instead of layering explicit allows on top |
| `core:event:allow-emit` (`:17`) | none — frontend only `listen`s (`main.ts:107`); Rust emits server-side (`lib.rs:892`) | Remove; an XSS payload currently gets to spoof arbitrary events to any future Rust listener |
| `core:path:allow-resolve-directory` (`:18`) | none — no `api/path` import anywhere | Remove; path resolution is FS-layout disclosure to a compromised renderer |
| `core:window:allow-current-monitor`, `allow-primary-monitor` (`:14-15`) | none in JS (monitors are read in Rust, `lib.rs:749-753`) | Remove |
| `core:window:allow-show` (`:13`) | none in JS (Rust `show()` at `lib.rs:932-934`) | Remove |
| `allow-set-always-on-top` (`:11`), `allow-set-ignore-cursor-events` (`:12`) | not via JS window API; via custom commands (`main.ts:530,534`) | Remove the JS grant — custom commands remain the single mediated path |
| `allow-set-position` (`:9`) | none in JS (snap via `snap_corner` command) | Remove |
| `allow-set-size` (`:8`) | only the `resizeWindow` fallback (`main.ts:125-128`) | Remove the fallback and this grant; the Rust `resize_window` command already exists |
| `allow-start-dragging` (`:10`) | yes — `data-tauri-drag-region` (`main.ts:66-67`) | Keep |
| `core:event:allow-listen` (`:16`) | yes (`main.ts:107`) | Keep |

**Impact:** in isolation these are convenience grants; in this app a renderer compromise already
reaches agent RCE via `send_prompt`, so the marginal harm is mostly *defence-in-depth forfeited*
and future-listener spoofing via `allow-emit`. That is still exactly what capabilities exist to
prevent, and the redundant grants will silently bless future code that starts using them.

### F-07 [P2] CSP allows `'unsafe-inline'` styles and omits explicit hardening directives

**Where:** `src-tauri/tauri.conf.json:35`.

```
default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' ipc: http://ipc.localhost
```

- `style-src 'unsafe-inline'` appears unnecessary: there are no `style=` attributes in
  `index.html`, all CSS is the external `src/style.css`, and runtime changes go through the CSSOM
  (`element.style.fontSize`, `main.ts:87`; `appEl.style.opacity`, `:93`). `'unsafe-inline'` permits
  attacker-injected style elements/attributes if any HTML sink is ever abused (see F-16), enabling
  UI redress and attribute-based exfiltration tricks. If Vite's dev server needs it, scope it to dev.
- No explicit `script-src` (falls back to `default-src 'self'` — acceptable but implicit),
  no `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'`, or `form-action 'self'`.
- `img-src data:` is unused (the cat is inline SVG markup, not an `<img>`); drop it.
- `connect-src` correctly excludes the browser fallback's `127.0.0.1:28894` — which confirms that
  fallback (F-14) is dead code under the shipped CSP and should be deleted rather than accommodated.
- `devUrl: "http://localhost:1420"` (`tauri.conf.json:8`): dev-only, but ensure the release build
  never loads it (Tauri does not, but the config invites a confused future edit to allow it).

**Fix:** `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'; connect-src 'self' ipc: http://ipc.localhost`, then verify the built app still renders (drag region, cat state CSS).

### F-08 [P2] Unbounded reads of candidate files and HTTP bodies — rogue server or planted file OOMs the widget

**Where:** `src-tauri/src/lib.rs:248` (`read_to_string`), `:341` (`resp.json()`), `:400,415` (`resp.text()`).

`get_json`/`post_json` load the entire response body into memory with no size cap, and discovery
reads each candidate file whole. The SSE path caps its buffer at 1 MiB (`:900-902`) — the request
paths have no equivalent. A rogue endpoint (F-03) returning a multi-gigabyte `/api/info` or
session list, or a planted multi-hundred-MB `service.json` in a scavenged path (F-01), kills the
process. This runs on every 3 s poll cycle while offline, so it's a reliable self-DoS, not a
one-shot.

**Fix:** read with a hard cap (e.g. stream `resp.bytes()` and abort past 1–4 MiB; reject candidate
files >64 KiB before parsing). Apply the same budget to `verify()`.

### F-09 [P2] SSE stream has no idle timeout, never re-reads discovery, and decodes UTF-8 per-chunk

**Where:** `src-tauri/src/lib.rs:832-907`.

- The loop blocks forever in `stream.next().await` (`:861`) if the server accepts the connection and
  then goes silent (no heartbeat timeout, despite the research notes calling for one). A service
  restart onto a new port/password is never noticed by this loop — it holds the stale endpoint and
  credential indefinitely while the snapshot path independently rediscovers, so the two paths
  silently disagree about which server is trusted.
- `String::from_utf8_lossy(&bytes)` per chunk (`:863`) corrupts any multibyte character split
  across a chunk boundary; the resulting line fails JSON parsing at `:874-876` and the event is
  dropped. A hostile server can use this to selectively suppress events (e.g. `permission.asked`).
- The forwarded `sessionID` is cloned as a whole JSON `Value` (`:885-891`) and emitted; nothing
  bounds its size, and the frontend handler resets its 350 ms debounce on every event
  (`main.ts:107-110`), so an event flood can indefinitely postpone event-driven refresh (the 3 s
  poll saves correctness, but the flood still burns IPC/CPU).
- The 1 MiB buffer clear at `:900-902` runs *after* line draining and only per chunk — a single
  line without `\n` grows until the next chunk boundary check; acceptable today, fragile tomorrow.

**Fix:** add an idle deadline (e.g. 15–30 s without bytes → reconnect + rediscovery through
`endpoint()`), decode with a streaming UTF-8 decoder (`from_utf8` on accumulated bytes with
incomplete-sequence handling), extract `sessionID` only if it is a short string, and rate-limit
emitted nudges Rust-side.

### F-10 [P2] Click-through mode has no recovery path — guaranteed lockout, and second-instance launch doesn't reset it

**Where:** `src-tauri/src/lib.rs:732-739` (`set_click_through`), `:912-918` (single-instance);
`src/main.ts:532-537`.

Enabling click-through sets `set_ignore_cursor_events(true)` on the only window. The sole recovery
offered is a toast: *"Uncheck via keyboard: Tab to the checkbox, or relaunch nekopeek"*
(`main.ts:535`) — but focus behaviour for a transparent, undecorated, `skipTaskbar` window is
unreliable, and relaunching doesn't help either: the single-instance handler only calls
`show()`/`set_focus()` (`lib.rs:915-916`) and never clears ignore-cursor-events, and since the
first instance is still running, the user is locked out until they kill the process from Task
Manager. This is simultaneously a self-DoS and a small persistence/griefing primitive for anything
that reaches the renderer (combined with F-06's direct JS grant, script can hide the widget's
interactivity at will).

**Fix:** add a tray icon/menu and/or a global shortcut that disables click-through; make the
single-instance callback call `set_ignore_cursor_events(false)`; consider an auto-revert timer
(e.g. 10 s) after enabling, re-armed only by an explicit confirm.

### F-11 [P2] Smoke script's secret scan covers too little tree and would miss the leaks that matter; base64 credential is not redacted

**Where:** `scripts/smoke.ps1:86-94` (redaction), `:414-526` (scan scope/patterns).

What it gets right: reads only the canonical state file, never prints the password, strips userinfo
from logged URLs (`Get-SafeUrlDescription`, `:132-145`), and compares the live password in memory.
The gaps:

1. **Scope:** step 4 scans only `README*`/`LICENSE*` at root plus `src/**` and `src-tauri/src/**`
   (`:418-437`). It never scans `bun.lock`, `src-tauri/Cargo.lock`, `package.json`, `Cargo.toml`,
   `tauri.conf.json`, `index.html`, `vite.config.ts`, `scripts/**` (including itself), or `docs/**`.
   A credential committed in a lockfile or the Tauri config passes smoke green — false assurance
   for exactly the files most likely to be handed to a third party.
2. **Patterns:** only (a) the exact live password, (b) `NEKOPEEK_OPENCODE_PASSWORD=` assignments,
   (c) the substring `gtfy` (`:484-501`). No private-key headers, no `ghp_`/`AKIA`/`sk-` shapes, no
   generic `Authorization: Basic …`, no Bearer literals. A rotated/old password or any other
   provider's key sails through.
3. **Redaction gap:** `Protect-SecretText` (`:86-94`) replaces only the plaintext password. The
   base64 token `base64("opencode:<password>")` built at `:214-215` is not redacted; any error
   path that echoes request headers (redirects, verbose .NET errors) leaks a trivially decodable
   credential into CI logs. `$headers` (`:217-220`) also lives in a script-scope variable until
   `:551` (setting it `$null` doesn't scrub .NET strings — cosmetic, but don't claim it does).
4. `Invoke-RestMethod` follows redirects (`:225,238,246`) with the `Authorization` header attached
   and no host validation on the URL taken from `service.json` (`:196-212`) — the same planted-file
   shape as F-01, in miniature. (Same-user caveat as F-01 applies; the canonical-path-only read is
   better than the app's scavenger hunt.)

**Fix:** scan the whole tracked tree minus `node_modules/`, `target/`, `.cargo-home/`, `dist/`,
add key-shaped patterns (including `Basic <base64>` of the actual credential), redact both the
password and its base64 form, and pass `-MaximumRedirection 0` (or validate the host is loopback)
for step 1.

---

## P3

### F-12 [P3] Auth-header construction conflates password and token; an empty password silently suppresses a valid token

**Where:** `src-tauri/src/lib.rs:71-88`, `:224-241`.

```rust
if let Some(p) = &self.password {
    if !p.is_empty() { /* Basic header */ }
} else if let Some(t) = &self.token { /* Bearer header */ }
```

Because the `if let` matches on `Some("")`, the `else if` never runs: a file that yields
`password=""` plus a real token sends **no** auth header. Conversely the env path stores
`NEKOPEEK_OPENCODE_TOKEN` into the `password` field (`:234-238`, with `token: None`), so a token
configured for Bearer is sent as `Basic opencode:<token>` — wrong scheme, and it teaches users to
paste tokens into a password-shaped slot. (Audited clean on the narrow question: `headers()` can
emit at most one `authorization` entry, so no duplicate/conflicting Authorization headers originate
here; the doubled `user-agent` — client-level at `:322` plus per-request at `:75` — is harmless.)

**Fix:** normalise at construction: `password` XOR `token`, empty strings → `None`, and in the env
path map `NEKOPEEK_OPENCODE_TOKEN` to the `token` field.

### F-13 [P3] Server response bodies and full filesystem paths are returned to the frontend; `Endpoint` derives `Debug` over plaintext secrets

**Where:** `src-tauri/src/lib.rs:398-417` (errors), `:657-663` (snapshot error), `:549-554` (full
`directory`), `:61-69` (`Endpoint` derives).

`get_json`/`post_json` embed up to 200/300 chars of the server's response body in the error string,
which flows into `Snapshot.error` and is rendered (`main.ts:400`) and toasted (`main.ts:459,483`).
Rendering uses `textContent`, so this is not XSS — but a rogue/MITM server (F-01/F-03) gets arbitrary
text in the user's trusted widget ("session expired, re-enter …"), and error bodies can leak file
paths and session internals into screenshots/logs. `SessionView.directory` ships the user's full
absolute path to the webview even though the frontend interface doesn't declare it (`main.ts:5-19`
has `directory_name` only) — remove it from the DTO. Separately, `#[derive(Debug)]` on `Endpoint`
means any future `{:?}` log of an endpoint prints password+token in plaintext; today nothing logs
it (verified by grep), which is the only reason this is P3 and not P2. Secrets are also plain
`String`s cloned on every `endpoint()` call (`:354,381`) with no zeroisation — acceptable for a
local widget, but say so rather than implying cleanup.

**Fix:** map HTTP failures to generic messages ("service returned HTTP 401") and keep bodies
server-side only; drop `directory` from `SessionView`; hand-write a redacting `Debug` for `Endpoint`.

### F-14 [P3] Browser/demo fallback talks unauthenticated to a hard-coded `127.0.0.1:28894` and POSTs prompts without verifying the listener

**Where:** `src/main.ts:175-233`, `:447-479`.

When `!hasTauri`, the page fetches and POSTs prompts to whatever listens on port 28894, with no
auth header and (in `sendMessage`, `:448-453`) no prior `/api/info` version/identity check in that
code path. Any local process squatting that port harvests session metadata and prompt text. Today's
mitigations are accidental: under the shipped CSP this origin isn't even `connect-src`-allowed
(F-07), so the fallback only really runs under the Vite dev server — i.e. precisely where a
developer is least likely to notice. Dead-plus-dangerous is worse than either alone.

**Fix:** delete `browserFetchSnapshot` and both browser branches from the production bundle (keep
`DEMO` mode, which is local-only), or gate them behind `import.meta.env.DEV` with a visible warning.

### F-15 [P3] `localStorage` scale/opacity are unvalidated (`NaN`/huge values reach window sizing)

**Where:** `src/main.ts:77-95`; resize math at `src/main.ts:116-133` and `lib.rs:745-763`.

`Number(localStorage.getItem(...) ?? "100")` accepts `NaN`, `0`, negatives, or `1e9`; `applyScale`
persists the garbage back and feeds `(16 * scale)` into font size and `resize_window`. Tampering
requires local access/XSS already, so this is robustness, not a vuln boundary — but a corrupted
value bricks the widget layout on every launch with no reset. Similarly `resize_window` accepts any
`u32` dimensions from the renderer (`lib.rs:745,757-762`) with only a `max(1)` floor.

**Fix:** clamp to the UI's own ranges (scale 80–160, opacity 55–100) with `Number.isFinite` fallback
to 100, on both read and Rust-side resize.

### F-16 [P3] Single `innerHTML` sink (cat SVG) is safe today only by content, not by construction

**Where:** `src/main.ts:62-65`.

```ts
for (const host of document.querySelectorAll(".cat-host")) { host.innerHTML = catSvg; }
```

`catSvg` is a build-time `?raw` import of the authored `src/cat.svg` (inspected: no
`<script>`, event handlers, `foreignObject`, or external refs), so there is no live XSS. Everything
else server-derived correctly uses `textContent`/`createTextNode`/`dataset` (`main.ts:275,299-321,346,400-421`)
— a malicious session title like `<img src=x onerror=…>` renders inert. The sink is still a loaded
gun pointed at the one input most likely to be swapped for something generated later, and with F-02's
agent-RCE chain, a future SVG regression is not "just XSS". CSP `script-src` fallback to `'self'`
currently blunts inline handlers, which is luck to be relying on.

**Fix:** inline the SVG in `index.html` at authoring time, or parse with `DOMParser` and assert no
`script`/`foreignObject`/event attributes/`javascript:` hrefs (add a test that fails if `cat.svg`
gains any). Keep server data on the `textContent` discipline already in place.

### F-17 [P3] No rate limiting, confirmation, or audit on the destructive invoke surface (`send_prompt` / `interrupt_session`)

**Where:** `src-tauri/src/lib.rs:677-722`, handler registration `:920-928`; frontend `:439-485`.

Rust enforces the 8000-char prompt cap (`:687-691`, mirrored by `maxlength` in `index.html`) — good.
Beyond that, any code running in the webview can call `send_prompt` in a tight loop: no in-flight
limit, no per-session throttle, no confirmation for interrupt. The frontend disables the button
while sending (`main.ts:441`), but that's advisory to the very layer being trusted. Impact is
bounded by "renderer already compromised ⇒ agent RCE anyway", yet a *partial* compromise (a buggy
dependency gadget, a future XSS) gets an expensive, noisy primitive instead of a mediated one, and
honest accidents (double-submits from the poll/Enter paths) have no backstop.

**Fix:** a small token bucket + single in-flight slot in `ClientState` (e.g. ≤1 prompt/2 s,
interrupt ≤1/2 s), enforced in Rust. Cheap insurance, no UX cost.

---

## Verified clean (no finding)

- **No committed secrets in lockfiles/manifests.** Scoped regex scan (`NEKOPEEK_OPENCODE_PASSWORD=`,
  `Basic <b64>`, `ghp_…`, `sk-…`) over `bun.lock` and `src-tauri/Cargo.lock` (115 KB, present),
  `package.json`, `Cargo.toml`: zero hits. `.gitignore` correctly excludes `.env*`, `node_modules/`,
  `target/`, `.cargo-home/`. The only password-shaped literals in the tree are test fixtures
  (`lib.rs:973-998`, `"abc"`/`"pw123"`, obviously fake) and the placeholder `"<password>"` in docs.
- **Server→frontend rendering is XSS-safe.** All session titles/agents/models/directories and toast
  text go through `textContent`/`createTextNode` (F-16 records the one exception and why it's
  currently inert). `data-sessionId` is a DOM property, never parsed as HTML.
- **No shell injection surface.** The sole subprocess uses a fixed argv with no shell (`lib.rs:290-292`);
  window commands take typed scalars; `snap_corner` falls back to a fixed corner for unknown strings
  (`:804-808`). The F-04 problem is binary *resolution*, not injection.
- **No credential logging in `lib.rs`.** `grep` finds no `println!`/`eprintln!`/`log` of endpoints or
  headers; errors carry paths/status/bodies (F-13), never the `Authorization` value. `Snapshot.endpoint`
  exposes only a source label (`lib.rs:588,668-675`), not the URL or password, to the frontend.
- **Dependency surface is genuinely minimal.** Runtime JS dep is only `@tauri-apps/api`
  (`package.json:16-18`); Rust has no fs/shell/http/clipboard plugins at all (`Cargo.toml:16-24`) —
  the webview cannot touch the filesystem or spawn processes through Tauri APIs, only through the
  seven hand-written commands at `lib.rs:920-928`. `reqwest` is `default-features = false` with
  `rustls-tls` (`Cargo.toml:21`) — no OpenSSL, no native-tls downgrade path. `strip = true`,
  thin LTO (`:26-30`). No updater plugin.
- **Directory query encoding is correct** (`lib.rs:636-642` uses `urlencode`), which makes its
  absence in F-02 a plain inconsistency rather than a missing capability.
- **SSE payload minimisation** — only `type` and `sessionID` cross to the frontend (`lib.rs:877-898`),
  never raw event bodies.
- **Smoke script core handling** — canonical-path-only read, password never printed, userinfo
  stripped from logged URLs, PID-scoped process cleanup (`smoke.ps1:386-400` finally block touches
  only the launched PID). F-11 is about its scan coverage/redaction edges, not its centre.

---

## Counts

| Severity | Count | IDs |
|---|---|---|
| P0 (ship-blocker) | 1 | F-01 |
| P1 | 4 | F-02, F-03, F-04, F-05 |
| P2 | 6 | F-06, F-07, F-08, F-09, F-10, F-11 |
| P3 | 6 | F-12, F-13, F-14, F-15, F-16, F-17 |
| **Total** | **17** | |
