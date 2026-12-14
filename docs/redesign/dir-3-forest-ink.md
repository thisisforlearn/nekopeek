# Forest Ink — nekopeek dark direction (dir-3)

Status: implementable spec only. No code in this document's scope was changed
while writing it. Baseline read before writing: `D:\mes\src\style.css`
(current warm-brown-token theme, lines 1–13; pill lines 48–81; cat lines
87–189; panel lines 191–264), `D:\mes\index.html` (pill lines 13–22, panel
lines 24–73), `D:\mes\src\cat.svg` (one 100×100 SVG, all five faces in one
file), and `D:\mes\docs\research\cat-design.md` (state contract, palette,
animation durations to keep).

One-line idea: a deep green-black inkwell that the widget floats in, warm
paper text like a field notebook, and exactly one living signal colour —
sage — used only where something is working, selected, focused, or sendable.
Organic but precise: larger radii than today, flat editorial rows, soft
inset light instead of glow.

---

## 1. Tokens — full `:root` table

Drop-in replacement for the current `:root` block (`style.css` lines 1–13).
Hex is the opaque colour. `rgba(...)` forms exist only where a surface is
explicitly translucent over the panel; see the alpha column.

```css
:root {
  /* Surfaces: deep green-black ink */
  --forest-950: #0B1710;          /* sunken: textarea, inputs */
  --forest-900: #101E14;          /* panel/pill base RGB 16 30 20 */
  --forest-850: #16271B;          /* toast */
  --forest-raised: #182D1F;       /* solid raised: row/button hover */
  --forest-raised-2: #1E3826;     /* solid raised-strong: pressed */
  --surface-selected: #2B3C29;    /* solid selected row (see note) */

  /* Text: warm paper */
  --paper: #F2EBD9;               /* primary text */
  --paper-dim: #D9CFB4;           /* secondary text (only dim tone) */
  --paper-on-clay: #FFF8EC;       /* text on clay badge only */

  /* Signal: sage/lime, the single live colour */
  --sage: #B7D99A;                /* running, selected, focus, send fill */
  --sage-bright: #CDE6AC;         /* send hover fill only */
  --sage-ink: #0F1F13;            /* text on sage fills */

  /* Clay: reserved for badge / danger, never decoration */
  --clay: #B84A38;                /* badge fill */
  --clay-text: #F5BCA8;           /* danger text on forest */

  /* Panel translucency (driven by the Opacity slider, see below) */
  --panel-alpha: 1.0;
  --panel: rgba(16, 30, 20, var(--panel-alpha));

  /* Edges: paper at low alpha over the forest base */
  --edge: rgba(242, 235, 217, 0.22);
  --edge-subtle: rgba(242, 235, 217, 0.14);
  --edge-strong: rgba(242, 235, 217, 0.38);
  --edge-sage: rgba(183, 217, 154, 0.60);

  /* Input fill is opaque on purpose (alpha-independent) */
  --sunken: var(--forest-950);

  /* Radii: larger than current 1.1rem/0.55rem scale */
  --radius-pill: 20px;
  --radius-panel: 18px;
  --radius-row: 14px;
  --radius-input: 12px;
  --radius-toast: 12px;
  --radius-control: 10px;
  --radius-badge: 999px;

  /* Inset light only. An outer CSS shadow on an element that fills a
     transparent window is clipped at the window edge, so softness inside
     the widget comes from this inset pair; outer elevation is the native
     window shadow, not CSS. */
  --shadow-inset-light: inset 0 1px 0 rgba(242, 235, 217, 0.07),
                        inset 0 -1px 0 rgba(4, 10, 6, 0.35);
  --shadow-toast: 0 8px 22px rgba(4, 10, 6, 0.48);

  /* Motion */
  --ease-out: cubic-bezier(0.22, 1, 0.36, 1);
  --dur-hover: 120ms;
  --dur-press: 80ms;
  --dur-toast: 140ms;

  font-size: 16px;
}
```

| Token | Hex / value | Role | Alpha behaviour |
| --- | --- | --- | --- |
| `--forest-950` | `#0B1710` | Sunken inputs, textarea fill | Solid (opaque element) |
| `--forest-900` | `#101E14` | Pill and panel base | Translucent via `--panel-alpha` |
| `--forest-850` | `#16271B` | Toast fill | Solid |
| `--forest-raised` | `#182D1F` | Hover for rows and buttons | Solid |
| `--forest-raised-2` | `#1E3826` | Pressed rows/buttons | Solid |
| `--surface-selected` | `#2B3C29` | Selected session row fill | Solid (see note) |
| `--paper` | `#F2EBD9` | Primary text, glyphs | Opaque |
| `--paper-dim` | `#D9CFB4` | Secondary text, hints, meta | Opaque |
| `--paper-on-clay` | `#FFF8EC` | Badge number only | Opaque |
| `--sage` | `#B7D99A` | Running dot, progress, selected bar/border, focus ring, send fill, snap-checked glyph | Opaque |
| `--sage-bright` | `#CDE6AC` | Send-button hover fill only | Opaque |
| `--sage-ink` | `#0F1F13` | Text on sage fills | Opaque |
| `--clay` | `#B84A38` | Permission badge fill; error toast border | Opaque |
| `--clay-text` | `#F5BCA8` | Danger/warning text on forest | Opaque |
| `--edge` | paper 22% | Panel/pill 1px border, textarea border | Translucent over base |
| `--edge-subtle` | paper 14% | Row and ghost-button borders | Translucent over base |
| `--edge-strong` | paper 38% | Hover borders | Translucent over base |
| `--edge-sage` | sage 60% | Selected row border | Translucent over base |

