# Round 2 — Security audit: nekopeek (re-verification of Round 1 fixes)

**Scope (read-only):** current tree at `D:\mes` — `src-tauri/src/lib.rs` (1169 lines),
`src/main.ts`, `src-tauri/capabilities/default.json`, `src-tauri/tauri.conf.json`,
`scripts/smoke.ps1`, `scripts/build.ps1`, `src/cat.svg`, `index.html`, `vite.config.ts`,
`package.json`, `src-tauri/Cargo.toml`, `README.md`, `.gitignore`, `smoke.txt`, plus the
generated capability schema/build output and the vendored `reqwest`/`tokio` sources under
`.cargo-home` (used only to confirm library defaults). No code was edited; the only file
written is this report.

**Method:** every Round-1 finding F-01…F-17 re-checked against current code with
file:line evidence. Suspicious helpers were traced by hand and by exact-logic simulation
(the `is_loopback_url` string operations and the PowerShell `-replace` were replicated
and run against adversarial inputs). Library behaviour claims were verified against the
vendored sources actually compiled (`cargo tree --locked -e features -i reqwest`).

**Threat model:** unchanged from Round 1 — the credential in
`~/.local/state/opencode/service.json` is an agent-control credential; frontend compromise
chains to agent RCE via `send_prompt`. Same-user file-write is *not* treated as a free
pass when the code's own comments/README promise "loopback only" (`lib.rs:5-6`,
`README.md:37`) — a broken loopback check is a defect even if planting the file needs
local access, because it converts local trust into network credential disclosure.

**Headline:** of 17 Round-1 fixes, **2 are FIXED, 13 are PARTIAL, 2 are NOT FIXED**
(both explicitly "wontfix" in the fix log) and **0 are cleanly REGRESSED** as a whole —
but two of the "PARTIAL"s (F-01, F-04) retain P1 cores inside a fixed-looking shell,
and the fix log over-claims on at least F-08, F-12 and F-13. Details and the final
verdict table are at the end.

---

## 1. Re-verification of Round-1 fixes

### F-01 [P0 → now P1 residual] Password to any host — **PARTIAL**

What genuinely improved:

- `shared_password` cross-file pairing is **gone**. Password and URL now come from the
  same file (`lib.rs:256-282`); a planted URL-only file no longer harvests the real
  password from a later candidate. This kills the original P0 chain.
- `%TEMP%\opencode\service.json` and `%USERPROFILE%\service.json` candidates removed
  (`lib.rs:215-218`); remaining candidates are the standard state/config locations
  (`lib.rs:187-214`).
- Registration and CLI candidates are at least *passed through* a loopback filter
  (`lib.rs:274-276`, `:313`, and again in `endpoint()` at `:419-421`), and a 64 KiB
  nominal file cap exists (`:262-264`, though see F-08 on enforcement order).

Why it is still not fixed — the loopback check itself is broken. `is_loopback_url`
(`lib.rs:224-235`) is hand-rolled string surgery:

```rust
let authority = rest.split('/').next().unwrap_or("");
let host = if let Some(stripped) = authority.strip_prefix('[') {
    stripped.split(']').next().unwrap_or("")
} else {
    authority.split(':').next().unwrap_or("")
};
host.eq_ignore_ascii_case("localhost") || host == "::1" || host.starts_with("127.")
```

Traced/simulated against adversarial inputs (exact replica of the logic above):

| Input | Check result | Actual URL host | Verdict |
|---|---|---|---|
| `http://127.0.0.1:28894` | allow | 127.0.0.1 | correct |
| `http://0x7f.1:4096` | deny | 127.0.0.1 (WHATWG IPv4) | fail-closed, safe |
| `http://2130706433:4096` | deny | 127.0.0.1 (WHATWG IPv4) | fail-closed, safe |
| `http://127.0.0.1@evil.com/` | **allow** | **evil.com** (userinfo `127.0.0.1`) | **BYPASS** |
| `http://127.0.0.1:4096@evil.com/` | **allow** (`split(':')` → `127.0.0.1`) | **evil.com** | **BYPASS** |
| `http://localhost:4096@evil.com/` | **allow** (`split(':')` → `localhost`) | **evil.com** | **BYPASS** |
| `http://[::1]:4096@evil.com/` | **allow** (bracket branch → `::1`) | **evil.com** | **BYPASS** |
| `http://127.0.0.1%09@evil.com/` | **allow** | **evil.com** | **BYPASS** |
| `http://127.evil.com/` | **allow** (`starts_with("127.")`) | **127.evil.com** (attacker DNS) | **BYPASS** |
| `http://127.0.0.1.evil.com/` | **allow** | **127.0.0.1.evil.com** | **BYPASS** |
| `http://127.999.999.999/` | **allow** | invalid/reg-name | **BYPASS (shape)** |
| `http://localhost.evil.com/` | deny | evil subdomain | correct |

So the two exotic-IP forms the prompt hypothesised (`0x7f.1`, `2130706433`) are
**not** bypasses — they are rejected (fail-closed). The real bypasses are boring:
**userinfo (`@`) is never considered**, and **`host.starts_with("127.")` accepts any
DNS name beginning `127.`**. The `endpoint()` re-check at `lib.rs:419` uses the same
function, so the "defence in depth" is illusory. The unit test (`lib.rs:1107-1118`)
covers only benign cases plus `localhost.evil.com` — it never tests `@`, `127.*.evil`,
or the next item.

Compounding it, the `0.0.0.0` rewrite (`lib.rs:271-273`) runs *before* the check and
manufactures bypasses:

```rust
if u.contains("://0.0.0.0") { u = u.replace("://0.0.0.0", "://127.0.0.1"); }
```

- `http://0.0.0.0@evil.com/` → `http://127.0.0.1@evil.com/` → allow, host evil.com.
- `http://0.0.0.0.evil.com/` → `http://127.0.0.1.evil.com/` → allow (`starts_with
  "127."`), host `127.0.0.1.evil.com`.
- `http://0.0.0.0:4096@evil.com/` → `http://127.0.0.1:4096@evil.com/` → allow, host evil.com.

Also still open from the Round-1 fix prescription:

- **No scheme check inside the helper** (any `proto://127.…` passes the helper). In
  practice all callers pre-filter `http://`/`https://` (`lib.rs:125,171,240,313`), so
  this is latent, but a security predicate that ignores scheme is wrong by construction.
- **No rejection of userinfo/query/fragment/path** in the accepted base URL, and the
  original string (not a reconstructed `scheme://host:port`) is stored and later
  suffixed (`lib.rs:359` `format!("{}/api/info", …)`, `:439` `format!("{}{}", …)`).
  `http://127.0.0.1:4096?x=/api/info#frag` style bases corrupt every downstream path.
