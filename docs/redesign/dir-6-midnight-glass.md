# Midnight Glass - nekopeek visual direction

Status: implementable spec, no open questions. Scope is `src/style.css`, `index.html`
strings and classes in `src/cat.svg` only. Window sizes are fixed by the app:
pill 168 x 66 px, panel 352 x 500 px, border-box including the 1 px border.
All px values below are at widget Size 100 percent.

Intent: a translucent near-black teal glass slab that stays legible over any app
behind it, including a pure white page and a pure black video frame. One signal
hue (cyan-teal) carries running, selected, focus and primary actions. Depth
comes from stacked translucency (glass, then row wells, then a darker composer
well) plus a luminous 1 px hairline, not from drop shadows alone. No purple or
blue gradients anywhere. The only gradient permitted is the single-hue teal
sheen on the glass surface defined in section 1.

Global rules that every section below assumes:

- Text colours are opaque hex. Never put the `opacity` property on a text
  container, and never derive a text colour with an alpha channel. Alpha is
  only applied to backgrounds, borders and decorative glows, which sit on top
  of an already floored glass layer.
- Label strings are sentence case: first word capitalised, the rest lower case
  unless a proper name. Examples: "On top", "Click-through", "Cat only",
  "Snap to corner", "Enter sends, Shift+Enter for a new line, Esc collapses".
  The product name "nekopeek" stays lower case as a logotype.
- Meta lines never use a separator character. Status and time are laid out with
  flexbox: an 8 px gap between items in a left cluster, and `margin-left: auto`
  pushing elapsed time to the right edge. Prose hints use commas. A coloured
  status dot is a graphic, always paired with a status word, never used as a
  punctuation separator.

## 1. Tokens

Drop-in `:root` block. `--panel-alpha` keeps its current meaning (the Opacity
slider, 0.78 to 1.00, set from JS as `value / 100`) so no JS change is needed.
The effective glass alpha `--glass-a` remaps that range onto 0.86 to 0.97:

```css
:root {
  --panel-alpha: 1;                                        /* slider, 0.78-1.00 */
  --glass-a: calc(0.86 + (var(--panel-alpha) - 0.78) * 0.5); /* 0.86-0.97 */
  --glass: rgb(7 16 19 / var(--glass-a));
  --glass-solid: #0a171b;
  --sheen: linear-gradient(180deg, rgba(94, 234, 212, 0.055), rgba(94, 234, 212, 0) 44%);
  --edge: rgba(148, 233, 221, 0.38);
  --edge-dim: rgba(148, 233, 221, 0.22);
  --divider: rgba(148, 233, 221, 0.16);
  --ink: #eaf4f4;
  --ink-2: #a9c6ca;
  --ink-placeholder: #8fa9ad;
  --signal: #2dd4bf;
  --signal-bright: #5eead4;
  --signal-ink: #04211c;
  --signal-tint: rgba(45, 212, 191, 0.18);
  --signal-tint-chip: rgba(45, 212, 191, 0.14);
  --signal-border: rgba(45, 212, 191, 0.55);
  --warn: #f5c344;
  --warn-ink: #241703;
  --danger: #ffa3a3;
  --danger-fill: #ff8f8f;
  --danger-ink: #2b0707;
  --row-rest: rgba(255, 255, 255, 0.055);
  --row-hover: rgba(255, 255, 255, 0.095);
  --row-edge: rgba(148, 233, 221, 0.18);
  --btn-rest: rgba(255, 255, 255, 0.07);
  --btn-hover: rgba(255, 255, 255, 0.12);
  --well: rgba(0, 0, 0, 0.34);
  --track: rgba(255, 255, 255, 0.12);
  --toast-bg: rgb(11 29 32 / 0.96);
  --radius-pill: 20px;
  --radius-panel: 22px;
  --radius-row: 12px;
  --radius-btn: 9px;
  --radius-well: 11px;
  --shadow-float: 0 10px 28px rgba(0, 0, 0, 0.42), 0 2px 8px rgba(0, 0, 0, 0.35);
  font-size: 16px;
}
```

`--accent` is deleted; map its old uses (range and checkbox `accent-color`,
send button, selected row, progress bar) to `--signal`. `--ok` is deleted;
running and done both use the teal signal, distinguished by the status word and
the cat, never by a second green hue.

