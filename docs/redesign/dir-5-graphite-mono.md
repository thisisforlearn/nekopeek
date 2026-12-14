# nekopeek — Direction 5: Graphite Mono

Dark, ultra-minimal, type-driven. Strict neutral greys for every surface,
border and text run (R=G=B in all hex values below). Hierarchy is carried by
**weight, size and position, never by hue**. Exactly two chromatic tokens
exist, reserved for two jobs only:

- `--signal #9FE3B0` — the word/label “Running” (pill count line, session-row
  status word). Text only. Never a fill, dot, glow, icon or progress bar.
- `--danger #B42318` — the permission badge background only. Never text,
  borders, errors, or any other control.

No gradients anywhere (no `linear-gradient`, no radial highlights, no glowing
dots/shadows). No decorative shadows at all; separation is 1px lines and
value steps. Square-ish radii: 8px outer, 4px inner, 2px progress track.
No middle-dot meta strings anywhere (see §3). Sentence-case labels
(“Select a session”, “Waiting for permission”); the lowercase brand
“nekopeek” and the product name “OpenCode” are the only exceptions.
Letter-spacing is 0 everywhere.

Sizes in this document are CSS px at 100% widget size (root font-size 16px,
so divide by 16 for rem). The existing size slider scales proportionally.

---

## 1. Tokens — drop-in `:root`

```css
:root {
  /* Surfaces. --panel is the only alpha-bearing token; the opacity
     slider already drives --panel-alpha (existing JS contract). */
  --panel-alpha: 0.97;
  --panel: rgba(22, 22, 22, var(--panel-alpha));   /* solid equiv #161616 */
  --surface-inset: rgba(0, 0, 0, 0.35);            /* solid equiv #0E0E0E at alpha 1 */
  --raise: rgba(255, 255, 255, 0.06);              /* solid equiv #242424 at alpha 1 */
  --toast-bg: #1F1F1F;                             /* solid, alpha-independent */

  /* Lines (semi-transparent so they track the panel alpha). */
  --line: rgba(255, 255, 255, 0.16);               /* solid equiv #3B3B3B at alpha 1 */
  --line-strong: rgba(255, 255, 255, 0.32);        /* solid equiv #616161 at alpha 1 */

  /* Text. Two lightness tiers only — see §2 for why there is no third. */
  --text: #F5F5F5;
  --text-dim: #D9D9D9;

  /* The only two chromatic tokens. */
  --signal: #9FE3B0;   /* "Running" label text only */
  --danger: #B42318;   /* permission badge background only */

  /* Focus + on-danger/on-inverse text. */
  --focus: #FFFFFF;
  --inverse-bg: #F5F5F5;  /* Send button / checked snap button */
  --inverse-text: #161616;

  /* Radii */
  --r-outer: 8px;
  --r-inner: 4px;

  font-size: 16px;
}
```

### Grey ramp and usage

| Token | Value | Usage |
| --- | --- | --- |
| `--panel` solid equiv | `#161616` | Pill and panel base ground (applied at `--panel-alpha`) |
| `--surface-inset` equiv | `#0E0E0E` @ alpha 1, `#2F2F2F` @ 0.78 over white | Composer textarea ground |
| `--raise` equiv | `#242424` @ 1, `#545454` @ 0.78 | **Maximum** raised value: row/button hover and selected row. Nothing lighter than 6% white may sit under text |
| `--toast-bg` | `#1F1F1F` (solid) | Toast ground; solid so it reads identically over list rows at any slider alpha |
| `--line` equiv | `#3B3B3B` @ 1 | 1px dividers, default button/row borders, textarea border, controls top rule. Decorative separators only — never the sole indicator of state |
| `--line-strong` equiv | `#616161` @ 1 | Outer pill/panel edge and hover border. Still decorative-tier, not a state carrier |
| `--text` | `#F5F5F5` | Primary text, titles, timers, Send/checked inverse ground |
| `--text-dim` | `#D9D9D9` | **All** secondary and meta text: status lines, hints, idle word, source line, placeholder, disabled labels |
| `--signal` | `#9FE3B0` | “Running” text only (pill count line when ≥1 running; row status word) |
| `--danger` | `#B42318` | Permission badge ground only |
| `--focus` | `#FFFFFF` | 2px `:focus-visible` outline (§8) |
| Cat tokens | §6 | Cat only; never reused for UI text/surfaces |

