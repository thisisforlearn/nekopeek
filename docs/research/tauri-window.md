# nekopeek — Tauri v2 Window Research

Scope: Windows-only Tauri v2 widget window behaviour — frameless, transparent,
always-on-top, off-taskbar, non-resizable, drag-to-move, corner placement,
expand/collapse, scale slider, opacity, click-through, single instance.

All field/method names below were **verified against the live v2 docs**
(docs.tauri.app config reference + JavaScript `window` reference), the JSON
schema served at `https://schema.tauri.app/config/2`, and docs.rs for
`tauri` 2.13.1 / `tauri-utils` 2.11.1 (x86_64-pc-windows-msvc target).
No names are guessed: JSON uses camelCase, Rust struct fields use snake_case,
Rust methods use snake_case, JS methods use camelCase.

## 1. `tauri.conf.json` window fields (v2)

Windows live at `app.windows[]` (`WindowConfig`). Relevant fields:

| JSON (camelCase) | Rust field (`tauri_utils::config::WindowConfig`) | Type / default | nekopeek value | Notes |
|---|---|---|---|---|
| `label` | `label` | string, default `"main"` | `"main"` | Identifier used by `get_webview_window("main")` in Rust / `getCurrentWindow()` in JS. Alphanumeric. |
| `title` | `title` | string, default `"Tauri App"` | `"nekopeek"` | Still set even frameless/titlebar-hidden. |
| `width` / `height` | `width` / `height` | number (f64), default 800/600, **logical px** | `150` / `72` | Initial tiny pill. Logical px ⇒ multiplied by monitor scale factor by Tauri. |
| `x` / `y` | `x` / `y` | number\|null, logical px | omit | Don't hardcode a corner in config: taskbar position + DPI scale unknown. Position in Rust `setup()` from the monitor work area instead (§3). |
| `center` | `center` | bool, default false | omit/false | Mutually exclusive intent with corner placement. |
| `resizable` | `resizable` | bool, default true | `false` | No user drag-resize / no native maximize. Programmatic `set_size` still works — scaling is done in code (§4). |
| `transparent` | `transparent` | bool, default false | `true` | Page itself must also be transparent (`html,body{background:transparent}`); there is no opaque default fill problem once CSS is transparent. |
| `decorations` | `decorations` | bool, default true | `false` | Frameless: no title bar/borders. Move via drag region (§5). |
| `alwaysOnTop` | `always_on_top` | bool, default false | `true` | |
| `alwaysOnBottom` | `always_on_bottom` | bool, default false | omit | Opposite of above; don't set both. |
| `skipTaskbar` | `skip_taskbar` | bool, default false | `true` | Hides taskbar icon on Windows (and Linux). No Alt-Tab/taskbar presence either — an escape hatch (tray/shortcut/single-instance refocus) matters, see §6–7. |
| `shadow` | `shadow` | bool, default true | `false` | Windows caveat from docs: `false` has no effect on a *decorated* window (shadow always on), but ours is undecorated so it takes effect. Conversely `true` on an undecorated window adds a 1px white border and, on Windows 11, rounded corners — so keep `false` for a clean pill. |
| `noRedirectionBitmap` | `no_redirection_bitmap` | bool, default false, **Windows only** | `true` | Sets `WS_EX_NOREDIRECTIONBITMAP`; avoids the white flash before first paint of a transparent window. |
| `visible` | `visible` | bool, default true | `false` | Recommended: create hidden, position in `setup()`, then `show()`. Avoids a flash at (0,0). |
| `focus` | `focus` | bool, default true | `true` | Initial focus. |
| `focusable` | `focusable` | bool, default true | `true` | Keep focusable so inputs/sliders work. |
| `fullscreen` / `maximized` | `fullscreen` / `maximized` | bool, default false | omit | Not used. |
| `minWidth`/`minHeight`, `maxWidth`/`maxHeight` | `min_width`/`min_height`, `max_width`/`max_height` | number\|null, logical px | omit (or generous max) | Optional clamps for programmatic sizing; the scale slider should clamp itself. |
| `preventOverflow` | `prevent_overflow` | bool \| `{width,height}` margin, default null | optional `true` | "Whether or not to prevent the window from overflowing the workarea." A useful safety net, but do **not** rely on it alone for expand-anchoring — clamp manually in Rust (§3). |
| `backgroundColor` | `background_color` | Color\|null | omit/null | Windows: alpha channel is ignored for the window layer. Leave unset and control transparency in CSS; don't set an opaque colour. |
| `windowEffects` | `window_effects` | object\|null | omit | Requires `transparent:true`. Not needed; skip blur/acrylic effects (docs note poor performance while dragging/resizing on some Windows builds). |

