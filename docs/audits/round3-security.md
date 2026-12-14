# Round 3 (final) — Security audit: nekopeek

**Scope (read-only except this file):** current tree at `D:\mes` after the Forest Ink
visual redesign — `src-tauri/src/lib.rs` (1273 lines), `src/main.ts` (958),
`src/styles.css` + `src/styles/{tokens,pill,panel,composer,cat}.css`,
`src/cat-v2.svg`, `index.html`, `src-tauri/tauri.conf.json`,
`src-tauri/capabilities/default.json`, `src-tauri/Cargo.toml`/`Cargo.lock`,
`scripts/smoke.ps1`, `scripts/build.ps1`, `package.json`, `vite.config.ts`,
`README.md`, `.gitignore`, plus history (`round1-security.md`, `round1-fixes.md`,
`round2-security.md`, `round2-fixes.md`, `docs/redesign/qa-*.md`) and the vendored
`reqwest-0.12.28` sources under `.cargo-home` (used only to confirm library behaviour).
Rust backend is unchanged since Round 2 except `Cargo.toml:26-32` (release profile:
`opt-level = 2`, `codegen-units = 16`, no LTO, `strip = true`) and the `Cargo.lock`
refresh. No code was edited; nothing was built or launched. Adversarial inputs were
simulated by executing exact replicas of the Rust/PowerShell logic, and URL-parsing
claims were cross-checked against a WHATWG parser (Bun `URL`, same spec as the Rust
`url` crate behind reqwest).

**Threat model:** unchanged from Rounds 1–2. The credential in
`~/.local/state/opencode/service.json` is an agent-control credential; renderer
compromise chains to agent RCE via `send_prompt`. Same-user file-write is not a free
pass where the code/README claim "loopback only" (`lib.rs:6`, `README.md:37`).
Residuals are judged for a **local, single-user desktop widget**: a flaw that needs
same-user write to a standard state path, or code already running in the first-party
webview, is rated for its *marginal* gain over what that attacker already has.

**Headline:** the Round-2 P1 cores are dead in the default configuration. The
loopback parser, redirect policy, streaming caps, lazy/killable CLI discovery and
smoke-Step-1 validation all genuinely hold under fresh bypass attempts (§1). What
remains is one P2 (the unrestricted env override, carried from R2-06, still
contradicting the "Localhost only" documentation), a tail of P3 residuals whose
common trait is "needs same-user write or an already-compromised renderer", and a
fix log (`round2-fixes.md`) that over-claims again in at least three places (§3,
R3-02). No P0. No P1 in the default configuration.

---

## 1. Fresh bypass attempts on the load-bearing fixes

### 1.1 `is_loopback_url` (R2-01 / F-01) — attacked directly, holds

Current implementation `lib.rs:224-244`: split on `://`, scheme must be
`http`/`https` (case-insensitive, `:231`); authority is everything up to the first
`/`; **any `@` anywhere in the authority rejects** (`:235`); host is the bracket
contents for `[…]` else the text before the first `:` (`:238-242`); must equal
exactly `localhost` (case-insensitive), `127.0.0.1`, or `::1` (`:243`).
Exact-logic simulation plus WHATWG cross-check:

| Input | Predicate | WHATWG host | Verdict |
|---|---|---|---|
| `http://127.0.0.1@evil.com/` | reject | evil.com | blocked (`@`) |
| `http://127.0.0.1:4096@evil.com/` | reject | evil.com | blocked (`@`) |
| `http://localhost:4096@evil.com/`, `http://[::1]:4096@evil.com/` | reject | evil.com | blocked (`@`) |
| `http://user@127.0.0.1:4096/` | reject | 127.0.0.1 | blocked (fail-closed over userinfo) |
| `http://127.0.0.1%09@evil.com/`, `…%2f@evil.com/` | reject | evil.com | blocked (`@`) |
| literal-tab forms `127.0.0.1\t@evil.com`, `127.0.0.1:\t4096@evil.com`, `[::1]\t@evil.com` | reject | evil.com (tab stripped by parser) | blocked (`@` still seen by Rust) |
| `http://127.0.0.1?@evil.com/`, `…#@evil.com/` | reject | 127.0.0.1 (query/fragment) | blocked (over-reject) |
| `http://127.0.0.1\@evil.com/` (backslash) | reject | 127.0.0.1 (path) | blocked |
| `http://127.evil.com/`, `http://127.0.0.1.evil.com/`, `http://localhost.evil.com/` | reject | DNS names | blocked (exact match, no `127.` prefix) |
| `http://2130706433:4096`, `http://0x7f.1:4096` | reject | 127.0.0.1 | fail-closed |
| `http://127.9.9.9/`, trailing-dot `127.0.0.1.`/`localhost.:4096`, expanded `[0:…:1]`, `[::ffff:127.0.0.1]` | reject | loopback variants | fail-closed (functionality loss only) |
| `http://[::1].evil.com/`, `[::1]:4096.evil.com`, `127.0.0.1:99999`, `127.0.0.1:abc` | **allow** | **parse failure** | fail-closed at reqwest layer (below) |
| `http://127.0.0.1:4096?x=1`, `#frag`, `/@evil.com` (path) | allow | 127.0.0.1 | loopback; base-string corruption only |

Why the "allow but invalid" rows cannot exfiltrate: reqwest 0.12.28 defers URL-parse
errors into the `RequestBuilder` instead of panicking (`async_impl/client.rs:2555-2558`
in the vendored sources; `into_url.rs:48` maps `Url::parse` errors to builder errors),
so `verify()`/`get_json()`/`post_json()` receive an `Err` from `send()` and fail
closed. And there is no delimiter class left that splits the two parsers toward
evil: `/` terminates authority in both; `\`, `?`, `#` terminate only in WHATWG,
which makes Rust *stricter* (its authority segment is longer and still `@`-checked);
tab/newline stripping by WHATWG cannot manufacture an `@`-free Rust-allow whose real
host is remote, because every userinfo form still contains a literal `@` inside
Rust's authority segment. The unit tests (`lib.rs:1204-1222`) now cover the R2
corpus (`@`, `127.evil.com`, integer/hex forms, bad scheme).

