# QA — Forest Ink contrast verification (independent recomputation)

Scope: `D:\mes\src\styles\tokens.css`, `pill.css`, `panel.css`, `composer.css`,
`cat.css`, checked against the claimed ratios/method in
`dir-3-forest-ink.md` §2 (lines 145–204). One read-only check outside the
stylesheets was needed to validate the worst case (`src/main.ts:127-132`).

Method (script: `C:\Users\rajee\AppData\Local\Temp\opencode\qa-contrast.mjs`,
run with node; tokens parsed by regex from `tokens.css`, never hard-coded):

- WCAG relative luminance `L = 0.2126R + 0.7152G + 0.0722B` over linearised
  sRGB (`s/12.92` below 0.03928, else `((s+0.055)/1.055)^2.4`); ratio
  `(L1+0.05)/(L2+0.05)`, exactly as dir-3 §2 (lines 147–149) specifies.
- Translucency composited per channel `C = α·C_base + (1−α)·C_behind`,
  rounded to integer sRGB (dir-3's stated rounding; reproduced its `#455048`
  exactly). Panel base RGB read from `tokens.css:33` =
  `rgba(16,30,20,var(--panel-alpha))`.
- `--sunken` is not a hex in `tokens.css`; it aliases `--forest-950`
  (`tokens.css:42`), resolved in the script.
- Parsed token hexes from `tokens.css` and verified equal to dir-3 §1:
  `--forest-950 #0B1710, --forest-900 #101E14, --forest-850 #16271B,
  --forest-raised #182D1F, --forest-raised-2 #1E3826,
  --surface-selected #2B3C29, --paper #F2EBD9, --paper-dim #D9CFB4,
  --paper-on-clay #FFF8EC, --sage #B7D99A, --sage-bright #CDE6AC,
  --sage-ink #0F1F13, --clay #B84A38, --clay-text #F5BCA8`.
- Direct mapping confirmed in code: `main.ts:130-132` sets
  `--panel-alpha = opacity` (slider 78–100 → α 0.78–1.0), so the §2
  worst case (α 0.78) is the real floor, not a hypothetical.

Composited panel conditions used below (α over pure white / pure black;
α 1.0 is the solid `#101E14` under either):

| Condition | Hex | Condition | Hex |
| --- | --- | --- | --- |
| α 1.00 | `#101E14` | α 0.88 / black | `#0E1A12` |
| α 0.88 / white | `#2D3930` | α 0.78 / black | `#0C1710` |
| α 0.78 / white | `#455048` (69,80,72) | | |

Note the α-over-black conditions are *darker* than the solid panel
(translucency over black darkens the base), so their ratios exceed the
α 1.0 ratios — white behind the window is the only binding direction.
`backdrop-filter: blur(8px)` (`pill.css:20`, `panel.css:14`) cannot exceed
the pure-white bound.

Size classes: strict WCAG "large text" is ≥24px regular or ≥18.66px bold.
No text in the stylesheets reaches that (largest are panel name 15px/700,
`panel.css:48-49`, and pill count 14px/700, `pill.css:57-58`; badge number
11px/700, `pill.css:129-130`), so **all text is judged at 4.5**, matching
dir-3's own treatment of the badge (dir-3 line 175). Glyphs/icons, dots,
focus rings and cat artwork are judged as non-text/graphics at 3.0.
Disabled text is WCAG-exempt but is judged at dir-3's required 4.5 anyway;
it passes. This classification choice is immaterial to outcomes: no text
pair falls in the 3.0–4.5 band.

## 1. dir-3 §2 claims — verification

Every claimed ratio in the §2 table (lines 159–181) and the prose claims
(§1 line 122–123, §2 exception lines 183–185, §6 lines 486–508, §8 lines
590–592) was recomputed. **All 20 table claims reproduce to ±0.00** (two
decimals), and all prose claims within their stated rounding:

| Claim (dir-3 §2) | Claimed | Recomputed | |
| --- | --- | --- | --- |
| paper / forest-900 α1.0 · α0.78W | 14.50 · 7.08 | 14.50 · 7.08 | ✓ |
| paper-dim / forest-900 α1.0 · α0.78W | 11.11 · 5.43 | 11.11 · 5.43 | ✓ |
| sage / forest-900 α1.0 · α0.78W | 11.01 · 5.37 | 11.01 · 5.37 | ✓ |
| sage-bright / forest-900 α1.0 · α0.78W | 12.74 · 6.22 | 12.74 · 6.22 | ✓ (claim-check only, see §6) |
| paper / forest-raised · paper-dim / forest-raised | 12.32 · 9.44 | 12.32 · 9.44 | ✓ |
| paper / surface-selected · paper-dim · sage | 9.92 · 7.60 · 7.53 | 9.92 · 7.60 · 7.53 | ✓ |
| paper / sunken · paper-dim / sunken | 15.43 · 11.83 | 15.43 · 11.83 | ✓ |
| clay-text / forest-900 α1.0 · α0.78W | 10.38 · 5.07 | 10.38 · 5.07 | ✓ |
| sage-ink / sage · / sage-bright | 10.94 · 12.65 | 10.94 · 12.65 | ✓ |
| paper-on-clay / clay | 4.88 | 4.88 | ✓ |
| fur / forest-900 α1.0 · α0.78W | 12.96 · 6.33 | 12.96 · 6.33 | ✓ |
| ink-on-fur · nose-on-fur · offline ink-on-fur | 10.02 · 3.34 · 4.27 | 10.02 · 3.34 · 4.27 | ✓ |
| stripe-on-fur · ink-on-inner-ear | 2.66 · 6.07 | 2.66 · 6.07 | ✓ |
| clay vs forest-900 (known exception) · clay vs α0.78W | 3.35 · ≈1.6 | 3.35 · 1.63 | ✓ |
| sage vs forest-raised (§8) · sage-tint failure (§1) | 9.35 · ≈3.9 | 9.35 · 3.94 | ✓ |

The §2 arithmetic and method are exact. (The sage-tint figure is
paper-dim against sage at 16% composited over the α0.78/white blended
panel = 3.94, confirming why `--surface-selected` is solid.)

## 2. Text pairings (required 4.5)

