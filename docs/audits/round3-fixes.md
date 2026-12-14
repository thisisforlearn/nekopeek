# Round 3 audit — fix log (final loop)

Reports: `round3-security.md` (SHIP conditional on doc fixes),
`round3-correctness.md` (hold for R3-01/R3-02), `round3-ux.md`
(NOT SHIP: R3-01 focus, R3-02 worried legibility, pill clamps).

## Corrections to earlier claims (honesty pass)

- `round2-fixes.md` claimed smoke step 4 uses `-Force`: it did not
  (a scripted replace silently failed). Now actually added.
- `qa-fixes.md` claimed pill clamp floors landed: they were applied
  to panel/composer text only, not `pill.css`. Now applied to pill
  count (12px floor), timer (11px), badge (11px), chevron glyph (12px).
- README "Localhost only" was over-broad while the env override
  accepts any host. README now states the loopback rule for automatic
  discovery and names the env override as the explicit exception.
- Tokenization script created a self-referential
  `--scroll-thumb: var(--scroll-thumb)` cycle (guaranteed-invalid,
  dead scrollbar styling). Token definitions restored to literals;
  all other literal colours remain tokenized.

## Correctness fixes

- R3-01 poll-chain doubling: generation counter — a poll callback
  reschedules only if its generation is still current.
- R3-02 expand-focus race: `refresh()` wrapper now returns a promise
  that resolves after any coalesced re-run; focus moves only then,
  with empty-state fallback when the textarea is disabled.
- R3-08 stale `clickThroughTimer` cleared on uncheck (Esc no longer
  swallowed). R3-10 `setCat` memoized (no 500ms DOM writes when
  state/counts unchanged). Focused-row label updates on state flips
  only. Snap arrows index from the focused button. Pill Space arms
  on keydown, activates on keyup. Chevron blurs on click. Composer
  focus guards: textarea never disables while sending; button
  disable-under-focus parks focus in the composer; hidden-panel
  focus calls guarded by `expanded`.

## UX fixes

- Status line: permission clause comes first when present, so it can
  never be the truncated part.
- Worried at header size: bolder brows (4.2) and mouth (3.4) under
  `.cat-host.small`.
- Badge `aria-hidden` + pending count in the pill aria-label
  (already), snap radiogroup roving tabindex + arrows.

## Remaining accepted residuals (from R3 reports)

- C-13 clock skew (same-machine service — not applicable), C-23
  backdrop-filter cost (product requirement, tiny area), C-26/27/
  29/33 observability/allocation P3s, F-16 innerHTML-by-construction
  (constant authored SVG, no interpolation), CLI bare-name PATH
  resolution (fallback only, loopback+verify gated), env override
  unrestricted by design (now documented), outer-border non-text
  contrast (decorative; content carries meaning), unsigned MSI.
- Release profile: LTO removed (rustc OOM at link on this machine,
  verified twice); builds run with `CARGO_BUILD_JOBS=2` on this host.