**`0.0.0.0` replace path (`discover_from_files`, `lib.rs:277-282`):** the rewrite
still runs *before* the check, but the check after it now kills the manufactured
shapes: `0.0.0.0@evil.com` → `127.0.0.1@evil.com` → reject (`@`);
`0.0.0.0:4096@evil.com` → reject; `0.0.0.0.evil.com` → `127.0.0.1.evil.com` → reject
(exact-match). `0.0.0.0:4096/://0.0.0.0@evil…` passes with host 127.0.0.1 and the
`@evil` in the *path* — loopback either way. Residual of the replace-first design is
cosmetic confusion, not a bypass.

The one real leftover is that the predicate still does not *reconstruct* the URL:
paths, queries, fragments and invalid ports in a registration base are accepted by
the predicate, stored verbatim (`lib.rs:283-288`), and later string-concatenated
(`lib.rs:386`, `:492`, `:512`, `:1004`). Traced outcomes are "verify fails" or
"loopback with a corrupted path" — never "credential to a remote host". That is
R3-03 (P3 robustness), not a reopening of R2-01.

### 1.2 Redirects (R2-03) — fixed on both clients

`.redirect(reqwest::redirect::Policy::none())` on the API client (`lib.rs:355`) and
the SSE client (`lib.rs:361`). A 3xx now fails `verify()`'s success check
(`lib.rs:392-394`) and the stream loop treats non-success as disconnect+backoff
(`lib.rs:1011-1017`). `.no_proxy()` is still absent from both builders
(`lib.rs:352-364`) — but it is latent, verified: `Cargo.toml:21` sets
`default-features = false` with only `json`/`stream`/`rustls-tls`; reqwest 0.12.28's
`system-proxy` lives in its `default` feature set (vendored `Cargo.toml:101-105,180`),
and in `Cargo.lock` the only dependent of `reqwest 0.12.28` is `nekopeek` itself
(`Cargo.lock:1965`), so no feature unification can enable it. One
feature-flag edit away from live — add `.no_proxy()` as defence-in-depth (P3 nit,
counted under R2-03 below).

### 1.3 `read_limited` caps (R2-04 / F-08) — HTTP fixed, two edges remain

`read_limited` (`lib.rs:537-546`) accumulates chunk-by-chunk and aborts *before*
extending past the cap. It now guards `verify()` (256 KiB, `lib.rs:395`),
`get_json()` (4 MiB, `:499`) and `post_json()` (4 MiB, `:519`). The R2 hole
(`verify()` uncapped + post-allocation checks) is closed on the HTTP paths. Edges
that remain: registration files are still `read_to_string` whole and only then
length-checked (`lib.rs:265-270`) — `round2-fixes.md:14` says this out loud and
calls it "bounded by the subsequent check", which is backwards; and CLI
`cmd.output()` (`lib.rs:311`) collects stdout/stderr unbounded. Both are P3 (see F-08).

### 1.4 CLI discovery (R2-02 / F-04) — lazy + killable + cwd-pinned; bare name remains

All three R2 asks except resolution are in: `.kill_on_drop(true)` (`lib.rs:307`) so
the 2 s `timeout` (`:311`) actually terminates the child; `.current_dir(USERPROFILE)`
(`:308-310`) removes the cloned-repo-as-cwd vector; and `endpoint()` now verifies
the file candidate first and spawns the CLI only on miss/failure (`lib.rs:463-472`).
Still `Command::new("opencode")` (`lib.rs:304`) — PATH/app-directory resolution, no
`env_clear`, inherited environment, unbounded output capture. Assessed under F-04.

### 1.5 Smoke Step 1 (R2-07 / F-11 Step 1) — fixed; simulated corpus all rejected

`smoke.ps1:221` keeps the old `-replace` but `:224-226` now hard-validates after it:
`^https?://(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(/.*)?$`, and all three
`Invoke-RestMethod` calls pass `-MaximumRedirection 0` (`:240,253,261`). Executed
the exact PowerShell logic against the R2 corpus:
`0.0.0.0@evil.com`, `0.0.0.0:4096@evil.com` (the case where `-replace` *created*
the bypass shape), `0.0.0.0.evil.com`, `user@0.0.0.0:4096`, `127.0.0.1@evil.com`,
`127.0.0.1:4096@evil.com`, `localhost.evil.com`, `[::1]:4096@evil.com` — **all
rejected** before any credential is sent. The `-replace` itself is still string
surgery (it rewrites inside paths too), but its output can no longer reach the
network unvalidated. `Protect-SecretText` (`smoke.ps1:86-101`) redacts the password
and both exact base64 forms.

### 1.6 Capabilities / CSP (F-06 / F-07 / R2-13) — caps fixed and sufficient; CSP debt unchanged

`capabilities/default.json:7-8` still grants exactly `core:event:allow-listen` +
`core:window:allow-start-dragging`. Redesign introduces no new Tauri JS API use:
the sole `@tauri-apps/api` import is the dynamic `event` listen (`main.ts:145`,
`opencode-event` + `clickthrough-reset` at `:146-154`; returned unlisten functions
still discarded and never called — grep finds no `unlisten` in `src/`); drag is via
`data-tauri-drag-region` attributes (`index.html:26`, `main.ts:66-67`) plus static
`-webkit-app-region` CSS (`pill.css:24`, `panel.css:29`), covered by the retained
grant; everything else is `__TAURI_INTERNALS__.invoke` to the seven custom commands
(`main.ts:136-141`). Trim sufficiency re-verified: **no breakage**.

