# nekopeek — Round 1 UX + Accessibility Audit (brutal)

Scope: `docs/research/ux-a11y.md` (spec) and `docs/research/cat-design.md` (cat contract) vs `index.html`, `src/main.ts`, `src/style.css`, `src/cat.svg`, `src/format.ts`. Read-only audit. Severity: **P0** = blocks/strands the user, **P1** = major spec or WCAG failure, **P2** = moderate deviation/usability defect, **P3** = minor/polish. Contrast ratios below were recomputed from the shipped tokens (worst case = over a pure-white app), not copied from the spec table.

## Dimension deviations: verdict

- **Pill 184×88 vs spec 128–160×36 (`src/main.ts:69-70`): HARMFUL, not justified.** The width is +15–44% and the height is **2.44×** spec. The extra height buys nothing functional: it exists only because count and timer were stacked on two lines (`index.html:13-16`) instead of the spec's single-row math (125 px at 1 digit). An always-on-top widget whose entire pitch is "tiny" now permanently occludes a 184×88 patch of the user's other applications, and the 70×58 px cat (`src/style.css:61`) is decoration eating the budget. No user task is made easier by this.
- **Panel 332×500 vs spec 360×500 (`src/main.ts:71-72`): mildly harmful, unjustified.** Height matches by coincidence; width is −8%. Combined with the shipped 0.65 rem padding (`src/style.css:129`), inner width is ~312 px, not the 334 px all spec control geometry assumes. Consequences shipped today: session meta (`agent · model · directory`, `src/main.ts:312`) wraps or truncates, composer target truncates (`src/style.css:169`), sliders get 83 px of travel instead of 226 px (`src/style.css:180`), and the controls row wraps to extra lines that squeeze the session list (`src/style.css:177`). Nothing was gained in exchange.

## `[hidden]` handling — the one load-bearing thing done right, then negated

`src/style.css:17` (`[hidden] { display: none !important; }`) correctly defeats the author `display:flex` rules on `#pill`/`#panel`, and `.pill-badge`'s `display:grid` (`src/style.css:73`) is also correctly overridden. Toggling itself is consistent (`src/main.ts:431-432`). But hiding subtrees that contain the focused element, with no focus management, turns correct hiding into focus destruction — see UX-02/UX-03. Correct attribute, broken focus contract.

---

## P0 — blockers

### UX-01 [P0] Click-through is a trap: no countdown, no hotkey, false escape instructions, no revert
- Spec (`ux-a11y.md:234`): 5 s countdown strip with Esc/`Ctrl+Alt+N` cancel *before* activation; refuse if hotkey registration failed; exit via `Ctrl+Alt+N`/tray.
- Shipped: instant activation (`src/main.ts:532-536`); the only guidance is a toast that auto-vanishes in 4.5 s (`src/main.ts:279`) saying "Tab to the checkbox, or relaunch nekopeek." Tabbing to the checkbox works only if the window happens to retain keyboard activation — the moment the user clicks back into the app underneath (the entire point of click-through), keyboard focus is gone and there is **no global hotkey registered anywhere in the codebase**, no tray path in this code, and no countdown to cancel. `.catch(() => {})` (`src/main.ts:534`) also swallows activation failure while the checkbox stays checked — the UI lies.
- Fix: implement the spec verbatim — register `Ctrl+Alt+N`, show a 5 s cancellable countdown strip, refuse + revert the switch if registration/invoke fails, keep the strip/toast until activation actually happens, and announce via the live region once.

### UX-02 [P0] Focus is destroyed on expand and on collapse
- Spec (`ux-a11y.md:171`): expand moves focus to the selected row; collapse returns focus to the pill button.
- Shipped: `setExpanded` (`src/main.ts:428-437`) only toggles `hidden` and resizes. Activating the expand chevron hides the very button that had focus; activating collapse hides the collapse button that had focus. Focus falls to `<body>`; the next Tab restarts from the top of the document. A keyboard user pressing Enter on the pill is deposited nowhere.
- Fix: in `setExpanded`, after unhiding, focus the selected session row (or the `tabindex="0"` empty container) when expanding, and the pill/expand button when collapsing.

