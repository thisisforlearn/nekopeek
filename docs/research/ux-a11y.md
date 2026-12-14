# nekopeek — UX + accessibility spec

A tiny always-on-top Windows widget (Tauri + web) showing OpenCode V2 agents. All sizes below are CSS/logical px at size scale `1.0` (handled by Tauri/Windows DPI scaling); multiply by the size scale unless a minimum is stated. The widget window itself is transparent — every visible surface is a card with its own solid-ish backdrop (see §7).

## 1. States at a glance

| State | Trigger | Surface | Focus on entry |
|---|---|---|---|
| Pill (default) | Launch; Esc / chevron-click from expanded | 128–160 × 36 pill | Pill button |
| Expanded | Click/Enter on pill; `Alt+↓` in pill | 360 × 500 card | Selected session row (or empty-list container) |
| Expanded + offline banner | Server connection lost | 360 × 500, banner inserted under header, list scrolls | Unchanged (no focus steal) |
| Error toast | Failed send | Overlay strip at top of expanded card, 8s or dismiss | Unchanged (no focus steal) |
| Cat-only (do not disturb) | Moon toggle in expanded header; tray menu | 36 × 36 circle, cat face only | Cat button |
| Empty | No running sessions | Pill shows `0` / `00:00`; expanded shows empty panel | Empty-list container |

## 2. Design tokens

### 2.1 Colour (single dark card theme in v1, regardless of Windows theme or the app underneath)

| Token | Hex | Use |
|---|---|---|
| `--np-bg` | `#14161C` | Card/pill background (alpha ≥ 0.88, see §7) |
| `--np-bg-elevated` | `#1B1E26` | Row hover, textarea, tooltip bg |
| `--np-bg-hover` | `#232733` | Button hover, active switch track |
| `--np-bg-selected` | `#1E2B3D` | Selected session row, checked corner button |
| `--np-bg-active` | `#2A3040` | Pressed buttons |
| `--np-text` | `#F5F7FA` | Primary text |
| `--np-text-2` | `#C6CDD9` | Secondary text (meta, agent/model) |
| `--np-text-3` | `#A0A9B8` | Muted text (hints, values, disabled) |
| `--np-accent` | `#7DD3FC` | Focus ring, selected bar, slider thumb, links |
| `--np-accent-strong` | `#0369A1` | Send button bg, switch-on track (white text on it) |
| `--np-accent-strong-hover` | `#075985` | Send hover |
| `--np-running` | `#34D399` | Running dot (always paired with text/icon, never colour-alone) |
| `--np-waiting` | `#FBBF24` | Waiting-for-input dot |
| `--np-error-bg` | `#35181F` | Error toast bg |
| `--np-error-text` | `#FECACA` | Error toast text, error border `#FCA5A5` |
| `--np-warn-bg` | `#33270B` | Offline banner bg |
| `--np-warn-text` | `#FDE68A` | Offline banner text |
| `--np-border-outer` | `#6B768C` | 1px widget outer border (essential boundary) |
| `--np-divider` | `#343B4D` | Internal dividers (decorative structure) |
| `--np-cat-face` | `#FFD9A0` | Cat face circle; features `#2B2118`, ears `#FFB86B` (decorative SVG) |

### 2.2 Type, shape, shadow

- Font stack: `"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif`; timer/tokens: `"Cascadia Mono", "IBM Plex Mono", ui-monospace, monospace` with `font-variant-numeric: tabular-nums`.
- Pill count 16px/700; pill timer 13px; header title 13px/600; session title 13px/600, line-height 16px; meta (agent·model·tokens) 11.5px, line-height 14px; composer 13px, line-height 18px; control labels 12px; hints 11px. Nothing below 11px.
- Radii: pill 18px (fully round at 36px height); card 14px; rows 10px; textarea 8px; buttons 8px; switches pill.
- Card shadow: `0 8px 24px rgba(0,0,0,.45), 0 2px 6px rgba(0,0,0,.35)` — required so the boundary reads over busy/light app content.
- Spacing unit 4px; internal gaps 4/6/8/12px only.

## 3. Exact layouts

### 3.1 Pill (collapsed, default) — height 36, width auto 128–160

Card: padding `4px 10px 4px 6px`, gap 6, radius 18, one `<button>` filling the pill (whole pill is the target).