Top-level identifiers (also verified):

- `$schema`: `"https://schema.tauri.app/config/2"` — the unversioned URL the
  generator emits; it currently resolves to schema `$id`
  `https://schema.tauri.app/config/2.13.1`. Use the unversioned form so
  patches don't churn the file.
- `identifier` (required): reverse-domain notation, e.g.
  `dev.nekopeek.app` — **placeholder**: use a domain you actually control.
  Only `[A-Za-z0-9.-]` allowed; the template default `com.tauri.dev` is
  **rejected by `tauri build`**. It is the bundle id and the root of the
  WebView2 data directory — changing it later orphans existing user data.
  `bundle.publisher` defaults to the second element of the identifier.
- `productName`: `"nekopeek"` — names installers/install dir on Windows and
  derives the default WiX upgrade code (pin
  `bundle.windows.wix.upgradeCode` explicitly if you ever rename it).
- `version`: semver string, e.g. `"0.1.0"`.

### Minimal example config

```json
{
  "$schema": "https://schema.tauri.app/config/2",
  "productName": "nekopeek",
  "version": "0.1.0",
  "identifier": "dev.nekopeek.app",
  "build": {
    "devUrl": "http://localhost:5173",
    "frontendDist": "../dist"
  },
  "app": {
    "windows": [
      {
        "label": "main",
        "title": "nekopeek",
        "width": 150,
        "height": 72,
        "resizable": false,
        "fullscreen": false,
        "transparent": true,
        "decorations": false,
        "alwaysOnTop": true,
        "skipTaskbar": true,
        "shadow": false,
        "noRedirectionBitmap": true,
        "visible": false,
        "focus": true
      }
    ]
  },
  "bundle": {
    "active": true,
    "targets": ["nsis"],
    "windows": {
      "webviewInstallMode": { "type": "downloadBootstrapper", "silent": true }
    }
  }
}
```

Notes on the snippet: `build.devUrl`/`frontendDist` are whatever your
frontend template generated. `"targets": ["nsis"]` avoids the MSI/WiX path
(which needs the VBSCRIPT optional feature on Windows) until you want it;
`"all"` is valid and adds MSI. `webviewInstallMode` omitted entirely would
give the same `downloadBootstrapper` default.

## 2. Rust window API (verified signatures, tauri 2.13.1)

On `tauri::Window` / `tauri::WebviewWindow` (desktop). All return
`tauri::Result<()>` unless noted.

```rust
use tauri::{LogicalSize, LogicalPosition, PhysicalPosition, Manager};

// fetch (in setup() or a #[tauri::command])
let window = app.get_webview_window("main").expect("main window"); // Manager trait

window.set_size(LogicalSize::new(320.0, 460.0))?;        // set_size<S: Into<Size>>
window.set_position(LogicalPosition::new(100.0, 100.0))?; // set_position<P: Into<Position>>
window.set_always_on_top(true)?;
window.set_skip_taskbar(true)?;
window.set_shadow(false)?;          // desktop; Windows caveat in §1 table
window.set_resizable(false)?;
window.set_decorations(false)?;
window.set_ignore_cursor_events(true)?;  // click-through toggle (§4)
window.set_focus()?;
window.show()?;
window.start_dragging()?;           // programmatic drag (manual drag region)

// getters (return Result<T>)
let pos: PhysicalPosition<i32> = window.outer_position()?;   // physical px
let inner: PhysicalSize<u32> = window.inner_size()?;
let outer = window.outer_size()?;
let scale: f64 = window.scale_factor()?;
let monitor = window.current_monitor()?;          // Option<Monitor>
let primary = window.primary_monitor()?;
let all = window.available_monitors()?;           // Vec<Monitor>
```