Removed warm tokens: `--ink`, `--ink-dim`, `--accent`, `--accent-ink`,
`--ok`, `--danger: #ff9d9d`, `--panel-edge` warm rgba, toast `#3a2b1d`.
Nothing accent-coloured remains: selection, checked snap buttons, range and
checkbox accents are all `--text`/inverse treatment.

---

## 2. Computed contrast (WCAG 2.x relative luminance)

Method: ratio = (L1 + 0.05) / (L2 + 0.05). Effective backgrounds are computed
by alpha-blending over a pure-white desktop (`#FFFFFF`), the worst case for a
dark translucent widget: `c′ = c_foreground·α + c_behind·(1−α)`, layered for
`--raise`/`--surface-inset` over the already-blended panel. Panel solid
`#161616` at the requested 78% over white blends to `#494949`.

**Floor check (current slider mapping):** `main.ts` maps slider 78% to
`--panel-alpha = 0.68 + (0.78 − 0.70)·0.97 = 0.758`, i.e. effective base
`#4E4E4E`, raised `#595959`. On that raised floor: `--text` 6.42:1,
`--text-dim` 4.96:1, `--signal` 4.70:1 — still ≥ 4.5:1. This is why there is
**no third, darker text tier**: `#CFCFCF` would sit at exactly 4.50:1 on that
floor and fails any darker raised value. Secondary and meta text share
`#D9D9D9` and are distinguished by size/weight/position, not lightness.

| Text on effective ground | Ground @ alpha 1.00 | Ground @ 0.78 over white | `--text #F5F5F5` | `--text-dim #D9D9D9` | `--signal #9FE3B0` |
| --- | --- | --- | --- | --- | --- |
| Panel/pill base `#161616` | `#161616` | `#494949` | 16.60 / 8.26 | 12.82 / 6.38 | 12.14 / 6.04 |
| Raised (hover/selected, max) | `#242424` | `#545454` | 14.24 / 6.95 | 11.00 / 5.36 | 10.41 / 5.08 |
| Inset field (textarea) | `#0E0E0E` | `#2F2F2F` | 17.71 / 12.28 | 13.68 / 9.49 | 12.95 / 8.98 |

Every cell is two ratios: at panel alpha 1.00, then at 0.78 over white.
All ≥ 4.5:1 (normal-text AA). Placeholder text (`--text-dim` on inset)
therefore passes at 9.49:1 worst case.

| Pair | Ratio | Requirement met |
| --- | --- | --- |
| Inverse text `#161616` on Send ground `#F5F5F5` (hover `#FFFFFF`) | 16.60 (18.10 hover) | ≥ 4.5:1, alpha-independent (solid) |
| Checked snap button = same inverse pair | 16.60 | ≥ 4.5:1 |
| Badge digit `#FFFFFF` on `--danger #B42318` | 6.57:1 | ≥ 4.5:1 at 10px bold |
| Badge silhouette on panel | white 1px badge border: 9.00:1 vs effective base @ 0.78 | ≥ 3:1 non-text (border is mandatory, §4) |
| Toast `--text` on solid `#1F1F1F` | 15.12:1 | ≥ 4.5:1 at any slider alpha |
| Toast `--text-dim` on `#1F1F1F` | 11.68:1 | ≥ 4.5:1 |
| Focus ring `#FFFFFF` vs base / raised / inset @ 0.78 | 9.00 / 7.57 / 13.39 | ≥ 3:1 non-text |
| Disabled label `--text-dim` on base @ 0.78 | 6.38:1 | ≥ 4.5:1 even though disabled is exempt |
| Cat ink `#232323` on fur `#EDEDED` | 13.42:1 | ≥ 4.5:1 (face legibility) |
| Fur `#EDEDED` silhouette vs base @ 1.00 / @ 0.78 | 15.46 / 7.69 | ≥ 3:1 non-text |
| Offline ink `#3D3D3D` on offline fur `#A8A8A8` | 4.57:1 | ≥ 4.5:1 |
| Offline fur `#A8A8A8` vs base @ 0.78 | 3.79:1 | ≥ 3:1 non-text |