| Element | Size | Detail |
|---|---|---|
| Cat face | 28 × 28 circle | SVG `aria-hidden`; status dot 8×8 overlaid bottom-right of cat (2px ring in card bg); sleeping closed-eye variant when empty, wide-eye when running |
| Running count | min-width 18 (1 digit) / 26 (2 digits), centred | 16px/700 `#F5F7FA`; `aria-hidden` (in button label instead) |
| Divider | 1 × 16 `#343B4D` | `aria-hidden` |
| Longest timer | 44 wide, right-aligned | 13px mono; `aria-hidden` (in label; see §6) |

Width math at 1 digit: 6 + 28 + 6 + 18 + 6 + 1 + 6 + 44 + 10 = 125 → window 128. Two-digit count → 136. Offline: dot becomes amber with a slash ring, timer freezes at last value in `#A0A9B8`, or `--:--` if never connected. Empty: count `0` in `--np-text-3`, timer `00:00` in `--np-text-2`.

### 3.2 Expanded panel — 360 × 500

Sections top→bottom (heights include their padding; dividers are inside section height):

| Section | Height | Layout |
|---|---|---|
| Header | 44 | Padding `0 8px 0 10px`, gap 8: cat 28×28 (decorative here), title block ( "nekopeek" 13/600 over status line 11px `--np-text-3`, e.g. "3 running" / "Offline"), spacer, Do-not-disturb icon button 32×32, Collapse (chevron-up) button 32×32 |
| Sessions label | 24 | Padding `0 12px`; "SESSIONS · 3 RUNNING" 11px/600 letterspacing .4px `--np-text-2`; right-aligned "Longest first" 11px `--np-text-3`, `aria-hidden` (fixed sort, not a control) |
| Session list | 176 | Padding `6px 8px`, rows 52 high, gap 4 → 3 full rows visible, scrolls beyond; custom thin scrollbar 8px, `scrollbar-color` muted on transparent |
| Composer | 80 | Padding `8px 12px`; row 1 (16 high): "To: {session title}" 12px/600 truncated (max-width 200) + right hint "Enter ↵ send" 11px `--np-text-3`; row 2: textarea flex-1 (256 wide) 40 high, padding `10px`, 2 visible lines, + Send button 72 × 40, gap 8 |
| Controls ("Display") | 154 | Padding `8px 12px`: heading "DISPLAY" 11px/600 (16 high); Size slider row 22; Opacity slider row 22; toggles row 28; corner-snap row 28 (see below) |
| Footer status | 22 | Padding `0 12px`; left: connection/draft state 11px `--np-text-3` ("Connected", "Draft saved", "Offline — showing last known"); right: "Ctrl+Alt+N" hint 11px `--np-text-3`, `aria-hidden` |

Session row (52 high, padding `8px 10px`, radius 10, gap 8):

- Left status column 12 wide: 8×8 status dot centred vertically + sr-only state word.
- Text column flex-1, two lines: line 1 = title 13/600 `--np-text`, truncate 1 line; line 2 = meta 11.5px `--np-text-2`: `agent · model · 48.2k tok`, truncate 1 line.
- Right column 52 wide, right-aligned: elapsed mono 12px `--np-text-2` (line 1), tokens are in meta; nothing else.
- Selected row: bg `--np-bg-selected`, 3px left bar `--np-accent` inside radius, title stays `--np-text`.

Controls detail (inner width 334 at 1.0):

- **Size slider**: label "Size" 64 wide; `<input type=range>` flex-1 (226); value "100%" 36 right-aligned tabular. Range 80–140%, step 5, default 100.
- **Opacity slider**: identical geometry. Range 88–100%, step 2, default 96 (see §7 for why the floor is 88). Value "96%". This sets the card background alpha; it is *not* CSS root opacity.
- **Toggles row**: two groups of 163: switch 36×20 (knob 14, travel 16) + gap 8 + label 12px: "Always on top" / "Click-through". Native checkbox visually hidden + styled, or `role="switch"` button — see §6.
- **Corner snap**: label "Snap to" 64 wide + radiogroup of 5 buttons 38×28, gap 6: `Top-left`, `Top-right`, `Bottom-right`, `Bottom-left`, `Float`, each with a corner glyph icon (aria-labels in §6). Checked button: bg `--np-bg-selected`, text `--np-accent`, 1px border `--np-accent`.