Rules that make the table safe:

- **Only two text tones exist** (`--paper`, `--paper-dim`), plus `--sage`,
  `--clay-text`, and `--sage-ink`/`--paper-on-clay` on their named fills.
  There is deliberately no third “faint” grey: at small sizes a third tone
  is where contrast quietly fails over bright windows behind the widget.
- **Interior filled surfaces are solid hex, not rgba tints.** A solid
  `#182D1F` row hover covers the translucent panel, so its text contrast
  is independent of what is behind the window. `--surface-selected`
  `#2B3C29` is the solid equivalent of sage at 16% over `--forest-900`
  (16% sage over `#101E14` composites to exactly `#2B3C29` at full panel
  opacity) — chosen solid because the same 16% tint left translucent over
  white at 78% panel alpha falls to a mid-grey where `--paper-dim` text
  drops to roughly 3.9:1 (computed in §2). Solid keeps it at 7.60:1.
- **No gradients anywhere**: no linear/radial gradients on surfaces,
  progress, scrollbar, cat, or shadows. Flat fill plus the inset-light
  pair above is the whole surface model. There is no purple and no blue
  anywhere in this direction, including the cat (see §6, where the current
  blue-grey “z” `#7E93A6` and offline blue-greys are replaced).
- **Opacity mapping must change with this direction.** Today
  `applyOpacity()` in `main.ts` maps the slider through
  `alpha = 0.68 + (opacity − 0.7) × 0.97`, so slider 78% renders panel
  alpha ≈0.76 and slider 100% renders ≈0.97. Forest Ink specifies the
  direct mapping `alpha = opacity` (slider 78 → `--panel-alpha: 0.78`,
  slider 100 → `1.0`) so that the contrast table in §2 is exact at the
  stated worst case, and 100% is a true solid ink panel. Text itself is
  never faded by the slider (background-only alpha, as today).

Scrollbar (panel list): `scrollbar-width: thin` plus WebView2 rules —
8px wide, thumb `rgba(217, 207, 180, 0.35)` at rest and `0.55` on hover,
`border-radius: 99px`, track transparent. Decorative; the list is fully
keyboard reachable without it.

---

## 2. Contrast — computed ratios

Method (recompute exactly like this to verify): WCAG relative luminance,
`L = 0.2126R + 0.7152G + 0.0722B` over linearised sRGB channels, ratio
`(L1 + 0.05) / (L2 + 0.05)`. Translucent panel over an app is composited
per channel as `C = alpha × C_base + (1 − alpha) × C_behind`. Worst case
behind the window is pure white `#FFFFFF` (brightest possible app), at the
slider minimum **78% panel alpha** (direct mapping, §1). “100%” column is
the same pair at slider 100% (solid `#101E14`). Solid interior surfaces do
not change with slider position, so they have one number.

Blended worst-case panel: `#101E14` at 0.78 over `#FFFFFF` =
**`#455048`** (69, 80, 72 per channel, rounded).

| Pair (foreground on background) | 100% panel | 78% over white | Required | Verdict |
| --- | --- | --- | --- | --- |
| `--paper` `#F2EBD9` on `--forest-900` `#101E14` | 14.50:1 | 7.08:1 | ≥4.5 text | Pass AAA even at worst case |
| `--paper-dim` `#D9CFB4` on `--forest-900` | 11.11:1 | 5.43:1 | ≥4.5 text | Pass AA at worst case (this pair is why only two text tones exist) |
| `--sage` `#B7D99A` on `--forest-900` (running text/icons) | 11.01:1 | 5.37:1 | ≥4.5 text, ≥3 UI | Pass |
| `--sage-bright` `#CDE6AC` on `--forest-900` | 12.74:1 | 6.22:1 | ≥4.5 | Pass (hover fills are used with dark ink, see below) |
| `--paper` on `--forest-raised` `#182D1F` (hover rows/buttons, solid) | 12.32:1 | 12.32:1 (solid) | ≥4.5 | Pass |
| `--paper-dim` on `--forest-raised` | 9.44:1 | 9.44:1 (solid) | ≥4.5 | Pass — only valid because the fill is solid |
| `--paper` on `--surface-selected` `#2B3C29` (solid) | 9.92:1 | 9.92:1 (solid) | ≥4.5 | Pass |
| `--paper-dim` on `--surface-selected` | 7.60:1 | 7.60:1 (solid) | ≥4.5 | Pass (meta line inside selected row) |
| `--sage` on `--surface-selected` (inset bar, checked snap glyph) | 7.53:1 | 7.53:1 (solid) | ≥3 UI | Pass |
| `--paper` on `--sunken` `#0B1710` (textarea text, solid) | 15.43:1 | 15.43:1 (solid) | ≥4.5 | Pass |
| `--paper-dim` on `--sunken` (placeholder, disabled text) | 11.83:1 | 11.83:1 (solid) | ≥4.5 | Pass |
| `--clay-text` `#F5BCA8` on `--forest-900` (danger text) | 10.38:1 | 5.07:1 | ≥4.5 | Pass |
| `--sage-ink` `#0F1F13` on `--sage` `#B7D99A` (Send label) | 10.94:1 | 10.94:1 (fill is solid) | ≥4.5 | Pass |
| `--sage-ink` on `--sage-bright` `#CDE6AC` (Send hover) | 12.65:1 | 12.65:1 (solid) | ≥4.5 | Pass |
| `--paper-on-clay` `#FFF8EC` on `--clay` `#B84A38` (badge number) | 4.88:1 | 4.88:1 (badge is solid) | ≥4.5 | Pass AA for the 11px bold number |
| Cat fur `#E9DFC0` on `--forest-900` (silhouette) | 12.96:1 | 6.33:1 | ≥3 graphics | Pass |
| Cat outline `#26331F` on cat fur `#E9DFC0` | 10.02:1 | 10.02:1 | ≥3 graphics | Pass |
| Cat nose `#B65F4C` on cat fur | 3.34:1 | 3.34:1 | ≥3 graphics | Pass |
| Offline linework `#44523F` on offline fur `#B7BCA9` | 4.27:1 | 4.27:1 | ≥3 graphics | Pass |
| Focus ring `--sage` on `--forest-900` | 11.01:1 | 5.37:1 | ≥3 UI | Pass |
| Disabled controls: `--paper-dim` on `--forest-900` / on `--forest-raised` | 11.11:1 / 9.44:1 | 5.43:1 / 9.44:1 | ≥4.5 | Pass — disabled state must not use opacity fade (see §5) |

