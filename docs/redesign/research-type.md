# Typography research — tiny dark Windows widget

Scope: pill `168×66`, panel `352×500` (sizes at 100%), dark UI, no webfont downloads.
UI scale slider `70–160%` implemented as root `font-size` (`16px` = 100%,
`11.2px` = 70%, `25.6px` = 160%), all type in `rem` unless a `clamp()` floor
below says otherwise.

Sources checked directly: Microsoft Learn, *Typography in Windows*
(Segoe UI Variable, Windows type ramp, minimums, sentence case);
Microsoft Learn, *Windows Terminal Cascadia Code* (Cascadia Mono/Code
ship with Windows Terminal, Mono is its default);
MDN `font-variant-numeric` and `font-optical-sizing`.

---

## 1. Font stacks available without downloads on Windows 11

Use system fonts only. Nothing here needs `@font-face`, bundling, or a
network fetch, and everything degrades in-step on older Windows.

### 1.1 Recommended stacks

```css
:root {
  /* Default workhorse: body, rows, composer, controls, buttons, status */
  --font-ui:
    "Segoe UI Variable Text",
    "Segoe UI Variable",
    "Segoe UI",
    system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif;

  /* Large text only (≥18px nominal): panel wordmark */
  --font-display:
    "Segoe UI Variable Display",
    "Segoe UI Variable Text",
    "Segoe UI Variable",
    "Segoe UI",
    system-ui, sans-serif;

  /* Caption-size text only (≤12px nominal): row meta, hints */
  --font-small:
    "Segoe UI Variable Small",
    "Segoe UI Variable Text",
    "Segoe UI Variable",
    "Segoe UI",
    system-ui, sans-serif;

  /* Timers / elapsed / numeric readouts only */
  --font-mono:
    "Cascadia Mono",
    "Cascadia Code",
    Consolas,
    "Courier New",
    monospace;
}
```

Rules that go with the stacks:

```css
body {
  font-family: var(--font-ui);
  font-optical-sizing: auto;   /* explicit; also the default */
  letter-spacing: 0;           /* see §3 */
}
```

### 1.2 When each member wins

