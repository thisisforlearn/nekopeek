# nekopeek — Round 3 (final) UX + Accessibility Audit (brutal)

Scope: Round-2 verdicts (`round2-ux.md` UX-01…32, R2-01…10) and QA P1s (`docs/redesign/qa-a11y.md` F-01…F-04) verified against **current** code: `index.html`, `src/main.ts`, `src/styles/{tokens,pill,panel,composer,cat}.css`, `src/cat-v2.svg`, `src/format.ts`, `src-tauri/src/lib.rs:950-1126` (spot-checks). Fix-log claims in `docs/redesign/qa-fixes.md` were treated as hypotheses; two of them do not survive contact with the shipped CSS/JS (flagged inline). Contrast recomputed for Forest Ink tokens at slider 78% over pure white: blended panel = rgb(69,80,72); `--paper` 7.08:1, `--paper-dim` 5.43:1, `--sage` 5.37:1, `--clay-text` 5.07:1, paper-on-clay on clay 4.88:1 — all pass AA for text.

Headline: no P0 remains in-widget. The Esc/countdown trap is closed, the composer no longer disables under the caret on send, the focused row's label no longer churns, and errors are assertive. But the shipped code is one notch less fixed than `qa-fixes.md` claims: expand-to-empty still deposits focus on `<body>`, the pill clamp floors do not exist in CSS, and worried-vs-running still does not read in the panel header. Details below; verdict table + ship line at the end.

---

## 1. Verification of the named items

### 1.1 Esc-cancels-countdown — PARTIAL (in-widget FIXED, system exit still absent)

Document-level handler checks the timer first, clears it, unchecks, toasts forced, and returns without collapsing (`src/main.ts:802-812`). Collapse mid-countdown via the collapse button no longer springs the trap either, because the handler survives hiding and fires before the collapse branch. That is the R2-01 P0, closed.

Residual, still real: there is no `Ctrl+Alt+N` (or any global shortcut) registered in `src-tauri/src/lib.rs` (grep: no shortcut registration anywhere), so **post-activation** exit remains "relaunch the exe" (single-instance reset, `lib.rs:1111`). And Esc cancels only while the webview holds keyboard focus — true by construction for the countdown's 5 s window, but the spec's global-cancel promise is still not implemented. After activation succeeds there is still no confirmation either: the interval just calls `set_click_through` (`src/main.ts:874-884`); the last toast ("turns on in 1s") fades on its own timer. See §1.6 for the per-second re-announcement.

### 1.2 Opacity 78 contrast — FIXED (text), border excepted

Slider floor 78 (`index.html:57`), load clamp 78–100 (`src/main.ts:100`), direct alpha mapping (`src/main.ts:127-133`) — 100% is finally opaque. Recomputed at 78% over white (header numbers): every text pair passes AA normal text. The old R2 failure (dim 3.41:1 at 70%) is gone both by palette and by floor. Stored sub-78 values clamp up on load.

Exception carried from QA F-07, unchanged: `--edge` is still paper at 0.22 alpha (`src/styles/tokens.css:36`, used `pill.css:17`, `panel.css:11`) — recomputed **1.70:1** against the 78%-blended panel and **1.04:1** against white app content. The widget's essential boundary still fails 1.4.11 on both sides. P2, filed under residuals (§4).

### 1.3 Pill button semantics — PARTIAL (four sub-fixes landed, one new problem created)

Landed, verified:

- **Space on keyup**: `keydown` Space only `preventDefault`s; activation moved to `keyup` (`src/main.ts:822-831`). Holding Space no longer auto-repeats expand. Enter still activates on `keydown` (`src/main.ts:819-822`), matching native buttons.
- **`aria-expanded` on the pill-button**: `index.html:16` carries `aria-expanded="false" aria-controls="panel"`; `setExpanded` writes it (`src/main.ts:682`) alongside collapse-btn (`681`). The expanded state is no longer owned solely by a hidden chevron.
- **No-drag miss closed**: `#pill-button, #expand-btn { -webkit-app-region: no-drag }` (`pill.css:27-31`); cat host is `pointer-events:none` (`pill.css:38`) and is covered by the `target === pillEl` click fallback (`src/main.ts:832-834`) in browser terms (in real Tauri, clicking the cat strip is still inside the drag region with no no-drag rule — the one path the fix doesn't reach; P3).
- **Single Tab stop**: pill-button is the only sequential stop in the pill; chevron is `tabindex="-1"` (`index.html:21`).

Not landed / newly broken:

- **The chevron is now an `aria-hidden` focusable `<button>`** (`index.html:21`: `tabindex="-1" aria-hidden="true" aria-label="Expand session list" aria-expanded="false"`). Yes, this is a problem, and "untabbable" does not excuse it: `tabindex="-1"` removes the element from the *sequential* order only — it remains **click-focusable and programmatically focusable**. In Chromium/WebView2, mousedown focuses a button regardless of `tabindex="-1"`, so a mouse (or SR-cursor) activation of the visible chevron lands focus on a node removed from the accessibility tree — the axe `aria-hidden-focus` pattern, WCAG 4.1.2-adjacent. Mitigations that keep this at P2 rather than P1: no script ever calls `.focus()` on it (grep-verified; collapse focuses pill-button, `src/main.ts:699`), keyboard users never reach it, and the click immediately hides the pill subtree, dropping focus to body where the expand-focus guard (`main.ts:691`) picks it up. But the markup is self-contradictory — an `aria-label`/`aria-expanded` that `aria-hidden` guarantees will never be announced (the `aria-expanded` write at `src/main.ts:680` is dead code for AT). The clean fixes are: delete the chevron (pill-button already expands), or make it a visual-only span. Keeping a native button and hiding it from AT is the worst of both.
- Still a `<div role="button" tabindex="0">`, not a `<button>` (`index.html:16`). With the manual Space/Enter wiring this is now *functionally* native-equivalent; the cost is ongoing (no native disabled semantics, nested block content). Acceptable, noted.
- `#pill-count` is still not `aria-hidden` (`index.html:17`; only the timer is, `:18`), so browse/virtual-mode reading can still surface loose "3 running" text inside a button whose `aria-label` already says it (`src/main.ts:332-337`).
- The cat SVG duplicates the mood sentence: `setCat` writes the same label to both svg instances (`src/main.ts:324-328`) **and** into the pill-button label (`:332-337`). Correction to R1/R2: the two cat images are never in the a11y tree simultaneously (pill and panel hide each other, `src/main.ts:678-679`), so it is not "two images announced" — it is **image-then-button in the pill** (browse mode hears "nekopeek cat: Working…" immediately followed by "nekopeek. Working. 3 running…"), and image-plus-status-text in the panel. One channel too many in the pill; P3.

### 1.4 Roving tabindex — rows FIXED; snap radiogroup PARTIAL

**Rows: FIXED (core).** `normalizeRows()` parks `tabindex=0` on the selected row, or the first row when `selectedId == null`, and runs at the end of every render (`src/main.ts:448-456,496`); `selectSession` maintains it (`:503-507`). The R2-04 dead end (selection ends → zero Tab stops) is closed for the list-present case.

**Snap radiogroup: PARTIAL.** Semantics (`index.html:62-67`), click checking (`src/main.ts:897-914`), and the arrow-key handler with Home/End (`src/main.ts:916-929`) all exist. The initial-HTML question — *top-right is `tabindex="0"` + `aria-checked="true"` before any JS runs (`index.html:65`), and arrows index from `aria-checked` (`src/main.ts:920`) — is fine*: checked and tabbable coincide at load, so the first arrow press correctly moves from top-right. The pattern breaks later, three ways:

1. **Checked lags focus in the Tauri path.** The click handler awaits `snap_corner` before writing `aria-checked`/`tabIndex` (`src/main.ts:901-912`), while the arrow handler does `focus()` then `click()` (`:927-928`). A second arrow press during the invoke recomputes `idx` from the *stale* checked button (`:920`) and re-targets the same next corner instead of advancing. Rapid arrowing in the real app ping-pongs; in the browser demo it works because the invoke is skipped and the update is synchronous — the demo cannot exhibit the bug.
2. **Failure strands focus.** On invoke failure the handler returns before checking (`src/main.ts:904-907`), but focus has already moved to the unchecked target (`:927`). The Tab stop still sits on the old checked button, and the next arrow press again indexes from checked → same failed target. Recoverable, disorienting. (Low probability: the corner set is fixed, failure needs a missing window.)
3. **No persistence, no Float.** Initial checked is hardcoded top-right and launch always snaps top-right (`lib.rs:1126`), so the UI is truthful at launch but the user's choice is forgotten across restarts; `top-center` still replaces the spec's Float option (`index.html:64`).

Same disease, rows side: the list arrow handler still indexes from `selectedId`, not `document.activeElement` (`src/main.ts:785`). Normally select-and-focus move together (`:794-795`) so it's invisible — except after the expand fallback (§1.5) lands focus on row 1 while `selectedId` is null: ArrowDown computes `idx=-1`, `next=0`, and "selects" the row already focused instead of moving to row 2. PageUp/PageDown, type-ahead, Enter-to-composer, `Ctrl+↑`, `Alt+↓` remain absent (grep-verified). P2.

### 1.5 Focus restore paths — PARTIAL (expand-to-empty is the remaining hole)

Path-by-path trace:

| Path | Verdict | Evidence |
|---|---|---|
| Collapse → pill-button | **FIXED** | `src/main.ts:699` |
| Expand, sessions present → selected row | **FIXED** (common case) | post-refresh focus prefers `[data-session-id=selected]` (`src/main.ts:692-695`), guarded to only steal from body/pill (`:691`) |
| Expand, list empty/offline | **NOT FIXED (P1)** | fallback is `(row ?? inputEl).focus()` (`:695`) — `inputEl` is `disabled` with no target, and `.focus()` on a disabled textarea silently no-ops; focus had already dropped to `<body>` when the pill subtree hid, so the user lands nowhere. `#empty-state` (focusable, `index.html:39`) is never used here despite being the exact target QA F-01 specified |
| Expand racing an in-flight poll | **PARTIAL** | `setExpanded` awaits `refresh()` (`:688`), but `refresh()` single-flight (`:602-605`) returns an already-resolved promise when a poll is in flight — the `.then` fires against pre-render DOM. Usually rescued downstream by the rebuild-restore (`:490-493`), but on first-ever expand (no stale rows) it compounds the row above: focus attempt no-ops, poll lands, nothing re-focuses |
| List empties while a **row** had focus | **FIXED** | `hadListFocus` capture + `emptyEl.focus()` (`src/main.ts:461-462,474`), expanded panel |
| List empties while **textarea** had focus | **FIXED** | empty path calls `updateComposer()` before the list-focus restore (`:471` vs `:474`); inside, `hadInputFocus && disabled` focuses first row / empty state (`:522-525`) — the QA §1.5(b) hole is closed |
| Textarea disables on session-end / offline-drop | **FIXED** (expanded) | same `:522-525` rescue |
| Send path | **FIXED for textarea** | textarea now disables only on `!hasTarget`, not on `sending` (`:519`); the caret survives a send by Enter. **But** the Send/Stop *buttons* still disable under focus: mouse-click Send → `updateComposer` disables `sendBtn` (`:520`) while it holds focus → body; same for Stop during `interruptSelected` (`:521,739`). The rescue at `:522` only checks the textarea. New/residual P2 |
| Session ends under row focus, others remain | **FIXED-ish** | rebuild restores by id, else first row (`:490-493`); `preventScroll:true` can leave the restored row below the fold of the scrollport — focus is correct for AT, invisible on screen. P3 |

Bonus defect found in the same trace: on session-end, `refresh()` writes "Previous session ended. Select a session." (`src/main.ts:645`) and then `renderSessions()`→`updateComposer()` immediately overwrites it with "Select a session" (`:527`) in the same tick — the explanation never paints. Still NOT fixed (QA F-02's related loss). P3.

### 1.6 Toast role routing — PARTIAL (routing FIXED, behaviour around it not)

Role routing is fixed: errors get `role="alert"`, info `role="status"`, set before unhiding (`src/main.ts:360-364`); identical repeats within 5 s reset the timer without re-announcing (`:351-359`). `qa-fixes.md` claims exactly this and, for once, the code matches.

Everything around the routing stands from QA F-04: the countdown toast text changes every second ("turns on in 4s", "…3s" — `src/main.ts:886`), so the repeat-guard never engages and a polite live region still speaks 5 times in 5 s, against the spec's "once at start". No "Click-through on" confirmation (§1.1). No Retry/Dismiss buttons, flat 4 s/8 s timer with no hover/focus hold (`:366`). `setExpanded` never hides the toast, so collapsing with a toast up leaves it painted over the pill (`:675-701` has no toast handling; toast is positioned over the surface, `composer.css:215-231`). Text is still assigned while `hidden` in the same synchronous tick as the unhide (`:360-364`) — modern SRs generally catch the unhide insertion, but the insert-then-announce ordering remains fragile. Downgraded from QA's P1 to P2 because the assertive/polite split — the harmful half — is fixed.

### 1.7 Announce throttle + quiet — PARTIAL (leak fixed, queue still absent)

Leak fixed two ways: the timer callback re-checks quiet (`src/main.ts:588`) and checking "Cat only" nulls `pendingAnnounce` (`:890-893`). The 5 s floor + latest-wins coalescing works (`:580-594`).

Still not fixed: while quiet, `announce()` returns and **discards** (`:583`) — no queue, and unchecking quiet emits no summary (`:890-895` only clears/collapses), so suppressed events are silently lost. First load still announces unsolicited (`lastAnnounceAt = 0`, `:105`, fires immediately). Messages remain count-only (`:656-664`) — no per-session started/finished, no distinct "restored". Minor: timers are armed unstored on every call (`:587`); only the `pendingAnnounce !== text` check keeps it correct. "Cat only" remains a footer checkbox that collapses to the pill (`:893`), not a cat-only DND surface, and manual expand stays available while checked.

### 1.8 Badge `aria-hidden` + count in pill label — FIXED

Badge is `aria-hidden="true"` (`index.html:20`), non-interactive (`pointer-events:none`, `pill.css:134`), `title` removed (`src/main.ts:547-548`), and the pending count is appended to the pill-button's label when >0 (`:334-336`). Panel status also carries it (`:635`) and the announcer speaks it (`:660`). Sighted residual (P3): in the pill a sighted user sees a bare clay number whose meaning is now nowhere written on that surface — the worried cat + red badge must carry it by convention.

### 1.9 List padding 4px ring reach — FIXED at rest, PARTIAL scrolled

`.session-list` padding is now 4px (`panel.css:136`); row rings need offset 2 + width 2 = 4px outside the border box (`panel.css:188-189`). At scroll origin the ring exactly reaches the padding-box edge — fits, with **zero slack** (any subpixel rounding eats the outer edge). Once scrolled, the first visible row's top ring extends above the scrollport and is clipped by `overflow-y:auto` (`panel.css:140`) regardless of padding — padding only protects the at-rest position. Correct fix is an inset ring on rows or `scroll-padding` on the container. P3 as shipped (between-rows the 8px gap absorbs the ring fully, `panel.css:135`).

### 1.10 Pill clamp floors at 70% — NOT FIXED (`qa-fixes.md` claim is false against shipped CSS)

`qa-fixes.md` claims "pill text clamp() floors (12px count / 11px timer) hold at 70% scale." **There is no `clamp()` anywhere in `pill.css`.** The pill cluster is bare rem: count `0.875rem` (`pill.css:57`), timer `0.75rem` (`:68`), badge `0.6875rem` (`:129`), expand button `1.75rem` (`:86-87`). Scale floor is 70 (`index.html:54`, `src/main.ts:99`), root font `16 × 0.70 = 11.2px` (`src/main.ts:117`). At 70%:

| Element | At 100% | At 70% | Floor | Verdict |
|---|---|---|---|---|
| Pill count | 14px | **9.8px** | 11px | FAIL |
| Pill timer | 12px | **8.4px** | 11px | FAIL |
| Badge digit | 11px | **7.7px** | 11px | FAIL |
| Expand button | 28px | **19.6px** | 24px (WCAG 2.5.8) | FAIL |
| Pill cat / header cat | 40 / 36px | 28 / 25.2px | 48px design target | FAIL (see §2) |

The panel side does hold floors (`clamp(12px,…)` — literally `clamp(12px, 0.75rem, 12px)`, min=max=12px, `panel.css:58,235,241`, `composer.css:50,70,146,207`), which is presumably what the fix-log author looked at. The pill — the default, always-visible surface — was missed. P2.

---

## 2. The shipped Forest Ink cat at 40px (pill) / 36px (header)

Geometry source: `src/cat-v2.svg`; paint/motion: `src/styles/cat.css`. Render scale: 0.40 (pill), 0.36 (header). Stroke 2.8 units = **1.12px / 1.01px** fur outline (`cat.css:18`) — the first cat whose outline is a full pixel at both sizes.

**Silhouette seam: GONE.** The old double-outline (body path + separate head ellipse) does not exist in `cat-v2.svg`: there is one body path (`:12`), ears drawn before it (`:5,:9`) with their bases occluded by the body fill, tail behind (`:2`). What remains are the natural ear/body junction cusps where ear outlines cross the body outline — joins, not a parallel second line across the chin. This was the single most "assembled" tell in R2; it is fixed.

**Pose at size:** grounded loaf, face seated on the upper body (eyes y48, nose y54–58, mouth y59–67 of 100), ear tips ~3px proud of the head line, tail a ~5px-wide crescent strip right of the body, one centred paw dome (~8px wide) at the base. Toe lines are now `display:none` always (`cat.css:77-78`) — the R2 pink/grey speckle is gone; the pad remains as a 3.4px-wide ellipse at 1.36:1 on fur (recomputed) — a soft pink smudge inside a defined paw arc, borderline but no longer noise. Stripes improved from 1.48:1 dirt to olive ticks at **2.66:1** (`--cat-stripe #7D8F52` on fur, `tokens.css:84`) — visible as deliberate forehead marks at 40px, still subpixel-thin (2.6 units ≈ 1.0px). Whiskers are the wasted budget: `line-thin` ink at 0.45 opacity (`cat.css:62-68`) computes to **1.11:1 over the dark panel**, and whiskers lie almost entirely *outside* the fur (`cat-v2.svg:26-27`, starting at the fur edge) — they are invisible at both sizes. Inner-ear pink is 1.65:1 on fur with a 0.52px ink edge — reads as pink ear dots, harmless. The z's are now the handwriting font ("Segoe Print" stack, `tokens.css:92`) at 10/13/16 units = 4.0–6.4px pill / 3.6–5.8px header, filled sage — **11.0:1 over the panel** where they float (x79–92 is mostly off-silhouette), 1.18:1 over fur where a z crosses it. Font-dependent, but on Windows Segoe Print is present; fallback is generic cursive, still legible as "z".

**Per state:**

| State | Cues at 40/36px | Verdict |
|---|---|---|
| **sleep/idle** | Closed-eye arcs (4px wide, ~1px stroke, dip-down curve `cat-v2.svg:17`) vs open dots — a real geometry difference; omega mouth; sage z's floating up-right of the ear (`cat.css:173-175,250-254`); relaxed ears ∓7° (`cat.css:135-136`, subpixel); slow breath | **PASS** — most legible state, unchanged from R2 |
| **work/running** | Open dot eyes (2.6×3.7px, `cat-v2.svg:16`), blink (`cat.css:180-182,231-235`), ear twitch (tip moves ~1.5px, `cat.css:183-185,236-241`), paw knead (1.4px lift, `cat.css:189-191,246-249`), tail sway on the visible crescent (`cat.css:186-188`). The *ensemble in motion* reads; any freeze frame is a pair of dots on cream | **PASS vs idle; FAIL vs worried as a still** |
| **done** | Happy arcs arch *up* vs idle arcs dip *down* (`cat-v2.svg:17` vs `:18`) — direction flips on a 4px-wide, ~1.4px-tall feature; wider smile (5.6px vs 4px, `:23` vs `:22`); cheeks shown (`cat.css:116`) but at effective 1.34:1 (0.6 opacity over fur, `cat.css:47-50`) — invisible; bounce is 0.8px (`cat.css:227-230`); no z's (idle-only) is itself a differentiator | **MARGINAL** — requires staring at the eyes; mitigated because `done` is a 12s transient (`format.ts:43`) that only fires when nothing runs, so "0 running" text disambiguates |
| **worried** | Same open dots as running. Brows: 12-unit strokes (4.3px header) sitting ~1px above the eye dots — at header size they merge toward the dots into a thickened smudge, despite the small-host stroke bump to 3.4 (`cat.css:166`, ≈1.2px); wavy mouth 4.3–4.8px wide, ~1px amplitude, bumped to stroke 3 in the header (`cat.css:167`) — a squiggle you must zoom to parse; right ear +27° (`cat.css:138`) displaces the tip ~2px — visible only against a remembered neutral pose; the one robust cue is temporal: *everything freezes* (`cat.css:201-207`) vs running's blink/knead/twitch, which takes seconds to notice | **FAIL at a glance in the header** (improved, not fixed — see below); **MARGINAL in the pill** (clay badge count rescues urgency, not meaning) |
| **offline** | Grey-green fur `#B7BCA9` (8.85:1 separation from panel), ink-off lines at 4.27:1 on fur, flat dash eyes (3.2px horizontal lines, `cat-v2.svg:19`) — geometrically distinct from both arcs and dots, flat mouth (`:25`), ears ∓32° drooping outward (`cat.css:141-142`, ~3px tip displacement), all animation killed (`cat.css:210-216`), desaturated inner-ear/nose/stripe | **PASS** — colour + geometry + stillness redundantly coded; best state after sleep |

**Worried, specifically (R2-06, still open):** the small-host emphasis (`cat.css:165-167`) is a genuine attempt and it helps — brows at 1.2px stroke are strokes, not hints. It does not cross the glanceability line in the 36px header: freeze-frame worried vs running differ by a 4px brow smudge and a 1px-amplitude squiggle, and the only *absolute* differentiator available without watching it move is… nothing in the header. The text rescue exists but is truncated exactly where it matters: the status line is one nowrap ellipsis line (`panel.css:62-64`) whose content ends with the waiting clause (`src/main.ts:633-635`, "…, 12 total. 2 waiting for permission.") in a ~204px title block — the highest-urgency words are the ones that ellipsize (QA F-13, unchanged). In the pill, SR users are fully served (label + badge count + announcer, §1.8); sighted users get a worried cat they can't tell from working plus an unexplained red number. R2-06 is narrowed from P1-everywhere to P1-in-header / P2-in-pill, not closed.

**Hand-drawn vs slop:** credit stands — flat fills, no gradients/gloss/emoji, irregular béziers, round joins, single silhouette now. At 36–40px the irregularity is still subpixel and perfect facial symmetry dominates: a competent kawaii glyph, deployment-sized below its own 48–64px contract (`cat-design.md` target; QA/R2 §1) — and at 70% scale the pill/header cats are 28/25px, deep in the mush zone the contract warned about, with no floor. The remaining slop-adjacent tells are micro: whiskers rendered invisible (budget spent for nothing), cheek dots at 1.34:1, pad smudge at 1.36:1, olive stripe ticks. None reads as *broken*; all read as *unresolved detail*. Verdict: right drawing, still the wrong size — but the drawing itself is no longer the problem.

---

## 3. New / hunted issues (R3)

### R3-01 [P1] Expand-to-empty still strands keyboard focus on `<body>`
Covered in §1.5. The `(row ?? inputEl)` fallback (`src/main.ts:695`) targets a disabled textarea; `.focus()` on disabled/hidden elements is a **silent no-op in Chromium/WebView2** (focusability check fails, `document.activeElement` unchanged — it does not throw, anywhere). Because the pill-button that held focus was just hidden (`:678`), the browser drops focus to `<body>` first, the no-op leaves it there, and nothing re-runs focus when the render lands. Compounded by the single-flight early-return (`:602-605`) making the `await` illusory when a poll is in flight. This is the default path for a new user expanding an empty panel — the most common expand there is. Fix: `(row ?? emptyEl).focus()` — `empty-state` is already `tabindex="-1"` and unhidden by the render (`src/main.ts:465`); and make `refresh()` return the in-flight promise instead of resolving immediately when coalescing.

### R3-02 [P1] Worried ≈ running in the panel header (R2-06 residual)
§2. Freeze-frame indistinguishable; temporal freeze cue requires seconds of watching; the status-line text rescue truncates its own waiting clause (`panel.css:62-64` vs `src/main.ts:635`). Fix direction unchanged from R2: lead the status line with the waiting clause when pending > 0 (or allow two lines), and/or enlarge the header cat. SR path is fully served; sighted path is not.

### R3-03 [P2] Chevron: visible, clickable, `aria-hidden`, focusable
§1.3. `tabindex="-1"` ≠ unfocusable; mouse activation in WebView2 focuses it, landing focus on an AT-removed node. Dead `aria-label`/`aria-expanded` inside `aria-hidden` is markup lying to anyone auditing the DOM. Delete the chevron or de-button it.

### R3-04 [P2] Pill floors at 70% scale do not exist (qa-fixes overclaim)
§1.10. Count 9.8px, timer 8.4px, badge 7.7px, expand target 19.6px at the slider's own minimum. One `clamp()` per pill selector — the pattern already used in the panel files — closes it.

### R3-05 [P2] Send/Stop buttons disable under focus → body
§1.5 table. The R2-05/QA-F-02 fix rescued the textarea only. Mouse-activating Send or Stop disables the focused button (`src/main.ts:520-521`) and completion re-enables without restoring focus (`:729-733,759-762`). Guard the rescue on `sendBtn`/`interruptBtn` focus too, or don't disable a focused button (use `aria-disabled`).

### R3-06 [P2] Arrow keys index from selection/checked, not from focus — twice
Rows: `src/main.ts:785` (provable off-by-one when expand lands focus on row 1 with `selectedId == null`, §1.4). Snap: `src/main.ts:920` plus the async checked-lag (`:901-912` vs `:927-928`). Both are the same latent bug in two patterns: the handler's model of "current" drifts from `document.activeElement` exactly in the failure/race cases. Index from `activeElement` in both.

### R3-07 [P2] Toast residuals after the role fix
§1.6: countdown speaks per-second through the polite toast (texts differ, repeat-guard bypassed, `src/main.ts:886`); no activation confirmation (`:874-884`); no dismiss/retry, no hover/focus hold (`:366`); survives collapse painted over the pill (`setExpanded` never hides it). The F-04 P1 is half-closed; this is the other half.

### R3-08 [P3] `updateComposer` focus rescue is unguarded for the hidden panel — latent, no-throw
Direct answer to the hunt: **`.focus()` on a `display:none` element silently no-ops; it does not throw** (Chromium/WebView2 focusability check — same as the disabled-textarea case in R3-01). The calls at `src/main.ts:524-525` therefore cannot crash when the panel is hidden. Are they reachable while hidden? Traced: no, on current paths. (a) Collapsed refresh calls `updateComposer()` directly (`:653`), but `hadInputFocus` (`:516`) is false — hiding the panel in `setExpanded` already dropped any descendant focus to `<body>`, and at first paint the textarea is `disabled` in a collapsed panel. (b) `renderSessions` is only invoked when expanded (`:652`), and its empty-path focus (`:474`) is additionally gated on `hadListFocus`. So the rescue branch is unreachable-while-hidden *by construction of its callers*, not by any guard inside `updateComposer` — there is no `if (!expanded)` check. If a future caller invokes it with focus somehow retained in the hidden subtree, the focus calls no-op rather than throw, and focus simply stays wherever it was; nothing is queued or replayed on re-expand. Latent-code smell, not a user bug today. Add the explicit guard anyway — R3-01 shows what unguarded focus fallback costs when the assumption breaks.

### R3-09 [P3] Focus-ring reach and other P3 cluster
List padding 4px = exactly ring reach at rest, clipped once scrolled (§1.9). Pill-button ring is inset (`outline-offset:-2px`, `pill.css:51-54`) — inside the drag region is irrelevant to outline clipping (app-region doesn't clip paint), and the ring cannot clip at the window edge because the button is inset from the pill edges by the cat and chevron; sage-on-panel passes 3:1 at every opacity. The ring draws 2px inside the border box over 2px vertical padding, so its top/bottom strokes graze the text block — visible and correct, marginally crowded. Send-button paper ring inner edge on sage fill is still 1.32:1 (QA F-09, `composer.css:125-128`; outer edge passes at 7.08:1). Scrollbar tokens are cyclic — `--scroll-thumb: var(--scroll-thumb)` (`tokens.css:72-73`) is guaranteed-invalid at computed-value time, so the WebView2 thumb background (`tokens.css:183-189`) resolves transparent: **the session list's scrollbar is invisible** (keyboard scrolling still works via focus). Hover remains unconditional (no `@media (hover:hover)` anywhere, grep-verified). Empty-state is still `tabindex="-1"` (`index.html:39`) — programmatic rescue target yes, Tab stop no, so tabbing an empty panel skips the explanation entirely (this is the other half of R3-01).

---

## 4. Unchanged residuals (not re-graded, verified present)

Outer border 1.70:1/1.04:1 vs 3:1 (§1.2). Sliders: no `aria-valuetext`, no visible readout, noun-phrase names (`index.html:54,57`), 76px travel (`composer.css:160-164`). Composer hint not wired via `aria-describedby` (`index.html:44`); placeholder never becomes "No session selected" (`:43`); dead sr-only `<label>` vs dynamic `aria-label` (`:42`, `src/main.ts:528-531`). "Previous session ended" clobbered same-tick (§1.5). Status-line truncation (§2/R3-02). Snap glyphs are the Segoe-safe `↖↑↗↙↘` set now (qa-slop fix verified, `index.html:63-67`) but still duplicate `title` + `aria-label`. Collapse button still promises "Collapse to cat" (`index.html:33`) for a mode that is a footer checkbox. Row title/meta spans still not `aria-hidden` (only dot `:429` and elapsed `:435` are) — browse-mode text can diverge from the guarded focused-row label. `aria-current="false"` verbosity on unselected rows persists.

---

## 5. Verdict table

### Named-item verification (prompt list)

| # | Item | Verdict | Evidence |
|---|---|---|---|
| 1 | Esc cancels countdown | **PARTIAL** — in-widget FIXED | `src/main.ts:802-812` closes R2-01; no global hotkey in `src-tauri/src/lib.rs`, no on-confirmation (`:874-884`) |
| 2 | Opacity 78 contrast | **FIXED*** | `index.html:57`; `src/main.ts:100,127-133`; dim 5.43:1 @78%/white (*outer border 1.70:1 excepted, §4) |
| 3 | Pill button semantics | **PARTIAL** | Space-keyup FIXED `src/main.ts:826-831`; `aria-expanded`/`aria-controls` on pill-button `index.html:16`, `main.ts:682`; no-drag `pill.css:28-31`; single Tab stop — but chevron is `aria-hidden` + focusable (`index.html:21`, R3-03), count not `aria-hidden` (`:17`), still a div (`:16`) |
| 4a | Roving tabindex — rows | **FIXED** | `src/main.ts:448-456,496,503-507` |
| 4b | Snap radiogroup | **PARTIAL** | semantics + arrows `index.html:62-67`, `main.ts:916-929`; initial checked/tabindex coincidence OK; async checked-lag `:901-912/:927-928`, index-from-checked `:920`, no persistence/Float |
| 5 | Focus restore paths | **PARTIAL** | collapse `main.ts:699` FIXED; expand→selected FIXED common case `:692-695`; expand→empty NOT (disabled-textarea fallback `:695`, R3-01); list/composer→empty FIXED `:471-474,522-525`; Send/Stop eviction NOT (R3-05) |
| 6 | Toast alert/status routing | **PARTIAL** | routing FIXED `main.ts:362-364` + repeat guard `:351-359`; per-second countdown `:886`, no confirmation, no dismiss/hold, over-pill survival — R3-07 |
| 7 | Announce throttle + quiet | **PARTIAL** | throttle `main.ts:580-594`, leak FIXED `:588,892`; drop-not-queue `:583`, no exit summary `:890-895`, first-load `:105`, count-only `:656-664` |
| 8 | Badge aria-hidden + count in label | **FIXED** | `index.html:20`; `main.ts:334-336,546-548`; `pill.css:134` |
| 9 | List padding 4px ring reach | **PARTIAL*** | `panel.css:136` vs ring reach 4px `:188-189` — exact fit at rest, clipped when scrolled (*FIXED-at-rest) |
| 10 | Pill clamp floors at 70% | **NOT FIXED** | no `clamp()` in `pill.css`; `pill.css:57,68,86-87,129` → 9.8/8.4/19.6/7.7px at 70% (`main.ts:99,117`) — contradicts `qa-fixes.md` |

**Counts: FIXED 3 · PARTIAL 6 · NOT FIXED 1** (of 10 named items, 4a/4b split).

### Round-3 findings by severity

| Severity | Count | IDs |
|---|---|---|
| P0 | 0 | — (Esc trap closed in-widget; no focus trap remains) |
| P1 | 2 | R3-01 expand-to-empty focus lost · R3-02 worried≈running in header at a glance |
| P2 | 5 | R3-03 aria-hidden focusable chevron · R3-04 pill floors absent at 70% · R3-05 Send/Stop disable eviction · R3-06 arrow indexing from selection/checked (rows + snap) · R3-07 toast residuals (countdown spam/no-confirm/over-pill) |
| P3 | 2 (clusters) | R3-08 hidden-panel focus calls unguarded-but-unreachable (silent no-op, no throw) · R3-09 ring-reach-at-scroll-edge, send-ring inner edge, cyclic scrollbar tokens, empty-state not a Tab stop, cat image+label duplication in pill |
| **Total** | **9** | |

**Ship line: NOT SHIP** — as-is. There is no P0 and no trap left, and most of the R2/QA list is genuinely closed; but R3-01 (the most common expand path strands keyboard focus on `<body>` behind a one-line fix: focus `emptyEl`, and stop resolving the coalesced `refresh()` early) and R3-02 (the highest-urgency state still doesn't read in the header, with its text rescue truncating itself) are both P1s in primary flows. Fix those two and correct the `qa-fixes.md` pill-clamp claim in code (R3-04), and this is honestly shippable — the remaining P2/P3 tail is polish, not blockers.