- **Env override is an unrestricted exception** (see R2-06): any scheme-`http(s)` host
  on the internet/LAN, cleartext `http://` allowed, no HTTPS-only rule, no
  `NEKOPEEK_ALLOW_REMOTE` gate, no warning surfaced — `lib.rs:238-254`, exempted at
  `:419`. The fix log calls this "the sole, explicitly user-configured exception";
  `README.md:37` still claims *"Localhost only"* and `lib.rs:6` *"over loopback only"*.
  Both statements are false as shipped.
- **Redirect/proxy hardening absent**: neither client builder sets
  `.redirect(Policy::none())` or `.no_proxy()` (`lib.rs:339-349`). Redirects are live
  (see R2-03). The proxy half is currently latent only — `cargo tree` confirms the
  compiled reqwest feature set is `{json, stream, rustls-tls}` with
  `default-features = false` (`Cargo.toml:21`), so `system-proxy` (a `default`-feature
  component in reqwest 0.12.28) is **not** compiled in today; `.no_proxy()` is still
  one feature-unification away from mattering.

Severity now P1, not P0, only because same-file pairing removed the planted-file
password-harvest chain: exploiting the bypass needs the attacker URL and the real
password in the *same* file, DNS control of a `127.*` name in a genuine registration,
or the env path. That is a mitigation, not a fix. **Verdict: PARTIAL.**

### F-02 [P1] `session_id` unencoded in path — **FIXED**

`valid_session_id` (`lib.rs:481-487`) allowlists `[A-Za-z0-9_-]{1,128}` — `?`, `#`,
`%`, spaces, dots and separators all rejected. Both paths now percent-encode
(`lib.rs:772,788` `urlencode(&session_id)`, encoder at `:493-504`), and validation
runs *before* endpoint discovery (`:764-766,781-783`). This is the fix Round 1 asked
for, done properly (belt and braces). Residual nit, tied to F-14: the browser fallback
branches still only `encodeURIComponent` with no charset check (`main.ts:616,645`) —
acceptable only because those branches are themselves the F-14 problem.

### F-03 [P1] `verify()` accepts any 2xx JSON — **PARTIAL**

Improved (`lib.rs:358-376`): requires success status, parseable JSON, `version`
present, non-empty, first char an ASCII digit. But Round 1 asked for `^2\.` plus
expected shape; what shipped accepts `"9"`, `"2anything"`, `"0.0"` — anything
digit-led. A loopback squatter lies trivially (`{"version":"2.0.0"}`). Worse, two
surrounding behaviours hollow the check out:

- **Cached endpoints skip verify for 30 s** (`lib.rs:384-396`): within
  `DISCOVERY_TTL` the cached `(endpoint, version)` is returned with no network check.
  If the real service dies and a squatter binds the port inside that window, the
  password (and prompts) go to the squatter until TTL expiry — `get_snapshot` does
  not invalidate the cache on 401s either (errors are folded into `Snapshot.error`
  at `:729-731`, cache untouched).
- **Redirect-following** (R2-03): a candidate that 302s `/api/info` to the *real*
  service borrows its genuine digit-version body, `verify(candidate)` passes, and
  subsequent credentialed/prompt traffic goes to the candidate. `verify` currently
  proves "someone reachable from this URL has a version", not "this service is it".

The smoke script demands `version.StartsWith('2.')` (`smoke.ps1:239-240`) — the app
is still held to a lower standard than its own smoke test. **Verdict: PARTIAL.**

### F-04 [P1] `opencode service status` via bare PATH name, sync, no timeout — **PARTIAL** (availability fixed, hijack untouched, timeout doesn't kill)

Fixed parts: the call is now async (`tokio::process`, `lib.rs:296-306`) inside a 2 s
`tokio::time::timeout`, and a 10 s negative cache (`lib.rs:325`, `:397-402,429-431`)
stops the respawn-per-poll churn. Credit where due.

Not fixed / newly broken:

- **Still bare name**: `Command::new("opencode")` (`lib.rs:300`) with no absolute-path
  resolution, no sanitised environment, no fixed `current_dir` (inherits the launcher
  cwd — i.e. the cloned project directory the user launched nekopeek from). Windows
  `CreateProcess` search-order hijack via a planted `opencode.exe` in cwd/PATH is
  exactly as exploitable as in Round 1. Round 1's preferred fix — delete CLI discovery
  entirely — was not taken; none of the binary-resolution mitigations were either.
- **Timeout does not terminate the child.** `timeout(2s, cmd.output())` drops the
  future on expiry, but tokio's default is `kill_on_drop = false` (vendored
  `tokio-1.54.2/src/process/mod.rs:1099`; docs at `:827-835` and `:1037-1038`:
  dropping the `output()` future kills the child *only if* `kill_on_drop(true)` was
  set — nekopeek never sets it). A hung/malicious `opencode` is orphaned and keeps
  running; repeated discoveries can accumulate orphans. The `timeout` bounds the
  *poll*, not the *process*.
- **Unconditional spawn before verification**: `endpoint()` always runs
  `discover_from_cli().await` (`lib.rs:407`) after merely *collecting* the file
  candidate, before any candidate is verified (`:416-428`). So in healthy operation
  the hijackable binary executes on every TTL expiry (~30 s) even though the file
  candidate alone is sufficient, and a hanging CLI adds up to 2 s to every
  rediscovery. CLI discovery should be a *fallback after* file verification failure.
- **No output bound**: `.output()` collects stdout/stderr unbounded into memory.
- Negative cache is 10 s (Round 1 suggested 30–60 s) and has races (R2-05).

**Verdict: PARTIAL** — the liveness sub-findings are fixed; the code-execution
sub-finding (the serious half) is not.

### F-05 [P1] Greedy registration parser, cross-subsystem secret pairing — **PARTIAL**

The parser is essentially unchanged (`lib.rs:100-185`): recursive walk of the whole
document, `key.contains("url") || key.contains("address")` (`:122-124`), secret-like
keys still include `"secret"` and `"key"` (`:140-156`), any nested `"port"` number is
harvested (`:157-161`), and bare URL strings inside arrays are accepted (`:167-179`).
Round 1's prescription — strict top-level `url`/`password` only — was not implemented.

Mitigations that did land and do matter: same-file pairing (F-01), the (flawed)
loopback filter, plantable TEMP/home-root candidates dropped, and password/token
exact-key matching is slightly narrower than before (`:131-134`). But the greedy
*extraction* surface remains: a same-file document like
`{"remote":{"url":"http://127.evil.example","key":"<other-subsystem-secret>"}}` still
extracts the nested URL and the nested `key` secret and pairs them — now gated only
by the bypassable loopback check. The port-only path (`lib.rs:284-291`) still turns
any nested `"port"` into `http://127.0.0.1:<port>` *with* that file's
password/token attached. **Verdict: PARTIAL** (channel narrowed, parser not fixed).

### F-06 [P2] Over-broad capabilities — **FIXED** (and the app still works — see §2/R2-13)

