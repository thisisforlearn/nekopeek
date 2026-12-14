# Round 1 audit — fix log

Audits: `round1-security.md` (17 findings), `round1-correctness.md` (33),
`round1-ux.md` (32). Dispositions below; "fixed" means code changed and
covered by a gate where practical.

## Security

| ID | Sev | Disposition |
|---|---|---|
| F-01 | P0 | Fixed. Loopback-only allowlist (`is_loopback_url`) for registration/CLI candidates; password only from the same file as its URL (no cross-file pairing); `%TEMP%`/home-root candidates removed. Env override is the sole, explicitly user-configured exception. |
| F-02 | P1 | Fixed. `valid_session_id` charset check + `urlencode()` on prompt/interrupt paths. |
| F-03 | P1 | Fixed. `verify()` requires non-empty version starting with a digit. |
| F-04 | P1 | Fixed. CLI discovery is async (`tokio::process`) with a 2s timeout; negative-result cache (10s) stops respawn-per-poll. |
| F-05 | P1 | Fixed together with F-01 (same-file pairing, loopback filter, plantable locations dropped, 64 KiB file cap). |
| F-06 | P2 | Fixed. Capabilities trimmed to `core:event:allow-listen` + `core:window:allow-start-dragging`; JS `setSize` fallback removed (Rust `resize_window` is the only path). |
| F-07 | P2 | Partially fixed. CSP hardened (`script-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'`). `'unsafe-inline'` kept for styles only: Vite/Tauri style injection in dev + CSSOM-set styles. |
| F-08 | P2 | Fixed. 64 KiB cap on registration files; 4 MiB cap on HTTP bodies (`MAX_BODY_BYTES`). |
| F-09 | P2 | Fixed. Byte-buffered SSE (complete lines only), 45s idle timeout + reconnect re-discovery, dedicated no-timeout client. |
| F-10 | P2 | Fixed. Click-through now applies only after a visible 5s confirm countdown (uncheck cancels); relaunching nekopeek turns it off in Rust and emits `clickthrough-reset`. |
| F-11 | P2 | Fixed. Smoke scan covers the whole repo text tree minus build/cache dirs and also matches base64 forms of the credential. |
| F-12 | P3 | Fixed by construction (password/token are distinct fields; empty values filtered at parse). |
| F-13 | P3 | Fixed. `Endpoint: Debug` derive removed; error bodies truncated (200/300 chars); frontend receives only the source label, never the URL. Full session directory paths remain in the DTO (needed for per-directory permission queries, rendered locally only as a folder name). |
| F-14 | P3 | Fixed. Browser fallback requires explicit `?browser=1` and a digit-version `/api/info`. |
| F-15 | P3 | Fixed. Stored scale/opacity validated + clamped; storage wrapped in try/catch. |
| F-16 | P3 | Wontfix beyond documentation: the only `innerHTML` sink is a compile-time constant authored in this repo (`src/cat.svg`), with no interpolation. |
| F-17 | P3 | Wontfix: prompt/interrupt are local, user-triggered actions in a single-user desktop widget; the 8000-char cap and session-id validation bound the surface. |

## Correctness / performance