| Pair | Bg condition | Ratio | Req | Verdict | Used at |
| --- | --- | ---: | ---:|---|---|
| paper `#F2EBD9` | panel α1.00 `#101E14` | 14.50 | 4.5 | PASS | tokens.css:84; pill.css:21,60; panel.css:17,211 |
| paper | panel α0.88/white `#2D3930` | 10.15 | 4.5 | PASS | pill.css:16,21,60 (panel bg) |
| paper | panel α0.88/black `#0E1A12` | 15.03 | 4.5 | PASS | pill.css:16,21,60 |
| paper | panel α0.78/white `#455048` | 7.08 | 4.5 | PASS | pill.css:16,21,60 |
| paper | panel α0.78/black `#0C1710` | 15.42 | 4.5 | PASS | pill.css:16,21,60 |
| paper | forest-raised `#182D1F` | 12.32 | 4.5 | PASS | tokens.css:103+113; panel.css:159/211; pill.css:105 |
| paper | forest-raised-2 `#1E3826` | 10.71 | 4.5 | PASS | panel.css:164+211; pill.css:95+109 |
| paper | surface-selected `#2B3C29` | 9.92 | 4.5 | PASS | panel.css:170+211 |
| paper | sunken `#0B1710` | 15.43 | 4.5 | PASS | composer.css:15,17 |
| paper-dim `#D9CFB4` | panel α1.00 | 11.11 | 4.5 | PASS | pill.css:71; panel.css:61,225,237,288; composer.css:53,73,149 |
| paper-dim | panel α0.88/white | 7.78 | 4.5 | PASS | pill.css:71; panel.css:237 |
| paper-dim | panel α0.88/black | 11.52 | 4.5 | PASS | pill.css:71; panel.css:237 |
| paper-dim | panel α0.78/white | 5.43 | 4.5 | PASS | pill.css:71; panel.css:237 (worst case) |
| paper-dim | panel α0.78/black | 11.81 | 4.5 | PASS | pill.css:71; panel.css:237 |
| paper-dim | forest-raised | 9.44 | 4.5 | PASS | panel.css:159+237; composer.css:119-121 |
| paper-dim | forest-raised-2 | 8.21 | 4.5 | PASS | panel.css:164+237 |
| paper-dim | surface-selected | 7.60 | 4.5 | PASS | panel.css:170+237 |
| paper-dim | sunken | 11.83 | 4.5 | PASS | composer.css:27,34 (see placeholder rows) |
| sage `#B7D99A` (text) | panel α1.00 | 11.01 | 4.5 | PASS | cat.css:85 (.z on panel); bars panel.css:113 |
| sage (text) | panel α0.88/white | 7.71 | 4.5 | PASS | cat.css:85 |
| sage (text) | panel α0.88/black | 11.41 | 4.5 | PASS | cat.css:85 |
| sage (text) | panel α0.78/white | 5.37 | 4.5 | PASS | cat.css:85 (worst case) |
| sage (text) | panel α0.78/black | 11.70 | 4.5 | PASS | cat.css:85 |
| clay-text `#F5BCA8` | panel α1.00 | 10.38 | 4.5 | PASS | composer.css:90 (hover; bg transparent :81 over panel) |
| clay-text | panel α0.88/white | 7.27 | 4.5 | PASS | composer.css:90 |
| clay-text | panel α0.88/black | 10.76 | 4.5 | PASS | composer.css:90 |
| clay-text | panel α0.78/white | 5.07 | 4.5 | PASS | composer.css:90 (worst case) |
| clay-text | panel α0.78/black | 11.03 | 4.5 | PASS | composer.css:90 |
| sage-bright `#CDE6AC` (claim-check) | panel α1.00 | 12.74 | 4.5 | PASS | no fg use in shipped CSS; fill at composer.css:115 |
| sage-bright (claim-check) | panel α0.78/white | 6.22 | 4.5 | PASS | no fg use; composer.css:115 |
| sage-ink `#0F1F13` | sage `#B7D99A` | 10.94 | 4.5 | PASS | composer.css:104+106; tokens.css:146-147 |
| sage-ink | sage-bright `#CDE6AC` | 12.65 | 4.5 | PASS | composer.css:115+106 |
| paper-on-clay `#FFF8EC` | clay `#B84A38` | 4.88 | 4.5 | PASS | pill.css:127-128 (11px/700 :129-130) |
| paper | forest-850 `#16271B` (toast) | 13.18 | 4.5 | PASS | composer.css:221+229 |
| placeholder paper-dim | sunken | 11.83 | 4.5 | PASS | composer.css:26-28 |
| disabled textarea paper-dim | sunken | 11.83 | 4.5* | PASS | composer.css:31-35 |
| disabled Send paper-dim | forest-raised | 9.44 | 4.5* | PASS | composer.css:118-121 |
| disabled button paper-dim | panel α0.78/white | 5.43 | 4.5* | PASS | tokens.css:117-120; composer.css:93-96 |
| disabled button paper-dim | panel α1.00 | 11.11 | 4.5* | PASS | tokens.css:117-120 |

\* disabled: WCAG-exempt; judged at dir-3's stricter 4.5 rule and passes.
No shipped UI text is set in `--sage` on the panel: the actual sage-on-panel
uses are the cat "z" fill (`cat.css:85`, decorative), progress span
(`panel.css:113`), running dot (`panel.css:257`), accent-colour
(`tokens.css:138,142`; `composer.css:163,171`) and the focus ring. The only
sage-as-colour text/glyph is the checked snap glyph on
`--surface-selected` (`composer.css:201`, 7.53 — passes 4.5 too, Table 3).

