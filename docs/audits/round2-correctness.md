# Round 2 — Correctness + Performance Audit: nekopeek

Scope: current `src-tauri/src/lib.rs` (1169 lines), `src/main.ts` (803),
`src/format.ts`, `src/style.css`, `index.html`, `src-tauri/tauri.conf.json`,
against `round1-correctness.md` (C-01…C-33) and the claims in
`round1-fixes.md`. Static re-read of the current tree; no code edited.
One JS semantics spot-check was executed (`Number(null) === 0`, see N-01);
no builds/tests were run, so timings are code-derived bounds, not measurements.
Severity (as round 1): **P0** crash/security/data-loss on a normal path ·
**P1** core state wrong/hangs/budget unmet · **P2** wrong/lost updates, wasted
cycles, silent failure · **P3** edge cases/churn/nits.

Headline: the round-1 *headline* races and the SSE leash are genuinely
improved, but the fix log over-claims. Of 33 items, only 5 are cleanly
FIXED; 20 are PARTIAL, 7 NOT FIXED, 1 REGRESSED. The cache rewrite traded
"verify every call" for "trust a dead endpoint for up to 30 s, with a
10 s miss-cache and a clobber race on top"; the SSE loop's braces are fine
but its backoff still resets on headers, so an accept-then-close server
loops at 2 s forever; and the rewritten frontend introduced a fresh-profile
default bug, a poll chain that dies permanently on the first `refresh()`
rejection, and an interrupt path that checks a busy flag it never sets.

---

## Verdicts C-01…C-33 (current code)

