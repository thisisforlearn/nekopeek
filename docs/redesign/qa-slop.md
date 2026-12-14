# QA slop audit — Forest Ink vs Hallmark floor + dir-3 §9

Scope (read-only audit; this file is the only output): `D:\mes\docs\redesign\dir-3-forest-ink.md`
(§9 lines 620–673 and the sections it incorporates), `D:\mes\index.html`,
`D:\mes\src\main.ts`, `D:\mes\src\styles.css`, `D:\mes\src\styles\{tokens,pill,panel,composer,cat}.css`,
`D:\mes\src\cat-v2.svg`. Every claim below is from grep/read evidence quoted as `file:line`.

Verdicts: **PASS** = gate met. **FAIL** = gate violated (concrete fix given).
**WAIVED** = strict gate violated but a documented, defensible exception applies here.

Headline: the UI chrome is disciplined (no gradients, no `·`/`•`, no `transition:all`,
universal focus ring, reduced-motion everywhere). The failures are concentrated in
(1) literal colours outside `:root` — systematically in `cat.css`, (2) font-dependent
snap glyphs, and (3) a few §9 string/geometry deviations (em dashes in toasts, cat
stroke widths, Send dual-ring).

---

## 1. Colours/fonts only via `:root` tokens — **FAIL** (strict)

`:root` itself is clean and complete (`tokens.css:8-72`, incl. `--font-ui`/`--font-mono`
at `tokens.css:68-69`). `styles.css:1-8` is imports only; `main.ts`, `index.html`, and
`cat-v2.svg` contain **zero** hex/rgb/hsl literals and zero inline `style=` (grep:
`#[0-9A-Fa-f]{3,8}|rgba?\(|hsl\(|font-family|style=` → no matches in all three;
`cat-v2.svg` paints purely by class).

Every literal **outside** `tokens.css :root` (31 lines):

| Where | Evidence | Notes |
| --- | --- | --- |
| Scrollbar thumb (tokens.css, after `:root`) | `tokens.css:157` `scrollbar-color: rgba(217,207,180,0.35)`, `:162` same, `:166` `rgba(217,207,180,0.55)` | Self-declared exception, `tokens.css:1-5` and `:150-154`. Still a literal. |
| Progress track | `panel.css:99` `background: rgba(242,235,217,.12)` | Value is spec-mandated (`dir-3…md:359`), never tokenized. |
| Idle status dot | `panel.css:252` `background: #7E8F7A` | Spec-mandated (`dir-3…md:394,410`), absent from the §1 token table. |
| Running-dot halo | `panel.css:258` `box-shadow: 0 0 0 3px rgba(183,217,154,.18)` | Spec-mandated (`dir-3…md:393`), not tokenized. |
| Cat paints | `cat.css:16,17,24,25,32,33,38,41,42,48,52,56,64,72,85,147,148,151,152,154,156,157,159,162,163` (25 lines, 12 distinct values: `#E9DFC0 #26331F #DFA08F #E3B7A6 #B65F4C #7D8F52 #B7D99A #B7BCA9 #44523F #C3C7B4 #8A9584 #8B957E`) | See judgement below. |
| Cat “z” font | `cat.css:82` `font-family: "Segoe Print", "Bradley Hand", cursive` (+ `:83 font-style: italic`) | Literal font stack outside `:root`; also breaks the §3 stack and “no italic anywhere” (`dir-3…md:210-222`). |

**Judgement on `cat.css`:** the paints are *value*-faithful to the §6 colourway table
(`dir-3…md:484-511` — fur `#E9DFC0`, outline `#26331F`, moss `#7D8F52`, offline
`#B7BCA9`/`#44523F`, etc. all match), and they are organized by semantic class.
But they are **not tokenized**: not one is a custom property in `:root`, so recolouring
means hunting 25 lines, and `cat.css:85` even re-literals `--sage`'s value `#B7D99A`
instead of `var(--sage)`. That fails the stated “ONLY via `:root`” gate. It would
become **WAIVED** only if the team explicitly grants a “cat paint is its own token
layer” exception — as shipped, no such waiver is written down (the only written
exception is the scrollbar, `tokens.css:2-5`, scoped to that file).

