# Direction 4 — Espresso Noir

Complete dark visual direction for nekopeek: the 168×66 always-on-top pill and the 352×500 expanded panel, floating over arbitrary Windows apps.

**Character.** Near-black espresso brown surfaces, warm cream text, one copper/brass signal colour, hairline rules instead of card chrome, and quiet editorial typography — generous line-height, sentence-case labels, tabular numerals. No gradients (purple-blue or otherwise), no glassmorphism colour washes, no tracked-out capitals, no middle-dot meta strings.

**Non-negotiables inherited from the current app** (unchanged by this direction): one `data-state` attribute drives the cat (`idle | running | done | worried | offline`); colour is never the only state cue; every state stays distinguishable with motion off; the pill is the drag handle and the panel header is a drag region; the live region stays outside any hidden subtree.

**Separators (canonical, applies everywhere).** The middle dot (U+00B7) and the bullet (U+2022) are banned in meta text. Use exactly these instead:

| Situation | Separator | Example |
| --- | --- | --- |
| Paired values placed left/right (status / elapsed, target / buttons) | None — layout space, `justify-content: space-between` | `Running` … `12 min` |
| Stacked values (pill count over timer) | Line break | `3 sessions running` / `Running for 12 min` |
| Equivalent actions in one hint string | Space-slash-space ` / ` | `Enter sends / Shift+Enter for a new line / Esc collapses` |
| Explanatory clause after a label | Em dash ` — ` | `Error — service unreachable` |
| Sentence boundaries | Full stop (each its own sentence) | `Drag the header to move. Press Esc to collapse.` |
| Real lists | List markup (`<ol>`/`<li>`), no glyph | Session list |
| Alternatives in prose | Comma or semicolon | `best effort; retries automatically` |

---

## 1. Colour tokens

### 1.1 Token table (all hex)

| Token | Hex | Role | Used for |
| --- | --- | --- | --- |
| `--espresso` | `#150E09` | Panel/pill fill, solid endpoint | Background at full opacity; text on copper |
| `--espresso-raised` | `#20160F` | Raised solid surface | Toast, send-button hover bed, menus |
| `--espresso-hover` | `#2B1E13` | Hover wash | Row hover, disabled send fill |
| `--espresso-current` | `#362619` | Selected-row wash | `aria-current="true"` row |
| `--espresso-inset` | `#100A06` | Recessed field | Textarea fill, progress track |
| `--ink` | `#F5EBD9` | Primary text | Count, titles, elapsed, entered text |
| `--ink-2` | `#DCC7A5` | Secondary text | Timer, status words, labels, hints (long form) |
| `--ink-3` | `#CDB694` | Tertiary text | Short hints, placeholders, disabled labels |
| `--copper` | `#C9975F` | The single signal | Send/badge fill, current-row bar, running dot, progress fill, `z` lettering |
| `--copper-bright` | `#E0B273` | Signal, text-safe shade | Focus ring, send hover fill, copper-coloured text (rare), checked snap icon |
| `--copper-deep` | `#A97A42` | Signal, pressed shade | Send-button `:active` fill |
| `--clay` | `#E2A184` | Error text, only on solid raised surface | Toast error text and border |
| `--hairline` | `#7A6248` | Internal 1 px rules | Row dividers, controls top border, composer top border |
| `--edge` | `#8A7355` | Outer 1 px border | Pill and panel perimeter (stays solid at any slider opacity) |
| `--fur` | `#EADBC3` | Cat fur | Head, ears, body, tail, paw (retained from `cat-design.md`) |
| `--fur-stripe` | `#A87C50` | Cat stripes | Forehead stripes |
| `--cat-line` | `#150E09` | Cat outline/linework | Stroke, eyes (same value as `--espresso`, named separately so cat art never depends on panel state) |
| `--cat-rose` | `#D89C8A` | Inner ear, paw pad | Warm clay-rose (replaces cool pink) |
| `--cat-nose` | `#B0704F` | Nose | Copper-brown |
| `--cat-cheek` | `#D98C74` | Cheek blush, `done` only, 55% opacity | Muted terracotta |
| `--fur-offline` | `#A79B8A` | Offline fur | Warm taupe (no blue-grey) |
| `--fur-offline-dark` | `#7D6E5C` | Offline stripes, nose, pad | |
| `--cat-line-offline` | `#453A2F` | Offline linework | Eyes-flat, mouth, whiskers |
| `--cat-rose-offline` | `#B8AB98` | Offline inner ear | Desaturated warm grey |
| `--focus` | `#E0B273` | Focus ring | Same hex as `--copper-bright`, named for intent |
| `--badge-ink` | `#150E09` | Text on copper fills | Badge digits, Send label |

Legacy names from the current `style.css` map as follows (keep the old names as aliases in `:root` during migration, delete after): `--ink` → `--ink`; `--ink-dim` → `--ink-2`; `--accent` → `--copper`; `--accent-ink` → `--badge-ink`; `--danger` → `--clay`; `--ok` → retired (done is shown by geometry plus the word "Done", §5.3); `--panel-edge` → `--edge`; `--panel` → §1.2.

### 1.2 Derived tokens (alpha forms of the hexes above)

| Token | Value | Role |
| --- | --- | --- |
| `--panel` | `rgb(21 14 9 / var(--panel-alpha))` | Pill/panel fill; `--panel-alpha` is the opacity slider value directly, `0.78`–`1.00` |
| `--edge-soft` | `rgb(138 115 85 / 0.35)` | Inner 1 px ring inside `--edge` where a second line is wanted (panel header underside only) |
| `--scrim-shadow` | `rgb(10 6 3 / 0.48)` | Drop shadow, outer |
| `--scrim-shadow-soft` | `rgb(10 6 3 / 0.35)` | Drop shadow, inner step |
| `--copper-halo` | `rgb(201 151 95 / 0.18)` | Ring behind the running dot |
| `--row-current-bar` | `#C9975F` (as inset box-shadow) | 2 px left rule on the current row |
| `--selection` | `#C9975F` fill, `#150E09` text | `::selection` |