| ID | Verdict | Residual sev | Evidence (current file:line) |
|---|---|---|---|
| C-01 SSE timeout | **FIXED** | — | Dedicated `stream_http` with no total timeout `lib.rs:345-349`; 45 s per-chunk idle timeout `lib.rs:952-955`. Residual backoff behaviour is C-11. |
| C-02 refresh race | **PARTIAL** | P2 | `refreshSeq` guard works for state: discard stale `main.ts:528,533`, progress bar only cleared by latest `main.ts:582`, poll chain is sequential `main.ts:796-801`. But there is still **no single-flight/coalesce**: SSE debounce `main.ts:139-142`, expand `main.ts:595`, manual `main.ts:662`, send/interrupt `void refresh()` all launch overlapping `fetchSnapshot()` calls whose work (Rust fan-out) is done and then thrown away. Correctness of `snapshot` is fixed; the storm is not. |
| C-03 TTL cache | **PARTIAL** | P2 | Fresh hits skip verify `lib.rs:384-396`; 10 s miss cache `lib.rs:399-402,429-431`. Left broken: (a) `at` is written only at discovery `lib.rs:424`, never refreshed on hit → hard rediscovery cliff every 30 s even when healthy; (b) dead cached endpoint is trusted for the TTL remainder — nothing invalidates the cache when `get_snapshot`/`send_prompt` GETs fail (`lib.rs:658-669` just records `error`), so a restart **on a new port** is invisible until TTL expiry (see deep-dive); (c) no single-flight — concurrent callers stampede discovery, and a loser's failure path clears the winner's fresh cache (N-05); (d) candidates are built eagerly, spawning the CLI even when the file candidate would verify (N-04). |
| C-04 sequential perms | **PARTIAL** | P3 | Concurrency fixed: `join_all` `lib.rs:701-726`. Retained silently: cap of 5 directories `lib.rs:695` (6th+ project still invisible, no log) and errors swallowed by `.flatten()` over `Result`s `lib.rs:713-717`. The ~20 s tail is gone; the silence is not. |
| C-05 blocking discovery | **PARTIAL** | P2 | CLI is now async + 2 s timeout `lib.rs:296-306`, but `kill_on_drop` is never set, so a timed-out `opencode` child is **orphaned, not killed**, and can pile up one per miss cycle (N-06). `discover_from_files` is still synchronous `read_to_string` on tokio workers `lib.rs:258-267,404`, and reads the *whole* file before the 64 KiB check `lib.rs:259-264`. |
| C-06 clamp panic | **FIXED** | — | `max_x/max_y` guarded before `clamp`, falls back to origin `lib.rs:855-866`; `snap_corner` lower-bounds via `.max(origin)` `lib.rs:904-907`. |
| C-07 mood lies | **PARTIAL** | P3 | Priority now offline > worried > running > done `format.ts:39-45` (tests `format.test.ts:115-119`); done stamped only for still-listed, now-idle sessions in an online, error-free snapshot `main.ts:537-541`. Residuals: expiry is only evaluated inside `refresh()` (`setCat` `main.ts:556`); `tickTimers` never re-evaluates mood, so "done" overstays by up to one poll interval (8 s collapsed → ~20 s total); `lastDoneAt` is never cleared when work resumes (masked by priority, but resurfaces if the new work is deleted within the window); a stale-but-200 empty active map still stamps done; an offline/error snapshot resets `prevRunning` (`main.ts:543`) so a genuine finish after a hiccup never stamps (false negative). |
| C-08 idle budget | **PARTIAL** | P2 | Collapsed poll is now 8 s chained (no poll overlap) `main.ts:796-801`; list DOM skipped while collapsed `main.ts:571-572`; timer writes guarded `main.ts:502,507`. Still unmet structurally: polls run forever **even with healthy SSE** (no SSE-health gating — R3 said fallback-only); every poll is still 3 GETs + up to 5 permission GETs `lib.rs:644-648,701-713`; `tickTimers` is still a 500 ms `setInterval` doing `querySelectorAll("[data-since]")` per tick over (hidden) panel rows `main.ts:503,803`; CSS animations/backdrop untouched (C-23). Budget remains unproven. |
| C-09 split UTF-8 | **FIXED** | — | Byte buffer `Vec<u8>` `lib.rs:948`, only complete lines drained and decoded `lib.rs:958-961`. (Decode is still `from_utf8_lossy`, so *invalid* bytes become U+FFFD rather than a logged drop — acceptable.) |
| C-10 SSE framing | **PARTIAL** | P3 | Complete-line byte drain done `lib.rs:958-959`. Still: multi-line `data:` payloads parsed line-by-line and dropped `lib.rs:962-971` (fix log admits this); per-line `drain(..=idx).collect()` allocation/memmove retained `lib.rs:959`; >1 MiB `clear()` is silent `lib.rs:995-997` and only checked *after* a chunk's lines are processed, so one giant line is fully buffered/parsed-then-dropped first. |
| C-11 SSE event flood/backoff | **NOT FIXED** | P2 | Rust still emits **every** typed event, unfiltered/uncoalesced `lib.rs:972-993`; frontend still ignores `type`/`sessionID` and uses a resettable 350 ms debounce (steady <350 ms stream starves it) `main.ts:139-142`. Backoff still resets the moment headers arrive `lib.rs:943` (see deep-dive), cap is still 15 s not ≥30 s `lib.rs:925,939`, and there is still no jitter. The fix-log claim "reset only after a successful response" is headers-success, which is exactly the round-1 bug. |
| C-12 partial failures lie | **PARTIAL** | P2 | `error` now folds active+sessions failures `lib.rs:729-731` and the empty-state copy distinguishes load-error `main.ts:416-417`. Still: active failure ⇒ empty map ⇒ **everyone rendered idle** `lib.rs:658-661`; permission errors (global `lib.rs:680` `if let Ok`, per-dir `lib.rs:716` flatten) still swallowed → "worried" silently off; sessions failure ⇒ `online: true` with empty list `lib.rs:650,663-669`, pill shows "0 running" `main.ts:470-477` and panel status shows the counts but **not** `snap.error` `main.ts:554` — a hiccup reads as "online, nobody home", cat sleeps; `interrupt_session` still defaults missing `interrupted` to `true` `lib.rs:790-793`. |
| C-13 clock skew theatre | **NOT FIXED** | P3 | `server_now_ms` is still client `now_ms()` taken at snapshot *start* `lib.rs:632` and is **never read** in TS (only declared/set: `main.ts:28,200,209,258,275,286`). Dispositioned wontfix ("same machine"); the WSL2-skew caveat from round 1 stands. Either use it or delete it. |
| C-14 silent retarget | **PARTIAL** | P3 | Auto-retarget is gone: selection clears instead `main.ts:562-565`, auto-select only once ever `main.ts:566-569`. Residuals (N-08): the explanatory label set at `main.ts:564` is overwritten by `updateComposer` in the same refresh (`main.ts:461` via `main.ts:419/440/572`); the user's draft text survives in the textarea, so after manually selecting a *new* session, Enter sends the old session's draft to the new one — user-mediated, but the trap the round-1 fix aimed at is half-open; all rows get `tabIndex=-1` when nothing is selected (`main.ts:352`), making the list Tab-unreachable after a clear. |
| C-15 list rebuild churn | **PARTIAL** | P3 | Same-order in-place `fillRow` `main.ts:427-428`; rebuild restores focus by session id `main.ts:430-438` — the focus-to-body bug is fixed *when the focused session still exists*. Still: rebuild (and scroll-top loss; scroll position is never saved/restored) on any order change, and order churns whenever Rust's `busy.or(updated)` sort key moves (`lib.rs:671-678`); empty/offline branch destroys the focused row with no restore `main.ts:411-420`; `fillRow` rewrites every attribute/text unconditionally each poll (no signature skip) `main.ts:350-373`. |
| C-16 slider resize storm | **PARTIAL** | P3 | Resize is debounced 150 ms and reads latest scale/expanded at fire time `main.ts:110-119,153-158` — coalescing works. Still: `localStorage` written on **every** `input` event `main.ts:112` (fix log claimed write-on-change); no single-flight/sequence guard on `resizeWindow` invokes, and expand/collapse bypasses the debounce entirely `main.ts:593`, so concurrent invokes can land out of order (N-11); a >150 ms drag still resizes under the pointer. |
| C-17 anchoring math | **PARTIAL** | P3 | `snap_corner` now uses `work_area()` like resize `lib.rs:886` (the disagreement is fixed). Retained: right/bottom-only anchoring, gap **forced to 12 px** instead of preserving the actual 0–64 px gap `lib.rs:847-852` (every near-edge resize slides the window sideways), comment says 48 px but `NEAR = 64` `lib.rs:814,840`, and `set_size`→`set_position` remains two observable steps `lib.rs:831-835,867-868`. |
| C-18 persisted values | **REGRESSED** | P2 | Validation itself is right: finite-check + clamp + try/catch storage `main.ts:74-89,95-96`. But `Number(localStorage.getItem(key))` turns a **missing** key into `Number(null) === 0`, which is finite and clamps to the *minimum* (60 % size / 70 % opacity) instead of the 100 fallback — round 1 had `?? "100"`. Fresh installs now start at 60 %/70 % (N-01). Net: hardening gained, default behaviour regressed. |
| C-19 send/interrupt reentrancy | **PARTIAL** | P2 | Send side is fixed: busy flag `main.ts:605-606`, clear-only-if-unchanged `main.ts:624`, browser paths check `res.ok` `main.ts:621,650`. Interrupt side is **not**: it *checks* `sending` but never sets it `main.ts:637` (contrast `main.ts:606,630`), so double-click double-POSTs and send+interrupt can be in flight simultaneously; the Stop button is never disabled during an interrupt (N-03). Browser-mode send has no fetch timeout, so a hung socket leaves `sending=true` and the composer disabled forever (N-10). |
| C-20 optimistic toggles | **PARTIAL** | P3 | Always-on-top now awaits, reverts checkbox and toasts on failure `main.ts:722-730`; snap buttons only set `aria-checked` after success `main.ts:770-784`; click-through has the 5 s confirm countdown `main.ts:737-764`. Residual: turning click-through **off** is fire-and-forget — on failure it toasts but leaves the box unchecked (= desired state) while the OS still ignores the cursor `main.ts:740-744`; in DEMO/browser mode the on-top handler returns early leaving the checkbox lying `main.ts:723`; rapid toggles have no sequencing. |
| C-21 discovery/auth | **PARTIAL** | P3 | `verify()` now requires a digit-led version `lib.rs:371-374`. Still open from round 1: password shadows token entirely if present (even empty-string password suppresses the token branch) `lib.rs:76-85`; env token still stuffed into the *password* field `lib.rs:243-251`; CLI candidate still credential-less `lib.rs:314-319` (acknowledged); `parse_registration` still takes first-match credentials at *any* depth `lib.rs:108-185`. Same-file pairing + loopback allowlist (F-01) are the parts actually fixed. |
| C-22 unbounded payloads/DOM | **PARTIAL** | P2 | The 4 MiB check exists but runs **after** `resp.text()` has already buffered the entire body `lib.rs:446-449,464-467` — a hostile/broken local service OOMs before the cap can say no; `verify()`'s `resp.json()` is uncapped at any size `lib.rs:368`. Session list is still unpaginated and rendered unbounded `main.ts:434`. Fix-log "fixed for bodies" overstates a post-hoc length check. |
| C-23 CSS idle cost | **NOT FIXED** | P2 | Declared wontfix. `backdrop-filter: blur(6px/8px)` retained `style.css:56,192`; two cat hosts in DOM `index.html:15,27`; infinite animations on the visible cat retained `style.css:149-167`. Unmeasured either way. |
| C-24 formatter boundaries | **PARTIAL** | P3 | NaN/negative guards fixed `format.ts:5,17,20`. `999_999 → "1000.0k"` promotion-after-rounding still not done — now codified as expected behaviour in `format.test.ts:32-33`. Hours still grow unbounded (`25:00:00`). |
| C-25 session-id encoding | **FIXED** | — | Charset+length validation `lib.rs:481-487` and `urlencode` on both paths `lib.rs:772,788` (directory param value encoded `lib.rs:706`; brackets in the param *name* are the API contract, fine). |
| C-26 tolerant parsers | **NOT FIXED** | P3 | Bare-string active entries still default to `"running"` (`{"ses_1":"idle"}` → running, exactly backwards) `lib.rs:530-534`; float timestamps still dropped by `get_i64` `lib.rs:564-568`; string-form `model` still yields `""` `lib.rs:575-580`; trailing-slash directory still falls back to the whole path `lib.rs:586-591`. Essentially unchanged. |
| C-27 three "since" keys | **NOT FIXED** | P3 | Rust sorts by `busy.or(updated)` `lib.rs:671-678`; TS elapsed uses `busy ?? created` `main.ts:294-296`; browser fallback sorts by `busy` only `main.ts:250`, still can't read array-form active maps `main.ts:221-225`, and still treats `parentID: ""` as a parent `main.ts:247` vs Rust's non-empty check `lib.rs:618-620`. Browser path is dev-only, hence P3. |
| C-28 snap_corner hygiene | **FIXED** | — | Clean per-corner match, unknown corner is an `Err` `lib.rs:893-903`, work-area basis `lib.rs:886`. (Wider-than-work-area windows still overflow right/bottom — unavoidable, lower-bounded at `lib.rs:905`.) |
| C-29 allocation churn | **NOT FIXED** | P3 | Admitted left-as-is, and true: auth headers + base64 rebuilt per call `lib.rs:71-87`; `data_array` clones whole trees `lib.rs:510-520`; `parse_session` clones `tokens`/`time` subtrees `lib.rs:573-574`; body `String`→`Value` double copy `lib.rs:446,453`. |
| C-30 startup geometry race | **PARTIAL** | P3 | Config now matches pill size 168×66 `tauri.conf.json:17-18`. Still: `setup` snaps and shows the window before the frontend's first resize `lib.rs:1030-1033` vs `main.ts:787-792`, and `applyScale(false)` means a persisted scale ≠100 (or the N-01 fresh-profile 60 %) still jumps on launch; snap/show errors still swallowed with `let _ =`. |
| C-31 lifecycle leaks | **PARTIAL** | P3 | `listen` unlisten handles still discarded `main.ts:139,144`; poll/tick intervals never cleared `main.ts:802-803` (HMR stacking remains); single-instance callback still silently no-ops if the window doesn't exist yet `lib.rs:1011-1016` (it does now also reset click-through). |
| C-32 a11y nits | **PARTIAL** | P3 | Progress span now covered by reduced-motion `style.css:181-182`; expand button starts `aria-expanded="false"` `index.html:21`. Still: collapse button ships `aria-expanded="true"` while the panel starts hidden `index.html:33` (corrected only on first toggle, `main.ts:591-592`); `maxlength=8000` UTF-16 units vs Rust `chars` count `index.html:43` vs `lib.rs:759` unchanged. |
| C-33 observability | **NOT FIXED** | P3 | Zero logging in Rust (no `log`/`tracing`/`eprintln!` anywhere in `lib.rs`); SSE break reasons conflated and silent `lib.rs:952-956`, parse drops `continue` silently `lib.rs:969-971`, cap clears silent `lib.rs:995-997`, setup snap `let _ =` `lib.rs:1030`; frontend still swallows listen/resize failures `main.ts:148-150,159-161`. Fix log admits "noted, left as-is". |