Hard rules that follow from the table: no text colour darker than `#D9D9D9`;
no raised surface lighter than `--raise` (6% white) under text; the badge
keeps its 1px `#FFFFFF` border (red-on-panel luminance alone is 1.37:1 at
the 0.78 floor, so the digit-shaped block must not rely on the red edge).

Mid-greys `#8A8A8A`–`#A3A3A3` are **never text** in this direction; they appear
only as cat detail fills, the scrollbar thumb, and decorative linework.

---

## 3. Type

Stack (system only, no webfont — offline tiny widget, native Windows face):

```css
font-family: "Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif;
```

Weights used: 400, 500, 600, 700 only (no 800/900 synthetic bold, no italic
except none). `font-variant-numeric: tabular-nums` on every elapsed/timer/
count value so ticks never jitter the grid.

| Role | Size / line-height | Weight | Colour |
| --- | --- | --- | --- |
| Pill count line | 13 / 16 | 700 | `--text`; `--signal` when ≥1 running |
| Pill timer line | 11 / 14 | 500 | `--text-dim`, tabular |
| Panel name “nekopeek” | 14 / 17 | 700 | `--text` |
| Panel status line | 11 / 14 | 500 (600 for waiting-for-permission) | `--text-dim` (permission state: `--text`) |
| Session title | 13 / 17 | 600 (700 when selected) | `--text` |
| Row status word | 11 / 14 | 700 running / 500 idle | `--signal` / `--text-dim` |
| Row elapsed (right column) | 11 / 14 | 600 running / 500 idle | `--text` / `--text-dim`, tabular |
| Row source line (agent, model, folder) | 11 / 14 | 500 | agent `--text-dim`, model/folder `--text-dim` (position separates them) |
| Textarea | 13 / 18 | 400 | `--text`; placeholder `--text-dim` |
| Buttons (Send, Stop, icon buttons) | 12 / 14 | 600 (Send 700) | per §5 |
| Badge digit | 10 / 14 | 700 | `#FFFFFF` on `--danger` |
| Composer target, controls labels | 11 / 14 | 500 | `--text-dim` |
| Hints (composer + controls) | 11 / 14 | 400 | `--text-dim` |
| Empty state | 12 / 17 | 500 | `--text-dim` |
| Toast | 12 / 16 | 500 (error 600) | `--text` on `--toast-bg` |

Minimum text size anywhere is 10px (badge digit only, bold, on solid red).

### Separators and copy (no middle dots, ever)

- No middle-dot, bullet, pipe, slash or em-dash separator is used to join
  meta fields in any visible string. Fields are separate elements laid out in columns with gap spacing
  (§5), or clauses joined by commas in a sentence.
- Pill: line 1 is the count sentence, line 2 is the bare elapsed time or the
  offline phrase. Nothing joins them.
- Panel status, visible text, by priority: offline → error string or
  “Offline”; pending → “N waiting for permission”; running → “N running,
  M total”; otherwise → “M total, nothing running”. Version/endpoint move to
  the status element’s `title` attribute; they are never in the visible line.
- Row source line: three separate `<span>`s (agent / model / folder), flex
  `gap: 8px`, no separator glyph. The row `aria-label` keeps the existing
  prose form with commas: “Title. Running. Agent, model, folder. Elapsed
  mm:ss.”
