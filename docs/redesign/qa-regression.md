# Forest Ink redesign — QA regression hunt

Scope (read-only except this file): `src/main.ts`, `index.html`, `src/styles/*.css`
(tokens/pill/panel/composer/cat + `src/styles.css` aggregator), `src/cat-v2.svg`,
against `docs/audits/round2-fixes.md`, `docs/QUALITY_PLAN.md`, and the Forest Ink
spec `docs/redesign/dir-3-forest-ink.md`.

Method: every selector string in `main.ts` cross-checked against `index.html`,
the rows `main.ts` builds itself (`buildRow`, main.ts:388-414), and all five CSS
files; every class in `cat-v2.svg` cross-checked against `cat.css` in both
directions; duplicate-selector grep across the five CSS files; behavior strings
traced by reading the helpers for 0/1/N and missing-field cases; gates run.

## Gates run (§6)

| Gate | Command | Result |
|---|---|---|
| TypeScript strict | `bunx tsc --noEmit` (repo root) | **PASS** — exit 0, no output |
| Web unit tests | `bun run test` (`vitest run`) | **PASS** — 1 file, **46 tests passed**, exit 0 (`src/format.test.ts`) |

No P0 or P1 findings. Round-2 contracts verified intact after the redesign split
are noted as PASS in the checklist; the findings below are the exceptions.

## Findings

### P2

- **F-01 — Pill badge is not `aria-hidden` (spec divergence, stray SR number).**
  `index.html:20` (`#pill-badge`) has no `aria-hidden`, but dir-3 §4 requires it
  explicitly (dir-3:308: "`aria-hidden="true"`"). When `main.ts:509-510` unhides
  the badge it exposes a bare number ("2") inside `#pill`; the pill button's
  aria-label (main.ts:331-334) carries mood + running count but **not** the
  pending count, so a screen-reader user hears an unexplained digit. The count
  is duplicated properly in the panel status sentence (main.ts:598), which is
  exactly why the spec hides the badge from AT. The only `aria-hidden` in
  `index.html` is on `#pill-timer` (:18). Fix: add `aria-hidden="true"` to the
  badge div.
- **F-02 — Live-region announcement is ungrammatical for exactly 1 running.**
  `main.ts:623` always renders `` `${n} sessions running.` `` → "1 sessions
  running." (0 and N≥2 are fine). Related: the running mood label
  `main.ts:317` ("Working. Agents are running.") is plural even when the pill
  aria-label then appends "1 running." (main.ts:333). The *visual* strings are
  all grammatical for 0/1/N (see §4 below) — this is SR-only. QUALITY_PLAN A6
  territory (state announced via live region must be accurate).

### P3

- **F-03 — Cat stroke widths from dir-3 §6 did not land.** Spec (dir-3:496-500):
  fur/tail outline **2.8**, face `.line` **2.4**. Code: `cat.css:18` (`.fur`
  2.4), `cat.css:26` (`.tail-shape` 2.4), `cat.css:57` (`.line` 2.3). The
  legibility-at-40px rationale in the spec was the point of the change; code
  kept the old widths. (`.stripe` 2.6 ✓ cat.css:73; `.line-thin` 1.6 ✓ :65.)
- **F-04 — Whisker opacity drift.** dir-3:494 specifies `.line-thin` at 45%;
  `cat.css:67` is `opacity: 0.5`. Minor visual/spec drift.
- **F-05 — Focus-ring spec drift (Send dual ring, textarea offset).**
  dir-3 §8 (dir-3:604-607) requires Send to keep a sage outer ring **and** add
  `box-shadow: inset 0 0 0 2px var(--sage-ink)`. `composer.css:125-128` instead
  uses a single `--paper` outline and has no inset shadow (focus is still
  visible against the panel, so this is drift, not invisibility). Textarea:
  dir-3:602 specifies `outline-offset: 1`; `composer.css:42-46` uses offset 2
  (border sage ✓). The rest of §8 landed (global rule tokens.css:125-131, pill
  inward −2 pill.css:51-54, expand +2 pill.css:112-115).
