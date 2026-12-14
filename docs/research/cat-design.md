# nekopeek — cat design & state contract

Tiny always-on-top Windows widget. One hand-drawn-feel SVG cat whose face
reflects agent state. Prototype: [`cat-prototype.html`](./cat-prototype.html)
(single self-contained file, inline CSS + SVG, no external assets, no JS).

Design rules: clean vector paths (round head, triangle ears, whiskers, small
nose/mouth), slightly irregular/asymmetric curves for the hand-drawn feel —
no AI-slop gradients, no emoji, no pixel art, no generic clipart. Must stay
legible at **48–64 px**, so strokes are bold and facial features are big.

## Palette

CSS variables (prototype `:root`); the real app should reuse these verbatim.

| Token `--…` | Hex | Role |
| --- | --- | --- |
| `--paper` | `#F6F1E8` | page/widget background (warm off-white) |
| `--card` | `#FFFDF7` | card surface |
| `--ink` | `#38322C` | outline stroke, eyes, primary text (soft near-black brown) |
| `--ink-soft` | `#6F665C` | secondary text |
| `--line` | `#E2D7C4` | borders/dividers |
| `--fur` | `#EADBC3` | warm cream fur (head, ears, body, tail, paw) |
| `--fur-dark` | `#CDB38F` | forehead stripes |
| `--pink` | `#E7A9A2` | inner ear |
| `--pink-soft` | `#F0C4BE` | paw pad |
| `--nose` | `#C97E76` | nose |
| `--cheek` | `#EFAFA5` | cheek blush (done only, 60% opacity) |
| `--zzz` | `#7E93A6` | sleeping "z" lettering |

Offline variants (applied only under `[data-state="offline"]`):

| Token/part | Hex | Role |
| --- | --- | --- |
| `--fur-grey` | `#B9BFC4` | offline fur |
| `--fur-grey-dark` | `#9AA2A8` | offline stripes, nose, paw pad |
| inner ear (offline) | `#CBD0D4` | desaturated pink → grey |
| linework (offline) | `#6E767E` | eyes-flat, mouth, whiskers, toes |

State accent dots used for labels in the prototype (text label is always
present; colour is never the only cue): idle `#8FA3B8`, running `#C9902E`,
done `#7FB069`, worried `#D97757`, offline `#9AA2A8`.

## Drawing notes

- `viewBox="0 0 100 100"`. Outline stroke `2.4` units, round joins/caps —
  at 48 px display that is ≈1.2 px, still readable.
- Layer order: tail → ears → body → head → stripes/cheeks/face/whiskers →
  front paw → "z z" group. Ears sit behind the head so bases tuck in;
  tail sits behind the body.
- All five expressions are drawn in every SVG instance (eye variants, brow,
  four mouths); CSS shows exactly the set for the active state. Do **not**
  swap in five separate images/SVG files in the real app — one cat, one
  attribute change.
- One front paw, centred at the bottom. It is the "kneading" paw in
  `running`; elsewhere it simply rests.
- Whiskers (3/side, 45% opacity) and forehead stripes are decoration:
  safe to drop or fade at very small sizes without losing state readability.

## State contract (for the real app)

Single source of truth — set one attribute, CSS does the rest:

```html
<svg class="cat" data-state="running" viewBox="0 0 100 100" role="img"
     aria-label="Agent working">
  <!-- one cat, all expression variants inside -->
</svg>
```

```css
.cat[data-state="idle"]    { /* … */ }
.cat[data-state="running"] { /* … */ }
.cat[data-state="done"]    { /* … */ }
.cat[data-state="worried"] { /* … */ }
.cat[data-state="offline"] { /* … */ }
```

Allowed values: `idle | running | done | worried | offline`. Anything else
falls back to ears-up/open-eyes pose with no animation (the base drawing);
treat unknown states as a bug, not a sixth state.

| `data-state` | Meaning | Eyes | Brows | Ears | Mouth | Tail | Paw | Extras |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `idle` | sleeping / no work | closed curves | — | relaxed (±7° out) | ω (omega) | still | resting | floating `z z z`, slow breathing |
| `running` | working | open dots, blinking | — | up, right-ear twitch | ω (omega) | flicking/swaying | **kneading** | faster shallow breathing |
| `done` | finished, recent success | `^ ^` happy arcs | — | up | smile arc | gentle sway | resting | pink cheeks, small bounce |
| `worried` | needs permission / error | open dots, **no blink** | raised toward centre | right ear flattened (+27°) | wavy | still | resting | whole-cat tilt −2°, alert freeze |
| `offline` | disconnected | flat lines | — | both flat (∓32°) | flat line | still | resting | grey palette, **all animation off** |