| Token | Value | Alpha | Used where, over what |
| --- | --- | --- | --- |
| `--glass` | `rgb(7 16 19 / var(--glass-a))` | 0.86 min, 0.97 max | Pill and panel base surface, over the app behind the window. The only backdrop-filter layer in each state. |
| `--glass-solid` | `#0a171b` | opaque | Fallback when `backdrop-filter` is unsupported, and under reduced transparency. Matches `--glass` at max alpha over a mid-dark app. |
| `--sheen` | teal 0.055 fading to 0 at 44 percent | 0.055 peak | Layered over `--glass` on pill and panel only. Faint top light, same hue as the signal. Never under body text other than the panel header, which is computed in section 2. |
| `--edge` | `rgba(148, 233, 221, 0.38)` | 0.38 constant | 1 px outer border of pill and panel, header icon buttons, hover border brightening. Constant alpha, not tied to the slider, so the hairline holds at minimum opacity. |
| `--edge-dim` | `rgba(148, 233, 221, 0.22)` | 0.22 | Textarea border, resting small buttons (snap targets when unchecked). |
| `--divider` | `rgba(148, 233, 221, 0.16)` | 0.16 | 1 px rule above the controls footer only. Decorative, spaced by padding. |
| `--ink` | `#eaf4f4` | opaque | Primary text: pill count, panel name, session titles, elapsed time, button labels. |
| `--ink-2` | `#a9c6ca` | opaque | All secondary text: pill timer, panel status, session meta, hints, control labels. The darkest text colour allowed on any row or button surface. |
| `--ink-placeholder` | `#8fa9ad` | opaque | Textarea placeholder only, which sits on `--well`. Not used for any other text. |
| `--signal` | `#2dd4bf` | opaque | Fills: send button, running dot, selected-row left bar, progress bar fill, range and checkbox accent. Text on this fill is `--signal-ink`. |
| `--signal-bright` | `#5eead4` | opaque | Focus ring, badge fill, progress on hover states, "Done" status word. Lighter than `--signal` so text and rings pass on the darkest stacks. |
| `--signal-ink` | `#04211c` | opaque | Text on `--signal` and `--signal-bright` fills (send button, badge). |
| `--signal-tint` | `rgba(45, 212, 191, 0.18)` | 0.18 | Selected session row background, over `--glass`. |
| `--signal-tint-chip` | `rgba(45, 212, 191, 0.14)` | 0.14 | Checked snap button background, over `--glass`. |
| `--signal-border` | `rgba(45, 212, 191, 0.55)` | 0.55 | Selected row border, over the tinted row. |
| `--warn` / `--warn-ink` | `#f5c344` / `#241703` | opaque | "Waiting" status dot and word, worried badge fill. Semantic pair, always with a text label. |
| `--danger` / `--danger-fill` / `--danger-ink` | `#ffa3a3` / `#ff8f8f` / `#2b0707` | opaque | Error toast border and text (`--danger` on toast), error badge and stop affordance fill (`--danger-fill` with `--danger-ink` text). |
| `--row-rest` | white at 0.055 | 0.055 | Resting session row over `--glass`. |
| `--row-hover` | white at 0.095 | 0.095 | Hovered, unselected session row over `--glass`. |
| `--row-edge` | `rgba(148, 233, 221, 0.18)` | 0.18 | Resting row border. Row separation is carried by the 5 px gap showing glass, the background step and this border together. |
| `--btn-rest`, `--btn-hover` | white at 0.07, 0.12 | 0.07 / 0.12 | Ghost and header buttons over `--glass`. |
| `--well` | `rgba(0, 0, 0, 0.34)` | 0.34 | Composer textarea and any inset field, over `--glass`. Darkening the well is what lets placeholder grey pass. |
| `--track` | white at 0.12 | 0.12 | Progress track, range input track. |
| `--toast-bg` | `rgb(11 29 32 / 0.96)` | 0.96 | Toast surface, over `--glass`. Near opaque so a toast over a bright app stays readable. |
| `--shadow-float` | black 0.42 and 0.35, blurs 28 and 8 px | - | Window float shadow only. Gives separation from a white app; never relied on for text contrast. |