**Counts: FIXED 5 (C-01, C-06, C-09, C-25, C-28) · PARTIAL 20 · NOT FIXED 7
(C-11, C-13, C-23, C-26, C-27, C-29, C-33) · REGRESSED 1 (C-18) · total 33.**

---

## Deep-dive: the areas specifically called out

### SSE loop (`lib.rs:915-1002`) — braces fine, backoff logic wrong

Structure verified line by line: outer reconnect loop `lib.rs:918`, inner
read loop `lib.rs:949-998`, byte-buffer drain `lib.rs:957-994`, cap check
`lib.rs:995-997`, post-break sleep `lib.rs:999`. Braces balance; there is no
brace/logic fall-through bug in the rewrite (it compiles as structured).
The logic problems are the inherited ones:

1. **Backoff resets on headers, not on data** (`lib.rs:943`, *before* the
   read loop). Post-break sleep at `lib.rs:999` therefore always sleeps the
   reset value (2 s) after an EOF/idle-timeout/error break. A server that
   accepts and immediately closes loops connect→reset→sleep 2 s→connect
   forever; escalation only happens on the *connect-failure* paths
   (`lib.rs:924-925,938-939`, sleep-then-double, which are correctly ordered).
   Fix: reset `backoff` only after ≥1 successfully parsed event (or a stream
   that lived >10 s); escalate on immediate EOF; add jitter; raise cap to ≥30 s.