- **F-06 — Dead/orphan HTML contract surfaces** (no matching CSS or JS-by-name):
  `.pill-text` (index.html:16 — styled only via `#pill-button`),
  `.pill-badge` *class* (index.html:20 — styled only via `#pill-badge`,
  pill.css:118), `.ghost` (index.html:47 — styled only via `#interrupt-btn`,
  composer.css:76; `.ghost` appears in CSS only inside comments),
  `.check` (index.html:59-61 — styled only via `.controls label`,
  composer.css:152), `#cat-pill` / `#cat-panel` (index.html:15,27 — JS uses the
  `.cat-host` class loop main.ts:63,324; no CSS id rules), and
  `#app[data-expanded]` (index.html:9, set at main.ts:637 — **no CSS selector
  consumes it anywhere**; visibility is driven by `hidden` toggling
  main.ts:638-639). Also `main.ts:67` re-sets `data-tauri-drag-region` on
  `.panel-head`, which already has it in markup (index.html:26) — harmless
  redundancy.
- **F-07 — Dead paint in the cat contract.** `.toe` never paints in any state:
  `cat.css:78` sets `display:none` unconditionally (intentional per round2:51
  "toe lines hidden"), which makes the offline stroke override at
  `cat.css:162` (`.toe { stroke: … }`) dead, and there is no normal-state
  stroke rule for `.toe` at all (dir-3:487 lists one). Harmless, but it is a
  CSS selector whose declaration can never be seen. Cleanup candidate.
- **F-08 — Badge `title` is unreachable.** `main.ts:511` sets
  `badgeEl.title = "N permission request(s) waiting"`, but the badge has
  `pointer-events: none` (pill.css:134, per spec) and no tabindex — hover and
  keyboard users can never surface that title. The "(s)" wording would also
  read literally to AT if it were reachable. Meaning is carried visually by
  the digit + worried cat, and in the panel by main.ts:598.
- **F-09 — Pill aria-label redundancy at 0 running.** `main.ts:333` always
  appends `` `${running} running.` ``, giving "Sleeping. No agents running.
  0 running. Activate…" when idle, and "Just finished a task. 0 running."
  when done. Grammatical but doubled; only the worried/offline forms add
  non-count information.
- **F-10 — Row aria-label empty-segment artifact.** `rowAriaLabel`
  (main.ts:359-360) always interpolates the meta segment. When agent, model,
  and directory are all empty, `metaString` (main.ts:350-353) returns `""`
  (both `.filter(Boolean)` stages) and the label becomes
  `"Title. idle. . 4.2k output tokens."` — a double full stop. Same shape if
  a backend ever sends an empty title. The visual row is fine (dot + tokens,
  fixed min-height panel.css:148); only the aria string degrades. Note the
  visual-vs-aria separator difference (`agent / model, dir` vs
  `agent, model, dir`) is **spec-intended** (dir-3:262 vs dir-3:267), not a
  bug.
- **F-11 — Running row with no timestamps falls back to the idle presentation.**
  `sessionSince` (main.ts:301-303) returns null when both `busy_ms` and
  `created_ms` are null, so a *running* row shows "N out" tokens
  (main.ts:382-383), its aria detail says "… output tokens" (main.ts:358),
  and the pill timer stays empty (main.ts:533-534) — while the dot still
  shows running (panel.css:256-259) and aria still says "running". State is
  therefore not colour-alone, but the elapsed column contradicts the dot.
  Edge case only (needs a running session with no busy/created stamps).
- **F-12 — Size slider scales the pill but not panel text.** `applyScale`
  (main.ts:117) scales the root font-size, and `pill.css` is rem-based, so the
  pill scales; `panel.css`/`composer.css` are px-based (rows, header,
  composer, controls), so at 160% the window grows (main.ts:163-164) but panel
  type stays put and the session list absorbs the slack. The intermediate
  `clamp(11px, 0.75rem, 12px)` sizes (panel.css:58,235,241; composer.css:50,
  70,146,207) are pinned to 11–12px at both extremes. No breakage — layout
  holds via the flex list — but "Size" does not mean the same thing in the
  two views.