Layer order inside the window, bottom to top: app behind window, `--glass`
with backdrop blur and `--sheen`, then row or control backgrounds, then opaque
text. No element after the surface may use `backdrop-filter`.

Surfaces:

```css
#pill, #panel {
  background: var(--sheen), var(--glass);
  border: 1px solid var(--edge);
  box-shadow: var(--shadow-float), inset 0 1px 0 rgba(255, 255, 255, 0.07);
}
#pill { border-radius: var(--radius-pill); backdrop-filter: blur(14px) saturate(1.25); }
#panel { border-radius: var(--radius-panel); backdrop-filter: blur(18px) saturate(1.30); }
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  #pill, #panel { background: var(--glass-solid); backdrop-filter: none; }
}
```

## 2. Contrast at minimum opacity, computed

Minimum opacity setting means the slider at 78, which the remap in section 1
turns into `--glass-a = 0.86`. At 100 the effective alpha is 0.97 and every
ratio below improves, so 0.86 is the worst case for light text.

Method, per WCAG 2.x. Composite each translucent layer in sRGB space,
`C = alpha x C_fg + (1 - alpha) x C_bg`, channel by channel, without rounding
until display. Linearise each channel `c = C / 255` as `c / 12.92` when
`c <= 0.04045`, else `((c + 0.055) / 1.055)^2.4`. Relative luminance
`L = 0.2126 R + 0.7152 G + 0.0722 B`. Contrast ratio
`CR = (L_light + 0.05) / (L_dark + 0.05)`. Text colours are opaque, so their
luminance is fixed: `--ink #eaf4f4` is `L = 0.8873`, `--ink-2 #a9c6ca` is
`L = 0.5309`, `--signal-bright #5eead4` is `L = 0.6598`.

Worked worst case, primary text over a pure white app at minimum opacity:

- Glass over white: `0.86 x (7, 16, 19) + 0.14 x (255, 255, 255) = (41.7, 49.5, 52.0)`, luminance `L = 0.0297`.
- Contrast: `(0.8873 + 0.05) / (0.0297 + 0.05) = 0.9373 / 0.0797 = 11.76 : 1`.

Every other stack is that glass composited with one more layer, for example
the selected row over white: `0.18 x (45, 212, 191) + 0.82 x (41.7, 49.5, 52.0)
= (42.3, 78.7, 77.1)`, `L = 0.0659`, so `--ink-2` gives
`(0.5309 + 0.05) / (0.0659 + 0.05) = 5.01 : 1`. White is the worst background
for light text on dark glass because it is the brightest thing that can show
through a translucent layer; blur does not change that average, it only
softens it. A bright patch in a photo or video is bounded by the same numbers.

Contrast of `--ink` / `--ink-2` at minimum opacity, pure white app left, pure
black app right. Pass mark is 4.5 : 1 for normal text.

| Stack (top layer over glass) | Effective RGB on white | On white `--ink` / `--ink-2` | Effective RGB on black | On black `--ink` / `--ink-2` |
| --- | --- | --- | --- | --- |
| Bare glass | 41.7, 49.5, 52.0 | 11.76 / 7.29 | 6.0, 13.8, 16.3 | 17.41 / 10.79 |
| Header sheen, teal 0.055 | 44.6, 59.6, 60.8 | 10.33 / 6.40 | 10.9, 25.9, 27.1 | 15.93 / 9.87 |
| Row resting, white 0.055 | 53.5, 60.8, 63.2 | 9.93 / 6.15 | 19.7, 27.0, 29.5 | 15.56 / 9.65 |
| Row hover, white 0.095 | 62.0, 69.0, 71.3 | 8.73 / 5.41 | 29.7, 36.7, 39.0 | 13.95 / 8.64 |
| Row selected, teal 0.18 | 42.3, 78.7, 77.1 | 8.09 / 5.01 | 13.0, 49.4, 47.8 | 12.44 / 7.71 |
| Button resting, white 0.07 | 56.6, 63.8, 66.2 | 9.46 / 5.86 | 23.4, 30.6, 33.0 | 14.97 / 9.28 |
| Button hover, white 0.12 | 67.3, 74.1, 76.4 | 8.05 / 4.99 | 35.9, 42.7, 45.0 | 12.89 / 7.99 |
| Composer well, black 0.34 | 27.5, 32.6, 34.3 | 14.59 / 9.04 | 4.0, 9.1, 10.8 | 17.86 / 11.07 |
| Toast, 0.96 near-opaque | 20.8, 38.0, 40.9 | 13.98 / 8.66 | 10.6, 27.8, 30.7 | 15.65 / 9.70 |

