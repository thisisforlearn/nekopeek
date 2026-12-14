# Redesign decision — Forest Ink

Source spec: `dir-3-forest-ink.md` (tokens §1, contrast §2, type §3,
pill §4, panel §5, cat §6, motion §7, focus §8). Research inputs:
`research-tiny-widgets.md`, `research-type.md`. Alternatives considered:
Charcoal Paper, Midnight Slate, Espresso Noir, Graphite Mono,
Midnight Glass (all in this folder).

## Why Forest Ink

- Genuinely different from the current warm-brown theme (mirror test:
  slate/glass are what every neighbouring dev-tool prompt would deal;
  deep green-black ink with a sage signal is distinctive).
- Cream cat harmonizes with the sage-tinted colorway; no blue/purple
  anywhere (also removes the current blue-grey "z").
- Every text pair passes WCAG AA at the opacity floor by computed
  script (dim 5.43:1 worst case); solid interior fills make contrast
  independent of whatever app is behind the widget.
- Its pill measurement caught a real truncation bug (in-flow badge
  vs "1 running") and fixes it by overlaying the badge.

## Grafts from other directions/research

- Type: Segoe UI Variable stack + Cascadia Mono timers (all specs agree).
- `clamp()` floors from research-type so the 70% UI scale never takes
  text below 11–12px effective.
- Opacity slider maps DIRECTLY to panel alpha (78% → 0.78, 100% → 1.0
  solid), per Forest §1 rule; slider range stays 78–100.
- Status in rows: dot + live elapsed vs token count + aria word
  (Forest), not an extra visible status word (Slate's triple-code was
  considered; the row already distinguishes running by a live,
  ticking elapsed in paper white).

## Implementation shape (Wave B)

- `src/styles/tokens.css` — tokens + base + shared controls base.
- `src/styles/cat.css` — cat colorway/state visibility/motion.
- `src/styles/pill.css`, `panel.css`, `composer.css` — sections.
- `src/cat-v2.svg` — redrawn cat: head+body as ONE silhouette path
  (no double-stroke seam), ears/tail behind, front paw overlapping
  the silhouette base. Same class contract as current cat.svg.
- `index.html` — same IDs (JS contract), forest copy strings.
- `src/main.ts` — separator/string changes + direct alpha mapping only;
  behaviour unchanged.
- `src/style.css` becomes an `@import` aggregator (lead merges last).