2. **Break reasons are conflated** (`lib.rs:952-956`): elapsed-idle-timeout,
   EOF (`Ok(None)`) and chunk error (`Err`) all `break` identically, unlogged.
   A healthy-but-quiet stream is dropped and reconnected every ~47 s by
   design (45 s idle + 2 s sleep) — fine as half-open detection, but it means
   "reconnect churn" is permanent even when nothing is wrong; at minimum log
   which reason fired.
3. **Timeout-wrapped `stream.next()`** (`lib.rs:952`): a fresh 45 s budget per
   chunk is correct for idle detection. Dropping a pending `next()` future on
   expiry is the standard reqwest pattern and loses nothing (no item was ready),
   but the code then discards the whole connection anyway, so cancel-safety is
   moot here. No bug claimed.
4. Cap check placement (`lib.rs:995`): checked after draining complete lines
   each chunk, so no-newline growth is bounded to ~1 MiB + one chunk. A single
   >1 MiB *line* is however fully buffered and JSON-parse-attempted before the
   cap can discard it. Minor.

### TTL cache + miss cache (`lib.rs:378-436`) — stale-endpoint recovery time

Recovery after an OpenCode restart **on a new port**, worst cases:

- **Same port:** cache hit keeps dialling the same port; next poll after the
  service is back succeeds. Fast. Not the problem.
