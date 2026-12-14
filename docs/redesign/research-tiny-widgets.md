# Tiny dark widgets — glanceability research for nekopeek

Scope: how the best small, dark, always-visible surfaces let a person answer
“what state am I in?” in under 1 second, applied to nekopeek's two surfaces:

| Surface | Size (CSS px, scale 1.0) | Job in <1s |
|---|---|---|
| Pill | 168 × 66 | Count + longest timer + cat state, no reading required |
| Panel | 352 × 500 | Session list to act on, controls secondary |

Constraints that drive everything below: always-on-top over *arbitrary* apps
(white docs, black terminals, games, photos), no assumed OS theme, user size
scale down to **70%**, and a cat mascot that must carry state without becoming
the only channel.

Method note: patterns from Raycast, Linear, Arc, Windows Widgets, Discord
overlay, Counter-Strike HUDs and the VS Code status bar are treated as
*observed product patterns*, not vendor spec sheets. Where a number below is
a vendor fact it is cited; where it is a computed contrast ratio it was
computed from the hex values (WCAG relative luminance, worst case = widget
blended over pure white); everything else is a recommendation derived from
those patterns and stated as such. Sources are listed in §7.

---

## 1. Information hierarchy for a count + timer pill

### 1.1 The one-winner rule

Every benchmark pill/bar puts **exactly one element** at full visual weight
and demotes the rest by size, weight *and* colour simultaneously (not by one
dial alone):

- **VS Code status bar** (22–24px tall): items are plain text/icon at one
  weight; the *only* loud item is the remote/background segment, which is a
  solid filled block (`statusBarItem.remoteBackground #16825D` in the default
  dark theme) — loudness is reserved for “this is about your connection.”
  Everything else recedes to `#D4D4D4` on `#1E1E1E`.
- **CS2 HUD**: the round timer at top-centre is the one large numeral; health
  and ammo are large but *in the periphery*, and killfeed text is small,
  top-right, and gone in seconds. Nothing else competes with the timer while
  a round is live.
- **Discord overlay**: avatar + name are the anchor; the speaking ring is the
  one animated affordance, and it only ever surrounds the person currently
  talking. Mute/deafen icons are monochrome until active.
- **Raycast (menu-bar / tray presence)**: identity is a fixed glyph; numbers,
  when shown, are secondary text next to it. Raycast's own platform notes
  stress that translucency and “feeling native” matter more than adding
  chrome — the surface stays quiet so the content can be loud.
- **Windows 11 Widgets / taskbar weather**: one large number (temperature) or
  icon wins; condition text and location recede. The card behind them is
  near-flat Mica/Acrylic, not a second message.

Translation for nekopeek: the pill has three candidates — cat, count, timer.
**Winner: the count.** It is the only element that answers the pill's
question (“how many agents need/are getting my attention, right now?”) as a
single glyph-fixation. The cat is the *identity anchor* (recognisable before
it is readable, located by peripheral vision), and the timer is the
*confirmation* read second. When a waiting/permission state exists, that
state temporarily outranks the count (see §1.4) — the only permitted
promotion.

### 1.2 Recommended pill anatomy (168 × 66 at scale 1.0)

```
┌──────────────────────────────────────────────────────────────┐ 66
│ 10px │ CAT 44×44 │ 12 │ COUNT │ 12 │ 1px divider │ TIMER │ 8 │ chevron zone*
└──────────────────────────────────────────────────────────────┘
        x:12        gap12  20px/700   gap12    16 high    right-aligned
```

*The chevron/expand affordance, if present at all, lives inside the right
padding and is `--text-3` at rest — it must never read as a fourth data
element. Many pro pills omit it entirely (whole pill = button, Raycast-style).

| Element | Box | Type | Colour (see §3 tokens) | Role |
|---|---|---|---|---|
| Cat | 44 × 44, 11px vertical padding | — (SVG, stroke ≥2px at final size) | cream fill `#EADBC3`, ink features `#2B2118` | Identity + state pose; located peripherally, read second |
| Count | min-width 34 (2 digits), centred in its slot | 20px / 700, tabular, `letter-spacing:-0.02em`; 14px at 70% scale (§4) | `--text #F5F7FA` | **Winner.** `0` recedes to `--text-3` only when idle-empty |
| Divider | 1 × 18 | — | `--divider` ≈ `#343B4D` (decorative, <3:1 is fine) | Structural, not data |
| Timer (longest) | fixed slot 58 wide, right-aligned | 15px / 500 mono, tabular; 10.5px effective floor at 70% | `--text-2 #C5CBD6` (not `--text`) | Confirmation, read second |
| Unit/labels (“running”, “agents”) | — | **not shown in pill** | — | Words belong in the panel header / a11y label. A 168px pill cannot afford nouns |