- **F-13 — Panel status can truncate the pending clause.** The status is a
  single nowrap ellipsis line (panel.css:62-64) in a ~212px title block.
  When the version doesn't start with a digit, main.ts:592-595 falls back to
  the endpoint URL, e.g. "http://127.0.0.1:28894, 3 running, 12 total. 2
  waiting…" — the pending clause (the part that matters) is what gets cut
  visually. Real Tauri versions are numeric (`vX.Y`), so this needs the
  fallback path; badge + worried cat still cover it collapsed.
- **F-14 — Redundant cascade layers (harmless, maintenance noise).**
  (a) `#pill-badge[hidden]` (pill.css:140-142) duplicates the global
  `[hidden]` (tokens.css:97) — same value; the global rule is the load-bearing
  one (it also saves `#toast`, `#panel`, `#empty-state`, whose classes set no
  `display`). (b) `.cat-host .cat-svg, .cat-svg` (cat.css:7-8) — second
  sub-selector subsumes the first. (c) Reduced-motion blocks in pill.css:147,
  panel.css:122, composer.css:249, cat.css:257 mostly re-state tokens.css:171
  (`* { animation:none !important; transition:none !important }`); only
  panel.css:125 (`width:100%` on the progress span) and cat.css:260 (static
  "z" opacity) add anything. (d) Tokens `--dur-press` / `--dur-toast`
  (tokens.css:64-65) are defined but never used — durations are literals
  (pill.css:99,137; composer.css:85,111,230). (e) `.fur` and `.tail-shape`
  blocks (cat.css:15-29) are byte-identical declarations for disjoint elements.
- **F-15 — Spec/comment drift.** `tokens.css:150-154` says the scrollbar
  properties are "mirrored in the panel file"; panel.css:3 says the scrollbar
  lives in tokens.css. Only tokens.css:155-167 defines it (panel.css:131-141
  defines layout for the same selector — disjoint properties, they merge).
  `styles.css:1-3` claims cat.css goes last "so its state rules win over host
  sizing where they overlap" — cat.css defines no host sizing at all, so the
  claimed overlap doesn't exist. `format.test.ts:177` says "45 cases … 19
  moodFor"; the file actually contains 46 cases (13+13+20), matching the
  runner.
- **F-16 — Pre-existing QUALITY_PLAN tensions (not redesign-caused, for the
  record).** `setInterval(tickTimers, 500)` (main.ts:884) and the 1000ms
  click-through countdown (main.ts:815) are both <2000ms, which the §5/R3
  grep gate ("every interval ≥ 2000") would flag — but both are UI timers
  with guarded writes, not pollers; the actual polls are 3s/8s
  (main.ts:877). Badge text is 11px (pill.css:129, per dir-3) vs QUALITY_PLAN
  A8 "smallest UI text ≥ 12px at 100%" — the spec and the plan disagree;
  code follows dir-3. Also `.session-meta-left-text` ellipsis relies on the
  *parent* span (`.session-meta > span:first-child`, panel.css:229-238)
  carrying `overflow/nowrap/ellipsis` while the inner span
  (panel.css:240-244) is a plain inline that merely re-states the parent's
  font rules — it works, but the truncation owner is indirect and easy to
  break; the left span itself is created classless (main.ts:400).

## 1. ID/class contract — main.ts vs index.html/CSS

All 26 literal `#id` lookups in `main.ts` exist in `index.html`:
`#pill, #panel, #app, #pill-count, #pill-timer, #pill-badge, #panel-status,
#session-list, #empty-state, #live-region, #progress, #toast, #message-input,
#send-btn, #interrupt-btn, #composer-target, #size-range, #opacity-range,
#ontop-check, #clickthrough-check, #quiet-check, #pill-button, #expand-btn,
#collapse-btn, #refresh-btn, #composer` (main.ts:41-60,329,337,640-641,717-720
— `index.html:9-73`). The `$()` helper (main.ts:35-39) throws if any is missing,
so a rename would fail loud at startup, not silently.

Class/attribute hooks used by `main.ts`:

- `.cat-host` (main.ts:63,324) — both hosts in HTML (index.html:15,27); SVG
  injected into both (main.ts:64). **Sizing owner:** `.cat-host` 2.5rem in
  pill.css:34-39 (pill instance), `.cat-host.small` 2.25rem in
  panel.css:36-40 (panel header). The panel host wins by specificity
  (0,2,0 > 0,1,0) *and* by import order (panel.css after pill.css) — double
  protection. cat.css sets no host size (only `.cat-svg { width/height:100% }`,
  cat.css:7-13). `pointer-events:none` (pill.css:38) applies to both hosts
  because the selector is the bare class — correct for the header drag too.
