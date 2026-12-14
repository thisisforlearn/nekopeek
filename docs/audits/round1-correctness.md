# Round 1 — Correctness + Performance Audit: nekopeek

Scope: `src-tauri/src/lib.rs`, `src/main.ts`, `src/format.ts`, `src/style.css`
(+ `index.html`, `tauri.conf.json`, `docs/QUALITY_PLAN.md` §5 where they bear on the claims).
Static, read-only audit. No code edited, nothing built or measured; CPU/memory
figures below are therefore *budget risks to measure* (§5 R1/R2), not measurements.
Severity: **P0** = crash/security/data-loss on a normal path · **P1** = core
widget state wrong, hangs, or the documented idle budget cannot be met ·
**P2** = wrong/lost updates, jank, wasted cycles, silent failure ·
**P3** = edge cases, churn, nits that will bite later.

Headline: the happy path works because loopback is forgiving and a 3 s poll
masks almost everything. Underneath: the SSE stream is on a 4-second leash,
the "TTL cache" verifies over the network on every single call, refreshes
race each other with no sequencing, mood is derived from completion-time
diffs of possibly-stale snapshots, and partial backend failures are quietly
rewritten as "session idle / no permissions / everything is fine".

---

## P1 — fix before release

### C-01 [P1] SSE stream vs client timeout: reconnect churn *or* hang forever — no idle timeout exists
`lib.rs:319-324`, `lib.rs:846-861`, `lib.rs:858`, `lib.rs:904`

The shared `reqwest::Client` is built with `.timeout(4s)`. In reqwest 0.12 a
client-level timeout is a *total* request timeout (connect → body fully
read) unless a per-request `.timeout()` overrides it; the SSE request at
L846 sets none. So either (a) the stream is cut ~4 s after connect, the loop
sleeps the reset `backoff = 2` (L858 fires on headers, before any data), and
reconnects forever at ~6 s cadence doing a `verify()` + TCP + auth each time;
or (b) on a build where the timeout only gates headers, `stream.next().await`
(L861) has **no idle/read timeout at all** — a half-open connection (laptop
suspend, WSL VM pause, wedged server that stops sending but never closes)
parks this task forever and live events silently stop; only the poll saves
the UI. Both branches are broken; the code has no deliberate timeout strategy
at all. *Fix:* build the SSE request with `.timeout(Duration::ZERO)` (or a
dedicated no-total-timeout client) **and** wrap each `stream.next()` in
`tokio::time::timeout(30–60s)`; on idle-timeout break and reconnect. Confirm
with a timestamped log of disconnect times on the real binary — if it is
~4 s, (a) is live today.

### C-02 [P1] Overlapping `refresh()` calls race; out-of-order snapshots overwrite newer state
`main.ts:388-426`, triggers at `main.ts:109`, `main.ts:436`, `main.ts:457`, `main.ts:481`, `main.ts:490`, `main.ts:551`

There is no in-flight guard, no generation counter, no abort. The 3 s poll,
the 350 ms SSE debounce, expand, manual refresh, send and interrupt all call
`refresh()` freely. Overlap is not exotic: a degraded snapshot takes
`verify` (≤4 s) + parallel trio (≤4 s) + up to 5 *sequential* permission
calls (≤20 s, C-04) — longer than the poll interval by construction. When
that happens, `snapshot = snap` (L397) is unconditional, so whichever
request *finishes last* wins, not whichever *started last*: an older,
slower snapshot landing after a newer one rolls running→idle backwards,
recomputes `prevRunning`/`lastDoneAt` from stale data in completion order
(L392-396, stamping `Date.now()` at *completion*, not at the event), and the
first finisher's `finally` hides the progress bar (L423-425) while a second
refresh is still running. *Fix:* single-flight with trailing coalesce —
`if (inFlight) { dirty = true; return; }`, bump a generation token per
launch and discard results whose token is not current before touching
`snapshot`/`prevRunning`/`selectedId`.

### C-03 [P1] "TTL cache" verifies over the network on *every* call; no single-flight; failed verify ⇒ false offline
`lib.rs:21`, `lib.rs:348-390` (verify at L362, cache write only on rediscovery L380-382)

The 30 s TTL only caches the *discovery* result. A cache hit still calls
`verify()` (`GET /api/info`) before returning (L361-363) — so every snapshot
costs 1 verify + 3 joined GETs + up to 5 permission GETs (C-04), every
`send_prompt`/`interrupt_session` pays a verify too (L695-698, L712-715),
and the SSE loop pays one per reconnect. TTL saves file reads, not network.
Worse, the hit path does not refresh the timestamp on success (cache still
expires 30 s after *discovery*, producing a periodic full-rediscovery cliff),
and if that per-call verify transiently fails (one slow `/api/info` >4 s,
one dropped packet) `endpoint()` returns `None` **without** trying the
remaining candidates or clearing the cache — the caller reports "OpenCode
not found" about a perfectly healthy service, and the next poll repeats the
same doomed verify until TTL expiry. Concurrent callers (poll + SSE loop +
send) each verify/rediscovers independently: the `Mutex` guards only the
slot, explicitly not across the await (L349-360), so this is a stampede with
no dedup. Offline it is worse: total failure clears the cache (L386-388), so
*every* 3 s poll while OpenCode is stopped re-runs file discovery **and
spawns the `opencode` CLI** (C-05) — forever. *Fix:* on cache hit trust the
TTL (verify at most once per TTL window, or piggyback `version` from a
periodic check); on verify failure fall through to rediscovery; refresh
`at` on successful verify; wrap discovery+verify in a `tokio::sync::Mutex`
(or OnceCell-style single-flight) held across the await; negative-cache
offline results for ≥ the poll interval.