| Family | Wins for | Why / limits |
|---|---|---|
| **Segoe UI Variable Text** | Almost everything in this widget: pill count, status line, session titles, composer, labels, buttons (12–18px nominal) | Windows 11 system font. Microsoft's type ramp assigns *Text* to body text `14/20` and body-large `18/24`. Static Text instances exist at discrete weights (Light/Regular/Semibold family), so stick to `400` and `600` — intermediate weights like `500` may be synthesised or jump between instances across machines. |
| **Segoe UI Variable Small** | Text at `≤12px` nominal only: row meta, composer hint, control labels | Companion instance drawn for small sizes (larger counters/interior space). Microsoft's ramp assigns *Small* to caption `12/16`. Using Text at 12px gives tighter counters than intended; using Small at 14px+ gives a softer, more open rendering than body text. Size band is the whole point of the split. |
| **Segoe UI Variable Display** | Panel wordmark at `18px` nominal and anything `≥18–20px` | Microsoft's ramp assigns *Display* from subtitle `20/28` upward. Its outlines are designed for display sizes, so below ~18px it reads thinner/delicately spaced. In this widget only the wordmark qualifies; nothing else should use it. |
| **Segoe UI Variable** (bare name) | Fallback when the static Text/Small/Display instances don't resolve (some WebView2/Chromium builds expose only the variable family) | The variable font with `wght` 100–700 and `opsz` 8–36pt axes. With `font-optical-sizing: auto` the browser sets `opsz` from the computed `font-size`, so one family covers Text→Display behaviour. Placed after the named instances so rendering is deterministic where the static fonts exist. |
| **Segoe UI** (legacy) | Windows 10 fallback; also scripts Segoe UI Variable doesn't cover (Arabic, Hebrew, Armenian, Georgian per Microsoft's font tables) | Ships with every supported Windows. Metrically close to Variable Text, but no optical axis and older digit/weight behaviour — acceptable fallback, never the first choice on Windows 11. |
| **`system-ui`, Arial …** | Last-resort generic fallback | On Windows Chromium `system-ui` maps to Segoe UI, so it rarely reaches Arial. Keep it for non-Windows dev previews only. |
| **Cascadia Mono** | Pill timer, per-row elapsed, numeric readouts that tick or align in a column | Ships with Windows Terminal (preinstalled on Windows 11; Terminal's default font). Truly monospaced: every digit *and the colon* take the same advance (~0.6em), so a ticking timer never changes width — protection `tabular-nums` in a proportional font only approximates (see §1.4). No ligatures, by design. |
| **Cascadia Code** | Almost never here — only if a timer/readout ever shows code-like strings | Same advances as Mono **plus** programming ligatures. Ligatures are pointless for `mm:ss` and are a (tiny) risk of surprising glyph joins, so Mono is listed first and Code only as a presence fallback. |
| **Consolas** | Guaranteed-mono fallback on Windows installs without Terminal/Cascadia | Ships with Windows for decades. Wider and more "codey" than Cascadia, but a safe last mono before Courier New. |

### 1.3 Optical sizing

- Segoe UI Variable is a variable font with an `opsz` axis (Microsoft:
  optical scaling from 8pt to 36pt, on by default). Small sizes get
  sturdier shapes/larger counters; large sizes get finer outlines.
- In CSS, `font-optical-sizing: auto` is the initial value and the correct
  setting here: the browser matches `opsz` to the *computed* `font-size`,
  which includes the slider's rem scaling — at 70% the computed size drops,
  so the small-size shapes engage automatically. Do not hand-set
  `font-variation-settings: "opsz" …` alongside it, and never set `none`:
  that would freeze the display shapes onto 12px meta text.
- On the static Text/Small/Display instances and on Cascadia, the property
  is a no-op (the optical design is already baked into the named instance /
  the font has no `opsz` axis). Harmless to set once on `body`.
- Practical consequence: the size *bands* in §1.2 still matter. `auto`
  optical sizing on the bare variable family emulates the instances; it
  does not make `…Display` at 12px legible or `…Small` at 18px crisp.

### 1.4 `tabular-nums` — and where mono beats it

```css
.num, .timer, .elapsed, .readout {
  font-variant-numeric: tabular-nums lining-nums;
}
```

- `tabular-nums` (OpenType `tnum`, per MDN) makes every figure the same
  width so digits align in columns and a changing number doesn't jitter.
  `lining-nums` keeps figures on the baseline (the default figure style in
  Segoe/Cascadia anyway; stated explicitly so a fallback font can't sneak
  in oldstyle figures).
- In **Segoe UI Variable**, `tabular-nums` is enough for the pill count
  (e.g. running-session count changing 9 → 10) and for token counts in a
  column. Digits get fixed advance, but surrounding glyphs (colon, labels)
  stay proportional — a slightly narrower, softer timer that suits the
  168px pill.
- In **Cascadia Mono**, `tabular-nums` is redundant (everything is already
  tabular, colon included) and harmless; keep the declaration off mono
  elements for clarity, or on if the same class is reused across stacks.
- Rule of thumb for this widget: **mono where a timer ticks and width must
  be provably frozen** (pill timer, row elapsed column); **Segoe tabular
  where numbers sit inside prose or a proportional layout** (pill count,
  token counts inline, slider/readout values).

---

## 2. Type scale, and the 70% floor check

### 2.1 Legibility floors (the constraint the slider breaks)

Microsoft's Windows 11 guidance: **minimum 12px Regular, 14px Semibold** —
below those sizes/weights text is illegible in some languages. That floor
is in *effective* pixels. With pure rem scaling, the nominal (100%) size
needed to stay at the floor when the slider is at 70% is:

- Regular: `12 / 0.7 = 17.1px` nominal
- Semibold: `14 / 0.7 = 20.0px` nominal

Those nominal sizes are impossible for meta/hint/label text in a 352px
panel — a 17px "meta" line is body-large. **Conclusion: pure rem scaling
cannot honour Microsoft's floor at 70% for small text.** The widget has to
choose, and the recommendation here is the standard one:

1. Keep the hierarchy at 100% sane (meta smaller than title smaller than
   wordmark…), and
2. Enforce a hard effective-size floor per token with `clamp()` so the
   smallest text stops shrinking at a legible size even though layout
   (padding, gaps, container) keeps the 70% density.

At the top end the mirror problem: at 160%, a 14px title becomes 22.4px and
a stacked two-line pill (15px count + 13px timer, line-heights 18+16=34px,
`+ 2×14px` padding = 62px at 100%) exceeds the fixed 66px pill height.
That only works if the pill/panel outer dimensions also scale (in `rem`)
or the window grows. If the outer boxes are fixed px, pill text needs a
`clamp()` *cap* as well (see §5 notes); panel text can scroll/clip instead.

### 2.2 Working floors adopted for this widget

Slightly relaxed vs Microsoft's floor for *secondary* text only — a
deliberate, declared trade-off for a user-chosen compact (70%) mode, not a
default:

| Tier | Hard floor (effective) | Applies to |
|---|---|---|
| Primary reading | **12px** | Pill count, composer text, session row titles, timer numerals |
| Secondary / labels | **11px** | Status line, buttons, row meta, elapsed, composer hint, control labels |
| Absolute never | **<11px** | Nothing. Below 11px effective, light-on-dark text (halation, thin strokes) is not reliably readable; a token that would go smaller is clamped, not shrunk. |

Avoid Light (300) at any size on dark: at small effective sizes its strokes
drop below one device pixel. Regular (400) and Semibold (600) only.

### 2.3 Element-by-element reasoning

- **Pill count (bold).** The pill's glanceable headline, e.g. a count of
  running sessions. `15px/18 Semibold` in Text: one step above body so it
  leads without shouting, `tabular-nums` so 9→10 doesn't shift the timer.
  Microsoft's ramp says "use Semibold instead of Bold"; 600 against 400
  neighbours reads as bold, and true `700` at a 70%-clamped ~12px effective
  size starts filling counters on dark. If the count is ever the *only*
  focal element on its line, `700` at this single size is the one allowed
  exception.
- **Pill timer.** `13px/16 Cascadia Mono 400`. Mono freezes width while it
  ticks every second; 13px keeps `h:mm:ss` (7 glyphs × ~0.6em ≈ 55px)
  comfortably inside 168px next to/below the count. Digits have no
  descenders, so the tight 1.23 line-height is safe.
- **Panel wordmark.** `18px/22 Semibold` in Display — the only Display
  usage. One size above body-large; sentence-case brand name as written,
  no tracking (see §3). At 160% it becomes 28.8px effective, which is
  exactly what Display instances are drawn for.
- **Status line.** `13px/18 Regular` in Text, secondary colour. One step
  below row titles so the list leads; a full readable sentence size because
  status text ("Connected · 3 running") is often the reason the panel opened.
- **Session row title (1–2 lines).** `14px/19 Semibold`, Text, clamped to
  2 lines with ellipsis. This is the panel's body text (Microsoft body =
  14/20; 19px line-height tightens it slightly for row density while
  staying ≥1.35× size). Semibold + size + 2-line clamp gives scannability
  in 352px: ~40+ characters per line at 100%.
