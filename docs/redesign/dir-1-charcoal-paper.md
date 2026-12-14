# nekopeek — Direction 1: Charcoal Paper

Status: complete implementation spec. Baseline read before writing:
`src/style.css`, `index.html`, `src/cat.svg`, `docs/research/cat-design.md`.
Scope at 100% widget size: pill 168×66 px, panel 352×500 px, floating
always-on-top over arbitrary bright/dark/photo backgrounds.

Concept: a sheet of warm charcoal paper with cream ink and one thread of
amber. Flat, sharp-cornered, hairline-ruled, like a ticket stub that happens
to be a cat. No glass, no glow, no rainbow. One signature idea runs through
the whole widget: **the amber thread-rule** — a 3 px amber rule pinned to
the left edge of the selected row, echoed by the amber fill of Send and the
amber word "Running". Selection and activity are *words and rules*, never
a coloured dot alone.

Authoring unit: every px value below is at Size = 100%. Implement all
dimensions in rem (px ÷ 16, e.g. 40 px = 2.5rem) so the existing Size
slider, which scales root font-size and window size together, scales the
whole widget proportionally. Type sizes likewise in rem.

---

## 1. Tokens (`:root`)

Drop-in replacement for the current `:root`. Existing variable names are
kept where they exist (`--ink`, `--ink-dim`, `--panel`, `--panel-edge`,
`--accent`, `--accent-ink`, `--danger`, `--ok`, `--radius`) so JS that sets
`--panel-alpha` keeps working; new tokens are additions.

| Token | Value | Role |
|---|---|---|
| `--panel-solid` | `#1C1A17` | Panel/pill base fill. The charcoal paper. |
| `--panel-raised` | `#26221D` | Hover rows, resting buttons, header icon buttons. Also the lightest gradient stop (below). |
| `--panel-sunken` | `#14120F` | Textarea/message input fill (the one sunken surface). |
| `--panel` | `rgba(28, 26, 23, var(--panel-alpha))` | Live panel fill; alpha driven by Opacity slider, mapped `0.78` (slider 78) to `0.97` (slider 100). See §2. |
| `--bg-gradient` | `radial-gradient(130% 100% at 16% -10%, #26221D 0%, #1C1A17 58%, #1A1714 100%)` | The only gradient anywhere. Warm, top-left light. Stops in rgba form at runtime: `rgba(38,34,29,α) → rgba(28,26,23,α) → rgba(26,23,20,α)`. Flat `#1C1A17` is an acceptable fallback and must pass the same contrast table (§2). No other gradients on any element, ever. |
| `--ink` | `#F3EAD8` | Primary text: counts, titles, elapsed, names, timer digits. Warm cream. |
| `--ink-dim` | `#D6C9B0` | Secondary text: status, meta cells, labels, hints. Brighter than the old `#CDBFA9` on purpose (§2). |
| `--ink-faint` | `#BFAF94` | Faint text: directory cell at rest, redundant labels. Restricted use, §2 rules. |
| `--panel-edge` | `rgba(243, 234, 216, 0.14)` (solid equiv. `#3A3732` over panel base) | Hairline borders: pill/panel outline, row borders, input borders, button borders. |
| `--panel-edge-strong` | `rgba(243, 234, 216, 0.28)` (solid equiv. `#58544D`) | Hover row border, scrollbar thumb, dividers that must read at min opacity. |
| `--accent` | `#E8B25C` | The single amber signal. Fills, rules, slider/checkbox accent, selected border, progress bar, Send fill. Graphics only at small sizes (see §2). |
| `--accent-bright` | `#F0C87A` | Amber when used *as text* or as a focus ring: "Running" word, waiting count in status. Lighter step of the same hue so it passes text contrast at minimum opacity. |
| `--accent-ink` | `#241A0E` | Text/icon colour on top of `--accent` fills (Send label). |
| `--accent-wash` | `rgba(232, 178, 92, 0.14)` (solid equiv. `#392F21` over panel base) | Selected-row fill. |
| `--danger` | `#F5B8AC` | Danger *text*: waiting/error words, toast error text, Stop label. |
| `--danger-solid` | `#B6453A` | Danger *fill*: permission badge only. White text on it: 5.38:1. |
| `--ok` | `#B7DB9E` | Done/ready word colour only. Never a fill, never alone (§5). |
| `--radius` | `12px` (0.75rem) | Pill and panel outer corners. Sharper than the current 17.6px. |
| `--radius-row` | `8px` (0.5rem) | Session rows, textarea. |
| `--radius-btn` | `7px` (0.4375rem) | All buttons. |
| `--radius-badge` | `999px` | Permission badge only. The sole pill-shaped element besides the outer shell. |

```css
:root {
  --panel-solid: #1c1a17;
  --panel-raised: #26221d;
  --panel-sunken: #14120f;
  --panel-alpha: 0.97;
  --panel: rgba(28, 26, 23, var(--panel-alpha));
  --ink: #f3ead8;
  --ink-dim: #d6c9b0;
  --ink-faint: #bfaf94;
  --panel-edge: rgba(243, 234, 216, 0.14);
  --panel-edge-strong: rgba(243, 234, 216, 0.28);
  --accent: #e8b25c;
  --accent-bright: #f0c87a;
  --accent-ink: #241a0e;
  --accent-wash: rgba(232, 178, 92, 0.14);
  --danger: #f5b8ac;
  --danger-solid: #b6453a;
  --ok: #b7db9e;
  --radius: 0.75rem;
  --radius-row: 0.5rem;
  --radius-btn: 0.4375rem;
  font-size: 16px;
}
```