Size scale: `--np-scale` = slider/100 applied to a root font-size multiplier and to window dimensions (pill height `36×S` clamped 32–44; expanded width `360×S` clamped 300–420, height `500×S` clamped 420–560). Hit targets never drop below 32px (primary controls) / 28px (corner buttons) regardless of scale.

### 3.3 Cat-only (do not disturb)

Window 36 × 36, radius 18, padding 4: only the 28×28 cat face, centred; a 12px moon badge (`#232733` circle, `#FDE68A` moon glyph) overlaid top-right. No count, timer, dot, text. Click → pill (first click), click again → expanded. Exit also via tray menu / `Ctrl+Alt+N`.

### 3.4 Empty, offline, error surfaces

- **Empty panel** (replaces list area, same 176 height): padding 24, centred column gap 8: sleeping cat 40×40, "No running sessions" 14/600 `--np-text`, subtext 12px `--np-text-2` "Start an agent in OpenCode and it will appear here." Composer textarea and Send `disabled`, placeholder "No session selected"; label row reads "No session selected".
- **Offline banner** (inserted under header, 32 high, bg `--np-warn-bg`): warning-triangle icon 16 + text "Connection lost — retrying…" 12px `--np-warn-text` (1 line, truncate) + Retry button 64×24 (border `#FDE68A`, text `--np-warn-text`) right-aligned. List shifts up (rows scroll); rows keep full-strength text but elapsed values freeze and footer reads "Offline — showing last known (12:47)". Composer disabled; Send disabled. Banner has no live-region role of its own — connection changes go through the throttled live region (§6).
- **Error toast** (failed send): absolute strip inside card top, below header, inset `8px 12px`, min-height 44, padding `8px 10px`, radius 10, bg `--np-error-bg`, 1px border `#FCA5A5`, gap 8: error icon 16 (`#FCA5A5`), text column flex-1 (message 12.5px `--np-error-text` + optional detail 11.5px, max 2 lines, truncate), Retry button 56×28, Dismiss × button 32×32. Draft text is **kept** in the textarea; selection unchanged. Synthesised spec: `role="alert"`. Auto-dismiss after 8s only if it has no focus and the pointer is not over it; otherwise stays until dismissed.
- **Sending state**: Send button disabled, label "Sending…" with a 12px spinner (static "…" if reduced motion); textarea read-only-ish (disabled) during send; on success the button briefly shows "Sent ✓" for 2s (visual only) and the draft clears.

## 4. Interaction states

Global rules: `:focus-visible` = `outline: 2px solid #7DD3FC; outline-offset: 2px` on every interactive element; never remove outline without replacement. Hover styles apply only to pointer-fine devices. Icon-only buttons get a tooltip after 700ms hover/focus (11px, bg `--np-bg-hover`, border `--np-divider`, padding `4px 8px`, radius 6), `role="tooltip"` wired via `aria-describedby` when shown; tooltip is never the only source of the name (`aria-label` always present).

| Component | Hover | Focus-visible | Active/pressed | Disabled | Selected/checked |
|---|---|---|---|---|---|
| Pill button | bg `--np-bg-hover`; cat ears wiggle (motion permitting) | Accent outline (inset −2 within card) | bg `--np-bg-active`, content translateY(1px) | n/a | `aria-expanded=true` in expanded state (equivalent collapse button shows chevron rotated 180°) |
| Icon buttons (DND, collapse, dismiss) | bg `--np-bg-hover`, icon `--np-text` | Accent outline | bg `--np-bg-active` | `--np-text-3` icon, no hover bg | DND on: moon filled `#FDE68A` |
| Session row | bg `--np-bg-elevated`, cursor pointer | Accent outline + bg `--np-bg-elevated` (selection bar remains distinct) | bg `--np-bg-hover` | Offline: bg unchanged, cursor default | bg `--np-bg-selected` + 3px accent left bar, `aria-selected=true` |
| Textarea | border `#4A5468` | border `--np-accent` + accent outline offset 1 | — | bg `--np-bg-elevated`, text `--np-text-3`, placeholder "No session selected" | Send-error: border `#FCA5A5` + toast (icon+text, not colour alone) |
| Send button | bg `--np-accent-strong-hover` | Accent outline | bg `#0C4A6E`, translateY(1px) | bg `--np-bg-hover`, text `--np-text-3`, `disabled` | n/a |
| Range sliders | Thumb 16→18px (motion permitting) | Accent outline around thumb/track | Thumb filled `--np-accent` | n/a (always enabled) | n/a |
| Switches | Track lightens to `#454E63` (off) / hover-strong (on) | Accent outline around 36×20 track | Knob at destination, no slide if reduced motion | n/a | On: track `--np-accent-strong`, knob white at right; `aria-checked=true` |
| Corner buttons | bg `--np-bg-hover`, text `--np-text` | Accent outline | bg `--np-bg-active` | n/a | bg `--np-bg-selected`, border/text `--np-accent`, `aria-checked=true` |

