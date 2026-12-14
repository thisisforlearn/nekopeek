# Forest Ink — Accessibility re-audit (QA)

Scope audited in current code: `index.html`, `src/main.ts`, `src/styles.css`,
`src/styles/{tokens,pill,panel,composer,cat}.css` (plus `src/cat-v2.svg`,
`src/format.ts` where they carry the a11y contract). Baselines:
`docs/research/ux-a11y.md` (spec) and `docs/audits/round2-ux.md` (R2 findings).
R2 verdicts below are evidence from the shipped code, not fix-log claims.
Contrast ratios were recomputed; worst case is panel `--forest-900 #101E14` at
alpha 0.78 over pure white = rgb(69,80,72). At that blend: `--paper` 7.13:1,
`--paper-dim` 5.47:1, `--sage` 5.41:1, `--clay-text` 5.11:1. `--paper-on-clay`
on solid `--clay` (badge) 4.88:1. All pass AA for their text roles.

Severity key: P0 = trap / unreachable / data-loss-equivalent. P1 = focus lost,
state not perceivable, or SR contract broken in a primary flow. P2 = degraded
but recoverable. P3 = polish / edge-case.

---

## 1. Round-2 items — verified in current code

### 1. Esc-cancels-countdown — FIXED (in-widget)
`src/main.ts:753-763`: document-level Escape checks `clickThroughTimer !== undefined` first, clears the interval, unchecks the box, toasts (forced), and returns without collapsing. This works even if the panel was collapsed mid-countdown, because the handler is document-level and the timer survives collapse. Residual: only if keyboard focus has already left the widget entirely (point of the mode) can Esc not reach it; the toast feedback path is still wrong per-second (see F-04).

### 2. Opacity contrast floor — FIXED (AA), spec floor number not adopted
`index.html:57` min=78; clamp `src/main.ts:99-100`; direct mapping alpha = opacity `src/main.ts:127-133` (100% is now truly opaque, fixing the old lying mapping). Recomputed at 78% over white (above): dim text 5.47:1 passes AA normal text, where the old R2 palette at 70% was 3.41:1. Interior fills carrying dim text are solid (`--forest-raised`, `--surface-selected`, `--sunken`), so they hold at every slider position. The spec's 88% floor (`ux-a11y.md:89,227`) is not used, but the Forest Ink palette meets AA at 78% by computation — deviation is numeric-pass, not a fail. Persisted values below 78 are clamped up on load. Exception: outer border, F-07.

### 3. Pill no-drag / focus — PARTIAL
No-drag: FIXED. `src/styles/pill.css:28-31` gives `#pill-button, #expand-btn { -webkit-app-region: no-drag }`, and `.cat-host` is `pointer-events:none` (`pill.css:38`), so the drag-region miss from R2-02 is closed. Focus ring: FIXED, inset ring at `pill.css:51-54`. Still partial: (a) primary control is a `<div role="button" tabindex="0">` (`index.html:16`), not a native button; Space fires on `keydown` (`src/main.ts:769-774`) so holding Space auto-repeats expand calls; (b) two Tab stops expand the same thing — pill-button (`index.html:16`) and expand chevron (`index.html:21`); (c) `aria-expanded` lives on the chevron (`index.html:21`, set `src/main.ts:640`), which is inside `#pill` and therefore hidden exactly when expanded — the pill-button itself carries no `aria-expanded`/`aria-controls` in either state (expanded state sits on collapse-btn, `src/main.ts:641`); (d) `#pill-count` is not `aria-hidden` (`index.html:17`; only the timer is, `index.html:18`), so browse mode reads loose "N running" text inside the button whose `aria-label` already says it.

### 4. Roving tabindex after selection-end — FIXED
`normalizeRows()` (`src/main.ts:421-429`) parks `tabindex=0` on the first row when `selectedId == null`, and is called at the end of every `renderSessions()` (`src/main.ts:469`). Selection-clear on session end (`src/main.ts:606-613`) therefore no longer strands the list with zero Tab stops (R2-04 closed for the list-present case). Caveat carried into F-08: arrow-key handler still indexes from `selectedId`, not `document.activeElement` (`src/main.ts:736`).