### UX-03 [P0] Focus is destroyed every 3 seconds by background polling
- Shipped: a 3 s `setInterval` poll plus SSE nudges (`src/main.ts:551`, `src/main.ts:107-110`) call `refresh()` → `renderSessions()`, which unconditionally `replaceChildren()` (`src/main.ts:284`) and rebuilds every session button. If the user is Tabbed onto a row or mid-arrow-navigation (UX-05), that node is deleted under them and focus drops to body — repeatedly, forever, in the widget's default mode. The same failure fires when the focused session disappears and the textarea becomes `disabled` (`src/main.ts:343`): a focused disabled control also drops focus to body.
- Fix: keyed in-place DOM updates (reuse nodes by session id, update text/attrs only), and never rebuild the subtree containing `document.activeElement`. Skip/reconcile renders that would destroy the focused node.

### UX-04 [P0] The polite live region lives inside the hidden panel — announcements in the default pill state do not fire
- Spec (`ux-a11y.md:205`): "While collapsed (pill), announcements still fire normally." `#live-region` is a child of `#panel` (`index.html:35`), and the panel is `display:none` whenever collapsed (`src/main.ts:432`). Changes to a live region inside a `display:none` subtree are not reliably announced by NVDA/Narrator/JAWS (Chrome+NVDA: not announced); at best the stale text is present when the panel later opens. The widget's primary state — pill, user working in another app — is precisely where the announcements that matter (session finished, connection lost) are silently dropped. `src/main.ts:416-422` dutifully updates a region nobody can hear.
- Fix: move `#live-region` outside `#panel` (sibling under `#app`, permanently rendered, `.sr-only` only).

## P1 — major failures

### UX-05 [P1] Listbox semantics are invalid ARIA; every row is a Tab stop
- Spec: one Tab stop, roving tabindex, `role=listbox` owning `role=option` children (`ux-a11y.md:140,183-184`).
- Shipped: `<ol>` with no `listbox` role (`index.html:37`); each row is a native `<button>` with `role="option"` and `aria-selected` grafted on (`src/main.ts:294-298`). `option` must be owned by a `listbox`; here the owner chain is `button → li → ol`, no listbox exists, and the native button role fights the override — screen readers variously announce "button", ignore `aria-selected`, or drop the selected state entirely. There is no roving tabindex: N sessions = N Tab stops. Arrow support exists (`src/main.ts:507-517`) but with no Home/End/PageUp/PageDown/type-ahead (spec `ux-a11y.md:157-161`), and `selectSession()` first calls `inputEl.focus()` (`src/main.ts:337`) before the handler re-focuses the row (`src/main.ts:515`) — a visible focus flicker through the textarea on every arrow press.
- Fix: `role="listbox"` on the list, non-button rows (`<li role="option" tabindex>` managed rovingly, or plain buttons with `aria-current` and no fake option role), Home/End/Page/type-ahead per spec, and remove the focus bounce in the arrow path.

### UX-06 [P1] Session rows: no accessible sentence, running state conveyed by colour alone
- Spec (`ux-a11y.md:81,184,121`): sr-only state word per row; name = "{title}, {agent}, {model}, running for 12 minutes 47 seconds, 48,200 tokens"; "status is never colour-alone."
- Shipped: buttons have no `aria-label` (`src/main.ts:292-325`); the accessible name is raw concatenated content — title, dot span (empty), abbreviated meta, and either a ticking elapsed string or "48.0k out". Running vs idle is told only by the green glowing dot (`src/style.css:156-157`) vs the brown dot, plus the indirect elapsed-vs-tokens right-hand text. A screen-reader user never hears "running"/"idle"/"waiting" for any row, and block-mode users hear numbers with no units or meaning.
- Fix: `aria-label` per row built at render/focus time with exact tokens and spoken duration; `aria-hidden` on the visual elapsed span inside the button; sr-only state word or state word inside the label.