Status is never colour-alone: running dot = `●` shape + "Running" sr text + cat eyes open; waiting = amber dot + "Waiting" text; error/offline = icon + words.

Dragging: pill/header non-button areas are drag regions (`cursor: grab`, `grabbing` while dragging); movement threshold 4px so a click still expands; double-click header toggles expand/collapse. Buttons inside drag regions keep `cursor: pointer` and stop propagation.

Always-on-top off: window may be occluded by the focused app; the widget must not steal activation/focus when other windows come forward. Click-through on: see §8 workflow.

## 5. Keyboard support

Not a modal dialog: **no focus trap**. Tab moves through the widget in DOM order (§5.1) and then out to the next window; Esc is the way back to the pill. Every action is keyboard-reachable.

### 5.1 Tab order

Collapsed (pill or cat-only): **1 stop** — the pill/cat button.

Expanded, in order:

1. Do-not-disturb toggle (header moon button, `aria-pressed`)
2. Collapse button (chevron)
3. Retry button — only present when offline banner is shown
4. Session listbox (one stop; roving tabindex on options) — or the empty container (`tabindex="0"`) when there are no sessions
5. Composer textarea
6. Send button
7. Size slider
8. Opacity slider
9. Always-on-top switch
10. Click-through switch
11. Corner radiogroup (one stop; roving tabindex)
12. Error-toast Retry, then Dismiss — only while toast is visible (DOM position: directly after header, so it is reached early; focus is never moved into it automatically)

### 5.2 Keys

| Context | Key | Behaviour |
|---|---|---|
| Pill | `Enter` / `Space` | Expand; focus moves to selected session row |
| Pill | `Alt+↓` | Expand (same as above) |
| Expanded | `Esc` | 1st press: dismiss error toast if visible; next press: collapse to pill, focus returns to pill button. Draft text is preserved per session. While click-through grace countdown is showing, Esc cancels activation instead |
| Listbox | `↓` / `↑` | Move + select next/previous session (selection follows focus); stops at ends (no wrap) |
| Listbox | `Home` / `End` | First / last session |
| Listbox | `PageDown` / `PageUp` | Move by visible page (3 rows) |
| Listbox | Type-ahead (letters, 500ms buffer) | Jump to next title starting with that prefix |
| Listbox | `Enter` / `→` / `Space` | Move focus to composer (selection unchanged) |
| Composer | `Enter` | Send prompt (preventDefault) |
| Composer | `Shift+Enter` | New line |
| Composer | `Ctrl+Enter` | Send (alternative if Enter-newline is preferred by the platform) |
| Composer | `Ctrl+↑` | Return focus to session list |
| Sliders | `←`/`→` `↑`/`↓` `Home` `End` | ±step (5% size, 2% opacity), min, max — native range behaviour |
| Switches / buttons | `Space` / `Enter` | Toggle / activate (native button behaviour; switches are `<button role="switch">` or styled checkboxes) |
| Corner radiogroup | `←`/`→`/`↑`/`↓` | Move + check; `Space` checks focused (roving tabindex pattern) |
| Global (Tauri accelerator `Ctrl+Alt+N`) | Toggle expand/collapse; also exits DND and cancels/undoes click-through. Registration failure must be surfaced in footer text ("Hotkey unavailable — use tray") and click-through must refuse to activate (see §8) | |

Focus return rules: collapse (any method) → focus pill button. Entering DND → focus cat-only button. Exiting DND by click → pill; by keyboard → pill, focus on pill button. Mouse expansion also moves focus to the selected row so screen-reader and keyboard users land in the same place.

## 6. ARIA, names, and the live region

### 6.1 Roles and labels