Known exception, stated plainly: the clay badge fill against the blended
panel is only 3.35:1 at 100% and ≈1.6:1 at 78% over white, because a
mid-red on a mid green-grey cannot reach 3:1 at that blend. The badge is
never the only cue: it carries a number at 4.88:1, sits on the worried cat
face, is backed by the panel status sentence (“2 waiting for permission.”)
and the existing live-region announcements, and gets a 1px
`rgba(255, 248, 236, 0.35)` rim to separate it from the panel. Do not try
to fix this pair by lightening the clay — that breaks the 4.88:1 number
contrast above.

Usage rules that follow from the numbers:

- `--paper-dim` small text is allowed on: translucent `--forest-900`
  (5.43:1 worst case), solid `--forest-raised`, solid
  `--surface-selected`, solid `--sunken`. It is **not** allowed on any
  translucent sage/raised tint laid over the panel — that is the failure
  mode the solid selected fill exists to prevent.
- Sage **text** (`--sage` as a foreground) is allowed on `--forest-900`
  and `--sunken` only. On solid raised/selected fills, sage is used for
  bars, dots, and glyphs (≥3:1 graphics), with words set in paper tones.
- Clay text (`--clay-text`) is used only at ≥12px on forest/sunken
  backgrounds, never on clay fill and never on raised hover fills.

---

## 3. Typography — stack, scale, separators, case

Stack (Windows-native only; the widget must not depend on a webfont load):

```css
--font-ui: "Segoe UI Variable Text", "Segoe UI", system-ui,
           -apple-system, "Helvetica Neue", Arial, sans-serif;
--font-mono: "Cascadia Mono", "Cascadia Code", Consolas,
             "Courier New", monospace;
```

`--font-mono` is used only for elapsed times and token counts, where a
fixed-width ledger column reads as “editorial rows”, not as code. All
other text is `--font-ui`. No italic anywhere except none at all —
placeholders and hints are upright.

Per-element scale at widget size 100% (px; rem = px ÷ 16). “Case” is
sentence case throughout (§3.1).

| Element | Font | Size / weight | Line-height | Case / transform | Colour |
| --- | --- | --- | --- | --- | --- |
| Pill count (“3 running”, “Offline”) | UI | 14px / 700 | 18px (1.29) | Sentence | `--paper` |
| Pill timer (“12:34”, “Not found”) | Mono | 12px / 500 | 16px (1.33) | As written, tabular nums | `--paper-dim` |
| Pill badge number | UI | 11px / 700 | 1.0 | Digits only | `--paper-on-clay` on `--clay` |
| Panel name (“nekopeek”) | UI | 15px / 700 | 18px (1.2) | Wordmark stays lowercase | `--paper` |
| Panel status | UI | 12px / 400 | 16px (1.33) | Sentence | `--paper-dim` |
| Session row title | UI | 14px / 600 | 19px (1.36), clamp 2 lines | Sentence (title text as supplied) | `--paper` |
| Session row meta (agent/model/directory) | UI | 12px / 400 | 17px (1.42) | As supplied, no transform | `--paper-dim` |
| Session row elapsed (running) | Mono | 12px / 600 | 17px | `mm:ss` / `h:mm:ss`, tabular | `--paper` |
| Session row tokens (idle, e.g. “4.2k out”) | Mono | 12px / 500 | 17px | As formatted | `--paper-dim` |
| Empty state | UI | 13px / 400 | 20px (1.54), centred | Sentence | `--paper-dim` |
| Textarea text and placeholder | UI | 14px / 400 | 20px (1.45) | Sentence | `--paper` / `--paper-dim` |
| Composer hint | UI | 12px / 400 | 16px (1.33) | Sentence | `--paper-dim` |
| Composer target (“To: …”) | UI | 12px / 500 | 16px (1.33) | Sentence | `--paper-dim` |
| Buttons (Send, Stop, Refresh, Collapse) | UI | 13px / 600 (Send 700) | 1.0 | Sentence, single word where possible | Per §5 |
| Control labels (Size, Opacity, On top…) | UI | 12px / 500 | 16px (1.33) | Sentence | `--paper-dim` |
| Controls hint | UI | 12px / 400 | 16px (1.33) | Sentence | `--paper-dim` |
| Snap glyphs (⤢ ⤒ ⤡ ⤣ ⤤) | UI | 13px / 400 | 1.0 | — | `--paper` (checked: `--sage`) |
| Toast | UI | 13px / 500 | 18px (1.38) | Sentence | `--paper` |

Letter-spacing is `0` everywhere labels appear (the current
`letter-spacing: 0.02em` on the panel name is removed). No uppercase
transforms, no tracking-out — at 11–14px an uppercase tiny label is the
first thing to become unreadable over a busy app.