- Composer hint: “Enter sends, Shift+Enter adds a new line, Esc collapses”.
- Controls hint: “Drag the header to move, Esc collapses. Only your local
  OpenCode service is contacted.”
- Composer target: selected session title only (drop the arrow glyph), or
  “Select a session” / “Previous session ended, select one”.
- Pill timer offline text is “Not connected” (fits the 78px text column;
  “OpenCode not found” truncates at this size and must not be used there).
- Pill `aria-label`: “nekopeek, N running. Activate to expand the session
  list.” plus “, N permission requests waiting” appended when the badge shows.
- Sentence case everywhere. No uppercase labels, no letter-spaced eyebrows.

---

## 4. Pill layout — 168 × 66 px

`#pill` is border-box 168×66, `border: 1px solid var(--line-strong)`,
`border-radius: var(--r-outer)`, `padding: 6px`, flex row, `align-items:
center`, `gap: 6px`. Inner content width: 168 − 2 (border) − 12 (padding)
= 154px. The badge is absolutely positioned so showing/hiding it shifts
nothing.

| Element | Box | Notes |
| --- | --- | --- |
| Cat host | 40 × 40, `flex: none` | Vertically centred in the 52px content height. `pointer-events: none` |
| Text block `#pill-button` | `flex: 1`, `min-width: 0`, height 32 | Line 1 count 13/16 700, line 2 timer 11/14 500, 2px gap between lines. Line 2 height is always reserved (blank when no timer) so the block never jumps |
| Text width (no badge in flow) | 154 − 40 − 6 − 6 − 24 = **78px** | “12 running” at 13px/700 fits; overflow is ellipsis on line 1 only |
| Expand button | 24 × 24, `flex: none`, radius 4 | Glyph `‹`, 16px, `--text-dim`, transparent ground; hover `--raise` + `--text` |
| Permission badge | absolute `top: 4px; right: 4px`, min-width 16 × height 16 | `position: relative` on `#pill`. Solid `--danger`, 1px solid `#FFFFFF` border (box-sizing border-box), radius 4 (square, not a pill/circle), digit 10px/700 `#FFFFFF`, `padding: 0 3px`, `display: grid; place-items: center`. Keeps the existing `title` tooltip |
| Drag region | whole pill except button/badge | Unchanged `-webkit-app-region` behaviour; badge is `pointer-events: none` |

Pill states: ≥1 running → count line `--signal` (the whole line is the label;
that is the one place green appears in the pill) and timer shows the longest
running elapsed as bare tabular `mm:ss` / `h:mm:ss` (drop the stopwatch glyph).
0 running → count `--text` (“0 running”), timer line blank but reserved.
Offline → line 1 “Offline” `--text`, line 2 “Not connected” `--text-dim`,
badge hidden, cat `offline`. Pending permission does not recolour the count;
the red badge alone carries it (plus `worried` cat face).

---

## 5. Panel layout — 352 × 500 px, and row anatomy

`#panel` is border-box 352×500, border/radius as pill, `padding: 10px 12px`,
flex column. Content width 352 − 2 − 24 = **326px**. All text is
left-aligned on one grid; the only right-aligned column is elapsed time.

Vertical structure (top to bottom, fixed heights; list absorbs the rest):