Other computed pairs, independent of the app behind the window because the
fill is opaque or near opaque:

| Pair | Ratio | Role |
| --- | --- | --- |
| `--signal-ink` on `--signal` | 9.10 : 1 | Send button label, badge label |
| `--signal-ink` on `--signal-bright` | 11.45 : 1 | Badge label, send button hover |
| `--warn-ink` on `--warn` | 10.65 : 1 | Waiting badge label |
| `--danger-ink` on `--danger-fill` | 8.43 : 1 | Error badge label |
| `--danger` text on toast over white app | 8.22 : 1 | Error toast text |
| `--ink-placeholder` on composer well, white app | 6.57 : 1 | Textarea placeholder |
| `--signal-bright` focus ring on selected row, white app | 6.13 : 1 | Focus visibility, worst interior stack |
| `--signal-bright` focus ring on bare glass, white app | 8.91 : 1 | Focus visibility |
| Fur `#e9f0ee` against glass, white app | 11.39 : 1 | Cat silhouette |
| Cat line `#14262a` on fur | 13.55 : 1 | Cat face linework |
| Hairline edge pixel on white app | 4.93 : 1 | Outer boundary separation |
| Hairline edge pixel on black app | 3.07 : 1 | Outer boundary separation |
| Selected-row border pixel against glass, white app | 3.75 : 1 | Selected boundary, a graphical object at the 3 : 1 mark |

Conclusions enforced by the tokens: no text colour darker than `--ink-2` is
used on rows or buttons, because a darker grey falls below 4.5 : 1 on the
hover and selected stacks over white. Disabled controls keep `--ink-2` text
and are differentiated by background, border and cursor only. The glass alpha
floor of 0.86 is load-bearing: at a true 0.78 alpha over white the bare-glass
luminance rises enough that `--ink-2` on a selected row would fail.

## 3. Typography

Stack, Windows-first since the widget runs in WebView2:

```css
font-family: "Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif;
```

No webfont. Numbers that tick (pill timer, elapsed) use the same stack with
`font-variant-numeric: tabular-nums`; a monospace face is not used because it
is wider and the pill has no spare width. No uppercase transform and no
letter-spaced micro-labels anywhere.

| Role | Size / line-height | Weight | Colour | Notes |
| --- | --- | --- | --- | --- |
| Pill count | 14 px / 17 px | 700 | `--ink` | One line, ellipsis. Full text lives in the pill `aria-label`. |
| Pill timer | 12 px / 14 px | 400 | `--ink-2` | One line, tabular numbers, ellipsis. |
| Pill badge | 11 px / 11 px | 700 | `--signal-ink` on `--signal-bright` | Centred in a 20 px high pill. |
| Panel name "nekopeek" | 15 px / 18 px | 700 | `--ink` | Lower case logotype. |
| Panel status | 12 px / 15 px | 400 | `--ink-2` | One line, ellipsis. Sentence case strings, see section 5. |
| Session title | 13.5 px / 17 px | 600, 650 when current | `--ink` | Two-line clamp. |
| Session meta | 11.5 px / 14 px | 400 | `--ink-2` | Status word left, elapsed right in `--ink` at 600. |
| Composer text | 13 px / 18 px | 400 | `--ink` | Placeholder `--ink-placeholder`. |
| Composer hint | 11 px / 14 px | 400 | `--ink-2` | Comma-separated prose, one line. |
| Target label | 11.5 px / 14 px | 400 | `--ink-2` | Ellipsis. |
| Buttons | 12 px / 14 px | 600; send 700 | `--ink`, send `--signal-ink` | Sentence case labels. |
| Controls and footer hint | 12 px / 15 px, hint 11 px / 14 px | 400 | `--ink-2` | Range labels "Size" and "Opacity". |

## 4. Pill layout, 168 x 66 px

Border-box 168 x 66. Border 1 px, radius 20 px (`--radius-pill`), padding
12 px top and bottom, 8 px left and right. Content box is 150 x 40 px, which
is exactly the cat height, so no element sets its own vertical rhythm.