### 5. Focus restore on empty — PARTIAL
List-focus case FIXED: `renderSessions` captures `hadListFocus`, and after `replaceChildren()` parks focus on `#empty-state` (`src/main.ts:434-447`); the element is now `tabindex="-1"` (`index.html:39`) with a ring (`src/styles/panel.css:291-294`). Two holes remain: (a) `tabindex="-1"` is programmatic-only — spec §5.1 wants the empty container to be the Tab stop in place of the listbox, but a keyboard user tabbing an empty panel skips from collapse to the sliders and cannot Tab onto the message at all; (b) if focus was in the textarea (not the list) when the list empties, `hadListFocus` is false and nothing restores focus — see F-02. Expand-to-empty focus is also still broken, F-01.

### 6. Aria-label churn guard — PARTIAL
Composer textarea label: FIXED — guarded write at `src/main.ts:495` (`if (getAttribute !== label) setAttribute`). Rows: NOT fixed — `fillRow` unconditionally rewrites the focused row's `aria-label` on every poll (`src/main.ts:366`), and the label embeds `fmtElapsed` (`src/main.ts:358`), so it changes under the reader every poll (also F-03). Pill/cat labels are rewritten unguarded every 500 ms tick (`tickTimers` calls `setCat` unconditionally, `src/main.ts:517-521`; `setCat` writes both svg and button labels, `src/main.ts:323-335`) — same-value writes, low harm, but no guard. `updateComposer` still writes `disabled` and target text unguarded every poll (`src/main.ts:488-491`); same-value writes are mostly inert, the transitions are F-02.

### 7. Quiet / announce interplay — PARTIAL
Leak FIXED: the scheduled-announce callback re-checks quiet (`src/main.ts:551`) and checking "Cat only" clears `pendingAnnounce` (`src/main.ts:833-836`), so a pre-quiet scheduled message no longer fires. Drop-instead-of-queue NOT fixed: `announce()` returns immediately while quiet (`src/main.ts:546`) and discards the message; unchecking quiet (`src/main.ts:833-838`) emits no summary, so suppressed events are silently lost — the inverse-queue behaviour R2-07 described is now one-directional (safe, but lossy). "Cat only" also remains a footer checkbox that collapses to the pill (`src/main.ts:836`), not the spec's 36px cat-only DND state, and manual expand stays available while it is checked.

### 8. Snap radiogroup — PARTIAL
Semantics landed: `role="radiogroup"` + `role="radio"` + `aria-checked` + sentence labels (`index.html:62-67`), click updates checked state and failure leaves it unchanged (`src/main.ts:840-854`). Keyboard pattern NOT implemented: all five buttons remain Tab stops (no `tabIndex` management anywhere for snap), and there is no arrow-key handler for the group — the APG pattern (arrows move-and-check, one Tab stop) is absent. `top-center` still replaces the spec's `Float` option (`index.html:64`), so "don't snap" does not exist. Choice is not persisted and initial `aria-checked` is hardcoded top-right (`index.html:65`); snap height 28px (`src/styles/composer.css:182-183`) does meet the spec floor.