- `.session-title` (main.ts:367) — created main.ts:396-397, styled
  panel.css:207-216 ✓. `.dot` (main.ts:369) — created :401-403 (`aria-hidden`
  set once at build and preserved, since `fillRow` only rewrites `className`
  at :370), styled panel.css:247-259 incl. `.dot.running` ✓.
  `.session-meta-left-text` (main.ts:371) — created :404-405, styled
  panel.css:240-244 ✓ (see F-16 for the indirect-truncation caveat).
  `.elapsed` (main.ts:375) — created :407-408, styled panel.css:261-277 ✓.
- `[data-since]` (main.ts:379,382,535) — `fillRow` sets `dataset.since` only
  for running rows with a timestamp and **deletes** it otherwise, so the
  `[data-since]` paint rule (panel.css:274-277: paper, 600) and the idle
  tokens presentation stay in sync; `tickTimers` (main.ts:535-540) is the only
  other consumer and guards non-finite values. ✓
- `.session-item` / `[data-session-id]` (main.ts:425,451,464,476,734) —
  created as `dataset.sessionId` (main.ts:393), which serialises to
  `data-session-id`; the focus-restore lookup uses `CSS.escape` ✓. Styled
  panel.css:143-205 including `[aria-current="true"]` selected states ✓.
- `[data-snap]` (main.ts:840,851) — five buttons index.html:63-67; checked
  paint via `button[aria-checked="true"]` composer.css:198-202 ✓.
- `.working` on `#progress` (main.ts:571,626) — panel.css:104-106
  (visibility-driven, no `hidden` attr, per round2 N-13) ✓. `.error` on
  `#toast` (main.ts:344) — composer.css:233-235 ✓.
- `#pill-badge[hidden]` display vs grid — **correct**: `#pill-badge` is
  `display:grid` (pill.css:132), which would beat the UA `[hidden]` rule, so
  both the global `[hidden]{display:none!important}` (tokens.css:97) and the
  badge-specific repeat (pill.css:140-142) are in place; unhiding restarts the
  `badgepop` animation via the display flip (pill.css:139 comment is accurate).
  Same global rule is what keeps `#panel` (panel.css:8 `display:flex`),
  `#pill` (pill.css:12 `display:flex`) and `#toast` (no display in
  composer.css:215-231) hideable. ✓
- Orphans found are listed as F-06; nothing `main.ts` *needs* is missing.

## 2. Cat contract — cat-v2.svg classes vs cat.css (systematic, both directions)

SVG classes (cat-v2.svg:1-34): `cat-svg, tail-shape, tail, breath, ear-l,
ear-r, fur, inner-ear, stripe, cheek, cheeks, eyes-open, eyes-closed,
eyes-happy, eyes-flat, brows, eye-dot, nose, line, mouth-omega, mouth-happy,
mouth-worried, mouth-flat, line-thin, paw, pad, toe, zzz, z, z1, z2, z3`.

Every one is styled in cat.css: paint — `.fur` :15, `.tail-shape` :23,
`.inner-ear` :31, `.pad` :38, `.nose` :40, `.cheek` :47, `.eye-dot` :52,
`.line` :54, `.line-thin` :62, `.stripe` :70, `.z` :81-88 + `.z1/z2/z3`
:89-91; visibility — eyes/brows/cheeks/zzz/mouths group :95-105, per-state
reveals :107-123; origins — `.breath/.ear-l/.ear-r/.tail/.paw/.eyes-open/.z`
:126-132; static poses :135-142; offline palette :145-163; small-host worried
bolding :166-167; motion :170-207; keyframes :219-254.

State matrix (exactly one face set per state — verified):
idle = eyes-closed + mouth-omega + zzz; running = eyes-open + mouth-omega;
done = eyes-happy + mouth-happy + cheeks; worried = eyes-open + brows +
mouth-worried; offline = eyes-flat + mouth-flat. No state shows two mouths.