### 3.1 Separators and sentence case (mandatory strings)

The middle dot `·` (U+00B7) is banned from all visible UI strings, as is the
bullet `•` used as an inline separator. Use exactly these separators:

| Context | Separator rule | Example |
| --- | --- | --- |
| Pill count / timer | Line break (two stacked lines), no glyph | “3 running” over “12:34” |
| Panel status sentence | Comma + space between stats; full stop before a waiting-for-permission clause | `v1.4, 3 running, 12 total. 2 waiting for permission.` |
| Row meta (agent, model, directory) | Agent/model joined with ` / ` (space-slash-space); directory appended after a comma | `Muse Ember / muse-ember, mes` |
| Row meta to elapsed/tokens | Column break: right-aligned mono column, no glyph | meta left … `12:34` right |
| Composer target | Label prefix | `To: Fix the flaky test` (replaces the current `→` prefix) |
| Keyboard hints | Full stop between instructions | `Enter sends. Shift+Enter adds a line. Esc collapses.` |
| Mood/status sentences | Full stop between clauses (replaces current em-dash joins) | `Sleeping. No agents running.` |
| Aria labels | Commas inside a sentence, full stop at the end (existing pattern, keep) | `Fix parser. running. opencode, mes. elapsed 04:12.` |

Slash `/` is reserved for the agent/model pair only; it is never used in
hints or status. Em dashes are removed from visible strings (mood labels,
offline empty state, composer-target cleared state) in favour of the full
stops above. Numeric ranges, if ever shown, use an en dash with no spaces
(`78–100`).

Sentence case means: capitalise the first word and proper nouns only
(OpenCode, nekopeek as the lowercase wordmark). Exact label strings:
`Size`, `Opacity`, `On top`, `Click-through`, `Cat only`, `Send`, `Stop`,
`Refresh now`, `Expand session list`, `Collapse to cat`,
`Select a session`, `Message the selected session` (placeholder),
`Previous session ended. Select a session.` (cleared composer target),
`No sessions yet. The cat is napping.`,
`OpenCode isn’t reachable. The cat is offline. It will reconnect on its own.`

String changes this implies in code (no behaviour change): the two
`.join(" · ")` calls in `main.ts` (session meta and panel status) become
comma joins per the table; `renderPill` offline strings become count
`Offline` and timer `Not found` (the current `OpenCode not found` at 12px
measures ≈112px in Segoe UI and truncates inside the 75px text column —
see §4); `tickTimers` drops the `⏱ ` prefix so the pill timer is digits
only; mood labels use full stops per the table.

---

## 4. Pill layout — 168 × 66px at size 100%

Outer box: 168 × 66, `--radius-pill` 20px, 1px solid `--edge`, background
`--panel`, `backdrop-filter: blur(8px)`, `--shadow-inset-light`. Flex row,
align-items center. Content box (inside the 1px border) is x 1–167.

| Order | Element | Size | Margins / position | Notes |
| --- | --- | --- | --- | --- |
| 1 | Cat host (`.cat-host`, pill instance) | 40 × 40, at x 7–47, y 13–53 | left pad 6 inside border; `flex: none` | Centred vertically (13px above and below) |
| 2 | Text block (`#pill-button`) | flex 1, min-width 0; height 36, y 15–51 | 6px gap after cat | Two lines, see below |
| 2a | Count line | 18px tall (14px type, lh 18) | top of text block | 1-line, ellipsis if needed |
| — | Line gap | 2px | | |
| 2b | Timer line | 16px tall (12px mono, lh 16) | below count | 1-line, ellipsis; empty string collapses height to 0 and the block recentres (existing behaviour) |
| 3 | Expand button (`#expand-btn`, glyph `‹`) | 28 × 28, radius 10 | 5px gap before (absorbs text flex), 6px right pad | Ghost: transparent fill/border; hover solid raised |
| 4 | Badge (`#pill-badge`) | 20 × 20 min-width 20, radius 999 | **Overlay**: absolute, `top: 5px; right: 5px`, `pointer-events: none`, `aria-hidden="true"` | Sits over the expand button’s top-right corner, not in flow |

Why the badge overlays instead of taking a flow slot: at 14px/700 Segoe UI,
“1 running” measures ≈63px and “12 running” ≈71px. The text column in flow
with a 20px badge slot plus its gaps is only ≈52px, so the count would
truncate to “1 runn…” exactly in the state (permissions waiting) where the
pill most needs to be read at a glance. As an overlay it preserves the full
75px text column (166 inner − 6 left pad − 40 cat − 6 gap − 5 gap − 28
chevron − 6 right pad = 75px), which fits “12 running” (71px) and
“Not found” at 12px. The badge at top 5/right 5 (x 143–163, y 5–25) overlaps
only the chevron button’s transparent top strip (button y 19–47); the `‹`
glyph is centred at y ≈33 and stays clear below the badge; clicks pass
through (`pointer-events: none`) to the button underneath. When there are
no pending permissions the badge is `hidden` and nothing shifts — the
overlay slot never existed in flow.

Text lines are left-aligned, `white-space: nowrap`, ellipsis on overflow.
The full count and mood are always in `#pill-button`’s aria-label
(existing `setCat` behaviour), so truncation is visual only.

---

## 5. Panel layout — 352 × 500px at size 100%

Outer box: 352 × 500, `--radius-panel` 18px, 1px solid `--edge`,
background `--panel`, `backdrop-filter: blur(8px)`,
`--shadow-inset-light`, padding **10px top, 12px sides, 12px bottom**.
Content box: 326 wide × 478 tall. Vertical budget (heights at 100% size;
the list is the only flexible part and absorbs any variance):