CSP (`tauri.conf.json:35`) is byte-identical in substance to Round 2:
`default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src
'self' data:; connect-src 'self' ipc: http://ipc.localhost; object-src 'none';
base-uri 'self'; frame-ancestors 'none'`. Still no `form-action`, still
`style-src 'unsafe-inline'`, still unused `img-src data:`. The redesign neither
worsened nor needed to change it: prod CSS is a bundled external stylesheet
(`style-src 'self'` would suffice in prod; `'unsafe-inline'` is the Vite-dev
requirement), and the only runtime style writes are numeric CSSOM (§2.1).

---

## 2. Round-2 verdicts re-checked (F-01…F-17 + R2-01…R2-13)

Acceptance standard: **ACCEPT** = residual risk is tolerable for a local
single-user widget as shipped; **CONDITIONAL** = tolerable only with the stated
doc/code correction; each PARTIAL names its residual explicitly.

### F-01 [P0→residual P2] Password to any host — **PARTIAL**

Fixed: same-file pairing, candidate pruning (`lib.rs:187-219`, TEMP/home-root gone),
exact-host loopback predicate (§1.1), redirect policy (§1.2). The planted-file →
password-harvest chain and every non-env remote-disclosure path traced in Rounds
1–2 are dead.
Residual (P2): the **env override is still an unrestricted exception** — any
`http(s)` host, cleartext `http://` to LAN/internet hosts, userinfo/query/fragment
preserved verbatim (`lib.rs:247-260`), exempted from the loopback check
(`lib.rs:409`), with no `NEKOPEEK_ALLOW_REMOTE`-style gate and no UI warning; and
when an env endpoint fails verification, discovery silently falls through to CLI
and the unauthenticated default-port squatter candidate (`lib.rs:463-481`) instead
of failing closed on the user's explicit pin. Both `README.md:37` ("Localhost
only") and `lib.rs:6` ("over loopback only") remain false whenever the env vars
are set. Mitigating fact, new precision since R2: the env endpoint carries a
credential *only* from `NEKOPEEK_OPENCODE_PASSWORD` (`lib.rs:254-257`), never a
file-harvested one — so disclosure needs the victim's own environment to supply
both a hostile URL *and* a password (deliberate remote setup, a launcher/IDE task
inherited env, or a copied tutorial config), not merely a planted registration file.
**Not accepted under the current documentation.** Condition: either gate
non-loopback env URLs (opt-in flag + https-only per R2-06's prescription) or
relabel README/code comments and release notes to state the env override is
remote-capable. P3 robustness residual (verbatim base URLs, R3-03) is accepted.

### F-02 [P1] `session_id` unencoded — **FIXED**

`valid_session_id` charset/length allowlist (`lib.rs:551-557`) + `urlencode` on
prompt/interrupt (`lib.rs:848,864`), validated before discovery. Rust side is the
fix R1 asked for, done twice over. (Browser branches still `encodeURIComponent`
only — that is F-14's residue, not F-02's.)

### F-03 [P1] `verify()` accepts any 2xx JSON — **PARTIAL**, residual P3, **ACCEPT**

Improved and now bounded: success status, capped body (256 KiB, `lib.rs:395`),
`version` present/non-empty/digit-led (`lib.rs:399-402`), and redirect-laundering
closed (§1.2). Still not R1's `^2\.`: `"9"` and `"2anything"` pass; a loopback
squatter lies trivially. The 30 s unverified TTL fast-path remains
(`lib.rs:424-436`), but `get_snapshot` now invalidates the cache when both core
fetches fail (`lib.rs:802-804`), shrinking the blind window to the first failing
poll. Honest floor: on cleartext loopback HTTP there *is* no server authentication
to be had — `verify()` is a sanity check, not proof of identity, and no fix within
this architecture changes that. A squatter must already hold the loopback port.
Accept.

### F-04 [P1] CLI via bare PATH name — **PARTIAL**, residual downgraded P1→P3, **ACCEPT**

`| Fixed: async + 2 s timeout that kills (`lib.rs:307,311`), cwd pinned to the
user profile (`:308-310`), lazy-only-on-miss spawning (`:463-472`), 10 s negative
cache (`:333,437-440`).
Residual: `Command::new("opencode")` (`lib.rs:304`) still resolves via
app-dir → child-cwd (now `$HOME`) → system → PATH, with inherited environment and
unbounded `output()` capture. The realistic R1/R2 vector — victim launches
nekopeek *from a cloned malicious repo* whose cwd contains `opencode.exe` — is
closed by the pinned cwd and by lazy invocation (healthy installs never spawn it).
What remains needs a same-user write to `$HOME` or an early-PATH directory, at
which point the attacker can already read `service.json` and prompt the agent
directly; the marginal gain is persistence of execution, not a new capability.
Also the CLI candidate it can return carries no credential and must still pass
loopback + `verify()` (`lib.rs:321,409,412`), so a hijacked binary gains execution
but not the password via this path. Accept for this threat model; deleting CLI
discovery or resolving an absolute path remains the correct hardening if the team
touches this code again. Note the `if let Some(home)` fallback (`:308`): with no
`USERPROFILE`/`HOME` set, cwd is inherited — on Windows that is a misconfiguration
corner, recorded, not counted further.

### F-05 [P1] Greedy registration parser — **PARTIAL**, residual P3, **ACCEPT**

The parser is unchanged (`lib.rs:100-185`): recursive walk, `key.contains("url")`
(`:122`), `secret`/`key` as token material (`:149-150`), any nested `"port"`
(`:157-161`), bare URL strings in arrays (`:169-173`). R1's strict top-level
prescription was never implemented. What changed around it since R2 is the thing
that matters: same-file pairing, pruned candidates, and a loopback predicate that
now actually holds (§1.1). Residual: a same-file document such as
`{"remote":{"url":"http://127.0.0.1:9999","key":"<other-subsystem-secret>"}}` still
extracts and pairs them, and the port-only path (`lib.rs:290-297`) still attaches
that file's password/token to `http://127.0.0.1:<nested port>`. Both destinations
are now provably loopback, and planting the file requires same-user write to a
standard state/config path. Accept; strict-shape parsing stays on the backlog.

### F-06 [P2] Over-broad capabilities — **FIXED**

See §1.6. Trimmed surface re-verified sufficient after the redesign; no new API use.

### F-07 [P2] CSP hardening — **PARTIAL**, residual P3, **ACCEPT**

Unchanged since R2 (§1.6): explicit `script-src`/`object-src`/`base-uri`/
`frame-ancestors` landed; `style-src 'unsafe-inline'`, `img-src data:` retained;
no `form-action` despite the `#composer` form (`index.html:41`, submit is
`preventDefault`-handled at `main.ts:769-773`). Exploitability today is nil — the
frontend has exactly one `innerHTML` sink and it is fed a constant (§2.1) — but
`'unsafe-inline'` styles are precisely the post-XSS redress/exfil amplifier if a
sink ever appears. Accept as residual; the correct cleanup is a prod CSP without
`'unsafe-inline'` (keep it dev-only), drop `data:` from `img-src`, add
`form-action 'self'`.

### F-08 [P2] Unbounded reads — **PARTIAL**, residual P3, **ACCEPT**

HTTP side fixed (§1.3). Residuals: (a) registration files read whole before the
64 KiB check (`lib.rs:265-270`) — a planted/huge file in a state path is fully
allocated before rejection; (b) CLI `output()` unbounded (`lib.rs:311`); (c) SSE
buffer growth is bounded only by the post-drain 1 MiB clear (`lib.rs:1085-1087`).
All three need a same-user planted file, a hijacked CLI binary, or a hostile local
service already trusted as the endpoint — self-DoS territory for this product, on
a 3 s poll cadence. Accept; fixes are mechanical (`metadata().len()`/`take(64 KiB+1)`,
bounded CLI capture) whenever that code is next touched.

### F-09 [P2] SSE idle/stale/UTF-8 — **PARTIAL**, residual P3, **ACCEPT**

Fixed properly: byte-buffered complete-line decoding (`lib.rs:1041-1043`), 45 s
idle timeout (`:1034`), reconnect through `endpoint()` (`:999`), dedicated
no-total-timeout client (§1.2). Residuals (= R2-08): `type` and `sessionID` are
still forwarded as unbounded cloned JSON `Value`s (`lib.rs:1055-1081`) — the
frontend handler ignores the payload (`main.ts:146-149`), so impact is IPC/CPU
burn capped by the 200 ms emit coalesce (`lib.rs:1070-1076`); that coalesce does
*not* fully cure debounce starvation (`round2-fixes.md:16` over-claims here: a
continuous ≤200 ms emit cadence still resets the frontend's 350 ms debounce
forever — the 3 s/8 s poll is what saves correctness); the drain is O(n²)
front-scan/`drain(..=idx)` (`:1041-1042`); and the >1 MiB buffer clear (`:1085-1087`)
silently discards a partial line, so a hostile server can still suppress a chosen
event by padding. Multi-line `data:` payloads remain unsupported (correctness,
acknowledged since R1). Accept.

### F-10 [P2] Click-through lockout — **PARTIAL**, residual P3, **ACCEPT**

Fixed for cooperating users: single-instance relaunch clears
ignore-cursor-events, shows/focuses and emits `clickthrough-reset`
(`lib.rs:1103-1112`, mirrored `main.ts:151-154`); 5 s countdown with Esc-cancel
(`main.ts:802-810,860-888`); and the R2-09 quiet-mode hole is closed — countdown
toasts pass `force=true` and bypass quiet suppression (`main.ts:345-348,871,886`).
Residuals: the Rust command itself (`lib.rs:880-887`) remains ungated — any
renderer script can invoke `set_click_through(true)` with no countdown. That is
defence-in-depth only: renderer compromise already reaches `send_prompt` RCE.
Second-launch reset/focus is triggerable by any same-user process exec'ing the
binary — the documented escape hatch, with a focus-steal trade-off. No
auto-revert timer. Accept.

### F-11 [P2] Smoke scan/redaction — **PARTIAL** (Step 1 FIXED, Step 4 PARTIAL), residual P3, **ACCEPT with correction**

Fixed: whole-tree scan scope (`smoke.ps1:436-456` minus build/cache dirs),
password + both exact base64 forms redacted (`:86-101`) and matched (`:500-514`),
Step 1 loopback validation + `-MaximumRedirection 0` (§1.5, **R2-07 sub-verdict
FIXED**).
Residuals (this is R2-12, still live): **(i) `-Force` is absent** —
`Get-ChildItem … -Recurse -File` (`smoke.ps1:437`) has no `-Force`, so
Hidden-attribute files/dirs are silently skipped, directly contradicting
`round2-fixes.md:20` ("Scan uses `-Force`"); **(ii)** files >2 MiB and
binary-extension files are skipped with no skipped-count reported (`:450-455`,
PASS details at `:545` claim only "scanned N files"); **(iii)** patterns remain
exact-match only (live password, its two exact base64 strings,
`NEKOPEEK_OPENCODE_PASSWORD=`, `gtfy[ac]…` at `:462,500-529`) — no
padding-stripped/base64url/line-wrapped forms, no generic key shapes;
**(iv)** synopsis still documents the pre-R1 scope (`smoke.ps1:14-17`) and the
diagnostic build string still says unfrozen `bun install` (`:170`, text only).
Accept as a dev-checker residual — `smoke.ps1` is not shipped runtime — but the
fix-log sentence must be corrected: a checker whose coverage is overstated is
worse than one whose limits are printed.

### F-12 [P3] password/token conflation — **FIXED** (reachable paths)

The env conflation is gone: `NEKOPEEK_OPENCODE_TOKEN` is honored nowhere (grep
clean in `lib.rs`); the env path takes only `NEKOPEEK_OPENCODE_PASSWORD` into the
password field and sets `token: None` (`lib.rs:252-257`). Empty password/token
strings are filtered at parse (`lib.rs:136-138,153-155`) and at env construction
(`:254-256`), so the `Some("")`-suppresses-token case cannot be constructed by
any current call site (file/env/CLI/default/test constructors all checked). The
`else if` structure in `headers()` (`lib.rs:76-85`) remains as a latent trap for
a *future* constructor that sets both fields — if both are non-empty the password
silently wins — but it is unreachable today. Recorded as a P3 nit, not held
against the verdict.

### F-13 [P3] Bodies/paths to frontend; `Endpoint: Debug` — **PARTIAL**, residual P3, **ACCEPT**

`#[derive(Debug)]` on `Endpoint` remains removed (only `Clone`, `lib.rs:60`) —
that third is FIXED. Still open: HTTP error bodies are embedded (200/300 chars)
in errors that flow to `Snapshot.error` and toasts (`lib.rs:503-506,523-526` →
`main.ts:466-470,626,728,758`), and `SessionView.directory` still serializes the
full absolute path (`lib.rs:41,682-687`) to a frontend whose TS interface doesn't
even declare it (`main.ts:5-19`); Rust could use an internal DTO/`serde(skip)`
since the per-directory permission queries run pre-serialization (`lib.rs:765-776`).
Impact is bounded by universal `textContent` rendering (§2.1) and the fact that
the renderer is the user's own webview: a rogue loopback endpoint gets trusted-
widget text and the local layout is exposed to local code. Accept; generic error
strings + `#[serde(skip)]` on `directory` whenever convenient.

### F-14 [P3] Browser fallback `127.0.0.1:28894` — **PARTIAL**, residual P3, **ACCEPT**

Snapshot path is opt-in (`?browser=1`, `main.ts:289-296`) with a digit-led version
check (`:220`); send/interrupt gained 10 s timeouts (`main.ts:719,751`). Still
open exactly as R2 found: both browser send/interrupt branches
(`main.ts:714-721,746-753`) check neither `?browser=1` nor any `/api/info`
verification, and remain in the production bundle. In the shipped Tauri build
they are unreachable twice over (`hasTauri` is true, and CSP `connect-src` blocks
`127.0.0.1:28894` anyway); in a statically-served `dist/` opened with
`?browser=1`, a port squatter answering `{"version":"2"}` harvests prompts.
Accept on that basis; deleting the two branches (keep DEMO) is the clean end
state and costs nothing.

### F-15 [P3] Unvalidated scale/opacity/resize — **PARTIAL**, residual P3, **ACCEPT**

Frontend fixed properly, including the R2 missing-key regression:
`loadStoredNum` treats a missing key as the fallback, rejects non-finite, clamps
scale 70–160 / opacity 78–100 (`main.ts:74-100`), sliders match
(`index.html:54,57`), storage wrapped in try/catch. Rust side still has no
ceiling: `resize_window` accepts any `u32`, floors at 1, saturates float→i32
(`lib.rs:905-910`), and the near-edge arithmetic (`:924,927`) wraps in release
(no `overflow-checks` in `Cargo.toml:26-32`). Reachable only from renderer code
scripting DOM slider values — i.e. already-compromised renderer territory, where
window-size DoS is the least harm available. Accept. Redesign-specific traces in
§2.2.

### F-16 [P3] `innerHTML` cat sink — **NOT FIXED** (wontfix by construction; content verified clean)

Construction unchanged: `host.innerHTML = catSvg` (`main.ts:64`), fed by the
`?raw` import (`main.ts:2`) — now of `src/cat-v2.svg`. Content re-verified line by
line (35 lines): only `svg/g/path/ellipse/text` with class/d geometry attributes;
no `<script>`, no `on*` handlers, no `foreignObject`, no `<a>`/`<use>`, no
`href`/`xlink:href`, no `style` attributes, no external references (grep clean).
Grep confirms this remains the **only** `innerHTML` sink in `src/`. But there is
still no sanitizer, no DOMParser assertion and no test that fails if the SVG
gains a handler — safety remains "by content, not by construction", with
`script-src 'self'` blunting inline handlers. Given the SVG is authored in this
repo and now re-verified clean for a second consecutive round with a different
file, I accept the residual for this widget; the verdict stays NOT FIXED because
the fix log's own disposition is wontfix and nothing about the construction changed.

### F-17 [P3] No Rust rate-limit/confirmation on prompt/interrupt — **PARTIAL**, residual P3, **ACCEPT**

The honest-accident half is fixed: `interruptSelected` now sets/clears the
`sending` guard exactly like send (`main.ts:737-738,760`), so double-clicking
Stop no longer double-sends. The mediation half is untouched: Rust enforces only
the 8000-char cap and session-id validation (`lib.rs:831-842,857-859`); no token
bucket, in-flight slot, confirmation or audit for `send_prompt`/`interrupt_session`
(`lib.rs:825-870`). Accepted because the webview runs first-party code only
(CSP `script-src 'self'`, no third-party JS in `package.json:16-18` beyond
`@tauri-apps/api`) — anything executing there already holds the `send_prompt`
primitive, so a Rust throttle buys noise-reduction, not a boundary.

### R2-only items not already disposed above

- **R2-01** — FIXED* (§1.1; `*` = no-reconstruction nit carried as R3-03/P3).
- **R2-02** — PARTIAL = F-04.
- **R2-03** — FIXED* (redirects dead on both clients, §1.2; `*` = add `.no_proxy()`
  before anyone flips a reqwest feature — one-line latent hardening).
- **R2-04** — PARTIAL = F-08 (HTTP fixed; file-read-after-check + CLI output remain).
- **R2-05 [P2] Discovery-cache races** — **PARTIAL**, residual P3, **ACCEPT.**
  Singleflight lock with post-lock cache/miss re-checks (`lib.rs:441-460`) and the
  failure tail now executing under the lock (`:482-487`) close the clobber and
  stampede defects. Residuals: the 30 s unverified fast-path (`:424-436`) — now
  mitigated by `get_snapshot` both-fail invalidation (`:802-804`) but
  `send_prompt`/`interrupt_session` do not invalidate on failure (`:849,865`), so
  a prompt can still be sent into a just-died endpoint inside the TTL (fails,
  harmless); and `invalidate()` (`:376-383`) runs outside `discovery_lock`, so it
  can clear a peer's fresh entry (availability hiccup, next poll rediscovers —
  not a trust error).