Concrete fix (one pass, no visual change):
1. Add to `:root` in `tokens.css`: `--scrollbar-thumb`, `--scrollbar-thumb-hover`,
   `--progress-track`, `--dot-idle`, `--sage-halo`, and cat tokens
   `--cat-fur --cat-outline --cat-inner --cat-pad --cat-nose --cat-stripe
   --cat-offline-fur --cat-offline-line --cat-offline-inner --cat-offline-muted
   --cat-offline-stripe` (values exactly as at the lines above); delete the
   `tokens.css:1-5` exception comment once true everywhere.
2. Replace every literal above with its `var(...)`; use `var(--sage)` at `cat.css:85`.
3. Either tokenize the z font as `--font-z` in `:root` (written waiver) or — better,
   for §3 compliance — set `.z` to `var(--font-ui)` and drop `font-style: italic`
   (`cat.css:82-83`).

## 2. No gradients anywhere — **PASS**

Grep `gradient` across `src/styles/` returns only two comments (`pill.css:6`,
`cat.css:3` — “No gradients”). No `linear-gradient`/`radial-gradient`/`conic-gradient`
function exists in any CSS, in `main.ts`, `index.html`, or `cat-v2.svg`. Surfaces are
flat fills + the inset-light pair (`tokens.css:57-59`); `backdrop-filter: blur(8px)`
(`pill.css:20`, `panel.css:14`) is not a gradient. Matches `dir-3…md:124-128, 646-647`.

## 3. No `·` / `•` separators in visible UI — **PASS** (but see em-dash sub-failure)

Grep `·|•` over all of `src/` and `index.html`: **zero matches** — none in visible
strings, none in comments either (so the “comments excluded” list for these two glyphs
is empty). The §3.1 joins are implemented verbatim:

- row meta: `main.ts:351` `.join(" / ")`, then `:352` `.join(", ")`;
- panel status: `main.ts:596-598` `` `${ver}, ${running} running, ${snap.sessions.length} total.` `` (+ permission clause);
- aria meta: `main.ts:359` comma join; mood labels full-stop sentences `main.ts:315-321`;
- hints: `index.html:44` “Enter sends. Shift+Enter adds a line. Esc collapses.”,
  `index.html:69` full-stop hint; composer target `main.ts:491` `` `To: ${s.title}` ``
  (the old `→` prefix is gone; grep `→|⏱` in `main.ts`/`index.html` → no matches);
- pill offline: `main.ts:501-502` “Offline” / “Not found”, bare-digit timer `main.ts:533-534`.