### 9. Target sizes — PARTIAL
Fixed-px panel controls now hold floors independent of scale (the redesign's real win): rows `min-height:59px` (`panel.css:148`), header buttons 32×32 (`panel.css:70-71`), textarea 58px, Send/Stop 32px (`composer.css:78,101`), range height 28px (`tokens.css:139`), checkbox label rows `min-height:28px` (`composer.css:156`), snap 28×28 (`composer.css:183`). Failures: the pill cluster is rem-based and shrinks with the root font — expand button 1.75rem = 28px at 100% but 19.6px at 70% scale (`pill.css:86-87`, root scale `src/main.ts:117`), below the WCAG 2.5.8 24px minimum; checkbox *visual* box is 14×14px (`composer.css:167-168`) — the 28px label row is the hit area, so this passes target-size rules but the box itself is small to see. Mixed verdict: panel FIXED, pill NOT.

### 10. Reduced motion — FIXED (all four sub-items)
- Progress: parent hidden by `visibility` unless `.working` (`panel.css:101-106`); under reduce the span is static full-width (`panel.css:122-127`). R2-09's permanent-bar bug is gone.
- zzz: `cat.css:257-261` kills animation and renders static `z` letters at opacity .8 for idle.
- Toast entrance: `composer.css:249-253` `animation:none` under reduce (would otherwise be `toast-in`, `composer.css:230,237-247`).
- Badge pop: `pill.css:147-151` `animation:none` under reduce (would otherwise be `badgepop`, `pill.css:137,143-146`).
Plus the blanket kill in `tokens.css:171-175`. Note the cargo-cult win: several `@media (prefers-reduced-motion: no-preference)` gates (`panel.css:201`, `composer.css:130`) are now redundant but harmless.

### 11. Live region placement / throttling — PARTIAL
Placement FIXED: `#live-region` sits outside both pill and panel, always in the tree (`index.html:11`), `aria-live="polite" aria-atomic="true"`. Throttled announcer works as far as it goes: 5s floor, latest-wins coalescing, exact-duplicate suppression (`src/main.ts:543-557`). Still partial: (a) `#toast` is a second `role="status"` live region (`index.html:73`) that races it — every countdown second re-announces through the toast (`src/main.ts:814,829`); (b) messages are counts only ("N sessions running" / "OpenCode is offline" / "N waiting", `src/main.ts:618-624`) — no per-session started/finished semantics, no distinct "restored", and first load announces unsolicited (`lastAnnounceAt = 0`, `src/main.ts:105`); (c) errors go out polite via the toast, not `role="alert"` (F-04).

### 12. Row aria-labels — PARTIAL
Sentence labels exist (`src/main.ts:355-361`) and the dot is `aria-hidden` (`src/main.ts:403`). Against spec §6.1/§6.2: elapsed is `mm:ss`/`h:mm:ss` (`src/format.ts:4-12`) — heard as "4 colon 07", not a spoken duration; idle tokens are the abbreviation (`fmtTokens`, `src/format.ts:16-20`, e.g. "4.2k output tokens") instead of the exact integer; state word is binary running/idle from `is_running` (`src/main.ts:356`) — `state_type` is ignored, so a permission-waiting row announces as plain "running"; and the visible title/meta/elapsed spans inside the button are NOT `aria-hidden` (built `src/main.ts:396-409`, only the dot is hidden) while `tickTimers` rewrites the elapsed span every 500ms (`src/main.ts:535-540`) — browse-mode text contradicts the stale label. `aria-current="false"` on every unselected row (`src/main.ts:364,478`) is valid but verbose; spec pattern omits it.

### 13. Cat text equivalents per state — PARTIAL
Per-state sentences exist for all five states (`MOOD_LABEL`, `src/main.ts:315-321`) and are written to both svg labels (`src/main.ts:327`) and the pill-button label with running count (`src/main.ts:331-334`). Sighted equivalents: pill count/timer (`src/main.ts:498-515`), panel status sentence including the waiting clause (`src/main.ts:596-598`). Gaps: both cats are `role="img"` with identical labels (`src/cat-v2.svg:1`, set `src/main.ts:327`) — in the pill, browse mode hears the mood sentence twice (image, then button); the spec's clean option (`aria-hidden` svg, text carries state) was again half-taken. The permission *count* is not in the pill-button label (mood word only, `src/main.ts:333`) — it exists only in the panel status text and the badge's hover `title` (`src/main.ts:511`). `done` has no sighted word anywhere (happy-cat only; pill reads "0 running").

---

## 2. Focus-ring inventory (every control)

Headline: **no control is missing `:focus-visible`.** One global rule covers `button, textarea, input, [tabindex]` (`src/styles/tokens.css:125-131`, 2px sage, offset 2; sage-on-panel@78% = 5.41:1, passes 3:1). Per-control:

| Control | Rule | Visible? |
|---|---|---|
| Expand chevron | explicit `pill.css:112-115` + global | Yes. 6px pill pad at 100% fits offset2+2px ring; at 70% scale pad is 4.2px vs 4px needed — fits by 0.2px, rounding-risk only (P3). |
| Pill-button (div) | explicit inset `pill.css:51-54` | Yes, draws inward, never clipped. |
| Session rows | explicit `panel.css:185-199` | **Partially clipped — F-05.** |
| Refresh | global only (no explicit rule; `panel.css:68-90` is hover only) | Yes, 12px panel pad absorbs ring. |
| Collapse | global only | Yes, same. |
| Textarea | explicit `composer.css:42-46` (ring + sage border) | Yes. |
| Send | explicit paper ring `composer.css:125-128` | Visible on panel (paper-on-panel 7.13:1) but inner edge paper-on-sage-fill is 1.32:1; dir-3 §8's dual-ring design was not implemented — F-09 (P3). |
| Stop (interrupt) | global button rule | Yes. |
| Size/Opacity ranges | global `input:focus-visible` (`tokens.css:127`) | Yes, ring around 76×28 box; native thumb + `accent-color` sage. |
| Checkboxes (on-top, click-through, quiet) | global `input:focus-visible` | Yes, ring around the 14px box. |
| Snap buttons (×5) | global button rule | Yes; checked state (sage border/fill) + focus ring remain distinguishable. |
| Empty-state | explicit `panel.css:291-294` | Yes when programmatically focused; unreachable by Tab — §1.5(a). |

Caveat applying to all script-driven focus (`row.focus()`, `emptyEl.focus()`): `:focus-visible` heuristics may suppress the ring after mouse-initiated expansion. That is correct browser behaviour, not a defect.

## 3. New / remaining findings

### F-01 [P1] Expand still races refresh and focuses the wrong row
`setExpanded` fires `void refresh()` then synchronously focuses the *first* `.session-item` or the textarea (`src/main.ts:644-648`). While collapsed, rendering is skipped (`src/main.ts:615-616`), so first-ever expand focuses a possibly-disabled textarea (no-op → focus to body) and nothing re-moves focus when the list lands; subsequent expands focus row 1 instead of the selected row. Fix: await the refresh/render, then focus `[aria-current="true"]` row, else `#empty-state` (programmatic), never a disabled textarea.

### F-02 [P1] Disabling the focused composer still evicts focus to body
`updateComposer` sets `inputEl.disabled` from sending/selection/online state (`src/main.ts:487-490`); `sendMessage` sets `sending=true` and calls it while the caret is in the textarea (`src/main.ts:656-659`), and re-enable on completion never restores focus (`src/main.ts:680-683`). Same path on session-end and offline-drop, and on the Stop button during interrupt (`src/main.ts:689-690`). Draft text survives; the user's place does not. Fix: use `readOnly` + `aria-disabled` during send instead of `disabled`, or explicitly restore focus to textarea/list after the transition; also guard the `disabled` writes so unchanged polls don't touch the focused element. Related loss: the "Previous session ended" explanation (`src/main.ts:608`) is immediately clobbered by `updateComposer`'s "Select a session" (`src/main.ts:491`) in the same refresh.

### F-03 [P1] Focused-row label churn + unhidden ticking spans (R2-08, still open)
`fillRow` rewrites `aria-label` every poll (`src/main.ts:366,456`) with a ticking `mm:ss` inside; `tickTimers` rewrites the visible elapsed span every 500ms (`src/main.ts:539`) and that span (plus title/meta) is not `aria-hidden`. Fix: compute row labels on focus/selection change only (guard the `setAttribute`), and mark title/meta/elapsed spans `aria-hidden="true"` so the label is the single source.

### F-04 [P1] Toast is still a second, unthrottled live region — and errors are polite
`#toast` has `role="status"` (`index.html:73`); the countdown re-toasts every second (`src/main.ts:814,829`), spec says announce once at start. Errors use the same polite toast, not `role="alert"` (`src/main.ts:679,709`); text is set and unhidden in the same tick (`src/main.ts:343-345`); there are no Retry/Dismiss buttons; the flat 4s/8s timer has no hover/focus hold (`src/main.ts:347`); it lives outside `#panel`, so collapsing leaves it painted over the pill (`setExpanded` never hides it, `src/main.ts:635-652`). After successful activation the last countdown toast ("turns on in 1s") simply hides — no "Click-through on" confirmation ever appears. Fix: route info through `announce()`; give errors `role="alert"` once; announce countdown start once; hide on collapse; add a Dismiss button (and Retry for send errors).

### F-05 [P2] Row focus ring is clipped by the scrollport — padding math is off by the offset
Rows use `outline-offset:2px` + 2px outline (`panel.css:188-189`), i.e. the ring occupies 2–4px *outside* the row border box. `.session-list` padding is only 2px (`panel.css:136`) inside an `overflow-y:auto` container (`panel.css:140`), so the ring's left/right edges (and the first/last row's outer edge) fall outside the padding box and are clipped — the ring renders only on the inner horizontal edges. Dir-3 §8 intended the 2px padding to protect the ring but forgot the offset. Fix: list padding ≥4px (preferably 6px) or `outline-offset:0` on rows.