| Section | Height | Composition |
| --- | --- | --- |
| Header (`.panel-head`, drag region) | 40 | Cat 36 × 36 + title block 36 + two 32 × 32 buttons, all centred |
| Progress slot | 14 | 6px margin + 3px bar + 5px margin; always reserved (`visibility`, never `display`) |
| Session list (flex) | ≈172 | Scrolls; 2–3 rows visible at this height, rest scroll |
| Composer | 128 | 10 margin + 58 textarea + 5 + 16 hint + 7 + 32 action row |
| Controls | 124 | 10 margin + 10 top pad/border + 28 row + 8 gap + 28 row + 8 + 32 hint (2 lines) |
| **Total** | **478** | 40 + 14 + 172 + 128 + 124 = 478 ✓ matches the content box |

### 5.1 Header anatomy (40px tall)

Left to right, gap 8px between groups: cat 36 × 36 (`.cat-host.small`);
title block (flex 1, min-width 0) — name line 18px (`nekopeek`, 15px/700,
1-line ellipsis), then status line 16px (12px/400 `--paper-dim`, 1-line
ellipsis, strings per §3.1); refresh button 32 × 32 radius 10 glyph `↻`
16px; collapse button 32 × 32 radius 10 glyph `›` 16px. Icon buttons are
ghost at rest (transparent, `--edge-subtle` border), solid
`--forest-raised` with `--edge-strong` border on hover.

### 5.2 Progress bar (reserved slot)

Track 3px tall, radius 99px, fill `rgba(242, 235, 217, 0.12)`, full content
width. Indeterminate span: 38% wide, solid `--sage`, radius 99px, existing
`slide` keyframes (1.1s ease-in-out infinite). Hidden state is
`visibility: hidden` so polls never shift layout (existing contract).

### 5.3 Session list and row anatomy

List: flex column, gap 8px, padding 2px (the 2px is deliberate — it gives
the focus ring on the first/last row somewhere legal to draw, §8),
`overflow-y: auto`, thin scrollbar per §1.

Row (a `<button class="session-item">`, full list width ≈322px):

```
┌────────────────────────────────────────────────────────┐  radius 14, 1px border
│  Title text (14/600, lh 19, clamp 2 lines)             │  padding 9px 12px
│  ● agent / model, directory            12:34           │  meta lh 17, margin-top 5
└────────────────────────────────────────────────────────┘
```

- Row box: padding 9px 12px, radius `--radius-row` 14px, 1px solid
  `--edge-subtle`, background transparent at rest, text-align left.
  Min-height 58px (1-line title: 9 + 19 + 5 + 17 + 9 = 59; the 2-line-title
  row is 78px).
- Title: 14px/600 `--paper`, line-height 19px, `-webkit-line-clamp: 2`,
  ellipsis. No transform.
- Meta row: flex, align-items center, margin-top 5px, height 17px.
  Left group (flex 1, min-width 0, ellipsis, 12px `--paper-dim`):
  status dot 8 × 8 radius 99px, margin-right 7px, then the meta string
  built per §3.1 (`agent / model, directory`, parts omitted when empty).
  Right column: mono 12px, min-width 48px, text-align right, tabular
  nums — elapsed (`--paper`, 600) when running (with `data-since`), or
  `4.2k out` (`--paper-dim`, 500) when idle.
- Dot: running = solid `--sage` with halo
  `box-shadow: 0 0 0 3px rgba(183, 217, 154, 0.18)`; idle = solid
  `#7E8F7A` (muted sage-grey, no halo). State is never carried by the dot
  alone: running rows show a live elapsed time, idle rows show token
  output, and the aria-label names the state in words (existing
  `rowAriaLabel`).

### 5.4 Row states

| State | Fill | Border | Extra | Text |
| --- | --- | --- | --- | --- |
| Rest | transparent (panel shows) | `--edge-subtle` | — | Title `--paper`, meta `--paper-dim` |
| Hover | solid `--forest-raised` `#182D1F` | `--edge-strong` | — | Unchanged (12.32:1 / 9.44:1) |
| Pressed (`:active`) | solid `--forest-raised-2` `#1E3826` | `--edge-strong` | 1px translateY inside the button only under no-preference motion (§7) | Unchanged |
| Selected (`aria-current="true"`) | solid `--surface-selected` `#2B3C29` | `--edge-sage` | `box-shadow: inset 3px 0 0 var(--sage)` (left bar) | Unchanged (9.92:1 / 7.60:1) |
| Selected + hover | solid `--surface-selected` (hover fill does **not** win) | `--edge-sage` | Left bar kept | Unchanged |
| Focus-visible | solid `--forest-raised`, unless selected (then keep selected fill) | `--edge-strong` | 2px `--sage` outline, offset 2 (§8) | Unchanged |
| Running dot state | (any of the above) | — | Dot sage + halo; elapsed in `--paper` | — |
| Idle dot state | (any of the above) | — | Dot `#7E8F7A`; right column shows tokens in `--paper-dim` | — |

Rows are never `disabled` (the list must stay navigable while a session is
stale); there is therefore no disabled row style. A stale selection is
already cleared in code and the composer explains it in words.

### 5.5 Empty state

Centred in the list area, padding-top 24px, 13px/400 `--paper-dim`,
line-height 20px, strings per §3.1. It keeps `tabindex="-1"` so focus has a
legal parking place when the list empties (existing behaviour), and takes
the §8 focus ring when it receives `:focus-visible`.