- **R2-06 [P2] Env override scope** — **PARTIAL**, residual **P2** = F-01 above.
  Token-conflation sub-item fixed; scope/fallback/documentation sub-items not.
  This is the single P2 carried into this round.
- **R2-07** — FIXED* (§1.5; `*` = replace the `-replace` with `[System.Uri]`
  reconstruction for hygiene; validated output cannot currently bypass).
- **R2-08 / R2-09 / R2-10** — PARTIAL = F-09 / F-10 above. For R2-10 specifically:
  frontend refresh singleflight landed (`main.ts:596-605,665-672`) and discovery
  singleflight helps, but Rust `get_snapshot` itself is still uncoalesced
  (3 + up to 5 requests per invoke, `lib.rs:714-718,771-796`) and per-directory
  permission errors are still `.flatten()`-discarded (`lib.rs:783-787`) — a
  compromised/buggy renderer can amplify requests against the local service, and
  "worried" can under-report silently. P3 correctness-flavoured residual, accept.
- **R2-11 [P3] `build.ps1` locking/cache redirection** — **PARTIAL**, residual P3,
  **ACCEPT for git-clone distribution.** Landed: `bun install --frozen-lockfile`
  (`build.ps1:49`), `cargo clippy/test --locked` (`:51-52`). Residuals, all
  pre-existing and unchanged: `bunx tsc` (`:53`) and `bunx tauri build` (`:58`)
  still resolve through `bunx` (safe only because the frozen install just ran —
  Invoke-Step throws on failure, `:42-45` — but `bun run` on local bins is the
  correct form), the cargo build inside `tauri build` is not `--locked`, and
  `CARGO_HOME`/`LOCALAPPDATA`/`TEMP` are still redirected into the repo tree
  (`:29-35`) where a `.cargo-home/config.toml` from an untrusted *archive* could
  carry source replacement. `.gitignore:2-5` excludes those dirs, so a git clone
  cannot carry them; a zip/tarball can. Accept with that warning printed wherever
  archives are distributed.