`Monitor` (verified): `position() -> &PhysicalPosition<i32>`,
`size() -> &PhysicalSize<u32>`, `work_area() -> &PhysicalRect<i32,u32>`
(fields `position`, `size`), `scale_factor() -> f64`, `name() -> Option<&String>`.
Use **work_area**, not size/position: it excludes the taskbar, which is what
"stay in bounds" means on Windows.

JS equivalents (`@tauri-apps/api/window`, `getCurrentWindow()`, all async):
`setSize(new LogicalSize(w,h))`, `setPosition(new LogicalPosition(x,y))`,
`setAlwaysOnTop(bool)`, `setSkipTaskbar(bool)`, `setShadow(bool)`,
`setResizable(bool)`, `setIgnoreCursorEvents(bool)`, `setFocus()`, `show()`,
`startDragging()`, plus `outerPosition()`, `innerSize()`, `outerSize()`,
`scaleFactor()`, `currentMonitor()`, `primaryMonitor()`, `availableMonitors()`,
`onMoved(handler)`, `onResized(handler)`, `onScaleChanged(handler)`.

### Capabilities (needed for the JS setters)

`core:window:default` only enables getters. Every setter needs its own
permission in a capability for the `main` window, e.g. in
`src-tauri/capabilities/default.json`:

```json
{
  "identifier": "main-capability",
  "windows": ["main"],
  "permissions": [
    "core:window:default",
    "core:window:allow-set-size",
    "core:window:allow-set-position",
    "core:window:allow-set-ignore-cursor-events",
    "core:window:allow-set-always-on-top",
    "core:window:allow-set-shadow",
    "core:window:allow-set-focus",
    "core:window:allow-show",
    "core:window:allow-start-dragging"
  ]
}
```