| Item | Size and position | Notes |
| --- | --- | --- |
| Cat host | 40 x 40 px at x 9, y 13 | `pointer-events: none`, `flex: none`. |
| Gap after cat | 8 px | Text block starts at x 57. |
| Text block | flex 1, `min-width: 0`, two lines centred in the 40 px content height | Count line 17 px over timer line 14 px plus a 1 px gap, 32 px total, centred. |
| Badge | 20 px high, min-width 20 px, padding 0 5 px, radius 999 px, 6 px margin each side when shown | One digit 20 px wide, two digits 24 px, "99+" capped display 32 px. Hidden with the `hidden` attribute. |
| Expand button | 26 x 34 px, `flex: none`, right edge at x 159 | 16 px chevron-down icon in `--ink-2`, brightening to `--signal-bright` on hover. Whole button is the target, `aria-expanded` carried here and on the pill text button. |

Text width therefore depends on badge state, by design: 70 px with no badge
(x 57 to x 127, then a 6 px gap to the expand button), 40 px with a two-digit
badge. The expand button never moves because its right edge is anchored by the
padding box; the text absorbs the change and ellipsises. Keep pill strings
short enough for the badge state: count line examples are "2 working",
"1 needs you", "Idle", and the timer line is a short elapsed string such as
"12 min" or "1 h 04 min" with tabular numbers. The full sentence goes in the
pill-button `aria-label`, which is updated in the same tick as the visible
text. The whole pill remains the drag region; the text block, badge and expand
button are `no-drag`.

## 5. Panel layout, 352 x 500 px, and session rows

Border-box 352 x 500. Border 1 px, radius 22 px, padding 12 px top and bottom,
14 px sides. Content width 322 px. Vertical budget at Size 100 percent; the
session list is the flex child that absorbs any wrap difference, and the panel
never grows or scrolls as a whole.

| Region | Height | Notes |
| --- | --- | --- |
| Header | 40 px | Cat 36 x 36 px, title block (name 18 px over status 15 px), refresh and collapse buttons 32 x 32 px with a 6 px gap. Header is the drag region. |
| Progress slot | 3 px plus 8 px margin-top | Always reserved with `visibility`, never `display`, so polling cannot shift layout. |
| Session list | flex 1, nominal 208 px | Margin-top 10 px, gap 5 px between rows, `overflow-y: auto`, thin scrollbar in `--edge` at 0.45 alpha. Budget check: 40 + 11 + 10 + 208 + 10 + 112 + 12 + 71 = 474 px of content inside the 498 px interior minus 24 px of vertical padding. |
| Composer | 112 px plus 10 px margin-top | Textarea 54 px (two 18 px lines plus 9 px vertical padding), hint line 14 px with 4 px margin, composer row 32 px with 8 px margin. |
| Controls footer | 71 px plus 12 px margin-top | 1 px divider border, 10 px padding-top, control line about 26 px, hint about 28 px in two lines. If controls wrap to an extra line, the list shrinks; it never pushes the footer off the 500 px box. |

Panel status strings, sentence case, one line: "Connecting", "Connected",
"Not connected", "Refreshing", "3 sessions working". No trailing ellipsis
character in strings; the ellipsis is only the CSS truncation rendering.

Session row anatomy:

- Outer: full content width (322 px), `min-height` 52 px, padding 10 px top,
  9 px bottom, 12 px right, 14 px left (the extra 2 px makes room for the
  selected bar), radius 12 px, border 1 px `--row-edge`, background
  `--row-rest`, text aligned left. Height grows to about 69 px when the title
  takes its second line; the list scrolls rather than the row truncating the
  meta line.
- Line 1: title, 13.5 px / 17 px, weight 600 (650 on the current row), two-line
  clamp with ellipsis.
- Line 2 meta: margin-top 4 px, height 14 px, flex row, align centre. Left
  cluster with 8 px gaps: status dot 8 x 8 px graphic, then the status word at
  11.5 px in `--ink-2`. Right side with `margin-left: auto`: elapsed time such
  as "12 min" or "1 h 04 min" at 11.5 px, weight 600, `--ink`, tabular numbers.
  No separator character is rendered between any of these parts.