`capabilities/default.json:6-9` now grants exactly
`core:event:allow-listen` + `core:window:allow-start-dragging`; `core:default` and
all the unused window/path/emit grants are gone. Sufficiency was checked call-site by
call-site (detail in R2-13): the only Tauri JS API used is `listen`
(`main.ts:138-147`), drag regions use the retained grant, and everything else goes
through the hand-rolled `__TAURI_INTERNALS__.invoke` to custom Rust commands
(`main.ts:129-134`), which are app commands, not ACL-gated plugin commands. The JS
`setSize` fallback that needed `allow-set-size` no longer exists (`main.ts:153-162`
uses only the Rust `resize_window` command). No functional breakage found; the one
latent gap (`allow-unlisten` absent, but the returned unlisten fn is discarded and
never called) is noted in R2-13. **Verdict: FIXED.**

### F-07 [P2] CSP hardening — **PARTIAL** (self-declared partial; agreed)

`tauri.conf.json:35` now has explicit `script-src 'self'`, `object-src 'none'`,
`base-uri 'self'`, `frame-ancestors 'none'` — real gains. Still missing or retained
from Round 1: `style-src 'unsafe-inline'` (kept, justified as Vite/Cssom — plausible
for Vite dev `<style>` injection, unnecessary in prod), `img-src 'self' data:` (still
unused — the cat is inline SVG; `data:` images remain allowed for no reason), and no
`form-action` directive despite the `#composer` form (`index.html:41`). Functionally
the CSP is sufficient for the app: `connect-src … ipc: http://ipc.localhost` covers
Tauri IPC for invoke/listen, and prod assets are same-origin. **Verdict: PARTIAL.**

### F-08 [P2] Unbounded reads — **PARTIAL** (caps exist, enforcement is after allocation; fix log over-claims "Fixed")

- Registration files: `read_to_string` loads the *entire* file, **then** the 64 KiB
  check runs (`lib.rs:259-264`). A planted 500 MB `service.json` is fully read before
  rejection. The cap does not bound the read it pretends to bound.
- HTTP bodies: `resp.text().await` loads the whole body, **then** `len() >
  MAX_BODY_BYTES` (4 MiB) is checked (`lib.rs:446-449,464-467`). The 4 s client
  timeout bounds duration, not bytes — loopback can deliver very large bodies inside
  4 s. The check converts OOM into a late error only if the process survives the
  allocation.
- `verify()` (`lib.rs:368` `resp.json().await`) has **no cap at all** — a rogue
  candidate serving a huge `/api/info` JSON body is parsed unbounded before the
  version check. This is the first request made to any discovered candidate.
- CLI `output()` stdout/stderr unbounded (F-04).

No streaming/bounded reader anywhere (`bytes_stream` is used only for SSE). The fix
is `Content-Length` pre-check + accumulate-and-abort streaming reads everywhere,
`metadata().len()` (or `take(64 KiB + 1)`) before reading files. **Verdict: PARTIAL.**

### F-09 [P2] SSE: no idle timeout / stale discovery / per-chunk UTF-8 — **PARTIAL**

Fixed properly: byte-buffered line assembly (`lib.rs:948-960` — a multibyte char
split across chunks can no longer be corrupted, since `0x0A` never occurs inside a
UTF-8 multibyte sequence and decoding happens per *complete line*); 45 s idle timeout
(`:952`); dedicated no-total-timeout `stream_http` client (`:345-349`, used at `:931`);
reconnect re-enters `endpoint()` (`:923`).

Remaining from Round 1's prescription:

- **`sessionID` is still forwarded as an unbounded cloned `Value`**
  (`lib.rs:980-993`) — no "short string only" check. `type` is likewise unbounded.
  A hostile/buggy server can make the backend clone and IPC-emit up to ~1 MiB JSON
  per event. (Frontend ignores the payload, `main.ts:139-141`, limiting impact to
  CPU/IPC burn.)
- **No Rust-side emit rate limiting.** A flood resets the frontend's 350 ms debounce
  on every event (`main.ts:140-141`), indefinitely postponing event-driven refresh
  and burning IPC/CPU; only the 3 s/8 s poll saves correctness.
- Reconnect "re-discovery" is cache-trusting: `endpoint()` returns the cached
  endpoint unverified inside the TTL (F-03), so a restarted service on a new
  port/password can be missed for up to 30 s by the stream path.
- Multi-line `data:` payloads still unsupported (acknowledged as C-10 partial in the
  fix log — a server that splits JSON across `data:` lines gets its event silently
  dropped).

**Verdict: PARTIAL.**

### F-10 [P2] Click-through lockout / no reset on relaunch — **PARTIAL** (user path fixed; adversarial/quiet paths not)

Fixed: single-instance callback now calls `set_ignore_cursor_events(false)`, shows
and focuses the window, and emits `clickthrough-reset` (`lib.rs:1007-1017`), which the
frontend mirrors into the checkbox (`main.ts:144-147`). Enabling now goes through a
visible 5 s countdown cancellable by unchecking (`main.ts:737-764`). The guaranteed
lockout for a *cooperating* user is gone.

Residuals:

- **The countdown is frontend-only theatre.** The Rust command
  (`lib.rs:804-811`) accepts `set_click_through(enabled)` from any webview invoke
  with no confirmation token. Any script that reaches the renderer (the F-16 sink,
  a future XSS) locks the user out instantly, countdown or not. Renderer compromise
  already implies `send_prompt` RCE, so this is defence-in-depth, but the fix log's
  "Fixed" should not be read as "the primitive is mediated".
- **Quiet-mode suppression** (new, R2-09): countdown warnings are sent via
  `showToast` (`main.ts:748,762`), which silently drops non-error toasts when
  "Cat only" is checked (`main.ts:332-334`). Path: enable Cat-only → manually expand
  (allowed) → check Click-through → **no visible countdown at all**, then the window
  goes click-through 5 s later. Relauch still rescues, but the guardrail is invisible
  precisely in the mode a distracted user would be in.
- No auto-revert timer after applying (Round 1 suggested one; relaunch is the only
  escape). Any local process that can exec nekopeek a second time can also reset
  click-through and steal focus/show the window (`lib.rs:1007-1016`) — intended as
  the escape hatch, but it is unauthenticated focus-stealing by anything same-user.
- Minor race: `clickthrough-reset` emitted before the first instance's `listen`
  registration lands (dynamic import still pending) is lost; Rust has already cleared
  ignore-cursor-events and a fresh page's checkbox defaults unchecked, so state
  reconverges — noted for completeness, not counted against the verdict.

**Verdict: PARTIAL.**

### F-11 [P2] Smoke secret-scan scope/redaction — **PARTIAL** (two of four sub-findings fixed; step 1 still trusts the URL)

Fixed: Step 4 now walks the whole repo tree minus build/cache dirs
(`smoke.ps1:431-436`), so lockfiles, configs, `index.html`, `scripts/**` and `docs/**`
are covered (the old README/src-only scope is gone). `Protect-SecretText` now redacts
the plaintext password **and** both base64 forms (`smoke.ps1:86-101`), and Step 4
matches both base64 forms of the live credential (`:463-468,500-509`).