### 5.6 Composer (128px block)

- Textarea: full content width, height 58px (2 lines at lh 20 + 9px top/
  bottom padding), radius `--radius-input` 12px, solid `--sunken` fill,
  1px `--edge`, 14px/400 `--paper`, padding 9px 11px, `user-select: text`,
  placeholder `--paper-dim`. Disabled: fill stays solid `--sunken`,
  border `--edge-subtle`, typed text and placeholder in `--paper-dim`
  (11.83:1 on sunken) — **no opacity fade**.
- Hint line: margin-top 5px, 16px tall, 12px `--paper-dim`:
  `Enter sends. Shift+Enter adds a line. Esc collapses.`
- Action row: margin-top 7px, height 32px, gap 8px. Composer target
  (flex 1, min-width 0, ellipsis, 12px/500 `--paper-dim`, string per §3.1);
  Stop ghost button (height 32, padding 0 12, radius 10, transparent,
  `--edge-subtle`, `--paper` text; hover: border `--clay`, text
  `--clay-text`); Send button (height 32, padding 0 16, radius 10, solid
  `--sage`, `--sage-ink` 13px/700, border transparent; hover solid
  `--sage-bright`; pressed translateY 1px under no-preference motion).
  Disabled Send: solid `--forest-raised`, `--paper-dim` text (9.44:1),
  `--edge-subtle` border — never faded sage. Disabled Stop: `--paper-dim`
  text on transparent over panel (5.43:1 worst case), `--edge-subtle`.

### 5.7 Controls (124px block)

Top: 10px margin, 10px padding-top, 1px `--edge-subtle` top border.
12px/500 `--paper-dim` labels. Two wrapping rows, gap 8px, each control
28px tall:

- Row 1: `Size` label + range (width 76px), `Opacity` label + range
  (76px), `On top` checkbox. Range and checkbox use
  `accent-color: var(--sage)` (5.37:1 against the worst-case panel).
- Row 2: `Click-through` checkbox, `Cat only` checkbox, snap radiogroup
  (5 buttons 28 × 28, radius 8, ghost; checked: solid
  `--surface-selected`, `--edge-sage` border, `--sage` glyph at 7.53:1).
- Hint: margin-top 8px, up to 2 lines at lh 16:
  `Drag the header to move. Esc collapses. Data: your local OpenCode service only.`

Checkbox rows are 28px tall hit areas (label wraps the native input).

### 5.8 Toast

Absolute, left/right 12px, bottom 12px (over the controls, as today),
radius `--radius-toast` 12px, solid `--forest-850` fill, 1px
`--edge-sage` border (error: 1px `--clay` border, text stays `--paper` —
the message itself carries the meaning; the border is supplementary),
`--shadow-toast`, padding 9px 12px, 13px/500 `--paper`, lh 18px. Enters
with the §7 toast motion; auto-hide timings unchanged.

---

## 6. Cat colourway — yes, sage-tinted cream

Decision: keep the existing cream cat but tint it green. The current fur
`#EADBC3` is warm beige; Forest Ink fur `#E9DFC0` shifts the balance
(R 233, G 223, B 192 — green now clearly above blue) so the cat belongs to
the forest surfaces instead of sitting on them as a sticker. Geometry,
paths, classes, and the `data-state` contract in `cat.svg` /
`cat-design.md` are unchanged — only CSS fills, strokes, and two stroke
widths change. Flat fills only, no gradients (existing rule holds).

Normal states:

| Part (CSS class) | Old | Forest Ink | Contrast note |
| --- | --- | --- | --- |
| Fur: head, ears, body, tail, paw (`.fur`, `.tail-shape`) | `#EADBC3` | **`#E9DFC0`** | 12.96:1 on forest-900; 6.33:1 at 78% over white |
| Outline/linework (`.fur` stroke, `.line`, `.eye-dot`, `.toe`) | `#38322C` | **`#26331F`** (deep forest brown-green) | 10.02:1 on fur |
| Forehead stripes (`.stripe`) | `#CDB38F` | **`#7D8F52`** (moss) | 2.66:1 on fur — decorative by design, below the 3:1 graphics bar on purpose so stripes stay a whisper, not a marking |
| Inner ear (`.inner-ear`) | `#E7A9A2` | **`#DFA08F`** (muted clay-pink) | Outline on it 6.07:1 |
| Paw pad (`.pad`) | `#F0C4BE` | **`#E3B7A6`** | Defined by outline; fill is decoration |
| Nose (`.nose`) | `#C97E76` | **`#B65F4C`** (clay) | 3.34:1 on fur — passes graphics |
| Cheeks, done only (`.cheek`, 60% opacity) | `#E8938A` | **`#DFA08F`** at 60% | Decoration |
| Floating “z” (`.z`) | `#7E93A6` (blue-grey) | **`#B7D99A`** (`--sage`) | 11.01:1 on forest-900; ties the only blue removal to the signal colour |
| Whiskers (`.line-thin`, 45% opacity) | `#38322C` @45% | **`#26331F` @45%** | Decoration; drops out harmlessly at 40px |

Stroke widths: fur/tail outline **2.8** units (was 2.4 — at 40px display
that is ≈1.1px instead of ≈0.96px, which is the difference between a
hairline and a contour at pill size; the viewBox is unchanged so panels at
36px behave the same); face `.line` **2.4** (was 2.3); `.line-thin` 1.6;
`.stripe` 2.6. Worried-state small-size thickening (brows 3.4, mouth 3.0
under `.cat-host.small`) is kept as is.

Offline state (green-grey, deliberately *not* the old blue-grey):