### C-04 [P1] Per-directory permission loop is sequential: +5 round-trips, up to ~20 s tail latency, 6th directory invisible
`lib.rs:627-656` (loop L636-654)

After the nicely parallel `tokio::join!` (L581-585), the code loops over up
to 5 distinct running directories and `await`s each `get_json` one at a
time. Healthy loopback: 5× sequential RTT + server work added to every
snapshot. Degraded server: each call has the 4 s client timeout, so the
snapshot tail is ~4 s (join) + 5×4 s ≈ **24 s** — which then guarantees
C-02 overlap storms. The loop is also mostly redundant with the global
`/api/permission/request` already fetched at L584 (the `HashSet` dedup at
L616/L655 just hides the duplication), and the hard cap `dirs.len() < 5`
(L632) means a permission request in the 6th+ project never flips the cat
to "worried" — silently. Errors inside the loop are swallowed (`if let Ok`,
L638), so a failing per-directory endpoint looks exactly like "no
permissions". *Fix:* `futures_util::future::join_all` over the directories
(or drop the per-dir calls if the global endpoint is location-agnostic —
verify against the live API per QUALITY_PLAN T4); surface errors; raise or
remove the cap, or log when it truncates.

### C-05 [P1] Blocking subprocess + blocking file IO inside async discovery, with no timeout
`lib.rs:289-310` (`discover_from_cli`), `lib.rs:224-287` (`discover_from_files`), called from `lib.rs:366-371`

`endpoint()` is async, but `ProcCommand::output()` and eight
`read_to_string` calls are synchronous blocking work on a tokio worker
thread. `opencode service status` has **no timeout**: if the CLI hangs (lock,
network, wedged install), `output()` waits forever, pinning a worker thread
each time — and with C-03's stampede plus the offline cache-clearing, fresh
spawns pile up every poll cycle indefinitely. Even when healthy, process
spawn cost lands on the snapshot critical path every TTL expiry (and every
poll while offline). *Fix:* `tokio::process::Command` with
`tokio::time::timeout(2s, …)` and `kill_on_drop`, or run discovery on
`spawn_blocking` behind the C-03 single-flight; negative-cache the CLI
result too.

### C-06 [P1] `resize_window` can panic: `clamp` with `min > max` when the new widget is larger than the work area
`lib.rs:757-758`, `lib.rs:781-782`

`x.clamp(origin.x, origin.x + area.width − new_w)` panics if
`new_w > area.width` (Rust `clamp` requires `min <= max`). This is reachable
in normal use: panel is 332 logical px × user scale (up to 160% on the
slider, `main.ts:52`/`main.ts:119-120`) × display DPI factor — e.g. 332×1.6×1.5
≈ 797 physical px on a narrow/secondary work area, or any persisted garbage
scale from C-18. A panic in a synchronous Tauri command unwinds through the
command handler — at best a dead resize, at worst a crashed app. *Fix:*
clamp with `.max(origin.x)` style saturation: compute
`hi = (origin.x + width − new_w).max(origin.x)` first (same for y), and
validate/clamp `new_w/new_h` to the work area before `set_size`.

### C-07 [P1] Cat "done" mood is derived from snapshot diffs and lies routinely
`main.ts:392-396`, `main.ts:409`, `main.ts:258-266`, `format.ts:31-37`

`lastDoneAt` is set whenever *any* id leaves the running set between two
snapshots — including: the session was deleted (not finished); the snapshot
is an offline/error snapshot with zero sessions (L243-246 turns a transient
IPC/backend error into "everything finished!"); the Rust side failed the
active-sessions call and marked everyone idle (C-12); or the snapshot is
stale/out-of-order (C-02). Then `moodFor` ranks **done above running**
(L34 before L35), so one session finishing makes the cat look happily done
for 12 s while another agent is still working — the single most important
state (something is running) is masked by the least important (something
ended). It also never clears `lastDoneAt` when work resumes; expiry is by
clock only, and expiry is only *observed* at the next refresh (mood is
computed in `refresh`, L409, not in the 500 ms tick), so "done" actually
lasts 12–15 s depending on poll phase. Rapid finish→restart cycles flap
idle/done/running poll-to-poll; pending-permission flicker (C-12) flaps
worried on top. `interruptSelected` in demo mode sets it directly
(`main.ts:470`) but the real path relies on the next poll noticing — two
different definitions of "done". *Fix:* only stamp `lastDoneAt` on an
online→online transition where the session demonstrably ended (still
present, now idle); rank running above done (or make done require
`!anyRunning`); clear `lastDoneAt` when any session is running; evaluate
mood expiry in `tickTimers` too.