Direction 2 (CSS → SVG): every class selector in cat.css matches an SVG class,
except `.cat-host` / `.small`, which match the HTML hosts — by design. Notable
mechanics, all sound: the cheeks ellipses carry **both** `cheek` (paint,
cat-v2.svg:14-15) and `cheeks` (visibility) — singular/plural split works but
is a naming trap; mouth paths carry `line` (paint) + `mouth-*` (visibility),
so the small-worried `stroke-width` override (cat.css:167) correctly beats
`.line`'s 2.3 by specificity. Worried/offline animation kill-lists
(cat.css:201-216) include `.z`/`.eyes-open` nodes that are display:none in
those states — harmless belt-and-braces. Static transforms survive the kill
switches as intended (animation:none does not clear `transform`): idle ear
droop :135-136, worried ear/breath :138-139, offline ears :141-142.
Exceptions: F-07 (`.toe` paint is dead) and F-03/F-04 (width/opacity drift).

## 3. Import order / cascade conflicts (5 CSS files)

Order (styles.css:4-8): tokens → pill → panel → composer → cat. No `@import`
inside the section files, and the aggregator contains only comments + imports,
so the cascade is exactly file order. Duplicate-selector audit:

| Selector | Definitions | Shared properties / winner |
|---|---|---|
| `[hidden]` | tokens.css:97, pill.css:140 (`#pill-badge[hidden]`) | Both `display:none !important` — same value, badge override redundant (F-14) |
| `.session-list` | tokens.css:155-167, panel.css:131-141 | Disjoint (scrollbar vs layout) — merges cleanly |
| `.cat-host` / `.cat-host.small` | pill.css:34-39, panel.css:36-40 | Width/height conflict on panel host only; `.small` wins on specificity and order (§1) |
| `button` base vs section rules | tokens.css:101-121 vs pill.css:84-115, panel.css:68-90/143-156, composer.css:76-128/180-196 | IDs/classes beat the element base regardless of order; values mostly repeat the base. Real divergences: transitions drop to `120ms ease` (not var(--ease-out)) in panel.css:83,155 — spec drift (dir-3:539), F-14/F-05 family; interrupt hover intentionally clay (composer.css:88-91) |
| `:focus-visible` group | tokens.css:125-131 vs pill.css:51,112; panel.css:185,193,291; composer.css:42,125 | Per-surface overrides win by ID/class specificity as designed; only the Send/textarea details drift from dir-3 §8 (F-05) |
| `input[type=range/checkbox]` accent | tokens.css:137-143, composer.css:160-172 | Same `accent-color: var(--sage)` repeated; composer adds size only — no conflict |
| `prefers-reduced-motion` | tokens.css:171, pill.css:147, panel.css:122, composer.css:249, cat.css:257 | Tokens `* !important` makes order irrelevant; per-file blocks are redundant except panel width and cat static-z (F-14) |
| `.cat-svg` (×2 in one list) | cat.css:7-8 | Second sub-selector subsumes first (F-14) |
| `.session-item` selected states | panel.css:169,175,180,193 | Hover/active repeats re-assert identical selected values; specificity already favoured selected — belt and braces, consistent with dir-3 §5.4 |

No case found where the *wrong* duplicate wins: every same-property conflict
resolves to the intended value by specificity, with import order agreeing.
Literal hex/rgba outside `:root` (panel.css:99,252,258; cat.css paint) are
spec-sanctioned values from dir-3 §5.2/§5.3/§6, not token-discipline breaches.

## 4. Behavior strings — 0/1/N, pending, metaString edge cases

Visual pill (`renderPill` main.ts:498-515, `tickTimers` :517-541): offline →
count "Offline", timer "Not found" (timer is `aria-hidden`, index.html:18, and
`tickTimers` leaves it alone offline :519). Online → "N running" for 0/1/N
(the `===1` ternary at :507 produces the identical string — dead branch,
harmless), timer = longest running elapsed (`fmtElapsed`: `mm:ss`, then
`h:mm:ss` >1h, format.ts:12) or empty (collapses, pill.css:76-81). Badge shows
the raw pending count, grows past 2 digits (pill.css:123); ≥100 pending would
overlay leftwards over the expand glyph — unrealistic edge.

