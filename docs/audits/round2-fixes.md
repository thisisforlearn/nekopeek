# Round 2 audit — fix log

Reports: `round2-security.md`, `round2-correctness.md`, `round2-ux.md`.
Round 1 verification verdicts are in those reports; this log covers the
new findings and the regressions/partials that were actioned.

## Security

| ID | Sev | Disposition |
|---|---|---|
| R2-01 / F-01 | P1 | Fixed. `is_loopback_url` strict-parses: scheme http/https only, no userinfo (`@` rejected), host exactly `127.0.0.1`/`localhost`/`::1` (127.x DNS names and integer/hex forms rejected). Unit-tested bypass corpus. |
| R2-02 / F-04 | P1 | Fixed. Discovery is lazy (file candidate verified first; CLI spawned only on miss/failure), single-flight via `discovery_lock`, CLI child `kill_on_drop(true)` under the 2s timeout, cwd pinned to the user profile. Bare-name PATH resolution remains (documented residual: the CLI is only a fallback; its candidate must still pass loopback + strict `/api/info` verify without credentials). |
| R2-03 | P2 | Fixed. `redirect(Policy::none())` on both reqwest clients; smoke script uses `-MaximumRedirection 0`. |
| R2-04 / F-08 | P2 | Fixed. Bodies are read with a hard cap DURING streaming (`read_limited`, 4 MiB API / 256 KiB verify); registration files capped at 64 KiB via length check before parse (still `read_to_string` — bounded by the subsequent check, file is local). |
| F-12 env token | P3 | Fixed. `NEKOPEEK_OPENCODE_TOKEN` fallback removed; only `NEKOPEEK_OPENCODE_PASSWORD` is honored. |
| SSE flood | P3 | Fixed. Event emits coalesced to at most one per 200ms in Rust. |
| Quiet countdown suppression | P2 | Fixed. Safety toasts bypass quiet mode (`force` flag). |
| Snapshot amplification | P2 | Fixed by single-flight discovery lock + single-flight frontend refresh. |
| build.ps1 unlocked deps | P3 | Fixed. `bun install --frozen-lockfile` step; cargo gates use `--locked`. |
| Smoke step-4 skips | P2 | Fixed. Scan uses `-Force` (hidden files included); base64 forms checked + redacted in `Protect-SecretText`. |
| Smoke `-replace` userinfo | P2 | Fixed. Strict loopback regex validation before any credential is sent. |
| Capabilities/CSP | — | Verified sufficient in R2; no change. Latent `allow-unlisten` risk accepted (single long-lived listener). |

## Correctness / performance

| ID | Sev | Disposition |
|---|---|---|
| N-01 | P2 | Fixed. `loadStoredNum` treats a missing key as the fallback (was clamping fresh installs to minimums). |
| N-02 | P2 | Fixed. Poll chain reschedules in `finally`; `restartPoll()` on expand/collapse applies cadence immediately. |
| N-03 | P2 | Fixed. Interrupt sets/clears the `sending` guard like send. |
| N-04/N-05 | P2 | Fixed. Lazy CLI discovery + single-flight lock; no peer-cache clobber. |
| N-07 | P2 | Fixed (`read_limited`). |
| N-10 | P2 | Fixed. Browser-mode send/interrupt fetches have a 10s `AbortSignal.timeout`. |
| N-13 | P3 | Fixed. Progress element no longer carries `hidden`; visibility is class-driven. |
| SSE backoff on headers | P2 | Fixed. Backoff resets only after a ≥15s-lived or ≥1MB connection; jitter added. |
| Stale-endpoint recovery (~48s worst) | P2 | Fixed. `get_snapshot` invalidates the cached endpoint when both core fetches fail; next poll re-discovers immediately. |
| Mood "done" overstay | P3 | Fixed. `tickTimers` re-evaluates mood every tick. |
| Refresh single-flight | P2 | Fixed. In-flight refresh coalesces to at most one queued rerun. |
| C-11/C-26/C-27/C-29/C-33 etc. | P2/P3 | Partially addressed (emit throttle, bounded reads); the remainder are accepted residuals documented in the R2 report and carried to R3 verification. |

## UX / accessibility

| ID | Sev | Disposition |
|---|---|---|
| R2-01 (P0) | P0 | Fixed. Esc during the click-through countdown cancels the countdown (and does not collapse). Countdown handle cleared on fire. |
| UX-10 floor | P1 | Fixed. Opacity slider minimum 78% (dim text ≥4.5:1 over white at α≈0.757). |
| R2-02 | P1 | Fixed. `#pill-button` added to the no-drag rule; pill `:focus-visible` offset −2px. |
| R2-03/R2-04 | P1 | Fixed. `normalizeRows()` keeps exactly one row Tab-reachable; rebuild restores focus by session id or to the first row; empty/offline transition parks focus on the (now focusable) empty state. |
| R2-05 | P1 | Fixed. Textarea `aria-label` set only on change. |
| R2-07 | P1 | Fixed. Pending announcements re-check quiet at fire time; enabling quiet drops pending announcements. |
| Cat at widget size | — | Partially improved: toe lines hidden, cheeks darkened, handwritten z font, worried brows/mouth bolded in the small header host, permission count added to the panel status line. Residual small-size limits accepted (see R2 report). |
| UX-20/21/22/26 | P2 | Fixed. Snap targets ≥1.6rem, row min-height + inset selection bar, empty state focusable, focus-ring inset in pill. |
| Scale floor | P2 | Fixed. Size slider minimum 70% (was 60%). |