### C-08 [P1] Idle budget (QUALITY_PLAN §5 R1/R3/R4) is structurally unmet: unconditional poll, hidden-panel work, 500 ms DOM tick
`main.ts:551`, `main.ts:552`, `main.ts:282-329`, `main.ts:368-386`, `main.ts:104-114`

Three independent timers fight the "forget it for hours" goal (G4/R1 <0.5%
CPU): (1) The 3 s poll runs **forever, even with a healthy SSE stream** —
R3 says polling is fallback-only. Combined with C-03/C-04 that is up to
9 HTTP requests every 3 s (~180/min) plus full JSON parse/clone of every
session and permission list, indefinitely, on a local service whose only
job is to push events. Online-idle it may still squeak under 0.5% CPU;
offline it spawns a CLI process every cycle (C-03/C-05) and will not.
(2) `refresh()` rebuilds the *hidden* panel's session list and re-renders
composer state every poll even in collapsed pill mode (the default state)
— pure waste while invisible. (3) `tickTimers` fires every **500 ms**
forever (R3's own gate greps `setInterval` values ≥2000 ms — this line
fails that gate by construction), unconditionally assigns
`timerEl.textContent` even when the string is unchanged (L381), and runs a
fresh `querySelectorAll("[data-since]")` + `Number()` parse per tick
(L382-385) — for a display (`fmtElapsed`, floor to seconds) that can only
change once per second. Nothing pauses when the window is occluded/
minimized (R4); `document.hidden`-style gating is absent, and a hidden
panel still gets ticked. *Fix:* poll only on SSE disconnect (with the
backoff R3 requires), or ≥10–15 s as a safety net; skip `renderSessions`
while collapsed; tick at 1 s, cache the `[data-since]` node list at render
time, write text only on change, and pause ticking when the panel is
hidden/minimized. Then actually measure R1/R2 on the release build — this
audit cannot certify `<0.5% / ≤150 MB` from static reading.

---

## P2 — wrong updates, jank, silent failure

### C-09 [P2] SSE bytes are decoded per-chunk with `from_utf8_lossy` — split multi-byte characters are corrupted and the event is dropped
`lib.rs:863` (buffer is a `String`, L860)

Assessment as requested: **yes, this corrupts.** If a TCP/TLS chunk boundary
falls inside a multi-byte UTF-8 sequence (any non-ASCII title, path, emoji
in a payload), `from_utf8_lossy` replaces the partial tail with U+FFFD and
the continuation bytes in the next chunk with another U+FFFD. The reassembled
line then either fails `serde_json::from_str` at L874 (event silently
dropped — `continue`, no log) or, if the damage is inside a JSON string,
parses "successfully" with corrupted text. Saving grace: `type`/`sessionID`
are ASCII and usually precede the damage, and the 3 s poll heals state, so
this loses individual live nudges rather than wedging the stream — hence P2,
not P1. *Fix:* buffer `Vec<u8>`, scan for `b'\n'`, decode only complete
lines (`String::from_utf8` on the drained line).

### C-10 [P2] SSE framing: multi-line `data:` payloads dropped; drain is O(n²)-ish with a per-line allocation; 1 MiB cap silently eats events
`lib.rs:864-902`

Each `data:` line is JSON-parsed in isolation (L867-876) — SSE allows a
payload split across multiple `data:` lines joined by `\n`; such events are
dropped on the floor (works today only if OpenCode always sends one-line
JSON). `buffer.drain(..=idx).collect()` (L865) allocates a fresh `String`
and memmoves the remainder per line — quadratic when a chunk carries many
lines. The >1 MiB guard (L900-902) is checked only *after* draining, and
`clear()` discards a partial event with no log/metric; a peer that never
sends `\n` grows the buffer to chunk-size-plus-cap before it trips. Chunk
errors `break` with the error swallowed (L862). *Fix:* byte-buffer per
C-09; split with `split_off`/index cursor instead of drain-collect;
accumulate consecutive `data:` lines until a blank line per SSE spec; log
cap drops and chunk errors (see C-33).

### C-11 [P2] Every SSE event becomes a frontend refresh; backoff resets on headers; no jitter; cap below plan
`lib.rs:858`, `lib.rs:892-898`, `lib.rs:904`, `main.ts:107-110`