Width budget at 1.0: `12 (pad) + 44 (cat) + 12 (gap) + 34 (count) + 12 (gap) +
1 (divider) + 12 (gap) + 58 (timer) + 10 (pad) = 195` — over budget, which is
the point: at 168px the gaps must tighten to 8px and the count slot to 26px
for 1 digit (`10+44+8+26+8+1+8+58+5 = 168`). The non-negotiable reserves are
**cat 44, timer slot 58** (so `12:47`, `100:05` and `99:59` never shift the
layout), right-aligned so digit churn happens in a fixed right edge. The
count slot absorbs the variance (1 digit idle, 2 digits busy) because a
1-digit→2-digit growth is a rare, meaningful event, whereas the timer changes
every second and must *never* move anything.

### 1.3 What recedes, and by how much

Apply three dials together; any one dial alone looks like a mistake:

| Dial | Winner (count) | Receding (timer) | Receding further (cat detail) |
|---|---|---|---|
| Size | 20px | 15px (0.75×) | features ≥2px stroke, whiskers/stripes fade out below 40px display |
| Weight | 700 | 500 | 400-equivalent (fill only) |
| Colour | `#F5F7FA` on panel ≈ 13.3:1 | `#C5CBD6` ≈ 8.8:1 | cream fill is mid-luminance by design |

And demote by **position**: winner left-of-centre (reading order, fixated
first), timer at the far right edge (read on demand, like CS ammo). Centring
the count+timer pair as a unit — the default AI layout — forces a wider
saccade and makes the timer look co-equal. Left-anchor the data, right-anchor
the timer.

### 1.4 State overrides (when the winner changes)

| State | Winner | Change vs default |
|---|---|---|
| Running (≥1, none waiting) | Count, `--text` | Cat eyes open; timer `--text-2` |
| Waiting / needs permission (≥1) | **Waiting state** | Count slot keeps the number, but cat switches to worried pose (brows, flattened ear — geometry, not just colour) and the count gains the waiting tint `#FBBF24` text or a 6px-high underline bar in that colour. Timer stays `--text-2`. Exactly one promotion; do not also redden the border |
| Done (transient) | Cat | Happy pose + check affordance for ~4–12s, then revert. Transient by nature — never a permanent pill mode |
| Idle empty (`0` running) | Cat (sleeping) | Count `0` in `--text-3`, timer `00:00` in `--text-3`. The pill must visibly power down; a bright `0` reads as an alert |
| Offline | Words, not the pill | Timer freezes in `--text-3` (or `--:--` if never connected), cat greys with flat-line features and *all animation off*. The panel banner carries the explanation; the pill must not shout it |

---

## 2. Session-list rows in the 352 × 500 panel

### 2.1 What pro tools do

- **Linear**: dense rows (~32–40px in app, taller at widget scale) built as
  `[state icon][title …][priority icon][assignee][status pill]`. Status is an
  icon *and* a word on a filled-but-muted chip; priority is a small bar-chart
  glyph, never colour alone. Selection is a background wash, distinct from
  state.
- **Raycast lists**: leading icon/avatar (fixed 32–40px slot), title, then
  *accessories* right-aligned as muted metadata; the selected row gets a
  wash + the ↵ action hint. Row height is earned by two text lines, not by
  padding bloat.
- **VS Code**: Problems/SCM rows pair a severity glyph (octagon-x, triangle-!)
  with a count and filename; the status bar summarises the list in one item
  per quantity. Glyph shape carries meaning before colour does.
- **Discord voice list**: avatar, name, and *state icons in a fixed right
  rail* (mic-muted slash, deafened, speaking ring). The rail never moves;
  tooltips explain, icons don't decorate.
- **CS HUD scoreboard/killfeed**: right-aligned tabular numbers, state shown
  by icon kills/world icons, rows sorted by the one metric that matters
  (score). Everything not sorted-by recedes.

### 2.2 Recommended nekopeek row (352 wide)

Panel content width after 12px side padding: 328px. Row = 56px high,
padding `8px 10px`, gap 8, radius 8 (see §6.5 for why rows are not 16px):