- **Row meta.** `12px/16 Regular` in Small — the caption step (Microsoft
  caption = 12/16 Small). Branch names, timestamps, token counts live here;
  16px line-height pairs with the title's 19px to keep row rhythm.
- **Elapsed (per row).** `12px/16 Cascadia Mono 400`, right-aligned in a
  fixed-width column (`min-width` reserved for `h:mm:ss`, see §4). Mono at
  caption size aligns a whole column of ticking timers; Segoe proportional
  figures would crawl as seconds change.
- **Composer text.** `14px/20 Regular`, Text — Microsoft body exactly.
  Typing comfort needs the full 20px line-height (1.43×); this is the one
  place multi-line prose appears in the panel.
- **Composer hint.** `12px/16 Regular`, Small, muted colour, **not**
  italic (Microsoft excludes italic from the ramp: worse legibility,
  notably for dyslexic readers). Colour/weight already demote it.
- **Control labels** (settings rows, slider caption). `12px/16 Regular`,
  Small; the value readout on the same row (`70%`, `4.2k`) in mono/tabular
  at the same size so label↔value pairs line up on one baseline.
- **Buttons.** `13px/16 Semibold`, Text, inside a 28–32px-tall control, so
  the line box centres optically. 13px Semibold at the 12px clamp floor
  still clears the "small but tappable/clickable" bar; primary vs secondary
  buttons differ by fill, not by a bigger/louder label.