Panel status (main.ts:596-598): `` `vX, N running, M total.` `` plus
`` ` N waiting for permission.` `` — grammatical for 0/1/N (adjective forms),
matching dir-3:261 exactly; version fallback chain digit-check → endpoint →
"local" (:592-595), with the truncation caveat F-13.

Live region (`announce` main.ts:543-557, texts :618-624): throttled/coalesced
5s, deduped, quiet-suppressed with fire-time re-check (:551) — round2
behaviour intact. Text bug is F-02; also note the pending branch (:621-622)
announces *only* the pending count, so running-count changes while permissions
are pending are never announced until they clear.

Mood/pill aria (`MOOD_LABEL` main.ts:315-321, `setCat` :323-335): full-stop
clauses per dir-3:266 ✓; grammar/redundancy issues F-02/F-09. Worried label is
singular "permission" for any N (:319) — acceptable as a mood sentence, count
lives in panel status.

`metaString` (main.ts:350-353): `agent/model` pair joined " / ", directory
appended ", ", empty parts filtered at both stages. Cases: all three →
"build / muse-ember-1.1, mes" (trailing `-free` stripped :351); agent-only →
"build, mes"; model-only → "model, mes"; dir-only → "mes"; pair-only →
"build / model"; **all-empty → ""**, which is correct visually (row keeps its
height) but produces the aria artifact F-10. `rowAriaLabel` (:355-361) joins
with commas per dir-3:267 ✓, state word first-class ✓ (never colour-alone,
QUALITY_PLAN A6), idle detail is "N output tokens", running detail is
"elapsed mm:ss" — except the F-11 fallback.

## 5. Opacity — direct mapping, slider floor, stored-value migration

Current code: `applyOpacity` (main.ts:127-134) uses **direct mapping**
`alpha = opacity` (main.ts:131, comment :130) into `--panel-alpha`
(tokens.css:32-33), consumed by both `#pill` (pill.css:16) and `#panel`
(panel.css:10); interior fills (toast composer.css:221, sunken inputs
tokens.css:42, hovers) stay solid, so text contrast survives — dir-3 §2's
verified numbers (dim 5.43:1 at α=0.78 over white, dir-3:152-181). This
replaces the old mapped formula (`alpha = 0.68 + (opacity − 0.7) × 0.97`,
dir-3:131) under which slider 78 rendered α≈0.757 and 100 rendered α≈0.97;
direct mapping is slightly *more* opaque at every position (78→0.78,
100→1.0). No contrast regression; round2 UX-10's floor rationale (78% slider
minimum, round2:46) is preserved and strengthened.

Stored `70` from a previous version (the exact case asked): `loadStoredNum`
(main.ts:74-86) with `(key, 100, 78, 100)` (main.ts:100) reads 70 → finite →
`Math.min(100, Math.max(78, 70))` = **78** → `opacity = 0.78`. On init,
`applyOpacity()` runs (main.ts:858) and `storeNum` writes back `"78"`
(main.ts:133), so the migration is **silent and one-way**: the user's old
preference is overwritten with the floor value, the slider reflects 78
(main.ts:780; HTML min is also 78, index.html:57, so the native control would
clamp anyway), and `--panel-alpha` becomes `0.78` (main.ts:132). No crash, no
toast, no way back below 78 — intended per the round2 contrast floor, but it
is a silent preference rewrite worth knowing about. Adjacent cases: missing
key → fallback 100 (the round2 N-01 guard, main.ts:79 — fresh installs do
*not* get clamped to 78); garbage/NaN → 100 (:81); storage throwing → 100
(:83-85); stored >100 → 100. Same shape for size: stored <70 clamps to 70
(main.ts:99, index.html:54, round2 scale floor).

## Contract checklist