- Running dot: `--signal-bright` fill. Waiting dot: `--warn` fill. Done dot:
  `--signal` fill. Idle or offline dot: `#8fa9ad` fill. The word beside the dot
  is always present ("Working", "Waiting", "Done", "Idle"), so colour is never
  the only cue.

Row states:

| State | Background | Border | Other |
| --- | --- | --- | --- |
| Resting | `--row-rest` | `--row-edge` | Title 600. |
| Hover, not current | `--row-hover` | `--edge` at full 0.38 | Cursor pointer. |
| Current (`aria-current="true"`) | `--signal-tint` | `--signal-border` | Inset left bar `box-shadow: inset 3px 0 0 var(--signal)`, title 650, cursor pointer. Hover on the current row keeps the tint and brightens only the border to `--signal-bright` at 0.75 alpha. |
| Focus-visible | unchanged per above | unchanged | Inset ring per section 8. Keyboard focus always wins visually over hover because hover is pointer-only. |
| Disabled (not selectable) | transparent | `--divider` | Text `--ink-2`, cursor default, no hover change. The row is a non-interactive element in this state, not a disabled button. |
| Offline session | `--row-rest` at reduced presence via border `--divider` | `--divider` | Status word "Offline", dot `#8fa9ad`. Word and dot carry the state. |

Composer and controls specifics: textarea background `--well`, border
`--edge-dim`, radius 11 px, placeholder `--ink-placeholder`. Send button is a
solid `--signal` fill with `--signal-ink` text, hover fill `--signal-bright`.
Stop button is a ghost button (`--btn-rest`) whose label is the word "Stop"
only; if a square glyph is wanted it is an 8 px CSS square in a
`aria-hidden` span, never part of the accessible name. Range inputs and
checkboxes use `accent-color: var(--signal)`. Checked snap buttons use
`--signal-tint-chip` background with a `--signal` border; unchecked snap
buttons use `--btn-rest` with `--edge-dim` border. Snap button titles are
sentence case: "Snap to top left", "Snap to top right", and so on. Footer hint
text: "Drag the header to move the widget. Esc collapses it. Session data
stays on this computer."

## 6. Cat colourway

Keep the geometry, layer order and state contract from `cat-design.md`
(`viewBox 0 0 100 100`, one SVG, `data-state` switching). Recolour only:

| Part class | New value | Was |
| --- | --- | --- |
| `.fur`, `.tail-shape` | `#e9f0ee` pale cool fur | `#eadbc3` warm cream |
| Outline on `.fur`, `.tail-shape`, `.inner-ear`, `.nose` | `#14262a` deep teal-ink, stroke 2.4 | `#38322c` warm brown |
| `.line` (eyes, mouth, brows) | `#14262a`, stroke 2.3 | `#38322c` |
| `.line-thin` (whiskers) | `#14262a` at 0.45 opacity, stroke 1.5 | `#38322c` |
| `.stripe` | `#8fb3ae`, stroke 2.4 | `#cdb38f` |
| `.inner-ear` | `#d99a94` muted dusty rose, stroke 1.3 | `#e7a9a2` |
| `.pad` | `#d9a49e` | `#f0c4be` |
| `.nose` | `#b97a72`, stroke 1.1 | `#c97e76` |
| `.cheek` (done only) | `#e8a09a` at 0.7 opacity | `#e8938a` |
| `.eye-dot` | `#14262a` | `#38322c` |
| `.z` letters | `#6fc7bc` | `#7e93a6` |

The pale fur is the silhouette against dark glass (11.39 : 1 over white app,
section 2) and the deep teal-ink linework on fur is 13.55 : 1. The small rose
parts are decoration inside the fur, not signal; the teal in stripes and zzzz
lettering is quiet enough that the UI signal stays the brightest teal on
screen.

Offline overrides, all under `[data-state="offline"]`: fur and tail `#aebfc2`,
inner ear `#cbd6d8`, stripes, nose and pad `#7e9499` (nose and pad were sharing
the grey-dark value), linework `#4e646b` (3.28 : 1 on the offline fur, above
the 3 : 1 graphical minimum), zzzz hidden with all animation off. Offline fur
against glass is 6.92 : 1 over a white app, so the grey cat still separates
from the glass while reading as drained beside the coloured states.

## 7. Motion and reduced motion