- **R2-12** — PARTIAL = F-11 Step-4 residuals (incl. the false `-Force` claim).
- **R2-13** — SPLIT: capabilities sufficiency **FIXED** (§1.6, re-verified
  post-redesign); CSP residuals **PARTIAL** = F-07.

---

## 3. New-issue hunt: the redesign (CSS split, cat-v2, string changes, scripts, MSI)

### 3.1 CSS injection — no vector found

All five stylesheets are static authored text. Grep of `src/` finds: no `url(`
anywhere in CSS, no `@font-face`, no `expression(`, no `javascript:`, no external
`@import` — the aggregator imports only relative siblings (`src/styles.css:4-8`),
which Vite bundles. No server- or user-derived string ever reaches a stylesheet:
session titles/agents/models/directories and error text render via `textContent`
(e.g. `main.ts:389,394,467,527,546,626`), `dataset` properties (`:400,419`), or
`setAttribute` aria-labels (`:387,531`) — attribute values are not parsed as HTML
or CSS. The one className write is a boolean ternary over fixed literals
(`main.ts:391`). Selector interpolation uses `CSS.escape` (`main.ts:491,693`), so
even a hostile session id cannot break out of the attribute selector. The two
CSSOM writes are numeric-only: `documentElement.style.fontSize` from
`(16*scale).toFixed(2)` (`main.ts:117`) and `--panel-alpha` from
`alpha.toFixed(2)` (`main.ts:132`) — `toFixed` output cannot contain `}`, `;`,
`url(` or any declaration-breakout characters. `backdrop-filter` values are static
literals (`pill.css:20`, `panel.css:14`). **No CSS injection path exists.**