| # | Contract item | Expected | Result | Evidence |
|---|---|---|---|---|
| 1 | tsc strict gate | exit 0 | PASS | `bunx tsc --noEmit` exit 0 |
| 2 | vitest gate | all pass | PASS | 46/46 (`src/format.test.ts`) |
| 3 | Every `#id` main.ts queries exists in index.html | 26/26 | PASS | main.ts:41-60,329,337,640-641,717-720 vs index.html:9-73 |
| 4 | `.cat-host` hosts + SVG injection (both) | pill + panel hosts | PASS | main.ts:63-65; index.html:15,27 |
| 5 | `.cat-host.small` sizing owner | 36px panel header, 40px pill | PASS | pill.css:34-39; panel.css:36-40 (specificity + order agree) |
| 6 | `#pill-badge[hidden]` beats `display:grid` | hidden = none when hidden attr | PASS | tokens.css:97; pill.css:132,140-142 |
| 7 | `.session-meta-left-text` + `.dot` + `.elapsed[data-since]` FILL/paint sync | set/delete in sync | PASS (F-10/F-11 edge strings) | main.ts:367-385; panel.css:240-277 |
| 8 | Badge `aria-hidden` (dir-3:308) | badge hidden from AT | **FAIL → F-01 (P2)** | index.html:20 (absent) |
| 9 | Cat: every SVG class styled | 32/32 | PASS | cat-v2.svg:1-34 vs cat.css:15-132 |
| 10 | Cat: every cat.css class matches SVG/HTML host | no orphans except hosts | PASS except `.toe` paint | cat.css:78,162 vs round2:51 → F-07 (P3) |
| 11 | Cat state matrix (one face per state) | 5 states as spec'd | PASS | cat.css:95-123 |
| 12 | Cat stroke widths/whisker opacity (dir-3 §6) | 2.8 / 2.4 / @45% | **FAIL → F-03, F-04 (P3)** | cat.css:18,26,57,67 |
| 13 | Import order tokens→pill→panel→composer→cat, no wrong-winner duplicates | intended winners | PASS | styles.css:4-8; §3 table above |
| 14 | `[hidden]` global rule present (flex/grid surfaces) | load-bearing | PASS | tokens.css:97 |
| 15 | Pill count/timer strings 0/1/N + offline | "N running" / "Offline"+"Not found" | PASS | main.ts:498-515,517-541 |
| 16 | Panel status sentence grammar 0/1/N + pending | dir-3:261 form | PASS (truncation edge F-13) | main.ts:596-598 |
| 17 | Live-region announcement grammar | correct for 1 | **FAIL → F-02 (P2)** | main.ts:623 ("1 sessions running") |
| 18 | metaString missing-field combos | parts omitted, no artifacts | PASS visual; aria artifact | main.ts:350-353 → F-10 (P3) |
| 19 | Opacity direct mapping α=opacity | 78→0.78 … 100→1.0 | PASS | main.ts:127-134; tokens.css:32-33 |
| 20 | Opacity slider floor 78 + stored clamp (stored 70 → 78, silent rewrite) | floor enforced | PASS (by design, §5 trace) | main.ts:74-86,100,133; index.html:57 |
| 21 | Round2: Esc cancels click-through countdown | cancel, no collapse | PASS | main.ts:753-762 |
| 22 | Round2: quiet-mode force toasts + pending announce re-check | safety bypass | PASS | main.ts:339-348,551,834-836 |
| 23 | Round2: exactly one Tab-reachable row; focus parked on empty state | roving tabindex | PASS | main.ts:421-429,447; index.html:39 |
| 24 | Round2: progress visibility-driven (no `hidden`) | class toggle only | PASS | panel.css:94-106; main.ts:571,626 |
| 25 | Round2: pill-button no-drag + inward focus ring | R2-02 | PASS | pill.css:28-31,51-54 |
| 26 | Round2: size floor 70 / opacity floor 78 in HTML + loadStoredNum | both enforced | PASS | index.html:54,57; main.ts:99-100 |
| 27 | Focus-visible §8 (dir-3) | global sage ring, dual Send ring, textarea offset 1 | PARTIAL → F-05 (P3) | tokens.css:125-131 ✓; composer.css:42,125 drift |
| 28 | Reduced motion: animations off, static z + full progress bar | tokens blanket + cat/panel specifics | PASS | tokens.css:171-176; panel.css:122-127; cat.css:257-261 |
| 29 | No orphan HTML classes/ids relied on by JS/CSS | — | PARTIAL → F-06 (P3) | index.html:15,16,20,27,47,59-61 |
| 30 | QUALITY_PLAN §2 C4 (tsc strict) / T2 (web tests) | exit 0 | PASS | gates 1-2 above; F-16 notes R3/A8 tensions as pre-existing |