| Block | Height / spacing |
| --- | --- |
| Header | 36px: cat 36×36, `gap: 8px`, title block `flex: 1` (name 14/17 over status 11/14, both ellipsis), refresh 28×28, `gap: 6px`, collapse 28×28. Buttons radius 4, transparent, `--text-dim`, hover `--raise` + `--text` |
| Progress | Reserved always: `margin: 8px 0 2px`, height 3, radius 2, track `rgba(255,255,255,0.12)`, span solid `--text` width 38% (never `--signal`). `visibility: hidden` when idle — polls must not shift layout |
| Session list | `flex: 1; min-height: 80px`, `margin-top: 6px`, `gap: 4px`, `overflow-y: auto`, thin scrollbar thumb `#6E6E6E` on transparent |
| Empty state | `margin: 16px 2px 0`, 12/17 `--text-dim`, left-aligned |
| Composer | `margin-top: 8px`. Textarea height 54 (rows 2 × 18 line-height + 16 padding + 2 border), `padding: 8px 10px`, radius 4, ground `--surface-inset`, border `--line`. Hint `margin-top: 4px` (above, §3). Composer row `margin-top: 6px; gap: 6px; height: 28px`: target `flex: 1` ellipsis 11px; Stop button ghost (transparent, `--line` border, `--text`, 12px/600, “Stop” — drop the stop-square glyph); Send inverse (§1) `padding: 0 14px` |
| Controls footer | `margin-top: 10px; padding-top: 8px; border-top: 1px solid var(--line)`, flex wrap `gap: 6px 12px`, 11px `--text-dim`. Range width 80px, `accent-color: var(--text)`. Checkboxes `accent-color: var(--text)`. Snap buttons 24×24 radius 4, `--text-dim`; checked = inverse pair (`--inverse-bg` ground, `--inverse-text` glyph). Hint `flex-basis: 100%` |

### Session row anatomy (326px wide, `padding: 8px 10px 8px 13px`)

Content column starts 13px from the row edge in **every** row, so titles
align on one grid whether or not the selected bar is present. Row minimum
height 66px (one-line title); maximum 83px (two-line title) at the paddings
below. Radius 4, 1px `--line` border, transparent ground by default.

| Line | Spec |
| --- | --- |
| 1. Title | 13/17, 600, `--text`, `-webkit-line-clamp: 2`, ellipsis |
| 2. Meta row | `margin-top: 3px`, height 14, flex, `justify-content: space-between`, `align-items: baseline`, `gap: 8px`. Left: status word (§ states). Right: elapsed, `flex: none`, tabular, bare `mm:ss` / token fallback text from existing JS |
| 3. Source line | `margin-top: 2px`, height 14, flex `gap: 8px`, `overflow: hidden`. Agent span `flex: none`, model span `flex: none`, folder span `flex: 1; min-width: 0` ellipsis. Three elements, no separator character (replaces the current dotted joined string in `fillRow`) |

The decorative `.dot` element is removed entirely (markup and CSS, including
the green glow). Running must never be carried by a dot alone.

### Row states

| State | Ground / border | Title | Status word (line 2 left) | Elapsed (line 2 right) |
| --- | --- | --- | --- | --- |
| Default (idle) | transparent, `--line` | 600 `--text` | “Idle”, `--text-dim` 500 | `--text-dim` 500 tabular |
| Running | transparent, `--line` | 600 `--text` | “Running”, `--signal` 700 | `--text` 600 tabular |
| Hover | `--raise`, `--line-strong` | unchanged | unchanged | unchanged |
| Selected (`aria-current="true"`) | `--raise`, `--line-strong`, `box-shadow: inset 3px 0 0 var(--text)` | 700 | unchanged | unchanged |
| Running + selected | `--raise`, `--line-strong`, same 3px inset bar | 700 | “Running”, `--signal` 700 on raised ground (5.08:1 @ 0.78, 4.70:1 @ 0.76 floor) | `--text` 600 |
| Focus-visible | §8 ring; ground unchanged | unchanged | unchanged | unchanged |

Running therefore reads four ways at once without any dot: the word
“Running” in signal green at 700, a ticking tabular elapsed in primary text,
the kneading cat when anything runs, and the pill count line. Idle is the
same slot in dim 500 — the word itself is the indicator, so colour is never
the only channel. There is no per-row “needs permission” state: permission
counts are global in the data model, so that state lives only in the panel
status line and the pill badge. Do not invent a per-row permission variant.