| Part | Forest Ink offline |
| --- | --- |
| Fur / tail | `#B7BCA9` |
| Outline and linework (`.line`, `.line-thin`, `.toe`, eyes) | `#44523F` (4.27:1 on offline fur) |
| Inner ear | `#C3C7B4` |
| Paw pad, nose | `#8A9584` |
| Stripes | `#8B957E` |

State poses and the all-animation-off kill-switch for `offline` are
unchanged from `cat-design.md` (ears ∓32°, flat eyes/mouth, grey palette).
The cat is never the only channel: every state already pairs a distinct
face/ears/mouth geometry with the pill count/timer text and the panel
status sentence.

---

## 7. Motion and reduced motion

Cat motion is inherited unchanged from `cat-design.md` / current CSS —
durations, keyframes, and per-state assignments stay exactly as shipped:

| Animation | Applies in | Duration |
| --- | --- | --- |
| `breath` (scale 1→1.025) | idle | 3.2s ease-in-out infinite alternate |
| `breathFast` (scale 1→1.015) | running | 1.8s ease-in-out infinite alternate |
| `happyBounce` (translateY −2 units) | done | 1.6s ease-in-out infinite alternate |
| `blink` (scaleY 0.08 at ~95%) | running eyes | 4.2s linear infinite |
| `earTwitch` (rotate −11°→4°) | running right ear | 5s ease-in-out infinite |
| `tailSway` (−5°→7°) | running 1.4s / done 2.6s | ease-in-out infinite alternate |
| `pawKnead` (translateY −3.5 units) | running paw | 0.9s ease-in-out infinite alternate |
| `zzzFloat` (rise 11 units, fade) | idle z letters, delays 0 / 1.2 / 2.4s | 3.6s linear infinite |

UI motion (new, all transform/opacity only — nothing animates layout):

- Hover fill/border transitions on rows and buttons: 120ms `--ease-out`.
- Pressed: 80ms; the 1px translateY on Send/rows is inside
  `@media (prefers-reduced-motion: no-preference)` only.
- Toast entry: opacity 0→1 with translateY 4px→0 over 140ms `--ease-out`.
  Exit is the existing instant hide (no exit animation).
- Chevron glyphs do not rotate: pill `‹` and panel `›` are separate
  elements in mutually exclusive views that swap instantly on window
  resize; animating a rotation across that swap is impossible and faking
  it with a second glyph would fight the existing markup. Instant swap.
- Panel expand/collapse, list re-renders, and slider-driven resizes are
  instant (existing behaviour); progress bar keeps its 1.1s `slide`.

`@media (prefers-reduced-motion: reduce)` — mandatory block, superset of
the current cat-only block:

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation: none !important;
    transition: none !important;
  }
  /* Sleeping still reads without motion: static z letters. */
  .cat-host[data-state="idle"] .z { opacity: 0.8; }
  /* Working still reads without motion: a full, still sage bar. */
  .progress span { width: 100%; }
  .progress { visibility: visible; }
}
```

Static state poses (offline flattened ears, worried right ear +27° and
−2° tilt, brows, flat mouth, per-state eye/mouth sets) are transforms and
geometry, not animations, so every cat state remains distinguishable with
zero motion. The worried alert-freeze and the offline kill-switch
(`animation: none !important` on every animated part) carry over verbatim.

---

## 8. Focus-visible

One global rule, no `outline: none` anywhere in the stylesheet:

```css
button:focus-visible,
textarea:focus-visible,
input:focus-visible,
[tabindex]:focus-visible {
  outline: 2px solid var(--sage);
  outline-offset: 2px;
}
```

Sage on the worst-case blended panel is 5.37:1 (§2), comfortably above
the 3:1 UI-component bar, and on solid raised/selected fills it is
9.35:1 / 7.53:1. Per-surface adjustments:

- **Pill** (`#pill :focus-visible`): the pill sits flush to the window edge,
  surface, so the ring goes *inward*: `outline-offset: -2px`. The pill text
  block is mid-pill, so −2px draws inside it without touching the window
  edge. The expand button keeps offset 2 (it has 6px of right pad).
- **Session rows**: offset 2 as drawn in §5.4. The list’s 2px padding (§5.3)
  exists precisely so this ring is not clipped by the scrollport on the
  first/last row. Focus also lifts the fill to `--forest-raised` (unless
  selected) so keyboard focus is visible even in peripheral vision.
- **Textarea**: offset 1, plus border colour `--edge` → `--sage`. The ring
  is in addition to the border change, never instead of it.
- **Send button** (sage fill — a sage ring alone would vanish against its
  own fill): keep the offset-2 sage outline (it lands on the panel,
  5.37:1) **and** add `box-shadow: inset 0 0 0 2px var(--sage-ink)`
  (10.94:1 against the fill). Dual ring, both halves ≥4.5:1.
- **Range/checkbox inputs**: offset 2. Native WebView2 focus is not relied
  on; the sage ring is the indicator.
- **Empty state** (`tabindex="-1"`, programmatic parking): `:focus-visible`
  gets the standard offset-2 ring around its text block so keyboard users
  can see where focus landed when the list empties.
- **Programmatic focus elsewhere** (selecting a session focuses the
  textarea; restoring row focus after a re-render): `:focus-visible`
  heuristics apply as today; the rows’ roving-tabindex pattern is
  unchanged, so exactly one row is a Tab stop at all times.

---

## 9. Do / don’t

Do:

1. Use `--sage` as the only live/signal colour: running dot and elapsed,
   progress span, selected row bar/border, focus ring, Send fill,
   snap-checked glyph, cat “z” letters.