Retain from the current stylesheet: `backdrop-filter: blur(6px)` on the
pill, `blur(8px)` on the panel. Blur is cosmetic cohesion only; no contrast
claim in this spec depends on it. The panel background must remain an
rgba-alpha fill (not element `opacity`), so text stays fully opaque when
the user lowers the Opacity slider (§2). No CSS outer shadow: the
168×66 / 352×500 window is exactly the widget box, so a shadow would clip
at the window edge. Separation over bright apps comes from the dark fill,
the hairline edge, and the alpha floor.

## 2. Contrast — computed, not eyeballed

Method: WCAG relative luminance per channel,
`c_lin = c/12.92` if `c/255 ≤ 0.04045` else `((c/255 + 0.055)/1.055)^2.4`,
`L = 0.2126R + 0.7152G + 0.0722B`, ratio `(L_light + 0.05)/(L_dark + 0.05)`.
The "78% over white" case composites the *background only*:
`effective = 0.78 × bg + 0.22 × white` per sRGB channel, text fully opaque
(this matches the rgba-fill technique the app already uses). Effective
backgrounds: `#1C1A17` at 78% → `#4E4C4A`; `#26221D` at 78% → `#56534F`.

| Text token | Hex | on `#1C1A17` | on `#26221D` (lightest stop / raised) | on `#1C1A17` at 78% over white | on `#26221D` at 78% over white |
|---|---|---|---|---|---|
| Primary `--ink` | `#F3EAD8` | **14.53:1** | **13.22:1** | **7.12:1** | **6.43:1** |
| Secondary `--ink-dim` | `#D6C9B0` | **10.62:1** | **9.66:1** | **5.21:1** | **4.70:1** |
| Faint `--ink-faint` | `#BFAF94` | 8.08:1 | 7.36:1 | 3.96:1 ✗ | 3.58:1 ✗ |
| Amber text `--accent-bright` | `#F0C87A` | 10.95:1 | 9.97:1 | 5.37:1 | 4.85:1 |
| Amber graphic `--accent` | `#E8B25C` | 9.06:1 | 8.24:1 | 4.44:1 | 4.01:1 |

Verdicts and binding rules:

- Primary and secondary pass WCAG AA for normal text (4.5:1) in all four
  conditions, including minimum opacity over a pure-white app. This is why
  secondary was lightened from the current `#CDBFA9` (4.71:1 at 78% on
  base, 4.26:1 on raised — a fail) to `#D6C9B0`.
- **Faint fails at minimum opacity.** `--ink-faint` may only carry
  redundant/decorative text (the "Longest" label next to primary timer
  digits, the directory cell when the agent/model cells already identify
  the row, placeholders). It must never be the only carrier of any datum.
  At full opacity it is 8.08:1, so placeholders in the textarea use
  `--ink-dim` anyway for simplicity; faint is reserved for the two named
  redundant spots.
- Selected-row wash lowers secondary contrast: over the wash at 78% over
  white (effective `#645A4D`) secondary computes to 4.13:1, primary to
  5.65:1. Therefore on the *selected* row, agent and model cells escalate
  to `--ink` at weight 600, directory escalates to `--ink-dim`, elapsed
  stays `--ink` (§5). No other row state needs escalation.
- `--accent` as small text is 4.44:1 at minimum opacity — just under AA.
  Amber words ("Running") must use `--accent-bright`; `--accent` is for
  fills, rules, borders and ≥3:1 graphics (it is ≥4.01:1 everywhere above,
  so rules/borders/icons pass the 3:1 graphic bar in all conditions).
- Text on amber fill: `--accent-ink` on `--accent` = 8.91:1. Never put
  white or cream text on amber (1.92:1 / far below bar).
- Permission badge: white `#FFFFFF` on `--danger-solid #B6453A` = 5.38:1.
- Danger text `#F5B8AC`: 10.20:1 on base, 5.00:1 at 78% over white —
  passes in all conditions. Done word `#B7DB9E`: 11.28:1 / 5.53:1 — passes.
- Implementation change required: the current JS maps slider 78 to panel
  alpha 0.76 (`0.68 + (opacity − 0.7) × 0.97`). Change the mapping to
  alpha = slider/100 clamped to [0.78, 0.97], so the computed 78% case is
  the true floor. Do not raise the floor above 0.78 to dodge this table;
  the table is the contract.

## 3. Typography and separation

Stack (Windows-first, system fonts only, no webfont download for a
tray widget):

```css
font-family: "Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, "Helvetica Neue", sans-serif;
```

Mono (directory cell and version only):
`"Cascadia Mono", "Cascadia Code", Consolas, monospace` at 11px.