Keep the cat keyframes and durations from `cat-design.md` unchanged (breath
3.2 s idle, breathFast 1.8 s running, blink 4.2 s, earTwitch 5 s, tailSway
1.4 s running and 2.6 s done, pawKnead 0.9 s, zzzFloat 3.6 s with 0, 1.2 and
2.4 s delays, happyBounce 1.6 s). Worried stays an alert freeze with no
animation, offline keeps the `animation: none !important` kill-switch on every
animated part.

UI motion, all transform or opacity on composited properties, never layout:

- Buttons, rows and snap targets: `background-color` and `border-color`
  transitions of 120 ms ease. No transform on press (a 1 px translate on a
  dragging window reads as jitter).
- Running dot: opacity pulse between 0.65 and 1 over 1.6 s alternate. The
  status word carries the same information, so the pulse is decoration.
- Progress bar: existing slide keyframes at 1.1 s ease-in-out infinite on the
  3 px track, fill `--signal`.
- Expand and collapse: no CSS size animation. The native window bounds change
  in JS and a translucent window resizing mid-blur is the expensive case (see
  section 9). The panel simply appears at its final size; do not scale the
  panel content to fake the resize.
- Badge count change: no pop or bounce. The number swaps in the same tick as
  the accessible label.

Reduced motion (`prefers-reduced-motion: reduce`), exact behaviour:

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { transition: none !important; animation-duration: 0.01ms !important; }
  .cat-host * { animation: none !important; }
  .cat-host[data-state="idle"] .z { opacity: 0.85; }
  .dot.running { animation: none; opacity: 1; }
  .progress { visibility: hidden; }
  .progress.working { visibility: visible; }
  .progress span { animation: none; width: 100%; }
}
```

Every state remains distinguishable with zero motion: face geometry, ear
poses, the static zzzz at 0.85 opacity in idle, the full-width static progress
fill while working, and the status words.

Reduced transparency (`prefers-reduced-transparency: reduce`): set `--glass-a`
effects aside by overriding the surfaces to `background: var(--glass-solid)`
with `backdrop-filter: none`, and raise `--edge` usage to the same value
(the solid fill already gives the contrast of section 2 at better than the
0.86 floor). Legibility must not depend on blur being available.

## 8. Focus-visible

One treatment for every interactive element (buttons, pill-button, session
rows, textarea, range, checkbox, snap targets):

```css
:focus-visible {
  outline: 2px solid var(--signal-bright);
  outline-offset: -2px;
}
.session-item[aria-current="true"] {
  background: var(--signal-tint);
  box-shadow: inset 3px 0 0 var(--signal);
}
.session-item[aria-current="true"]:focus-visible {
  box-shadow: inset 3px 0 0 var(--signal), inset 0 0 0 2px var(--signal-bright);
}
```

The ring is inset (`-2px`) so it always sits on the control or glass surface
it belongs to: it is never clipped by the panel `overflow: hidden`, never
spills onto the app behind the window where `--signal-bright` against pure
white would be only 1.48 : 1, and it follows the element radius in Chromium.
An outline does not paint over `box-shadow`, so the selected row needs no
special-casing for the outline itself; the combined-shadow rule above is only
needed if a future change replaces the outline with an inset shadow ring on
that row. Computed contrast of the ring against its worst interior stack
(selected row over a white app) is 6.13 : 1, above the 3 : 1 non-text minimum.
Range and
checkbox inputs keep the native control visible (they are small and the ring
around them is drawn by the same rule) plus `accent-color: var(--signal)`.
The textarea focus state is the inset ring plus border `--signal` at full;
placeholder text is not shown while focused with text present. Focus is never
removed (`outline: none` without replacement is forbidden), and keyboard focus
order is pill controls, then panel header, list, composer, controls, matching
DOM order.

## 9. Do and don't, and performance

Do:

- Floor the glass at 0.86 alpha via the `--glass-a` remap and keep text opaque.
  This is the legibility guarantee over arbitrary apps.
- Carry state in words and geometry first (status word, cat face, elapsed
  text), colour second.
- Use stacked translucency for depth: glass, sheen, row well, composer well,
  each step at least the alphas in section 1.
- Keep the hairline at a constant 0.38 alpha so the edge is luminous at every
  slider position.
- Test over a pure white window, a pure black window and a playing video
  before shipping any token change.

Don't:

- No purple or blue gradients, and no gradient of any hue except the section 1
  sheen. No warm amber or coral fills except the semantic waiting and error
  pairs in section 1, always with a text label.
- No middle-dot or bullet separator strings in meta lines, hints or statuses.
  Use flex gaps, `margin-left: auto`, commas in prose, and the 1 px divider.
- No uppercase labels, no letter-spaced micro-type, no emoji or pictograph
  icons. Icon buttons use a 16 px inline SVG chevron, refresh arrow or
  collapse chevron with an `aria-label` in sentence case.
- No `opacity` below 1 on any container holding text. No text colour darker
  than `--ink-2` on rows, buttons or glass. `--ink-placeholder` appears only
  on the composer well.
- No `backdrop-filter` on rows, buttons, toast or any nested element. One
  filtered surface per visible state, the pill or the panel, never both.
- No animated blur radius, shadow, border-radius or window size in CSS.
- No colour-only signalling: a teal dot without the word "Working" is a bug.

Performance notes on `backdrop-filter` for this window:

- Area is the whole cost story. The pill is 168 x 66 = 11,088 px and the panel
  is 352 x 500 = 176,000 px. Even an 18 px blur over the panel is roughly
  sixteen times the pill cost and still under two percent of a 1080p frame, so
  on integrated GPUs the compositor pass is a few milliseconds when the
  backdrop actually changes. The pill can afford blur(14px); the panel uses
  blur(18px) because text sits on it for longer.
- The expensive case is not our content, it is the app behind us: a scrolling
  document, a 60 fps video or a game under an always-on-top window forces a
  fresh backdrop sample and blur each frame the backdrop moves, for as long as
  the widget is visible. That is unavoidable with real translucency and is
  bounded by the tiny areas above. Dragging the widget has the same cost per
  move frame; keeping the blur radius modest is the mitigation, not removing
  the glass.
- Scrolling the session list repaints list contents, not the backdrop, as long
  as the list is a normal overflowing box inside the one filtered surface. Do
  not promote rows with `will-change` or transforms; that can force extra
  layers against the backdrop without helping.
- `saturate()` is cheap next to the blur kernel; keep it, it stops white apps
  from washing the glass grey. Never animate the filter values, which would
  re-run the blur every frame even over a static backdrop.
- Software rendering fallback: if WebView2 falls back to CPU rasterisation,
  backdrop blur becomes a per-frame CPU cost. The `@supports` fallback in
  section 1 covers browsers without the property, and
  `prefers-reduced-transparency` covers users who opt out, but there is no
  reliable JS probe for GPU rasterisation. Accept the small-window cost and
  profile with the widget parked over a playing video; if profiling on a
  target machine is bad, the lever is reducing the panel blur radius, which
  costs legibility nothing because the alpha floor carries contrast.

## Summary

- Midnight Glass is near-black teal glass (`#071013`) at a floored alpha of 0.86 to 0.97 over any app, blurred 14 px on the pill and 18 px on the panel.
- One cyan-teal signal (`#2dd4bf`, bright `#5eead4`) carries running, selected, focus and primary actions, with amber and coral reserved for waiting and error words.
- Worst-case contrast at minimum opacity is computed and passes: primary text 8.09 to 11.76 to 1 over pure white, and 12.44 to 17.41 to 1 over pure black, across every surface stack.
- Secondary text (`#a9c6ca`) stays at or above 4.99 to 1 over white on the worst stack, which is why no darker grey is allowed for text and the alpha floor is load-bearing.
- Type is Segoe UI Variable at fixed px sizes for a 168 x 66 pill and a 352 x 500 panel, sentence-case labels, and meta lines built from flex gaps with no separator characters.
- The cat becomes pale cool fur (`#e9f0ee`) with deep teal-ink linework and muted rose details, keeping every state readable by face geometry at 40 px.
- Motion keeps the proven cat animations, adds only 120 ms colour transitions, and reduced-motion and reduced-transparency fallbacks are fully specified including a solid glass replacement.
- Cost is bounded by area (panel 176,000 px, one backdrop layer at a time, no nested filters, no animated blur), and the spec is drop-in tokens plus component rules with no JS changes beyond existing slider wiring.