### 3.2 `localStorage` → `clamp()` sizes — no injection; one functional pin

The redesign's `clamp(12px, 0.75rem, 12px)` rules (`panel.css:58,235,241`,
`composer.css:50,70,146,207`) take their middle term from the root font-size,
which is set from the clamped localStorage scale (§F-15: `Number()` → finite-check
→ 70–160 clamp → `toFixed(2)px`). Tampered storage (`"100; } …"`, `1e9`, `NaN`)
collapses to fallback-or-clamp before it can name a CSS token; CSSOM assignment of
a numeric string is not a stylesheet parser entry point in any case. Since
min = max = 12px, those five rules are pinned at 12px regardless of scale — a
visual-spec deviation already recorded in `qa-regression.md` (F-12), with zero
security content. The slider `input` handlers (`main.ts:838-845`) trust range
element values into `scale`/`opacity` unchecked, but the outputs still pass
through `toFixed` numerics and, on next load, through `loadStoredNum`'s clamp;
the only unbounded consumer remains Rust `resize_window` (F-15). **No new vector.**

### 3.3 Snap / click-through commands — unchanged

Rust `snap_corner` (`lib.rs:949-985`) is semantically as Round 2 left it: five
fixed corner strings, unknown → `Err` (`:978`) — no fallback-to-default, no string
interpolation into anything but the error message. Frontend values come from
static `data-snap` buttons (`index.html:63-67`, `main.ts:897-914`). `set_click_through`
(`lib.rs:880-887`) unchanged and still ungated (F-10). The redesign touched neither
command's trust surface; the only wiring changes are the a11y radiogroup key
handling (`main.ts:916-929`) and the countdown/force-toast fixes already credited
under F-10. **No regression.**

