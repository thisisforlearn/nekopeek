# Midnight Slate — nekopeek direction 2

Status: complete spec, implementable without further questions. Scope is
`src/style.css`, `index.html` strings, and cat fills in `src/cat.svg`
(classes and `data-state` contract unchanged). Ground truth read from the
current warm-cream stylesheet, `index.html`, `cat.svg`, and
`docs/research/cat-design.md`. Sizes are fixed by the product: pill
168x66, panel 352x500, floats always-on-top over arbitrary apps.

Design in one sentence: near-black blue-grey slate slabs, hairline
1px slate borders, one icy mint-teal signal colour, and mono tabular
timers doing the "instrument panel" talking while the cat stays
flat-filled and hand-drawn.

Two structural rules everything below depends on:

1. **Panel and pill backgrounds are solid hex, not rgba.** The widget
   opacity slider (78-100%) is the only translucency. Remove
   `--panel-alpha` compounding and drop `backdrop-filter: blur(...)`
   (a no-op on a solid fill, and it was the glassmorphism tell in the
   current theme). Solid fill also makes the contrast math in section 2
   exact.
2. **No middle-dot meta strings anywhere** (visible text, `aria-label`,
   `title`). Separators are specified once, in section 3, and every
   example string in this doc already follows them.

---

## 1. Tokens

Drop-in `:root` (keeps `--accent`, `--accent-ink`, `--danger`, `--ok`
names so existing rules keep working; renames are listed after the table):

```css
:root {
  /* surfaces: solid, darkest first */
  --surface-0: #0B1016;          /* input wells, deepest inset */
  --surface-1: #10161F;          /* pill + panel base */
  --surface-2: #161F2A;          /* raised: resting buttons, chips, toast */
  --surface-3: #1C2836;          /* hover fill */
  --surface-selected: #14312C;   /* selected session row (tinted slate-teal) */
  --panel: #10161F;              /* alias of surface-1, existing var name */

  /* borders: always 1px, solid */
  --border-subtle: #1E2A38;      /* decorative hairlines only (section 2 note) */
  --border: #3A4F66;             /* resting interactive boundaries */
  --border-strong: #55738F;      /* pill/panel shell, selected, hover */
  --panel-edge: #55738F;         /* alias of border-strong, existing var name */

  /* text */
  --text-primary: #EFF5F9;
  --text-secondary: #B9CCDA;
  --text-muted: #A2B8CA;
  --ink: #EFF5F9;                /* alias, existing var name */

  /* signal + semantics */
  --accent: #5FE3CB;             /* icy mint-teal: the only signal colour */
  --accent-ink: #0B1016;         /* text/icons on filled accent */
  --ok: #83E6AC;                 /* running/done words and glyphs only */
  --danger: #FF9E9E;             /* danger text, glyphs, badge fill */
  --danger-ink: #2B1010;         /* text on filled danger */
  --focus: #5FE3CB;              /* alias of accent */

  /* input + chrome */
  --input-bg: #0B1016;           /* alias of surface-0 */
  --input-border: #3A4F66;       /* alias of border */
  --placeholder: #A2B8CA;        /* alias of text-muted, on input-bg: 9.31:1 */
  --scrollbar: #435F7A;
  --progress-track: #1E2A38;     /* alias of border-subtle */
  --toast-bg: #161F2A;           /* alias of surface-2 */

  /* cat (see section 6) */
  --cat-fur: #C9D6E0;
  --cat-fur-dark: #8AA0B2;
  --cat-line: #141E28;
  --cat-inner-ear: #D8A7A0;
  --cat-pad: #E4BAB3;
  --cat-nose: #B76E68;
  --cat-cheek: #E8A79E;
  --cat-zzz: #7FB3C8;
  --cat-fur-offline: #7E8F9E;
  --cat-fur-dark-offline: #5F7182;
  --cat-line-offline: #1B2631;
  --cat-inner-ear-offline: #93A3AF;

  --radius: 14px;                /* pill and panel shell */
  --radius-row: 10px;
  --radius-control: 8px;
  --shadow-shell: 0 6px 24px rgba(2, 6, 10, 0.45);
  font-size: 16px;
}
```