### UX-07 [P1] Two competing live regions, zero throttling, announcement on every count flap
- Spec (`ux-a11y.md:197-205`): one polite region, `aria-atomic`, 700 ms debounce, ≥5 s between announcements, burst coalescing to a summary, semantic events (started/finished/waiting), never timer/tick noise.
- Shipped: `#panel-status` is `role="status"` (`index.html:27`) **and** `#live-region` exists (`index.html:35`) — every count change is announced twice, near-simultaneously. The announcer (`src/main.ts:416-422`) fires on any string change with only exact-duplicate suppression: a session flapping 3→2→3 across two 3 s polls (or a 350 ms-debounced event burst, `src/main.ts:109`) announces every flap. Events are count-only ("3 sessions running") — never which session started/finished, never "waiting for input", never a distinct "restored". First load announces unsolicited. No `aria-atomic` (`index.html:35`).
- Fix: delete `role="status"` from `#panel-status`; implement the spec announcer queue (debounce/coalesce/5 s floor) with semantic messages; set `aria-atomic="true"`.

### UX-08 [P1] Esc is dead exactly where the user lives; most of the keyboard spec is missing
- Spec (`ux-a11y.md:156,161,165,169`): Esc collapses (toast first), `Ctrl+↑` returns from composer to list, `Alt+↓` expands from pill, global `Ctrl+Alt+N`.
- Shipped: `if (e.key === "Escape" && expanded && document.activeElement !== inputEl)` (`src/main.ts:504-506`) — **Esc is explicitly ignored while typing in the textarea**, which is where focus is put after every selection (`src/main.ts:337`). The primary user of the expanded panel therefore cannot Esc back to the pill; their spec'd exits (`Ctrl+↑`, Esc) are both absent. There is no `Alt+↓`, no `Ctrl+Alt+N`, no Home/End/Page/type-ahead (UX-05), no toast-dismissal Esc step. This is not a quirk; it disables the documented way back.
- Fix: Esc collapses from anywhere in the panel (dismiss toast first if visible); implement `Ctrl+↑`, `Alt+↓`, and the global accelerator; delete the textarea exemption.