### 3.4 `smoke.ps1` / `build.ps1` new steps

`MaximumRedirection 0` — present on all three Step-1 calls and effective (§1.5).
`-Force` in the Step-4 scan — **absent** (`smoke.ps1:437`), contrary to
`round2-fixes.md:20`; see F-11/R3-02. `bun install --frozen-lockfile` — present
(`build.ps1:49`), and a lockfile mismatch now fails the build instead of silently
resolving. Remaining script-surface items are the R2-11 residuals (`bunx` x2,
non-`--locked` inner cargo build, repo-redirected caches). Nothing in either
script executes at app runtime; worst case is build-time, behind a developer
running the scripts from a tree they already control. No new runtime finding.

### 3.5 Bundle / MSI config — clean, one informational note

`tauri.conf.json:38-50`: `targets: ["msi"]` only, icon set, `licenseFile`,
copyright. No updater plugin (absent from `Cargo.toml:16-24` and capabilities),
no `externalBin`, no `resources`, no asset-CSP-modification escape hatches.
Generated WiX installs `perMachine` (`src-tauri/target/release/wix/x64/main.wxs:28`)
— elevation-required, Program Files — which incidentally hardens the F-04
app-directory search step (not user-writable). `devUrl: http://localhost:1420`
(`tauri.conf.json:8`) is dev-only; release loads `frontendDist: ../dist`.
Informational P3: exe and MSI are **unsigned** (`Get-AuthenticodeSignature` →
NotSigned for both artifacts) — SmartScreen friction, not a vulnerability; do not
let a future "fix the warning" shortcut (e.g. disabling checks) in through the
side door.

### 3.6 Cargo release profile — no security change

`Cargo.toml:26-32`: `opt-level = 2`, `codegen-units = 16`, `strip = true`, **no
LTO**. Absence of LTO costs size/speed, not security properties; `strip` retained.
No `panic = "abort"`, no explicit `overflow-checks` (default-off in release —
the F-15 wrap behaviour, pre-existing). `Cargo.lock` shows the runtime reqwest
0.12.28 with the expected dependency set and no proxy crates (§1.2); a second
reqwest 0.13.5 exists only as a build-time transitive and does not unify features
with the runtime copy. No finding.

### 3.7 Non-security anomaly spotted (P3, functional)

`tokens.css:72-73` defines `--scroll-thumb: var(--scroll-thumb)` and
`--scroll-thumb-hover: var(--scroll-thumb-hover)` — self-referential custom
properties, which are cyclic and become the guaranteed-invalid value, so the
scrollbar colors at `tokens.css:179,184,188` silently fall back. Cosmetic only;
flagged because slop-QA claimed full tokenization of these values.

---

## 4. Round-3 findings (new / newly-evidenced)

| ID | Sev | Finding |
|---|---|---|
| R3-01 | **P2** | Env override remains an unrestricted remote exception with silent fallthrough to unauthenticated discovery, under "Localhost only" documentation (`lib.rs:247-260,409,463-481`; `README.md:37`; `lib.rs:6`). Carried R2-06 core; the only P2 left. Fix = gate non-loopback env (opt-in + https-only) **or** relabel docs/release notes. |
| R3-02 | P3 | `round2-fixes.md` over-claims again: smoke `-Force` "fixed" (`round2-fixes.md:20`) but absent (`smoke.ps1:437`); SSE coalesce "fixed" (`:16`) but debounce starvation persists (`main.ts:146-149` vs `lib.rs:1070-1076`); snapshot amplification "fixed by single-flight" (`:18`) but Rust `get_snapshot` is uncoalesced and perm errors still flatten-discarded (`lib.rs:783-787`); registration cap "bounded by the subsequent check" (`:14`) describes a post-allocation check (`lib.rs:265-270`). Process risk: future readers will trust these labels. Correct the log. |
| R3-03 | P3 | Accepted loopback base URLs are stored verbatim, never reconstructed from parsed components (`lib.rs:224-244,283-288`), so paths/queries/fragments/invalid ports and `[::1].evil.com`-shaped junk pass the predicate and corrupt downstream concatenation (`lib.rs:386,492,512,1004`). Proven fail-closed today (WHATWG parse error → reqwest builder error, §1.1), but the invariant "predicate-allow ⇒ safe URL" rests on parser-mismatch luck rather than construction. Parse with `url::Url`, store `{scheme}://{host}:{port}`. |
| R3-04 | P3 | Latent hardening debts, each one edit from live: `.no_proxy()` absent on both reqwest builders (`lib.rs:352-364`, §1.2); `headers()` `else if` password/token invariant depends on constructors (`lib.rs:76-85`, F-12); unsigned MSI/exe (§3.5); self-referential `--scroll-thumb` tokens (§3.7). None exploitable today. |

Everything else in the redesign was checked and is clean (§§3.1–3.6): no CSS
injection, no new `innerHTML`/HTML sinks (single constant-fed sink re-verified),
no new Tauri API surface, snap/click-through semantics unchanged, frozen-lockfile
and `MaximumRedirection 0` genuinely present, MSI config without updater/sidecar
surprises.

---

## 5. Verdict tables

### Round-1 findings (F-01…F-17) after Round-2 fixes + redesign