Thinnest text pass: badge number **4.88** (margin +0.38 over 4.5).

## 3. Focus rings and sage glyphs/dots (required 3.0, non-text)

| Pair | Bg condition | Ratio | Req | Verdict | Used at |
| --- | --- | ---: | ---:|---|---|
| focus ring sage | panel α1.00 | 11.01 | 3.0 | PASS | tokens.css:129; pill.css:52,113; panel.css:188,292; composer.css:43 |
| focus ring sage | panel α0.88/white | 7.71 | 3.0 | PASS | tokens.css:129 |
| focus ring sage | panel α0.88/black | 11.41 | 3.0 | PASS | tokens.css:129 |
| focus ring sage | panel α0.78/white | 5.37 | 3.0 | PASS | tokens.css:129 (worst case) |
| focus ring sage | panel α0.78/black | 11.70 | 3.0 | PASS | tokens.css:129 |
| focus ring sage | forest-raised | 9.35 | 3.0 | PASS | panel.css:185-189 (focused row adjacency) |
| focus ring sage | forest-raised-2 | 8.13 | 3.0 | PASS | panel.css:163-166 adjacency |
| focus ring sage | surface-selected | 7.53 | 3.0 | PASS | panel.css:193-198 |
| focus ring sage | sunken | 11.72 | 3.0 | PASS | composer.css:42-46 (ring itself lands on panel) |
| ACTUAL Send ring paper `#F2EBD9` | panel α1.00 | 14.50 | 3.0 | PASS | composer.css:125-128 (offset +2, outside) |
| ACTUAL Send ring paper | panel α0.78/white | 7.08 | 3.0 | PASS | composer.css:125-128 (worst case) |
| ACTUAL Send ring paper | panel α0.78/black | 15.42 | 3.0 | PASS | composer.css:125-128 |
| sage glyph/dot/bar | forest-raised | 9.35 | 3.0 | PASS | panel.css:257 |
| sage glyph/dot/bar | forest-raised-2 | 8.13 | 3.0 | PASS | panel.css:257 |
| sage glyph/dot/bar (snap ✓) | surface-selected | 7.53 | 3.0 | PASS | composer.css:198-201; panel.css:257 |
| sage glyph/dot/bar | sunken | 11.72 | 3.0 | PASS | panel.css:257 |
| sage progress/dot | forest-900 solid | 11.01 | 3.0 | PASS | panel.css:113 |

## 4. Cat (required 3.0, graphics; decorative parts flagged as such)

| Pair | Bg condition | Ratio | Req | Verdict | Used at |
| --- | --- | ---: | ---:|---|---|
| fur `#E9DFC0` silhouette | panel α1.00 | 12.96 | 3.0 | PASS | cat.css:16,24 |
| fur silhouette | panel α0.88/white | 9.07 | 3.0 | PASS | cat.css:16 |
| fur silhouette | panel α0.78/white | 6.33 | 3.0 | PASS | cat.css:16 (worst case) |
| fur silhouette | panel α0.78/black | 13.77 | 3.0 | PASS | cat.css:16 |
| ink `#26331F` line/eye/outline | fur `#E9DFC0` | 10.02 | 3.0 | PASS | cat.css:17,52,56 |
| ink outline | inner-ear `#DFA08F` | 6.07 | 3.0 | PASS | cat.css:32-33 |
| nose `#B65F4C` | fur | 3.34 | 3.0 | PASS | cat.css:41 (thinnest cat pass) |
| stripe moss `#7D8F52` | fur | 2.66 | 3.0 | **FAIL** | cat.css:72 — decorative by design (dir-3 §6 admits) |
| pad `#E3B7A6` | fur | 1.36 | 3.0 | **FAIL** | cat.css:38 — decorative fill, outline-defined |
| inner-ear fill `#DFA08F` | fur (adjacency) | 1.65 | 3.0 | **FAIL** | cat.css:32 — decorative fill, ink outline carries it |
| cheek `#DFA08F`@60% → `#E3B9A3` | fur | 1.34 | 3.0 | **FAIL** | cat.css:47-49 — decorative blush |
| whisker ink@50% → `#888970` | fur | 2.69 | 3.0 | **FAIL** | cat.css:62-68 — decorative thin line |
| offline ink `#44523F` | offline fur `#B7BCA9` | 4.27 | 3.0 | PASS | cat.css:148,152,157,162-163 |
| offline fur silhouette | panel α1.00 | 8.85 | 3.0 | PASS | cat.css:147 |
| offline fur silhouette | panel α0.78/white | 4.32 | 3.0 | PASS | cat.css:147 (worst case) |
| offline fur silhouette | panel α0.78/black | 9.41 | 3.0 | PASS | cat.css:147 |
| offline ink outline | offline inner-ear `#C3C7B4` | 4.81 | 3.0 | PASS | cat.css:150-152 |
| offline inner-ear fill | offline fur (adjacency) | 1.13 | 3.0 | **FAIL** | cat.css:151 — decorative fill |
| offline nose/pad `#8A9584` | offline fur | 1.61 | 3.0 | **FAIL** | cat.css:154,156 — decorative fills |
| offline stripe `#8B957E` | offline fur | 1.61 | 3.0 | **FAIL** | cat.css:159 — decorative |