- **New port, registration file already updated:** polls keep hitting the dead
  cached endpoint (trusted, no verify) until the 30 s TTL from *discovery*
  expires, then the next poll after expiry (≤3 s expanded / ≤8 s collapsed,
  `main.ts:796-801`) rediscovers. **Recovery ≈ up to ~30 s + up to ~8 s ≈ 33–38 s**
  after the restart, during which the UI says "online · 0 running" (C-12),
  SSE is dialling a dead port, and sends fail against a healthy service on
  its new port. Average ≈ 15 s + poll quantization.
- **Discovery fails at the expiry moment** (file not yet rewritten, CLI slow):
  the failure path sets `miss_until = now + 10 s` **and clears the cache**
  (`lib.rs:429-434`). For 10 s `endpoint()` returns `None` immediately even if
  the service comes up at +1 s; recovery then waits for miss expiry + next
  poll. **Worst case ≈ 30 + 10 + 8 ≈ 48 s** (SSE may add up to its 15 s backoff
  sleep, but the poll recovers the UI first).
- Clock stepping backwards makes `now_ms() - at` negative, i.e. `< TTL`
  forever (`lib.rs:386`) — the cache becomes immortal until the clock passes
  `at` again. Edge case, P3 (N-12).

Is that acceptable? A status widget going blind for ~30–50 s after every
service restart (the *normal* way this service restarts, on a fresh random
port) — bounded, self-healing, but it directly contradicts the fix-log
"Fixed" claim, and the failure mode presented to the user is a lie
("0 running", cat asleep) rather than "reconnecting". The one-line-class fix
is failure-driven invalidation: clear the cache (generation-checked, see
N-05) when all three parallel GETs in `get_snapshot` fail with connect
errors, and retry `endpoint()` once in `send_prompt`/`interrupt_session`.
With that, recovery collapses to one poll interval.