The Rust side emits *every* typed event (token-stream `message.delta`-style
chatter included) and the frontend handler ignores `type`/`sessionID`
entirely — so while an agent streams, the widget degenerates into a
continuous snapshot loop (each cycle = C-03+C-04's request fan-out). The
350 ms debounce (L109) is a resettable timer, so a steady <350 ms event
stream can starve the SSE-triggered refresh indefinitely (poll covers it,
but then SSE has bought nothing). Backoff resets to 2 s the moment headers
arrive (L858): a server that accepts and immediately closes loops at 2 s
forever (plus the C-01 4 s cut ≈ 6 s period) with no failure accounting and
no jitter; the cap is 15 s, below QUALITY_PLAN R3's "capped ≥ 30 s".
*Fix:* filter/coalesce in Rust (emit only state-bearing types, at most one
nudge per ~300 ms); reset backoff only after N successfully parsed events;
add jitter; cap ≥30 s; make the frontend debounce a throttle-with-trailing
(max-wait) and actually use `sessionID`/type to skip irrelevant nudges.

### C-12 [P2] Partial snapshot failures are rewritten as "idle / no permissions / online"
`lib.rs:595-606`, `lib.rs:617-626`, `lib.rs:657-659`, `lib.rs:718-721`

`active` error ⇒ empty map ⇒ *every* session rendered idle (cat stops
looking busy because one endpoint hiccuped; also feeds C-07's false done).
`sessions` error ⇒ empty list with `online: true` and `error` set — the
frontend shows "0 running · 0 total" (main.ts:407) as if the truth, and
`selectedId` gets wiped (C-14). Permission errors (global L617 and per-dir
L638) are dropped entirely — `error` only surfaces active/sessions errors
(L657-659) — so "worried" silently turns off when the permission endpoint
fails. `interrupt_session` defaults a missing/unparseable `interrupted`
field to `true` (L718-721), reporting success for a no-op. None of this is
logged anywhere (C-33). *Fix:* propagate a per-source status in `Snapshot`
(or at least fold perm errors into `error` and keep last-good sessions/
active map on failure — stale-with-badge beats false-idle).

### C-13 [P2] Clock-skew handling is theatre: `server_now_ms` is the client's clock, captured early, and never read
`lib.rs:54`, `lib.rs:569`, `main.ts:28`, consumers `main.ts:264`, `main.ts:291`, `main.ts:319`, `main.ts:369`

`server_now_ms` is `now_ms()` taken at snapshot *start* (before discovery
and up to ~24 s of requests, C-04) on the same machine — it is not the
server's clock and it is sent to a frontend that never reads it (declared
L28, set to `Date.now()` in every TS fallback path). All elapsed math uses
client `Date.now()` against busy/created timestamps minted by the OpenCode
process. On a truly same-host server that is mostly fine — honestly noted —
but OpenCode may run under WSL2 with its own drifting clock (a classic
post-sleep skew source), and any wall-clock step (NTP, manual change) makes
elapsed go negative (clamped to 00:00 by `format.ts:5`, hiding the bug) or
jump by hours. `lastDoneAt` also uses completion-time `Date.now()`
(main.ts:394), skewing the 12 s mood window by snapshot latency. *Fix:*
compute `offset = snap.server_now_ms − clientNowAtReceive` once per refresh
(and take `server_now_ms` *after* the fetches, or have the server actually
supply it), apply it in `tickTimers`/`renderSessions`, or delete the field
and admit client-clock-only. Either is fine; pretending is not.

### C-14 [P2] `selectedId` silently retargets to another session — next Enter sends your prompt to the wrong agent
`main.ts:412-413`, `main.ts:76`, `main.ts:340-347`, `main.ts:439-457`

If the selected session vanishes from a snapshot (deleted, server
compaction, C-12's false-empty list, C-02's stale snapshot), refresh
immediately auto-selects `sessions[0]` (L413). The composer target text
changes, but a user mid-typing their prompt to session A presses Enter and
the message goes to session B with no confirmation and no announcement
(the live region only announces running counts, L416-422). Auto-select on
*first* load is fine; auto-retarget during an editing session is a
wrong-recipient bug. *Fix:* when the selection disappears, clear it and
disable the composer (require an explicit click) if the textarea is focused
or non-empty; announce the change; never retarget a dirty composer.

### C-15 [P2] `renderSessions` destroys and recreates the entire DOM list every poll
`main.ts:282-329` (`replaceChildren` L284, per-button listeners L300)

Every 3 s (and every SSE nudge) all session nodes, listeners and text nodes
are thrown away and rebuilt even if nothing changed. Consequences beyond GC
churn: keyboard focus on a session button is destroyed → focus falls to
`<body>` mid-navigation (the ArrowUp/Down handler at L507-517 presumes
stable nodes); list scroll position resets on every poll when the list
overflows; hover/active states flicker. There is no diffing, no keyed
reuse, not even a cheap "signature unchanged ⇒ skip render" check.
*Fix:* compute a render signature (ids + running + titles + tokens +
since-buckets); skip rebuild when unchanged; or keyed-update existing
nodes by `data-session-id`, preserving focus and scroll.

### C-16 [P2] Scale slider fires an unthrottled `resize_window` (and a `localStorage` write) per input event — the window fights its own slider and the user's drag
`main.ts:86-90`, `main.ts:521-524`, `main.ts:544`, Rust side `lib.rs:745-787`

`applyScale` runs on every `input` event of a dragged range slider: font-size
rewrite + synchronous storage write + async `resize_window` invoke, many per
second, with no debounce/coalescing/sequencing. The window being resized
*contains the slider being dragged*, so geometry changes under the pointer
mid-gesture; concurrent invokes can also complete out of order (same class
as C-02) leaving size ≠ slider value. The same unsequenced path serves
expand/collapse (`main.ts:435`) — a user drag (`data-tauri-drag-region`)
in flight while `set_position` lands (C-17) gets yanked or dropped.
Startup calls it too (L544) racing `snap_corner` in `setup` (C-30). *Fix:*
coalesce via `requestAnimationFrame`/150 ms debounce, single-flight +
sequence-guard the invoke, write `localStorage` on `change` (release) not
`input`, and suppress re-anchoring while a drag is active if Tauri exposes
it — at minimum don't resize more eagerly than the user can drag.

### C-17 [P2] Resize/snap anchoring math: only right/bottom edges anchor, threshold jumps to a hardcoded 12 px, straddling monitors teleport, and the two commands disagree about the work area
`lib.rs:741-787`, `lib.rs:790-826`

`resize_window` anchors only near-right/near-bottom (within ±64 px, L768-772
— the doc comment at L742 says 48 px; pick one). Nearness is measured
against `current_monitor().work_area()`: if the window straddles two
monitors or hangs ≤64 px past the right edge into the next display, it
counts as "near right" and is teleported fully inside the first monitor at
`edge − new_w − 12` (L776) — note the gap is *forced to 12 px* regardless of
its previous 0–64 px, so every expand/collapse near an edge also slides the
window sideways. A window dragged to mid-screen keeps its top-left on
expand, then gets clamped (L781-782) into the work area — a visible jump
after the size change. There is no left/top anchoring symmetry. `set_size`
then `set_position` (L759-784) is two observable steps; the WM may clamp
between them on some setups. Meanwhile `snap_corner` uses the **full
monitor size** (`m.size()`, L801), not the work area that `resize_window`
uses — snap-to-bottom-right parks the window under the taskbar, and the
next resize inward suddenly clamps it up. *Fix:* one geometry helper using
`work_area()` everywhere; preserve the *actual* gap to the anchored edge
instead of forcing 12; decide straddle behaviour explicitly (anchor to the
monitor containing the window's top-left, or the nearest edge); apply
size+position in one place with the C-06-safe clamp.

### C-18 [P2] Persisted scale/opacity are unvalidated (`NaN`, 0, negative, huge) and storage failures can kill startup
`main.ts:77-78`, `main.ts:86-95`, `main.ts:519-528`, `main.ts:544-545`

`Number(localStorage.getItem(...) ?? "100")/100` with no `isFinite`/range
check: a corrupted value yields `NaN` (→ `"NaNpx"` font-size silently
ignored, `Math.round(NaN)` written back, resize invokes with `NaN`), `0`/negative
(invisible or negative-size widget, persisted forever — there is no reset
UI), or huge (guarantees the C-06 panic path). The slider itself is bounded
(80–160, `index.html:52`) but the stored value is trusted absolutely.
`setItem` can also throw (storage disabled/full in some WebView configs);
`applyScale`/`applyOpacity` have no `try`, and both run at startup
(L544-545) *before* the first refresh — a throw there stops module
evaluation and the widget never comes up. *Fix:* parse with fallback,
clamp scale to [0.5, 2] (or the slider's range) and opacity to [0.2, 1],
wrap all storage access in `try/catch`, validate on load and self-heal.

### C-19 [P2] Send/interrupt reentrancy: double-submit, success clears text typed during the await, browser-mode interrupt reports success on HTTP errors
`main.ts:439-463`, `main.ts:465-485`

`sendMessage` guards only `!selectedId` — no busy flag; rapid Enter+click
(or Enter during the awaited invoke) can double-send. On success it sets
`inputEl.value = ""` (L455) unconditionally: anything the user typed *while
the request was in flight* is silently destroyed. `interruptSelected` has
no in-flight guard at all (double-click = double POST). In browser mode the
interrupt `fetch` never checks `res.ok` (L474-478), so a 404/500 still
toasts "Stop sent." (the Tauri path at least returns a bool — which Rust
then defaults to `true`, C-12). The Tauri send path also has no timeout on
the frontend side; it inherits Rust's (fine) but combined with C-02 can
resolve long after the user has moved on. *Fix:* `sending` busy flag
checked at entry; clear the textarea only if its value still equals the
sent text; check `res.ok` + bounded timeout in browser mode; disable
interrupt while in flight.

### C-20 [P2] Settings toggles are fire-and-forget with optimistic UI — click-through can lie to you and lock you out
`main.ts:529-537`, `main.ts:538-542`

Always-on-top, click-through and snap invokes end in `.catch(() => {})`:
the checkbox keeps showing the requested state whether or not the OS call
succeeded. Worse, the click-through toast ("Click-through on…", L535) fires
synchronously *before* the invoke resolves — it announces success
unconditionally. If click-through *does* engage, the widget ignores the
pointer including the checkbox itself; recovery depends on keyboard focus
already being inside the WebView, failing which the documented recovery is
"relaunch nekopeek" (L535). A failed toggle with a checked box, or a
successful one the user can't undo by mouse, are both user-hostile.
*Fix:* `await` the invoke, set the checkbox from the result, toast only on
confirmed success; provide a keyboard shortcut (and/or tray-independent
hotkey) to clear click-through; never swallow these.

### C-21 [P2] Discovery/auth correctness: any 200 JSON "verifies" as OpenCode; CLI candidate can never authenticate; token/password shadowing
`lib.rs:331-346`, `lib.rs:289-310`, `lib.rs:71-88`, `lib.rs:224-287`

`verify` returns `Some("")` for *any* successful JSON response lacking a
`version` field (L342-345) — an unrelated local service on the discovered
port passes as OpenCode and the snapshot then fails downstream confusingly.
The CLI candidate is built with `password: None, token: None` (L303-305),
so against an auth-requiring service it can only ever 401-and-be-discarded
(wasted verify every cycle, C-03). `headers()` prefers password and ignores
the token entirely if a password is present-but-wrong (L77-86) — no retry
with the other credential. The env path stuffs `NEKOPEEK_OPENCODE_TOKEN`
into the *password* field (L233-237), sending a bearer-style token as Basic
`opencode:<token>`. `parse_registration` takes the first matching
url/token/password found at *any* depth (L109-186) — a nested unrelated
`token`/`url` field wins — and `discover_from_files` grafts a password from
the first file that has one onto an endpoint from a different file (L255-278),
i.e. cross-service credential bleed between stale registrations. *Fix:*
require a shape check in verify (e.g. `version` string non-empty or a known
key); try password-then-token on 401; pass env token as token; scope
registration parsing to top-level/known keys; don't mix files' credentials.

### C-22 [P2] Unbounded payloads end-to-end: no response size cap, unpaginated session list → unbounded DOM
`lib.rs:392-405`, `lib.rs:447-457`, `main.ts:292-327`

`get_json` reads the whole body (`resp.text()`) with no size limit and
`data_array` clones the entire `Value` tree; `/api/session` is fetched with
no limit parameter. A server with hundreds/thousands of sessions (or a
pathological response) costs unbounded Rust memory per poll *and* one DOM
subtree + listener per session in `main.ts` — on a widget whose budget is
150 MB (R2). Polling this every 3 s (C-08) makes it a continuous allocator
workload even when small (clone-heavy parsing at L449-454, L510-511).
*Fix:* cap body size in `get_json` (stream-read with limit or reject
`Content-Length` overage), request a bounded page from the API if supported
(or at least slice server-side results), cap rendered rows with a
"+N more" affordance, and parse without cloning whole subtrees.

### C-23 [P2] CSS: perpetual multi-animation SVG + `backdrop-filter` blur on a transparent always-on-top window is the real idle-CPU suspect
`style.css:55`, `style.css:128`, `style.css:90-108`, `style.css:141-143`

Honest framing: static analysis can't prove the R1 number, but the design
stacks the deck against it. Two cat SVGs exist (pill + panel); the visible
one runs infinite animations *forever by design* — idle: breathing scale +
3 floating `z`s (opacity+transform); running: blink + two kneads + tail
sway + ear twitch simultaneously (L90-103); done: an infinite bounce
(L94). Transform/opacity animations are usually compositor-cheap, but
`transform-box: fill-box` SVG subtrees in WebView2 may still re-rasterize —
and both sit on `backdrop-filter: blur(6px/8px)` panels (L55, L128) over a
*transparent* window, which forces backdrop capture/blur work on every
frame and on every drag/resize (C-16/C-17 make those frequent). Whether
`backdrop-filter` even samples a real desktop backdrop behind a transparent
WebView2 surface is doubtful — paying the cost possibly for nothing.
`prefers-reduced-motion` is honoured for the cat (L117-119) — good — but
not for the progress slide (C-32). *Fix:* measure first (R1 procedure in
QUALITY_PLAN §5 on the release build, idle pill, 60 s); then reduce:
single cat instance moved between hosts instead of two, `will-change` only
while animating, drop or gate `backdrop-filter`, and pause animations when
the window is occluded/minimized.

---

## P3 — edge cases and churn

### C-24 [P3] `fmtElapsed`/`fmtTokens` boundary and NaN behaviour
`format.ts:4-19`

`fmtElapsed(NaN)` → `"NaN:NaN"` (`Math.max(0, NaN)` is `NaN`). `fmtTokens`
prints `1000.0k` for 999950–999999 (no promotion after rounding) and
`"NaN"` for `NaN` input. Hours never roll into days (`25:00:00`, acceptable
for a widget, but say so). Callers mostly guard, but `tickTimers` feeds
`Number(el.dataset.since)` (main.ts:383) and elapsed from possibly-skewed
clocks (C-13) straight in. *Fix:* `isFinite` guards returning `"--:--"`/`"0"`,
promote units after rounding.

### C-25 [P3] `session_id` is interpolated into request paths unencoded
`lib.rs:692-701`, `lib.rs:709-717`

Validation rejects `/` and `\` only; `?`, `#`, `%`, spaces and `..` survive
into `format!("/api/session/{session_id}/prompt")`. Server-issued ids are
presently well-formed (`ses_…`), so this is latent: a hostile/compromised
local service could steer prompt/interrupt calls to neighbouring endpoints.
The codebase already has `urlencode` (L430-441) — use it, and/or validate
the id charset. (Note the permission query at L641 encodes the *value* but
leaves `location[directory]=` brackets raw; verify the server parses that
as intended.)

### C-26 [P3] Tolerant parsers accept wrong shapes as "running"/drop real fields
`lib.rs:461-499`, `lib.rs:501-505`, `lib.rs:507-561`

`parse_active`: a bare string value in the object map (`{"ses_1":"idle"}`)
falls through `val.get("type")` to the `"running"` default (L467-472) —
exactly backwards for that shape. `get_i64` accepts only int/u64: float
timestamps (e.g. `1.7e12` from some JSON emitters) become `None` and elapsed
silently falls back. `model` given as a plain string yields `""` (L512-517).
`directory_name` for a trailing-slash path returns the whole path (L522-528).
Each is one envelope variant away from a wrong cat. *Fix:* handle
string-valued active entries by their content; accept `as_f64` timestamps;
accept string models.

### C-27 [P3] Three different "since"/sort keys across Rust, TS-Tauri and TS-browser paths
`lib.rs:608-615`, `main.ts:254-256`, `main.ts:220`

Rust sorts by `busy.or(updated)`; TS pill/list elapsed uses `busy ?? created`;
the browser fallback sorts by `busy` only and can't read array-form active
maps at all (main.ts:190-195) nor non-empty `parentID` correctly (L217 vs
lib.rs:555-557). Same server, three orderings/elapseds depending on path —
rows will visibly reorder between modes and relative to the pill timer.
Also `busy_ms` is *used* as an epoch "busy since" (demo fixture main.ts:152
confirms the intent) while named like a duration; if the server ever
reports a duration, every timer in the widget is garbage. Pin the semantics
with one live-API capture (QUALITY_PLAN T4) and one shared helper.

### C-28 [P3] `snap_corner` dead branch, unknown-corner ⇒ top-right, no far-edge clamp
`lib.rs:804-825`

The match arm `"bottom-left" | "bottom-right" => origin.x + margin` (L807)
is immediately overridden for bottom-right/top-right by L810-814 — correct
by accident, unreadable by design. Any unrecognised corner string silently
means top-right (L808 default). `top-center` clamps only the low side
(L806); if the window is wider than the monitor the result is off-screen
right or bottom (only `.max(origin.x/y)` at L822-823). The work-area
mismatch with `resize_window` is the P2 part (C-17); this is the leftover
logic hygiene. *Fix:* plain match per corner returning `(x, y)`, `Result`
error on unknown corner, clamp both edges with the C-06-safe pattern.

### C-29 [P3] Per-request allocation churn: auth headers rebuilt + base64 per call, whole-value clones per snapshot
`lib.rs:71-88`, `lib.rs:447-454`, `lib.rs:510-511`, `lib.rs:392-405`

Every HTTP call rebuilds the header `Vec`, re-base64s the password, and
allocates a URL string; every snapshot clones the full sessions/permissions
trees (times 1 + up to 5 directories), then `get_json` materialises body
`String` → `Value` (two full copies). At 3 req/s sustained (tiny) but
exactly the sort of death-by-a-thousand-cuts that keeps an "idle" widget's
allocator and GC warm (C-08). *Fix:* cache the encoded `Authorization`
value on `Endpoint`; parse from slices without cloning (`data_array`
returning refs/slices); reuse buffers if profiling shows up in R1.

### C-30 [P3] Startup geometry race: config window is 176 px, pill wants 184 px, snap runs before the frontend sizes anything
`tauri.conf.json:17`, `main.ts:69-70`, `lib.rs:929-934`, `main.ts:544-549`

The window is created 176×88, `setup` snaps it top-right using that size
(L931) and shows it, then the frontend's `applyScale()` (L544) resizes to
184×scale — which re-anchors near-right (C-17) and visibly jumps the widget
on every launch. `snap_corner` errors are swallowed with `let _ =`.
*Fix:* set the config size to the pill size (or hide until the first
frontend resize completes), and snap after first resize, not before.

### C-31 [P3] Lifecycle: listeners/intervals never cleaned up; single-instance callback no-ops during startup
`main.ts:104-114`, `main.ts:551-553`, `lib.rs:912-918`

The Tauri event `listen` unlisten handle is discarded, and the two
`setInterval`s are never cleared — harmless in the packaged app (module
loads once), but under Vite HMR/dev re-execution each reload stacks another
listener + poller + ticker (duplicate refreshes, compounding C-02).
Single-instance callback: if a second launch fires before the `main` window
exists (early startup), `get_webview_window` returns `None` and the second
launch silently does nothing — the user sees no cat and no error; it also
`show()`s a window that may have been intentionally hidden by a future
feature, and ignores launch args entirely (fine today, a trap tomorrow).
*Fix:* store unlisten + interval ids, register once (`import.meta.hot`
dispose in dev); in the callback, retry/queue `show+focus` and log when the
window is missing.

### C-32 [P3] Small a11y/i18n nits: reduced-motion misses the progress bar; initial `aria-expanded` is wrong; `maxlength` units disagree with the backend
`style.css:117-119` vs `style.css:142-143`, `index.html:30` vs `main.ts:433-434`, `index.html:42` vs `lib.rs:687-691`

The `@media (prefers-reduced-motion)` block only covers `.cat-host *` — the
infinite progress `slide` still animates for reduced-motion users
(QUALITY_PLAN A5). The collapse button ships `aria-expanded="true"`
(index.html:30) while the app starts collapsed; it is only corrected on
click. The textarea `maxlength=8000` counts UTF-16 code units while Rust
counts `chars` — 8000 emoji are blocked at 4000 by the UI though the backend
would accept them (and a paste path bypassing `maxlength`… there is none,
so this is purely a too-strict UI). Also `role="option"` on `<button>`s
inside a plain `<ul>` (main.ts:297, index.html:37) is not valid listbox
semantics. *Fix:* extend the media query to `.progress span`; initialise
`aria-expanded="false"`; align the limit (count/slice by code points on the
frontend or document UTF-16); use `aria-current` or a real `listbox`
pattern.

### C-33 [P3] Observability is zero: every failure path swallows its error
`lib.rs` throughout (e.g. L337-345, L351-360, L862, L874, L892, L931), `main.ts:111-113`, `main.ts:122-132`, `main.ts:530-542`

There is no logging anywhere in the Rust backend (no `log`/`tracing`, no
`eprintln!`): `verify` failures, poisoned-mutex fallbacks, SSE chunk/parse
drops, emit failures, setup snap failures — all indistinguishable from
success. The frontend mirrors it with empty catches (listen registration,
resize fallback, all settings toggles). When C-01/C-09/C-12 bite in the
field, there will be *nothing to look at*. For a widget whose whole job is
reflecting a local service's state, "offline because…" should be one env
var away. *Fix:* add Tauri's log plugin (or `tracing` → file under
`%LOCALAPPDATA%`) and log at minimum: discovery outcome/source, verify
failure reason, SSE connect/drop reason, snapshot partial errors, and
resize/snap failures; surface the last backend error in the panel status
already does for some paths (main.ts:400) — extend it to all.

---

## What is *not* broken (checked, for the record)

- Session titles/meta are rendered via `textContent`/text nodes
  (`main.ts:304,313`), not `innerHTML` — the one `innerHTML` use is the
  constant authored `cat.svg` (L62-65). No server text reaches markup.
- All HTTP targets loopback-service endpoints from discovery; the 0.0.0.0
  registration URL is rewritten to 127.0.0.1 (`lib.rs:281-283`). No shell
  execution with user/server text (CLI spawn uses a fixed argv, L290-293 —
  its problems are blocking/timeout, C-05, not injection).
- The initial three snapshot GETs are properly parallel (`lib.rs:581-585`);
  the sequential permission loop (C-04) is the anomaly, not the pattern.
- Cat animations respect `prefers-reduced-motion` (with the C-32 progress
  exception) and are disabled when offline (`style.css:93`).
- SSE buffer *is* capped (C-10 is about how, not whether) and newline
  framing itself is correct for single-line payloads (the UTF-8 issue is
  C-09, the multi-line issue C-10).
- `fmtElapsed` clamps negatives (C-13/C-24 are about the clamp hiding bugs,
  not about crashes).

---

## Counts

| Severity | Count | IDs |
|---|---|---|
| P0 | 0 | — |
| P1 | 8 | C-01 … C-08 |
| P2 | 15 | C-09 … C-23 |
| P3 | 10 | C-24 … C-33 |
| **Total** | **33** | |

No P0: nothing here remotely executes code, exposes a network listener, or
crashes on the unconditional happy path — the P1s are "core state wrong /
stream broken / budget unmet", which for a status widget *is* the product.
Per QUALITY_PLAN L1, zero P0/P1 must be open at tag time; C-01, C-02, C-03
and C-07 should be treated as release blockers even before the rest.
