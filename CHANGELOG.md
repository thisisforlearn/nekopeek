# Changelog

All notable changes to nekopeek are documented here.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
versioning: [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Tiny always-on-top pill (animated SVG cat + running count + longest
  elapsed timer); click to expand the session panel.
- Live OpenCode V2 session list: title, agent, model, directory,
  elapsed/token stats; running sessions first.
- Send a prompt to the selected session and stop it, from the widget.
- Cat mood states driven by real service state: sleeping, working,
  just-finished, needs-permission, offline. The cat is a flat,
  hand-drawn-style SVG drawn as one continuous silhouette (no
  double-stroke seams), with a grounded front paw and tail seated
  behind the body — no gradients or clip-art styling.
- Forest Ink visual design: deep green-black surfaces, warm paper
  text, single sage signal colour. Solid interior fills keep contrast
  AA-rated over any background app; permission badge overlays the
  pill corner so the running count never truncates; session status
  is carried by words and live timers, not colour alone.
- Display controls: widget size slider, opacity, always-on-top toggle,
  click-through toggle, snap-to-corner buttons; drag to move.
- Rust backend with local service discovery (Basic auth from the
  OpenCode service registration file), SSE event nudges with polling
  fallback, and per-directory permission checks.
- Quality gates: rustfmt, Clippy `-D warnings`, Rust + Vitest unit
  tests, strict TypeScript, PowerShell smoke test (`scripts/smoke.ps1`).
- GPL-3.0 license; documentation under `docs/` (quality plan + research).

### Notes

- Builds with the `stable-x86_64-pc-windows-gnu` Rust toolchain — no
  Visual Studio required. No GPU compute workload: this is a UI widget,
  so the iGPU/Vulkan path does not apply.