```
[status 20] [ Title (13/600, 1 line)                 ] [ elapsed 12 mono ]
            [ agent · model · 48.2k tok   (11.5px)   ] [ tokens  tank? no:
            [ state verb: Waiting for permission …   ] [      ]
```

Specifically:

| Slot | Width | Content | Notes |
|---|---|---|---|
| Status glyph | 20, centred | Shape-coded icon (below), 16px glyph | Fixed slot; never a bare dot in the panel (dot is pill-only shorthand) |
| Text column | flex-1 (~190) | Line 1: title 13px/600 `--text`, 1 line, ellipsis. Line 2: meta 11.5px `--text-2`: `agent · model · tokens` | The `·` here is *inside* a meta string; slot separation is by alignment, not by more dots (§6.4) |
| Right rail | 64, right-aligned, tabular | Line 1: elapsed `12:47` 12px mono `--text-2`. Line 2: state verb or tokens, 11px `--text-3` | Right edge is a scanning column (Linear assignee rail, CS scoreboard) |

Row budget: `10 + 20 + 8 + 190 + 8 + 64 + 10 = 310` ≤ 328, leaving slack for
a trailing hover-action slot (below) without reflow.

### 2.3 Status affordances that aren't just coloured dots

A dot fails three ways: colour-blind users, glance-reading (a dot has no
shape to recognise), and “which of my four states is amber again?”. Pro
surfaces stack **shape + word + colour**, in that order of importance:

| State | Glyph (16px, 1.5px stroke) | Word (right rail / sr text) | Colour (supporting only) |
|---|---|---|---|
| Running | Circular progress arc or `▶`-style play bars | “Running” | `#7ED491`-family green |
| Waiting / permission | Hand or shield/clock glyph; paused-bars `❚❚` | “Waiting for permission” — the *verb*, not “Waiting” | `#FBBF24` amber |
| Done (recent) | Check in circle, fades after ~12s to idle | “Done 12:47” | Muted green, then `--text-3` |
| Idle | Moon / horizontal rest lines | “Idle” | `--text-3` |
| Offline | Triangle-! or slash-circle | “Offline — last known” | `#FCA5A5` on error chip |

Plus two structural affordances dots can't express:

1. **Selection ≠ status.** Selected row: background wash (`--bg-selected`)
   *plus* a 3px left bar in accent. Status colour never appears as a full-row
   wash (full-row colour is reserved for error/offline banners). Users must
   be able to tell “this row is chosen” from “this row is well”.