Not fixed:

- **Step 1 still sends the `Authorization: Basic …` header to whatever URL is in the
  canonical `service.json`, with redirects followed.** No loopback/host validation
  exists (`smoke.ps1:203-221`); all three `Invoke-RestMethod` calls (`:235,248,256`)
  lack `-MaximumRedirection 0`. Round 1 asked for exactly that (or host validation);
  neither landed.
- **The `-replace` "fix" is string surgery with a userinfo bypass** (`smoke.ps1:221`):
  `$serviceUrl -replace '://0\.0\.0\.0(:|/|$)', '://127.0.0.1$1'`. Traced (PowerShell
  `-replace` is a global, case-insensitive .NET regex; `$1` is the delimiter group):
  - `http://0.0.0.0:4096`, `http://0.0.0.0`, `http://0.0.0.0/` → correctly become
    `http://127.0.0.1…` (`$1` = `:`, ``, `/` respectively). This much works.
  - `http://0.0.0.0@evil.com/` → **no match** (`@` is not in `(:|/|$)`) → credential
    is sent to evil.com unchanged.
  - `http://0.0.0.0:4096@evil.com/` → **matches on `:`** → becomes
    `http://127.0.0.1:4096@evil.com/` → real host is evil.com; the rewrite *creates*
    the bypass shape. Same disease as F-01, in the checker.
  - `http://0.0.0.0.evil.com/` → no match (`.` after the IP) → sent to the evil name.
  - `http://user@0.0.0.0:4096/` → no `://0.0.0.0` substring → left as `0.0.0.0`.
  - Global replace also rewrites occurrences inside the *path*
    (`http://127.0.0.1:4096/://0.0.0.0/y` → `…/://127.0.0.1/y`) — harmless here,
    proof the transformation is not URL parsing.
  The correct fix is `[System.Uri]` parsing, exact host comparison
  (`127.0.0.1`/`::1`/`localhost`, with the single literal `0.0.0.0` mapped), and
  reconstructing the URL from scheme/host/port — the script already has `System.Uri`
  in `Get-SafeUrlDescription` (`smoke.ps1:143-151`) but only uses it for logging.
- **Patterns still narrow**: only the live password, its two exact base64 forms, a
  `NEKOPEEK_OPENCODE_PASSWORD=` assignment, and `gtfy[ac]…` (`smoke.ps1:457,495-524`).
  No generic shapes (`ghp_`, `AKIA`, `sk-`, private-key headers, `Authorization:
  Basic …` of *other* credentials), no rotated/old password detection, no
  padding-stripped/base64url/line-wrapped base64 forms (a PEM-style wrapped token
  will not `Contains()`-match the long exact string at `:504`). `Protect-SecretText`
  likewise misses padding-stripped and base64url forms.
- **Silent skips** (new code, R2-12): files >2 MiB and binary-extension files are
  skipped with no skipped-count in the report (`smoke.ps1:445-451`) — "scanned N
  files; no hits" (`:540`) overstates coverage by omission. (Ordinary dotfiles are
  *not* missed on Windows — verified `.gitignore` is enumerated without `-Force`;
  files/dirs with the Hidden *attribute* are.)
- Header documentation is stale: the synopsis still describes the old scope
  (`smoke.ps1:14-17`). **Verdict: PARTIAL.**

### F-12 [P3] password/token conflation; empty password suppresses token — **PARTIAL** (fix-log claim is wrong for the env path)

File path: improved — empty password/token strings are filtered at parse
(`lib.rs:136-138,152-155`), so a file yielding `password=""` + real token now
correctly sends Bearer. But:

- **`headers()` still has the original `else if` structure** (`lib.rs:76-85`): *any*
  `Some(password)` — including `Some("")` — suppresses the token branch, and a
  non-empty password silently wins over a simultaneously-present token. No
  constructor-level normalisation ("XOR, empties → None") was added; the invariant
  depends on every call site remembering to filter.
- **Env path still maps the token into the password field**:
  `NEKOPEEK_OPENCODE_TOKEN` falls through `.or_else(...)` into `password`
  (`lib.rs:243-250`) with `token: None` (`:251`). A Bearer token configured via env
  is sent as `Basic opencode:<token>` — exactly the Round-1 bug, unchanged. The fix
  log's "Fixed by construction (empty values filtered at parse)" is true for files
  and false for env, which is the path users are told to use in `README.md:33-34`.

**Verdict: PARTIAL.**

### F-13 [P3] Response bodies / full paths to frontend; `Endpoint: Debug` — **PARTIAL** (one of three sub-fixes landed)

- `#[derive(Debug)]` on `Endpoint`: **fixed** — only `#[derive(Clone)]` remains
  (`lib.rs:60`). (No secrets in `SessionView`/`Snapshot` Debug derives.)
- Error bodies: **not fixed.** `get_json`/`post_json` still embed up to 200/300
  chars of the server body in the error string (`lib.rs:451,469`), which flows
  verbatim into `Snapshot.error` (`:729-731`) → rendered (`main.ts:417,547`) and
  into toasts via `String(e)` (`main.ts:628,655`), plus 200 chars in the browser
  branches (`main.ts:621,650`). `textContent` rendering prevents XSS, but a rogue
  endpoint still gets arbitrary trusted-widget text, and bodies can carry paths.
  Round 1 asked for generic messages ("HTTP 401") with bodies kept server-side;
  the fix log instead re-states truncation as the fix.
- `directory`: **not fixed, acknowledged.** `SessionView.directory` still serializes
  the full absolute path to the webview (`lib.rs:41,612-617`) even though the TS
  interface doesn't declare it (`main.ts:5-19`) and the frontend only renders
  `directory_name`. The fix log's justification ("needed for per-directory
  permission queries") does not hold: those queries run in Rust (`lib.rs:693-697`)
  on the pre-serialization struct — the field could be `#[serde(skip)]` or split
  into an internal DTO. As shipped, full filesystem layout crosses into the renderer.

**Verdict: PARTIAL.**

### F-14 [P3] Browser fallback to unauthenticated `127.0.0.1:28894` — **PARTIAL**

Improved: the snapshot path is now opt-in (`?browser=1`, `main.ts:279-289`) and
checks a digit-led version before trusting (`:213`). Still open:

- The constant base `http://127.0.0.1:28894` (`main.ts:205`) and both browser
  `sendMessage`/`interruptSelected` branches (`:616-621`, `:645-650`) **remain in the
  production bundle**, and crucially the send/interrupt branches check
  **neither** `?browser=1` **nor any `/api/info` verification** — they POST prompt
  text to whatever squats 28894 at send time. (Reachability today needs a
  `selectedId`, which the gated-off snapshot path won't populate — but that is
  emergent, not enforced: any future code path that sets a selection in browser
  mode arms unauthenticated prompt POSTs, and with `?browser=1` a squatter that
  returns `{"version":"2"}` passes the snapshot check and harvests prompts.)