Token table (hex, role, replaces what):

| Token | Hex | Role | Replaces |
| --- | --- | --- | --- |
| `--surface-0` | `#0B1016` | textarea/input well | `rgba(0,0,0,0.35)` input bg |
| `--surface-1` / `--panel` | `#10161F` | pill, panel base | warm `rgba(28,22,18,0.92)` |
| `--surface-2` | `#161F2A` | resting buttons, snap chips, toast | `rgba(255,255,255,0.08)` |
| `--surface-3` | `#1C2836` | hover fill on rows and buttons | `rgba(255,255,255,0.16)` |
| `--surface-selected` | `#14312C` | selected session row fill | warm amber 22% tint |
| `--border-subtle` | `#1E2A38` | progress track, controls top hairline | `rgba(255,255,255,0.09)` |
| `--border` | `#3A4F66` | resting button/input boundaries | `--panel-edge` at 0.22 alpha |
| `--border-strong` / `--panel-edge` | `#55738F` | shell edge, selected row, hover state | amber-tinted edge |
| `--text-primary` / `--ink` | `#EFF5F9` | titles, counts, entered text | warm cream `#f5ead9` |
| `--text-secondary` | `#B9CCDA` | status, branch, composer target | `--ink-dim` |
| `--text-muted` | `#A2B8CA` | hints, placeholder (rules in section 2) | dim cream |
| `--accent` | `#5FE3CB` | interactive signal: focus, selection bar, Send fill, progress fill, snap-checked glyph | amber `#eebd82` |
| `--accent-ink` | `#0B1016` | text on filled accent (Send) | `#33241a` |
| `--ok` | `#83E6AC` | the words "Running"/"Done" and their glyphs, never a fill | `#9fe3b1` |
| `--danger` | `#FF9E9E` | danger text/glyphs, permission badge fill | `#ff9d9d` text, `#c2453d` badge |
| `--danger-ink` | `#2B1010` | badge numeral on `--danger` fill | white on red badge |
| `--scrollbar` | `#435F7A` | session list thumb | warm amber 40% |
| `--cat-fur` | `#C9D6E0` | cat head/body/ears/tail/paw | cream `#eadbc3` |
| `--cat-fur-dark` | `#8AA0B2` | forehead stripes | `#cdb38f` |
| `--cat-line` | `#141E28` | all cat outlines, eyes, mouth, whiskers | `#38322c` |
| `--cat-inner-ear` | `#D8A7A0` | inner ear | `#e7a9a2` |
| `--cat-pad` | `#E4BAB3` | paw pad | `#f0c4be` |
| `--cat-nose` | `#B76E68` | nose | `#c97e76` |
| `--cat-cheek` | `#E8A79E` | cheeks, done state only, at 55% opacity | `#e8938a` at 75% |
| `--cat-zzz` | `#7FB3C8` | sleeping z lettering | `#7e93a6` |
| offline cat set | see section 6 | `[data-state="offline"]` overrides | current grey set |

Migration notes: `--ink-dim` is deleted; every former use maps to
`--text-muted` for hints/placeholder and `--text-secondary` for status
and composer target (section 5 says which, per element). `#send-btn`
hover `#f7d29b` becomes `--surface-3` logic in reverse: filled accent
has no hover lightening, it gains `--border-strong` on hover and the
focus ring treatment in section 8. The snap-checked background
`rgba(238,189,130,0.35)` becomes `--surface-3` plus accent glyph.

## 2. Contrast (computed)

Method: WCAG 2.x relative luminance on sRGB. "78W" is the worst case
for an always-on-top widget: the whole widget rendered opaque, then
blended at 78% opacity over a white backdrop
(`0.78 x colour + 0.22 x #FFFFFF`, per channel, rounded). That is why
section 1 bans rgba panel fills: with a solid base the 78% numbers
below are exact, not estimates. AA thresholds: 4.5:1 normal text,
3:1 large text and non-text UI boundaries.

