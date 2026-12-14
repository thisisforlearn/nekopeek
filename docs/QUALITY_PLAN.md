# nekopeek — Quality Plan

Owner: Vaibhav · Platform: Windows · Stack: Tauri (Rust) + web frontend · Licence: GPL-3.0

A gate passes only when its exact command/checklist item below passes. No gate is waived silently: a waiver requires a linked issue stating risk, owner, and expiry date. `PASS` evidence (command + output, or checklist ticked with screenshot/notes) goes in the PR/release notes.

Standard cited per section. Where this plan is stricter than the standard, this plan governs.

---

## 1. Goals & non-goals

**Standard:** SemVer 2.0.0 (versioning), Conventional Commits 1.0.0 (history), GPL-3.0 (licensing).

### Goals

- [ ] G1 — A tiny, always-on-top Windows widget that reliably shows live OpenCode V2 agent state (running/idle/error/done) without stealing focus or resources.
- [ ] G2 — Zero-warning build on every merge; every failure is loud, local, and reproducible from the commands in §9.
- [ ] G3 — Least-privilege local-only design: no cloud, no telemetry, no remote exposure, no secrets at rest in the repo.
- [ ] G4 — Near-zero idle cost: the widget must be forgettable for hours (§5).

### Non-goals (explicitly out of scope — do not build, do not gate on)

- [ ] N1 — Multi-user, multi-machine, or remote monitoring; LAN/WAN exposure of any API.
- [ ] N2 — Controlling/steering agents, sending prompts, or executing shell commands on the user's behalf.
- [ ] N3 — Cross-platform support (macOS/Linux), mobile, system tray services, auto-update, analytics.
- [ ] N4 — Guaranteeing OpenCode V2 server behaviour; nekopeek only consumes its documented local API and degrades gracefully when it is absent (§3, T4).

### Process gates applying to every change

- [ ] P1 — Commit messages follow Conventional Commits: `type(scope): subject`, type ∈ `feat|fix|docs|refactor|test|chore|perf|ci|build|revert`; breaking change marked `!` or `BREAKING CHANGE:` footer. _Verify:_ `git log --oneline -20` — every entry matches.
- [ ] P2 — Version is SemVer `MAJOR.MINOR.PATCH` in all three places, identical: `Cargo.toml`, `package.json`, `src-tauri/tauri.conf.json`. Tag format: `vMAJOR.MINOR.PATCH` (e.g. `v0.1.0`). _Verify:_ §9, `rel-version`.
- [ ] P3 — One concern per PR; PR description lists every gate in §9 run, with pass/fail.

---

## 2. Correctness gates

**Standard:** Rustfmt, Clippy (`-D warnings` = deny-by-default CI practice), TypeScript `strict` mode.

All must pass with **zero warnings**. A warning is a failure, not a note.

- [ ] C1 — Format check: `cargo fmt --all -- --check` exits 0, no diff.
- [ ] C2 — Clippy clean at deny-warnings: `cargo clippy --locked --all-targets --all-features -- -D warnings` exits 0. No `#[allow(...)]` added without a one-line justification comment naming the lint and reason.
- [ ] C3 — Rust build clean at deny-warnings:
  ```powershell
  $env:RUSTFLAGS="-D warnings"; cargo build --locked --all-targets
  ```
  exits 0. Remove the env var only in a fresh shell afterwards.
- [ ] C4 — TypeScript strict: `tsconfig.json` contains `"strict": true` (checked, not assumed), and `npx tsc --noEmit` exits 0. No `// @ts-ignore` / `any` introduced without justification comment.
- [ ] C5 — Frontend production build succeeds: `npm run build` exits 0.
- [ ] C6 — Joined gate: `cargo build --locked --release` (release profile) exits 0 with no warnings, from a clean tree (`git status --porcelain` empty except intended files).

---

## 3. Testing gates

**Standard:** Rust testing conventions (`#[cfg(test)]`, doc-tests), Vitest/Jest for the web layer.