(If instead your frontend only `invoke()`s your own Rust commands that do
the resizing, those custom commands don't need core:window permissions.)

## 3. Corner placement, expand/collapse anchoring, snap-to-corner

Config `x`/`y` can't know the taskbar or DPI scale, so: create hidden
(`visible:false`), then in `setup()` compute the corner from the monitor
work area in **physical** px, then `show()`. Pattern (bottom-right corner,
12 logical px margin):

```rust
fn clamp_and_place(window: &tauri::WebviewWindow) -> tauri::Result<()> {
    let monitor = window.current_monitor()?.or(window.primary_monitor()?);
    if let Some(m) = monitor {
        let wa = m.work_area();                       // PhysicalRect<i32,u32>
        let scale = window.scale_factor()?;
        let margin = (12.0 * scale).round() as i32;
        let size = window.outer_size()?;              // PhysicalSize<u32>
        let x = wa.position.x + wa.size.width as i32 - size.width as i32 - margin;
        let y = wa.position.y + wa.size.height as i32 - size.height as i32 - margin;
        window.set_position(tauri::PhysicalPosition::new(x, y))?;
    }
    Ok(())
}
```

- **Expand/collapse**: anchor the corner nearest the screen edge, don't just
  `set_size` (that grows down-right from the top-left and can overflow).
  Before resizing, record the anchored point
  (`outer_position + outer_size`, i.e. bottom-right), call `set_size`, then
  `set_position(anchor - new_outer_size)`, then run the clamp above.
- **Clamp on any resize**: clamp `outer_position` into
  `[work_area.position, work_area.position + work_area.size - outer_size]`
  after every programmatic resize and after a drag ends.
- **Snap**: no built-in snap API. Implement it yourself: when movement stops
  (JS `onMoved` debounced ~150–200 ms, or `mouseup` after a manual
  `startDragging()`), if the window's corner is within a threshold
  (e.g. 16 logical px × scale) of a work-area corner/edge, `set_position`
  flush to that corner (keep the same margin convention). Do the geometry
  in Rust (verified `Monitor` fields above) via a small command, or in JS
  with `currentMonitor()`.

## 4. Scale slider, opacity, click-through

- **Scale slider**: there is no widget-scale API; scale the *window*.
  `set_size(LogicalSize::new(320.0 * s, 460.0 * s))` for expanded and
  `150*s × 72*s` for the pill, re-anchor + clamp per §3. With
  `resizable:false` the user can't fight you with native drag-resize.
  Alternative (CSS `transform: scale()` on a fixed-size root) blurs text on
  WebView2 and complicates hit-testing — prefer real window resizing.
- **Opacity slider**: no `setOpacity` window API exists in v2 (checked the
  full JS/Rust method lists). Use CSS: `opacity` on the widget root element.
  Caveat: that fades text/icons too (usually desired for a widget); if only
  the background should fade, use an rgba background colour on the pill/card
  element instead. The window itself stays `transparent:true` either way.
- **Click-through**: Rust `window.set_ignore_cursor_events(true)` /
  JS `getCurrentWindow().setIgnoreCursorEvents(true)` — both verified,
  permission `core:window:allow-set-ignore-cursor-events`.
  **Trap**: while enabled the window receives no mouse events at all, so its
  own toggle can't be clicked back. Provide an escape hatch that doesn't
  depend on clicking the window: tray icon, global shortcut, or the
  single-instance callback (§6). Also note drag-region (§5) is dead while
  click-through is on.

## 5. Drag region (frameless move)

Attribute-based (simplest; no JS needed for the drag itself):

```html
<div data-tauri-drag-region class="pill">…</div>
```

- Applies **only to the element it's on**. Non-interactive children need the
  attribute individually if dragging should start from them; interactive
  children (buttons, inputs, sliders) keep working normally.
- Windows touch/pen: the custom-titlebar guide suggests additionally
  `*[data-tauri-drag-region] { app-region: drag; }` in CSS for touch/pen.
- Manual alternative (gives you a `mouseup` hook for snap-on-release):

```js
import { getCurrentWindow } from "@tauri-apps/api/window";
const el = document.getElementById("pill");
el.addEventListener("mousedown", (e) => {
  if (e.buttons === 1 && e.detail !== 2) getCurrentWindow().startDragging();
});
```

Skip the double-click behaviour from the titlebar tutorial
(`toggleMaximize`) — meaningless for a `resizable:false` widget.
Manual dragging needs `core:window:allow-start-dragging`; the attribute
path needs no JS permission for the drag itself.

## 6. Single instance (`tauri-plugin-single-instance`)

```bash
npm run tauri add single-instance   # JS/CLI projects; otherwise:
cargo add tauri-plugin-single-instance --manifest-path src-tauri/Cargo.toml
```

Cargo dependency is v2 (`tauri-plugin-single-instance = "2"`); crates.io
listed the newest stable 2.x as **2.5.5** (rust_version 1.90) at research
time — check the resolved version's MSRV against your toolchain if Cargo
refuses to build.

Rules (verified on the v2 plugin page):

- **Must be the first plugin registered** on the builder.
- No JS API ⇒ **no capability entries** needed.
- `init` takes a closure `|app, args, cwd|` run when a second instance
  launches and is closed by the plugin.

```rust
use tauri::Manager;

pub fn run() {
    let mut builder = tauri::Builder::default();
    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.show();
                let _ = w.set_focus();
            }
        }));
    }
    builder
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
```

For nekopeek this callback is also your friend for the click-through trap
(§4): a second launch can reset `set_ignore_cursor_events(false)` + focus.
The Linux DBus/snap/flatpak machinery described on the plugin page is
irrelevant on Windows.

## 7. WebView2 on Windows 11

Tauri renders via Microsoft Edge WebView2 on Windows. Verified facts:

- WebView2 Runtime **ships in-box on Windows 11** (and Windows 10 1803+),
  so on a stock Win11 dev machine you can skip installing the Evergreen
  Bootstrapper — the prerequisites page says exactly this.
- But "ships in-box" ≠ guaranteed forever (stripped/LTSC images, runtime
  removed). Installer modes (`bundle.windows.webviewInstallMode`, defaults
  `{type:"downloadBootstrapper", silent:true}`):

  | Mode | Internet needed | Extra size |
  |---|---|---|
  | `downloadBootstrapper` (default) | Yes, only if runtime missing | 0 MB |
  | `embedBootstrapper` | Yes | ~1.8 MB |
  | `offlineInstaller` | No | ~127 MB |
  | `fixedVersion` | No | ~180 MB |
  | `skip` | — | 0 MB, **app breaks if runtime absent** |

  Recommendation: keep the default `downloadBootstrapper`. On Win11 it is a
  no-op when the runtime is present and saves you when it isn't.
  `bundle.windows.minimumWebview2Version` (default null) can force an
  update check if you ever need a minimum runtime version.

## 8. MSVC vs GNU toolchain on Windows — honest trade-off

This machine has both rustup toolchains installed, GNU default:
`stable-x86_64-pc-windows-gnu` (default) and
`stable-x86_64-pc-windows-msvc`.

What the official docs actually say:

- Prerequisites (Windows): install the **Microsoft C++ Build Tools**
  ("Desktop development with C++") + WebView2. That is the documented path.
- Windows Installer guide: *"Tauri officially only supports the MSVC
  Windows target"* (stated for cross-compilation, but indicative of where
  upstream tests/support live).
