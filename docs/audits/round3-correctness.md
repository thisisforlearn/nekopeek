# Round 3 (final) — Correctness + Performance Audit: nekopeek

Scope: current tree — `src/main.ts` (958 lines), `src/format.ts`,
`src/styles/*.css` (redesign split), `src/cat-v2.svg`, `index.html`,
`src-tauri/src/lib.rs` (1273 lines), `src-tauri/Cargo.toml`,
`src-tauri/tauri.conf.json` — verified against `round1-correctness.md`
(C-01…C-33), `round2-correctness.md` (C residuals + N-01…N-14), and the
claims in `round2-fixes.md` / `docs/redesign/qa-*.md`. Read-only; no code
edited except this file.

Gates run this round: `bunx tsc --noEmit` — **PASS** (exit 0);
`bun run test` — **PASS**, 46/46 (`src/format.test.ts`). No Tauri build or
runtime measurement was run, so CPU/memory claims remain code-derived
bounds, not measurements (unchanged from R1/R2).

Severity: **P0** crash/security/data-loss on a normal path · **P1** core
state wrong/hangs/budget unmet · **P2** wrong/lost updates, wasted cycles,
silent failure, marketed fix demonstrably defeated on a reachable path ·
**P3** edge cases/churn/nits.

Headline: the R2 fix log is mostly honest — the Rust discovery/SSE/body-cap
work and the storage-default fix really landed. But the two newest frontend
"fixes" are defeated by the very single-flight mechanism they sit next to:
`restartPoll()` (the R2 N-02 fix) can permanently double the poll chain,
and `setExpanded`'s focus-after-refresh (the R2/QA fix) resolves
immediately whenever a refresh was already in flight, focusing stale rows
or a disabled textarea and then stranding focus on `<body>`. Both are P2,
both are small fixes, and both are in code paths the fix logs describe as
fixed. No P0/P1 anywhere.

---

## 1. The five mandated traces (new-code paths)

### 1.1 `showToast` repeat-throttle + role switching (`main.ts:342-367`)