Key pairs (pure / at 78% over white):

| Pair | Pure | 78W | Verdict |
| --- | --- | --- | --- |
| Primary `#EFF5F9` on surface-1 `#10161F` | 16.51 | 8.40 | pass |
| Secondary `#B9CCDA` on surface-1 | 10.99 | 6.15 | pass |
| Muted `#A2B8CA` on surface-1 | 8.86 | 5.26 | pass |
| Primary on surface-2 `#161F2A` | 15.12 | 7.57 | pass |
| Secondary on surface-2 | 10.06 | 5.54 | pass |
| Muted on surface-2 | 8.11 | 4.75 | pass |
| Primary on surface-3 `#1C2836` (hover) | 13.58 | 6.81 | pass |
| Secondary on surface-3 | 9.04 | 4.98 | pass |
| Muted on surface-3 | 7.29 | 4.27 | **fail at 78W: banned combo** |
| Primary on selected `#14312C` | 12.69 | 6.45 | pass |
| Secondary on selected tint | 8.44 | 4.72 | pass |
| Muted on selected tint | 6.81 | 4.04 | **fail at 78W: banned combo** |
| Primary on input `#0B1016` | 17.36 | 8.97 | pass |
| Accent `#5FE3CB` as text on surface-1 | 11.53 | 6.28 | pass |
| Ok `#83E6AC` as text on surface-1 | 12.00 | 6.54 | pass |
| Danger `#FF9E9E` as text on surface-1 | 9.20 | 5.32 | pass |
| Accent-ink `#0B1016` on filled accent (Send) | 12.12 | 6.71 | pass |
| Badge ink `#2B1010` on badge fill `#FF9E9E` | 8.98 | 5.21 | pass |
| White on rejected solid red `#C2453D` | 4.99 | 3.45 | **fail at 78W: why the badge is pale** |
| Cat line `#141E28` on fur `#C9D6E0` | 11.38 | 6.07 | pass |
| Border-strong `#55738F` vs surface-1 (non-text) | 3.66 | 2.80 | pass pure, near-miss at 78W |
| Border `#3A4F66` vs surface-1 (non-text) | 2.15 | 1.94 | decorative/resting only |
| Border-subtle `#1E2A38` vs surface-1 | 1.25 | 1.27 | hairline only, never a cue |

Rules that fall out of the numbers (all mandatory):

- `--text-muted` is used only on surface-0, surface-1, and surface-2.
  On hover (`--surface-3`) and on the selected tint, secondary text
  steps up to `--text-secondary`. Hints sit on surface-1, placeholder
  sits on surface-0, so both planned uses pass even at 78% over white.
- The permission badge is dark ink on pale danger fill, not white on
  red. White on `#C2453D` is 4.99 pure but collapses to 3.45 at 78%
  over white for an 11px numeral. `#2B1010` on `#FF9E9E` holds 5.21.
- Borders are never the sole carrier of meaning. `--border` at 2.15:1
  marks resting control boundaries, which also carry labels and glyphs;
  identity states (selected, checked, focused) always add a fill
  change, a bar, or a glyph change on top of the border change. The
  shell edge uses `--border-strong` plus `--shadow-shell`, which is
  what defines the widget against a same-luminance backdrop.
- Disabled controls do not use opacity. They swap to
  `--text-secondary` on `--surface-1` with `cursor: default`, keeping
  their labels readable at 78W instead of inheriting the current
  `opacity: 0.55`.

## 3. Type

Stacks (Windows/WebView2 first, no webfonts, nothing to install):

```css
--font-ui: "Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, sans-serif;
--font-mono: "Cascadia Mono", "Cascadia Code", Consolas, "SF Mono", monospace;
```