**Sub-failure (§9 Don’t #3, `dir-3…md:270-272, 651` — no em dashes in visible strings):**
`main.ts:814` and `main.ts:829` show toasts containing `—`:
“Click-through turns on in 5s — uncheck or press Esc to cancel…”.
Fix: replace ` — ` with `. ` in both strings. (Em/en dashes inside *comments* —
`main.ts:78, 91, 129, 130, 167, 340, 578` — are code comments and out of scope.
Typographic apostrophes at `main.ts:440, 442` and ellipsis at `main.ts:658` are fine.)

## 4. No `transition:all`; no animating width/height/top/left — **PASS**

Grep `transition:\s*all` → zero. Every transition names its properties, all
colour-only: `tokens.css:108-110` (button: background/border/color),
`pill.css:99-102` (expand, same three), `panel.css:83` (header buttons),
`panel.css:155` (session rows), `composer.css:85` (interrupt),
`composer.css:111` (send), `composer.css:194-195` (snap buttons).

All 11 `@keyframes` animate **transform/opacity only**: `slide` (`panel.css:117-120`,
translateX), `badgepop` (`pill.css:143-146`, scale), `toast-in` (`composer.css:237-247`,
opacity+translateY), and the 8 cat keyframes (`cat.css:219-254`: breath/breathFast
scale, happyBounce translateY+scale, blink scaleY, earTwitch/tailSway rotate,
pawKnead translateY+rotate, zzzFloat opacity+translateY+scale). No keyframe block
contains `width/height/top/left`. (The `width: 100%` at `panel.css:125` is a *static*
reduced-motion fallback assignment, not an animation — not a violation.)
Matches `dir-3…md:537, 666-668`. Nit: `panel.css:83,155` use bare `ease` instead of
`var(--ease-out)` — inconsistent, not a gate failure.

## 5. No emoji icons; unicode-glyph font-dependence — **FAIL** (snap set only)

No emoji anywhere (no pictographs in `index.html`/`main.ts`; the only non-ASCII in
`main.ts` is `’`/`…`/`—`, see §3). Glyphs in use (`index.html`):

| Glyph | Where | Risk |
| --- | --- | --- |
| `‹` U+2039 / `›` U+203A | `:21`, `:33` | **Low** — core Segoe UI / Arial coverage. |
| `↻` U+21BB | `:32` | **Low–medium** — not in Segoe UI Variable Text (`tokens.css:68` stack has no Symbol face); relies on Windows per-character fallback to Segoe UI Symbol. Reliable on stock Win10/11 WebView2, but weight/baseline can shift. |
| `■` U+25A0 | `:47` (“■ Stop”) | **Low** — wide system coverage. |
| `…` U+2026 | `:17`, `:30` | **Low**. |
| `⤢ ⤒ ⤡ ⤣ ⤤` U+2922/2912/2921/2923/2924 | `:63-67` (snap radiogroup) | **HIGH** — Arrows-block corner pointers are *not* dependable in Segoe UI Variable Text; they render only via font fallback (Segoe UI Symbol or similar). If fallback is absent/thin: tofu boxes, identical for all five buttons. AT is safe (`aria-label`/`title` per button, `:63-67`) and the *checked* corner still shows via colour (`composer.css:198-202`), but a sighted user can no longer tell *which* corner each button means — the glyph is the only differentiator. |

Note the tension: dir-3 itself mandates these glyphs (`dir-3…md:245, 352-353`), so
this is a spec-vs-floor conflict, scored FAIL against the floor’s font-independence rule.

Concrete fix (pick one, in order of preference):
1. **CSS-drawn corner brackets** — replace the five glyph characters with a
   `<span class="snap-glyph tl|tc|tr|bl|br">` drawn from 1–2px borders. Zero
   font dependence, flat fills only, no image load (stays inside §9 Don’t #11).
2. **Common arrows** — `↖ ↑ ↗ ↙ ↘` (U+2196/2191/2197/2199/2198), present in
   Segoe UI/Arial on Windows; slightly less literal (“toward corner” vs “corner”)
   but `title`/`aria-label` already carry the exact meaning.
3. At minimum, add `"Segoe UI Symbol"` to `--font-ui` (`tokens.css:68`) and
   screenshot-test the radiogroup on a clean Windows/WebView2 install.
Keep `‹ › ↻ ■` as-is unless doing (1) for the whole icon set.

## 6. Every interactive element has `:focus-visible` — **PASS** (one spec deviation)

Coverage rule: `tokens.css:125-131` —
`button:focus-visible, textarea:focus-visible, input:focus-visible, [tabindex]:focus-visible`
(2px sage, offset 2). No `outline: none` anywhere (grep → zero), per `dir-3…md:578-587`.

Enumeration — static interactives in `index.html` (18) + dynamic rows:

| Element | Markup | Focus coverage |
| --- | --- | --- |
| `#pill-button` (div role=button) | `index.html:16` | `[tabindex]` global + `#pill-button:focus-visible` inward −2px `pill.css:51-54` ✓ |
| `#expand-btn` | `index.html:21` | `button` global + `pill.css:112-115` ✓ |
| `#refresh-btn`, `#collapse-btn` | `index.html:32,33` | `button` global only ✓ |
| `#empty-state` (tabindex=−1) | `index.html:39` | `[tabindex]` global + `panel.css:291-294` ✓ |
| `#message-input` textarea | `index.html:43` | `textarea` global + `composer.css:42-46` ✓ |
| `#interrupt-btn`, `#send-btn` | `index.html:47,48` | `button` global; send also `composer.css:125-128` ✓ |
| size/opacity ranges | `index.html:54,57` | `input` global ✓ |
| ontop/clickthrough/quiet checkboxes | `index.html:59-61` | `input` global ✓ |
| 5 snap radios (buttons) | `index.html:63-67` | `button` global ✓ |
| Session rows (dynamic `<button class="session-item">`) | built `main.ts:390-394` | `button` global + `panel.css:185-199` (incl. selected variant) ✓ |

Deviation (not a coverage hole): §8 requires Send to have a **dual ring** — sage
offset-2 outline *plus* `box-shadow: inset 0 0 0 2px var(--sage-ink)`
(`dir-3…md:604-607`). Shipped: `composer.css:125-128` is a single
`2px solid var(--paper)` outline, no inset shadow. Paper-on-panel contrast is high,
so focus still reads, but it is not the spec’d treatment.
Fix: add the inset sage-ink shadow (keep or replace the paper outline per spec).
Minor: textarea offset is 2px (`composer.css:44`) vs spec’d 1px (`dir-3…md:602`) —
more visible, harmless.

## 7. Reduced-motion fallback for every animation — **PASS**

A global kill exists: `tokens.css:171-175` — under `prefers-reduced-motion: reduce`,
`* { animation: none !important; transition: none !important; }`. On top of it, each
named animation has its own explicit fallback with a still-readable state:

| Animation | Definition | Reduced-motion fallback |
| --- | --- | --- |
| Cat (8 keyframes) | `cat.css:170-198` assignments, `@keyframes` `cat.css:219-254` | `cat.css:257-261`: `.cat-host * { animation: none !important }` + idle static “z” (`opacity: 0.8`, `:260`). Static poses survive (transforms, `cat.css:134-142`), so states stay distinguishable. Worried freeze (`cat.css:201-207`) and offline kill-switch (`cat.css:210-216`) also intact. |
| Progress `slide` | `panel.css:114`, `117-120` | `panel.css:122-127`: `animation: none !important; width: 100%` (full still sage bar while `.working`). |
| Toast `toast-in` | `composer.css:230`, `237-247` | `composer.css:249-253`: `animation: none`. |
| Badge `badgepop` | `pill.css:137`, `143-146` | `pill.css:147-151`: `animation: none`. |

Press transforms are additionally gated behind `no-preference`
(`panel.css:201-205`, `composer.css:130-134`), per `dir-3…md:540-541, 637-638`.

One intentional-looking deviation: the spec block (`dir-3…md:562-565`) also sets
`.progress { visibility: visible }` under reduce; shipped code keeps the
reserved-slot behaviour (`panel.css:101,104-106` — visible only while `.working`,
toggled `main.ts:571,626`). During refresh the user still gets a full static bar,
so the *information* survives without motion; an always-visible bar would be noise.
Scored PASS/WAIVED-by-design — worth a one-line comment in `panel.css` saying so.
(Nit: global kill uses `*`, spec wrote `*, *::before, *::after` — no pseudo-element
animations exist, so no behavioural difference.)

## 8. Sentence-case labels; no tracked capitals — **PASS**

Grep `letter-spacing|text-transform` over `src/styles/` → **zero matches**: no
tracking, no uppercase transforms anywhere (satisfies `dir-3…md:248-251`).
Labels are sentence case throughout: “Size” `index.html:53`, “Opacity” `:56`,
“On top” `:59`, “Click-through” `:60`, “Cat only” `:61`, “Send” `:48`, “■ Stop” `:47`,
hints `:44,69`, snap titles `:63-67`; dynamic strings “To: …” `main.ts:491`,
“Offline”/“Not found” `:501-502`, mood sentences `:315-321`. “nekopeek” lowercase
wordmark (`index.html:29`) is the spec’d exception (`dir-3…md:232, 276`).

Exceptions/nits (not gate failures): the cat “z” is italic hand-type
(`cat.css:82-83`) — contradicts “No italic anywhere” (`dir-3…md:221-222`) but it is
decoration inside the SVG, not a label; see §1 fix. Transient “connecting…”
(`index.html:30`) is lowercase placeholder text replaced on first refresh.
Several type sizes use `clamp(11px, 0.75rem, 12px)` (`panel.css:58,235,241`,
`composer.css:50,70,146,207`) — at the 70% Size floor these render at 11px,
under §9 Do #5’s 12px minimum (`dir-3…md:633`). Minor; raise the clamp floor to
12px if the minimum is meant to be absolute at every scale.

## 9. Decorative status dots — **PASS** (justified redundancy)

`.dot` (`panel.css:247-259`): 8px circle, idle `#7E8F7A`, running
`var(--sage)` + halo. It is explicitly redundant, exactly as §5.3/§9 Don’t #8 require
(`dir-3…md:392-397, 660-662`):

- DOM: dot is `aria-hidden="true"` (`main.ts:401-403`) and class-toggled
  (`main.ts:370`) — decoration only, never the AT channel.
- Words in the same row: right-hand mono column shows live elapsed when running
  (`main.ts:378-380`, `[data-since]` styling `panel.css:274-277`) and
  “`<tokens> out`” when idle (`main.ts:382-383`).
- AT: `rowAriaLabel` (`main.ts:355-360`) spells “running/idle … elapsed … /
  … output tokens” in full; selection additionally has `aria-current`
  (`main.ts:364`) + the sage left bar (`panel.css:172`).

So the dot is a glanceable supplement backed by elapsed-vs-tokens text and aria —
keep. (Its `#7E8F7A`/halo literals are already counted under §1.)

## 10. `overflow: hidden` on html/body — **WAIVED** (justified here)

`tokens.css:77-83`: `html, body { overflow: hidden }` with the reasoning in situ
(“a fixed-size widget window, not a page”). The justification holds: this is a
Tauri widget whose window is resized to exact content size
(`main.ts:69-72` pill 168×66 / panel 352×500; `resizeWindow` `main.ts:160-165`;
root-font scaling `main.ts:116-125`), there is no page scroll to offer, and the
one scrollable region (session list, `panel.css:140 overflow-y: auto`) keeps its
own scrollport inside `#panel`’s clipping (`panel.css:16`). The Hallmark
“don’t hide overflow on html/body” rule targets documents; applying scrollbars
here would corrupt the fixed widget geometry.

Conditions on the waiver: it lapses if the window ever becomes user-resizable or
the UI becomes a normal web page — then remove `tokens.css:83` (and re-audit
`panel.css:16`). The `.sr-only` overflow (`tokens.css:93`) is the standard
visually-hidden pattern and is not part of this exception.

---

## Bonus §9 findings (beyond the 10 gates)

- **FAIL — cat stroke widths vs §6/§9 Don’t #7:** spec requires fur outline **2.8**
  and face line **2.4** (`dir-3…md:496-500, 658-659`); shipped `cat.css:18,26` = 2.4
  and `cat.css:57` = 2.3. Whisker opacity 0.5 (`cat.css:67`) vs spec’d 0.45
  (`dir-3…md:494`). Fix the three numbers; at 40px pill size this is the
  hairline-vs-contour difference the spec calls out.
- **PASS — clay discipline (§9 Don’t #12):** `--clay` used only for badge fill
  (`pill.css:127`), error-toast border (`composer.css:234`), and Stop-hover
  danger (`composer.css:89-90`). No decorative use.
- **PASS — disabled opacity (§9 Don’t #6):** no `opacity` fade on disabled
  controls (`tokens.css:117-121`, `composer.css:28,39` force placeholder
  `opacity: 1`); remaining `opacity` uses are cat decoration/animation
  (`cat.css:49,67,86,251-253`) and toast entry.
- **PASS — no purple/blue, no third text tone, no webfonts/images** (§9 Don’t
  #2, #4, #11): palette grep shows only forest/paper/sage/clay/cat literals;
  text tones are `--paper`/`--paper-dim` only; stacks are system faces
  (`tokens.css:68-69`) apart from the cat “z” (§1). `cat-v2.svg` has no fills,
  gradients, or external refs.

## Summary table

| # | Gate | Verdict | Evidence (short) | Fix owner action |
| --- | --- | --- | --- | --- |
| 1 | Colours/fonts only via `:root` | **FAIL** | 31 literal lines outside `:root`: `tokens.css:157,162,166`; `panel.css:99,252,258`; `cat.css:16-163` (25 lines); font literal `cat.css:82` | Add the listed tokens to `:root`; `var()` everywhere; tokenize or drop Segoe Print |
| 2 | No gradients | **PASS** | `gradient` grep = 2 comments only (`pill.css:6`, `cat.css:3`) | — |
| 3 | No `·`/`•` in visible UI | **PASS** | Zero matches in `src/`+`index.html`; joins `main.ts:351-352,596-598` | — (but fix em dashes `main.ts:814,829` per §9) |
| 4 | No `transition:all`; no layout animation | **PASS** | 7 named transitions; 11 keyframes all transform/opacity (`panel.css:117`, `pill.css:143`, `composer.css:237`, `cat.css:219-254`) | — |
| 5 | No emoji; glyph font-independence | **FAIL** | No emoji; `⤢⤒⤡⤣⤤` `index.html:63-67` depend on Symbol fallback; `‹›↻■` low risk | CSS-drawn snap corners, or `↖↑↗↙↘`, or add Segoe UI Symbol + test |
| 6 | `:focus-visible` on every interactive | **PASS** | Global `tokens.css:125-131` + specifics; 18 static + dynamic rows all covered; no `outline:none` | Add Send inset dual-ring per §8 (`composer.css:125-128`) |
| 7 | Reduced-motion fallbacks | **PASS** | Global kill `tokens.css:171-175`; per-animation: `cat.css:257-261`, `panel.css:122-127`, `composer.css:249-253`, `pill.css:147-151` | Document progress-visibility deviation |
| 8 | Sentence case, no tracked capitals | **PASS** | `letter-spacing`/`text-transform` grep = 0; labels `index.html:44-69` | Optional: raise 11px clamp floors to 12px |
| 9 | Status dots justified | **PASS** | `panel.css:247-259` + `aria-hidden` `main.ts:403` + elapsed/tokens `main.ts:378-383` + aria `main.ts:355-360` | — (literals tracked in #1) |
| 10 | `overflow:hidden` html/body | **WAIVED** | `tokens.css:83` in fixed-size Tauri window (`main.ts:69-72,160-165`); inner list scrolls (`panel.css:140`) | Waiver lapses if window becomes resizable/page |
| B1 | §9 em-dash ban (visible strings) | **FAIL** | `main.ts:814,829` toast `—` | Replace ` — ` with `. ` |
| B2 | §9 cat stroke widths | **FAIL** | `cat.css:18,26` 2.4 (spec 2.8); `cat.css:57` 2.3 (spec 2.4) | Bump to 2.8 / 2.4 (and whisker opacity 0.45) |

Bottom line: ship-blocking items are #1 (tokenize — mechanical), #5 (snap glyphs —
small), and B1/B2 (one-line string/number fixes). Everything else passes outright;
#10 is a legitimate, documented waiver for a fixed widget window.