Countdown interaction — **safe, by accident of string inequality.**
The countdown toasts at `main.ts:871` ("…in 5s… Relaunching nekopeek
also turns it off.") and `main.ts:886` ("…in ${remaining}s…") differ
every second (remaining = 5,4,3,2,1; the first also carries the extra
relaunch clause), so `isRepeat` (`main.ts:352`,
`msg === lastToastMsg && now - lastToastAt < 5000`) is false on every
tick: each second takes the full path, rewrites `textContent`, re-sets
`role="status"`, and clears+resets the hide timer. The 1 s cadence never
trips the throttle. Two costs: the polite live region is rewritten 5× in
5 s (chatty but arguably intended for a safety countdown), and after
`remaining <= 0` (`main.ts:874-884`) no closing toast is sent on success,
so the "turns on in 1s" text lingers up to one hide-timer (4 s) after
click-through has actually engaged.

Role/class flip on a same-message repeat — **bug, currently unreachable**
(see R3-03). `isRepeat` is computed and `lastToastMsg/lastToastAt` are
updated (`main.ts:353-354`), then the early return at `main.ts:355-359`
refreshes only the timer — using the *new* call's `isError` for the
duration (8000 vs 4000 ms) — and **skips** `classList.toggle("error")`
and the `role` switch at `main.ts:361-363`. So `showToast(X)` (info)
followed within 5 s by `showToast(X, true)` leaves an info-styled,
`role="status"` toast sitting on the 8 s error timer, and the reverse
leaves a clay `role="alert"` toast on the 4 s timer. I enumerated all 12
call sites (`main.ts:153,725,728,755,758,808,852,865,871,881,886,905`):
no message string is ever used with both flags today (successes are
fixed strings; errors are all distinct `Could not …:` strings), so this
is a latent API bug, not a live one. Rating P3 stands on that basis; the
fix is one line (include `isError` in the repeat key, or apply
class/role before returning).

Secondary observation: repeats keep `lastToastAt` sliding (updated on
every call), so a message repeated every <5 s is *never* re-announced
and (for info) never hides — the toast becomes permanent under a steady
repeat stream. Acceptable for the intended cases, worth knowing.

### 1.2 `setExpanded` → `refresh().then(focus)` vs single-flight (`main.ts:675-701`, `599-673`)

Trace the coalescing carefully. `refresh()` at `main.ts:602-605`:
if `refreshInFlight`, set `refreshPending = true` and **return** — an
async function returning immediately yields an already-resolved promise.
`setExpanded(true)` does `void refresh().then(cb)` at `main.ts:688`.

- **Case A — a refresh was already in flight when the user expands**
  (reachable: the 8 s collapsed poll or an SSE nudge is mid-snapshot;
  snapshot duration is ~50 ms healthy but up to ~4 s against a degraded
  service, against an 8 s cadence). The `.then` callback fires on the
  next microtask, *before* that in-flight refresh renders anything.
  It queries the list at `main.ts:692-695` and finds either the stale
  rows from the previous expanded session, or an empty list (never
  rendered while collapsed, `main.ts:652`). Empty-list path focuses
  `inputEl` at `main.ts:695` — which, if no target is selected yet, is
  `disabled` (`main.ts:519`), and `focus()` on a disabled textarea is a
  silent no-op. Focus stays on `<body>`; when the in-flight refresh
  later renders, `renderSessions` restores focus only if a *button* had
  it (`main.ts:485-494`, `hadListFocus` at `main.ts:461-462,474`) — body
  and textarea are neither — so nothing heals it. Focus is stranded
  exactly as in R2 N-09.
- **Case B — no refresh in flight.** `.then` fires after the real
  refresh resolves. But note the `finally` at `main.ts:668-671`: if any
  trigger coalesced during the flight, the queued rerun is launched
  *before* the first `refresh()` promise resolves, so `.then` focuses a
  row while the rerun is still fetching. The rerun's rebuild usually
  rescues this (`main.ts:490-493` restores by session id, `main.ts:474`
  parks on the empty state), so Case B is mostly sound.
- **Case C — expand → collapse → expand quickly.** The `if (!expanded)
  return;` guard at `main.ts:689` cannot distinguish generations: the
  first expand's `.then` sees `expanded === true` again (second expand)
  and may focus on the first expand's behalf. Minor, P3-flavoured, but
  it means the guard is not a generation check.

The fix-log claim "focus now moves after `refresh()` renders" holds only
in Case B. In Case A — the case the fix was for — it does not move after
anything. **R3-02, P2.** Fix: make `refresh()` return a shared promise
that resolves after the pending rerun completes (or expose a
"next completed snapshot" promise), and fall back to `emptyEl.focus()`
when the row/input choice is disabled (see R3-02).

### 1.3 `updateComposer` focus branch (`main.ts:512-532`)

There is **no visibility guard**. The branch at `main.ts:522-526`
("had input focus and it just became disabled → focus first row, else
empty state") does not check `expanded`, panel visibility, or
`checkVisibility()`. It is safe today only by an unstated browser
assumption: `updateComposer` runs while collapsed via the
`else updateComposer()` arm at `main.ts:653`, but by then the panel has
been `hidden` (sync, `main.ts:679`) since the collapse, and Chromium
evicts focus from a `display:none` subtree to `<body>` (immediately
followed by `$("#pill-button").focus()` at `main.ts:699`), so
`document.activeElement === inputEl` at `main.ts:516` is false and the
branch is never taken on a hidden row. I found no synchronous path that
calls `updateComposer` between hiding the panel and eviction (collapse
itself doesn't call it; send/interrupt `finally` blocks at
`main.ts:732,761` run after the pill focus is set). So: latent, not
live — but the safety is incidental, not coded. If a WebView build ever
retains focus on the hidden textarea, the branch would call `.focus()`
on a hidden row, which is itself a no-op, leaving focus on a disabled
hidden input. **R3-04 (merged with the related button-eviction hole), P3.**
One line (`if (!expanded) return`-style guard) removes the assumption.

### 1.4 Snap radiogroup keyboard (`main.ts:897-929`)

Mostly correct. Arrows wrap modulo (`main.ts:922-923`); Home/End jump
directly to first/last (`main.ts:924-925`) — no wrap needed and none
applied, which matches the radiogroup pattern. `focus()` before
`click()` (`main.ts:927-928`) is fine: the click handler runs
synchronously up to its first `await` (`main.ts:903`), so focus moving
first does not depend on the invoke completing.

The defect is failure/ordering desync, **R3-06 P3**: on invoke failure
the handler toasts and returns (`main.ts:904-907`) *without* updating
`aria-checked`/roving `tabIndex` (`main.ts:909-912`), but focus has
already moved to a `tabIndex="-1"` button while the old checked button
keeps `tabIndex="0"` — the roving invariant is broken until the next
successful snap (arrow keys still recover because `main.ts:920` derives
the index from `aria-checked`, not from focus). Two rapid arrow presses
also race: both clicks are in flight concurrently and `aria-checked`
settles in completion order, not press order. Edge case if `idx === -1`
(no checked button; unreachable with the shipped markup at
`index.html:65`): ArrowLeft computes `(-1-1+5)%5 = 3`, landing on the
second-to-last button instead of wrapping to the last.

### 1.5 `fillRow` focused-label skip (`main.ts:382-387`)

The skip is real and indefinite: while a row keeps focus, its
`aria-label` is frozen at whatever `rowAriaLabel` produced when focus
arrived — elapsed (`main.ts:377`), running/idle state, and token counts
all go stale, while the *visual* row keeps updating (`main.ts:389-410`
writes title/dot/meta/elapsed unconditionally). The failure that matters
is a state flip: park on a running row, the session finishes, the dot
goes idle and the elapsed column switches to token counts, but a screen
reader re-activating the row still hears "running, elapsed …" until the
user blurs and a poll runs. Arrow-key navigation (`main.ts:794-795`)
blurs the old row, but its label is only refreshed at the *next* poll
and only becomes the focused row's problem again on arrival.

Is freezing acceptable? The stated motive — don't churn the label of the
element being read — trades a real correctness loss for polish:
`aria-label` changes on a focused element do not interrupt speech; they
are simply re-read on demand, and re-reading *stale* state is worse than
re-reading fresh state. The cheap middle ground is to update the label
when the running/idle state (or title) changes but not for the
per-second elapsed drift. **R3-05, P3** (announcement accuracy, not
visual correctness).

### 1.6 Pill Space-on-keyup (`main.ts:816-834`)

Shape is right (native buttons activate Space on keyup; Enter here
activates on keydown at `main.ts:819-821`, matching native behaviour),
and for a `div role="button"` (`index.html:16`) there is no synthetic
click to double-fire with the `click` listener at `main.ts:817` — I
verified no double-expand path (bubbling to `#pill` is excluded by the
`e.target === pillEl` check at `main.ts:833`). The hole is arming:
`keyup` at `main.ts:826-831` checks only `e.key === " "`, with no record
that the matching `keydown` happened on this element. A Space keyup
arriving after focus moved onto the pill (press Space elsewhere, Tab in
while holding, release) expands unexpectedly; native buttons require
the keydown to have landed on the button. Held-Space auto-repeat is
harmless (`preventDefault` at `main.ts:823`). **R3-07, P3** — needs a
keydown-armed flag cleared on blur/keyup for strict parity.

---

## 2. Round-2 verification (C-01…C-33, N-01…N-14) against current code

### C-items

| ID | Verdict | Residual | Evidence (current file:line) |
|---|---|---|---|
| C-01 SSE timeout | **FIXED** | — | No-total-timeout `stream_http` `lib.rs:359-364`; 45 s per-chunk idle timeout `lib.rs:1034`. |
| C-02 refresh race | **PARTIAL** | P2 | State safety + storm now handled by single-flight/coalesce `main.ts:602-605,668-671` and the (now largely redundant, see §3) `refreshSeq` guard `main.ts:607,612`. But the coalesced return breaks two consumers: expand-focus (R3-02) and poll cadence (R3-01's family). Poll path itself is sequential and finally-rescheduling `main.ts:943-951`. |
| C-03 TTL cache | **PARTIAL** | P2 | Trusted hits skip verify `lib.rs:424-436`; single-flight discovery lock `lib.rs:443`; failure-driven invalidation when both core fetches fail `lib.rs:802-804`. Remaining: (a) `at` still written only at discovery (`lib.rs:414`), never refreshed on hit → hard rediscovery cliff every 30 s (cheap now that the file candidate verifies first, but present); (b) `invalidate()` `lib.rs:376-383` is ungenerationed — a slow snapshot started against a dead endpoint can evict a peer's freshly rediscovered good entry (same class as R2 N-05, moved); (c) invalidation only from `get_snapshot`, not from `send_prompt`/`interrupt_session` (`lib.rs:843-849,860-865` just fail); (d) backwards clock still immortalises the cache (`lib.rs:426`, `now_ms()` is wall-clock `lib.rs:90-95`). Recovery on a new port is now ~1 failed poll + rediscovery instead of ~48 s — the headline is fixed, the edges are not. |
| C-04 sequential perms | **PARTIAL** | P3 | Concurrent `join_all` `lib.rs:771-796`. Still silent: 5-directory cap `lib.rs:765` and `.flatten()` swallowing per-dir errors `lib.rs:786`. |
| C-05 blocking discovery | **PARTIAL** | P3 | CLI async + 2 s + `kill_on_drop(true)` `lib.rs:304-311` (the R2 N-06 fix). Still: `discover_from_files` is synchronous `read_to_string` on tokio workers `lib.rs:265`, and the whole file is materialised *before* the 64 KiB check at `lib.rs:268` — the cap bounds parsing, not the read. |
| C-06 clamp panic | **FIXED** | — | `max_x/max_y` guarded before `clamp` `lib.rs:931-942`; snap lower-bounds `lib.rs:981-982`. |
| C-07 mood lies | **PARTIAL** | P3 | Priority offline>worried>running>done `format.ts:40-44`; stamp only for still-listed idle sessions in an online, error-free snapshot `main.ts:616-620`; `tickTimers` now re-evaluates mood every tick (`main.ts:558`) — the overstay is actually fixed. Residuals: `prevRunning` is reset unconditionally at `main.ts:622`, so an offline/error interlude destroys the transition and a genuine finish after a hiccup never stamps; `lastDoneAt` is never cleared when work resumes (masked by running>done, but resurfaces if the new work is deleted within 12 s of the stamp, since deletion never re-stamps); stamp uses completion-time `Date.now()` `main.ts:619`. |
| C-08 idle budget | **PARTIAL** | P2 | Collapsed poll 8 s `main.ts:951`; list DOM skipped while collapsed `main.ts:652-653`; timer writes change-guarded `main.ts:571,576`. Still structurally unmet/unproven: polls run forever even with healthy SSE (no SSE-health gating); every poll is up to 3 + 5 GETs `lib.rs:714-718,771-782`; the 500 ms `setInterval` remains `main.ts:958` and now also does two `setAttribute` profile writes per tick via `setCat` (`main.ts:558` → `324-337`, see R3-10), plus a fresh `querySelectorAll("[data-since]")` per tick over hidden panel rows (`main.ts:572`); `backdrop-filter: blur(8px)` retained (`pill.css:20`, `panel.css:14`), two cat hosts (`index.html:15,27`), infinite cat animations (`cat.css:170-198`). No measurement exists in the repo either way. |
| C-09 split UTF-8 | **FIXED** | — | Byte buffer, complete lines only decoded `lib.rs:1030,1041-1043`. |
| C-10 SSE framing | **PARTIAL** | P3 | Complete-line drain `lib.rs:1041-1042` (per-line `drain(..=idx).collect()` allocation retained). Still: multi-line `data:` payloads parsed per-line and dropped `lib.rs:1045-1054`; >1 MiB `clear()` silent `lib.rs:1085-1087`, checked after the chunk's lines are processed. |
| C-11 SSE flood/backoff | **PARTIAL** | P2 | Improved: Rust coalesces emits to ≤1/200 ms `lib.rs:1070-1083`; backoff no longer resets on headers — resets only after a ≥15 s-lived or >1 MB connection `lib.rs:1089-1093`; jitter present (weak: `(now_ms() % 1000) % 500` `lib.rs:1094`, wall-clock-derived, correlated across restarts). Still: cap 15 s not ≥30 s (`lib.rs:1001,1015,1092`); a >1 MB-bytes reset can be satisfied by a chatty broken peer; stream-end path sleeps the *already-doubled* backoff (`lib.rs:1092→1095`, first failure sleeps ~4 s) while the endpoint-failure paths sleep-then-double (`lib.rs:1000-1001`) — inconsistent; frontend still ignores `type`/`sessionID` payload and keeps the resettable 350 ms debounce `main.ts:146-149`, so a steady <350 ms stream still starves SSE refresh (poll covers it). |
| C-12 partial failures lie | **PARTIAL** | P2 | `error` folds active+sessions `lib.rs:805-807`; offline status line shows the error `main.ts:625-626`; empty-state copy distinguishes load-error `main.ts:466-470`. Still: active failure ⇒ empty map ⇒ everyone idle `lib.rs:728-731`; permission errors swallowed globally (`lib.rs:750` `if let Ok`) and per-dir (`lib.rs:786`) → "worried" silently off; sessions failure ⇒ `online: true` with empty list (`lib.rs:719-720,733`) and the *online* status branch never shows `snap.error` (`main.ts:633-635`), so it still reads "0 running · 0 total", cat asleep; `interrupt_session` still defaults missing `interrupted` to `true` `lib.rs:866-869`. |
| C-13 clock skew theatre | **NOT FIXED** | P3 | `server_now_ms` is client `now_ms()` at snapshot start `lib.rs:702`; in TS it is only declared/set (`main.ts:28,207,216,265,282,293`) and **never read** (grep-verified). Wontfix-by-silence again: use it or delete it. |
| C-14 silent retarget | **PARTIAL** | P3 | Auto-retarget gone (clear instead `main.ts:643-645`); auto-select once ever `main.ts:647-650`; roving-tabindex dead-end cured by `normalizeRows` `main.ts:448-456`. Residuals (R2 N-08 half): the "Previous session ended" label set at `main.ts:645` is overwritten by `updateComposer` in the same refresh (`main.ts:527` via `main.ts:471/497/653`) — still dead on arrival; the draft text survives in the textarea, so manually selecting a new session and pressing Enter still sends the old session's draft to the new one. |
| C-15 list rebuild churn | **PARTIAL** | P3 | Same-order in-place `fillRow` `main.ts:482-483`; rebuild restores focus by id or to first row `main.ts:485-494`; empty/offline parks focus on the empty state `main.ts:461-474`. Still: rebuild + scroll-position loss (never saved/restored) on any order change; order churns with Rust's `busy.or(updated)` sort key `lib.rs:741-748`; `fillRow` still rewrites title/dot/meta/elapsed unconditionally every poll (`main.ts:389-410`, no signature skip); focused-row label now freezes (R3-05). |
| C-16 slider resize storm | **PARTIAL** | P3 | 150 ms debounce, latest state read at fire time `main.ts:116-125,160-165`. Still: `localStorage` written on **every** `input` event (`main.ts:118` via `applyScale`; fix log's write-on-change claim remains false); no single-flight/sequence guard on `resizeWindow` invokes (`main.ts:160-169`); expand/collapse bypasses the debounce entirely (`main.ts:683`). |
| C-17 anchoring math | **PARTIAL** | P3 | Both commands now use `work_area()` (`lib.rs:913,962`). Retained: right/bottom-only anchoring; gap forced to 12 px instead of preserving the actual gap (`lib.rs:924,927`); doc comment says 48 px, `NEAR = 64` (`lib.rs:890` vs `916`); `set_size`→`set_position` two observable steps (`lib.rs:907-944`). |
| C-18 persisted values | **FIXED*** | — | Missing key → fallback `main.ts:79` (the R2 regression is cured); finite-check + clamp `main.ts:80-82`; try/catch storage `main.ts:75-85,87-93`. *One seam left: empty-string stored value still coerces `Number("") === 0` → clamps to minimum — tracked as R3-11, P3. |
| C-19 send/interrupt reentrancy | **FIXED*** | — | Send busy flag `main.ts:704-705,730`; clear-only-if-unchanged `main.ts:724`; browser paths check `res.ok` + 10 s timeout `main.ts:715-721,747-753`; interrupt now sets the same guard `main.ts:737-738,760-761` (R2 N-03) and is disabled while sending via `updateComposer` `main.ts:520-521`. *Residual focus eviction of the disabled buttons themselves is R3-04. |
| C-20 optimistic toggles | **PARTIAL** | P3 | On-top awaits, reverts, toasts `main.ts:846-854`; snap sets `aria-checked` only after success `main.ts:909-912`. Still: click-through **off** is fire-and-forget — on failure it toasts but leaves the box unchecked (= desired) while the OS still ignores the cursor `main.ts:862-868`; DEMO/browser on-top returns early leaving the checkbox lying `main.ts:847`; rapid on-top toggles race (failure handler flips the *live* checkbox at `main.ts:851`, not the value it set — see §2 N-table note / R3-13 family); snap failure desyncs roving tabindex (R3-06). |
| C-21 discovery/auth | **PARTIAL** | P3 | `verify()` requires digit-led version `lib.rs:399-402`; env token var removed (password only) `lib.rs:254-256`; same-file pairing `lib.rs:264-299`. Still: a present-but-empty password suppresses the token branch entirely (`lib.rs:76-85`, `else if` at `lib.rs:81` — empty-string password still shadows a valid token); CLI candidate still credential-less `lib.rs:322-327` (acknowledged: can only fail verify against an authenticated service); `parse_registration` still first-match at any depth, including broad keys like `key`/`secret` `lib.rs:140-156`. |
| C-22 unbounded payloads/DOM | **PARTIAL** | P3 | Streaming hard cap now real: `read_limited` enforced during read `lib.rs:537-546`, used by `get_json`/`post_json`/`verify` `lib.rs:395,499,519` (256 KiB verify / 4 MiB API). Residual: session list still unpaginated (`lib.rs:716`, no limit param) and rendered unbounded (`main.ts:489` maps every session to a DOM subtree) — a hostile/broken local service returning 10⁵ sessions still blows up parse + DOM per poll. The memory half of C-22 is fixed; the DOM half is not. |
| C-23 CSS idle cost | **NOT FIXED** | P2 | `backdrop-filter: blur(8px)` on pill and panel (`pill.css:20`, `panel.css:14`); two cat hosts in DOM (`index.html:15,27`) both with injected SVG (`main.ts:63-65`); infinite animations on the visible cat (`cat.css:170-198`), and the hidden pill/panel cat's animations also keep running (the host is `display:none`, so compositors usually skip it — the visible one is the cost). Progress `slide` animation runs whenever `.working` (`panel.css:114`) even though `visibility:hidden` parents still animate. Unmeasured, as in R1/R2. |
| C-24 formatter boundaries | **PARTIAL** | P3 | NaN/negative guards `format.ts:5,17,20`. `999_999 → "1000.0k"` promotion-after-rounding still absent — still codified as expected in `format.test.ts:32-33`; hours still grow unbounded (`format.ts:12`). |
| C-25 session-id encoding | **FIXED** | — | Charset+length validation `lib.rs:551-557`; `urlencode` on prompt/interrupt `lib.rs:848,864` and directory value `lib.rs:776`. |
| C-26 tolerant parsers | **NOT FIXED** | P3 | Unchanged in substance: bare-string active value `{"ses_1":"idle"}` → `"running"` via the `as_str` default `lib.rs:600-604`; float timestamps dropped by `get_i64` (int/u64 only) `lib.rs:634-638`; string-form `model` → `""` `lib.rs:645-650`; trailing-slash directory still falls back to the whole path `lib.rs:655-661` (filter-empty then `unwrap_or(d)`). |
| C-27 three "since" keys | **NOT FIXED** | P3 | Rust sorts `busy.or(updated)` `lib.rs:743-746`; TS elapsed `busy ?? created` `main.ts:302`; browser fallback sorts by `busy` only `main.ts:257`, reads only object-form active maps `main.ts:228-232`, and still treats `parentID: ""` as a parent `main.ts:254` vs Rust's non-empty check `lib.rs:690`. Browser path is dev-only. |
| C-28 snap_corner hygiene | **FIXED** | — | Clean per-corner match, unknown corner is `Err`, work-area basis `lib.rs:962,969-984`. |
| C-29 allocation churn | **NOT FIXED** | P3 | Auth headers + base64 rebuilt per call `lib.rs:71-87`; `data_array` clones whole trees `lib.rs:580-590`; `parse_session` clones `tokens`/`time` subtrees `lib.rs:643-644`. (`get_json` is now one copy — bytes→Value `lib.rs:499,508` — a marginal improvement, not a fix.) |
| C-30 startup geometry race | **PARTIAL** | P3 | Config now matches pill size 168×66 `tauri.conf.json:17-18`, and the window starts `visible: false` `tauri.conf.json:30`. Still: `setup` snaps and shows before the frontend's first resize (`lib.rs:1126-1129` vs `main.ts:935-936` — and the frontend resize waits behind the first `refresh()`), so a persisted scale ≠100 still jumps on launch; snap/show errors still swallowed with `let _ =` (`lib.rs:1108-1111,1126-1128`). |
| C-31 lifecycle leaks | **PARTIAL** | P3 | `listen` unlisten handles still discarded `main.ts:145,151`; intervals never cleared (`main.ts:958`, poll timer handle kept `main.ts:102` but no dispose path — HMR stacking remains, now compounded by R3-01); single-instance callback still silently no-ops when the window doesn't exist yet `lib.rs:1107-1112`. |
| C-32 a11y nits | **PARTIAL** | P3 | Progress covered by reduced-motion (`panel.css:122-127`, plus the tokens blanket `tokens.css:193-198`); expand button `aria-expanded="false"` initially (`index.html:21`); `role="option"` misuse gone (rows are plain buttons now). Still: collapse button ships `aria-expanded="true"` in markup while the panel starts hidden (`index.html:33`; unreachable while hidden, corrected on first toggle `main.ts:681`); `maxlength=8000` UTF-16 units (`index.html:43`) vs Rust `chars().count()` (`lib.rs:835`) unchanged. |
| C-33 observability | **NOT FIXED** | P3 | Zero logging in Rust — grep-verified no `log`/`tracing`/`eprintln!`/`println!` anywhere in `lib.rs`; SSE break reasons still conflated (`lib.rs:1034-1038`), parse drops silent (`lib.rs:1052-1054`), cap clears silent (`lib.rs:1085-1087`); frontend still swallows listen/resize failures (`main.ts:155-157,166-168`). |

**C counts: FIXED 7 (C-01, C-06, C-09, C-18*, C-19*, C-25, C-28) · PARTIAL 20 ·
NOT FIXED 6 (C-13, C-23, C-26, C-27, C-29, C-33).** (R2 was 5/20/7/1-regressed;
the regression C-18 is cured, C-11/C-22 improved within PARTIAL.)

### N-items (R2-new)

| ID | Verdict | Evidence / residual |
|---|---|---|
| N-01 fresh-profile defaults | **FIXED*** | `main.ts:79` null-guard. *Empty-string seam → R3-11. |
| N-02 poll chain dies on rejection | **FIXED*** | `try/finally` reschedule `main.ts:944-950`. *But `restartPoll()` (the other half of the fix) introduces chain-doubling → R3-01. Liveness itself is fixed. |
| N-03 interrupt never sets busy flag | **FIXED** | Sets/clears `sending` `main.ts:738,760`; button disabled via `main.ts:521`. |
| N-04 eager CLI spawn | **FIXED** | Lazy sequence: file → CLI → default-port `lib.rs:463-481`. |
| N-05 discovery clobber | **FIXED** | Single-flight `discovery_lock` held across discovery+verify `lib.rs:443-489`, cache re-checked after acquiring. (The ungenerationed-`invalidate()` cousin is now tracked under C-03.) |
| N-06 CLI timeout orphans child | **FIXED** | `.kill_on_drop(true)` `lib.rs:307`. |
| N-07 body cap after buffering | **FIXED** | `read_limited` streaming cap `lib.rs:537-546`. |
| N-08 selection-cleared label/tabindex | **PARTIAL** | Tabindex half fixed (`normalizeRows`, `main.ts:448-456`); label-overwrite half still broken (`main.ts:645` → `527`). |
| N-09 expand focuses pre-refresh | **PARTIAL** | `.then` added `main.ts:688-697`, but defeated whenever a refresh was already in flight (single-flight early return) → R3-02. Improved in the common case, not fixed. |
| N-10 browser send no timeout | **FIXED** | `AbortSignal.timeout(10_000)` `main.ts:719,751`. |
| N-11 resize unsequenced | **NOT FIXED** | Still no sequence/single-flight; expand bypasses debounce (`main.ts:160-169,683`). |
| N-12 backwards-clock cache | **NOT FIXED** | Wall-clock ageing `lib.rs:90-95,426,438`. |
| N-13 dead progress bar | **FIXED** | No `hidden` attr (`index.html:36`); visibility-driven (`panel.css:101-106`, `main.ts:608,666`). |
| N-14 announce timer stacking | **NOT FIXED** | No stored timer handle; per-call `setTimeout` `main.ts:585-593`. A→B→A can still fire the first A early (the `pendingAnnounce !== text` check at `main.ts:588` passes again once A is re-queued). |

**N counts: FIXED 9 (N-01*, N-03…N-07, N-10, N-13) · PARTIAL 2 (N-08, N-09) ·
NOT FIXED 3 (N-11, N-12, N-14).**

Notes on claimed-fixed items in `round2-fixes.md` not in the C/N tables:
"SSE backoff on headers — Fixed" is accurate modulo the 15 s cap and the
volume-reset caveat (C-11). "Mood done overstay — Fixed" is accurate
(`tickTimers` re-evaluation, `main.ts:558`) at the cost of R3-10.
"Refresh single-flight — Fixed" is accurate as a fetch-coalescer and is
the direct cause of R3-01/R3-02's consumer-side defects. "Quiet countdown
force" and the Esc-cancels-countdown behaviour survive intact
(`main.ts:804-810,871,886`) — subject to R3-08's stale-handle seam.

---

## 3. New findings (R3)

### R3-01 [P2] `restartPoll()` permanently doubles the poll chain whenever a poll is in flight

`main.ts:942-956`. `schedulePoll`'s callback does
`try { await refresh(); } finally { schedulePoll(); }`, and
`restartPoll()` does `clearTimeout(pollTimer); schedulePoll();`.
If `restartPoll` (called from every `setExpanded`, `main.ts:684`) runs
while a poll callback is *awaiting* `refresh()`, the stored `pollTimer`
is the already-fired timer's id — clearing it is a no-op — so
`restartPoll` schedules a new timer (T2), and when the in-flight
callback's `finally` runs it schedules another (T3). T2 and T3 are both
live forever; each of their callbacks schedules exactly one successor,
so the widget now has **two permanent poll chains**, and `pollTimer`
only ever points at the most recent (the others can never be cleared
again). Every future expand/collapse during a slow snapshot adds
another chain. Single-flight `refresh()` caps the actual fetch damage
(extra chains mostly set `refreshPending`), but timers, progress-bar
flicker, and queued reruns multiply without bound across a long session,
and the cadence `restartPoll` was meant to enforce becomes fiction.
Reachable whenever expand/collapse lands during a snapshot (ms healthy,
seconds degraded, against a 3 s/8 s cadence).
*Fix:* generation token — `schedulePoll` captures `const gen = ++pollGen`;
the callback's `finally` reschedules only if `gen === pollGen`;
`restartPoll` bumps `pollGen` before scheduling. (Or store the in-flight
promise and have `restartPoll` defer to it.)

### R3-02 [P2] Expand-focus `.then` is defeated by single-flight coalescing

Traced in §1.2. `refresh()`'s early return (`main.ts:602-605`) makes
`setExpanded`'s `.then` fire next-microtask when any refresh was in
flight, focusing stale/empty-list targets — including a `disabled`
textarea whose `focus()` no-ops (`main.ts:695`) with no `emptyEl`
fallback — and the subsequent render has no focus-healing for
body/textarea focus (`main.ts:485-494` only restores *button* focus).
Keyboard users expanding during a poll/SSE refresh land on `<body>`
inside an open panel.
*Fix:* `refresh()` should return a promise that settles after the
pending rerun completes (chain callers onto the rerun), and the focus
fallback chain should be row → emptyEl → input (never a disabled input).

### R3-03 [P3] Toast repeat-throttle skips role/class re-application

Traced in §1.1. Early return at `main.ts:355-359` refreshes the timer
(with the new call's error duration) but not the `error` class or `role`
(`main.ts:361-363`). Unreachable with today's 12 call sites (no string
is used with both flags), so P3 — but it is a trapdoor in a shared
helper: the first future same-string info/error pair silently ships the
wrong urgency and styling. Also: the successful click-through path
leaves the "turns on in 1s" text visible for up to ~3 s after engagement
(`main.ts:884-887` sends no closing toast). *Fix:* include `isError` in
the repeat key (or apply class/role unconditionally before the return).

### R3-04 [P3] Focus-eviction handling is input-only; hidden-panel and button paths unguarded

Traced in §1.3. `updateComposer`'s rescue branch (`main.ts:522-526`)
has no visibility/`expanded` guard and is safe only via Chromium's
focus-eviction from `display:none`. The symmetric hole in the same
function: `sendBtn.disabled`/`interruptBtn.disabled`
(`main.ts:520-521`) disable buttons that may hold focus (mouse click
focuses buttons in Chromium; keyboard activation certainly leaves focus
on Stop). Disabling a focused button evicts focus to `<body>`, and
nothing restores it in the `finally` re-enable (`main.ts:729-732,
759-762`) — so *every* keyboard-driven Stop, and every mouse-clicked
Send, strands keyboard focus after the operation the QA pass was
protecting. *Fix:* same treatment as the textarea — move focus
deliberately before disabling a focused button, or don't disable the
focused button (guard re-entry in the handler instead, as §1.3's
comment already does for the textarea).

### R3-05 [P3] Focused-row `aria-label` freezes indefinitely

Traced in §1.5 (`main.ts:387`). Visual state keeps updating; the spoken
label does not, including running→idle flips, for as long as the row
holds focus. *Fix:* still update the label on state/title change, skip
only the elapsed-seconds churn.

### R3-06 [P3] Snap radiogroup: focus moves before outcome; failure desyncs roving tabindex

Traced in §1.4. Focus-first is fine; the defect is that invoke failure
(`main.ts:904-907`) leaves focus on a `tabIndex="-1"` button while
`tabIndex="0"` stays on the still-checked button, and concurrent rapid
arrow presses settle `aria-checked` in completion order, not press
order (`main.ts:899-913,916-929`). *Fix:* on failure, restore
`tabIndex="0"` to the focused button (or move focus back); sequence or
last-press-wins the async handler.

### R3-07 [P3] Pill Space activates on any Space keyup, armed or not

Traced in §1.6 (`main.ts:826-831`). No keydown-armed flag, so a keyup
that lands after focus arrives mid-press expands the panel. Native
button parity needs the flag (set on keydown, cleared on blur/keyup).

### R3-08 [P3] Unchecking click-through leaves a stale countdown handle; next Esc is swallowed

`main.ts:860-868`: the `change` handler clears the interval
(`main.ts:861`) but never resets `clickThroughTimer = undefined` on the
uncheck path (the Esc path does, `main.ts:806`; the fire path does,
`main.ts:876`). The Esc handler therefore still sees
`clickThroughTimer !== undefined` (`main.ts:804`) on the *next* Esc
press: it clears a dead interval, unchecks an already-unchecked box,
toasts "Click-through cancelled." — and returns without collapsing
(`main.ts:808-810`). Exactly one Esc press is eaten after every
uncheck-during-countdown. *Fix:* set the handle to `undefined` wherever
the interval is cleared in the `change` handler.

### R3-09 [P3] Self-referential scrollbar custom properties are guaranteed-invalid

Redesign-split defect: `tokens.css:72-73` defines
`--scroll-thumb: var(--scroll-thumb)` and
`--scroll-thumb-hover: var(--scroll-thumb-hover)` — cyclic custom
properties, which become guaranteed-invalid at computed-value time.
Consequently `scrollbar-color: var(--scroll-thumb) transparent`
(`tokens.css:179`) and the WebKit thumb backgrounds (`tokens.css:184,
188`) are all invalid: in Chromium/WebView2 the session-list thumb
renders with the initial (transparent) background and the standard
property falls back to `auto` — i.e. the custom scrollbar styling the
file describes (`tokens.css:172-189`) does not exist, and an overflowing
list shows an invisible scrollbar. grep-verified: these are the only
definitions of either variable anywhere. *Fix:* give them real values
(e.g. the paper-dim rgba the header comment at `tokens.css:173-176`
describes).

### R3-10 [P3] `tickTimers` now rewrites cat DOM attributes twice a second

`main.ts:554-578` runs every 500 ms and unconditionally calls
`setCat(catStateFor(snapshot))` (`main.ts:558`), which does
`querySelectorAll(".cat-host")`, two `setAttribute("data-state", …)`
writes, and a `$("#pill-button")` lookup + `aria-label` rewrite
(`main.ts:323-337`) — every tick, even when nothing changed (the very
churn the change-guards at `main.ts:571,576` were added to avoid for
text). This is the accepted cost of the R2 mood-expiry fix; left as-is
it is cheap but pointless, and rewriting the pill button's `aria-label`
2×/s while it holds focus is exactly the churn R3-05 exists to prevent
on rows. *Fix:* cache the last `CatState` (+ label inputs) in `setCat`
and skip writes when unchanged.

### R3-11 [P3] Empty-string stored preference still clamps to the minimum

Residual seam of the N-01 fix: `main.ts:76-82` guards `stored == null`
but not `stored === ""`, and `Number("") === 0` is finite, so an empty
stored value (interop debris from other versions/tools writing the key)
still yields the 60 %-class minimum behaviour (now scale 70 / opacity
78 floors, `main.ts:99-100`) instead of the 100 fallback. *Fix:* treat
`""` (after trim) as missing.

### R3-12 [P3] On-top toggle failure flips the live checkbox, not the attempted value

`main.ts:846-854`: on failure, `ontopCheck.checked = !ontopCheck.checked`
(`main.ts:851`) reads whatever the box shows *now*. A second toggle
during the first invoke's flight means the first failure flips the
second toggle's state, leaving the box inverted relative to both the OS
setting and the user's last action. Same unsequenced-toggle family as
C-20's residue. *Fix:* capture the attempted value and restore exactly
that on failure (and/or ignore `change` while an invoke is in flight).

### R3-13 [P3] `void refresh()` call sites still surface unhandled rejections

`fetchSnapshot` buries transport errors (`main.ts:279-283`), but the
render tail of `refresh()` (the `$()` lookups, `renderSessions`,
`setCat`) can still throw, and the fire-and-forget callers —
SSE debounce (`main.ts:148`), send/interrupt completion
(`main.ts:726,756`), and the expand `.then` (`main.ts:688`, no rejection
arm, so focus is also silently skipped on failure) — never catch. Poll
liveness is safe (R3-01's `try/catch`, `main.ts:944-948`) and
`refreshInFlight` resets in `finally` (`main.ts:667`), so nothing wedges;
the cost is console unhandledrejections and a skipped focus move.
*Fix:* `.catch(() => {})` (or a logging toast) at those sites; give the
expand path an explicit rejection arm that still attempts focus.

---

## 4. Performance notes (touched code only)

- **Cargo release profile** (`Cargo.toml:26-32`): `opt-level = 2`,
  `codegen-units = 16`, `strip = true`, no LTO — as documented in-file
  (link-time OOM on this machine). For a WebView widget whose hot paths
  are HTTP waits and DOM work, the opt-2/no-LTO cost is negligible; no
  finding. There is no `debug = true` or overflow-checks surprise.
- **CSS split** (`styles.css:4-8` aggregator → five files): cascade is
  file-ordered, no `@import` chains inside sections; the one concrete
  defect found is R3-09. `backdrop-filter`/animation costs are C-23,
  unchanged by the split. Two cat hosts (`index.html:15,27`) still both
  carry full SVG (`main.ts:63-65`); the hidden one is `display:none` so
  its animations don't paint, but the visible cat's perpetual
  transform/opacity animation (`cat.css:170-198`) is the standing idle
  item, unmeasured.
- **cat-v2.svg**: class contract vs `cat.css` is complete (QA-verified,
  re-spot-checked: state visibility `cat.css:95-123`, paint
  `cat.css:15-91`); `.toe { display:none }` (`cat.css:78`) makes the
  offline stroke override (`cat.css:162`) dead paint — cosmetic, known.
  `setCat` rewrites both hosts' `aria-label`s every tick — see R3-10.
- **Poll arithmetic**: expanded 3 s / collapsed 8 s cadence, each poll
  ≤8 HTTP requests against loopback. With R3-01's chain-doubling, the
  effective timer count (and queued-rerun rate) grows monotonically —
  the only unbounded *growth* item in this report, hence its P2.
- The `refreshSeq` guard (`main.ts:607,612`) is now dead code in
  effect: single-flight means no second run can bump the sequence
  while a first is in flight, so `seq !== refreshSeq` cannot fire.
  Harmless belt-and-braces; noted so nobody "fixes" a future race by
  relying on it.

---

## 5. Verdict table

| Set | FIXED | PARTIAL | NOT FIXED | REGRESSED |
|---|---|---|---|---|
| C-01…C-33 | 7 | 20 | 6 | 0 |
| N-01…N-14 | 9 | 2 | 3 | 0 |
| **R2 carry-over total (47)** | **16** | **22** | **9** | **0** |

| Severity (open items incl. residuals) | Count |
|---|---|
| P0 | 0 |
| P1 | 0 |
| P2 | 8 — C-02 (consumer-side), C-03, C-08, C-11, C-12, C-23 + R3-01, R3-02 |
| P3 | remainder of the partials/not-fixed above + R3-03…R3-13 (11) |

New findings R3: **P0 0 · P1 0 · P2 2 (R3-01, R3-02) · P3 11 (R3-03…R3-13).**

## Ship verdict

**NOT SHIP — hold for R3-01 and R3-02.** They are the only open items
that (a) grow without bound in a long-lived session (poll chains) or
(b) defeat a fix this release advertises (focus-after-refresh) on a
normal keyboard path, and both fixes are small and localised
(poll-generation token; refresh promise that resolves after the queued
rerun, with an `emptyEl` fallback). No P0/P1 exists, the R1→R2→R3 arc
genuinely closed the data-loss/crash class (7 of 33 C-items cleanly
fixed, the C-18 regression cured, discovery/SSE/body-cap all real), and
everything else — the C-11/C-12/C-23 partials, the P3 parser/formatter/
observability tail, and R3-03…R3-13 — is honestly-rateable debt that
can ship under a tracked list. Fix those two, re-run `tsc` + `vitest`,
and this closes cleanly as a ship.