Mono is for timers, elapsed times, the badge numeral, and numeric
readouts only — never for prose. All mono gets
`font-variant-numeric: tabular-nums; letter-spacing: 0;`. UI text gets
tight tracking at display sizes only. Labels are sentence case
("Size", "On top", "Click-through"), never all-caps kickers.

| Element | Stack | Size/line | Weight | Tracking | Colour |
| --- | --- | --- | --- | --- | --- |
| Pill count ("3 running") | UI | 13/16 | 650 | -0.01em | primary |
| Pill timer (clock only) | Mono | 11/14 | 400 | 0 | secondary |
| Panel name ("nekopeek") | UI | 15/18 | 700 | -0.01em | primary |
| Panel status | UI | 12/16 | 400 | 0 | secondary |
| Session title (max 2 lines) | UI | 13/16 | 600 | -0.01em | primary |
| Session status word | UI | 11/15 | 600 | 0 | ok / danger / secondary per state |
| Session branch/id | UI | 11/15 | 400 | 0 | secondary (primary on selected) |
| Session elapsed (mono) | Mono | 12/15 | 600 | 0 | primary |
| Composer textarea | UI | 13/18 | 400 | 0 | primary |
| Composer hint / controls hint | UI | 11/14 | 400 | 0 | muted |
| Composer target ("To" line) | UI | 11/15 | 400 | 0 | secondary |
| Control labels (Size, Opacity) | UI | 11/15 | 600 | -0.01em | secondary |
| Buttons (Send, Stop, Refresh) | UI | 12/16 | 600 | 0 | per state in section 5 |
| Badge numeral | Mono | 11/18 | 700 | 0 | danger-ink on danger fill |
| Toast | UI | 12/16 | 400 | 0 | primary on toast-bg |

Timer format everywhere (pill clock, row elapsed): `MM:SS` under one
hour, `HH:MM:SS` at or over one hour, hours never roll into days
(`25:12:09`), always zero-padded, always mono tabular. Fixed width
means the layout never changes when a timer ticks.

Separators (the no-middle-dot rule, applied to every string):

- Status joins and meta joins: ` — ` (space, em dash, space).
  Examples: panel status "Connected — 3 running"; row meta
  "Running — feat/slate-ui"; target line "To — Fix the toggle".
- Paired values: ` / ` (space slash space). Example: an opacity
  readout "78% / 100%" if one is ever shown.
- Sentences and keyboard hints: commas and full stops, never a
  separator glyph. Composer hint becomes "Enter sends, Shift+Enter
  starts a new line, Esc collapses". Controls hint becomes "Drag the
  header to move. Esc collapses. Data stays on this computer."
- Labelled values: colon. Example: "Longest: 04:12:09" (used in the
  pill `aria-label`, below).
- Never: middle dot (U+00B7), bullet as a meta separator, pipe, or a
  bare hyphen join. The existing hint strings and the pill
  `aria-label` are rewritten to the forms above.

Exact pill strings: count line is "1 running", "N running",
"No sessions", or "Connecting…". Timer line is the clock only (the
word "longest" lives in the accessible name, because the 60px-wide
slot cannot hold both): `aria-label` on `#pill-button` reads
"nekopeek, 3 running. Longest: 04:12:09. Activate to expand." With
permissions waiting the badge shows the count and the label gains
"2 permissions waiting." before the timer sentence. No running
sessions: timer line shows "No timer" in UI font at 11px muted
instead of a clock.

## 4. Pill layout (168x66)

Shell: `border-radius: 14px`, `border: 1px solid var(--border-strong)`,
`background: var(--surface-1)`, `box-shadow: var(--shadow-shell)`.
Padding 6px left, 3px right, 6px top/bottom. Cat, text, badge, and
chevron never move when the badge appears or timers tick; only the
text truncation point changes.

```
168 x 66, radius 14, 1px strong border
+------------------------------------------------------+
|  +------+   3 running              [2]  [ < ]        |
|  | cat  |   04:12:09         badge 28px chevron      |
|  | 40px |                                            |
|  +------+                                            |
+------------------------------------------------------+
```