- No `import.meta.env.DEV` gate and no visible warning; a production build served
  statically and opened with `?browser=1` still exercises this code. The Tauri CSP
  `connect-src` (correctly) blocks it in-app, which makes its retention in the
  bundle pure risk with no product benefit.

**Verdict: PARTIAL.**

### F-15 [P3] Unvalidated `localStorage` scale/opacity; unbounded `resize_window` — **PARTIAL**

Frontend now clamps with `Number.isFinite` fallback and wraps storage in try/catch
(`main.ts:74-89`); slider ranges are sane (`index.html:54,58`). But:

- **Missing-key regression (new, introduced by the fix):**
  `Number(localStorage.getItem(key))` with no stored value is `Number(null) === 0`,
  which is finite, so it clamps to the **minimum** (scale 60, opacity 70) instead of
  the 100 fallback (`main.ts:76-78,95-96`) — the old `?? "100"` default was dropped.
  First run now starts at 60 % size / 70 % opacity. Security impact nil, but it is a
  fresh defect in the changed code and contradicts "fallback" claims.
- Rust side still unclamped: `resize_window` accepts any `u32`, floors at 1, no
  ceiling (`lib.rs:817-835`); `(width as f64 * scale) as i32` saturates at
  `i32::MAX` for huge inputs, then `set_size` is asked for ~2.1 billion physical px.
  A compromised/buggy renderer can weaponise window sizing; Round 1 asked for
  Rust-side clamping to the UI's own ranges.

**Verdict: PARTIAL.**

### F-16 [P3] Single `innerHTML` sink (cat SVG) — **NOT FIXED** (wontfix)

`host.innerHTML = catSvg` remains (`main.ts:62-65`), fed by the `?raw` import
(`main.ts:2`). The current `src/cat.svg` (inspected, 36 lines) contains no
`<script>`, event handlers, `foreignObject`, or external references — safe today by
content, exactly as Round 1 found. The fix log disposition is "Wontfix beyond
documentation", but there is no documentation beyond the one-line comment at
`main.ts:62`, and no test asserts the SVG stays inert. With `script-src 'self'`
now explicit the blast radius is blunted further, but the construction (constant
string → `innerHTML`) is unchanged. Recorded as **NOT FIXED** per its own disposition.

### F-17 [P3] No rate limiting/confirmation/audit on `send_prompt`/`interrupt_session` — **NOT FIXED** (wontfix)

Rust still enforces only the 8000-char cap and session-id validation
(`lib.rs:749-794`); no token bucket, in-flight slot, or confirmation. The frontend
"sending" guard is advisory and, for interrupt, broken: `interruptSelected` checks
`sending` (`main.ts:637`) but **never sets it** (compare `sendMessage` at
`:606,630`) — double-clicking Stop double-sends today, with honest UI alone, no
attacker needed. Fix-log disposition is explicit wontfix. Recorded as **NOT FIXED**.

---

## 2. New / newly-introduced issues in the Round-1 fix code

Findings R2-01…R2-07 overlap F-verdicts above deliberately: they are the *mechanisms*
by which the partial fixes fail, in the changed code. R2-08…R2-13 are new surface.

### R2-01 [P1] `is_loopback_url` is a bypassable hand-parser pretending to be an allowlist
`src-tauri/src/lib.rs:224-235` (+ rewrite at `:271-273`, reuse at `:419`).
Evidence and traced input table are under F-01. The helper fails open on userinfo
(`127.0.0.1@evil`, `localhost:4096@evil`, `[::1]:4096@evil`), on any DNS name
beginning `127.` (`127.evil.com`, `127.0.0.1.evil.com`), and the preceding
`0.0.0.0 → 127.0.0.1` string replace manufactures further bypasses
(`0.0.0.0@evil`, `0.0.0.0.evil.com`). Exotic IPv4 spellings (`0x7f.1`, `2130706433`)
are rejected — fail-closed, not a bypass.
**Fix:** parse with `reqwest::Url` (already a dependency — the `url` crate),
require scheme `http`/`https`, `username()` empty and `password()` none, no
query/fragment and path ∈ {`""`, `"/"`}; accept host iff
`host_str == "localhost"` or `host_str().parse::<IpAddr>().is_ok_and(|ip|
ip.is_loopback())` (the `url` crate's WHATWG IPv4 parser normalises
`2130706433`/`0x7f.1` to `127.0.0.1`, which is then correctly loopback — or reject
non-canonical spellings outright, either is safe if done via the parser);
**reconstruct** `base_url` as `{scheme}://{host}:{port}` from parsed components and
discard the original string. Delete the substring `replace`. Add the F-01 table
above as unit tests.

