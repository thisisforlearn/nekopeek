# nekopeek — Test / Smoke Strategy

Stack under test: **Tauri 2 (Rust backend) + vanilla TS/Vite frontend**,
talking to the **OpenCode V2 local API**:

- `GET /api/session/active`
- `GET /api/session`
- `GET /api/event` (SSE stream)
- `POST /api/session/{id}/prompt`

Status of this doc: greenfield design. No nekopeek code existed in `D:\mes`
when written, so every function name below is a *proposed* boundary that
implementation should create in order to make the tests possible. Field names
beyond `type`/`id` in the active-session payload are **fixtures to be
confirmed by a live capture** (see §5) — never treat a fixture as proof of
what the live service sends.

Design rules that shape everything below:

1. **Pure core, thin I/O.** Parsing, elapsed-time math, timer formatting,
   discovery candidate resolution, SSE line parsing, mood mapping, sorting —
   all pure functions of their inputs (clock and network injected). No test
   needs a socket, a GUI, or the real OpenCode service.
2. **Injected clock.** Nothing under test calls `now()` internally;
   `now_ms` is a parameter. Tests are deterministic, no sleeps.
3. **One contract table, duplicated on purpose.** Timer formatting and
   state→mood mapping exist in both Rust (tray/tooltip/log text, if any) and
   TS (on-screen ticker). The *same fixture table* is asserted in both suites
   so the two implementations cannot silently diverge.
4. **Live fixtures only from live captures.** Committed JSON fixtures that
   claim to mirror the service must come from a real
   `opencode api get /api/session/active` capture, with ids/titles redacted
   and a provenance comment (date + OpenCode version). Invented fields are
   for unit-test ergonomics only and must be replaced after capture.

---

## 1. Rust unit tests (`#[cfg(test)]` inline modules, `cargo test`)

No mocking framework, no `mockall`, no testcontainers. Std + `serde_json`
(already a dependency) are enough. Suggested module placement:
`parse.rs`, `time.rs`, `discovery.rs`, `sse.rs` inside `src-tauri/src/`.

### 1.1 Contracts under test (proposed signatures)

```rust
// parse.rs
#[derive(Debug, Clone, PartialEq)]
enum SessionState { Running, Idle, Retrying, Unknown(String) }

struct ActiveSession {
    id: String,
    state: SessionState,
    started_at_ms: Option<i64>,   // normalized epoch millis, if service sends one
    title: Option<String>,
}

fn parse_active_sessions(body: &str) -> Result<Vec<ActiveSession>, ParseError>;

// time.rs
fn elapsed_ms(started_ms: i64, now_ms: i64) -> u64;      // saturating, never negative
fn format_elapsed(elapsed: u64) -> String;               // contract table in §1.4

// discovery.rs
fn candidate_base_urls(explicit: Option<&str>, env: Option<&str>,
                       defaults: &[&str]) -> Vec<String>;
fn first_reachable(candidates: &[String],
                   probe: &dyn Fn(&str) -> bool) -> Option<String>;

// sse.rs
enum SseLine { Data(String), Event(String), Ignored }
fn parse_sse_line(line: &str) -> SseLine;
fn parse_sse_payload(data: &str) -> Option<serde_json::Value>;
```

Parser contract decisions the tests lock in:

- Envelope is `{"data": { "<id>": { "type": "...", ... } }}`. A bare top-level
  map (no `data` wrapper) is also accepted — defensive against V2 shape drift;
  a test pins this so it is a decision, not an accident.
- `data: null` and `data: {}` both mean "no active sessions" → empty vec.
- Empty/whitespace body and malformed JSON are `Err` (poll layer maps `Err`
  to offline/keep-last-known; the parser does not guess).
- Output is sorted by session id (use `BTreeMap` for the inner map) so tests
  are deterministic regardless of service key order. Presentation ordering
  (running-first) is the frontend's job, tested in §2.