| Element | Role / semantics | Accessible name (template) |
|---|---|---|
| Widget root | `role="region"`, `aria-label="Nekopeek agent monitor"` | — |
| Pill | Native `<button>`, `aria-expanded`, `aria-controls="np-panel"` | "Nekopeek, 3 agents running, longest running 12 minutes 47 seconds" (collapsed); collapsed-empty: "Nekopeek, no agents running"; offline appends ", connection lost". Cat SVG, count, timer, dot are `aria-hidden="true"` |
| Cat-only button | Native `<button>`, `aria-pressed="true"` on the DND toggle it represents | "Nekopeek, do not disturb on, 3 agents running hidden. Activate to show timer" |
| Expanded panel | `role="region"`, `aria-labelledby` → header title | Collapse button keeps `aria-expanded="true"` + name "Collapse session list" |
| Session list | `role="listbox"`, `aria-label="Running OpenCode sessions"`, `aria-activedescendant` not used (roving tabindex instead) | — |
| Session option | `role="option"`, `aria-selected` | "{title}, {agent}, {model}, running for 12 minutes 47 seconds, 48,200 tokens" (+ ", selected" by state) — exact numbers, not abbreviations |
| Composer label | `<label>`/ `aria-labelledby` on textarea | "Send a prompt to {title}" |
| Textarea hint | `aria-describedby` | "Press Enter to send, Shift Enter for a new line" |
| Send button | Native button | "Send prompt to {title}" |
| Size slider | Native range, `aria-valuetext="{n} percent"` | "Widget size" |
| Opacity slider | Native range, `aria-valuetext="{n} percent opaque"` | "Widget opacity" |
| Always-on-top / click-through | `role="switch"` (or native checkbox), `aria-checked` | "Always on top" / "Mouse click-through" — state in name via checked state only, not in text |
| Corner snap | `role="radiogroup"` `aria-label="Window position"`; options `role="radio"` `aria-checked` | "Snap to top left corner", "Snap to top right corner", "Snap to bottom right corner", "Snap to bottom left corner", "Floating (not snapped)" |
| DND toggle | Native button, `aria-pressed` | "Do not disturb (cat only)" |
| Offline banner | `role="status"` is **not** used here (would double-announce with live region); plain region with `aria-label="Connection lost, retrying"` on Retry button "Retry connection" | — |
| Error toast | `role="alert"` (implicit assertive) | Text content is the alert; Retry "Retry sending prompt", Dismiss "Dismiss error" |
| Status dots, cat, dividers, decorative icons | `aria-hidden="true" focusable="false"` | Meaning carried by adjacent text/labels |

### 6.2 Live region (polite, throttled)

One visually-hidden region, `role="status" aria-live="polite" aria-atomic="true"`, updated only by the announcer queue:

- **Announce**: session started ("{title} started"), session finished ("{title} finished after 12 minutes"), waiting-for-input transitions ("{title} is waiting for input"), connection lost/restored ("Connection to OpenCode lost" / "Connection restored"), send success ("Prompt sent to {title}"), DND exit summary ("Do not disturb off. 3 agents running"), click-through activation ("Click-through on. Press Control Alt N to undo").
- **Throttle/coalesce**: debounce 700ms; minimum 5s between announcements; duplicates suppressed; if ≥3 events occur within 10s, collapse to a single summary ("5 agents running"); connection changes bypass the queue but still respect a 5s floor except the first. Failed sends are *not* sent here — they use the assertive toast (§3.4) and re-alerting the same failure within 5s is suppressed.
- **Never announce**: per-second timer ticks, token increments, hover/focus changes, slider drag intermediate values (native `aria-valuetext` covers settled keyboard steps), snap position changes.
- **Timer/row labels** are computed fresh at focus time; visual ticking text is `aria-hidden` in the pill, and each row's elapsed span is `aria-hidden` with the full sentence in the option's `aria-label`, so screen readers never chase a changing label mid-read.
- **DND**: announcements are suppressed and queued; on exit, one summary is announced. While collapsed (pill), announcements still fire normally (the user is in another app; polite live regions are the mechanism).

## 7. Colour contrast (WCAG 2.2 AA)

Targets: normal text ≥ 4.5:1 (primary text aims ≥ 7:1), large text (≥18px, or ≥14px bold) ≥ 3:1, UI-component boundaries and focus indicators ≥ 3:1 against adjacent colours (1.4.11 / 2.4.11; focus ring picked at ≥ 8:1 on the card to exceed this comfortably).