2. **Reserved action slot.** A 28px slot at the row's right edge, empty at
   rest, holding Stop/Interrupt on hover/focus (Discord's per-user icons,
   Raycast's ↵ hint). Because the slot is reserved, rows never jump when
   actions appear — the single most common “cheap widget” tell in lists.

### 2.4 Ordering and density rules

- **Sort by need, then by age**: waiting first (they block a human), then
  longest-running, then done/idle. The sort key is the product; state it in
  the panel header in `--text-3` (“Longest first” is a label, not a control).
- **Three full rows visible** in the list viewport at 1.0 (56px rows in a
  ~176px viewport), scrolled beyond that. Partially-visible 4th row at the
  cut is a feature — it signals scrollability without a scrollbar hunt.
- **One line of title, always.** Two-line clamped titles (a common generator
  default) destroy row-height predictability and vertical scanning speed.
  Long titles truncate; the full title lives in the a11y label.
- **Tokens are meta, not a headline.** `48.2k tok` sits in line 2 at
  `--text-2`, tabular. Token counts that tick every second already churn;
  they must not be the row's visual winner (elapsed owns the right rail).

---

## 3. Dark-surface layering over arbitrary backgrounds

### 3.1 The rule

**No text ever sits on a transparent window pixel.** Every text-bearing
surface is a solid-ish dark card; blur is decoration applied *under* an
already-opaque-enough fill, never a substitute for it. Microsoft's Acrylic
guidance says the same thing from the platform side: acrylic is for transient
surfaces, do not layer multiple acrylic surfaces, do not put accent-coloured
small text on it, and it is automatically replaced by solid colour when
transparency effects are off or Battery Saver is on
(learn.microsoft.com/en-us/windows/apps/design/style/acrylic). Discord
overlay and CS HUDs independently converge on the same answer: a
semi-transparent *black* box with a hard edge, because their “background” is
a game frame they cannot predict.

### 3.2 Alpha floor, computed

Worst case for a dark card is a **pure-white app behind it** (white lifts the
blend the most). Computed for base `#16181D` (the recommended neutral-charcoal
panel colour, §3.4):

| Card alpha | Effective bg over white | `--text #F5F7FA` | `--text-2 #C5CBD6` | `--text-3 #A0A9B8` | Verdict |
|---|---|---|---|---|---|
| 0.78 | `rgb(78,79,84)` ≈ `#4E4F54` | ~8.3:1* | ~5.6:1* | **~3.7:1 — fails AA** | Only safe for the cat-only (no-text) mode |
| 0.82 | ≈ `#45464B` | ~9.5:1* | ~6.4:1* | ~4.3:1 — still fails | Muted text breaks first |
| **0.88** | `#323438` `(50,52,56)` | 11.6:1 | 7.7:1 | **5.3:1 — passes AA** | **Floor for any text-bearing surface** |
| **0.92 (default)** | `#292A2F` `(41,42,47)` | **13.3:1** | **8.8:1** | **6.0:1** | Recommended default |

\* rows 0.78/0.82 computed against the current warm base `#1C1612`; values
are near-identical for `#16181D`. AA normal-text floor is 4.5:1
(learn.microsoft.com/en-us/windows/apps/design/accessibility/accessible-text-requirements).

Consequences, concrete:

- **Opacity slider range 88–100%, default 92%.** Below 88% the *muted* tier
  fails over white apps even though the primary tier still looks fine on the
  developer's dark desktop — this failure is invisible in the dev's own dark
  test setup, which is why it ships so often.
- **Cat-only mode floor relaxes to ~55–65% alpha** (no text; the a11y label
  carries meaning). This is the only surface allowed below 88%.
- If the warm base `#1C1612` is retained instead of `#16181D`, the same
  floors hold (at 0.92 over white: `#2E2925`, primary `#F5EAD9` ≈ 12.1:1,
  `--ink-dim #CDBFA9` ≈ 8.0:1). Pick *one* base; do not mix warm panel with
  neutral rows.

### 3.3 Blur, border, shadow — with numbers

| Layer | Pill (168×66) | Panel (352×500) | Rule |
|---|---|---|---|
| Fill | `#16181D` @ 0.92 alpha | same | One fill per surface; rows step *up* in lightness (§3.4) |
| Blur | `backdrop-filter: blur(8px) saturate(130%)` *or* native Acrylic effect | `blur(12px) saturate(130%)` or native | Decoration only — contrast table above assumes **blur contributes 0**. Prefer the native backdrop (Tauri `set_effects`, docs.rs `tauri::window::Window::set_effects`) so the OS can disable it in Battery Saver / transparency-off and fall back to solid, per Microsoft's guidance |
| Outer border | 1px solid `#7A8499` (at 0.92: 3.8:1 vs blended card, ≥3:1 vs white *and* black backdrops) | same | The border is a *boundary* (WCAG 1.4.11 non-text 3:1), not decoration. Translucent white borders (`rgba(255,255,255,.12)`) vanish over white apps — the single most common floating-widget failure |
| Inner highlight | `box-shadow: inset 0 1px 0 rgba(255,255,255,.06)` | same | One 6%-white top edge separates “card” from “screenshot of a card”. No gradient (§6.1) |
| Drop shadow | `0 2px 6px rgba(0,0,0,.35), 0 10px 28px rgba(0,0,0,.38)` | `0 4px 12px rgba(0,0,0,.35), 0 18px 44px rgba(0,0,0,.42)` | Shadow separates the card from busy content *and* sells the always-on-top layer. Budget 8–12px of transparent window margin around the card or the shadow clips — a clipped shadow reads as a dirty edge. Shadow alpha scales down with card alpha (0.42 → ~0.25 at the 88% floor) |
| Corner radius | 33px (fully round at 66px height) | 12–14px | Radius is a hierarchy signal (§6.5): pill fully round, panel moderate, rows/buttons smaller |

Tauri note from docs.rs: on Windows, `set_shadow(true)` on an undecorated
window also yields a 1px border and Windows 11 rounded corners
(docs.rs/tauri `Window::set_shadow`) — decide deliberately whether the native
shadow or the CSS shadow owns the edge, because having both double-draws it.

### 3.4 Layering ladder (maximum 5 steps, each ~4–7% lighter)

VS Code's default dark theme is the model: editor `#1E1E1E`, menu `#252526`,
borders `#303031`/`#454545` — flat steps, no gradients, no glass-on-glass
(raw.githubusercontent.com/microsoft/vscode `theme-defaults/.../dark_vs.json`).

| Step | Token | Hex | Use |
|---|---|---|---|
| 0 | `--bg` | `#16181D` @ ≥0.88α (default 0.92) | Pill + panel card |
| 1 | `--bg-elevated` | `#1E2128` | Textarea, tooltip, hover row (solid, opaque — sits *on* step 0) |
| 2 | `--bg-hover` | `#262B34` | Button/row hover |
| 3 | `--bg-selected` | `#273142` | Selected row / checked control — blue-grey shift, not just lighter, so selection ≠ hover |
| 4 | `--bg-active` | `#2F3644` | Pressed |
| — | `--text` / `--text-2` / `--text-3` | `#F5F7FA` / `#C5CBD6` / `#A0A9B8` | 13.3 / 8.8 / 6.0 :1 at default over white |
| — | `--accent` (brand amber) | `#EEBD82` (8.3:1 on card) | Focus ring, selected bar, send button bg (with dark ink `#33241A`) |
| — | `--running` / `--waiting` / `--danger` | `#9FE3B1` / `#FBBF24` / `#FCA5A5` | Always paired with glyph + word (§2.3) |
| — | `--divider` | `#343B4D` | Internal 1px dividers only; never the outer boundary |

Rules: never put a blurred/elevated surface *inside* another blurred surface
(Microsoft: multiple acrylic layers create seams/illusions); never raise more
than one step per nesting level; flat steps beat gradients at every level.

---

## 4. Typography for glanceability

### 4.1 Size floors at 70% scale (the table that matters)

Pure scaling at 70% turns a 13px label into 9.1px — below comfortable
reading for peripheral glance, and below WCAG-friendly sizes for secondary
text. The pro solution (VS Code zoom, CS HUD scale options) is to scale the
*chrome* and clamp the *text*: critical text has an effective-pixel floor
regardless of the user's size setting.

| Role | Nominal @100% | Pure-scale @70% | **Effective floor (never below)** | Technique |
|---|---|---|---|---|
| Pill count | 20px / 700 | 14.0px | **14px** | scales naturally; floor only binds <70% |
| Pill timer | 15px mono / 500 | 10.5px | **10.5–11px** | `clamp(11px, …)` or exempt timer from scale |
| Panel header title | 14px / 700 | 9.8px | **11.5px** | clamp |
| Session title | 13px / 600 | 9.1px | **11.5px** | clamp; rows grow taller instead of text shrinking |
| Meta / state verb | 11.5px / 400 | 8.1px | **10.5px** | clamp; drop the meta tier before shrinking it |
| Hints / footer | 11px / 400 | 7.7px | **10px**, or hide at <85% scale | hints are the first thing to sacrifice, by *hiding*, not shrinking |
| Micro-labels (uppercase section heads) | 11px / 600, +0.04em tracking | 7.7px | **10px** | uppercase micro-type is for section heads only, never data |

Implementation: define sizes in `clamp()` (`font-size: clamp(11px, 0.8125rem, 15px)`-style
per role) or scale *container padding/cat/row-height* with the slider while
font sizes follow the clamp. A 70%-scale panel with 11.5px titles and taller
rows looks intentionally compact; a 70%-scale panel with 8px titles looks
broken. Test matrix: {70%, 100%, 160%} × {white app, black app, photo} —
the 70%-over-white cell is the one that exposes failures.

### 4.2 Numerals

- **`font-variant-numeric: tabular-nums lining-nums;`** on every number that
  changes: pill timer, pill count, row elapsed, tokens, slider values.
  Proportional figures make the timer *breathe* (digits change width every
  second) — motion the eye catches peripherally (§5) and the #1 tell of an
  amateur timer widget.
- **Reserve the slot, right-align it.** Timer slot 58px fixed (§1.2); elapsed
  column right-aligned so the ones-seconds digit churns at a fixed left edge
  for the seconds place... in practice: the *units* digit is the last thing
  that moves, at the right edge, and everything left of it is stable. Format:
  `<1h` → `mm:ss` zero-padded (`04:07`), `≥1h` → `hh:mm` dropping seconds
  (`01:05`) — dropping the churny digit at long durations is a glanceability
  feature, borrowed from CS round-timer behaviour.
- **Mono font for tabular data only where the font lacks tabular figures**
  (Cascadia Mono / IBM Plex Mono for the timer); titles stay proportional
  sans (Segoe UI Variable Text → Segoe UI → system-ui). Mono-everything is a
  dev-tool cosplay tell.
- **Token formatting**: `<1k` exact, `<10k` one decimal (`4.2k`), `<1M` whole
  `k` (`48k`), `≥1M` two decimals (`1.05M`). Visual may abbreviate; the a11y
  label always spells the exact integer.

### 4.3 Weight and spacing economy

- Two weights per surface: 600/700 for the winner, 400/500 for everything
  else. An 800/850 “display” weight at 13px just renders thicker, not louder.
- Large count: `letter-spacing: -0.02em`. Section micro-labels: uppercase,
  11px/600, `+0.04em`, `--text-2` — the *only* tracked text in the widget.
- Line-height: titles 1.25, meta 1.3, timer 1.0. Cramped line-height is how
  dense rows stay dense without shrinking type.
- Sentence case for everything a human reads; uppercase only for the two
  section heads (“SESSIONS”, “DISPLAY”) if used at all.

---

## 5. Motion etiquette for an always-visible widget

An always-on-top widget lives in peripheral vision for hours. Motion there is
not delight; it is a claim on attention that must be repaid. CS HUD and
Discord overlay both follow: *ambient = frozen, transient = animated once*.

### 5.1 What may move (budget: one moving element at a time)

| Motion | Spec | Why it earns its place |
|---|---|---|
| Expand/collapse | opacity + `translateY(-2px→0)`, 150–180ms ease-out; chevron rotates with it | Confirms cause→effect for an action the user just took |
| Cat blink | `scaleY` dip ~120ms, once per ~4–5s, running state only | Liveness without locomotion; the blink's *absence* in worried state is itself a signal |
| Cat breathing | `scale 1→1.015`, 1.8–3.2s ease-in-out alternate | Sub-threshold at peripheral vision; reads as “alive”, not “moving” |
| Waiting pulse | status glyph opacity 1↔0.55, 1.6s ease-in-out — **waiting rows/pill only** | The one state that blocks on a human is allowed to ask, politely and slowly |
| State-change crossfade | face/glyph swap, 120ms opacity | Prevents the pop-flash that reads as a rendering bug (Raycast's “no flickering when views transition” rule) |
| Refresh progress | 3px indeterminate bar, only while a poll is in flight, reserved space (visibility toggle, never layout) | Honest transient feedback; disappears completely between polls |
| Done beat | one 1.6s gentle bounce + check, then revert | A *notification*, with an end. Loops are bugs |

### 5.2 What must never move

| Never | Why |
|---|---|
| Timer digits (no flip/slide/count roll) | 1s-period motion in the periphery is un-ignorable and reads as alarm. Text swaps in place, tabular, fixed slot |
| Pill width/height (no jitter on count/timer change) | A resized always-on-top pill steals saccades from the app underneath every second |
| Anything on a <1s loop except breathing/blink ghosts (≤1.5% scale, ≤120ms) | Fast ambient loops = “the widget is nervous”. Users mute (figuratively: hide) nervous widgets |
| Infinite glow/box-shadow pulses on dots or borders | Glow is the cheapest AI tell (§6.6) and it blooms over light apps |
| Auto-scrolling the session list | The user is looking at another app; a scrolling list they didn't ask for reads as data corruption |
| Row height changes on data change (tokens/elapsed updates) | Layout shift in a 352px panel the user glances at mid-task forces re-reading |
| Parallax, tilt, hover-lift on the pill itself | The pill floats over games/editors; 3D hover theatrics over a code editor are intolerable within a day |
| Spinner next to the timer | Two clocks competing; the refresh spinner lives in the panel header area only, transiently |

### 5.3 Reduced motion

`prefers-reduced-motion` (synced from the Windows animation setting) kills
every row of §5.1 except instant state swaps: no breathing, no blink, no
pulse, no slides, no smooth scrolling. All state remains fully readable
statically — poses (ear angle, brows, glyph shape, words) carry the meaning,
motion never does. Offline also forces `animation: none` on every cat part:
a frozen widget for a frozen connection, and the cheapest possible
“something is wrong” signal.

---

## 6. The 10 mistakes that make tiny widgets look AI-generated / cheap

Each mistake is paired with the pro alternative actually used by the
benchmark products. If a screenshot of the pill could be graded “generated”,
it is almost always mistakes 1–4.

| # | Mistake | Why it reads as generated | Pro alternative (with values) |
|---|---|---|---|
| 1 | **Generic purple→blue (or sunset) gradient** on the card, the cat, or the count | The default output of every UI generator; hue gradients also shift contrast unpredictably over arbitrary backdrops | Flat fill `#16181D` @0.92α. The only gradient allowed anywhere: an invisible one — `inset 0 1px 0 rgba(255,255,255,.06)` top highlight (§3.3). Colour comes from *one* brand accent (`#EEBD82`), not a spectrum |
| 2 | **Glassmorphism abuse**: `backdrop-blur` + white-10% fill + borderless, for every surface at once | Glass-on-glass with no alpha floor = text contrast depends on the wallpaper; Microsoft explicitly warns against layered acrylic | One blurred surface maximum (the card); rows/inputs inside it are solid steps up the ladder (§3.4). Windows Widgets/Acrylic: blur under a 0.88+ floor, solid fallback when transparency is off |
| 3 | **Emoji as icons** (🐱 in the pill, ⏱️ by the timer, 🔴 for waiting) | Emoji render at different sizes/weights per platform, sit on the text baseline wrong, and instantly date the UI. Raycast even had to prewarm the emoji font because emoji fallback is *slow* | Inline SVG glyphs, one stroke system: 16px, 1.5px stroke, round caps — clock, pause-bars, shield/hand, check-circle, triangle-!. The cat is a drawn SVG with state poses, never a colour-emoji cat |
| 4 | **Dot-separator soup**: `3 · 12:47 · 48k · GPT-5` as one string | Dots are doing the job of layout. Every field looks equal, nothing aligns, and the eye can't scan a column of dot-strings | Slots and alignment replace separators: fixed timer slot, right rail, one 1px divider in the pill only. Meta line may keep its internal `·` (it's one string, one tier) but fields never join with dots across tiers |
| 5 | **Uniform radii everywhere** (16px card, 16px rows, 16px buttons, 16px inputs) | Radius is a hierarchy language; using one value declares nothing is more important than anything else | Radius ladder tied to role: pill 33px (full round) → panel 12–14px → rows 8px → buttons/inputs 6–8px → badges full-round (badges only). VS Code/Linear/Raycast all step radii down as surfaces nest |
| 6 | **Glow everything**: neon `box-shadow` on dots, accent text-shadow on the count, pulsing halos | Glow was invented for dark-mode *screenshots*, not for a widget over a white Word doc; it also fails catastrophically over light backdrops | No glow, ever. Emphasis = weight + size + position (§1.3). Separation from the backdrop = border + drop shadow + alpha floor (§3.3). A “running” dot is a glyph with a word next to it |
| 7 | **Everything centred** (count+timer centred as a pair, panel title centred, empty state centred copy + centred emoji) | Centring is the generator's default for “hero” elements; in a tool it destroys scanning columns and reading order | Left-anchor text/data, right-anchor numbers (§2.2). Centre *only* the empty-state illustration+copy block, and even there the copy is a 14px/600 line + 12px subline, no emoji |
| 8 | **Sub-10px microtype with wide tracking** (`8px; letter-spacing:.2em` labels, 9px hints) at 100% scale | At 70% scale this is 5.6px — unreadable, and it vanishes over white backdrops first. It exists to make screenshots look “refined” | Floors from §4.1: nothing below 10px effective, data nothing below 11.5px. Tracking only on 11px uppercase section heads (+0.04em). Hide hints at small scales instead of shrinking them |
| 9 | **Animation soup**: bobbing pill, rolling digits, spinning loader *and* pulsing dot *and* shimmering skeleton, all looping | Each loop is a small attention tax; together they make the widget the loudest thing on screen permanently. Users hide it within a day — the opposite of glanceable | Motion budget of §5: one mover at a time, transient animations end, ambient motion ≤1.5% scale on a seconds-long period, timer digits never animate. Offline = fully frozen |
| 10 | **Card-per-stat layout**: the panel as a grid of equally-weighted mini-cards (“Sessions 3”, “Tokens 48k”, “Uptime 99%”) with big rounded tiles and generic copy (“Elevate your workflow ✨”) | Dashboard cosplay: c.2023 AI-template energy. In 352px it wastes the width on tile padding and gives every number equal rank, including numbers nobody acts on | One list, one rail, one composer (§2): the panel is a *tool*, not a dashboard. Secondary stats (tokens) demote into meta text. Copy is functional and terse (“No running sessions”, “Waiting for permission”) — no sparkle, no verbs like “elevate/unlock/seamless” |

Honourable mentions that also appear constantly: **all-caps body copy**,
**three different accent colours** (green + amber + sky + red all fighting),
**hard white 1px borders on dark cards** (reads as a sticker, not a surface),
and **perfect symmetry** — pro widgets are slightly asymmetric because they
are anchored to a screen corner and a reading direction (§1.3).

---

## 7. Sources and basis

Directly consulted (URLs fetched for this research):

- Microsoft Learn — *Acrylic material*: transient surfaces only, no multiple
  layered acrylic, no accent text on acrylic, solid fallback when
  transparency/Battery Saver is on.
  https://learn.microsoft.com/en-us/windows/apps/design/style/acrylic
- Microsoft Learn — *System backdrops (Mica/Acrylic)*: Acrylic for flyouts/
  transient UI, Mica for foundations; DesktopAcrylicController thin/base
  kinds.
  https://learn.microsoft.com/en-us/windows/apps/develop/ui/system-backdrops
- Microsoft Learn — *Accessible text requirements*: 4.5:1 minimum for text.
  https://learn.microsoft.com/en-us/windows/apps/design/accessibility/accessible-text-requirements
- VS Code default dark theme values (`editor #1E1E1E`, `menu #252526`,
  `statusBarItem.remoteBackground #16825D`, borders `#303031`/`#454545`).
  https://raw.githubusercontent.com/microsoft/vscode/main/extensions/theme-defaults/themes/dark_vs.json
- Raycast — *A Technical Deep Dive Into the New Raycast* (2026): custom list
  rows, native-feel rules (“no `cursor:pointer`, no web-style hover
  highlights, no flickering on transitions”), translucency of inner panels
  as a deliberate platform concern, acrylic blur-behind coordination on
  WebView2.
  https://www.raycast.com/blog/a-technical-deep-dive-into-the-new-raycast
- Tauri API (docs.rs) — `Window::set_effects` (requires transparent window)
  and `Window::set_shadow` (Windows: undecorated + shadow ⇒ 1px border +
  Win11 rounded corners).
  https://docs.rs/tauri/latest/tauri/window/struct.Window.html

Observed-product patterns (Raycast/Linear/Arc list and menu-bar behaviour,
Windows Widgets cards, Discord overlay voice rail, CS2 HUD layout) are
synthesised from product familiarity, not from vendor spec sheets; all px/hex
values in §§1–5 are recommendations derived from those patterns plus the
computed contrast table in §3.2, and should be validated at
{70%, 100%, 160%} × {white, black, photographic} backgrounds (§4.1) before
locking tokens.

---

## 8. Distilled checklist

1. One winner per surface: pill count wins (20px/700/`#F5F7FA`); timer recedes to 15px mono `--text-2` in a fixed right-aligned 58px slot; words live in the panel, never the pill.
2. Waiting outranks the count (worried cat + amber numeral), offline freezes everything muted — exactly one promotion at a time, never border+glow+colour together.
3. No text on transparent pixels: card `#16181D` at ≥0.88 alpha (default 0.92, ≈13.3:1 primary / 6.0:1 muted over pure white); blur is decoration under that floor, never counted toward contrast.
4. Boundary by border + shadow, not by translucency: 1px `#7A8499` outer border (≥3:1 vs white and black), two-stop drop shadow, 8–12px transparent margin so the shadow never clips.
5. Layering ladder of ≤5 flat steps (`#16181D → #1E2128 → #262B34 → #273142 → #2F3644`); one blurred surface maximum; selection wash + 3px bar is distinct from every status colour.
6. Rows are slots, not strings: 20px glyph + title/meta column + 64px tabular right rail; status = shape + word + colour (never a bare dot); 28px action slot reserved so hover actions never shift layout.
7. Sort by need then age (waiting first, longest-running next); one-line titles; tokens demoted to meta; three full rows visible.
8. Typography floors bind at 70% scale: count ≥14px, timer ≥11px, titles/meta ≥11.5/10.5px effective — scale the chrome, clamp the text, hide hints before shrinking them.
9. Tabular numerals and reserved right-aligned slots everywhere a number changes; timer drops its seconds digit at ≥1h; nothing in the widget may move when a digit flips.
10. Motion budget: one mover at a time, transients end (150ms expand, 120ms crossfade, one 1.6s done beat); ambient motion ≤1.5% on seconds-long periods; waiting-pulse and frozen-offline are the only persistent states; reduced-motion kills all of it.