- Unknown `type` values become `Unknown(original)` — never dropped, never a
  panic. The chip must still render; the frontend decides the fallback mood.

### 1.2 `parse_active_sessions` — exact tests and fixtures

| Test name | Fixture body | Assertion |
|---|---|---|
| `active_parses_single_running_envelope` | `{"data":{"ses_abc123":{"type":"running"}}}` | len 1, id `ses_abc123`, `Running`, `started_at_ms == None`, `title == None` |
| `active_parses_idle_type` | `{"data":{"ses_a":{"type":"idle"}}}` | state `Idle` |
| `active_parses_retrying_type` | `{"data":{"ses_a":{"type":"retrying"}}}` | state `Retrying` |
| `active_empty_data_returns_empty_vec` | `{"data":{}}` | `Ok(vec![])` |
| `active_null_data_returns_empty_vec` | `{"data":null}` | `Ok(vec![])` |
| `active_bare_map_without_data_wrapper_is_accepted` | `{"ses_a":{"type":"running"}}` | len 1, `Running` |
| `active_unknown_type_preserved_as_unknown` | `{"data":{"ses_a":{"type":"compacting"}}}` | `Unknown("compacting")`, session present |
| `active_entry_without_type_is_unknown_not_dropped` | `{"data":{"ses_a":{}}}` | len 1, `Unknown("")` or `Unknown("unknown")` — pick one, pin it |
| `active_ignores_unknown_fields` | `{"data":{"ses_a":{"type":"running","futureField":42,"nested":{"x":1}}}}` | parses, `Running` |
| `active_multiple_sessions_all_preserved_sorted_by_id` | `{"data":{"ses_b":{"type":"idle"},"ses_a":{"type":"running"}}}` | ids `[ses_a, ses_b]` |
| `active_started_at_ms_extracted_when_present` | `{"data":{"ses_a":{"type":"running","time":{"created":1735689600000}}}}` | `started_at_ms == Some(1735689600000)` — **field path to confirm by live capture before locking** |
| `active_started_at_ms_none_when_absent_or_non_numeric` | `{"data":{"ses_a":{"type":"running","time":{"created":"soon"}}}}` | `started_at_ms == None`, still `Running` |
| `active_title_extracted_and_trimmed` | `{"data":{"ses_a":{"type":"running","title":"  fix-tests  "}}}` | `title == Some("fix-tests")`; blank-after-trim → `None` (`active_blank_title_becomes_none`) |
| `active_malformed_json_returns_err` | `{"data":` | `is_err()` |
| `active_empty_body_returns_err` | `""` and `"   "` | `is_err()` |
| `active_non_object_top_level_returns_err` | `[]`, `"x"`, `42` | `is_err()` |

Boundary serialization test (Rust → frontend strings):

- `session_state_serializes_lowercase_type_names` — `Running→"running"`,
  `Idle→"idle"`, `Retrying→"retrying"`.
- `unknown_state_round_trips_original_string` — `Unknown("compacting")→"compacting"`
  so the frontend fallback is a *visible* unknown, not silently idle.

### 1.3 Elapsed-time computation (`time.rs`)

Pure `elapsed_ms(started_ms, now_ms)`; the poll/tick layer supplies both.

- `elapsed_is_zero_when_now_equals_start` — `(1000, 1000) → 0`
- `elapsed_computes_difference_in_ms` — `(1000, 61500) → 60500`
- `elapsed_clamps_to_zero_when_now_before_start` — `(5000, 1000) → 0`
  (clock skew / service clock ahead must never render negative or wrap)
- `elapsed_saturates_on_extreme_inputs` — `(i64::MIN, i64::MAX)` does not
  panic and does not wrap (implement via `saturating_sub` on `i128` or
  checked cast; assert result `> 0` and call returns)
- `elapsed_of_unknown_start_is_none_at_caller` — if `started_at_ms` is `None`
  the caller shows no timer; pin this at the poll-display layer, not here.