| ID | Sev (R1) | R3 Verdict | Residual / basis |
|---|---|---|---|
| F-01 | P0 | **PARTIAL** | Parser/pairing/redirects fixed; env exception P2 remains (R3-01) |
| F-02 | P1 | **FIXED** | Charset allowlist + `urlencode` (`lib.rs:551-557,848,864`) |
| F-03 | P1 | **PARTIAL** | Digit-led version, no `^2\.`; TTL fast-path mitigated by invalidation; squatter-lies inherent (P3, accept) |
| F-04 | P1 | **PARTIAL** | Lazy + `kill_on_drop` + pinned cwd fixed; bare-name PATH exec remains (P3, accept) |
| F-05 | P1 | **PARTIAL** | Greedy parser unchanged; gated by same-file + now-sound loopback (P3, accept) |
| F-06 | P2 | **FIXED** | Caps minimal and sufficient post-redesign (§1.6) |
| F-07 | P2 | **PARTIAL** | `unsafe-inline` styles, `img-src data:`, no `form-action` (P3, accept) |
| F-08 | P2 | **PARTIAL** | HTTP streaming caps fixed; file read-before-check + CLI output unbounded (P3, accept) |
| F-09 | P2 | **PARTIAL** | Buffers/idle/reconnect fixed; unbounded emit payloads, debounce starvation, line-drop remain (P3, accept) |
| F-10 | P2 | **PARTIAL** | Relaunch reset + countdown + quiet-bypass fixed; Rust command ungated (P3, accept) |
| F-11 | P2 | **PARTIAL** | Step 1 FIXED; Step 4: `-Force` absent (fix-log false), silent skips, narrow patterns (P3, accept w/ correction) |
| F-12 | P3 | **FIXED** | Env token conflation removed; empties filtered at all constructors (`headers()` latent nit) |
| F-13 | P3 | **PARTIAL** | `Debug` removed; error bodies 200/300 ch + full `directory` still shipped (P3, accept) |
| F-14 | P3 | **PARTIAL** | Snapshot gated; send/interrupt browser branches ungated, bundled, unreachable in Tauri (P3, accept) |
| F-15 | P3 | **PARTIAL** | Frontend clamp + missing-key fixed; Rust `resize_window` unbounded above (P3, accept) |
| F-16 | P3 | **NOT FIXED** | Wontfix construction (`innerHTML = catSvg`, `main.ts:64`); cat-v2 content re-verified clean, no guard test |
| F-17 | P3 | **PARTIAL** | Frontend interrupt guard fixed; no Rust throttle/confirmation/audit (P3, accept) |

### Round-2 findings (R2-01…R2-13)

| ID | Sev (R2) | R3 Verdict | Basis |
|---|---|---|---|
| R2-01 | P1 | **FIXED*** | Strict exact-host predicate; full bypass corpus rejected/fail-closed (§1.1). *Reconstruction nit → R3-03 |
| R2-02 | P1 | **PARTIAL** | = F-04 residual (bare-name resolution) |
| R2-03 | P2 | **FIXED*** | `Policy::none()` both clients (*`.no_proxy()` latent, R3-04) |
| R2-04 | P2 | **PARTIAL** | = F-08 residuals (file/CLI edges) |
| R2-05 | P2 | **PARTIAL** | Singleflight + post-lock rechecks fixed; TTL fast-path/send-path non-invalidation remain (P3) |
| R2-06 | P2 | **PARTIAL** | Env scope/fallback/docs unfixed (R3-01); token sub-item fixed |
| R2-07 | P2 | **FIXED*** | Smoke Step 1 regex + `MaximumRedirection 0` (*`-replace` hygiene nit) |
| R2-08 | P3 | **PARTIAL** | = F-09 residuals |
| R2-09 | P3 | **PARTIAL** | Quiet-countdown fixed; ungated Rust command + focus-steal trade-off remain |
| R2-10 | P3 | **PARTIAL** | Frontend singleflight fixed; Rust snapshot uncoalesced, perm errors flatten-discarded |
| R2-11 | P3 | **PARTIAL** | Frozen install + cargo `--locked` fixed; `bunx` resolution, inner non-locked build, cache redirection remain |
| R2-12 | P3 | **PARTIAL** | = F-11 Step-4 residuals incl. false `-Force` claim |
| R2-13 | P3 | **SPLIT** | Capabilities FIXED; CSP PARTIAL (= F-07) |

### Counts (Round-3 residual state)

| Verdict | F-items | R2-items |
|---|---|---|
| FIXED | 3 (F-02, F-06, F-12) | 3 fixed* (R2-01, R2-03, R2-07) |
| PARTIAL | 13 | 9 partial + 1 split (R2-13) |
| NOT FIXED | 1 (F-16, wontfix) | 0 |
| REGRESSED | 0 standalone — no redesign change reopened a Round-2 fix (§3) | |

Residual severity tally: **P0: 0 · P1: 0 · P2: 1 (R3-01, env override + false loopback claim) · P3: the accepted tail itemized per-finding above.**

## Ship verdict

**SHIP — conditional.** No P0 or P1 remains reachable in the default
configuration: the credential cannot be steered off loopback by a registration
file, a CLI line, a redirect, a session id, a CSS string, or a tampered
`localStorage` value, and the redesign introduced no new sink, API surface, or
build/runtime trust regression. The two conditions are documentation-grade, not
code blockers for the default path: **(1)** stop claiming "Localhost only"
while `NEKOPEEK_OPENCODE_URL` accepts any host in cleartext with silent
fallthrough on failure — gate it or relabel it (R3-01); **(2)** correct the
false `-Force` claim and the other over-claims in `round2-fixes.md` (R3-02) so
the next reader inherits evidence, not labels. Everything else in the residual
tail is accepted knowingly for a local single-user widget: it needs same-user
file write, a loopback port squatter, or an already-compromised first-party
webview — attackers who, in this threat model, already hold the credential or
the `send_prompt` primitive that the remaining hardening would merely inconvenience.