Internal part classes CSS toggles per state: `.eyes-open`, `.eyes-closed`,
`.eyes-happy`, `.eyes-flat`, `.brows`, `.cheeks`, `.zzz` (+ `.z1/.z2/.z3`),
`.mouth-omega`, `.mouth-happy`, `.mouth-worried`, `.mouth-flat`, plus
animated parts `.breath`, `.ear-l`, `.ear-r`, `.tail`, `.paw`.
All SVG-internal transforms use `transform-box: fill-box` with a per-part
`transform-origin` (ears: base inner corner; tail: base; paw: top centre;
eyes: centre; breath group: `50% 88%`).

## Animations

All CSS-only (no JS, no SMIL). Durations below are the prototype values —
keep them in sync if tuned.

| Keyframes | Applies to | States | Duration / timing | Motion |
| --- | --- | --- | --- | --- |
| `breath` | `.breath` | `idle` | 3.2 s ease-in-out infinite alternate | scale 1 → 1.025 (slow breathing) |
| `breathFast` | `.breath` | `running` | 1.8 s ease-in-out infinite alternate | scale 1 → 1.015 (working breath) |
| `happyBounce` | `.breath` | `done` | 1.6 s ease-in-out infinite alternate | translateY 0 → −2 units, scale → 1.01 |
| `blink` | `.eyes-open` | `running` | 4.2 s linear infinite | scaleY 1 → 0.08 at ~95% of cycle (brief blink) |
| `earTwitch` | `.ear-r` | `running` | 5 s ease-in-out infinite | rotate 0 → −11° → +4° → 0 around 89–95% (occasional twitch) |
| `tailSway` | `.tail` | `running` 1.4 s, `done` 2.6 s, ease-in-out infinite alternate | rotate −5° → +7° from tail base (fast flick vs gentle sway) |
| `pawKnead` | `.paw` | `running` | 0.9 s ease-in-out infinite alternate | translateY 0 → −3.5 units, rotate −2° → +3° ("making biscuits") |
| `zzzFloat` | `.z1/.z2/.z3` | `idle` | 3.6 s linear infinite, delays 0 / 1.2 / 2.4 s | rise −11 units, scale .8 → 1.18, fade in/out |

Static (non-animated) state poses: idle ears ±7°, worried right ear +27°
and `.breath` tilt −2°, offline ears ∓32°. `worried` deliberately has no
blink/sway/breath animation — an alert freeze reads as "waiting on you".
`offline` sets `animation: none !important` on every animated part
(belt-and-braces on top of simply not assigning any animation).

## Accessibility

- **Reduced motion:** `@media (prefers-reduced-motion: reduce)` kills all
  animations/transitions. The `z z z` then renders statically at 80%
  opacity (still communicates "sleeping", no float). Static poses
  (flattened ears, brows, flat mouth, grey) keep every state
  distinguishable with zero motion.
- **Never colour alone:** every state differs in face/ears/mouth geometry,
  not just fur colour. In the real widget, pair the cat with a text/icon
  status label (e.g. "Working…", "Needs permission") — the cat is a
  glanceable supplement, not the only channel.
- **Screen readers:** the SVG is `role="img"` with a `<title>`/`aria-label`
  naming the state ("Sleeping cat, idle", …). The floating `z` letters are
  `aria-hidden="true"` (decorative; the label already says "sleeping").
  If the widget cat is purely decorative next to a text status, use
  `aria-hidden="true"` on the SVG instead and let the text carry it.
- **Contrast:** `--ink #38322C` on `--fur #EADBC3` and on `--paper #F6F1E8`
  is high-contrast for both strokes and text; `--ink-soft #6F665C` is for
  secondary text only. Offline linework `#6E767E` on `#B9BFC4` keeps the
  flat face legible.
- **Size:** design target 48–64 px (prototype includes an actual-size
  row). Below ~40 px, whiskers/stripes will mush — acceptable, the
  eyes/ears/mouth still read. Do not shrink stroke weights when scaling;
  let the viewBox scale.
- **Live updates:** when the app changes `data-state`, also update the
  accessible label (and any visible status text) in the same tick; if
  announced via a live region, announce on state *change* only, never on
  a timer — `running` loops indefinitely.

## Implementation notes for the real app

- Ship one inline SVG + one stylesheet; state changes are
  `element.dataset.state = "…"` and nothing else. GPU-cheap transforms
  only (`scale`, `rotate`, `translateY`); no layout properties animated.
- `offline` must be reachable from any state (disconnect) and must win
  over animation rules even if a stale animation class lingers —
  keep the `!important` kill-switch.
- `done` is transient by nature ("recent success"): the app should
  revert to `idle`/`running` after its own timeout; the cat CSS itself
  loops forever while `done` is set.
- Keep palette/animation values in one place (CSS custom properties +
  keyframes) and mirror any tuning back into this doc and the prototype.