The cat's information-bearing linework (ink on fur 10.02, offline ink on
offline fur 4.27, outlines on inner ears 6.07/4.81, nose 3.34, silhouettes
≥4.32 at worst case) passes. Every cat FAIL is a decorative fill/stripe
whose boundary is carried by the passing ink outline; none is the only
channel for any state (dir-3 §6, cat-design contract). The "z" letters are
sage fill (`cat.css:85`) and animate opacity 0→1 (`cat.css:250-254`), so
their instantaneous ratio varies with the animation; at full opacity they
are the sage-on-panel rows in Table 2. Reduced-motion static opacity is
0.8 (`cat.css:260`); decorative supplement, state is also in words.

## 5. Supplementary non-text indicators actually used (required 3.0)

These are borders/dots/tracks whose information is redundant with text,
fill, shape, aria or keyboard access. Judged at 3.0 for completeness.

| Pair | Bg condition | Ratio | Req | Verdict | Used at |
| --- | --- | ---: | ---:|---|---|
| idle dot `#7E8F7A` | panel α1.00 | 5.01 | 3.0 | PASS | panel.css:252 |
| idle dot | panel α0.88/white | 3.51 | 3.0 | PASS | panel.css:252 |
| idle dot | panel α0.78/white | 2.44 | 3.0 | **FAIL** | panel.css:252 — worst case only |
| idle dot | panel α0.78/black | 5.32 | 3.0 | PASS | panel.css:252 |
| idle dot | forest-raised | 4.25 | 3.0 | PASS | panel.css:252 (hover row) |
| idle dot | surface-selected | 3.42 | 3.0 | PASS | panel.css:252 (selected row) |
| clay badge FILL `#B84A38` | panel α1.00 | 3.35 | 3.0 | PASS | pill.css:127 |
| clay badge FILL | panel α0.78/white | 1.63 | 3.0 | **FAIL** | pill.css:127 — dir-3 §2 known exception |
| clay border (Stop hover) | panel α1.00 | 3.35 | 3.0 | PASS | composer.css:89 |
| clay border (Stop hover) | panel α0.78/white | 1.63 | 3.0 | **FAIL** | composer.css:89 — supplementary; hover text clay-text passes (5.07) |
| clay border (toast error) | forest-850 | 3.04 | 3.0 | PASS | composer.css:233-234 (razor-thin) |
| badge separation ring forest-900 | panel α0.78/white | 2.05 | 3.0 | **FAIL** | pill.css:136 — ring vs outside; clay↔ring adjacency is 3.35 |
| scrollbar thumb paper-dim@0.35 → `#565C4C` | panel α1.00 | 2.49 | 3.0 | **FAIL** | tokens.css:157,162 — decorative |
| scrollbar thumb @0.35 → `#797C6E` | panel α0.78/white | 1.97 | 3.0 | **FAIL** | tokens.css:157,162 |
| scrollbar thumb @0.55 → `#7F7F6C` | panel α1.00 | 4.23 | 3.0 | PASS | tokens.css:166 |
| scrollbar thumb @0.55 → `#969683` | panel α0.78/white | 2.80 | 3.0 | **FAIL** | tokens.css:166 |
| progress track paper@12% → `#2B372C` | panel α1.00 | 1.38 | 3.0 | **FAIL** | panel.css:99 — decorative track; sage span passes |
| progress track @12% → `#5A6359` | panel α0.78/white | 1.35 | 3.0 | **FAIL** | panel.css:99 |