**Why the backdrop is mandatory**: the widget floats over arbitrary apps — white documents, black terminals, photos. Text must never sit on the window's transparent pixels. Every text-bearing surface is the card at alpha = `max(userOpacity, 0.88)` over `#14161C`. Worst-case blends: over pure white, effective bg ≈ `#31333A` (0.88·`#14161C` + 0.12·white); over pure black ≈ `#121419`. Ratios below are quoted against the worse (white) blend, rounded down. `backdrop-filter` blur, if used, is decoration only and is never counted toward contrast.

| Pair | Ratio (worst case) | Verdict |
|---|---|---|
| `#F5F7FA` on card | ≥ 13:1 | AAA |
| `#C6CDD9` on card | ≥ 8:1 | AA (AAA large) |
| `#A0A9B8` on card (muted/hints/disabled) | ≥ 5.5:1 | AA normal text |
| `#7DD3FC` on card (accent text, checked corner) | ≥ 6:1 | AA |
| White on `#0369A1` (Send, switch-on) | ≥ 5.5:1 | AA |
| `#FECACA` on `#35181F` (error toast) | ≥ 8:1 | AA |
| `#FDE68A` on `#33270B` (offline banner) | ≥ 8:1 | AA |
| `#34D399` / `#FBBF24` dots on card | ≥ 3:1 (non-text) | AA non-text; state also in words |
| `#6B768C` outer border vs card and vs white/black apps | ≥ 3:1 both sides | AA boundary |
| Focus outline `#7DD3FC` vs card | ≥ 8:1 | Exceeds 3:1 focus target |
| Cat features `#2B2118` on `#FFD9A0` | ≥ 7:1 | Decorative, but passes anyway |

Opacity slider floor rationale: below 88% alpha, `#A0A9B8` small text over a white app drops under 4.5:1. The slider therefore ranges 88–100%; this is a deliberate AA-over-see-through trade-off, stated in the footer hint at values < 92 ("Minimum opacity keeps text readable over bright windows" — shown only when < 92, 11px `--np-text-3`... on card, ≥ 5.5:1). In cat-only mode there is no text, so the floor relaxes to 55% alpha (cat face is decorative; its button label carries meaning). Light-theme widget colours are out of scope for v1; the forced dark card is what makes the over-anything guarantee tractable.

## 8. Controls behaviour notes

- **Size slider**: resizes preserving the snapped corner as anchor (top-right snap keeps the right edge fixed, etc.); list viewport keeps 3 rows by scrolling, never shrinking rows below 52px. Announced natively via `aria-valuetext`; no live-region message.
- **Opacity slider**: changes card alpha only (floor §7); shadow scales with alpha (0.45 → 0.25 at 88%).
- **Always-on-top toggle**: calls Tauri `set_always_on_top`; switch state is the only feedback (polite-announced once, throttled).
- **Click-through toggle**: on activation, show a 5s countdown strip inside the expanded card ("Click-through turning on in 5…4…3… — press Esc or Ctrl+Alt+N to cancel", `aria-live` polite once at start, not per-second), then call `set_ignore_cursor_events(true)`. Refuse to activate if the global-hotkey registration failed. Exit paths: `Ctrl+Alt+N`, tray menu. While click-through is on, the widget is keyboard-inaccessible by design — that is the point of the mode — and the tray icon shows the state. On any error enabling the hotkey, revert the switch.
- **Corner snap buttons**: position the window 8px inside the work area of the monitor containing most of the window; `Float` leaves position untouched. Persist last choice; reapply on launch and on monitor/DPI change.

## 9. Timer and token formatting

- Elapsed `< 3600s`: `mm:ss`, zero-padded both fields (`00:07`, `04:07`, `59:59`). `≥ 3600s`: `hh:mm` (`01:05` = 1h05m, seconds dropped), hours zero-padded to 2, uncapped above (`100:05` widens the pill to its 160 max, then the font holds and the field truncates from the left is **not** allowed — pill max-width grows to 168 in that case). Floor to whole seconds using elapsed-from-start, never accumulated tick counts (no drift).
- Update cadence: pill timer text every 1s; list row elapsed every 1s (visual only, `aria-hidden`); accessible names recomputed on focus (§6.2). Pill timer = longest elapsed among running/waiting sessions; none → `00:00`.
- Spoken form (in labels): "12 minutes 47 seconds", "1 hour 5 minutes", "0 minutes 7 seconds"→"7 seconds".
- Tokens (visual): `< 1000` exact (`842`); `< 10k` 1 decimal (`4.2k`); `< 1M` whole k (`48k`); `≥ 1M` 2 decimals (`1.05M`). Accessible name always uses the exact integer with thousands separators.