### F-06 [P2] Permission badge: not `aria-hidden`, count missing from pill label (but pointer-events is fine)
`#pill-badge` (`index.html:20`) has **no** `aria-hidden` — dir-3 §9.9 requires badge `aria-hidden="true"` with the number backed by status text. Its meaning is a hover-only `title` on a non-focusable div (`src/main.ts:510-511`), unreachable by keyboard/SR. The panel status text *does* carry the count (`src/main.ts:598`) and the throttled announcer speaks it (`src/main.ts:622`), but the collapsed pill-button label carries only the mood word ("Waiting for your permission."), not the number (`src/main.ts:331-334`). `pointer-events:none` (`pill.css:134`) is OK and correct: the badge is non-interactive, clicks pass through to the pill/expand beneath (it visually overlaps the chevron's top corner, P3 cosmetic). Fix: `aria-hidden="true"` on the badge + append "N waiting for permission." to the pill-button label when N>0.

### F-07 [P2] Essential outer border fails 1.4.11 on both sides
`--edge` is paper at 0.22 alpha (`tokens.css:36`), used as the 1px outer border (`pill.css:17`, `panel.css:11`). Recomputed: ≈1.70:1 against the panel at 78%-over-white, ≈1.04:1 against a white app behind the widget. The widget's boundary — its only affordance over arbitrary app content — does not meet the 3:1 non-text bar against adjacent colours on either side. (Dir-3 §2 documents the badge-fill exception; the outer border is not in its table.) Fix: an opacity-independent solid border token verified ≥3:1 against both the 78%-blended panel and pure white.

### F-08 [P2] List keyboard model still indexes from selection, and spec keys are missing
Arrow handler derives index from `selectedId`, not the focused row (`src/main.ts:736`): after F-01 lands focus on row 1 while selection is row 3, ArrowDown jumps relative to row 3. Still missing vs spec §5.2: PageUp/PageDown, type-ahead, Enter/Space/→ from list to composer (row Enter currently re-clicks → `selectSession(id,false)`, `src/main.ts:394`), `Ctrl+↑` composer→list, `Alt+↓` expand from pill. The `<ol aria-label>` even promises arrow keys (`index.html:38`) that behave selection-relative. Fix: index from `document.activeElement`; add Page keys (3 visible rows) and type-ahead buffer; wire Enter on a row to focus the composer.

### F-09 [P3] Send-button focus ring: paper-on-sage inner edge is 1.32:1
`composer.css:125-128` draws a paper ring at offset 2 around the sage-filled Send. The outer edge (paper on panel, 7.13:1) reads fine; the inner edge against the button's own fill is 1.32:1. Dir-3 §8 specified a dual ring (sage outline on panel + inset `--sage-ink` shadow, 10.94:1 on the fill). Implement that instead of the paper ring.

### F-10 [P2] At 70% scale, pill text falls below the 11px floor — clamp covers the panel, not the pill
Root font scales to 11.2px at 70% (`src/main.ts:117`). Floors present (clamp 11px) on: panel status (`panel.css:58`), row meta ×2 (`panel.css:235,241`), composer hint/target (`composer.css:50,70`), controls + hint (`composer.css:146,207`) — those hold at 11px. Missing on the rem-based pill cluster: pill count 0.875rem → 9.8px (`pill.css:57`), pill timer 0.75rem → 8.4px (`pill.css:68`), badge digit 0.6875rem → 7.7px (`pill.css:129`). Spec §2.2: nothing below 11px. Fix: `clamp(11px, …, …)` on those three, same pattern as the panel selectors.

### F-11 [P2] Sliders: no `aria-valuetext`, no visible readout, 76px travel
Labels are "Widget size percent" / "Widget opacity percent" via `aria-label` (`index.html:54,57`), overriding the wrapping `<label>` text — SR hears a noun-phrase where a value belongs; there is no visual numeric readout either, and no `step` attribute (91 distinct size values across 76px of travel, `composer.css:161`). Native range % announcement partially covers SR users; sighted users get no number. Fix: `aria-valuetext="{n} percent"` (+ `step="5"`/`"2"` per spec), drop the competing `aria-label`s so wrapping labels name the controls, add a small readout.

### F-12 [P3] Colour-alone check: dot passes technically, fails at a glance
Running vs idle in a row is NOT dot-colour alone: the right column changes form (live elapsed in paper/600, `panel.css:274-277`, vs "N out" tokens in dim, `src/main.ts:383`) and the aria-label names the state (`src/main.ts:356`), satisfying 1.4.1. But the dot glyph is identical in both states (same circle, `panel.css:247-259`) and the form-change cue is easy to miss peripherally; worse, a permission-waiting row is visually and verbally "running" (F-03/§1.12) — waiting is carried only by the global badge/status. Sufficiency verdict: adequate for running/idle, inadequate for waiting. Fix (cheap): shape-coded dot (ring vs filled) and a visible "waiting" marker when `state_type` indicates it.

### F-13 [P3] Panel status line truncates the waiting clause for sighted users
Status is one nowrap ellipsis line (`panel.css:62-64`) holding "v1.4, 3 running, 12 total. 2 waiting for permission." (`src/main.ts:596-598`) in a ~204px title block — the highest-urgency clause is the part that ellipsizes. SR users get the full text node; sighted low-vision users lose exactly the waiting count. Fix: allow two lines, or lead with the waiting clause when N>0.

### F-14 [P3] Residual cluster
- Hover styles are unconditional — no `@media (hover:hover)` anywhere (`tokens.css:112`, `panel.css:158`, `pill.css:104`); sticky hover on touch (low impact on a mouse-driven Windows widget).
- Composer hint (`index.html:44`) is not wired via `aria-describedby`; it reaches SR users only because it's baked into the textarea's `aria-label` when a session is selected (`src/main.ts:493`) and vanishes from the label when none is (`src/main.ts:494`). Placeholder never changes to "No session selected" — static "Message the selected session" (`index.html:43`). The sr-only `<label for>` (`index.html:42`) is dead markup once `aria-label` wins.
- "Sending…" is written to the Send button then immediately disabled (`src/main.ts:658-659,489`); no `aria-busy` anywhere. Covered by the F-02 fix direction.
- Cat `zzz` letters: sage `#B7D99A` on fur `#E9DFC0` = 1.18:1 (`cat.css:85` on `cat.css:16`) — decorative, and closed-eye arcs carry idle, but the one flying cue is near-invisible against the fur.
- Snap glyphs ⤢⤒⤡⤣⤤ (`index.html:63-67`) remain font-dependent (tofu risk for sighted users; SR covered by labels), and `title` duplicates each `aria-label`.
- Pill count text not `aria-hidden` (§1.3d); badge overlaps the chevron corner visually (`pill.css:118-137` vs `pill.css:84-103`) though clicks pass through.

---

## 4. Verdict table

### Round-2 verification (13 items named for this re-audit)

| # | Item | Verdict | Evidence |
|---|---|---|---|
| 1 | Esc cancels countdown | FIXED | `src/main.ts:753-763` |
| 2 | Opacity contrast floor | FIXED* | `index.html:57`; `src/main.ts:99-100,127-133`; dim 5.47:1 @78%/white (*outer border excepted, F-07) |
| 3 | Pill no-drag / focus | PARTIAL | `pill.css:28-31,51-54` fixed; div-button, Space-keydown, dual stops, `aria-expanded` owner, count not hidden (`index.html:16-21`) |
| 4 | Roving tabindex after selection-end | FIXED | `src/main.ts:421-429,469` |
| 5 | Focus restore on empty | PARTIAL | `src/main.ts:434-447` + `index.html:39`; not a Tab stop, composer case unhandled (F-01/F-02) |
| 6 | Aria-label churn guard | PARTIAL | textarea guarded `src/main.ts:495`; rows unguarded `src/main.ts:366` (F-03) |
| 7 | Quiet/announce interplay | PARTIAL | leak fixed `src/main.ts:551,835`; drop-not-queue, no exit summary `src/main.ts:546,833-838` |
| 8 | Snap radiogroup | PARTIAL | semantics `index.html:62-67`; no roving tabindex/arrows, no Float, no persistence |
| 9 | Target sizes | PARTIAL | panel fixed-px floors hold; pill rem cluster shrinks to 19.6px @70% (`pill.css:86-87`) |
| 10 | Reduced motion: progress/zzz/toast/badge | FIXED | `panel.css:122-127`; `cat.css:257-261`; `composer.css:249-253`; `pill.css:147-151` |
| 11 | Live region placement/throttling | PARTIAL | placement `index.html:11` + throttle `src/main.ts:543-557`; toast second region `index.html:73` (F-04) |
| 12 | Row aria-labels | PARTIAL | `src/main.ts:355-361`; spoken duration/exact tokens/waiting state still absent |
| 13 | Cat text equivalents per state | PARTIAL | `src/main.ts:315-335,596-598`; duplicate `role="img"` (`src/cat-v2.svg:1`), pill count missing (F-06) |

**Counts: FIXED 3 (+1 with asterisk) · PARTIAL 9 · NOT FIXED 0.** Every R2 mechanism now exists; almost every one is missing its second half.

### New / remaining findings by severity

| Severity | Count | IDs |
|---|---|---|
| P0 | 0 | — (Esc trap is closed in-widget; post-activation hotkey lives outside the audited web files and was not verifiable here) |
| P1 | 4 | F-01 expand focus race · F-02 composer disable eviction · F-03 row label churn · F-04 toast live-region/error routing |
| P2 | 6 | F-05 row ring clipping · F-06 badge/count · F-07 outer border · F-08 list keyboard indexing/keys · F-10 70%-scale pill text · F-11 slider valuetext/readout |
| P3 | 4 | F-09 send ring · F-12 dot/waiting glanceability · F-13 status truncation · F-14 residual cluster |

**Bottom line:** The redesign closes the R2 P0 (Esc springs the click-through trap) and the reduced-motion regressions outright, and the opacity floor passes AA by recomputation rather than by spec number. What remains is a P1 focus-discipline problem, not a missing-mechanism problem: focus is still moved against pre-refresh DOM on expand (F-01), still destroyed by disabling the composer (F-02), and still churned by poll-driven label writes on the focused row (F-03); and the toast still defeats the one throttled announcer the app built (F-04). Fix those four and the Forest Ink a11y story is honestly shippable; until then, "R2 verified" overstates the listbox/composer half of the widget.