### R2-02 [P1] CLI discovery still executes a bare-name binary, orphans it on timeout, and runs it even when the file candidate already works
`src-tauri/src/lib.rs:296-310,403-408`.
`Command::new("opencode")` inherits cwd (the user's project dir) and PATH — a cloned
repo containing `opencode.exe` gets code execution when the widget rediscovers.
`timeout(Duration::from_secs(2), …output())` does not kill the child on expiry:
tokio defaults to `kill_on_drop = false` (vendored `tokio-1.54.2/src/process/mod.rs:1099`;
`:1037-1038` documents kill-on-drop for `output()` only when opted in). And
`endpoint()` spawns the CLI *before* verifying the file candidate (`:407` before
`:416-428`), every TTL expiry, adding up to 2 s latency and a needless execution of
the hijackable binary in the healthy case. Stdout/stderr are collected unbounded.
**Fix:** preferred — delete CLI discovery (file discovery is the documented path).
If retained: resolve an absolute path from known install dirs, `.current_dir()` a
neutral dir, `.env_clear()` with a minimal explicit PATH, `.kill_on_drop(true)` via
`spawn()` + `wait_with_output()` under the timeout, cap captured output (e.g. first
8 KiB via a bounded reader), and invoke it **only after** file candidates fail
verification.

### R2-03 [P2] Both reqwest clients follow redirects — `verify()` trust can be laundered through a redirect
`src-tauri/src/lib.rs:339-349` (both builders), used at `:358-368`, `:438-475`, `:931-935`.
Neither builder calls `.redirect(Policy::none())`, so the default policy (follow up
to 10) is live. Mitigating fact, verified in vendored `reqwest-0.12.28/src/redirect.rs:239-251`:
`Authorization` is stripped on cross-host/port redirects, so the password does not
leak to a *different* host via the hop — but that does not save `verify()`: a rogue
loopback candidate answering `/api/info` with `302 → http://127.0.0.1:<real-port>/api/info`
receives the genuine version body, `verify(rogue)` passes, and all subsequent
credentialed requests and prompt POSTs go to the rogue (`lib.rs:422-426`). Same-host
`307/308` redirects also replay POST bodies to attacker-chosen paths on the same
host, and the SSE client (`lib.rs:345-349,931`) inherits the same behaviour.
`.no_proxy()` is absent too — latent only today (`system-proxy` feature not compiled
in; confirm with `cargo tree`), one feature change from live.
**Fix:** `.redirect(reqwest::redirect::Policy::none()).no_proxy()` on **both**
builders; treat 3xx as verification failure. (A `Policy::none()` SSE client simply
reconnects with backoff on redirect responses — acceptable.)

### R2-04 [P2] Size caps are checked after the allocation they claim to prevent
`src-tauri/src/lib.rs:259-264,368,446-449,464-467`; CLI output at `:298-310`.
File read-then-length-check, `resp.text()`-then-length-check, and `verify()`'s
`resp.json()` with no cap at all. A rogue endpoint can force multi-hundred-MB
allocations inside the 4 s timeout on loopback before any limit trips; repeated on
every poll while offline it is a reliable self-DoS. **Fix:** check
`Content-Length` where present, then stream via `bytes_stream()` accumulating with
abort past the cap (4 MiB bodies / 64 KiB files); `fs::metadata` length pre-check
(or `Read::take(64 KiB + 1)`) for registration files; apply the same budget inside
`verify()`; bound CLI capture.

### R2-05 [P2] Discovery cache: unverified 30 s trust window, no singleflight, failure path can clobber a concurrent success
`src-tauri/src/lib.rs:378-436` (cache hit `:384-396`, miss gate `:399-402`,
failure tail `:429-434`).
Three defects compound: (a) fresh cache hits skip network verification for the whole
TTL, and 401s in `get_snapshot` never invalidate the cache — a port squatter or a
rotated password enjoys up to 30 s of credentialed traffic; (b) there is no
singleflight lock, so concurrent `endpoint()` calls (poll + SSE reconnect at
`:923` + manual refresh + `send_prompt`) each pass the miss check and each spawn the
CLI and re-read files — the negative cache only helps *sequential* callers;
(c) the failure tail unconditionally sets `miss_until` and **clears the cache**
(`:429-434`), so a slow failing discovery that started before a concurrent success
will wipe that success and impose a 10 s outage.
**Fix:** wrap discovery in an async singleflight (e.g. a `tokio::sync::Mutex` held
across the discover+verify section, or a shared in-flight future); stamp cache
entries with a generation/time and only clear/miss if the entry hasn't been
refreshed since this attempt began; invalidate the cached endpoint on
401/all-requests-fail in `get_snapshot` and on SSE reconnect failure; consider
re-verifying on stream reconnect.

### R2-06 [P2] Env override scope: any host, cleartext, userinfo preserved, silent fallback away from the user's explicit endpoint
`src-tauri/src/lib.rs:238-254,407-421`; `README.md:30-38` (still "Localhost only").
`NEKOPEEK_OPENCODE_URL` accepts any `http(s)` URL — LAN hosts, internet hosts,
`http://` cleartext, userinfo/query/fragment intact — and is the only
`source == "env"` exemption from the loopback check (`:419`). Environment is
inherited from whatever launched nekopeek (IDE task, shell profile, parent script),
so "the user configured it" overstates consent granularity; Round 1's suggested gate
(explicit opt-in + https-only for non-loopback) was not implemented. Worse, if the
env endpoint *fails verification*, discovery silently falls through to CLI and the
unauthenticated default-port squatter candidate (`:407-415`) — a user who pinned an
explicit endpoint gets a different, unauthenticated one with no signal.
**Fix:** if the env URL is non-loopback (per a correct parser, R2-01), require a
second explicit opt-in (e.g. `NEKOPEEK_ALLOW_REMOTE=1`) **and** `https` only;
reconstruct the base URL from parsed components for env too; surface a persistent
UI warning for remote env endpoints; when an env URL is configured and fails, fail
closed (offline + error naming the env override) instead of trying CLI/default-port.

### R2-07 [P2] Smoke Step 1: credential header sent to an unvalidated URL, redirects followed; `-replace` rewrite bypassed by userinfo/`127.`-style hosts
`scripts/smoke.ps1:203-221,224-256,86-101`.
Full trace under F-11. The canonical-file URL is trusted verbatim; the
`://0.0.0.0(:|/|$)` rewrite leaves `http://0.0.0.0@evil.com/` aimed at evil.com,
turns `http://0.0.0.0:4096@evil.com/` into a credentialed request to evil.com, and
does global string replacement including inside paths. `Invoke-RestMethod` follows
redirects with the header attached on the first request. (`Protect-SecretText`
now covers the two exact base64 forms — padding-stripped/base64url/wrapped forms
are not redacted.)
**Fix:** parse with `[System.Uri]`; require host ∈ {`127.0.0.1`, `::1`, `localhost`},
with the single literal case `0.0.0.0` mapped to `127.0.0.1` *by reconstruction*
(scheme/host/port), rejecting userinfo/query/fragment; pass `-MaximumRedirection 0`
(or a small explicit limit with host re-validation) on all three Step-1 calls.

### R2-08 [P3] SSE flood surface: unbounded emitted payloads, no rate limit, debounce starvation, O(n²) line drain
`src-tauri/src/lib.rs:948-997`; `src/main.ts:139-142`.
`type` and the whole `sessionID` `Value` are cloned and emitted per line (`:972-993`)
with no length/type bound; there is no Rust-side emit throttle, so an event flood
resets the frontend 350 ms debounce forever (`main.ts:140-141`), postponing
event-driven refresh while burning IPC. The drain loop rescans from the front and
`drain(..=idx)`-copies per line (`:958-960`) — quadratic on a large chunk — and the
>1 MiB buffer clear (`:995-997`) silently discards a partial line (a hostile server
can suppress a specific event, e.g. `permission.asked`, by padding).
**Fix:** extract `sessionID` only if `as_str()` and ≤128 chars passing the same
charset as `valid_session_id`, else `Null`; truncate/allowlist `type` (≤64 chars);
coalesce in Rust (emit at most ~1/100 ms, coalescing duplicates); give the frontend
debounce a max-wait deadline; drain with a `Cursor`/offset instead of repeated
front-drains; on buffer overflow, resync by dropping to the next `\n` rather than
clearing blindly (and treat overflow as a disconnect).

### R2-09 [P3] Click-through: countdown invisible in Cat-only mode; Rust command ignores the countdown; any local second launch resets/focuses
`src/main.ts:332-334,748-762,766-768`; `src-tauri/src/lib.rs:804-811,1007-1016`.
`showToast` drops non-error toasts when `quietCheck.checked` (`:334`), and the
countdown speaks only through `showToast` — so with Cat-only on (the pill still
manually re-expands the panel, `main.ts:700-710`), checking Click-through applies
after 5 s with **zero visible warning**. Separately, `set_click_through` (Rust) has
no in-UI confirmation binding at all (F-10), and the single-instance reset is
triggerable by any same-user process launching the exe (focus theft/griefing).
**Fix:** countdown warnings must bypass quiet suppression (or force-expand + assertive
announcement); consider requiring the countdown state to live Rust-side or a
single-use "arming" token issued by the countdown path; keep single-instance reset
(it is the documented escape hatch) but document the focus-steal trade-off.

### R2-10 [P3] Snapshot amplification and swallowed permission errors — `state.inner()` itself is sound
`src-tauri/src/lib.rs:644-648,693-726`.
Suspicion discharged first: the concurrent permission futures borrow
`state.inner()` (`:708`) and `&ep` (`:709`) into `async move` blocks collected into
a `Vec`, awaited via `join_all` (`:713`) **before** `get_snapshot` returns or either
borrow can dangle, and `get_json` takes no `ClientState` locks — no lifetime,
deadlock, or data-race bug here. What remains: each snapshot fires 3 + up to 5 = 8
HTTP requests with no coalescing or cancellation of stale snapshots (the frontend
`refreshSeq` discards stale *results* at `main.ts:533` but the Rust work runs to
completion), so SSE nudges + polls + button spam multiply into bounded-but-real
request floods against the local service, doubled again while discovery races (R2-05)
spawn CLIs. And `.flatten()` over the `join_all` results (`:713-716`) silently
discards *all* per-directory permission errors, so the "worried" state can be
under-reported with no trace in `Snapshot.error` (which only folds in
active/sessions errors, `:729-731`).
**Fix:** singleflight/coalesce `get_snapshot` (return the in-flight/last result to
duplicate callers); fold permission-query failures into the snapshot error (or a
dedicated counter) instead of flatten-discarding; cap directory-string length
before building query URLs.

### R2-11 [P3] `build.ps1`: trust-sensitive env redirected into the repo tree; dependency installs not locked/frozen
`scripts/build.ps1:29-35,49-57`.
`CARGO_HOME`, `BUN_INSTALL_CACHE_DIR`, `LOCALAPPDATA`, `TEMP`/`TMP` are pointed into
the clone (`.cargo-home`, `.bun-cache`, `.localappdata`, `.tmp`) for every child
process (cargo build scripts, `bunx`, the Tauri bundler). A `.cargo-home/config.toml`
from an untrusted archive can carry source-replacement/registry redirection that
cargo honours; repo-local `TEMP`/`LOCALAPPDATA` pre-seeded in a downloaded zip are
inherited by build tooling (and, note, by nekopeek itself if ever launched under this
env — `LOCALAPPDATA` is its first registration candidate, `lib.rs:196-197`).
There is no `bun install --frozen-lockfile` step at all, and the cargo/`bunx` steps
omit `--locked` (the README's own gate list uses `--locked`, `README.md:87-89`).
On a fresh clone `bunx tsc` (`build.ps1:52`) may fetch a remote package if local
`node_modules/.bin` is absent — unpinned code execution in the build.
**Fix:** add `--locked` to cargo invocations and a frozen install step
(`bun install --frozen-lockfile`); replace `bunx tsc` with the local bin via
`bun run`; document that `.cargo-home`/`.tmp`/`.localappdata` must never be carried
in archives from untrusted sources, and refuse/warn if `.cargo-home/config.toml`
exists with source replacement. (Same-user/clone-archive threat only — hence P3.)

### R2-12 [P3] Smoke Step 4 silent-coverage holes and narrow patterns
`scripts/smoke.ps1:432,445-451,457-468,484,495-524`; stale header at `:14-17`.
- `Get-ChildItem … -Recurse -File` without `-Force` (`:432`) skips files/dirs carrying
  the Windows **Hidden attribute**. Ordinary dotfiles are *not* missed (verified:
  `.gitignore` enumerates without `-Force` — leading-dot ≠ hidden on Windows), but
  `attrib +h`-hidden secrets and anything under a hidden directory are silently
  excluded, and `.git` objects/history are excluded by name (`:431`), so
  rotated-out-but-committed passwords in history are undetectable by design.
- Files >2 MiB and a binary-extension list are skipped silently (`:445-451`) with no
  skipped-file count reported; a secret in a large lockfile-to-be or a renamed
  binary-extension text file passes green.
- Detection remains exact-match only: live password + its two exact base64 strings
  (`:463-468,495-509`). No padding-stripped/base64url forms, no line-wrapped base64,
  no generic key shapes (`ghp_`, `AKIA`, `sk-…`, `BEGIN … PRIVATE KEY`,
  `Authorization: Basic/Bearer …` literals), `Get-Content` encoding assumptions make
  BOM-less UTF-16 content invisible to `Contains()`.
- The synopsis (`:14-17`) still documents the pre-rewrite scope — the *description*
  of the check is now wrong while the check itself is better.
**Fix:** `-Force` enumeration; report scanned/skipped counts by reason and fail if
skipped text candidates exist; add form variants (trim `=`, base64url translation,
whitespace-stripped line matching) and a small generic-pattern set; fix the header
doc; state explicitly that git history is out of scope (use a history scanner).

### R2-13 [P3] Capabilities/CSP sufficiency — app works with the trimmed surface; residuals are latent
`src-tauri/capabilities/default.json:6-9`; `src-tauri/tauri.conf.json:35`; `src/main.ts:66-67,129-151`.
Checked against current call sites:
- `listen("opencode-event")` / `listen("clickthrough-reset")` (`main.ts:139,144`) →
  covered by `core:event:allow-listen`. The returned unlisten functions are
  discarded and never called, so the absence of `core:event:allow-unlisten` is
  latent only (would bite any future cleanup/HMR-unlisten code, not this build).
- Drag regions (`index.html:26` static + `main.ts:66-67` programmatic) → covered by
  retained `core:window:allow-start-dragging`.
- All other operations go through `__TAURI_INTERNALS__.invoke` (`main.ts:129-134`)
  to the seven custom Rust commands — app commands, not core/plugin ACL surface — so
  removing `core:default` does not break them. No JS `window`/`path`/`emit` API use
  remains anywhere in `src/` (grep-clean; sole `@tauri-apps/api` import is `event`,
  `main.ts:138`).
- CSP: `connect-src 'self' ipc: http://ipc.localhost` keeps invoke/listen plumbing
  alive; bundled prod assets are same-origin under `script-src 'self'`. (Evidence
  limit: `smoke.txt:3-4` PASS proves the window launches and a snapshot-independent
  path works, but smoke does not exercise drag or event delivery interactively —
  those two were therefore verified by call-site/permission mapping, not by a
  runtime interaction test.)
Residual CSP debt (also F-07): `style-src 'unsafe-inline'` (needed for Vite dev
style injection; prod could drop it — use a prod-only CSP), unused `img-src data:`,
and no `form-action`. None is exploitable in the current sink-free frontend; all are
one future `innerHTML` regression (F-16) away from mattering.
**Fix:** keep the trim; add `form-action 'self'`; drop `data:` from `img-src`; ship
prod CSP without `style-src 'unsafe-inline'`; add `allow-unlisten` only if/when
unlisten is actually called.

---

## 3. Verified clean / suspicions discharged (no finding)

- **Exotic IPv4 loopback spellings are not bypasses.** `http://0x7f.1` and
  `http://2130706433` are *rejected* by `is_loopback_url` (fail-closed) — verified by
  simulation. The F-01 bypasses are userinfo and `127.*` DNS names (R2-01), not these.
- **Concurrent permission futures (`state.inner()`) are sound** — borrows cannot
  outlive the `join_all` await; no `ClientState` lock is held across it (R2-10).
- **Ordinary dotfiles are scanned by smoke Step 4** — `.gitignore` enumerates without
  `-Force` on Windows; only Hidden-*attribute* files are missed (R2-12).
- **Reqwest does not leak `Authorization` cross-host on redirect** (vendored
  `redirect.rs:239-251`) and **system-proxy is not compiled into this build**
  (`default-features = false`; `cargo tree` feature set is `json/stream/rustls-tls`
  only) — R2-03 is a trust-laundering/replay issue, not a direct credential leak.
- **`headers()` cannot emit duplicate/conflicting `Authorization` headers** and the
  password path is base64-encoded before header construction (no CRLF injection via
  password); a token containing CRLF makes reqwest store a builder error and fail
  the request (no panic, no injection) — `F-12` remains about semantics, not injection.
- **Session-id handling, directory query encoding, `textContent` rendering discipline,
  `cat.svg` current content, ports-only/URL candidates' same-file pairing, and the
  `Endpoint` Debug removal** all verified as described under F-02/F-13/F-16.

---

## 4. Verdict table — Round-1 fixes F-01…F-17

| ID | Sev (R1) | Verdict | One-line basis |
|---|---|---|---|
| F-01 | P0 | **PARTIAL** | Same-file pairing + candidate pruning landed; `is_loopback_url` bypassed via userinfo/`127.*` DNS/`0.0.0.0`-replace; env exception unrestricted; no redirect policy (R2-01/03/06) |
| F-02 | P1 | **FIXED** | Charset allowlist + `urlencode` on prompt/interrupt (`lib.rs:481-487,772,788`) |
| F-03 | P1 | **PARTIAL** | Digit-led version required, but not `^2\.`; 30 s unverified cache window; redirect laundering (R2-03/05) |
| F-04 | P1 | **PARTIAL** | Async + 2 s timeout + negative cache, but bare-name PATH/cwd exec remains, timeout orphans child (no `kill_on_drop`), CLI spawned before file verify (R2-02) |
| F-05 | P1 | **PARTIAL** | Greedy recursive parser unchanged (`secret`/`key`, `contains("url")`, nested port); mitigated only by same-file/loopback gates |
| F-06 | P2 | **FIXED** | Caps trimmed to listen+dragging (`default.json:6-9`); sufficiency verified per call site (R2-13) |
| F-07 | P2 | **PARTIAL** | `script-src`/`object-src`/`base-uri`/`frame-ancestors` added; `style-src 'unsafe-inline'` + `img-src data:` retained, no `form-action` |
| F-08 | P2 | **PARTIAL** | Nominal 64 KiB/4 MiB caps enforced **after** full allocation; `verify()` uncapped (R2-04) |
| F-09 | P2 | **PARTIAL** | Byte-buffered lines + 45 s idle + re-discovery landed; unbounded `sessionID`/`type` emit, no rate limit (R2-08) |
| F-10 | P2 | **PARTIAL** | Relaunch reset + countdown landed for cooperating users; Rust command ungated, countdown invisible in Cat-only mode (R2-09) |
| F-11 | P2 | **PARTIAL** | Repo-wide scan + base64 redaction landed; Step 1 host/redirect/`-replace` flaws and narrow patterns remain (R2-07/12) |
| F-12 | P3 | **PARTIAL** | File-path empty filtering fixed; env `TOKEN` still sent as `Basic` password; `else if` latent in `headers()` (`lib.rs:76-85,243-251`) |
| F-13 | P3 | **PARTIAL** | `Endpoint: Debug` removed; error bodies (200/300 ch) and full `directory` still reach the frontend (`lib.rs:41,451,469`) |
| F-14 | P3 | **PARTIAL** | `?browser=1` gate + digit-version on snapshot; send/interrupt browser branches ungated & unverified, still bundled (`main.ts:616-650`) |
| F-15 | P3 | **PARTIAL** | Frontend clamp/finite guards; missing-key now defaults to min not 100 (regression, `main.ts:76`); Rust `resize_window` still unbounded above |
| F-16 | P3 | **NOT FIXED** | Wontfix: `innerHTML = catSvg` remains (`main.ts:64`), no sanitizer/test; current SVG is clean |
| F-17 | P3 | **NOT FIXED** | Wontfix: no Rust throttle/confirmation; frontend interrupt guard never sets `sending` (`main.ts:637`) |

### Counts

| Verdict | Count | IDs |
|---|---|---|
| FIXED | 2 | F-02, F-06 |
| PARTIAL | 13 | F-01, F-03, F-04, F-05, F-07, F-08, F-09, F-10, F-11, F-12, F-13, F-14, F-15 |
| NOT FIXED | 2 | F-16, F-17 |
| REGRESSED (standalone) | 0 | — sub-regressions noted inside F-15 (missing-key default), F-04/R2-02 (orphaned CLI children), R2-09 (quiet-mode countdown) |
| **Total** | **17** | |

### New Round-2 findings (this report, §2)

| Severity | Count | IDs |
|---|---|---|
| P1 | 2 | R2-01 (loopback parser bypass), R2-02 (CLI PATH hijack + orphaned timeout) |
| P2 | 5 | R2-03 (redirect-following clients / verify laundering), R2-04 (post-allocation caps), R2-05 (discovery cache races/stale trust), R2-06 (env override scope/fallback), R2-07 (smoke Step 1 URL trust) |
| P3 | 6 | R2-08 (SSE flood surface), R2-09 (click-through quiet/ungated command), R2-10 (snapshot amplification/swallowed errors), R2-11 (`build.ps1` cache/locking), R2-12 (smoke Step 4 silent skips), R2-13 (CSP/caps latent residuals) |

**Bottom line:** Round 1's fixes are real but uneven — the two clean fixes (F-02,
F-06) are the ones with mechanical, local changes. Every fix that required a parser
(F-01), a process-lifecycle decision (F-04), a streaming bound (F-08), or a cache
discipline (F-03/F-09) shipped a plausible-looking approximation that retains a live
core issue, and the fix log's "Fixed" labels for F-08/F-12/F-13 should be downgraded
to PARTIAL in the tracker. Nothing found is a new unauthenticated remote hole; the
P1s are local-trust-boundary failures (rogue loopback service + `127.*`/userinfo URL,
or a cloned-repo `opencode.exe`) that break the product's stated loopback-only
promise — which, for a widget holding an agent-control credential, is the promise
that matters.