- `build.windows.staticVCRuntime` (default `true`) statically links the
  Visual C++ runtime — **MSVC targets only**; meaningless under GNU.

| | MSVC (`x86_64-pc-windows-msvc`) | GNU (`x86_64-pc-windows-gnu`, MinGW-w64) |
|---|---|---|
| Upstream support | Officially supported/tested; docs, CI and issue triage assume it | Unsupported; bugs may be closed as wontfix |
| Prerequisites | VS Build Tools C++ workload (large, but one-time); provides `link.exe`/`rc.exe` the build script expects | MinGW-w64 gcc/binutils (`windres`) on PATH; no VS install |
| End-user runtime | `staticVCRuntime:true` ⇒ no VC++ Redistributable dependency | No MSVC CRT; watch for stray MinGW runtime DLL needs from C deps (`dumpbin`/Dependencies check the release exe) |
| C-dependency crates | The ABI most Windows native crates/build scripts target | Works for pure-Rust + `windows-sys` crates, but build scripts that assume MSVC env (some `-sys` crates, prebuilt static libs) can fail or misconfigure; MSVC and GNU objects **cannot be mixed/linked together** |
| Local feel | Familiar default if you already use MSVC Rust elsewhere | Matches your current default toolchain & existing MinGW setup |

**Recommendation:** build releases with MSVC (that's the option you already
accepted), keep GNU as the machine default for other Rust work, and invoke
MSVC per-command with `rustup run` so nothing global changes. GNU is a
reasonable *prototype* path only if you smoke-test the full
`tauri build` **including bundling** — an app that compiles under GNU but
can't bundle, or bundles but hits an MSVC-only dep later, costs more than it
saves. Switching toolchains does not collide: the target triples differ
(`-gnu` vs `-msvc`), so Cargo keeps separate `target/<triple>/` trees.

Exact commands (PowerShell, from the project root; `npm run tauri …` =
the JS CLI, `cargo … tauri …` = the cargo-tauri plugin — both route through
the active toolchain):

```powershell
# --- check what is installed / default
rustup toolchain list
rustup show

# --- GNU (current default) — dev and build
rustup run stable-x86_64-pc-windows-gnu npm run tauri dev
rustup run stable-x86_64-pc-windows-gnu npm run tauri build
cargo +stable-x86_64-pc-windows-gnu tauri build        # if cargo-tauri is installed

# --- MSVC (recommended for release builds) — no global default change
rustup run stable-x86_64-pc-windows-msvc npm run tauri dev
rustup run stable-x86_64-pc-windows-msvc npm run tauri build
cargo +stable-x86_64-pc-windows-msvc tauri build       # if cargo-tauri is installed

# --- sanity checks for each toolchain's linker prerequisites
rustup run stable-x86_64-pc-windows-msvc rustc --print cfg | Select-String target_env  # ="msvc"; needs VS Build Tools with cl/link/rc
gcc --version                                                                             # GNU path needs MinGW-w64 gcc + windres on PATH
```