Hierarchy without size sprawl: only five nominal sizes are used
(12, 13, 14, 15, 18px). Steps are carried by weight (400 vs 600), family
(Small vs Text vs Display vs Mono), colour, and space — appropriate for a
352px panel where a 6-step ramp would read as noise.

---

## 3. Case and tracking rules

- **Sentence case everywhere**: labels, buttons, titles, status —
  "Session details", "Start new session", "Connected". Microsoft Windows 11
  guidance is explicit: sentence casing for *all* UI text, including titles.
  Exceptions are proper nouns/brands as written ("Windows", the product
  wordmark) and established acronyms (UI, API, URL). Never Title Case Every
  Word, and never `text-transform: uppercase` on labels.
- **No tracked capitals, no positive letter-spacing at these sizes**
  (`letter-spacing: 0` / `normal` globally). Rationale:
  - Word recognition leans on word *shape* (ascenders/descenders, internal
    counters). All-caps removes that shape; tracking then spaces the
    already-flat outlines further apart, so small caps read as a row of
    disconnected letters — slower for every reader, worse for dyslexic
    readers, and at 11–13px effective size the added per-character space
    visibly breaks words apart.
  - Tracking cost is proportional to character count: at panel widths it
    consumes the scarcest resource. A tracked 12px label in a 352px panel
    (or 168px pill) truncates lines earlier and forces smaller effective
    text sooner — the exact failure the 70% floor is fighting.
  - Tracked capitals are a marketing-template signal, not a hierarchy
    tool: they fight the native Windows look (Segoe UI Variable is drawn
    and tuned for sentence-case UI text) and make a utilitarian widget
    read as a landing page. Hierarchy here comes from size/weight/colour.
  - Mono already has wide fixed advances; adding tracking on top of
    Cascadia would double-space timers for no benefit.
- **The one tracking exception**: at display sizes only (≥20px nominal —
  not reached in this widget except wordmark-at-160%), a slight *negative*
  tracking (`-0.01em` to `-0.02em`) tightens a wordmark. Never positive,
  never below 18px nominal, never on the wordmark at its 18px nominal size.

---

## 4. Numeral treatment

### 4.1 Timers: `mm:ss`, then `h:mm:ss`

```text
< 1 hour    04:07      (mm:ss — minutes AND seconds zero-padded)
≥ 1 hour    1:04:07    (h:mm:ss — hours unpadded, mm/ss padded)
```

- Zero-padding both fields below 1h keeps a constant 5 glyphs and makes
  `04:07` vs `4:7` scanning instant. Never unpadded `m:ss`: the width
  changes every minute and the eye has to re-parse.
- At exactly 60:00 the format gains an hours field (+2 glyphs). That jump
  happens once per hour and is unavoidable in a positional format; absorb
  it by reserving the *widest* width up front — `min-width: 7ch` (mono) on
  the pill timer and on the row elapsed column, so surrounding layout never
  reflows at the hour boundary. If a session can exceed 24h, `25:14:03`
  stays correct positional notation (no `d` component needed at this scale);
  the 7ch reservation grows naturally with the unpadded hours.
- No fractional/decimal seconds in pill or rows: values that change 10×/s
  blur into noise and churn layout. Whole seconds, tabular/mono, updated
  1×/s.
- Colon: in Cascadia Mono the colon takes a full advance, so `04:07` and
  `1:04:07` have predictable widths; in Segoe tabular the colon is narrower
  but digit columns still align (that's why Segoe is fine for the count,
  mono is preferred for ticking timers).