| Part | Box (x, y, w, h) | Spec |
| --- | --- | --- |
| Cat host | 7, 13, 40, 40 | 40px SVG, vertically centred, `pointer-events: none` |
| Text block | x52, width 60-82 | count line 13/16 over timer line 11/14, block centred (y18-49) |
| Permission badge | 116, 24, 18, 18 (min-width 18) | pill radius, danger fill, danger-ink mono numeral, hidden at zero |
| Expand chevron button | 138, 20, 26, 26 | ghost surface-2, border, glyph "‹" 16px primary |

Worst case is the badge-present width: text slot is 60px (x52-112).
At 13px/650 "12 running" is about 58px and an 11px mono `HH:MM:SS` is
about 53px, so both fit without truncation exactly when the slot is
narrowest. When no badge is shown the slot widens to 82px and longer
states ("No sessions") fit. Badge content is a numeral, never a bare
dot: a permission count the user can read at a glance over any app.

## 5. Panel (352x500) and session rows

Shell: same radius, border, fill, and shadow as the pill. Padding
10px top, 12px sides, 10px bottom; content width 328, content height
480. Fixed section heights (border-box, margins as listed, no
collapsing because the panel is a flex column):

| Section | Height | Notes |
| --- | --- | --- |
| Padding top | 10 | |
| Header | 40 | cat 36x36, name 15/18 over status 12/16, two 28px buttons |
| Progress (reserved) | 3 + 6 margin | always rendered, `visibility` toggles; track border-subtle, fill accent |
| Session list | 186 (flex remainder) | margin-top 8, gap 6, `scrollbar-gutter: stable`, 8px gutter reserved |
| Composer | 100 + 10 margin-top | textarea 52, hint 14 (margin-top 3), row 26 (margin-top 5) |
| Controls | 117 + 10 margin-top | border-top hairline, internal budget below |
| Padding bottom | 10 | |

Arithmetic: 40 + 9 + 186 + 10 + 100 + 10 + 117 = 472, plus 20 padding
and the list top margin of 8 equals 500. Controls internal budget
(border-box): 1px top border + padding-top 8 + slider row 22 + gap 6
+ checks row 20 + gap 6 + snap row 24 + gap 6 + hint two lines at
11/12 = 24. Total 117. The three content rows are separate flex
lines: sliders together, the three checks together, then the snap
row on its own line (checks at about 218px plus a 136px snap row
exceed the 328px content width, so the wrap is by design, not by
font luck). If a font metric ever lets the snap row share the checks
line, the freed height goes to the list, which is the flex remainder;
nothing else moves. At the budgeted 186px the list shows three full
one-line rows (49px each plus gaps) and a 21px peek of the fourth,
which is the scroll affordance.

Header: name "nekopeek", status strings "Connected — 3 running",
"Connecting…", "Offline — local service unreachable" (truncates with
ellipsis at 328px content width). Refresh and collapse are 28x28
surface-2 buttons, border `--border`, glyphs "↻" and "›" at 15px.

Session row anatomy (row width 320 after the scrollbar gutter,
min-height 49, padding 8px 10px, radius 10px, 1px border):

- Line 1, title: 13/16, weight 600, primary, clamped to 2 lines with
  ellipsis. One-line title gives a 49px row; two lines give 65px.
- Line 2, meta: flex row, margin-top 3, height 15. Left group is the
  status glyph plus status word plus ` — ` plus truncated branch/id
  in secondary (primary when selected). Right slot is fixed 54px,
  mono elapsed 12/15 weight 600 primary, right-aligned.

Status is triple-coded (shape + word + colour), never a dot alone:

| State | Glyph (9px box, left of word) | Word | Word colour |
| --- | --- | --- | --- |
| Running | filled square, ok | "Running" | ok |
| Done | check "✓", ok | "Done" | ok |
| Waiting (permission) | "!" bold 12px, danger | "Needs you" | danger |
| Idle | hollow square outline, muted | "Idle" | secondary |
| Error/offline | "×" danger | "Error" / "Offline" | danger |