Toast: `left/right/bottom: 8px`, `padding: 8px 10px`, radius 4, solid
`--toast-bg`, 1px `--line-strong` border, 12/16 `--text`, no shadow. Error
variant: same ground, weight 600, plus `box-shadow: inset 3px 0 0
var(--text)` — no red, no pink text. The word “Error” is not prepended;
colour is never the error channel.

Disabled: `--text-dim` text on transparent/`--line` border, `cursor:
default`, no opacity reduction (opacity would break the §2 ratios). Send
disabled keeps the inverse ground? No — disabled Send drops to transparent
ground, `--line` border, `--text-dim` 600 text, so disabled never looks
clickable-inverse.

---

## 6. Cat colourway (grey/cream mono)

Geometry, layer order, expression sets and the `data-state` contract are
unchanged from `docs/research/cat-design.md` (one inline SVG, CSS toggles
`.eyes-*`, `.mouth-*`, brows, cheeks, `.zzz`; values `idle | running | done |
worried | offline`). Only fills change. “Cream” here is neutralised to a
pure grey so the cat obeys the same no-hue rule as the UI.

| Part / class | Fill / stroke |
| --- | --- |
| `.fur`, `.tail-shape` | fill `#EDEDED`, stroke `#232323` 2.4, round joins/caps |
| `.inner-ear` | fill `#C9C9C9`, stroke `#232323` 1.3 (replaces pink) |
| `.pad` | fill `#A3A3A3` (replaces pink-soft) |
| `.nose` | fill `#595959`, stroke `#232323` 1.1 (replaces rose) |
| `.cheek` (done only) | fill `#C9C9C9`, opacity 0.55 — a grey value step, not blush |
| `.eye-dot` | fill `#232323` |
| `.line` (eyes-closed/happy/flat, mouths, brows) | stroke `#232323` 2.3 |
| `.line-thin` (whiskers) | stroke `#232323` 1.5, opacity 0.45 |
| `.stripe` | stroke `#8C8C8C` 2.4 (decorative only; state never carried by stripes) |
| `.toe` | `display: none` at 36–40px (subpixel speckle, as now) |
| `.z` (idle floating letters) | fill `#C9C9C9`; font `"Segoe UI Variable Text", "Segoe UI", sans-serif`, italic 700, sizes 10/13/16 (drops “Segoe Print”) |

Offline overrides (`[data-state="offline"]`): fur/tail `#A8A8A8`; inner-ear
`#8C8C8C`; pad and nose `#6E6E6E`; stripe `#6E6E6E`; all linework
(`.line`, `.line-thin`, `.toe`) stroke `#3D3D3D`. Cheeks and zzz are already
state-gated off in offline. Worried legibility at 36–40px: brows stroke 3.2
and `.mouth-worried` stroke 2.8 at **all** sizes in this direction (replaces
the `.small`-only boost).

---

## 7. Motion and reduced motion

Retained from the cat contract, unchanged durations; transforms only, no
layout properties animated, no fades of whole surfaces:

- `idle`: `breath` 3.2s ease-in-out infinite alternate (scale 1→1.025);
  `zzzFloat` 3.6s linear, delays 0/1.2/2.4s.
- `running`: `breathFast` 1.8s; `blink` 4.2s linear; `earTwitch` 5s;
  `tailSway` 1.4s; `pawKnead` 0.9s ease-in-out infinite alternate.
- `done`: `happyBounce` 1.6s; `tailSway` 2.6s.
- `worried`: no animation (alert freeze; static ear/brow/mouth pose carries it).
- `offline`: `animation: none !important` on every animated part (keep the
  belt-and-braces kill-switch).
- Panel progress: existing `slide` 1.1s ease-in-out infinite on the solid
  `--text` span. No expanding/collapsing size animation for pill↔panel;
  the window switch is instant.
- Hover: `background-color`/`border-color` transitions only, 120ms ease-out,
  on buttons and rows. Nothing else transitions.