### `refreshSeq` + `sending` interplay

- `refreshSeq` (`main.ts:527-583`): correct as a *state* guard (see C-02).
  The remaining hole is liveness, not ordering: N-02.
- `sending` deadlock question: **no permanent deadlock on the Tauri error
  path** — `finally` sets `sending = false` *before* `updateComposer()`
  (`main.ts:630-632`), and the Rust side is bounded (CLI 2 s `lib.rs:298`,
  verify/POST 4 s client timeouts), so even a degraded send settles in
  ≲18 s and re-enables the composer. Two real exceptions: (a) the flag is
  never set by `interruptSelected` (N-03/C-19); (b) browser-mode send fetch
  has no timeout, so there `sending` can wedge forever (N-10). Secondary
  annoyance: `updateComposer` disables the textarea mid-send (`main.ts:457-459`),
  dropping keyboard focus, and nothing refocuses it afterwards — after every
  send the keyboard user is stranded on `<body>` until they click back in.

### Mood priority + done-stamp (`format.ts:39-45`, `main.ts:537-543`)

Priority change is correct and tested. Done-stamp conditions are materially
fixed (offline/delete/error snapshots no longer stamp). Residuals are
listed under C-07; the one worth restating: because mood is only computed in
`refresh()`, the 12 s window is really "12 s + up to one poll interval", and
`lastDoneAt` is stamped with completion-time `Date.now()` (`main.ts:540`),
so degraded snapshots (up to ~8 s of fan-out) skew the window by their own
latency. Both P3.

### In-place render + focus restore (`main.ts:408-441`)

Works as advertised for the common case (same order → nodes reused; order
change → focus restored by id, `CSS.escape`d). Holes: scroll position never
restored on rebuild; focus lost when the focused session vanishes or the
snapshot goes offline/empty (early return `main.ts:411-420`); and see N-08
for the selection-cleared `tabIndex` dead-end the rebuild path creates.

### Adaptive poll chain (`main.ts:796-802`)

Does changing `expanded` change cadence? **Eventually, within one old
interval — not immediately.** The delay is captured when `schedulePoll()`
runs, and `setExpanded` stores no timer handle and never reschedules.
Expanding with an 8 s collapsed timer pending: cadence stays 8 s until that
timer fires (mitigated by the immediate `refresh()` in `setExpanded`,
`main.ts:595`), then subsequent cycles are 3 s. Collapsing is symmetric.
So the behaviour is defensible, but it is one pending-cycle laggy and —
the actual bug — the chain has no `try/finally` (N-02).

### Resize debounce (`main.ts:110-119,153-162`)

Coalescing is correct (latest scale/expanded read at fire time). Remaining:
per-input `localStorage` writes, debounce bypassed by expand/collapse, and
no sequencing of overlapping invokes (N-11).

### `tickTimers` guards (`main.ts:487-509`)

Text writes are now change-guarded and NaN-guarded — that part is fixed.
Not fixed: 500 ms interval forever, `querySelectorAll` per tick including
hidden collapsed-panel rows, no visibility gating, and no mood re-evaluation
(C-07/C-08).

---

## New findings (rewritten code)

### N-01 [P2] Fresh-profile defaults regressed: missing storage key → minimum, not fallback
`main.ts:76`, used at `main.ts:95-96`
`Number(localStorage.getItem(key))` with no key present is `Number(null)`,
which is **0** — finite, so it clamps to the range minimum (scale 60 %,
opacity 70 %) instead of returning the 100 fallback. Verified by executing
the coercion. Every fresh install/profile starts at 60 % size and 70 %
opacity (slider then overwritten to match at `main.ts:712-713`), and the
config-size match of C-30 is defeated. Round 1 had `?? "100"`; the rewrite
dropped it. *Fix:* `const raw = localStorage.getItem(key); if (raw === null) return fallback;` (also treat `""` as missing).