Row states (all combinations must stay distinguishable):

| State | Fill | Border | Extra cue |
| --- | --- | --- | --- |
| Resting | `--surface-1` (same as panel; rows separate by 1px border + 6px gap) | `--border` | none |
| Hover (fine pointer only) | `--surface-3` | `--border-strong` | cursor pointer |
| Selected (`aria-current="true"`) | `--surface-selected` | `--border-strong` | inset 3px left bar in accent (`box-shadow: inset 3px 0 0 var(--accent)`), title weight 650 |
| Selected + hover | `--surface-selected` darkened one step via surface-3 overlay is banned; keep selected fill, border stays strong | `--border-strong` | left bar remains the selection cue |
| Active/pressed | `--surface-2` | `--border-strong` | none |
| Focus-visible | unchanged per above | unchanged | 2px accent outline, section 8 |

Because rows rest on surface-1 inside a surface-1 panel, the 1px
`--border` and the 6px gaps are the separation; that is deliberate
(technical, flat) and section 2's border rule applies. A running row
that is also selected reads as: teal-tinted fill, accent left bar,
green "Running" word with filled square, mono elapsed. No single
channel carries any of it.

Composer: textarea 52px (two rows at 13/18, padding 8px 10px),
fill `--input-bg`, 1px `--input-border`, radius 10px, selectable
text, placeholder "Message…" in muted. Disabled: fill `--surface-1`,
text secondary, no opacity change, same 52px box so enabling never
shifts layout. Row below: target text flex-1, 11px secondary,
ellipsis ("To — {truncated session title}" or "Select a session"),
Stop button ghost surface-2 with "■ Stop" at 12px, Send filled
accent with accent-ink text, min-width 64, height 26, radius 8.
Send hover: border `--border-strong`, no colour shift. Send disabled:
surface-2 fill, secondary text, border `--border`.

Controls: labels "Size" and "Opacity" at 11px/600 secondary, range
inputs 84px wide with `accent-color: var(--accent)`, checkboxes with
`accent-color: var(--accent)`, labels 11px secondary, sentence case.
Snap buttons 24x24 surface-2, border `--border`. Checked snap
(`aria-checked="true"`) is surface-3 fill, strong border, accent
glyph, plus a 2px accent inset underline (`box-shadow: inset 0 -2px 0
var(--accent)`) so checked is not colour-alone. Hint 11/12 muted:
"Drag the header to move. Esc collapses. Data stays on this computer."

Toast: surface-2 fill, strong border, primary 12px text, radius 10,
offset 8px from panel edges. Error toast: border `--danger` and the
text prefixed "Error — " in danger, remainder primary.

Empty state: 13px secondary, centred, "No sessions running.
The cat is napping." on surface-1.

## 6. Cat colourway: yes, cool-grey

The cat is a light object on a dark slab. Warm cream fur belonged to
the warm theme; on slate it would read as a beige sticker. Cool-grey
fur keeps the research doc's legibility contract (dark linework on
light fur, bold strokes at 40px) with the palette rotated cold:

| Part | New fill/stroke | Was |
| --- | --- | --- |
| Fur (head, body, ears, tail, paw) | `#C9D6E0` | `#eadbc3` |
| Stripes | `#8AA0B2` (decorative, 1.83:1 on fur) | `#cdb38f` |
| Outline/eyes/mouth/whiskers | `#141E28` (11.38:1 on fur) | `#38322c` |
| Inner ear | `#D8A7A0` | `#e7a9a2` |
| Paw pad | `#E4BAB3` | `#f0c4be` |
| Nose | `#B76E68` | `#c97e76` |
| Cheeks (done only) | `#E8A79E` at 55% opacity | `#e8938a` at 75% |
| Z lettering | `#7FB3C8`, mono italic (see below) | `#7e93a6` in Segoe Print |
| Offline fur / line / stripes / inner ear / nose / pad | `#7E8F9E` / `#1B2631` / `#5F7182` / `#93A3AF` / `#5F7182` / `#5F7182` | previous grey set, darkened one step |