### 1.4 Timer formatting — contract table (asserted identically in Rust **and** TS)

Format: `M:SS` under an hour, `H:MM:SS` at/over an hour. Seconds are
**truncated, never rounded**. Hours do not wrap at 24.

| Input (ms) | Output |
|---:|---|
| 0 | `0:00` |
| 999 | `0:00` |
| 1_000 | `0:01` |
| 59_999 | `0:59` |
| 60_000 | `1:00` |
| 61_500 | `1:01` |
| 599_999 | `9:59` |
| 3_599_999 | `59:59` |
| 3_600_000 | `1:00:00` |
| 3_661_000 | `1:01:01` |
| 86_400_000 | `24:00:00` |

Tests:

- `format_elapsed_matches_contract_table` — table-driven over every row above.
- `format_elapsed_hours_do_not_wrap_at_24h` — 90_000_000 → `25:00:00`.
- (TS-only companion: negative input → `0:00`, see §2.)

### 1.5 Endpoint discovery fallbacks (`discovery.rs`)

Discovery is split so it is testable without network: a pure function builds
the ordered candidate list; a second pure function takes an injected probe.

Candidate order under test:

1. Explicit config/CLI value, if valid.
2. Environment override (`NEKOPEEK_OPENCODE_BASE_URL`), if valid.
3. Built-in defaults (loopback first, then `localhost` variant).

Normalization/validation rules: trim whitespace; strip trailing `/`; must
start with `http://` or `https://` and have a non-empty host; empty or
whitespace entries skipped; duplicates removed keeping first occurrence;
path prefixes preserved (`http://127.0.0.1:4096/api/` → `http://127.0.0.1:4096/api`).
The default port(s) live in one `DEFAULT_BASE_URLS` constant — tests assert
*relative* resolution behavior with injected defaults, not a magic port, so
the constant can be corrected from live data without rewriting tests.

Tests:

- `discovery_explicit_url_wins_over_env_and_defaults`
- `discovery_env_used_when_no_explicit`
- `discovery_defaults_used_when_explicit_and_env_absent`
- `discovery_trailing_slash_is_trimmed` — `http://127.0.0.1:4096/` → no trailing slash
- `discovery_invalid_scheme_falls_through_to_defaults` — `ftp://x`, `127.0.0.1:4096` (no scheme), `http://` (no host) all rejected
- `discovery_empty_and_whitespace_entries_skipped`
- `discovery_deduplicates_preserving_first_occurrence`
- `discovery_first_reachable_returns_first_passing_probe` — probe closure fails candidate 1, passes 2 → returns 2
- `discovery_first_reachable_none_when_all_probes_fail`
- `discovery_first_reachable_stops_at_first_success` — probe call counter
  proves candidates after the first success are never probed (no lookahead)

The production probe (real HTTP GET with short timeout) is a thin wrapper
around `first_reachable`; it is covered by the smoke script (§3), not unit
tests.

### 1.6 SSE line parsing (`sse.rs`)

The parser is line-based; each `data:` payload is parsed as JSON separately,
so a bad event can be dropped without killing the stream.

- `sse_data_line_returns_payload` — `data: {"a":1}` → `Data("{\"a\":1}")`
- `sse_data_line_without_space_after_colon` — `data:{"a":1}` → same payload
- `sse_data_line_strips_only_one_leading_space` — `data:  x` → `Data(" x")`
  (SSE spec: remove exactly one leading space)
- `sse_crlf_terminator_is_trimmed` — `"data: {\"a\":1}\r"` → `Data("{\"a\":1}")`
- `sse_comment_line_is_ignored` — `: keepalive` → `Ignored`
- `sse_event_and_id_and_retry_fields_are_not_data` — `event: message`, `id: 7`,
  `retry: 1000` → `Ignored` (or `Event("message")` for the first; pin one)