### 4.2 Alignment

- Ticking/column numbers: `font-variant-numeric: tabular-nums lining-nums`
  on Segoe text (§1.4), or Cascadia Mono. Right-align elapsed/token columns
  so units and last digits line up (`04:07` under `1:04:07` right edge
  aligns on seconds — the field the eye compares most).
- Static prose numbers (token count inside a meta sentence): proportional
  figures are fine and slightly narrower; switching to tabular there only
  adds air. The rule is *align when numbers form a column or change live,
  relax when they read as part of a sentence.*

### 4.3 Token counts: compact `4.2k` formatting

Display-only abbreviation (exact value available on hover/detail if ever
needed). Format:

| Range | Format | Examples |
|---|---|---|
| < 1,000 | exact integer, no separator | `950` |
| 1,000 – 9,950 | 1 decimal, `k` suffix, drop trailing `.0` | `4.2k`, `1k` (not `1.0k`) |
| 10,000 – 999,500 | 0 decimals, `k` suffix | `12k`, `123k` |
| ≥ 1,000,000 | 1 decimal < 10M, else 0, `M` suffix, then `B` | `1.2M`, `12M`, `1.2B` |

- Lowercase `k` matches developer-tool convention (`4.2k tokens`); maximum
  one decimal place — `4.25k` is false precision at meta size and wider.
  Rounding to nearest (not truncation) unless the number is a quota/budget,
  where rounding *down* is the honest direction; pick one and keep it
  everywhere.
- Why compact at all: a meta line in a 352px panel has ~35 characters at
  12px; `4,200` costs a separator plus a character over `4.2k` and reads
  as accounting, which token usage in a status row is not. Exact counts
  belong in a detail view, not a glanceable row.
- When token counts update live in a column, pair compact format with
  tabular/mono so `9.9k → 10k` doesn't jitter neighbouring rows.

---

## 5. Recommended scale

`rem` assumes root `16px` = 100%. "@70% / @160%" are the *pure-rem*
effective sizes (diagnostic — what the slider alone would do); the
`clamp()` floor is the implemented size, so effective size never drops
below the floor at 70%. Line-height is unitless (× font-size) so it scales
with the same clamp automatically. Weights: 400 Regular, 600 Semibold only.

```css
/* Implementation form: font-size: clamp(<floor>, <rem>, <rem>); */
.wordmark      { font-size: clamp(12px, 1.125rem,  1.125rem); line-height: 1.22; }
.pill-count    { font-size: clamp(12px, 0.9375rem, 0.9375rem); line-height: 1.20; }
.pill-timer    { font-size: clamp(12px, 0.8125rem, 0.8125rem); line-height: 1.23; }
.status        { font-size: clamp(11px, 0.8125rem, 0.8125rem); line-height: 1.38; }
.row-title     { font-size: clamp(12px, 0.875rem,  0.875rem);  line-height: 1.36; }
.row-meta      { font-size: clamp(11px, 0.75rem,   0.75rem);   line-height: 1.33; }
.elapsed       { font-size: clamp(11px, 0.75rem,   0.75rem);   line-height: 1.33; }
.composer      { font-size: clamp(12px, 0.875rem,  0.875rem);  line-height: 1.43; }
.composer-hint { font-size: clamp(11px, 0.75rem,   0.75rem);   line-height: 1.33; }
.control-label { font-size: clamp(11px, 0.75rem,   0.75rem);   line-height: 1.33; }
.button        { font-size: clamp(11px, 0.8125rem, 0.8125rem); line-height: 1.23; }
```

Note on the 160% end: if pill/panel outer boxes are fixed px rather than
rem-scaled, cap the pill tokens instead (`pill-count` max ~`1.19rem`/19px,
`pill-timer` max ~`1rem`/16px) so the stacked pill stays inside 66px;
panel rows can scroll/clip. If the boxes scale with `rem`, leave the caps
off and the pure-rem @160% column applies as-is.