Rule: children that must stay legible at slider minimum (textarea, toast, chips, rows' washes) use **solid** hex surfaces from §1.1, never alpha over `--panel`. Only the pill/panel fill itself is translucent.

### 1.3 Ready-to-paste `:root` (replaces `style.css` lines 1–13)

```css
:root {
  --espresso: #150E09;
  --espresso-raised: #20160F;
  --espresso-hover: #2B1E13;
  --espresso-current: #362619;
  --espresso-inset: #100A06;
  --ink: #F5EBD9;
  --ink-2: #DCC7A5;
  --ink-3: #CDB694;
  --copper: #C9975F;
  --copper-bright: #E0B273;
  --copper-deep: #A97A42;
  --clay: #E2A184;
  --hairline: #7A6248;
  --edge: #8A7355;
  --focus: #E0B273;
  --badge-ink: #150E09;
  --cat-line: #150E09;
  --panel-alpha: 1; /* set by JS from the opacity slider: 0.78-1.00 */
  --panel: rgb(21 14 9 / var(--panel-alpha));
  --radius: 14px;
  --radius-row: 6px;
  --shadow: 0 12px 32px rgb(10 6 3 / 0.48), 0 2px 8px rgb(10 6 3 / 0.35);
  font-size: 16px;
}
```

JS change (one line, `main.ts` `applyOpacity`): replace `const alpha = 0.68 + (opacity - 0.7) * 0.97;` with `const alpha = opacity;`. The old mapping is not needed: §2 shows every text pair still passes at a true 0.78 alpha, and it also passes under the old 0.76-at-minimum mapping (ink-3 4.61:1, copper-bright 4.64:1), so either mapping is safe during migration.

---

## 2. Contrast (computed, WCAG 2.x relative luminance)

Method: sRGB channel linearisation, `L = 0.2126R + 0.7152G + 0.0722B`, ratio `(L1+0.05)/(L2+0.05)`. Translucent panel over a backdrop colour `B` at alpha `a` composites per channel as `a × panel + (1−a) × B`. White `#FFFFFF` is the worst backdrop for light text (highest luminance), so the 0.78-over-white case bounds every real backdrop for text purposes. Backdrop blur (§4/§5) does not change the average luminance of a white field.

Composite panel fills over white:

| Panel alpha | Composite fill | Hex |
| --- | --- | --- |
| 1.00 (slider 100%) | `#150E09` (solid token) | `#150E09` |
| 0.92 (illustrative mid) | rgb(40, 33, 29) | `#28211D` |
| 0.78 (slider minimum, worst case) | rgb(72, 67, 63) | `#48433F` |

Text and signal pairs (ratio:1):

| Pair | On solid `#150E09` | On 0.78-over-white `#48433F` | Verdict / allowed use |
| --- | --- | --- | --- |
| `--ink #F5EBD9` | 16.17 | 8.26 | Primary text everywhere; passes AAA even at minimum |
| `--ink-2 #DCC7A5` | 11.61 | 5.93 | Secondary text, timers, status words; passes AA at minimum |
| `--ink-3 #CDB694` | 8.64 | 4.98 | Hints ≥11 px, placeholders, disabled labels; passes AA at minimum — never go dimmer |
| `--copper-bright #E0B273` (as text) | 9.82 | 5.02 | Only copper shade allowed as text; still reserve for emphasis |
| `--copper #C9975F` (as text) | 7.35 | 3.76 | **Not** small text at slider minimum. Large/bold only (≥18.66 px bold). Default: fills and rules, not text |
| `#150E09` on `--copper` | 7.35 | n/a (solid fill) | Badge digits, Send label |
| `#150E09` on `--copper-bright` | 9.82 | n/a (solid fill) | Send hover label |
| `#150E09` on `--copper-deep` | 5.05 | n/a (solid fill) | Send active label |
| `--ink` on `--espresso-hover #2B1E13` | 13.69 on hover; 12.27 on `--espresso-current #362619` | solid, unaffected | Row titles in hover/current washes |
| `--ink-2` on `--espresso-current` | 8.81 | solid, unaffected | Status word on current row |
| `--ink-3` on `--espresso-inset #100A06` | 10.03 | solid, unaffected | Placeholder, disabled textarea text |
| `--ink-3` on `--espresso-hover` (disabled Send) | 8.26 | solid, unaffected | Disabled Send label |
| `--clay #E2A184` on `--espresso-raised #20160F` | 8.17 | solid toast, unaffected | Error toast text/border only; never on translucent panel at slider minimum (4.49:1 there, below AA) |
| `--focus #E0B273` vs panel fill | 9.82 | 5.02 | Focus ring; passes the 3:1 non-text requirement in both cases |
| `--focus` vs `--espresso-current` | 7.45 | solid | Focus ring on the current row |
| `--edge #8A7355` vs white backdrop | 4.50 | — | Outer border against a white app/window; boundary stays visible |
| `--edge` vs `#150E09` | 4.25 | — | Outer border against a black app |
| `--hairline #7A6248` vs `#150E09` | 3.34 | 1.71 on `#48433F` | Decorative separator (exempt from 3:1), visible at both slider ends |
| `--fur #EADBC3` vs panel fill | 14.03 | 7.17 on `#48433F` | Cat silhouette against pill/panel at any slider value |
| `--cat-line #150E09` on `--fur` | 14.03 | — | Cat outline and face linework |
| `--cat-line-offline #453A2F` on `--fur-offline #A79B8A` | 4.05 | — | Offline face linework legibility |
| White `#FFFFFF` on `--copper` | 2.60 | n/a | **Banned** — this is why badge/Send text is espresso, not white (current `#c2453d` badge with white text is replaced) |

Consequences baked into §§3–5: (a) no text token dimmer than `--ink-3`, and no `opacity` dimming on text (the current `button:disabled { opacity: .55 }` and `.hint { opacity: .75 }` are removed — disabled state is expressed by token colour, which §2 verifies); (b) copper-as-text always uses `--copper-bright`; (c) error colour appears only on the solid raised toast.

---

## 3. Typography

### 3.1 Stacks

```css
--font-ui: "Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, "Helvetica Neue", sans-serif;
--font-display: Georgia, "Iowan Old Style", "Times New Roman", serif;
```

- **UI stack** for everything except the two display spots below. `Segoe UI Variable Text` is the Windows 11 optical text face; the fallbacks keep Windows 10 and any non-Windows preview correct.
- **Display stack (Georgia)** for exactly two things: the panel masthead word "nekopeek" and the empty-state sentence. Editorial serif at small sizes only where the text is a title or a resting sentence, never for controls, data, or anything scanned.
- Numerals: `font-variant-numeric: tabular-nums lining-nums` on every element that shows a count, timer, elapsed time, badge digit, or the opacity/size readouts. Tabular figures stop digits jittering as timers tick. (Segoe UI and Georgia both supply tabular lining figures; do not use ` proportional-nums` anywhere a timer lives.)

### 3.2 Rules (apply globally, no exceptions)

1. `letter-spacing: 0` on **every** element. No tracked capitals anywhere.
2. Never `text-transform: uppercase`; never letter-spaced small caps. All labels are **sentence case**: first word capitalised, the rest lower unless a proper noun or a key name. Examples: `Widget size`, `Opacity`, `On top`, `Click-through`, `Cat only`, `Snap to a corner`, `Elapsed`.
3. Leading is generous for body copy (1.45–1.6), tight only on single-line display text.
4. Weights: 400 regular, 600 semibold, 700 bold. No 800/900 (the current `--panel-name` 800 goes away with the masthead font change).
5. Truncation: single-line labels ellipsise (`text-overflow: ellipsis; white-space: nowrap; overflow: hidden`) rather than wrapping or shrinking the font.

### 3.3 Type scale per element

| Element | Stack | Size / line-height | Weight | Colour | Notes |
| --- | --- | --- | --- | --- | --- |
| Pill count `#pill-count` | UI | 14px / 18px | 600 | `--ink` | Tabular-capable digits; see §4 for strings |
| Pill timer `#pill-timer` | UI | 12px / 16px | 400 | `--ink-2` | Tabular nums; second line, height reserved (§4) |
| Pill badge `#pill-badge` | UI | 11px / 20px | 700 | `--badge-ink` on `--copper` | Tabular nums, centred |
| Panel masthead `.panel-name` | Display | 18px / 22px | 400 | `--ink` | Text is exactly `nekopeek` (lowercase, as branded); no tracking |
| Panel status `#panel-status` | UI | 12px / 16px | 400 | `--ink-2` | One line, ellipsised |
| Session title `.session-title` | UI | 13px / 19px | 600 | `--ink` | Clamp 2 lines (§5.3) |
| Session status word | UI | 12px / 16px | 400 | `--ink-2` (current row: `--copper-bright`) | Left side of meta line |
| Session elapsed `.elapsed` | UI | 12px / 16px | 600 | `--ink` | Right side, tabular nums, `text-align: right` |
| Empty state `.empty-state` | Display italic | 14px / 22px | 400 italic | `--ink-2` | Two short sentences, centred |
| Textarea text + placeholder | UI | 13px / 19px | 400 | `--ink` / placeholder `--ink-3` | Placeholder never italic, never dimmed by opacity |
| Composer hint `.composer-hint` | UI | 11px / 15px | 400 | `--ink-3` | One line (§5.5) |
| Composer target `#composer-target` | UI | 12px / 16px | 400 | `--ink-2` | Ellipsised |
| Send / Stop buttons | UI | 12px / 16px | 700 (Send) / 600 (Stop) | §5.5 | Sentence case: `Send`, `Stop` |
| Controls labels | UI | 12px / 16px | 400 | `--ink-2` | `Widget size`, `Opacity`, `On top`, `Click-through`, `Cat only`, `Snap to a corner` |
| Controls hint `.hint` | UI | 11px / 15px | 400 | `--ink-3` | One line (§5.6) |
| Toast `.toast` | UI | 12px / 17px | 400 | `--ink`; error `--clay` | Error form: `Error — ` prefix (§5.7) |
| Icon buttons (refresh, collapse, expand, snap) | UI glyphs or inline SVG | 14px glyph / 1 | — | `--ink-2`, hover `--ink` | Chevron buttons use inline SVG (§4/§5.2); snap buttons keep the current corner-arrow glyphs |

### 3.4 Canonical strings (JS emits these verbatim; sentence case, separators per the table on page 1)

- Pill count: `No sessions`; `1 session`; `4 sessions` — when any session is running, append the state of the oldest running one as a second sentence fragment on the **same** line only if it fits, else keep the count alone: `1 session running`, `3 sessions running`. Priority: running > waiting > done > idle for the word chosen.
- Pill timer (second line): `Running for 12 min`; `Waiting for permission for 2 min`; `Idle for 3 h 04 min`. Empty string when there are no sessions (the reserved 16 px line simply renders blank, §4).
- Elapsed format everywhere: under a minute `45 sec`; minutes `12 min`; an hour or more `1 h 04 min` (space-separated, minutes zero-padded to two digits, tabular figures keep columns steady).
- Panel status: `Connected to OpenCode`; `Connecting…`; `Disconnected. Reconnecting…`.
- Composer target: `Send to: {session title}` (ellipsis via CSS) or `Select a session first`.
- Session status words: `Running`, `Waiting for permission`, `Done`, `Idle`, `Offline`.

---

## 4. Pill layout (168 × 66 px, at 100% widget size)

Border-box includes the 1 px border. All values are CSS px. The window size setting (70–160%) scales the whole widget proportionally; these numbers are the 100% reference.

```
┌─ 168 ────────────────────────────────────────────────────────────────┐
│ 1px --edge border, radius 14px, fill var(--panel), blur 10px        │
│  pad L8  [cat 40] 6 [text flex 1] 6 [badge 20+] 4 [chev 28] 6 pad R  │
│ 66 high: content row centred vertically (33px axis)                 │
└──────────────────────────────────────────────────────────────────────┘
```

| Part | Size / position | Spec |
| --- | --- | --- |
| Shell `#pill` | 168 × 66, `border-radius: 14px`, `border: 1px solid var(--edge)`, `box-shadow: var(--shadow)` | `background: var(--panel)`; `backdrop-filter: blur(10px)`; `padding: 0 6px 0 8px`; flex row, `align-items: center`; whole pill is the drag region (`cursor: grab`, `-webkit-app-region: drag` — retained) |
| Cat host `#cat-pill` | 40 × 40, `flex: none` | Ink/face per §6; the SVG scales from its 100-unit viewBox (stroke stays 2.4 units, ≈0.96 px at this size — do not thin it) |
| Gap cat → text | 6 px | |
| Text block `#pill-button` | `flex: 1; min-width: 0` | The accessible button; contains count line (14/18) over timer line (12/16) in a 34 px stack, centred in the 66 px height with 16 px clear above and below |
| Count `#pill-count` | one line, ellipsised | Strings per §3.4. When the badge appears the text column narrows by 26 px (badge 20 + gap 6); the count truncates first — never push the chevron off |
| Timer `#pill-timer` | one line, ellipsised | `aria-hidden="true"` (retained: the count carries the accessible name). Line-height 16 px is always reserved so the count line never jumps when the timer appears/disappears within a polling cycle |
| Badge `#pill-badge` | min-width 20 px, height 20 px, `padding: 0 6px`, radius 999 px | Solid `--copper` fill, `--badge-ink` 11 px/20 px bold tabular text. Shown only when ≥1 session needs attention (waiting/error). Counts above 99 display as `99+` and the badge grows to fit: text column shrinks, cat and chevron never move |
| Gap badge → chevron | 4 px; absent when badge hidden | Use flex `gap: 6px` on the row and let the hidden badge (`display:none` via `[hidden]`) remove its own gap contribution by grouping badge+chevron in a flex sub-row with `gap: 4px` |
| Expand button `#expand-btn` | 28 × 28, `flex: none`, radius 6 px (#pill-button focus ring sits inside) | Ghost button: transparent fill, no border. Contains a 10 × 10 inline SVG chevron, stroke `--ink-2` 1.75 px, round caps: pointing **left** (`M6.5 1.5 L2 5 L6.5 8.5` in a 10-unit box) meaning "open the list to the side" — direction reads as disclosure. Hover: fill `--espresso-hover`. The current `‹` font glyph is retired (metrics vary by font) |

Width audit (badge shown, the tightest case): fixed parts are padding 8 + 6, cat 40, gaps 6 + 6 + 4, badge 20, chevron 28 = **118 px**, leaving the text column **50 px** (168 − 118). That fits `3 sessions` at 14 px semibold with the ellipsis engaging at most one character early, and truncates longer strings gracefully. With no badge the text column is 76 px and `3 sessions running` fits whole. The text column is the shock absorber — implement it as `flex: 1; min-width: 0`; do not shrink fonts to chase fit.

Height audit: 66 = 1 border + 16 clear + 34 text stack + 16 clear − 1 border-box overlap: padding is 0 vertically, the flex row centres the 34 px stack and the 40 px cat on the 64 px content axis, leaving (64−40)/2 = 12 px clear above the cat. Cat optical centre sits 33 px from the top edge including border — matches the 66 px window centre.

States: `worried` — badge appears (copper), cat brows/ear per §6, chevron unchanged. `offline` — no badge, count line reads `Disconnected`, timer empty. `running` — cat kneads (§7), timer ticks. Hover anywhere on the pill (except buttons): fill lightens one step via a solid overlay is **not** used (would break translucency); instead only the chevron button and badge respond to hover. Focus: §8.

---

## 5. Panel layout (352 × 500 px, at 100%)

### 5.1 Vertical budget (border-box, includes the 1 px border)

Content column width: 352 − 2 (borders) − 32 (padding 16 + 16) = **318 px**.

| Block | Height | Composition |
| --- | --- | --- |
| Panel padding top | 14 | |
| Header | 40 | cat 36 + status line; row centred (§5.2) |
| Progress reserve | 12 | 3 px track vertically centred in the reserved row; `visibility` toggles only — never reflows |
| List top margin | 4 | |
| **Session list (flex)** | **170** | Remainder; `min-height: 56px` (one row), scrolls beyond |
| Composer block | 129 | margin-top 10 + padding-top 8 + textarea 52 + hint margin 6 + 15 + row margin 8 + buttons 30 = 129 |
| Controls block | 119 | margin-top 10 + padding-top 9 + ranges 24 + gap 7 + toggle/snap rows 48 (24 + 6 gap + 24 wrapped snap row at reference font metrics; flex-wrap absorbs growth) + hint margin 6 + 15 = 119 — see §5.6 note on absorption |
| Panel padding bottom | 12 | |

Arithmetic check: 14+40+12+4+170+129+119+12 = **500**. At reference metrics the list's 170 px shows three 1-line rows (3 × 56 = 168 px) with 2 px spare. **The list is the only flex absorber.** If font metrics at 160% scale-up push controls taller, the list shrinks and scrolls; the panel never overflows and the composer/controls never move. That is the intended failure mode.

Shell: `border: 1px solid var(--edge)`, `border-radius: 14px`, `background: var(--panel)`, `backdrop-filter: blur(12px)`, `box-shadow: var(--shadow)`, `padding: 14px 16px 12px`.

### 5.2 Header (height 40, drag region)

Flex row, `align-items: center`, drag retained (`data-tauri-drag-region` on the header, `no-drag` on buttons).

| Part | Size | Spec |
| --- | --- | --- |
| Cat `#cat-panel.cat-host.small` | 36 × 36 (existing `.small` token, kept) | §6 colours; same `data-state` as the pill cat, set in the same tick |
| Gap | 10 px | |
| Title block `.panel-title` | `flex: 1; min-width: 0` | Masthead `nekopeek` 18/22 Georgia over status 12/16 (stack height 38, centred in the 40 px row) |
| Refresh `#refresh-btn` | 32 × 32, radius 6 | Ghost icon button, `↻` glyph at 15 px, colour `--ink-2`, hover fill `--espresso-hover` + colour `--ink`. While a refresh is in flight: `disabled`, colour `--ink-3` (no opacity dimming); no spinning animation (§7) |
| Gap | 6 px | |
| Collapse `#collapse-btn` | 32 × 32, radius 6 | Ghost icon button with 12 × 12 inline SVG chevron pointing **right** (mirror of the pill's left chevron), stroke `--ink-2` 1.75 px. Hover as refresh |

Header underside: no rule under the header itself — the progress reserve row already separates it from the list. (Hairlines are used sparingly: list row dividers, composer top, controls top.)

### 5.3 Session list and row anatomy

List: `flex: 1`, `min-height: 56px`, `overflow-y: auto`, thin scrollbar (`scrollbar-width: thin; scrollbar-color: var(--hairline) transparent`; webkit: 8 px thumb `--hairline` on transparent track, radius 4). Rows are flush (no card gaps) separated by a 1 px `--hairline` bottom border on every row except the last — editorial ruling, replacing the current gap-separated cards.

Row anatomy (one-line title shown; box is border-box):

```
┌────────────────────────────────────────────────────────────── 318 ──┐
│ pad-left 14 (bar zone 2 + 12)                            pad-right 10 │
│  [Title, 13/19 semibold, clamp 2 lines .....................]        │
│  4px gap                                                             │
│  ● Running                                        12 min (tabular)   │
│  pad-bottom 9; hairline below                                        │
└──────────────────────────────────────────────────────────────────────┘
row height: 56 px (1-line title); 75 px (2-line title: +19)
horizontal: 14 pad-left + content + 10 pad-right = 318
```

| Part | Spec |
| --- | --- |
| `.session-item` (a `<button>`, `text-align: left`, width 100%) | `padding: 9px 10px 9px 14px`; `border-bottom: 1px solid var(--hairline)` (last child: none); `border-radius: 0` at rest so the hairline runs full width; min-height 56 px |
| Title `.session-title` | 13/19, weight 600, `--ink`; `-webkit-line-clamp: 2`; ellipsis on clamp |
| Meta row `.session-meta` | flex, `space-between`, margin-top 4 px, height 16 px. Left group: status dot (below) + status word 12/16 `--ink-2`. Right: `.elapsed` 12/16 weight 600 `--ink`, tabular, `flex: none`, `min-width: 52px`, right-aligned |
| Status dot `.dot` | 8 × 8 inline-block, margin-right 8 px, vertical-align −1 px. Geometry carries meaning, colour reinforces: **running** = filled circle `--copper` + `box-shadow: 0 0 0 3px var(--copper-halo)`; **done** = filled circle `--ink`; **waiting** = hollow square (6 px box, 1.5 px `--copper-bright` border, radius 1 px) — the only square, because waiting is the state that asks the user to act; **idle** = hollow circle (1.5 px `--ink-3` border, transparent fill); **offline** = hollow circle `--ink-3` with a 1.5 px diagonal slash via `linear-gradient` is **banned** (no gradients) — use a `::after` rotated bar or simply the word `Offline` with the hollow circle; choose the word (simpler, §3.4 already names it) |

Row states:

| State | Fill | Title | Left bar | Hover |
| --- | --- | --- | --- | --- |
| Default | transparent (panel shows through) | `--ink` | none | fill `--espresso-hover`, radius 6 px (mask the hairline for that row only), title stays `--ink` |
| Current (`aria-current="true"`) | `--espresso-current` solid | `--ink` | `box-shadow: inset 2px 0 0 var(--copper)`; status word `--copper-bright` | fill stays `--espresso-current` (no hover wash over the wash) |
| Focus-visible | unchanged from its base state | unchanged | bar + inset focus ring (§8) | — |
| Disabled (offline session, not selectable) | transparent | `--ink-2` | none | no hover wash; `cursor: default`; dot hollow circle |
| Pressed (`:active`) | `--espresso-hover` (or `--espresso-current` if current) | unchanged | unchanged | — |

Keyboard: rows remain real buttons in DOM order; arrow-key/Home/End navigation retained from the current app. Scrolling keeps the focused row visible (`scrollIntoView({ block: "nearest" })`).

### 5.4 Empty state

Shown when the list is empty (and the list element hidden): centred two-sentence block in Georgia italic 14/22, `--ink-2`, max-width 260 px, margin-top 24 px: `No sessions right now. The cat is asleep.` followed by the existing hint line in UI 11/15 `--ink-3`: `Sessions appear here while OpenCode is running.`

### 5.5 Composer

Block: `margin-top: 10px`, `padding-top: 8px`, `border-top: 1px solid var(--hairline)` — the hairline separates list from writing surface. (Composer block total: 10+8+52+6+15+8+30 = 129 px, per §5.1.)

| Part | Size | Spec |
| --- | --- | --- |
| Textarea `#message-input` | height 52 px (`rows="2"`), width 318 | Solid `--espresso-inset` fill, 1 px `var(--edge)` border at rest (stronger than a hairline: it is a field), radius 8 px, padding 8 px 10 px, 13/19 UI, `--ink` text, placeholder `--ink-3`, `user-select: text` (retained), `resize: none`. Focus: border `--copper-bright` + §8 ring. Disabled: text and placeholder both `--ink-3`, border `--hairline`, no opacity change |
| Hint `.composer-hint` | margin-top 6, 11/15 `--ink-3`, one line, `white-space: nowrap` | Exact text: `Enter sends / Shift+Enter for a new line / Esc collapses` (separator: ` / ` per page 1). At 11 px Segoe UI this is ≈290 px — fits the 318 px content width; if a future font substitution wraps it, the list absorbs the growth (§5.1 rule) |
| Row `.composer-row` | margin-top 8, height 30 | flex, `align-items: center`, gap 8 |
| Target `#composer-target` | `flex: 1; min-width: 0`, 12/16 `--ink-2`, ellipsised | `Send to: {title}` or `Select a session first` |
| Stop `#interrupt-btn` | height 30, padding 0 12, radius 6 | Ghost: transparent fill, 1 px `--hairline` border, text `Stop` 12/16 weight 600 `--ink-2`. Hover: fill `--espresso-hover`, text `--clay` (clay on solid hover fill verified in §2 class of surfaces; the button is at rest on the solid-effect composer zone — if hover fill is transparent-over-panel at slider minimum, clay drops to 4.49:1, so hover fills with solid `--espresso-hover` first, then recolours text). Disabled: text `--ink-3`, border `--hairline` at 40% via `border-color: rgb(122 98 72 / 0.4)` (decorative border, exempt) |
| Send `#send-btn` | height 30, padding 0 14, radius 6 | Solid `--copper` fill, no border, text `Send` 12/16 weight 700 `--badge-ink`. Hover: `--copper-bright` fill. Active: `--copper-deep` fill. Disabled: `--espresso-hover` fill, `--ink-3` text (8.26:1, §2) |

### 5.6 Controls footer

Block: `border-top: 1px solid var(--hairline)`, `margin-top: 10px`, `padding-top: 9px`, font 12/16 `--ink-2`. Internal layout is a flex column, gap 7 px, which guarantees the §5.1 absorption rule at any scale:

| Row | Height | Content |
| --- | --- | --- |
| Ranges | 24 | flex row, gap 16. Each `label`: `flex: 1`, flex row, gap 8, `align-items: center`. Label text `Widget size` / `Opacity` (sentence case; replaces the current bare `Size`/`Opacity`), `flex: none`. Slider `flex: 1; min-width: 0`, native styling with `accent-color: var(--copper)`, height 24 (thumb ≈14 px). At 318 px each slider gets ≈84 px after its label — enough travel for 70–160 / 78–100 |
| Toggles + snap | min 24, wraps | flex row, `flex-wrap: wrap`, `align-items: center`, column-gap 14, row-gap 6. Three checkbox labels (`On top`, `Click-through`, `Cat only`): checkbox 14 × 14 `accent-color: var(--copper)`, gap 6 to text, whole label is the hit area with 4 px vertical padding inside the 24 px row. Snap group `.snap-row`: `flex: none`, flex row gap 4, five 28 × 28 icon buttons (radius 6, ghost, glyphs `⤢ ⤒ ⤡ ⤣ ⤤` at 14 px `--ink-2`; checked: fill `--espresso-current`, glyph `--copper-bright`, `aria-checked` retained). At reference metrics the snap group wraps to its own 28 px line (235 px of toggles + 156 px of snap buttons > 318 px) — budgeted in §5.1. A visible 12 px label `Snap to a corner` precedes the buttons (sentence case; the group's `aria-label` stays `Snap to screen corner`) |
| Hint `.hint` | margin-top 6, 11/15 `--ink-3`, one line | Exact text: `Drag the header to move. Press Esc to collapse.` (≈250 px at 11 px — fits one line) |

Absorption note: ranges row is fixed at 24; toggles/snap may grow one wrapped line (28 px) and the hint may wrap to two lines at 160% scale. Every such growth comes out of the list's flex height (§5.1) — the panel frame, composer, and controls never move, and nothing scrolls except the list.

### 5.7 Toast

Positioned absolute, left/right 8 px, bottom 8 px (retained), solid `--espresso-raised` fill, 1 px `--edge` border, radius 8 px, padding 8 px 10 px, 12/17 `--ink`, `box-shadow: var(--shadow)`, z-index above the panel content. Error variant: border and text `--clay`, message prefixed `Error — ` (em-dash separator). Success/info: `--copper` left rule via `box-shadow: inset 2px 0 0 var(--copper)`, text `--ink`. Appears/disappears with the §7 fade (140 ms) unless reduced motion; never shifts layout (absolute, overlays the controls' bottom padding zone).

---

## 6. Cat colourway

Geometry, layer order, viewBox (100 × 100), stroke weights (outline 2.4, face lines 2.3, thin lines 1.5 units, round joins/caps), transform origins, and the per-state expression contract are **unchanged** from `docs/research/cat-design.md` and the current `cat.svg`. Only colours change. One SVG, all five expressions inside, toggled by `data-state` — retained exactly.

| Part (existing class) | Normal states | Offline (`[data-state="offline"]`) |
| --- | --- | --- |
| Fur `.fur`, `.tail-shape` | `--fur #EADBC3` | `--fur-offline #A79B8A` |
| Outline/linework stroke (`.fur`, `.tail-shape`, `.line`, `.line-thin`, `.toe`, `.nose`) | `--cat-line #150E09` (was `#38322C`) — matches the panel espresso so the cat reads as printed on the same card | `--cat-line-offline #453A2F` |
| Inner ear `.inner-ear` | `--cat-rose #D89C8A` (was cool pink `#E7A9A2`) | `--cat-rose-offline #B8AB98` |
| Paw pad `.pad` | `--cat-rose #D89C8A` | `--fur-offline-dark #7D6E5C` |
| Nose `.nose` fill | `--cat-nose #B0704F` (was `#C97E76`) | `--fur-offline-dark #7D6E5C` |
| Cheek `.cheek` (done only) | `--cat-cheek #D98C74` at 55% opacity (was `#E8938A` at 75%) | hidden (done/offline are mutually exclusive) |
| Forehead stripes `.stripe` | `--fur-stripe #A87C50` (kept from research palette) | `--fur-offline-dark #7D6E5C` |
| Eyes `.eye-dot` | `--cat-line #150E09` | `--cat-line-offline #453A2F` |
| Whiskers `.line-thin` | `--cat-line` at 45% opacity (retained) | `--cat-line-offline` at 45% |
| Sleeping `z` `.z` | `--copper #C9975F` (was blue-grey `#7E93A6` — the cool blue is retired; brass `z`s tie the idle cat to the single signal colour) | hidden (no animation in offline) |
| Toes `.toe` | `display: none` at widget sizes (retained — subpixel speckle) | same |

Size notes: pill cat renders at 40 px, panel cat at 36 px. At these sizes whiskers and stripes are decoration (research doc §Accessibility): dropping `.line-thin` opacity to 0 below 36 px is permitted but not required — the eyes/ears/mouth geometry carries every state. Worried-state brow/mouth stroke boost at small size (current `.cat-host.small` rules) is retained verbatim.

`z` lettering keeps the handwriting stack (`"Segoe Print", "Bradley Hand", cursive`, italic 700) from the current CSS — it is the one place a script face is correct, inside the drawing, not in UI text.

---

## 7. Motion

### 7.1 Cat animation (retained from research, durations unchanged)

All transforms only (`scale`/`rotate`/`translateY`), GPU-cheap, no layout properties. `transform-box: fill-box` with the research doc's per-part origins — retained.

| Keyframes | Part | States | Duration | Motion |
| --- | --- | --- | --- | --- |
| `breath` | `.breath` | idle | 3.2 s ease-in-out infinite alternate | scale 1 → 1.025 |
| `breathFast` | `.breath` | running | 1.8 s ease-in-out infinite alternate | scale 1 → 1.015 |
| `happyBounce` | `.breath` | done | 1.6 s ease-in-out infinite alternate | translateY 0 → −2 units, scale → 1.01 |
| `blink` | `.eyes-open` | running | 4.2 s linear infinite | scaleY → 0.08 at ~95% of cycle |
| `earTwitch` | `.ear-r` | running | 5 s ease-in-out infinite | rotate 0° → −11° → +4° → 0° around 89–95% |
| `tailSway` | `.tail` | running 1.4 s / done 2.6 s | ease-in-out infinite alternate | rotate −5° → +7° from tail base |
| `pawKnead` | `.paw` | running | 0.9 s ease-in-out infinite alternate | translateY 0 → −3.5 units, rotate −2° → +3° |
| `zzzFloat` | `.z1/.z2/.z3` | idle | 3.6 s linear infinite, delays 0 / 1.2 / 2.4 s | rise −11 units, scale .8 → 1.18, fade in/out |

Static poses retained: idle ears ±7°, worried right ear +27° and still tilt −2°, offline ears ∓32°, worried with no blink/sway/breath (alert freeze), offline with `animation: none !important` on every animated part (retained kill-switch).

### 7.2 UI motion (new, minimal)

| Property | Transition | Notes |
| --- | --- | --- |
| Button/row/chip background & colour | `120ms ease-out` | Colour-only; no layout properties |
| Pill ↔ panel swap | `140ms ease-out` opacity + `translateY(2px → 0)` on the incoming surface | No scale bounce, no overshoot — the widget is a tool, not a toy |
| Progress bar | existing `slide` keyframes retained (1.1 s ease-in-out infinite) on the 3 px copper track, 38% segment | Track fill `--espresso-inset`, segment `--copper` |
| Refresh button | **no spin** while refreshing | Disabled + `--ink-3` (colour is the cue; a spinning glyph would fight the running cat) |
| Toast | `140ms ease-out` opacity | Same easing as the surface swap |
| Scrolling (list keyboard nav) | `scroll-behavior: smooth` on `.session-list` only, via `scrollIntoView` options | Instant under reduced motion (§7.3) |

### 7.3 Reduced motion (`prefers-reduced-motion: reduce`)

```css
@media (prefers-reduced-motion: reduce) {
  #app *, #app *::before, #app *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
  .cat-host * { animation: none !important; }
  .cat-host[data-state="idle"] .z { animation: none !important; opacity: 0.8; }
  .progress span { animation: none !important; width: 100%; }
  .progress { visibility: visible; }
}
```

Every state remains distinguishable with zero motion: expression geometry, ear poses, dot shapes (§5.3), and status words carry it (§6/§5.3). The static `z`s at 80% brass fill still read as "sleeping". The progress track renders as a full static copper segment (the `role="progressbar"` and its aria value are unchanged; motion was never the information).

---

## 8. Focus-visible

One ring everywhere: **2 px solid `--focus` (`#E0B273`)**, contrast 5.02:1 against the panel at slider-minimum-over-white and 7.45:1 against the current-row wash (§2) — comfortably past the 3:1 non-text requirement in every context it appears in. Offsets keep the ring inside clipped containers:

```css
button:focus-visible,
textarea:focus-visible,
input:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
/* Inside the pill (overflow clipped by the shell): ring sits inside the edge */
#pill :focus-visible { outline-offset: -2px; }
/* Session rows are full-width list items: ring inset so the hairline never clips it */
.session-item:focus-visible { outline-offset: -2px; }
/* Textarea: ring plus border shift, offset 0 so it hugs the field */
.composer textarea:focus-visible {
  outline-offset: 0;
  border-color: var(--copper-bright);
}
```

- `:focus-visible` only — mouse/touch activation never draws the ring. Keyboard focus always does, including on `#pill-button` (a `role="button"` div, `tabindex="0"` retained).
- Focus never relies on the ring alone: the focused session row also gains weight via the ring's inset position distinguishing it from the current row's left bar (bar = selection, ring = focus — they can coexist and read differently: 2 px vertical bar at the left edge vs a full outline).
- Range and checkbox inputs take the ring on their native control box plus `accent-color: var(--copper)`; do not remove the outline for `input[type="range"]` (it renders on the track in Chromium-based WebView2 — verify once during implementation; fallback is the outline on the wrapping `label` via `:focus-within`, 2 px `--focus`, radius 6).
- No `box-shadow` glow rings, no animated focus. The ring appears instantly, including under reduced motion.
- Focus order and roving tabindex in the session list are retained from the current app; this direction changes only the ring's colour and offsets.

---

## 9. Do / Don't

**Do**

- Use `--espresso` family surfaces, `--ink`/`-2`/`-3` text in that hierarchy, and `--copper` as the one signal (fills, bars, dots, rings in its bright shade).
- Keep every text pair at or above the §2 ratios — including at slider 78% over a white window. When in doubt, pick the lighter token, not a smaller opacity.
- Separate with hairlines (`--hairline`, 1 px), layout space, line breaks, ` / `, and ` — ` (§0 table). Let the list absorb all growth.
- Write every label in sentence case with `letter-spacing: 0`; use tabular nums anywhere digits tick or align.
- Carry state in geometry first (face, ears, dot shape, status word), colour second. Keep text beside the cat at all times.
- Keep surfaces that carry text solid; only the outer shell translucency follows the slider.

**Don't**

- No gradients of any kind (purple-blue, warm, metallic, or otherwise) — flat fills only, in UI and cat alike.
- No middle-dot (U+00B7) or bullet (U+2022) meta strings; no `text-transform: uppercase`; no letter-spaced small caps; no tracked-out labels.
- No white text on copper (2.60:1), no `--copper` small text at slider minimum (3.76:1), no `--clay` on the translucent panel (4.49:1) — use the §2 approved pairings.
- No opacity-based dimming of text (`opacity: .55` disabled, `.75` hints) — dimming silently breaks computed ratios. Use `--ink-3`.
- No card chrome: no per-row rounded cards with gaps, no drop shadows on rows, no filled pill-shaped buttons everywhere. Hairlines and flush rows are the system.
- No extra hues: no blue "z"s, no blue-grey offline cat, no green "done", no red badge. Copper is the only chromatic signal; warm neutrals do the rest.
- No emoji anywhere, no new icon fonts; chevrons are inline SVG, snap glyphs are the retained `⤢⤒⤡⤣⤤` set.
- No motion beyond §7: no spinning refresh, no bouncing panel entrance, no animated focus rings.

---

## Summary (8 lines)

1. Espresso Noir: near-black espresso `#150E09` shell at the slider's own alpha (0.78–1.00), solid espresso surfaces inside, cream text (`#F5EBD9`/`#DCC7A5`/`#CDB694`), and copper `#C9975F` as the single signal.
2. Every text pair is computed and passes AA even at 78% over white (ink 8.26:1, secondary 5.93:1, tertiary 4.98:1); copper-as-text uses the bright shade only, and badge/Send text is espresso on copper (7.35:1), never white.
3. Typography is sentence case with `letter-spacing: 0` everywhere — no tracked capitals, no uppercase transforms — in Segoe UI Variable Text, with Georgia reserved for the masthead and empty state, and tabular lining numerals on every ticking or aligning number.
4. Meta separators are layout space (left/right pairs), line breaks (pill stack), ` / ` (equivalent actions), and ` — ` (explanatory clauses); the middle dot is banned.
5. The 168×66 pill (40 px cat, two-line count/timer stack, copper count badge, 28 px SVG chevron) keeps the text column as its only shock absorber; the 352×500 panel spends its height on a 40 px header, three-session list, composer, and hairline-ruled controls, with the list as the sole flex absorber.
6. Session rows are flush editorial lines under 1 px hairlines — title clamped to two lines, status word left, tabular elapsed right — with selection (copper bar + wash) visually distinct from focus (inset bright-copper ring), and dot shapes encoding state alongside words.
7. The cat keeps its research geometry and animation contract; only colour changes: espresso linework on cream fur, clay-rose ears and pad, copper nose and brass `z`s, warm taupe when offline — no blue anywhere.
8. Motion stays quiet (colour fades 120 ms, surface swap 140 ms, cat loops unchanged) and vanishes entirely under reduced motion, where every state still reads from geometry, dot shape, and words alone.