- `sse_empty_line_is_not_data` — `""` → `Ignored` (frame boundary)
- `sse_payload_parses_json_object` — `parse_sse_payload("{\"type\":\"session.updated\"}")` → `Some(Object)`
- `sse_payload_malformed_json_returns_none_not_panic` — `"not json"`, `"{"` → `None`
- `sse_payload_done_sentinel_returns_none` — `"[DONE]"` → `None` (only if the
  live stream uses it; delete test if capture shows it doesn't)

If a live capture shows multi-line `data:` frames, add a frame assembler
(join consecutive `data:` lines with `\n` per SSE spec) and one test,
`sse_frame_assembles_multiline_data`. Do not build it speculatively.

---

## 2. Frontend tests — recommendation: Vitest (one setup, minimal)

**Recommendation: Vitest + happy-dom. Not `node --test`, not Playwright.**

Why, for this tiny project:

- `node --test` would need Node's type-stripping for TS (flag-dependent,
  enums/namespaces unsupported, version-fragile) and has no DOM — but two of
  the four mandated frontend behaviors (list rendering, send-flow UI state)
  are DOM behaviors. You would end up hand-rolling a DOM or splitting logic
  awkwardly to avoid one.
- Vitest reuses the existing Vite/esbuild pipeline (same TS handling as the
  app build, zero extra transpiler config), provides fake timers and
  `vi.fn()` fetch mocks out of the box, and runs in the happy-dom
  environment for the few DOM tests.
- Playwright/e2e is unjustified at this size: it needs a built app + display
  server and duplicates what the §3 smoke script already covers (real exe,
  real window). Revisit only if the UI grows interactive surfaces.

Deliberately **not** added: `@testing-library/*` (plain
`querySelector`/text assertions suffice), coverage tooling (add
`@vitest/coverage-v8` only if a coverage question actually arises), ESLint
(see §4).

Concrete minimal setup:

- Dev dependencies: `vitest`, `happy-dom` (versions pinned by the committed
  lockfile at scaffold time).
- `vitest.config.ts` (standalone, or `test` block merged into vite config):

  ```ts
  import { defineConfig } from "vitest/config";
  export default defineConfig({
    test: { environment: "happy-dom", include: ["src/**/*.test.ts"] },
  });
  ```

- Scripts: `"test": "vitest run"`, `"test:watch": "vitest"`.
- Conventions: `vi.stubGlobal("fetch", mockFetch)` or an injected `fetchFn`
  parameter (preferred — see §2.3); `vi.useFakeTimers()` /
  `vi.useRealTimers()` in `afterEach`; `document.body.innerHTML = ""`
  reset between DOM tests.

Testable module boundaries (create these as pure-ish modules):

```
src/lib/formatElapsed.ts   formatElapsedMs(ms: number): string
src/lib/mood.ts            moodFor(state), overallMood(sessions, connected)
src/lib/sessions.ts        sortSessions(sessions), renderSessionList(el, sessions, nowMs)
src/lib/api.ts             sendPrompt(baseUrl, sessionId, text, fetchFn?)
```

### 2.1 Timer formatting (`formatElapsedMs`)

Same contract table as §1.4, plus TS-only edges:

- `formats 0ms as 0:00 and truncates sub-second values` — 0→`0:00`, 999→`0:00`, 61_500→`1:01`
- `rolls 59_999ms to 0:59 and 60_000ms to 1:00`
- `formats 3_600_000ms as 1:00:00 and does not wrap at 24h` — 86_400_000→`24:00:00`
- `clamps negative elapsed to 0:00`
- `tick advances rendered elapsed by one second` — fake timers: render with a
  ticker, advance 1_000ms, elapsed text increments; advance 59_000ms more,
  no negative/wrapped values; ticker stopped on unmount/dispose if such a
  lifecycle exists.

### 2.2 State → cat mood mapping (`mood.ts`)