The dusty rose at inner ear, pad, nose, and cheeks is the only warm
note in the whole direction and it stays tiny and desaturated:
enough to keep the cat a cat, not enough to start a second palette.
Offline line `#1B2631` on fur `#7E8F9E` is 4.61:1 pure, chosen so the
flat face still reads at 40px. Stripes and nose are decoration in
every state; eyes, ears, and mouth carry state, per the research
contract, and none of that geometry changes.

State rules specific to this direction:

- The cat never turns accent-coloured or red. Running, done, and
  worried are pose and motion only (existing `data-state` CSS);
  urgency lives in the adjacent words, badge, and panel status.
- Worried adds nothing coloured; brows, flattened right ear, and the
  freeze are the signal, paired with the "Needs you" row word and
  the pill badge numeral.
- The z lettering switches from the handwriting face to Cascadia Mono
  italic at the same three sizes (10/13/16px). A mono "z" matches the
  instrument feel and removes the one cursive element from the widget.
- All fills stay flat. No gradients, no fur shading, no outline glow.
  Toe lines stay dropped at widget size, strokes stay 2.4 units.

## 7. Motion

Keep the cat keyframes and durations from the current stylesheet and
the research doc verbatim (breath 3.2s idle / 1.8s running, blink
4.2s, ear twitch 5s, tail sway 1.4s running / 2.6s done, paw knead
0.9s, zzz float 3.6s staggered 0/1.2/2.4s, happy bounce 1.6s done).
Only colours and the z font change under colourway above. Worried
freezes, offline kills every animation with the existing
`!important` switch. Transforms only; no width, height, or top
animation anywhere (the Tauri window resize on expand is not CSS).

UI motion added by this direction, all transform/opacity:

| Motion | Spec |
| --- | --- |
| Expand/collapse | pill and panel crossfade 120ms ease-out with scale 0.98 to 1 on the incoming surface; transform-origin centre |
| Row hover/fill changes | background-color and border-color 80ms ease-out |
| Progress bar | existing 1.1s slide, fill becomes accent on border-subtle track |
| Running indicator | none. No pulsing, no glow. The kneading paw and the ticking mono elapsed are the running signal |
| Toast enter | opacity 120ms ease-out, no slide |

Reduced motion (`@media (prefers-reduced-motion: reduce)`), one block:

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; }
  .cat-host * { animation: none !important; }
  .cat-host[data-state="idle"] .z { animation: none !important; opacity: 0.8; }
  .progress span { animation: none !important; width: 100%; }
  .progress { visibility: visible; }
}
```

With motion off, every state still differs by pose (ears, brows,
eyes, mouth, grey offline palette), every row still differs by glyph
plus word, and the progress bar becomes a static full bar inside its
reserved 3px slot so polling never shifts layout in either mode.

## 8. Focus-visible

One treatment everywhere, sized for a dark widget over arbitrary apps:

```css
:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
```

Accent on surface-1 is 11.53:1 (6.28 at 78W), so the ring survives
the worst-case backdrop. Refinements by surface:

- Inside the pill (height 66, shell would clip an outward ring):
  `#pill :focus-visible { outline-offset: -2px; }`, ring drawn inset.
- Session rows (they are the main keyboard path): inset ring,
  `outline-offset: -2px`, so focus never paints over the neighbouring
  row or the selected left bar; the bar stays visible under focus.
- Filled Send button: the outward accent ring lands on surface-1 and
  reads fine, but add `box-shadow: inset 0 0 0 2px var(--surface-1)`
  under focus so the button has a dark keyline against its own fill.
- Textarea and range inputs: border swaps to `--accent` plus the
  standard 2px outline at offset 0 (no gap exists inside the 1px
  border before padding starts).