| ID | Sev | Disposition |
|---|---|---|
| C-01 | P1 | Fixed. Dedicated `stream_http` client without total timeout + 45s idle timeout in the SSE loop. |
| C-02 | P1 | Fixed. `refreshSeq` sequencing; stale snapshots discarded. |
| C-03 | P1 | Fixed. Fresh cache hits skip network verify; 10s negative cache. |
| C-04 | P1 | Fixed. Per-directory permission queries run concurrently (`join_all`). |
| C-05 | P1 | Fixed (see F-04). |
| C-06 | P1 | Fixed. Clamp guarded when widget exceeds work area. |
| C-07 | P1 | Fixed. `moodFor` priority is now offline > worried > running > done; "done" stamped only when a previously-running session is still listed and now idle in a successful snapshot. `format.test.ts` updated. |
| C-08 | P1 | Improved. Poll is 3s expanded / 8s collapsed (chained timeout, no overlap); list DOM work skipped while collapsed; timer text writes guarded. Remaining idle cost is the CSS animations (see C-23). |
| C-09 | P2 | Fixed (byte-buffered SSE). |
| C-10 | P2 | Partially fixed (byte buffer drains complete lines; multi-line `data:` payloads remain unsupported — the V2 service emits one-line JSON per the API contract research). |
| C-11 | P2 | Partially fixed (debounce already present; backoff reset only after a successful response, kept). |
| C-12 | P2 | Fixed. Partial failures surface via snapshot `error` and distinct empty/error copy in the UI. |
| C-13 | P2 | Wontfix with reason: the service is same-machine, so client and server clocks are the same clock; `server_now_ms` is informational only. |
| C-14 | P2 | Fixed. Selection never silently retargets; ended selection clears with an explanatory composer label. |
| C-15 | P2 | Fixed. In-place row updates when order is unchanged; focus restored by session id when rebuilt. |
| C-16 | P2 | Fixed. Window resize debounced 150ms; font-size applies immediately. |
| C-17 | P2 | Fixed. `snap_corner` now uses the work area (same basis as resize); near-edge anchoring retained. |
| C-18 | P2 | Fixed (see F-15). |
| C-19 | P2 | Fixed. `sending` guard; draft cleared only if unchanged; browser interrupt checks HTTP status. |
| C-20 | P2 | Fixed. Toggles await the Rust command and revert + toast on failure. |
| C-21 | P2 | Fixed (see F-03/F-04). CLI candidates without credentials simply fail verify against an authenticated service and are skipped — registration file is the real path. |
| C-22 | P2 | Fixed for bodies (4 MiB cap). Session list pagination remains a server-side concern; the widget renders what the local service returns. |
| C-23 | P2 | Wontfix: `backdrop-filter` over arbitrary apps is a product requirement (readable pill over any background); area is tiny (≤352×500). |
| C-24..C-33 | P3 | Fixed where cheap (NaN guards in formatters, snap dead-branch removed + unknown corner errors, startup size aligned to 176×76 config). Allocation churn/observability noted, left as-is for this scope. |

## UX / accessibility

| ID | Sev | Disposition |
|---|---|---|
| UX-01 | P0 | Fixed (see F-10). |
| UX-02 | P0 | Fixed. Expand moves focus into the panel; collapse returns focus to the pill button. |
| UX-03 | P0 | Fixed (see C-15). |
| UX-04 | P0 | Fixed. Live region moved outside the panel, always in the tree. |
| UX-05 | P1 | Fixed. No invalid `role=option`; rows are plain buttons with roving tabindex, `aria-current`, arrow/Home/End navigation. |
| UX-06 | P1 | Fixed. Each row has a sentence `aria-label` (title, state word, agent/model, elapsed/tokens); the dot is `aria-hidden`. |
| UX-07 | P1 | Fixed. Single live region, 5s-throttled coalesced announcements; `role=status` removed from panel status. |
| UX-08 | P1 | Fixed. Esc works from the textarea too; Home/End added. |
| UX-09 | P1 | Fixed. Pill text is a focusable button with a stateful label; chevron remains as a secondary control. |
| UX-10 | P1 | Fixed. Opacity floor raised to 70 and applied as background alpha only (text full-strength). |
| UX-11 | P1 | Fixed. Cat mood has text equivalents (pill button label + SVG `aria-label` per state). |
| UX-12 | P1 | Partially fixed. "Cat only" checkbox: collapses to the pill and suppresses non-error toasts/announcements; manual expand remains possible (user intent wins). |
| UX-13 | P1 | Fixed. Offline vs empty vs load-error copy separated; offline keeps last session data out of the list with an explanation. |
| UX-14 | P1 | Partially fixed. Error toasts now show 8s; assertive/live behaviour unchanged (toast is `role=status`). Position still bottom overlay. |
| UX-15 | P1 | Fixed. Composer label includes the target session title; persistent hint line; "Sending…" state. |
| UX-16 | P1 | Partially fixed (documented deviation). Pill reduced 184×88 → 168×66 (cat redrawn in a well-posed loaf/sitting pose from the prototype, ~40px in the pill) and panel widened 332 → 352 (spec 360×500). The spec's 36px-tall pill cannot hold a legible cat plus two text lines; 66px is the smallest readable compromise. |
| UX-17 | P2 | Fixed. Reduced-motion: progress bar static, sleeping z's statically visible. |
| UX-18 | P2 | Partially fixed (debounced resize, C-16). Numeric readout for size not added. |
| UX-19 | P2 | Fixed. Snap group is a radiogroup with `aria-checked` state and labelled buttons. |
| UX-20..UX-29 | P2 | Fixed where cheap (disabled opacity 0.55, progress space reserved, offline timer preserved, toggle failure toasts). Row-height stability and title-attribute dependence accepted. |
| UX-30..UX-32 | P3 | Accepted as-is. |