Proposed mood vocabulary (rename if the sprite set differs — but keep exactly
one mapping table, mirrored by the Rust state strings):

| Session state(s) | Cat mood |
|---|---|
| any `running` | `busy` |
| else any `retrying` | `retry` |
| else any `idle` | `sleep` |
| only `unknown` sessions | `unknown` |
| no sessions | `sleep` |
| service unreachable / fetch failed | `offline` (overrides last-known sessions) |

Tests (`it.each` over the table where possible):

- `maps running to busy`
- `maps retrying to retry when nothing is running`
- `maps idle to sleep`
- `maps an unknown session type to unknown instead of crashing`
- `maps zero sessions to sleep`
- `any running session makes the cat busy over retrying and idle`
- `offline flag wins over last-known running sessions`
- `recovers mood from live state when connectivity returns` (offline→running ⇒ `busy`)

### 2.3 List rendering order (`sessions.ts`)

Canonical sort: **state priority `running` < `retrying` < `idle` < `unknown`**,
then `startedAt` ascending (longest-running first — it needs attention),
then session id ascending as a deterministic tiebreak.

- `sorts running before retrying before idle and unknown`
- `within one state sorts longest-running first, then by session id`
- `renders chips in sorted order with data-state attributes` — happy-dom:
  render into a container, assert `[data-session-id]` order and `data-state`
- `renders formatted elapsed for sessions with a start time`
- `falls back to the session id when title is missing or blank`
- `an unknown-state session still renders a chip` (no silent drop)

### 2.4 Send-message flow (`api.ts`, mocked fetch)

`sendPrompt` takes an injectable `fetchFn` (defaults to global `fetch`).
The exact request-body *shape* for `POST /api/session/{id}/prompt` is a
V2 detail to lock from a live capture (see §5); the test below asserts
URL/method/headers exactly and the body against the captured fixture —
write the fixture from the capture, not from memory of other API versions.

- `does not call fetch for empty or whitespace-only text` — fetch mock call count 0
- `posts trimmed text to the prompt endpoint for the target session` —
  assert URL `…/api/session/<id>/prompt`, method `POST`,
  `Content-Type: application/json`, body equals captured-shape fixture
- `url-encodes the session id path segment` — id with `/`/space arrives encoded
- `clears the draft only after a successful response` — UI-level: input cleared on 2xx
- `keeps the draft and surfaces an error on a non-2xx response`
- `keeps the draft and surfaces an error when fetch rejects`
- `ignores a second submit while the first is in flight` — double-click/Enter
  during pending request ⇒ fetch called exactly once