Weights available in the stack: 400, 600, 700 only. Do not use 650/800;
they synthesis-render inconsistently across Windows builds. All numerals
that tick (pill timer, row elapsed) get `font-variant-numeric: tabular-nums`.
No letter-spacing anywhere except −0.01em on the two big display lines
(pill count, panel name). No uppercase text, no tracking-wide micro-labels,
except the brand wordmark `nekopeek` stays lowercase as-is.

### Type table (px at 100%, line-height, weight, colour)

| Role | Size / LH | Weight | Colour | Notes |
|---|---|---|---|---|
| Pill count | 15px / 18px | 600 | `--ink` | "3 running", "12 running", or the single word "Offline". Ellipsis if needed; never wrap. |
| Pill timer | 12px / 15px | label 400, digits 600 | label `--ink-dim`, digits `--ink` | Format: `Longest` + space + `12:04`. See §4 for the empty-timer cases. |
| Panel name | 15px / 19px | 700 | `--ink` | "nekopeek". −0.01em. |
| Panel status | 12px / 16px | 400 | `--ink-dim` (waiting clause `--danger`) | Sentence case prose (§3.1). 1 line, ellipsis. |
| Row title | 13px / 18px | 600 | `--ink` | Max 2 lines, ellipsis (§5). |
| Row status word | 11px / 16px | 600 | per state (§5) | "Running" in `--accent-bright`, never amber `--accent`. Fixed right-aligned slot. |
| Row meta: agent | 12px / 16px | 600 | `--ink-dim` (selected: `--ink`) | |
| Row meta: model | 12px / 16px | 400 | `--ink-dim` (selected: `--ink`) | |
| Row meta: directory | 11px / 16px | 400, mono | `--ink-faint` (selected: `--ink-dim`) | Truncates first (§3.1). |
| Row meta: elapsed | 12px / 16px | 600 | `--ink` | Tabular, right-aligned, fixed 44px slot. Never truncated. |
| Composer textarea | 13px / 19px | 400 | `--ink`; placeholder `--ink-dim` | Sentence-case placeholder "Message to the selected session". |
| Composer hint | 11px / 15px | 400 | `--ink-dim` | Two separated chunks (§3.1), no dot join. |
| Composer target | 12px / 16px | 600 | `--ink-dim` | "Select a session" or the session title. Ellipsis. |
| Buttons (Send/Stop) | 13px / 16px and 12px / 16px | 700 / 600 | `--accent-ink` on amber / `--danger` ghost | §5. |
| Controls labels | 12px / 16px | 400 | `--ink-dim` | "Size", "Opacity", "On top", "Click-through", "Cat only", "Snap to". Sentence case. |
| Controls hint + version | 11px / 15px | 400 (version mono) | `--ink-dim` (version `--ink-faint`) | §5. |
| Permission badge | 11px / 18px | 700 | `#FFFFFF` on `--danger-solid` | Digit or "9+". |
| Toast | 12px / 16px | 400 | `--ink`; error `--danger` | On `--panel-raised`, `--panel-edge-strong` border. |

### 3.1 Separation system — the middle dot is banned

No U+00B7 middle-dot (and no middot-style dot, bullet, slash-star chain, or
space-dot-space join) appears in any visible string. This replaces three current
joins: the header status string, the row meta-left string, and the
composer hint. Separation is done by **space, column, typeface, and
sentence punctuation** — four distinct mechanisms, never a glyph:

1. **Row meta line = four columns with 12px gaps, no separator character.**
   Four separate inline-block/flex cells in one flex row:
   `[Agent 600]` `12px` `[Model]` `12px` `[directory mono, flex:1, min-width:0]`
   then a 1px × 12px vertical hairline in `--panel-edge-strong`, `12px`,
   then `[elapsed, fixed 44px, right-aligned]`. The hairline belongs to the
   elapsed column only (it separates data from labels). Truncation
   priority when width runs out: directory truncates first (it is the only
   `flex:1` cell), then model, then agent. Elapsed and the hairline never
   shrink or disappear. Agent/model/directory are each their own DOM node;
   the aria-label keeps comma phrasing ("Build agent, Muse Spark,
   mes repo, elapsed 4 minutes") for screen readers — punctuation in
   speech is fine, the ban is on the visual glyph.
2. **Different typeface = different datum.** Directory in 11px mono and
   version in mono faint in the footer; everything else sans. A path-like
   string reads as a place because it is mono, not because a dot precedes it.
3. **Header status = prose sentences.** Examples:
   "3 running, 5 total"; "1 waiting for permission" (waiting clause in
   `--danger`, as its own span after a space); "Offline. OpenCode not
   reachable." Commas and periods are sentence punctuation, allowed.
   The version string leaves the status line and moves to the footer
   right-aligned mono cell (`v0.2.1`), separated by alignment and space.
4. **Composer hint = two inline groups 16px apart, no joiner:**
   `Enter sends` (with "Enter" as a kbd-styled span: 1px border, 4px
   radius, 0 4px padding box) and `Shift+Enter new line`, plus `Esc
   collapses` as a third group. Gaps only.

Also banned as separators in meta strings: `/` chains, `•`, `—` between
data cells (em dash in prose sentences is fine), and emoji-prefix timers
(the current pill timer `⏱ 12:04` loses the emoji; the word "Longest"
replaces it).

## 4. Pill layout — 168×66 px

Outer box 168×66, `border: 1px solid var(--panel-edge)`,
`border-radius: var(--radius)` (12px), background: the §1 gradient clipped
to the radius. Flex row, `align-items: center`, `gap: 7px`,
`padding: 12px 4px`. All children `box-sizing: border-box`. Coordinates are
from the pill's top-left corner (border included).

| Element | Box (x, y, w, h) | Spec |
|---|---|---|
| Cat host | x5, y13, 40×40 | Fixed 40×40, `flex: none`, pointer-events none. Fills the full inner height (66 − 2×12 padding − 2×1 border = 40). |
| Text stack (`#pill-button`, the expand target) | x52, y16, 84×34 | `flex: 1 1 auto; min-width: 0`. Total height 34px: count line 18px + 1px gap + timer line 15px, vertically centred in the 42px inner height. Whole block is the click target (role=button, tabindex 0), left-aligned. |
| Pill count line | x52, y16, 84×18 | 15px/18px 600 `--ink`. Text: `N running` (singular `1 running`) or `Offline`. `white-space: nowrap; overflow: hidden; text-overflow: ellipsis`. |
| Pill timer line | x52, y35, 84×15 | 12px/15px. Two spans: label `Longest` (400, `--ink-dim`) + 6px gap + digits (600, `--ink`, tabular, e.g. `12:04`, `1:02:33`). When nothing is running: empty, but the 15px line box is *reserved* (height fixed) so the count never jumps. When offline: label+digits replaced by the single word `Not found` in `--ink-dim` and the count line reads `Offline` (total fits the 84px column, no ellipsis). Timer line is `aria-hidden` (the button's aria-label already announces count and mood). |
| Permission badge | left 32px, top 5px, 18×18 (left 31px, 20 wide for a two-glyph cap) | Absolutely positioned over the cat's top-right ear, *not* in flex flow — reserving flex width for it would squeeze "12 running" below fit. `border-radius: 999px`, bg `--danger-solid`, white 11px/18px 700 centred, digit or `9+` cap, `box-shadow: 0 0 0 2px var(--panel-solid)` ring so it separates from cream fur. z-index above cat. Hidden with `display:none` when zero pending — appearance/disappearance does not move any other element. |
| Chevron button (`#expand-btn`) | x143, y23, 20×20 | `flex: none`, align-self centre. 12px chevron glyph (SVG path, stroke `--ink-dim`, 2px stroke, round caps — not a font glyph that can fall back). Radius `--radius-btn`, transparent bg, hairline border. This button and the text stack both trigger expand; the cat area is drag-only. |

Free-space check: 5 (1px border + 4px pad) + 40 (cat) + 7 + 84 (text)
+ 7 + 20 (chevron) + 5 (border + pad) = 168. ✓
Badge right edge at cap width: 31 + 20 = 51px, text starts at 52px — no
overlap ever. Badge vertical centre (y≈14) sits on the cat ear (cat top
y13), which is the point: the request hangs off the cat.

Pill states: `idle` (0 running, cat sleeping) shows count "0 running" and
an empty reserved timer line. `running` shows the longest elapsed.
`worried`/permission shows the badge plus cat state. `offline` per the
timer-line rule above. The entire pill is the drag region except the two
buttons (existing `-webkit-app-region` behaviour, unchanged).

## 5. Panel layout — 352×500 px

Outer box 352×500, 1px `--panel-edge` border, radius 12px, §1 gradient
background, `backdrop-filter: blur(8px)`, `overflow: hidden`,
`padding: 12px 14px`. Inner content box: 322 wide × 474 tall (352−2−28,
500−2−24). Flex column; every section below is `flex: none` except the
list, which is `flex: 1` and absorbs the remainder. Heights in px at 100%:

| # | Section | Height | Margin above | Contents |
|---|---|---|---|---|
| 1 | Header `.panel-head` | 40 | 0 | cat 36×36, title stack, Refresh btn, Collapse btn (§5.1) |
| 2 | Progress reserved block | 17 (6 + 3 track + 8) | margin-top 6 on the block | 3px track, always reserved via `visibility`, never `display` — polls must not shift layout (§5.2) |
| 3 | Session list | **168** (flex remainder: 474 − 40 − 17 − 121 − 128) | 0 | Scrollable rows, gap 6px (§5.3). At 168px: two full 60px rows + 36px peek of the third |
| 4 | Composer | 111 | margin-top 10 | textarea 54 + hint 20 (5 margin + 15) + button row 37 (7 margin + 30) (§5.4) |
| 5 | Controls footer | 118 | margin-top 10 | hairline top border, padding-top 9, slider row 24, checks row 24, snap row 28, hint row 20 (§5.5) |

Sum check: 40 + 17 + 168 + (10+111) + (10+118) = 474 ✓ (inner height).

### 5.1 Header anatomy (h = 40)

Flex row, `align-items: center`, `gap: 8px`, the drag region. Inner width 322:

- Cat host small: 36×36 at the left (x0–36 in content coords). Same SVG,
  same `data-state` as the pill cat.
- Title stack: `flex: 1; min-width: 0`, x44–242 (198 wide). Panel name
  15px/19px 700 `--ink` (h19), panel status 12px/16px 400 (h16), stack
  total 35px centred in the 40px header. Status formats per §3.1 rule 3;
  the waiting-permission clause is a separate `--danger` span.
- Refresh button: 32×32, radius `--radius-btn`, bg `--panel-raised`,
  1px `--panel-edge`, glyph ↻ at 15px in `--ink-dim` (hover `--ink`),
  `aria-label="Refresh now"`, title tooltip.
- Collapse button: 32×32, same treatment, chevron-right glyph, rotates
  to point left/down per §7, `aria-label="Collapse session list"`.

### 5.2 Progress bar

Block height 6 (margin) + 3 + 8 as tabled. Track: 3px, radius 999px,
bg `rgba(243,234,216,0.12)`, `overflow: hidden`. Span: 38% width, radius
999px, bg `--accent`, animated by `translateX(-110%) → translateX(280%)`
1.1s ease-in-out infinite (existing keyframes, transform-only). Hidden
state is `visibility: hidden` on the reserved block — space never changes.

### 5.3 Session rows

List: `overflow-y: auto`, `scrollbar-gutter: stable`, thin scrollbar
(6px, thumb `--panel-edge-strong`, track transparent), rows stacked with
6px gaps, no row margin, list padding 0. The stable gutter is reserved
inside the 322px content width whether or not the list overflows, so rows
never change width when the scrollbar appears. All row-internal widths
below are flex-driven and hold with or without the gutter.

**Row anatomy (button, width 100%, text-align left):**

- Box: `padding: 10px 12px 10px 15px`, `border: 1px solid var(--panel-edge)`,
  `border-radius: var(--radius-row)` (8px), bg transparent.
- Height: 60px with a one-line title; 78px with a two-line title.
  (10 top pad + 18 title line(s) + 6 meta margin + 16 meta line + 10
  bottom pad.) `min-height` is not needed; the formula is the height.
- Line 1 (flex, `align-items: baseline`, gap 10px):
  - Title: `flex: 1; min-width: 0`, 13px/18px 600 `--ink`,
    `-webkit-line-clamp: 2`, ellipsis. This is the session title, plain.
  - Status word slot: `flex: none; min-width: 54px; text-align: right`,
    11px/16px 600. Word and colour per state (table below). Sentence case:
    Running / Idle / Done / Waiting.
- Line 2 meta (flex, `align-items: center`, margin-top 6px, height 16px):
  `[agent]` 12px gap `[model]` 12px gap `[directory: mono 11px, flex 1,
  min-width 0, ellipsis]` `[hairline divider 1×12px]` `[elapsed: 44px
  fixed, right-aligned, tabular]`. Colours per §3 table. The old `.dot`
  element is **removed from the row DOM entirely** — no dot anywhere.

**Row states — compound signals, never colour alone:**

| State | Fill | Border | Left rule | Status word | Meta colours |
|---|---|---|---|---|---|
| Default (idle, unselected) | transparent | `--panel-edge` | none | "Idle", `--ink-dim` 400 | §3 defaults |
| Hover (unselected) | `--panel-raised` | `--panel-edge-strong` | none | unchanged | unchanged |
| Selected (aria-current) | `--accent-wash` | `rgba(232,178,92,0.55)` | **3px amber thread-rule** (signature) | per run state, 600 | escalate: agent/model `--ink` 600, directory `--ink-dim` (contrast rule §2) |
| Running + selected | wash | as selected | amber rule | "Running", `--accent-bright` 600 | elapsed `--ink` 600 tabular (unchanged) |
| Running + unselected | transparent | edge | none | "Running", `--accent-bright` 600 | defaults |
| Done (just finished) | transparent | edge | none | "Done", `--ok` 600 | defaults. Transient in app logic (existing timeout), word is the signal |
| Waiting (permission pending on this session) | transparent | edge | none | "Waiting", `--danger` 600 | defaults |
| Busy-disabled (composer sending) | rows remain interactive for selection; only composer disables (§5.4) | | | | |

Word-vs-colour double coding: every state word is a different English word
*and* a different colour *and* (for running) the only amber word on the
panel. A colour-blind or low-opacity reading still gets the word. The
selected row is simultaneously wash + stronger border + thread-rule +
escalated meta weight — four redundant cues, no reliance on the rule alone.
The thread-rule itself: `::before`, `position: absolute; left: 2px; top: 9px;
bottom: 9px; width: 3px; border-radius: 2px; background: var(--accent);
opacity: 0` → `opacity: 1` when selected (row needs `position: relative`).
Absolutely positioned, so selecting never shifts any other element.

Empty state replaces the list content in the same 168px box: centred
13px/19px `--ink-dim` text, two sentences ("No sessions yet." / "The cat
is napping."), or the offline/error sentence from existing copy. No icon,
no illustration — the header cat already says it.

### 5.4 Composer (block h = 111 + 10 margin)

- Textarea: width 322 (100%), height 54px, `padding: 9px 11px`, radius
  `--radius-row`, bg `--panel-sunken`, 1px `--panel-edge` border,
  13px/19px `--ink`, `resize: none`, `user-select: text` (the one text-
  selectable surface; everything else stays unselectable). Placeholder
  "Message to the selected session" in `--ink-dim`. Disabled: text and
  placeholder `--ink-dim`, border `--panel-edge`, **no opacity dimming**
  (opacity on text invalidates §2; colour swap achieves the same read).
- Hint line: margin-top 5px, height 15px, 11px/15px `--ink-dim`, three
  kbd groups separated by 16px gaps (§3.1 rule 4): `[Enter] sends`,
  `[Shift+Enter] new line`, `[Esc] collapses`. Kbd span: `border: 1px solid
  var(--panel-edge-strong); border-radius: 4px; padding: 0 4px;` in
  `--ink` 600. One line, ellipsis if the Size slider squeezes it.
- Button row: margin-top 7px, height 30px, flex, `align-items: center`,
  gap 8px.
  - Target label: `flex: 1; min-width: 0`, 12px/16px 600 `--ink-dim`,
    ellipsis. Text is the selected session's title alone, or "Select a
    session". No arrow glyph prefix.
  - Stop button: height 30px, `padding: 0 11px`, radius `--radius-btn`,
    transparent bg, 1px `--panel-edge-strong` border, label "Stop"
    12px/16px 600 `--danger`. (Text only; drop the ■ glyph — the word is
    clearer and glyph rendering varies.) Disabled when the selected
    session is not running: colour `--ink-dim`, border `--panel-edge`.
  - Send button: height 30px, `min-width: 68px`, `padding: 0 14px`, flat
    `--accent` fill, no border (or transparent), label "Send" 13px/16px
    700 `--accent-ink`. Hover: flat `--accent-bright` fill (a colour
    *step*, both flat fills — no gradient, no shadow). Disabled: bg
    `--panel-raised`, text `--ink-dim`, no opacity trick.

### 5.5 Controls footer (block h = 118 + 10 margin)

`border-top: 1px solid var(--panel-edge)`, `padding-top: 9px`. Width 322.
Four rows, all labels 12px/16px `--ink-dim` sentence case. Rows are
stacked with 6px gaps (sliders→checks→snap); the hint row follows the snap
row with margin-top 5px instead of a gap. Total: 1 (border) + 9 (padding)
+ 24 + 6 + 24 + 6 + 28 + 5 + 15 = 118px, matching the §5 table:

- **Sliders row (h 24, gap 16):** two groups, each `flex: 1`:
  `Size` label (fixed 32px) + range input `flex: 1; min-width: 56px`;
  `Opacity` label (fixed 46px) + range input likewise. Native range with
  `accent-color: var(--accent)`, height 24px row for touch comfort.
  Keep existing min/max/step and aria-labels.
- **Checks row (h 24, gap 14):** three checkbox labels — "On top"
  (checked default), "Click-through", "Cat only" — native checkbox
  14×14px box with `accent-color: var(--accent)`, 4px gap label-to-box.
  Sentence case exactly as written here.
- **Snap row (h 28, gap 4):** left group: visible label `Snap to`
  (12px `--ink-dim`, margin-right 8px) + the five existing snap buttons
  at 28×28px, radius `--radius-btn`, glyphs ↖ ↗ variants as-is, 13px
  `--ink-dim`. Checked snap button (`aria-checked="true"`): bg
  `--accent-wash`, border `--accent`, glyph `--accent-bright`. Right side
  of the row: version mono cell, `margin-left: auto`, 11px `--ink-faint`,
  e.g. `v0.2.1` — separated by alignment/space, never joined to the hint.
- **Hint row (margin-top 5, h 15):** 11px/15px `--ink-dim`, one line:
  "Drag the header to move. Esc collapses." (The local-data sentence is
  dropped from visible chrome; it remains true and is stated in the app's
  docs/README. If the team wants it visible, it replaces this hint text
  verbatim — do not append it with a dot join.)

Toast (existing element, restyled): bottom-anchored inside panel,
`left/right: 14px; bottom: 14px`, bg `--panel-raised`, 1px
`--panel-edge-strong` border (error: 1px `--danger`), radius
`--radius-row`, padding 9px 11px, 12px/16px `--ink` (error `--danger`).

## 6. Cat colourway for Charcoal Paper

Same SVG (`src/cat.svg`, viewBox 0 0 100 100, one file, `data-state`
attribute switches expressions — unchanged contract from cat-design.md).
Only the fills/strokes change, re-tuned so the cream cat sits bright on
charcoal instead of sitting on cream paper. Flat fills only.

| Part | Current | Charcoal Paper | Note |
|---|---|---|---|
| Fur (head, ears, body, tail, paw) | `#EADBC3` | `#ECDCBE` | Fractionally brighter/warmer so it lifts off `#1C1A17` (contrast vs panel 12.85:1). |
| Ink (outline 2.4, eyes, whiskers, mouths) | `#38322C` | `#332D26` | On fur: 10.07:1 (was 9.28:1). Round joins/caps unchanged. |
| Forehead stripes | `#CDB38F` | `#A98F66` | Deepened: 2.28:1 on fur (was 1.49:1) so stripes survive at 36px. Still decoration — no state is carried by stripes. |
| Inner ear | `#E7A9A2` | `#E8AFA6` | One step lighter against the darker outline. |
| Paw pad | `#F0C4BE` | `#F0C8BF` | Matches inner-ear step. |
| Nose | `#C97E76` | `#C47A70` | Slightly deeper to read at 36px. Decorative; geometry carries the face. |
| Cheek (done only) | `#E8938A` at 0.75 | `#E8938A` at 0.75 | Unchanged, done-state only. |
| "z" lettering (idle) | `#7E93A6` (cool blue-grey) | `#C8A165` | The old blue-grey is the only cool note in the current cat; warming it to muted amber-tan keeps one hue family across the widget. |
| Offline fur | `#B9BFC4` | `#B8B2AA` | Warm grey: still reads "powered down" against the warm palette by desaturation, without importing a blue-grey. 8.26:1 against panel. |
| Offline inkwork | `#6E767E` | `#5F594F` | 3.30:1 on offline fur (was ≈2.2:1 on the new fur) — meets the 3:1 graphic bar for the flat face. |
| Offline inner ear / pad / nose | `#CBD0D4` / `#9AA2A8` | `#CFC8BC` / `#8F887E` | Warm-grey pink-off states. |
| Offline stripes | `#9AA2A8` | `#9C968C` | |

Size rules carry over from cat-design.md: design strokes for 36–40px
display (pill 40px, header 36px — note the header cat is *below* the old
48px target, so the existing small-state stroke bumps for `worried` at
small size are mandatory, and toe lines stay hidden). Do not shrink
stroke weights when scaling; let the viewBox scale. The cat is never the
only state channel: pill count text, row status words, and the aria-label
all carry the same state in words.

## 7. Motion — transform and opacity only

Global rule: the only animated CSS properties anywhere in the widget are
`transform` and `opacity`. No width/height/top/left/margin animation, no
animating shadows, blur, border or background. State colour changes snap
instantly (they are paints, not motion). The cat keyframes from the
current stylesheet already comply and are retained verbatim:

| Animation | Applies to | Duration | Motion (transform/opacity only) |
|---|---|---|---|
| `breath` | `.breath`, idle | 3.2s ease-in-out infinite alternate | scale 1 → 1.025 |
| `breathFast` | `.breath`, running | 1.8s ease-in-out infinite alternate | scale 1 → 1.015 |
| `happyBounce` | `.breath`, done | 1.6s ease-in-out infinite alternate | translateY 0 → −2px, scale → 1.01 |
| `blink` | `.eyes-open`, running | 4.2s linear infinite | scaleY 1 → 0.08 at ~95% |
| `earTwitch` | `.ear-r`, running | 5s ease-in-out infinite | rotate 0 → −11deg → +4deg → 0 at 89–95% |
| `tailSway` | `.tail`, running / done | 1.4s / 2.6s ease-in-out infinite alternate | rotate −5deg → +7deg |
| `pawKnead` | `.paw`, running | 0.9s ease-in-out infinite alternate | translateY 0 → −3.5px, rotate −2deg → +3deg |
| `zzzFloat` | `.z1/.z2/.z3` staggered 0/1.2/2.4s, idle | 3.6s linear infinite | translateY +3 → −11px, scale 0.8 → 1.18, opacity 0 → 1 → 0 |
| `slide` | progress span | 1.1s ease-in-out infinite | translateX −110% → 280% |

Static poses (no animation) unchanged: idle ears ±7deg, worried
right-ear +27deg with −2deg body tilt and animation freeze, offline ears
∓32deg with the `animation: none !important` kill-switch on every part.

Widget-level transitions (new, all transform/opacity):

- Panel open: panel content `opacity 0 → 1`, `translateY(4px) → 0`,
  160ms ease-out, once per open. No row stagger (rows re-render on poll;
  staggering would fight the no-layout-shift rule).
- Chevron expand/collapse icons: `transform: rotate(0) → rotate(180deg)`
  equivalents by state, 160ms ease-out.
- Permission badge appearance: `scale(0.8) → scale(1)` + opacity 0 → 1,
  120ms ease-out, once when the count goes 0 → positive. Never pulses or
  loops; a looping badge on an always-on-top widget is a harassment loop.
- Thread-rule on selection change: opacity 0 → 1, 120ms. Transform none.
- Hover states: instant (no transition declared on background/border).

```css
/* only these two properties are ever transitioned */
#panel, #pill-button, .session-item::before, .pill-badge { transition: transform .16s ease-out, opacity .16s ease-out; }
```

Reduced motion (`prefers-reduced-motion: reduce`) — mandatory block,
extends the current one:

```css
@media (prefers-reduced-motion: reduce) {
  * { animation: none !important; transition: none !important; }
  .cat-host[data-state="idle"] .z { opacity: 0.8; }        /* static zzz still reads "sleeping" */
  .progress { visibility: visible; }
  .progress span { width: 100%; }                          /* static full bar = "busy", no slide */
}
```

Every state remains fully legible with zero motion: expressions are
geometry (ears/brows/mouth), status is words, busy is a full static bar.

## 8. Focus-visible treatment

One ring language everywhere: `outline: 2px solid var(--accent-bright)`.
`--accent-bright` on panel is 10.95:1 (5.37:1 at minimum opacity over
white), so the ring passes the 3:1 non-text bar in all conditions and
stays on-hue with the single amber signal. No glow, no shadow ring.

- General buttons/controls: `outline-offset: 2px`. Header buttons have
  12px panel padding above/right, so a +2px ring never clips.
- Session rows: `outline-offset: -2px` (ring *inside* the row). Rows sit
  6px apart; an outside ring would be clipped by the list's
  `overflow: auto` and neighbour rows. Focused row stack, in order:
  inset 2px amber-bright ring + existing state fill/border/thread-rule.
  Focus therefore never relies on the ring alone either, and selected ≠
  focused stays distinguishable (wash+rule without ring vs with ring).
- Pill text-button and chevron: `outline-offset: -2px`. The pill fills
  its window edge to edge; only an inset ring is visible.
- Textarea: border becomes `--accent` (from `--panel-edge`) plus
  `outline: 2px solid var(--accent-bright); outline-offset: 1px`.
- Range/checkbox inputs: native control + `outline: 2px solid
  var(--accent-bright); outline-offset: 2px` on `:focus-visible`.
- Never style `:focus` without the `:visible` guard, never
  `outline: none` anywhere. Keyboard path (existing roving tabindex on
  rows, arrow/Home/End navigation) is unchanged; this spec only makes it
  visible against charcoal *and* against a white app behind a
  minimum-opacity panel.

## 9. Do / Don't (anti-slop list)

DO:

- Do keep exactly one accent hue (amber, two steps: `#E8B25C` graphics,
  `#F0C87A` text) plus desaturated semantic text colours used for words.
- Do use hairline 1px borders (`--panel-edge`) as the only surface
  separation inside the panel; paper ruled, not boxed.
- Do pair every colour signal with a word: Running/Done/Waiting/Idle,
  Offline, "Not found", badge digit + aria-label.
- Do keep timers/elapsed tabular, right-aligned, in fixed-width slots
  that never truncate or shift neighbouring cells.
- Do test every screen over pure white, pure black, and a busy photo,
  at Opacity = 78, before calling a change done (§2 is the checklist).
- Do keep radii sharp (12 outer / 8 rows / 7 buttons) and flat fills.
- Do reserve space for async things (progress block, timer line box,
  scrollbar gutter) so polls never move pixels vertically.
- Do let the cat's *geometry* carry state; colour is the third cue.

DON'T:

- Don't use purple/blue gradients, rainbow scrims, or any gradient other
  than the single warm radial in §1. No gradient text, no gradient buttons.
- Don't add glassmorphism beyond the existing blur, frosted white
  borders, inner glows, coloured outer glows, or the current green
  `.dot.running` box-shadow halo (deleted with the dot).
- Don't use a status dot as the only, or even primary, running signal.
- Don't join metadata with a middle dot, bullet, or slash chain — §3.1.
- Don't use emoji or pictographs anywhere (the ⏱ timer prefix and ■ Stop
  glyph go away; the ↻/snap glyphs are existing functional controls and
  keep text aria-labels, but no new icon-glyphs are added).
- Don't uppercase labels, letterspace micro-labels, or shrink text below
  11px, and never below §2 contrast — faint is decorative-only.
- Don't dim disabled text with `opacity` (it silently breaks contrast);
  swap to `--ink-dim` instead.
- Don't animate layout properties, shadows, or blur; transform/opacity
  only (§7). Don't loop-pulse the permission badge.
- Don't add a CSS outer shadow (clips at the window edge) or rely on
  backdrop blur for legibility.
- Don't introduce a second accent hue, a success-green fill, or
  pill-shaped buttons everywhere. One amber thread through a charcoal
  sheet is the whole idea; everything else is cream ink and hairlines.

Implementation notes for whoever picks this up: (1) change the opacity
alpha mapping per §2; (2) string changes in JS — header status (§3.1
rule 3), row meta cells (§3.1 rule 1, buildRow gains four cells and loses
`.dot`), pill timer loses its emoji prefix and gains the "Longest" label
span, composer hint markup gains kbd groups; (3) author all sizes as
rem = px/16; (4) cat palette swaps are class-fill edits in `style.css`
only, `cat.svg` markup untouched.

## Summary

Signature idea: a warm charcoal paper sheet ruled with hairlines, carrying cream ink and a single amber thread-rule on the selected row.
Panel `#1C1A17`, lightest stop `#26221D`, sunken input `#14120F`, hairline solid equivalent `#3A3732`.
Text primary `#F3EAD8`, secondary `#D6C9B0`, faint `#BFAF94` for redundant labels only.
Amber signal `#E8B25C` for fills and rules, amber text `#F0C87A`, ink on amber `#241A0E`.
Danger text `#F5B8AC` on badge solid `#B6453A`; done green `#B7DB9E`, always beside its word.
Cat fur `#ECDCBE`, ink `#332D26`, pink `#E8AFA6`, offline warm grey `#B8B2AA` with ink `#5F594F`.
Computed at 78% over white on `#1C1A17`: primary 7.12:1, secondary 5.21:1, amber text 5.37:1 — all pass AA.
Selected equals amber wash plus 3px thread-rule plus bold status word; running is the word "Running", never a dot alone.