Notes: `cargo +<toolchain> tauri build` works because `cargo` is a rustup
proxy that sets `RUSTUP_TOOLCHAIN` for the `cargo-tauri` subprocess; the npm
CLI has no `+toolchain` form, hence `rustup run … npm run tauri build`.
Equivalent session-scoped alternative in PowerShell:
`$env:RUSTUP_TOOLCHAIN="stable-x86_64-pc-windows-msvc"`. If MSVC fails with
"linker `link.exe` not found", the VS C++ Build Tools workload isn't
installed/visible — install "Desktop development with C++". Avoid
`rustup default …msvc` unless you want MSVC everywhere. `tauri build
--target x86_64-pc-windows-msvc` additionally requires that target added to
the *active* toolchain (`rustup target add x86_64-pc-windows-msvc`); with a
matching host toolchain it's redundant. MSI bundling additionally needs the
VBSCRIPT optional feature enabled (Settings → Apps → Optional features →
More Windows features); NSIS-only builds skip that requirement.

## Sources (fetched live, v2)

- Config reference + schema: https://v2.tauri.app/reference/config/ · https://schema.tauri.app/config/2
- Window customization / drag region: https://v2.tauri.app/learn/window-customization/
- JS window API: https://v2.tauri.app/reference/javascript/api/namespacewindow/
- Core permissions: https://v2.tauri.app/reference/acl/core-permissions/
- Single instance plugin: https://v2.tauri.app/plugin/single-instance/ · https://crates.io/api/v1/crates/tauri-plugin-single-instance
- Prerequisites (WebView2, C++ Build Tools): https://v2.tauri.app/start/prerequisites/
- Windows installer / WebView2 modes / MSVC support: https://v2.tauri.app/distribute/windows-installer/
- Rust API: https://docs.rs/tauri/2.13.1/x86_64-pc-windows-msvc/tauri/window/struct.Window.html · …/struct.Monitor.html · …/struct.PhysicalRect.html
- Rust config struct: https://docs.rs/tauri-utils/~2/tauri_utils/config/struct.WindowConfig.html

## Summary

1. Window config is `app.windows[0]` in `tauri.conf.json`; JSON camelCase maps to snake_case Rust fields in `tauri_utils::config::WindowConfig`.
2. For nekopeek set `decorations:false`, `transparent:true`, `alwaysOnTop:true`, `skipTaskbar:true`, `shadow:false`, `noRedirectionBitmap:true`, `resizable:false`, `width:150`, `height:72`, `visible:false`.
3. `$schema` is `https://schema.tauri.app/config/2`; `identifier` is required reverse-domain (template default is rejected by `tauri build`) and changing it orphans WebView2 data.
4. Position programmatically in Rust `setup()` from `current_monitor().work_area()` (physical px, excludes taskbar), then `show()` — never hardcode `x`/`y`.
5. Resize with `set_size(LogicalSize)` / `set_position(...)`, re-anchoring the near-screen corner and clamping into the work area after every change; snap-to-corner is a debounced `onMoved` + manual clamp.
6. Rust calls verified: `set_always_on_top`, `set_shadow`, `set_resizable`, `set_skip_taskbar`, `set_ignore_cursor_events`, `start_dragging`, `outer_position/inner_size/scale_factor/current_monitor`; JS setters need individual `core:window:allow-*` capability permissions.
7. Dragging: `<div data-tauri-drag-region>` (per-element only; children need it too), plus `app-region: drag` CSS on Windows for touch/pen, or manual `startDragging()` on mousedown; allow-start-dragging permission required.
8. Scale slider = `set_size` of base×scale (pill and expanded); opacity = CSS only (no window-opacity API); click-through = `set_ignore_cursor_events` but needs a tray/shortcut/second-launch escape hatch since the window can't be clicked back.
9. Single instance: `tauri-plugin-single-instance` v2, registered **first**, no capability needed; its callback should `show()`+`set_focus()` the existing `main` window.
10. Build with MSVC for releases via `rustup run stable-x86_64-pc-windows-msvc npm run tauri build` (officially supported, `staticVCRuntime` default on); GNU is workable for prototyping but unsupported — WebView2 ships with Win11, so keep the default `downloadBootstrapper` installer mode at zero size cost.