If a request timeout is implemented (recommended: `AbortController`, e.g.
10s, so a hung local service can't wedge the UI), add:
`aborts a hung request after the timeout and keeps the draft` (fake timers +
never-resolving fetch mock). Do not implement the timeout solely to satisfy
this test — decide in the API layer design first.

---

## 3. Smoke test script (PowerShell, project-local) — steps only

Later implementation will add `scripts/smoke.ps1` (project-local, run from
repo root). This section is the step list it must implement; no script is
written here. The script exits non-zero on the first mandatory failure and
prints which step failed.

**Phase 0 — Preconditions (fail here ≠ app bug)**
1. Built release exe exists at the expected Tauri output path
   (`src-tauri/target/release/nekopeek.exe`, or the bundle artifact if that's
   the chosen distribution — pin one path in the script).
2. OpenCode service is reachable *independently of the app*: query the
   active-session endpoint using the same base-URL discovery inputs the app
   uses (explicit config/env/defaults). Record which base URL answered.
3. No stale `nekopeek` process from a previous run is holding the window/
   port — identify it by executable path; report it, don't blindly kill
   unrelated processes. **Never kill the OpenCode service process.**

**Phase 1 — Launch**
4. Start the exe, capturing its PID (`Start-Process -PassThru`).
5. Poll for the main window: process `MainWindowHandle != 0` (and non-empty
   title if the window has one) within ~15s. If the shipped form factor is
   tray-only with no main window, substitute "process alive + webview/window
   title from Tauri config" — decide from the actual windowing design, and
   note the substitution in the script header.
6. Confirm the process has not exited on its own after a short soak (~3s).

**Phase 2 — Endpoints (from PowerShell, independent of the app)**
7. `GET /api/session/active` → 2xx and body parses as JSON.
8. `GET /api/session` → 2xx and parses as JSON.
9. `GET /api/event` (SSE) → connects, yields at least a header/first bytes
   within a few seconds (`curl.exe -N --max-time 3` against the same base
   URL is fine), then disconnects cleanly. Empty-stream-within-timeout is a
   *warning* if the service only emits on change — classify per §5 findings,
   not an automatic hard fail, until live behavior is known.
10. `POST /api/session/{id}/prompt` is **not** exercised by smoke (it mutates
    real sessions); it is covered by §2.4 unit tests and §5 manual checks.

**Phase 3 — Shutdown**
11. Ask the window to close gracefully (main-window close); wait for exit
    with a timeout; force-stop **only the captured PID** if it overruns.
12. Print a one-line verdict per phase (preconditions / launch / window /
    endpoints / shutdown) and the captured PID, base URL, and exe path for
    the bug report. On failure, point at the Tauri app log location.

Smoke runs **manually or nightly against a built artifact** — not in PR CI
(it needs a GUI session and a live OpenCode service; see §6).

---

## 4. Lint / format gates — and why the Python/C++ ones don't apply

This project is **Rust + TypeScript only**. There are no `.py` files, no
`.cpp`/`.h` files, and no `CMakeLists.txt`; gating them would check nothing
and create false confidence. The *intent* behind those rules (format check,
lint-as-error, type check, tests, native build) is preserved with the native
equivalent of each ecosystem:

| Python rule (other projects) | Here | C++ rule (other projects) | Here |
|---|---|---|---|
| Ruff format check | `cargo fmt --all -- --check` | clang-format check | `cargo fmt --all -- --check` (rustfmt, defaults; add `rustfmt.toml` only when a real need appears) |
| Ruff lint (deny) | `cargo clippy --all-targets --all-features -- -D warnings` | clang-tidy / warnings-as-errors | clippy `-D warnings` (default lints first; no custom `clippy.toml` until needed) |
| Pyright `--strict` | `npm run typecheck` → `tsc --noEmit` with `"strict": true` in `tsconfig.json` | compiler warnings | `tsc --noEmit` (TS) + clippy `-D warnings` (Rust) |
| pytest | `cargo test` + `npm test` (Vitest) | CTest | `cargo test` + `npm test` |
| (package build) | `npm run build` + `cargo build` via Tauri | CMake build | Cargo + Vite (the native build systems) |

Notes:

- **No ESLint/Prettier initially.** For a tiny vanilla-TS codebase, `tsc`
  strict mode is the type gate and editor formatting is enough; adding two
  more configs + plugins is weight without a current failure mode. If lint
  findings start recurring, add ESLint then — as its own decision, with its
  gate added to §6.
- **No separate C++ toolchain steps** (no CMake configure, no clang-format):
  Tauri's Rust/WebView2 stack doesn't use them; installing them in CI would
  only slow the pipeline.
- If a Python sidecar or C++ component is ever added to *this* repo, the
  Python/C++ gates return — scoped to that subtree, not as repo-wide steps.
- Format/lint gates must **fail the build**, not warn-and-continue:
  `cargo fmt -- --check` (diff = failure) and clippy `-D warnings` are the
  enforcement; run them before tests in CI so feedback is fast.

---

## 5. Live-data verification checklist (no lookahead, no fake data)

Purpose: prove the cat's displayed state is the *service's* state, observed
within one poll interval — not a mock, not a fixture, not stale.

Method (applies to every row): capture ground truth and the app's display
back-to-back. Run `opencode api get /api/session/active` (same machine/profile
the app targets), note wall-clock time `T0` and the raw payload; immediately
observe/photograph the app at `T0 + ε`. Tolerance: any mismatch still present
after **one poll interval + one render tick** past the ground-truth change
counts as a failure. (If SSE is connected, changes should land faster than
poll — record which path delivered the update.) Save redacted payload +
timestamped screenshot pairs as evidence; a payload captured here is the
only legitimate source for new §1 fixtures.

| # | Check | Ground truth | App must show | Pass criterion |
|---|---|---|---|---|
| 1 | Baseline idle/no sessions | `active` = empty or all idle | cat `sleep`, no running chip | matches at T0 |
| 2 | Session starts running: send a prompt in OpenCode | `active` shows `running` for that id | cat `busy`, chip `running`, elapsed counting up from ~0 | transition ≤ poll + tick after T0 |
| 3 | Elapsed sanity | start time ≈ prompt time | timer ≈ wall time since start, never negative, no hour wrap bugs at boundaries | within ~1s of wall clock |
| 4 | Second session runs concurrently | two ids in `active` | running-first order, both chips, cat `busy` | order stable across ticks |
| 5 | Session finishes/stops | id leaves `running` (or `active`) | cat returns to `sleep`/next state, chip updates/removes | ≤ poll + tick after T0 |
| 6 | Send from nekopeek itself | request lands; `active` transitions idle→running | draft cleared, then state follows truth (not optimistic fake-running) | app state driven by next poll/SSE, §2.4 behavior confirmed live |
| 7 | `retrying` state | only counts if a real retry is observed live | cat `retry`, chip labelled retrying | if never observed: mark **UNVERIFIED** — do not synthesize by editing responses |
| 8 | Service goes away (stop OpenCode serve / point config at dead port) | endpoint unreachable | cat `offline` within poll + tick; last timer stops advancing (no phantom counting) | recovers to live state when service returns, without app restart |
| 9 | SSE disconnect mid-run (if feasible) | stream drops, poll still answers | state keeps refreshing via poll fallback; no freeze > poll interval | mood/order still track truth |
| 10 | Unknown `type` value observed live | raw payload captured | chip renders, cat `unknown`/fallback, no crash | captured payload (redacted) added as §1 fixture; parser/mapping fixed if needed |

Failure classification when a row fails: parser gap (new live shape →
fixture + fix), staleness (poll/SSE wiring), discovery (wrong base URL —
compare §3 step 2's answering URL with the app's), or clock (skew clamp).
"We'll adjust the fixture to match what we wish the API sent" is not an
acceptable fix — fixtures follow captures, code follows fixtures.

---

## 6. CI commands (exact)

Cheap, deterministic gates on every PR (Windows runner — Tauri/WebView2
tests assume Windows; frontend gates are OS-agnostic). Fail-fast, in this
order: format → types → lint → tests → frontend build.

```powershell
cargo fmt --all -- --check
npx tsc --noEmit
cargo clippy --locked --all-targets --all-features -- -D warnings
cargo test --locked --all-targets
npm ci
npm test
npm run build
```

Notes:

- `npm ci` requires the committed lockfile; `--locked` requires
  `Cargo.lock` committed (standard for a Tauri app binary).
- `npm run build` is the Vite frontend build. A full `tauri build` (bundler,
  code-signing considerations, minutes-long) is **not** a PR gate; it runs
  in the release/nightly job that produces the artifact §3 smokes.
- The smoke script (§3) runs manually/nightly against that artifact, e.g.
  `pwsh -File scripts/smoke.ps1` — it needs a desktop session and a live
  OpenCode service, so it is deliberately absent from PR CI.
- Live-data verification (§5) is a manual checklist per release candidate,
  not an automated gate, until/unless a throwaway OpenCode instance can be
  spun up hermetically in CI.
