# Forest Ink QA — fix log

Reports: `qa-contrast.md`, `qa-a11y.md`, `qa-slop.md`, `qa-regression.md`.

## Contrast (qa-contrast)
- All 39 text pairs PASS AA at α 1.0/0.88/0.78 over white and black;
  17/17 focus rings pass 3:1. The 17 FAILs are decorative only
  (cat fills bounded by the ink outline at 10.02:1, scrollbar,
  progress track, clay badge separation known from dir-3 §2).
- Idle dot `#7E8F7A` (2.44:1) lightened to `--dot-idle #A8BFA0` via
  tokenization; state remains redundantly in elapsed/tokens + aria.

## Slop floor (qa-slop)
- Colours tokenized: every hex/rgba literal now lives in
  `styles/tokens.css` `:root` (cat colorway, scrollbar, progress,
  dot, handwriting font). Verified zero hex outside tokens.css.
- Snap glyphs `⤢⤒⤡⤣⤤` → `↖ ↑ ↗ ↙ ↘` (Segoe UI Symbol safe set).
- Toast em-dashes → full stops. Cat strokes to spec 2.8/2.4/@0.45.

## Accessibility (qa-a11y) — the four P1s
1. Expand-focus race: focus now moves after `refresh()` renders, and
   only if focus is still on body/pill.
2. Composer-disable eviction: textarea no longer disables while
   sending; when it does disable under focus, focus moves to the
   first row / empty state instead of <body>.
3. Focused-row churn: focused row's aria-label no longer rewritten
   per poll; elapsed ticker spans are `aria-hidden`.
4. Toast routing: errors use `role="alert"`, info `role="status"`;
   identical repeats within 5s don't re-announce.
Smaller: badge `aria-hidden` + pending count in pill label; list
padding 2px→4px so focus rings aren't clipped; pill text clamp()
floors (12px count / 11px timer) hold at 70% scale; snap radiogroup
arrow-key pattern with roving tabindex; pill Space activates on
keyup; chevron removed from tab order (pill-button is the one stop,
carries `aria-expanded`/`aria-controls`).

## Regression (qa-regression)
- Badge aria-hidden + count in label (above). "1 session running."
  singular fixed. Row aria double-stop fixed. Badge `title` removed
  (unreachable under pointer-events:none). Running-without-timestamp
  rows show "running" instead of idle token counts.
- Accepted: orphan utility classes (harmless), panel px vs pill rem
  scaling asymmetry (by design: fixed-size panel, scaling pill).