2. Keep every interior fill that carries `--paper-dim` text solid hex
   (raised, selected, sunken) so contrast survives the 78% slider floor.
3. Keep text at full opacity at every slider position; fade only the
   panel background, and use the direct `alpha = opacity` mapping.
4. Build meta strings with ` / ` (agent/model) and `, ` (then directory);
   separate status clauses with `, ` then `. ` (§3.1 table).
5. Write every label in sentence case, 12px minimum for controls/hints.
6. Give the list 2px padding so row focus rings are never clipped.
7. Pair every cat state with words (pill count/timer, panel status,
   aria-labels) — the cat is a glanceable supplement, never colour/code.
8. Keep all eight cat keyframes and static poses; gate every non-essential
   UI transform behind `prefers-reduced-motion: no-preference`.
9. Use the badge as a non-interactive overlay (`pointer-events: none`,
   `aria-hidden="true"`); the number itself is backed by status text.
10. Keep disabled controls fully opaque with `--paper-dim` text on a
    named solid/panel background (contrast table, last row).

Don’t:

1. Don’t use gradients — linear, radial, or “subtle” — on surfaces, the
   progress bar, the scrollbar, or the cat. Flat fill plus inset light.
2. Don’t introduce purple or blue anywhere, including “neutral” greys:
   offline goes green-grey (`#B7BCA9`), the “z” goes sage.
3. Don’t use `·`, `•`, or `/` as general-purpose separators outside the
   §3.1 rules, and don’t join clauses with em dashes in visible strings.
4. Don’t add a third, fainter text grey; hierarchy comes from weight,
   size, and the mono column, not from dimmer colour.
5. Don’t put `--paper-dim` (or sage text) on a translucent tint over the
   panel; that is the computed 3.9:1 failure this direction avoids.
6. Don’t fade disabled controls or the whole widget with `opacity` —
   it silently taxes every contrast ratio in §2.
7. Don’t shrink the cat strokes when the widget scales; let the viewBox
   scale and keep the 2.8-unit outline.
8. Don’t rely on colour alone for running/selected/waiting: dot plus
   elapsed-vs-tokens text, bar plus fill plus border, badge plus worried
   face plus status sentence.
9. Don’t outline-clip: no `outline: none`, no negative-offset rings except
   the pill’s inward −2px, no focusable element flush to a scrollport edge
   without padding to draw into.
10. Don’t animate layout properties (width/height/top) for hovers, rows,
    or the toast; transforms and opacity only, and nothing under
    reduced motion.
11. Don’t load webfonts or images for this direction; Segoe UI Variable /
    Cascadia Mono system stacks only, one inline SVG cat.
12. Don’t reuse clay (`--clay`, `--clay-text`) for anything except the
    permission badge, the error toast border, and danger text — the
    moment clay decorates, sage stops being the single signal.

### Implementation checklist (for whoever lands this)

- `style.css`: replace `:root` (§1); pill padding/gaps/radii and badge
  overlay positioning (§4); panel padding, header/progress/list/composer/
  controls geometry and row states (§5); cat fills/strokes (§6); UI
  transitions + reduced-motion block (§7); focus rules (§8). Keep
  `[hidden] { display: none !important; }`, the reserved progress slot,
  and the roving-tabindex behaviour untouched.
- `index.html`: no structural changes needed; label/hint strings per §3.1
  (composer hint, controls hint, placeholder) if the CSS pass does strings
  there — keep them sentence case with full-stop separators.
- `main.ts`: `applyOpacity()` → `alpha = opacity`; the two `join(" · ")`
  calls → §3.1 comma/slash joins; `renderPill` offline → `Offline` /
  `Not found`; pill timer drops the `⏱ ` prefix; mood labels and cleared
  composer target use full stops; composer target prefix `→` → `To: `.
- `cat.svg`: no path changes. CSS-only recolour per §6.
- Verify after landing: panel at slider 78 over a white window (contrast
  worst case in §2), badge visible with a 2-digit running count (no
  truncation, §4), keyboard-only pass through pill → list (arrows) →
  composer → controls with visible sage rings (§8), and reduced-motion
  pass for cat poses + static sage progress (§7).

8-line summary:
1. Forest Ink: deep green-black surfaces `#101E14`–`#0B1710`, warm paper text `#F2EBD9`/`#D9CFB4`, one sage signal `#B7D99A`, clay reserved for badge/danger.
2. All text pairs pass AA even at slider 78% (alpha 0.78) over pure white — paper 7.08:1, dim 5.43:1, sage 5.37:1 — provided interior fills stay solid and the opacity mapping becomes direct.
3. Type is Segoe UI Variable with Cascadia Mono only for elapsed/token columns; 11–15px sentence-case scale, no tracking, no third text tone.
4. No middle dots: status uses commas and full stops, row meta uses `agent / model, directory`, hints use full stops, and the pill timer is bare digits.
5. Pill 168×66: 40px sage-tinted cream cat, 75px two-line text column, 28px chevron, and the clay badge overlaid on the chevron corner so “12 running” never truncates.
6. Panel 352×500: 40px header, reserved progress slot, scrolling editorial rows (solid selected `#2B3C29` with sage bar), 128px composer, 124px controls.
7. Cat keeps its geometry and all eight motions; it gains moss stripes, clay nose, sage “z”s, a 2.8-unit outline, and a green-grey offline palette — no blue, no gradients.
8. Focus is a sage 2px ring everywhere (inward on the pill, dual ring on Send), motion is transform/opacity-only, and reduced motion freezes to static poses plus a full sage bar.