Uncounted spot-check (same method, not in the 94-row count): the 1px edge
tints against the adjacent panel are below 3:1 by design — paper@14%
(`--edge-subtle`, `tokens.css:37`) 1.47@α1.0 / 1.41@α0.78W; paper@22%
(`--edge`, `tokens.css:36`) 1.90 / 1.70; paper@38% (`--edge-strong`,
`tokens.css:38`) 3.18 / 2.42; sage@60% (`--edge-sage`, `tokens.css:39`)
4.76 / 3.01. Rows/buttons are identified by their text, glyphs, hover/
selected fills and focus rings, not by these borders alone.

## 6. Deviations found (shipped CSS vs dir-3 spec; none breaks a counted row)

1. **Send focus ring differs from §8.** Dir-3 (lines 604–607) specifies a
   sage outer outline plus an inset sage-ink shadow on Send. Shipped code
   uses a single paper outline (`composer.css:125-128`). Because the ring
   is offset +2px *outside* the button, its governing adjacent colour is
   the panel, where paper passes easily (14.50 / 7.08, Table 3). For the
   record, paper against the sage fill itself would be 1.32 (sage) /
   1.14 (sage-bright hover), but that is not the drawn adjacency (the 2px
   gap shows panel), so these two computed values are informational only
   and excluded from the counts. Spec deviation, not a contrast failure.
2. **Badge rim differs from §2's stated mitigation.** Dir-3 (lines
   188–189) describes a `1px rgba(255,248,236,0.35)` rim; shipped code
   uses a solid `1.5px var(--forest-900)` ring (`pill.css:136`). The
   immediate clay↔ring adjacency is the α1.0 value 3.35 (PASS); the
   ring↔blended-panel adjacency at α0.78/white is 2.05 (FAIL, Table 5).
   The badge number itself (4.88) and the status sentence remain the
   primary cues, as dir-3 intends.
3. **Cat stroke widths/opacity differ from §6** (no ratio impact except
   whisker composite): fur/tail stroke 2.4 not 2.8 (`cat.css:18,26`);
   face `.line` 2.3 not 2.4 (`cat.css:57`); `.line-thin` opacity 0.5 not
   45% (`cat.css:67`). The whisker FAIL (2.69) is computed at the shipped
   0.5; at dir-3's 45% it would be lower still — decorative either way.
4. **Textarea focus offset is 2px**, not §8's 1px (`composer.css:44`);
   the sage border addition (§8) is implemented (`composer.css:45`).
   Ring still lands on the panel and passes (Table 3).
5. **sage-bright as a foreground** (dir-3 §2 row) has no use in shipped
   CSS — sage-bright appears only as the Send hover fill
   (`composer.css:115`) under sage-ink text (12.65, PASS). Included in
   Table 2 as claim-check rows only.

## 7. FAIL register (every counted FAIL, with exact location)

Decorative cat artwork (8) — boundary carried by passing ink outline, or
decorative by dir-3 §6 design:

- `cat.css:72` stripe 2.66 · `cat.css:38` pad 1.36 · `cat.css:32`
  inner-ear fill adjacency 1.65 · `cat.css:47-49` cheek composite 1.34 ·
  `cat.css:62-68` whisker composite 2.69 · `cat.css:151` offline
  inner-ear fill 1.13 · `cat.css:154,156` offline nose/pad 1.61 ·
  `cat.css:159` offline stripe 1.61.

Supplementary indicators (9):

- `panel.css:252` idle dot vs panel α0.78/white **2.44** — the only
  non-decorative, non-known-exception indicator failure. Mitigated in
  code: running vs idle is also carried by the elapsed-vs-token column
  and aria-label (`panel.css:261-277`), and the dot passes at every other
  condition (α0.88/white 3.51; solid fills ≥3.42).
- `pill.css:127` clay badge fill vs blended panel **1.63** — dir-3 §2
  known exception (lines 183–191); number at 4.88 is the primary cue.
- `composer.css:89` clay Stop-hover border vs blended panel **1.63** —
  supplementary; hover text `clay-text` passes at 5.07 worst case.
- `pill.css:136` separation ring vs blended panel **2.05** (see §6.2).
- `tokens.css:157,162` scrollbar thumb @0.35: **2.49** (α1.0) / **1.97**
  (worst case); `tokens.css:166` @0.55 worst case **2.80** — decorative,
  list is keyboard-reachable (dir-3 §1 line 141).
- `panel.css:99` progress track: **1.38** (α1.0) / **1.35** (worst case)
  — decorative track; the moving sage span is the indicator (≥5.37).

## 8. Counts and worst offenders

Script computed 96 rows; 2 are informational-only (Send paper ring vs its
own fill, §6.1) and are excluded from the counted totals:

| Class | Rows | PASS | FAIL |
| --- | ---: | ---: | ---: |
| Text (4.5), incl. placeholder/disabled duplicates | 39 | 39 | 0 |
| Focus rings + sage glyph/dot solids (3.0) | 17 | 17 | 0 |
| Cat (3.0) | 20 | 12 | 8 (all decorative fills/lines) |
| Supplementary indicators (3.0) | 18 | 9 | 9 |
| **Counted total** | **94** | **77** | **17** |

Worst counted offenders (ratio, location): offline inner-ear fill 1.13
(`cat.css:151`) · cheek composite 1.34 (`cat.css:47-49`) · progress track
1.35 (`panel.css:99`) · pad 1.36 (`cat.css:38`) · offline nose/pad and
stripe 1.61 (`cat.css:154-159`) · clay badge fill / Stop border 1.63
(`pill.css:127`, `composer.css:89`) · inner-ear fill 1.65 (`cat.css:32`) ·
scrollbar @0.35 worst case 1.97 (`tokens.css:162`) · separation ring 2.05
(`pill.css:136`) · idle dot worst case 2.44 (`panel.css:252`) · stripe
2.66 (`cat.css:72`) · whisker 2.69 (`cat.css:62-68`) · scrollbar @0.55
worst case 2.80 (`tokens.css:166`).

Thinnest passes worth watching: badge number 4.88 (`pill.css:127-130`,
margin +0.38) · clay-text worst case 5.07 (`composer.css:90`) · sage text /
focus ring worst case 5.37 · paper-dim worst case 5.43 · cat nose 3.34
(`cat.css:41`) · clay toast-error border 3.04 (`composer.css:234`) ·
idle dot on selected 3.42 (`panel.css:252`).

**Verdict:** dir-3 §2's ratios and method reproduce exactly, and every
text and focus-indicator pairing actually used in `src/styles/*.css`
passes AA at its size class in all panel conditions down to α0.78 over
pure white. All 17 counted failures are decorative cat fills/lines or
supplementary indicators at the worst-case blend; the only one dir-3 did
not name is the idle dot (`panel.css:252`, 2.44 at α0.78/white), which is
redundant with the elapsed/token text and aria-label. Two spec deviations
(Send focus ring, badge rim) change the mechanism but not the pass/fail
outcome under the governing adjacencies.