- [ ] T1 — Unit tests (Rust): `cargo test --locked --all-targets` exits 0; test count does not decrease vs. previous release without a removed-behaviour note in the PR.
- [ ] T2 — Unit tests (web): `npm test` exits 0 (if a test script exists; if none exists, the PR must say so explicitly — absence is recorded, not hidden).
- [ ] T3 — Smoke test (manual, on Windows, release build): launch `nekopeek.exe` from `target/release/` and confirm each item:
  1. Window appears always-on-top, draggable, closable, with no console/debug window.
  2. With OpenCode V2 running: agent state reflects a real session change within 5 s.
  3. With OpenCode V2 stopped: shows a clear "disconnected/retrying" state — no crash, no error dialog loop, no frozen UI.
  4. Kill and relaunch OpenCode V2: widget reconnects without restart.
  5. Minimize/restore and restart the widget: state re-syncs, window position behaves (documented behaviour).
  6. Quit fully: process exits, port/connection released, no zombie process in Task Manager.
- [ ] T4 — Live verification (manual, against the real local OpenCode V2 API — mocks alone never pass this gate): start a real agent task; confirm busy → idle/done (and error, if reproducible) transitions in the widget match the terminal; record date/time, OpenCode version, and outcome in the PR. Mocked-server tests supplement, never replace, T4.
- [ ] T5 — Negative path: point the widget at a wrong/refused port; confirm graceful disconnected state and retry with backoff (§5), no crash, no tight reconnect loop (visible in ≤10 s of observation).

---

## 4. Security gates

**Standard:** OWASP Top 10 (2021) + OWASP ASVS, applied as a local-app profile; RustSec `cargo audit`.

- [ ] S1 — No secrets in tree: `git ls-files` contains no `.env`, `*.key`, `*.pfx`, `*.pem`, or credential file; `.gitignore` lists `.env*`. _Verify:_ `git ls-files | Select-String -Pattern '\.env|\.key$|\.pfx$|\.pem$'` returns nothing.
- [ ] S2 — No hard-coded tokens/keys in source:
  ```powershell
  git grep -n -i -E "(api[_-]?key|secret|access[_-]?token|bearer)\s*[:=]\s*['\"][^'\"]+['\"]"
  ```
  returns no hits (test fixtures with obviously fake values, e.g. `"test-token"`, are named as such in the same line).
- [ ] S3 — Localhost-only API: the OpenCode base URL defaults to `http://127.0.0.1:<port>`; no `0.0.0.0` bind/listen and no non-localhost default host anywhere:
  ```powershell
  git grep -n -E "0\.0\.0\.0" -- ':!docs'
  ```
  returns nothing. Token (if the local API requires one) comes from env/config file outside the repo, never from source.
- [ ] S4 — No shelling out with user/server-supplied text: `git grep -n -E "Command::new|shell:allow|allow-shell-execute|open\(|spawn\("` output is audited line-by-line in the PR. Rules: Tauri shell plugin execute permissions absent by default; any process spawn uses an argument array (never a concatenated shell string); user/LLM/agent text is never interpolated into a command. `shell: true` / `cmd /c` with dynamic input = automatic FAIL.
- [ ] S5 — Dependency audit: `cargo audit` exits 0 (no unaddressed vulnerabilities; advisories require a linked issue + upgrade/fix plan). `npm audit --audit-level=high` exits 0.
- [ ] S6 — WebView hygiene: remote URLs are not loaded into the widget WebView (`tauri.conf.json`/frontend contains no `http://`/`https://` navigation targets except the localhost API base); CSP in `tauri.conf.json` is present and does not contain `*` or `'unsafe-inline'` for scripts without recorded justification.
- [ ] S7 — Input is data, never markup: agent/session text rendered via text nodes/`textContent` (or framework escaping), never `innerHTML`/`dangerouslySetInnerHTML` with server-supplied strings. _Verify:_ `git grep -n -E "innerHTML|dangerouslySetInnerHTML"` — every hit justified in PR or removed.

---

## 5. Performance / resource budget