`@media (prefers-reduced-motion: reduce)`: kill **all** cat animation and
all transitions (`animation: none !important; transition: none`); idle `.z`
renders statically at opacity 0.8; progress span stops with `width: 100%`
and the track stays visible while refreshing. Every state remains
distinguishable statically (face geometry, ears, grey offline palette, and
the text labels), per the cat contract.

---

## 8. Focus-visible

One treatment for every interactive element (buttons, rows, textarea,
range, checkbox, snap buttons, `#pill-button`):

```css
:focus-visible {
  outline: 2px solid var(--focus); /* #FFFFFF */
  outline-offset: 2px;
}
```

- The ring always sits 2px **off** the element, on panel ground — never on a
  fill — so contrast is the §2 focus row (9.00:1 @ 0.78 base, 7.57:1 raised,
  13.39:1 inset). This is also why Send can keep the universal white ring:
  its ground is `#F5F5F5`, but the ring never touches that ground.
- Rows: `outline-offset: 1px` (the 4px list gap contains the ring; the
  2px-thick ring extends 3px into the gap and over panel ground).
- Pill: 6px padding absorbs the offset; the pill must not clip overflow.
- No `box-shadow` halo, no glow. Focus is never colour-alone reduced: the
  ring also displaces nothing (outline only, zero layout shift).
- Range/checkbox: same outline rule applies on `:focus-visible`; their
  `accent-color` is `--text`, which is unrelated to the ring colour.

---

## 9. Do / don’t

**Do**

- Use only `#F5F5F5` / `#D9D9D9` for text; differentiate by size and weight.
- Keep every raised surface at or below `--raise` (6% white).
- Say running in words: signal-green “Running” label + primary tabular elapsed.
- Separate meta fields with layout (columns, 8px gaps), test at panel alpha
  0.78 over a white desktop before shipping any colour change.
- Keep red inside the badge’s white border, badge only, count as text.
- Keep sentence case, left-aligned grid, 8/4/2px radii, flat fills.

**Don’t**

- No gradients, glows, drop shadows, blur-on-colour, or warm/cool tinted greys.
- No third text tier darker than `#D9D9D9`; no `#8A8A8A`–`#A3A3A3` text.
- No middle-dot, pipe, slash or em-dash joins, and no stopwatch/arrow/square meta glyphs.
- No status dot (glowing or otherwise) as a running indicator — alone or at all.
- No green fills, progress bars, icons, checkboxes or scrollbars; green is
  the word “Running” and nothing else.
- No red text, red borders, red errors, or pink anywhere — badge ground only.
- No uppercase/tracked labels, no 800+ weights, no italic UI text, no
  opacity-dimmed text for disabled states.
- No animation of width/height/top/left; transforms and the progress slide only.

---

## 10. Summary

1. Graphite Mono: neutral greys only (`#161616` panel, `#F5F5F5`/`#D9D9D9` text), 8px/4px square-ish radii, no gradients, shadows or glows.
2. Two chromatic tokens total: `--signal #9FE3B0` for the word “Running”, `--danger #B42318` for the permission badge ground.
3. All text passes AA at panel alpha 0.78 over white (worst raised value: 6.95 / 5.36 / 5.08) and at the true 0.76 slider floor (6.42 / 4.96 / 4.70).
4. No third text tier: `#CFCFCF` hits exactly 4.50:1 at the floor, so secondary/meta share `#D9D9D9` and hierarchy comes from size/weight.
5. Pill 168×66: 40px cat, 78px two-line text column, 24px chevron, badge absolutely corner-pinned so it never shifts layout.
6. Panel 352×500 rows drop the glowing dot: status word plus tabular elapsed carry running; agent/model/folder become separated spans, never a dotted string.
7. Cat is flat neutral cream-grey (`#EDEDED`/`#232323`, grey offline) with the existing state geometry and motion; reduced-motion kills animation but keeps every state readable.
8. Focus is a universal 2px white ring offset 2px onto panel ground (≥7.57:1 worst case), and red/green never appear outside their two reserved jobs.