- Checkboxes and snap buttons: standard ring at offset 2px; snap
  buttons are 24px, so the ring is the size cue, checked state keeps
  its underline bar.
- Nothing removes an outline without replacing it. `:focus` without
  `:focus-visible` may suppress the ring for mouse users, matching
  current behaviour.

## 9. Slop list (do / don't)

Do:

- Solid slate fills, 1px solid borders, radius capped at 14px shell,
  10px rows, 8px controls.
- One signal colour (accent mint-teal) used for interaction only:
  focus, selection bar, Send fill, progress fill, checked glyph.
- Ok green and danger pink only as text/glyph colour on slate, always
  paired with a word and a distinct glyph shape.
- Mono tabular for every number that ticks or aligns: pill clock,
  elapsed, badge numeral.
- Sentence-case labels, tight tracking only above 12px UI text.
- Flat cat fills at the exact hexes in section 6, geometry carrying
  state, grey offline set.
- Bulletproof worst case: every text pair in section 2 passes at
  78% opacity over white, or the combination is banned in writing.

Don't:

- No gradients anywhere: no purple-blue wash, no mesh, no sheen on
  the shell, no gradient fur, no fading edges on the panel.
- No glassmorphism: no `backdrop-filter` blur, no white-alpha fills,
  no frosted highlights. Translucency comes from the opacity slider
  on solid fills only.
- No glow: no `box-shadow` halos on the running glyph, badge, cat,
  or accent elements. The only shadow is `--shadow-shell`.
- No second accent family. The outgoing amber leaves entirely; warm
  colour lives only in the cat's four small dusty-rose parts.
- No middle-dot, bullet, or pipe separators in any meta string,
  hint, or accessible name. Use ` — `, ` / `, commas, or colons per
  section 3.
- No all-caps micro-labels, no letter-spaced kickers, no mono prose.
- No dot-alone status: no status shown by a coloured dot without a
  word and a shape. The old `.dot` element is deleted.
- No colour-alone state: selected, checked, running, done, waiting,
  and error each pair colour with a bar, underline, glyph, or word.
- No emoji, no paw-print watermark, no stock cat clip-art, no pixel
  art. One inline SVG, existing classes, existing `data-state`.
- No animated layout: no width/height/top transitions, no pulsing
  indicators, no parallax. Transform and opacity only, killed under
  reduced motion.
- No opacity-based disabled or dim states on text (section 2 rule).
- No fully-round "pill everything" geometry beyond the badge: the
  widget is called a pill, the shell is a 14px rounded rectangle.

## Summary

1. Midnight Slate replaces warm cream and amber with solid slate surfaces `#0B1016` to `#1C2836`, hairline slate borders, and one icy mint-teal signal `#5FE3CB`.
2. Every text pair is computed pure and at 78% opacity over white; all pass AA at the widget's worst backdrop, with muted-on-hover and muted-on-selected banned in writing.
3. The permission badge flips to dark ink on pale danger `#FF9E9E` because white-on-red collapses to 3.45:1 at 78% while the pale badge holds 5.21:1.
4. Type is Segoe UI for words and Cascadia Mono tabular for every ticking or aligning number, sentence case throughout, tight tracking only at display sizes.
5. All strings drop middle-dot separators for ` — ` joins, ` / ` pairs, commas, and colons, including hints and accessible names.
6. The 168x66 pill and 352x500 panel get exact pixel boxes and section heights summing to 500, with the session list as the flex remainder and a fourth-row peek as the scroll cue.
7. Session status is triple-coded with shape, word, and colour (filled square "Running", check "Done", "Needs you", hollow "Idle"), and the cat becomes cool-grey `#C9D6E0` with dark slate linework and only dusty rose surviving as a warm trace.
8. Motion stays transform-and-opacity only with the current cat keyframes, a full reduced-motion kill switch, one accent focus ring sized for dark surfaces, and a hard ban on gradients, glass, glow, and colour-alone or dot-alone state.