### UX-09 [P1] The pill is not a button; the only Tab stop is a 27 px chevron with a stateless name
- Spec (`ux-a11y.md:55-64,180`): the whole pill is one `<button>`; name = "Nekopeek, 3 agents running, longest running 12 minutes 47 seconds"; count/timer `aria-hidden` inside it.
- Shipped: cat, count, and timer are inert divs inside a drag region (`index.html:11-19`, `src/main.ts:66`, `src/style.css:57`). Clicking the cat or the count starts a *drag*, not an expand. The sole control is the `‹` button (`index.html:18`): ~27×30 px (padding `src/style.css:75` over a 16.8 px glyph), below the spec's 32 px primary-target floor (`ux-a11y.md:93`), with the static name "Expand session list" — no count, no timer, no state, no offline flag. Landing on the pill by Tab tells a screen-reader user nothing about the thing the widget exists to report. The count div is not `aria-hidden` either, so browse-mode reading is incoherent next to the `aria-hidden` timer (`index.html:15`).
- Fix: make the pill surface one real button (drag via a threshold/handle that doesn't swallow clicks), put the full sentence in its `aria-label`, `aria-hidden` the visual count/timer/dot/cat.

### UX-10 [P1] Opacity slider goes to 55% and applies root opacity — contrast is destroyed over bright apps, and it persists
- Spec (`ux-a11y.md:89,211,227`): card alpha only, floor 88%, because below it muted text over white falls under 4.5:1.
- Shipped: range 55–100 (`index.html:55`), applied as `appEl.style.opacity` to the entire `#app` (`src/main.ts:92-95`) — the exact mechanism the spec forbids — and persisted to `localStorage` (`src/main.ts:78,94`), so the illegible state survives relaunch with no warning (the spec's <92% hint is absent). Recomputed worst case (over pure white): dim text `#cdbfa9` on the blended panel is 7.98:1 at app-opacity 100%, 5.90:1 at 88%, and **2.55:1 at 55%**; primary ink falls to 3.16:1 and the focus accent to 2.60:1 — every text and focus-indicator AA threshold fails across roughly the bottom third of the slider's travel.
- Fix: floor the slider at 88 (default 96), drive a `--panel-alpha` variable instead of `#app` opacity, add the <92% warning hint, clamp any stored value below 88 on load.

### UX-11 [P1] Cat state has no text equivalent anywhere; the SVG label is a constant
- Spec (`cat-design.md:128-136`): pair the cat with a text status, or label the SVG with the state ("Sleeping cat, idle"); never state by face alone. Spec `ux-a11y.md:181,263-264` likewise requires spoken state summaries.
- Shipped: `src/cat.svg:1` is `role="img" aria-label="nekopeek cat"` in **both** injected instances (`src/main.ts:63-65`); `setCat` (`src/main.ts:268-272`) changes only `data-state`. Screen readers get the same meaningless "nekopeek cat, image" in idle, running, done, worried, and offline. Sighted users get no words either: the pill shows a bare count and a timer, the panel status line (`src/main.ts:407`) never says "waiting/needs permission", and the pending-permission count is a number in a red badge whose meaning exists only in a mouse-hover `title` (`src/main.ts:359-363`). Worried (permission) vs running is brows-vs-nothing at 48 px.
- Fix: either `aria-hidden="true"` the SVG and carry state in visible text + button labels, or update the label per state in `setCat`; add a visible/sr status word ("Working", "Needs permission", "Idle", "Offline") in pill and panel.

### UX-12 [P1] Do-not-disturb / cat-only state does not exist
- Spec (`ux-a11y.md:13,95-97,260-265`): moon toggle, 36×36 cat-only circle, suppressed-then-summarised announcements, stepwise exit, persistence.
- Shipped: no moon button, no cat-only surface, no queueing, no exit summary. An entire spec state (and the only "quiet" mode for an always-on-top widget) is absent; the collapse button even promises it ("Collapse to cat", `index.html:30`) while delivering the pill.
- Fix: implement §3.3/§11, or explicitly de-scope it in the spec — currently the UI copy claims a mode that isn't there.

### UX-13 [P1] Offline is conflated with empty: list wiped, no banner, no retry, false copy, raw error truncated
- Spec (`ux-a11y.md:102`): banner "Connection lost — retrying…" + Retry button, last-known rows retained with frozen elapsed, composer disabled, footer "Offline — showing last known".
- Shipped: any offline/empty/never-loaded snapshot renders the identical empty state (`src/main.ts:285-288`, `index.html:38`): "No sessions running right now. The cat is napping." — asserted while the server is down, next to a greyed offline cat: two contradictory state cues. Last-known sessions are thrown away on a transient disconnect. The only error surface is the panel status line (`src/main.ts:400`) set to the raw error string (browser string includes a hardcoded `127.0.0.1:28894` hint, `src/main.ts:180`) inside a one-line ellipsis box (`src/style.css:139`) — long errors are literally unreadable. There is no Retry control in the banner position (the header refresh glyph is not it). Timers are not frozen: `tickTimers` keeps counting from `Date.now()` whenever sessions exist (`src/main.ts:368-386`).
- Fix: distinct offline banner with Retry per spec; retain last-known rows with frozen elapsed; human copy with the technical detail available but not as the sole, truncated, status line.

### UX-14 [P1] Error toast: polite instead of assertive, 4.5 s instead of 8 s, no actions, covers the controls
- Spec (`ux-a11y.md:103`): `role="alert"`, top strip below header, Retry + Dismiss buttons, 8 s auto-dismiss only if unfocused/unhovered, draft preserved (draft preservation is the one part that works, `src/main.ts:455-459`).
- Shipped: `#toast` is `role="status"` for errors and successes alike (`index.html:70`, `src/main.ts:274-280`): a send failure is queued politely behind whatever else is speaking. Lifetime is 4.5 s flat — no hover/focus hold — while the user is by definition in the textarea composing; a screen-reader user who misses the polite announcement gets no second chance and no keyboard-reachable Retry/Dismiss (none exist). Position is a bottom overlay (`src/style.css:187-189`) superimposed on the composer/controls. Message is raw `String(e)` including up to 200 chars of HTTP body (`src/main.ts:453,459`). Text is also set while `hidden`, then unhidden (`src/main.ts:275-277`) — an ordering some SR/browser pairs miss entirely.
- Fix: `role="alert"` for errors (separate polite path for success), 8 s minimum with hover/focus hold, Retry/Dismiss buttons in Tab order after the header, top-strip placement per spec, humanised message with detail secondary.

### UX-15 [P1] Composer: generic label, hint only in vanishing placeholder, no sending/sent states
- Spec (`ux-a11y.md:104,185-188`): label "Send a prompt to {title}", `aria-describedby` hint, target shown, "Sending…"/"Sent ✓" states, textarea disabled during send.
- Shipped: label is the static "Message to selected session" (`index.html:41`) — the actual recipient lives in a separate span (`index.html:44`, `src/main.ts:346`) that is not programmatically associated, and visually truncates (`src/style.css:169`), so "which session am I about to prompt?" is unanswerable by ear and unreliable by eye (wrong-session sends are the failure mode). The Enter/Shift+Enter hint exists only as placeholder text (`index.html:42`) — unstyled placeholder contrast on `rgba(0,0,0,.35)` over the panel, gone the moment the user types, never exposed via `aria-describedby`. No "Sending…" label, no disabled-during-send textarea, no "Sent ✓"; instead the polite toast stack of UX-14. Disabled state still shows placeholder "Message…", implying usability (empty copy should read "No session selected" per spec).
- Fix: dynamic `aria-label`/`aria-labelledby` including the title, a real hint element wired with `aria-describedby`, sending/sent button states per spec, correct disabled placeholder.

### UX-16 [P1] Dimensions (see verdict section): pill height 2.44× spec is the headline deviation
- Covered in the verdict section above. Rated P1 because the pill is the default, always-visible surface: every user pays the 88 px tax in every application, for a two-line layout that adds no information over the spec's single row.
- Fix: single-row pill at 36 px height (cat 28, count, divider, timer), panel to 360 px wide; if a taller pill is truly wanted, amend the spec with a reason instead of silently shipping 2.4×.

## P2 — moderate defects

### UX-17 [P2] Motion under `prefers-reduced-motion`: progress bar keeps sliding; sleeping "z z z" vanish entirely
- `src/style.css:117-119` kills animations only under `.cat-host *`. The refresh progress span (`src/style.css:142-143`) is outside it and keeps sliding forever for reduced-motion users (spec `ux-a11y.md:272`: no slides/spins anywhere). Conversely `.z` starts at `opacity:0` and is only revealed by its float animation (`src/style.css:107,115`); with animations off the zzz are invisible instead of the contract's static 80% (`cat-design.md:123-125`). Judgement on zzz: **not acceptable as shipped** — closed eyes still hint at sleep, so idle remains guessable, but the contract explicitly requires the static zzz and the fix is one line; "acceptable degradation" would require the CSS to actually render them.
- Fix: include `.progress span` in the reduce block (static bar or hidden); in the reduce block set `.cat-host .z { opacity:.8; animation:none }`.

### UX-18 [P2] Size slider: resizes the window under the user's pointer, out-of-spec range, no numeric readout
- `applyScale` (`src/main.ts:86-89`) sets root font-size **and** invokes a Tauri window resize on every `input` event (`src/main.ts:521-524`): the thumb you're dragging changes size/position mid-drag, and the `flex-wrap` controls (`src/style.css:177`) reflow around it. Range is 80–160 (`index.html:52`) vs spec 80–140 with panel clamped 300–420×420–560 (`ux-a11y.md:93`); at 160% the panel is 531×800 and the pill 141×141 — "tiny" is gone. Neither slider shows its value anywhere (no readout element, no `aria-valuetext`; the static names "Widget size percent"/"Widget opacity percent", `index.html:52,55`, announce a noun instead of a value). Slider travel is 83 px (`src/style.css:180`) for an 80-point range — roughly 1 px per percent.
- Fix: debounce/apply on `change` (or pause hit-testing churn during drag), clamp 80–140 with window clamps, visible tabular readouts + `aria-valuetext="{n} percent"`, wider flex-1 tracks.

### UX-19 [P2] Corner snap: no radiogroup, no checked state, glyph-only names, 21 px targets, invented option
- Spec (`ux-a11y.md:91,191`): radiogroup, five named options incl. Float, `aria-checked`, roving tabindex, 38×28 buttons, selected styling.
- Shipped: `role="group"` (`index.html:59`) of five plain buttons named only by glyphs ⤢⤒⤡⤣⤤ (`index.html:60-64`) with hover-only `title`s — screen readers announce glyph names ("north east arrow" at best, tofu/noise at worst); **no button carries any checked/pressed/selected state and no CSS styles a selected snap button**, so current position is knowable by neither ear nor eye. `top-center` replaces spec's `Float`. Height computes to ~21 px (0.8 rem glyph + 0.18 rem padding, `src/style.css:183`) — below the 24 px WCAG 2.5.8 minimum and the spec's 28 px corner floor. Failures are swallowed silently (`src/main.ts:540`).
- Fix: real radiogroup with `aria-checked`, sentence `aria-label`s, roving tabindex + arrow keys, selected styling, ≥28 px targets, visible "Snap to" label, feedback on invoke failure.

### UX-20 [P2] Targets and type below stated minimums; scale-down shrinks everything below spec floors
- Spec: nothing below 11 px (`ux-a11y.md:46`); targets never below 32 px primary / 28 px corner at any scale (`ux-a11y.md:93`).
- Shipped: hint is 0.68 rem ≈ 10.9 px at scale 1.0 (`src/style.css:184`). Header icon buttons compute to ~27 px tall (default button padding `src/style.css:39`); expand chevron ~27×30 (UX-09); snap ~21 px (UX-19); native checkboxes (`index.html:57-58`) present a ~13 px box with a label row ~16 px tall. Because `applyScale` scales the root font (`src/main.ts:87`), the 80% end of the size slider multiplies *all* of these by 0.8 — hint at 8.7 px, snap buttons ~17 px — directly violating the "never below" clause.
- Fix: enforce min heights in CSS independent of the scale variable; raise hint to ≥11 px at scale 1.0; replace native checkbox hit areas with ≥24 px (ideally 32/28 px) labelled targets.

### UX-21 [P2] Essential boundary fails non-text contrast; focus ring clips at the window edge; token palette silently replaced
- Spec tokens (`ux-a11y.md:39,223`): 1 px outer border `#6B768C` ≥3:1 both sides. Shipped border is `rgba(242,213,167,.22)` (`src/style.css:5`): recomputed 1.79:1 against its own card — the essential boundary of an always-on-top widget fails 1.4.11 against the surface it bounds, and over mid-tone/photo app content it disappears asymmetrically. The focus outline (`src/style.css:43-45`, offset 1 px) is drawn around edge-docked buttons (chevron at the pill's right edge) where `overflow:hidden` on `body` (`src/style.css:25`) clips it. The entire spec palette (cool dark card `#14161C`, accent `#7DD3FC`) was replaced by a warm brown palette without updating the spec's contrast table: at 100% opacity most shipped pairs do pass (dim 7.98:1, ink 12.1:1 over white — verified), but the verification basis in the spec no longer describes the product, and the failures in UX-10 (opacity) and here (border) are invisible to anyone trusting `ux-a11y.md:213-225`.
- Fix: opaque border token verified ≥3:1 vs card and vs white/black; inset focus ring for edge controls; either revert to spec tokens or re-issue the contrast table for the warm palette.

### UX-22 [P2] Empty state: not focusable, no instruction, conflated copy
- Spec (`ux-a11y.md:101,140`): empty container is a Tab stop (`tabindex="0"`) with heading + "Start an agent in OpenCode and it will appear here."
- Shipped: `<p hidden>` (`index.html:38`) shows "No sessions running right now. The cat is napping." — charming, instruction-free, and (per UX-13) also used for offline. It is not focusable: a keyboard user Tabbing an empty panel lands on disabled textarea/send (skipped) and then the sliders, with no stop that explains the emptiness.
- Fix: focusable empty container with heading + instructional subtext; separate offline copy (UX-13).

### UX-23 [P2] Header drag region: double-click toggle missing, drag surface swallows meaning, button name lies
- Spec (`ux-a11y.md:123`): drag regions with `grab` cursors, 4 px movement threshold, double-click header toggles expand/collapse, buttons stop propagation.
- Shipped: `-webkit-app-region: drag` on pill and header with `no-drag` on buttons (`src/style.css:57-59,134-136`) is the correct mechanism and is wired in both HTML (`index.html:23`) and JS (`src/main.ts:66-67`, redundantly). But: no double-click toggle handler exists; in the pill the drag region covers cat/count/timer, so the primary surface's click affordance is "drag me" (UX-09); the collapse button is named "Collapse to cat" (`index.html:30`) for a mode that doesn't exist (UX-12); refresh/collapse names are fine but the header title area is pure drag with no affordance beyond the hint line at the very bottom (`index.html:66`).
- Fix: double-click toggle; restrict pill drag to a handle or implement threshold-click-to-expand; rename collapse to match actual behaviour.

### UX-24 [P2] Timer/token formats deviate from spec; offline pill timer is erased by the ticker
- Spec (`ux-a11y.md:239-242`): <1 h `mm:ss`; ≥1 h `hh:mm` zero-padded, seconds dropped, 100 h widens pill to 168; tokens whole-k (`48k`), 2-decimal M (`1.05M`); offline timer freezes / `--:--`.
- Shipped (`src/format.ts:4-19`): `h:mm:ss` with unpadded hour and ticking seconds forever (more churn, and at `10:00:00` plus the ⏱ glyph it overflows the fixed pill — `.pill-timer` has no nowrap/ellipsis guard, `src/style.css:67`, so it wraps/clips in an 88 px `overflow:hidden` window); tokens always 1-decimal (`48.0k`, `2.5M`). The `h:mm:ss` choice is defensible as information, but it is *undeclared*: SR spoken forms ("1 hour 5 minutes") don't exist at all (UX-06), so sighted and SR formats diverge by invention rather than spec. Worse, `renderPill` writes "OpenCode not found" into the timer (`src/main.ts:353`) and `tickTimers` — called immediately after in the same refresh (`src/main.ts:411`) and every 500 ms — overwrites it with `""` when nothing is running (`src/main.ts:381`). The offline pill therefore shows count "offline" over a blank timer, and the empty pill shows blank instead of spec's `00:00`.
- Fix: adopt spec formats or amend the spec to `h:mm:ss` with a widening rule; guard the timer field (nowrap, min-width); stop `tickTimers` from clobbering offline/empty states.

### UX-25 [P2] Cat visual contract deviations (`cat-design.md` state table)
- Contract: `viewBox 0 0 100 100` (shipped `140×112`, `src/cat.svg:1`); face/mouth geometry changes per state (shipped: one omega mouth for all states, `src/cat.svg:49`); cheeks only in `done` (shipped: both cheeks always, `src/cat.svg:55-56`); one centred front paw (shipped: two paws, both kneading, `src/cat.svg:59-60`, `src/style.css:97-98`); offline shows flat-line eyes (shipped: offline hides open/closed/happy eyes and shows brows — an eyeless face, `src/style.css:86-87` — there is no `.eyes-flat` artwork); offline ears flatten ∓32° in opposite directions (shipped: both ears `rotate(14deg)`, same direction, `src/style.css:104-106`); worried right ear +27° (shipped −16°, `src/style.css:103`). States remain *mostly* distinguishable by eyes/brows, so this is P2 not P1 — but the shipped cat is a different character from the contracted one, and the offline face reads as broken rather than "disconnected".
- Fix: align artwork/classes to the contract table, or amend `cat-design.md` to bless the new cat — including a real flat-eyes variant and opposite-sign offline ears.

### UX-26 [P2] Selected vs hovered rows are near-identical; row heights are unstable
- Selected row: `rgba(238,189,130,.18)` + 1 px accent border (`src/style.css:152`). Hover (any button): `rgba(255,255,255,.16)` (`src/style.css:41`). At 48 px these read as the same wash; the spec's 3 px accent left bar (`ux-a11y.md:84`) is absent, so "which session am I sending to" (compounded by UX-15) depends on a border tint. Titles clamp to 2 lines (`src/style.css:153`) vs spec's fixed 52 px rows/1-line truncate: row heights vary by title length, the visible-row count is whatever fits, and meta (`src/style.css:154`, no nowrap/truncation on the left span) can wrap and grow a row further — each rebuild (UX-03) can reshuffle the list geometry under the pointer.
- Fix: left-bar selected indicator distinct from hover; fixed row height with 1-line ellipsis on title and meta.

### UX-27 [P2] Silent Tauri failures leave lying UI; settings persistence is partial
- `set_always_on_top`, `set_click_through`, `snap_corner` all end in `.catch(() => {})` (`src/main.ts:530,534,540`): on failure the checkbox/button shows a state that is not true, with no toast, no revert, no log surface. On relaunch, always-on-top is hardcoded `checked` (`index.html:57`), click-through unchecked, snap position unstored — while scale/opacity persist (`src/main.ts:77-78`). Spec requires snap persistence and switch-as-only-feedback *with* revert on click-through failure (`ux-a11y.md:234-235`).
- Fix: revert the control and toast/announce on invoke failure; persist ontop/snap (and click-through must never persist as on).

### UX-28 [P2] Progress bar churns layout every poll
- Every refresh (3 s poll + events) shows the progress bar then hides it (`src/main.ts:389,424`); its margins (`src/style.css:141`, ~11 px total) push the session list down and release it three seconds later, forever, in peripheral vision. It has `role="progressbar"` with no value attributes (`index.html:33`) — indeterminate is acceptable ARIA, but a background poll indicator that blinks the layout is pure cost; spec has no such element on the poll path.
- Fix: reserve its height permanently, show it only for user-initiated refresh, or remove it for background polls.

### UX-29 [P2] `title`-attribute dependence and uncopyable error text
- Icon-button meaning frequently lives only in native `title` (snap buttons UX-19, permission badge UX-11, refresh `index.html:29`): keyboard focus does not reliably summon native titles, touch never sees them, and the spec's 700 ms `role="tooltip"` + `aria-describedby` system (`ux-a11y.md:108`) does not exist. Separately, `user-select:none` on `body` (`src/style.css:26`) makes the panel status line and error toast (raw HTTP detail, UX-14) unselectable/uncopyable for sighted users — the one text a frustrated user most wants to copy into a bug report.
- Fix: real `aria-label`s everywhere (no title-only names); `user-select:text` on status/toast/error surfaces.

## P3 — minor

### UX-30 [P3] Disabled/placeholder dimming compounds below legibility
- `button:disabled {opacity:.4}` (`src/style.css:42`) and `textarea:disabled {opacity:.55}` (`src/style.css:167`) stack multiplicatively with the app-opacity slider (UX-10): at slider 88% + disabled 0.4, text is ~35% effective — disabled controls are WCAG-exempt, but here the user must still read *why* (placeholder, target line) to recover. Placeholder colour is never styled (browser default grey on near-black textarea, `src/style.css:164`) and likely fails 4.5:1; it's also the only place the Enter hint lives (UX-15).
- Fix: style `::placeholder` to the dim token (verified), reduce disabled opacity floor, don't compound with app opacity.

### UX-31 [P3] Hover is unconditional; glyph iconography is font-dependent
- `button:hover` (`src/style.css:41`) has no `@media (hover:hover)` guard (spec `ux-a11y.md:108`) — sticky hover on touch-capable laptops. Iconography is bare Unicode glyphs (‹ › ↻ ■ ⤢⤒⤡⤣⤤ ⏱, `index.html:18,29-30,45,60-64`, `src/main.ts:381`): the ⏱ in particular renders as a colour emoji on Windows, off-palette and inconsistently sized; snap glyphs risk tofu boxes in fonts lacking them (the contract's "no emoji" spirit, `cat-design.md:8`, is violated by the timer glyph at least).
- Fix: gate hover behind `hover:hover`; use inline SVG icons or text labels for the timer/snap controls.

### UX-32 [P3] Copy/name debris
- "Collapse to cat" for a pill collapse (`index.html:30`, UX-12/UX-23); slider names "Widget size percent" (`index.html:52,55`); switch labels "On top"/"Click-through" vs spec names `ux-a11y.md:190`; panel status leaks version/endpoint strings (`src/main.ts:403-407`) into a truncating line; pill count "0 running"/"offline" as prose (`src/main.ts:352,358`) vs spec numeric count; initial pill count "…" (`index.html:14`) announces as punctuation; a toast raised in the panel remains painted over the pill if collapsed within its 4.5 s (`index.html:70` is outside both sections); hover styles and 1 px focus offset at window edges (UX-21) round out the debris.
- Fix: one copy pass against `ux-a11y.md:177-195` name templates; hide/dismiss toast on collapse.

---

## Counts

| Severity | Count | IDs |
|---|---|---|
| P0 | 4 | UX-01 – UX-04 |
| P1 | 12 | UX-05 – UX-16 |
| P2 | 13 | UX-17 – UX-29 |
| P3 | 3 | UX-30 – UX-32 |
| **Total** | **32** | |