## 10. Reduced motion

Honour `prefers-reduced-motion: reduce` in the webview (live-synced from the Windows animation setting where Tauri exposes it) — no user toggle needed:

| Motion | Default | Reduced |
|---|---|---|
| Expand/collapse | Card opacity 0→1 + translateY(−2px→0), 150ms ease-out; chevron rotate 150ms | Instant (opacity only, 0ms) |
| Running dot pulse | Opacity 1↔0.45, 1.6s ease-in-out infinite | Static |
| Cat blink / ear wiggle | Blink every ~4s (120ms), wiggle on pill hover 300ms | Static face variant, no blink/hover motion |
| Error toast entry | Slide-down 180ms ease-out | Fade 0ms (appears in place) |
| Retry/offline spinner | Rotate 1s linear infinite | No spinner; text "Retrying…" static |
| Slider thumb grow, switch knob slide, button press shift | 120–150ms | No transform/size change (state change only) |
| List scrolling to focused row | `behavior: smooth` allowed | `behavior: auto` |

Nothing conveys state by motion alone in either mode (§4). Focus outlines, selected bars, and text are identical in both.

## 11. Do-not-disturb (cat-only) specifics

- Entering (moon toggle or tray): expanded collapses to the 36×36 cat circle; live announcements suppressed and queued; badge pulse stops; the pill timer/count are hidden, not zeroed.
- While in DND: click and `Ctrl+Alt+N` promote cat-only → pill (not straight to expanded) so the user sees the count first; second activation expands fully. `Esc` in cat-only is a no-op (already minimal).
- Exiting: on promotion, announce once via the polite live region: "Do not disturb off. {n} agents running, longest {spoken duration}" — even if nothing changed, so the queued-summary contract is predictable.
- DND state persists across restarts; launch lands in cat-only if it was on.

## 12. Acceptance checklist

- Keyboard-only pass: launch → expand → arrow through sessions → compose → send → adjust every control → snap → Esc back to pill, with visible focus at every step (200% Windows scaling included).
- Screen reader pass (NVDA + Narrator): pill name, listbox navigation, slider values, switch states, one throttled announcement per transition, error toast read once assertively.
- Contrast spot-checks over pure-white, pure-black, and photographic backgrounds at opacity 88% and 100%.
- Reduced-motion pass with Windows animations off: no pulses, slides, spins, or smooth scrolling anywhere.
- Failure drills: kill the OpenCode server mid-session (offline banner, frozen timers, disabled composer, recovery announcement); fail a send (toast, draft intact, Retry succeeds); toggle click-through with hotkey blocked (refuses, switch reverts).

## 13. Summary

1. Nekopeek is a transparent Tauri window whose every surface is a solid dark card (`#14161C`, alpha ≥ 0.88), so text contrast holds over any app.
2. Pill state is 36px tall: 28px cat face with status dot, running count, divider, and longest-elapsed mono timer — one button, one Tab stop.
3. Expanded state is 360 × 500: header, session listbox (3 rows visible, 52px rows), composer, Display controls, and footer status.
4. Sessions show title, agent, model, elapsed, and tokens; the composer sends to the selected session with Enter, Shift+Enter for a new line.
5. Controls are a size slider (80–140%), an opacity slider (88–100%, floored for WCAG AA), always-on-top and click-through switches, and a five-option corner-snap radiogroup.
6. Keyboard model: no focus trap, roving-tabindex listbox with arrows/Home/End/Page keys/type-ahead, Esc collapses with focus returning to the pill, and Ctrl+Alt+N as the global escape hatch.
7. Screen-reader contract: sentence-style labels with exact figures, a single polite live region throttled to one announcement per 5s with burst coalescing, and timer ticks never announced.
8. Contrast targets are WCAG 2.2 AA minimums verified against worst-case blends over pure white and black, with the focus ring and outer border above 3:1 non-text thresholds.
9. Reduced motion removes all pulses, slides, blinks, and spinners; offline freezes timers behind a banner; failed sends raise a non-focus-stealing alert toast that preserves the draft.
10. Do-not-disturb collapses everything to a 36px cat-only circle, suppresses announcements into one exit summary, and promotes stepwise back through the pill.
