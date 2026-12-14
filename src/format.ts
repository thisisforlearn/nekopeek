export type CatState = "idle" | "running" | "done" | "worried" | "offline";

/** mm:ss under an hour, h:mm:ss above. Negative/NaN input clamps to 00:00. */
export function fmtElapsed(ms: number): string {
  const safe = Number.isFinite(ms) ? ms : 0;
  const s = Math.max(0, Math.floor(safe / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(sec).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** 999 -> "999", 4200 -> "4.2k", 2_500_000 -> "2.5M". NaN -> "0". */
export function fmtTokens(n: number): string {
  const safe = Number.isFinite(n) ? n : 0;
  if (safe >= 1_000_000) return `${(safe / 1_000_000).toFixed(1)}M`;
  if (safe >= 1_000) return `${(safe / 1_000).toFixed(1)}k`;
  return String(Math.max(0, Math.round(safe)));
}

export interface MoodInput {
  online: boolean;
  pendingPermissions: number;
  anyRunning: boolean;
  /** ms epoch of the last running->finished transition (0 = never). */
  lastDoneAt: number;
  now: number;
}

/**
 * Single source of truth for cat mood.
 * Priority: offline > worried > running > done > idle.
 * Running outranks done: if anything is still working, the cat is
 * working — "done" only shows in the quiet moment after the last
 * session finishes (round1 C-07).
 */
export function moodFor(input: MoodInput): CatState {
  if (!input.online) return "offline";
  if (input.pendingPermissions > 0) return "worried";
  if (input.anyRunning) return "running";
  if (input.lastDoneAt > 0 && input.now - input.lastDoneAt < 12_000) return "done";
  return "idle";
}