**Standard:** Tauri/Wry WebView2 sizing practice; Windows idle-process measurement (this plan's numbers govern).

Budget is measured on the release build, idle (OpenCode running, no agent active), over 60 s:

- [ ] R1 — Idle CPU: average CPU < 0.5% of one core over 60 s.
  ```powershell
  $p = Get-Process nekopeek; $c0 = $p.CPU; Start-Sleep 60; $p.Refresh()
  "CPU% over 60s: $([math]::Round((($p.CPU-$c0)/60)*100,2))"
  ```
- [ ] R2 — Memory: working set ≤ 150 MB idle (`(Get-Process nekopeek).WorkingSet64 / 1MB ≤ 150`). Exceeding it requires a linked issue with a profile, not a hope.
- [ ] R3 — Event-driven first: SSE (server-sent events) is the default transport for agent state. Polling is fallback only (SSE unsupported/dropped), and:
  - poll interval ≥ 2000 ms always (`git grep -n "setInterval"` and any Rust `Duration::from_millis` poll timer — every value ≥ 2000, or FAIL);
  - on error/disconnect: exponential backoff starting ≥ 2 s, capped ≥ 30 s, with jitter if implemented — no fixed tight retry;
  - no busy loops: no `loop {}` without sleep/`await`, no 0 ms timers, no spin-waits in Rust or JS.
- [ ] R4 — No work when hidden/unneeded: timers do not fire faster (or at all, if state cannot be shown) when the window is occluded/minimized beyond the §5 R3 minimums; if paused-when-hidden is implemented, resuming re-syncs state within 5 s (checklist item, §3 T3).
- [ ] R5 — Startup: cold launch to first paint ≤ 3 s on the dev machine, recorded in the PR (stopwatch/`Measure-Command`). Regressions > 1 s vs. last release are flagged in the PR.

---

## 6. UX / accessibility gates

**Standard:** WCAG 2.2 AA (W3C). Always-on-top widgets fail accessibility by default if unchecked — every item below is verified, not assumed.

- [ ] A1 — Contrast: normal text ≥ 4.5:1, large text/UI graphics ≥ 3:1 against their background, in every theme/state (busy/idle/error/disabled). Verified with a contrast checker; ratios recorded in PR if a theme changes.
- [ ] A2 — Keyboard: entire widget operable by keyboard alone (focus/Tab order logical, visible focus indicator on every interactive element, Esc/close reachable); no functionality available only via drag — an always-on-top/drag affordance has a keyboard or menu alternative (WCAG 2.2 §2.1.1, 2.4.7).
- [ ] A3 — Target size: every pointer target ≥ 24×24 CSS px (WCAG 2.2 §2.5.8, AA); primary actions ≥ 32×32 px as project practice.
- [ ] A4 — Scaling: UI remains fully usable at 200% Windows display scaling and at 200% browser zoom (no clipped controls, no horizontal scroll for core state).
- [ ] A5 — Motion: honours `prefers-reduced-motion` — pulsing/spinning animations stop or reduce to static state colour/text changes (WCAG §2.3.3 practice, applied as AA gate here).
- [ ] A6 — Screen reader: agent-state changes announced via `aria-live="polite"` region (not assertive spam); status is never conveyed by colour alone — icon/text label accompanies colour (WCAG §1.4.1, 4.1.3).
- [ ] A7 — Focus safety: widget never steals keyboard focus on state change, reconnect, or error; it does not cover the focused window's primary controls at default position/size.
- [ ] A8 — Text: smallest UI text ≥ 12 px at 100% scaling, readable at arm's length for an always-on-top glanceable widget.

---

## 7. Release gates

**Standard:** SemVer 2.0.0 + Conventional Commits; GPL-3.0 for licence text/credits.

A release is cut only when **all** items pass. Audit rounds are by reviewers independent of the change author (for a solo-author project: independent = a reviewer who did not write the code under review; if only one person exists, the round is performed as a cold read of the diff at least 24 h later, with findings written down — and that limitation is stated in the release notes, not hidden).

- [ ] L1 — Three brutal audit rounds completed and recorded (round = full read of the diff + §§2–6 gates re-run by the reviewer):
  1. Round 1 — correctness/security audit (focus: §2, §4; hunts for secret leaks, shell injection, localhost violations).
  2. Round 2 — UX/accessibility + resource audit (focus: §5, §6; hunts for focus theft, colour-only status, polling/busy loops).
  3. Round 3 — release-readiness audit (focus: docs, versioning, licence; re-runs §3 T3 smoke + T4 live verification on the release candidate binary).
  Each round produces a written findings list (severity P0–P3). **All findings are fixed, or** formally wontfixed with a linked issue + rationale approved by the release owner. Zero open P0/P1 at tag time. "No findings" must be written explicitly per round — silence is not a pass.
- [ ] L2 — Smoke test (§3 T3, all 6 steps) passes on the exact release-candidate binary; binary name/version recorded.
- [ ] L3 — Live verification (§3 T4) passes against real OpenCode V2 on the release candidate.
- [ ] L4 — Version sync (P2) verified by the `rel-version` command in §9; git tag `vX.Y.Z` points at the audited commit.
- [ ] L5 — Licence: `LICENSE` is the unmodified GNU GPL-3.0 text; copyright line reads `nekopeek — Copyright (C) 2026 Vaibhav` (update year at first release year); source headers state GPL-3.0 where project practice requires them.
- [ ] L6 — README credits correct (§8 D1) and release notes list: version, SemVer change type, audit-round outcomes (L1), gate results (§9), known issues. No release with a failed §9 command presented as passed.

---

## 8. Documentation gates

**Standard:** project practice — docs are executable claims; any command printed in a doc must run.

- [ ] D1 — `README.md` contains, each verifiable by reading + running: what nekopeek is; prerequisites (Rust, Node, Tauri/Windows tooling, OpenCode V2); install/build/run commands (exact, copy-pasteable); configuration (API base URL, how the token/env is supplied — never a real token); licence (GPL-3.0); credits/author: **Vaibhav**. OpenCode/Tauri mentioned as trademarks/projects of their owners, with no implication of endorsement/affiliation.
- [ ] D2 — Every command in `README.md` and this plan has been run by the author on the current tree within the release cycle; broken commands are docs bugs (P1 severity in an audit round).
- [ ] D3 — `docs/QUALITY_PLAN.md` (this file) is linked from `README.md`.
- [ ] D4 — Changelog/release notes updated per release (Conventional Commits types drive entries; breaking changes flagged).
- [ ] D5 — No stale claims: grep docs for old version numbers/ports/paths after a release (`git grep -n "<old-version>" -- README.md docs/` returns nothing outside history/changelog).

---

## 9. Gate command list (copy-paste, Windows PowerShell, repo root)

Run all; every command must exit 0 / return empty where noted. Record output in the PR.

```powershell
# --- §2 Correctness (zero warnings) ---
cargo fmt --all -- --check
cargo clippy --locked --all-targets --all-features -- -D warnings
$env:RUSTFLAGS="-D warnings"; cargo build --locked --all-targets; Remove-Item Env:RUSTFLAGS
npx tsc --noEmit
npm run build
cargo build --locked --release

# --- §3 Tests ---
cargo test --locked --all-targets
npm test

# --- §4 Security ---
git ls-files | Select-String -Pattern '\.env|\.key$|\.pfx$|\.pem$'          # expect: no output
git grep -n -i -E "(api[_-]?key|secret|access[_-]?token|bearer)\s*[:=]\s*['\"][^'\"]+['\"]"  # expect: no hits
git grep -n -E "0\.0\.0\.0" -- ':!docs'                                       # expect: no hits
git grep -n -E "Command::new|shell:allow|allow-shell-execute"               # expect: audited, none unjustified
git grep -n -E "innerHTML|dangerouslySetInnerHTML"                          # expect: no unjustified hits
cargo audit
npm audit --audit-level=high

# --- §5 Performance (release build, idle, 60 s) ---
$p = Get-Process nekopeek; $c0 = $p.CPU; Start-Sleep 60; $p.Refresh()
"CPU% (60s): $([math]::Round((($p.CPU-$c0)/60)*100,2))"                       # expect: < 0.5
"Working set MB: $([math]::Round($p.WorkingSet64/1MB,1))"                   # expect: <= 150
git grep -n "setInterval"                                                    # expect: every interval >= 2000 ms

# --- §1/§7 Version & release hygiene ---
Select-String -Path Cargo.toml,package.json,src-tauri\tauri.conf.json -Pattern '"?version"?\s*[:=]'  # expect: 3x identical SemVer
git log --oneline -20                                                        # expect: Conventional Commits
git status --porcelain                                                       # expect: clean (release) / only intended files (PR)
```

Manual gates with no command (tick + evidence in PR): §3 T3 smoke (6 steps), §3 T4/T5 live verification, §6 A1–A8 accessibility checklist, §7 L1 three audit rounds, §8 D1–D5 documentation checks.
