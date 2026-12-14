# nekopeek

A tiny always-on-top Windows cat widget that watches your OpenCode V2 agents.

![nekopeek pill floating at the top-right of the screen, showing the cat, running count and longest timer](docs/screenshot.png)

## What it does

- Collapsed pill: cat, running-session count, and the longest-running timer.
- Click to expand: session list showing title, agent, model, elapsed time, and tokens.
- Send a prompt to a selected session, and stop a session with the stop button.
- Cat mood states: sleeping, working, happy, worried, offline.
- Controls for size, opacity, always-on-top, click-through, and corner-snap.
- Drag to move the widget anywhere on the desktop.

## How it talks to OpenCode

nekopeek discovers the local OpenCode V2 service from the shared service file at
`~/.local/state/opencode/service.json`, and authenticates with HTTP Basic auth
(`opencode:<password>`), where the password comes from that file.

Endpoints used:

- `/api/session/active` — active session state
- `/api/session` — session list
- `/api/event` — server-sent events (SSE) for live state changes
- `/api/permission/request` — pending permission requests
- `POST` prompt / interrupt — send a prompt to, or stop, the selected session

Overrides (local environment only):

```powershell
$env:NEKOPEEK_OPENCODE_URL = "http://127.0.0.1:<port>"
$env:NEKOPEEK_OPENCODE_PASSWORD = "<password>"
```

Automatic discovery is loopback-only: the service URL and password are taken
from the same OpenCode service file, non-loopback hosts are rejected, and
redirects are not followed. The two environment variables above are an
explicit, user-configured exception — if you point them at a non-loopback
host, the password is sent there, so only do that on a network you trust.
Passwords are read at runtime and are never stored in this repository.

## Build and run (Windows)

### Prerequisites

- Rust, GNU toolchain `stable-x86_64-pc-windows-gnu` (the default on the
  development machine; `rustc -vV` reports `host: x86_64-pc-windows-gnu`).
- Bun or npm. Bun is required for `tauri dev` / `tauri build` as currently
  configured, because `src-tauri/tauri.conf.json` sets
  `beforeDevCommand` / `beforeBuildCommand` to `bun run dev` / `bun run build`.
  npm can run the frontend scripts in `package.json` (`dev`, `build`,
  `typecheck`, `test`, `tauri`).
- WebView2 runtime (included with Windows 11).
- A running local OpenCode V2 service, for live agent state (the widget shows
  an offline state without it).
- Tip if `C:` is low on space: keep caches on the project drive, e.g.
  `$env:CARGO_HOME = "$PWD\.cargo-home"` and
  `$env:BUN_INSTALL_CACHE_DIR = "$PWD\.bun-cache"` before building.

### Install, develop, build

Run from the repository root in PowerShell:

```powershell
# 1. Install dependencies (Bun shown; or: npm install)
bun install

# 2. Development: starts Vite on http://localhost:1420 and launches the app.
#    The first run downloads crates and compiles Rust, so it shows Cargo
#    progress for several minutes; later runs are incremental.
bun run tauri dev

# 3. Frontend only (type-check + production frontend build into dist/)
bun run build

# 4. Release app: compiles Rust (Cargo progress shown) and bundles the
#    application; output appears under src-tauri/target/release/
#    (nekopeek.exe, plus installers under src-tauri/target/release/bundle/).
bun run tauri build
```

### Quality gates

Gates are defined in [docs/QUALITY_PLAN.md](docs/QUALITY_PLAN.md). Run from the
repository root; every command must exit 0 with no warnings:

```powershell
cargo fmt --all -- --check
cargo clippy --locked --all-targets --all-features -- -D warnings
$env:RUSTFLAGS = "-D warnings"; cargo build --locked --all-targets; Remove-Item Env:RUSTFLAGS
cargo test --locked --all-targets
npx tsc --noEmit
npm test          # runs `vitest run` (package.json "test" script)
npm run build     # tsc --noEmit && vite build
cargo build --locked --release
```

Smoke testing: `scripts/smoke.ps1` verifies the live OpenCode service
(authenticated, password never printed), the built exe, a launch +
window check, and scans the tree for accidentally committed secrets.
Run `pwsh -File scripts/smoke.ps1` after a release build (add
`-SkipExeLaunch` to check everything except the launch step). The manual
checklist in `docs/QUALITY_PLAN.md` section 3 (T3) still applies to the
release candidate.

## Author and official sources

Author: **Vaibhav** (legal name).

Official places where this code is available:

1. GitHub: https://github.com/thisisforlearn/nekopeek (most up-to-date)
2. GitLab: https://gitlab.com/neko-meow/nekopeek
3. By email request: nekomeowpurr@proton.me (primary),
   nekosite@proton.me (backup)

Profiles:

- GitHub: https://github.com/thisisforlearn
- Hugging Face: https://huggingface.co/neko-i-am-a-cat
- GitLab: https://gitlab.com/neko-meow

## Contributing

Contributions are welcome via GitHub (fork / pull request on
https://github.com/thisisforlearn/nekopeek) or by email to
nekomeowpurr@proton.me (backup: nekosite@proton.me). Suggestions are also
welcome by email at the same addresses.

Use Conventional Commits (`type(scope): subject`). All quality gates above
must pass before a change is merged.

## License

GNU General Public License v3.

Copyright (c) 2026 Vaibhav (nekopeek). See `LICENSE` in this repository and
https://www.gnu.org/licenses/gpl-3.0.en.html .

## Platform notes

Built and tested on Windows with the GNU Rust toolchain
(`stable-x86_64-pc-windows-gnu`); no Visual Studio installation is required.

GPU acceleration is not applicable: nekopeek is a UI widget with no compute
workload (no inference, rendering pipeline, or media processing), so iGPU and
Vulkan considerations do not arise.

OpenCode and Tauri are projects of their respective owners; no endorsement or
affiliation is implied.