### N-02 [P2] Poll chain dies permanently on the first `refresh()` rejection
`main.ts:797-800`
`schedulePoll` does `await refresh(); schedulePoll();` with no
try/finally. `fetchSnapshot` catches transport errors, but the render tail
of `refresh()` (`setCat`'s `$()` throws, `renderSessions`, `announce`) can
reject — after which fallback polling stops **forever**, silently. In Tauri
mode SSE nudges mask it; in browser mode the widget is simply dead.
*Fix:* `try { await refresh(); } finally { schedulePoll(); }` (and consider
`.catch`+toast on the `void refresh()` call sites, `main.ts:141,595,662`).

### N-03 [P2] Interrupt checks the busy flag but never sets it
`main.ts:636-657` (cf. send at `main.ts:605-606,630`)
`interruptSelected` returns early if `sending` is true, but never assigns
`sending = true`, so: double-click double-POSTs Stop, and a send can be in
flight concurrently with an interrupt. The Stop button is never disabled
during the flight because `updateComposer` only consults `sending`
(`main.ts:460`). Fix-log claim "sending guard" covers only half the pair.
*Fix:* dedicated `interrupting` flag set/reset in try/finally, consulted by
`updateComposer` for the interrupt button.

### N-04 [P2] Eager candidate construction: CLI spawned on every TTL cliff even when the file candidate is valid
`lib.rs:403-415`
`endpoint()` builds the full candidate list — including awaiting
`discover_from_cli()` (a process spawn, up to 2 s) — *before* verifying any
candidate. Since the cache `at` is never refreshed on hits (C-03), this
happens every 30 s forever on a healthy system, and a slow/hung CLI delays
the (probably fine) registration-file candidate behind it every time.
*Fix:* lazy candidate iteration — try file candidate first, spawn CLI only
on verify failure. (Also removes the stampede multiplier in N-05.)

### N-05 [P2] Concurrent discovery clobbers a fresh cache entry and sets the miss window
`lib.rs:399-402,422-435`
No single-flight: two callers whose cache just expired both discover. If
caller B succeeds and caches, then caller A's (slower) discovery fails, A
unconditionally sets `miss_until = now + 10 s` and **clears B's good cache**
(`lib.rs:429-434`). Net effect at exactly restart boundaries: a healthy
service is reported absent for 10 s. *Fix:* hold a `tokio::sync::Mutex`
across discovery+verify (single-flight), or record the `at`/generation when
the attempt started and only clear/set-miss if the cache hasn't been
populated since.

### N-06 [P3] CLI timeout orphans the child process
`lib.rs:298-306`
`tokio::time::timeout(2s, Command::output())` drops the future on timeout,
but `kill_on_drop` is not enabled (and defaults to off), so a hung
`opencode service status` keeps running. While the service is down this
repeats every miss cycle (~10 s) indefinitely. *Fix:* `.kill_on_drop(true)`.

### N-07 [P2] Body-size cap is checked only after the full body is buffered; verify is uncapped
`lib.rs:446-449,464-467,368`
`resp.text()` materialises the entire response before `body.len() > MAX`
is tested, so the 4 MiB "cap" bounds nothing about memory — a broken local
service streaming 500 MB OOMs first. `verify()` uses `resp.json()` with no
cap at all. *Fix:* stream-accumulate with a hard abort at `MAX_BODY_BYTES`
(`resp.bytes_stream()`), and route `verify` through the same helper.

### N-08 [P3] Selection-cleared state is unreachable by keyboard and its label is overwritten
`main.ts:564` vs `main.ts:461`; `main.ts:351-352`
`refresh()` sets `"Previous session ended — select one"`, then
`renderSessions`/`updateComposer` immediately overwrites it with
`"Select a session"`. Worse, `fillRow` sets `tabIndex=-1` on every row when
`selectedId` is null, so after a clear the list cannot be Tabbed into at
all (mouse-click is the only way back). *Fix:* render the ended-message from
state in `updateComposer`; give the first row `tabIndex=0` when nothing is
selected.

### N-09 [P3] `setExpanded(true)` focuses before the refresh it just launched completes
`main.ts:594-598`
Focus is moved synchronously to the first row (possibly stale from a
previous expanded session, possibly nonexistent → falls back to the
textarea, which may be `disabled`, making `focus()` a no-op and stranding
focus on the now-hidden pill). The in-flight refresh may then rebuild the
list and its focus-restore (`main.ts:435-438`) fights the choice just made.
*Fix:* `await refresh()` first (or focus in a `.then`), handling the
disabled-input case explicitly.

### N-10 [P3] Browser-mode send has no fetch timeout — composer can wedge disabled
`main.ts:616-624` (interrupt fetch at `main.ts:645-650` likewise)
The Tauri path is bounded by Rust timeouts, and the error path correctly
resets `sending` — but the browser fallback `fetch` has no
`AbortSignal.timeout` (unlike `browserFetchSnapshot`'s 2.5 s budgets).
If that socket hangs, `sending` stays true and the composer stays disabled
until reload. Dev-only path (`?browser=1`), hence P3. *Fix:*
`signal: AbortSignal.timeout(5000)` on both fetches.

### N-11 [P3] `resizeWindow` invokes are unsequenced; expand/collapse bypass the debounce
`main.ts:153-162,593,117-118`
Slider resizes are debounced, but `setExpanded` calls `resizeWindow()`
directly, and nothing single-flights or sequence-guards the invokes, so
two in-flight resizes can complete out of order and leave the window at the
wrong size until the next trigger. *Fix:* trailing single-flight (remember
desired size, re-invoke if it changed while in flight) or a sequence token
checked in Rust.

### N-12 [P3] Backwards clock step makes the discovery cache immortal
`lib.rs:386` (`now_ms() - at < TTL`)
If the wall clock steps backwards past `at`, the difference stays negative
— hence `< TTL` — indefinitely. Same shape extends `miss_until`. Use a
monotonic clock (`Instant`) for cache ageing, or clamp the age calculation.

### N-13 [P3] Dead progress bar: `hidden` attribute never removed
`index.html:36`, `src/style.css:18`, `main.ts:529,582`
The progress element ships with the `hidden` attribute, CSS forces
`[hidden] { display: none !important; }`, and JS only toggles the `working`
class (`visibility`) — `progressEl.hidden` is never set false anywhere.
The refresh progress indicator can therefore never be visible. *Fix:*
drop the `hidden` attribute in markup (the CSS comment at `style.css:205`
already intends visibility-based reservation) or toggle it in `refresh()`.

### N-14 [P3] `announce()` stacks a timer per call
`main.ts:511-525`
Every non-duplicate announcement schedules its own `setTimeout`; only the
latest survives via the `pendingAnnounce` check, but timers accumulate
under event/poll churn and an A→B→A sequence can fire the first A early.
*Fix:* store and clear the previous timer handle, as `showToast` already
does (`main.ts:338-339`).

---

## Summary counts

**Round-1 items (33):** FIXED 5 · PARTIAL 20 · NOT FIXED 7 · REGRESSED 1 (C-18).

**New findings (14):** P0 0 · P1 0 · P2 6 (N-01, N-02, N-03, N-04, N-05, N-07) ·
P3 8 (N-06, N-08, N-09, N-10, N-11, N-12, N-13, N-14).

**Open items by severity (residuals + new):** P0 0 · P1 0 · P2: C-02, C-03,
C-05, C-08, C-11, C-12, C-18, C-19, C-22, C-23 + N-01…N-05, N-07 ·
P3: the remaining partials/not-fixed above + N-06, N-08…N-14.

**Verdict:** no P0/P1 — nothing crashes or loses data on the happy path,
and the five fixed items (SSE leash, clamp panic, UTF-8 framing,
session-id encoding, snap hygiene) are solid. But the release gate from
round 1 ("zero P0/P1 open") should not be read as "round 1 closed":
C-11 (SSE flood/backoff) is effectively untouched, C-03's cache rewrite
needs failure-driven invalidation + single-flight + lazy candidates before
"fixed" is honest, C-07's done-mood still overstays its window, and the
rewrites shipped N-01/N-02/N-03, each of which is a small, sharp regression
in code that was specifically rewritten. Fix N-01, N-02, N-03, N-04/N-05
(single-flight + lazy discovery) and the C-03 invalidation, and this round
closes cleanly; everything else is honest P3 debt.