| Element | Family | rem @100% (=px) | Weight | Line-height | Pure-rem @70% | Pure-rem @160% | Clamp floor | Rationale |
|---|---|---|---|---|---|---|---|---|
| Panel wordmark | Segoe UI Variable Display | 1.125rem (18px) | 600 | 1.22 (22px) | 12.6px | 28.8px | 12px | Only element in Display band (≥18px); leads panel without title-size cost |
| Pill count | Segoe UI Variable Text | 0.9375rem (15px) | 600 | 1.20 (18px) | 10.5px | 24.0px | 12px | Glanceable headline; Semibold reads bold vs 400 neighbours, 700 would fill counters at floor size; tabular stops 9→10 jitter |
| Pill timer | Cascadia Mono | 0.8125rem (13px) | 400 | 1.23 (16px) | 9.1px | 20.8px | 12px | Mono freezes width while ticking; 7-glyph `h:mm:ss` ≈55px fits 168px pill |
| Status line | Segoe UI Variable Text | 0.8125rem (13px) | 400 | 1.38 (18px) | 9.1px | 20.8px | 11px | Full-sentence secondary text; one step below titles, above meta |
| Session row title (≤2 lines) | Segoe UI Variable Text | 0.875rem (14px) | 600 | 1.36 (19px) | 9.8px | 22.4px | 12px | Microsoft body size; Semibold + 2-line ellipsis clamp = scannable rows in 352px |
| Row meta | Segoe UI Variable Small | 0.75rem (12px) | 400 | 1.33 (16px) | 8.4px | 19.2px | 11px | Microsoft caption step (12/16 Small); branch/time/token context, not primary reading |
| Elapsed (per row) | Cascadia Mono | 0.75rem (12px) | 400 | 1.33 (16px) | 8.4px | 19.2px | 11px | Mono column, right-aligned, `min-width:7ch` reserves `h:mm:ss` width; no per-second crawl |
| Composer text | Segoe UI Variable Text | 0.875rem (14px) | 400 | 1.43 (20px) | 9.8px | 22.4px | 12px | Microsoft body 14/20 exactly; typing/multi-line comfort |
| Composer hint | Segoe UI Variable Small | 0.75rem (12px) | 400 | 1.33 (16px) | 8.4px | 19.2px | 11px | Demoted by colour + Small, never italic (legibility) |
| Control labels (+ values) | Segoe UI Variable Small (values: Mono/tabular) | 0.75rem (12px) | 400 | 1.33 (16px) | 8.4px | 19.2px | 11px | Caption step matches meta system; mono value (`70%`) aligns beside label |
| Buttons | Segoe UI Variable Text | 0.8125rem (13px) | 600 | 1.23 (16px) | 9.1px | 20.8px | 11px | Semibold label in 28–32px control; primary/secondary differ by fill, not size |

Summary:

1. Use only Windows-11 system fonts: Variable Text as the workhorse, Small ≤12px, Display only for the 18px wordmark, Cascadia Mono for ticking timers and elapsed columns — with "Segoe UI Variable", Segoe UI, `system-ui`, and Consolas as ordered fallbacks.
2. Keep five nominal sizes (12/13/14/15/18px) and two weights (400/600); hierarchy comes from weight, family, colour, and space, not a sprawling ramp.
3. Pure rem scaling fails Microsoft's 12px/14px legibility floor at 70% (it would need 17.1px/20px nominal), so floor every token with `clamp()` — 12px for primary text, 11px for secondary, never below.
4. Sentence case everywhere, `letter-spacing: 0`: tracked capitals destroy word shape, waste scarce width in a 168/352px layout, and read as a marketing template against native Windows UI.
5. Timers are zero-padded `mm:ss` below 1h and `h:mm:ss` above, whole seconds only, in mono or `tabular-nums lining-nums` with width reserved for the widest form; token counts use compact `4.2k` formatting, tabular in columns.
6. At 160% the type only fits if pill/panel boxes scale with `rem` (or the window grows); with fixed-px boxes, cap just the two pill tokens so the stacked 66px pill never overflows.
