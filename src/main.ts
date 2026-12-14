import "./styles.css";
import catSvg from "./cat-v2.svg?raw";
import { fmtElapsed, fmtTokens, moodFor, type CatState } from "./format";

interface SessionView {
  id: string;
  title: string;
  agent: string;
  model_id: string;
  is_running: boolean;
  state_type: string;
  busy_ms: number | null;
  created_ms: number | null;
  updated_ms: number | null;
  tokens_input: number;
  tokens_output: number;
  directory_name: string;
  has_parent: boolean;
}

interface Snapshot {
  online: boolean;
  endpoint: string | null;
  version: string | null;
  pending_permissions: number;
  sessions: SessionView[];
  error: string | null;
  server_now_ms: number;
}

const params = new URLSearchParams(location.search);
const DEMO = params.has("demo");
const hasTauri = "__TAURI_INTERNALS__" in window || "__TAURI__" in window;

const $ = <T extends HTMLElement>(sel: string): T => {
  const el = document.querySelector<T>(sel);
  if (!el) throw new Error(`missing ${sel}`);
  return el;
};

const pillEl = $("#pill");
const panelEl = $("#panel");
const appEl = $("#app");
const countEl = $("#pill-count");
const timerEl = $("#pill-timer");
const badgeEl = $("#pill-badge");
const statusEl = $("#panel-status");
const listEl = $("#session-list");
const emptyEl = $("#empty-state");
const liveEl = $("#live-region");
const progressEl = $("#progress");
const toastEl = $("#toast");
const inputEl = $<HTMLTextAreaElement>("#message-input");
const sendBtn = $<HTMLButtonElement>("#send-btn");
const interruptBtn = $<HTMLButtonElement>("#interrupt-btn");
const targetEl = $("#composer-target");
const sizeRange = $<HTMLInputElement>("#size-range");
const opacityRange = $<HTMLInputElement>("#opacity-range");
const ontopCheck = $<HTMLInputElement>("#ontop-check");
const clickCheck = $<HTMLInputElement>("#clickthrough-check");

// Inject the (constant, authored-here) cat markup into both hosts.
for (const host of document.querySelectorAll(".cat-host")) {
  host.innerHTML = catSvg;
}
pillEl.setAttribute("data-tauri-drag-region", "");
panelEl.querySelector(".panel-head")?.setAttribute("data-tauri-drag-region", "");

const PILL_W = 168;
const PILL_H = 66;
const PANEL_W = 352;
const PANEL_H = 500;

function loadStoredNum(key: string, fallback: number, min: number, max: number): number {
  try {
    const stored = localStorage.getItem(key);
    // Number(null) === 0 would clamp fresh installs to the minimums
    // (round2 N-01) — a missing key must yield the fallback.
    if (stored == null) return fallback;
    const raw = Number(stored);
    if (!Number.isFinite(raw)) return fallback;
    return Math.min(max, Math.max(min, raw));
  } catch {
    return fallback;
  }
}
function storeNum(key: string, value: number): void {
  try {
    localStorage.setItem(key, String(Math.round(value)));
  } catch {
    /* storage unavailable (private mode etc.) — widget still works */
  }
}

let snapshot: Snapshot | null = null;
let expanded = false;
let selectedId: string | null = null;
let everSelected = false;
let scale = loadStoredNum("nekopeek-scale", 100, 70, 160) / 100;
let opacity = loadStoredNum("nekopeek-opacity", 100, 78, 100) / 100;
let clickThroughTimer: number | undefined;
let pollTimer: number | undefined;
let sending = false;
let refreshSeq = 0;
let lastAnnounceAt = 0;
let pendingAnnounce: string | null = null;
let prevRunning = new Set<string>();
let lastDoneAt = 0;
let lastAnnounced = "";
let toastTimer: number | undefined;

let eventDebounce: number | undefined;

let resizeDebounce: number | undefined;

function applyScale(resize = true): void {
  document.documentElement.style.fontSize = `${(16 * scale).toFixed(2)}px`;
  storeNum("nekopeek-scale", scale * 100);
  if (!resize) return;
  // Debounced: the range slider fires continuously; resizing the
  // window under the pointer on every input event fights the user
  // (round1 C-16).
  window.clearTimeout(resizeDebounce);
  resizeDebounce = window.setTimeout(() => void resizeWindow(), 150);
}

function applyOpacity(): void {
  // Background alpha only, text stays at full strength so contrast
  // survives over bright apps (round1 UX-10). Slider range is 78–100.
  // Direct mapping: slider 78–100 renders panel alpha 0.78–1.0.
  const alpha = opacity;
  document.documentElement.style.setProperty("--panel-alpha", alpha.toFixed(2));
  storeNum("nekopeek-opacity", opacity * 100);
}

async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const tauri = (window as unknown as { __TAURI_INTERNALS__?: { invoke: (c: string, a?: unknown) => Promise<T> } })
    .__TAURI_INTERNALS__;
  if (!tauri) throw new Error("Tauri bridge unavailable");
  return tauri.invoke(cmd, args);
}

async function tauriListen(): Promise<void> {
  try {
    const { listen } = await import("@tauri-apps/api/event");
    await listen("opencode-event", () => {
      window.clearTimeout(eventDebounce);
      eventDebounce = window.setTimeout(() => void refresh(), 350);
    });
    // Second launch turns click-through off in Rust; mirror it here.
    await listen("clickthrough-reset", () => {
      clickCheck.checked = false;
      showToast("Click-through turned off.");
    });
  } catch {
    /* browser mode: polling only */
  }
}

async function resizeWindow(): Promise<void> {
  if (!hasTauri || DEMO) return;
  try {
    const w = Math.round((expanded ? PANEL_W : PILL_W) * scale);
    const h = Math.round((expanded ? PANEL_H : PILL_H) * scale);
    await tauriInvoke("resize_window", { width: w, height: h });
  } catch {
    /* Rust window command unavailable — leave size unchanged */
  }
}

function demoSnapshot(): Snapshot {
  const now = Date.now();
  const mk = (
    id: string,
    title: string,
    agent: string,
    model: string,
    running: boolean,
    minutesAgo: number,
    out: number,
  ): SessionView => ({
    id,
    title,
    agent,
    model_id: model,
    is_running: running,
    state_type: running ? "running" : "idle",
    busy_ms: running ? now - minutesAgo * 60_000 : null,
    created_ms: now - (minutesAgo + 9) * 60_000,
    updated_ms: now - 8_000,
    tokens_input: out * 7,
    tokens_output: out,
    directory_name: "mes",
    has_parent: false,
  });
  return {
    online: true,
    endpoint: "demo",
    version: "demo",
    pending_permissions: params.has("worried") ? 1 : 0,
    sessions: [
      mk("ses_demo_1", "Windows opencode animated cat overlay", "build", "muse-ember-1.1-free", true, 12, 816),
      mk("ses_demo_2", "Hunt media core bugs", "general", "muse-ember-1.1-free", true, 4, 13351),
      mk("ses_demo_3", "Review the new parser", "general", "muse-ember-1.1-free", false, 31, 4200),
    ],
    error: null,
    server_now_ms: now,
  };
}

async function browserFetchSnapshot(): Promise<Snapshot> {
  const base = "http://127.0.0.1:28894";
  const now = Date.now();
  const offline: Snapshot = {
    online: false, endpoint: null, version: null, pending_permissions: 0,
    sessions: [], error: "OpenCode service not found (browser demo mode tries 127.0.0.1:28894).", server_now_ms: now,
  };
  try {
    const info = await (await fetch(`${base}/api/info`, { signal: AbortSignal.timeout(2500) })).json();
    if (typeof info.version !== "string" || !/^\d/.test(info.version)) return offline;
    const [activeRaw, sessionsRaw, permRaw] = await Promise.all([
      fetch(`${base}/api/session/active`, { signal: AbortSignal.timeout(2500) }).then((r) => r.json()).catch(() => null),
      fetch(`${base}/api/session`, { signal: AbortSignal.timeout(2500) }).then((r) => r.json()).catch(() => null),
      fetch(`${base}/api/permission/request`, { signal: AbortSignal.timeout(2500) }).then((r) => r.json()).catch(() => 0),
    ]);
    const activeMap = new Map<string, string>();
    const root = (activeRaw && typeof activeRaw === "object" && "data" in activeRaw ? activeRaw.data : activeRaw) as unknown;
    if (root && typeof root === "object" && !Array.isArray(root)) {
      for (const [id, v] of Object.entries(root as Record<string, { type?: string }>)) {
        activeMap.set(id, v?.type ?? "running");
      }
    }
    const arr = (v: unknown): Record<string, unknown>[] =>
      Array.isArray(v) ? (v as Record<string, unknown>[]) : Array.isArray((v as { data?: unknown })?.data) ? ((v as { data: Record<string, unknown>[] }).data) : [];
    const sessions: SessionView[] = arr(sessionsRaw).map((s) => {
      const time = (s.time ?? {}) as Record<string, number | undefined>;
      const tokens = (s.tokens ?? {}) as Record<string, number | undefined>;
      const model = (s.model ?? {}) as Record<string, string | undefined>;
      const loc = (s.location ?? {}) as Record<string, string | undefined>;
      const state = activeMap.get(String(s.id)) ?? "idle";
      return {
        id: String(s.id),
        title: String(s.title ?? "(untitled session)"),
        agent: String(s.agent ?? ""),
        model_id: String(model.id ?? ""),
        is_running: state === "running",
        state_type: state,
        busy_ms: time.busy ?? null,
        created_ms: time.created ?? null,
        updated_ms: time.updated ?? null,
        tokens_input: Number(tokens.input ?? 0),
        tokens_output: Number(tokens.output ?? 0),
        directory_name: (loc.directory ?? "").split(/[\\/]/).filter(Boolean).pop() ?? "",
        has_parent: s.parentID != null,
      };
    });
    sessions.sort((a, b) => Number(b.is_running) - Number(a.is_running) || (b.busy_ms ?? 0) - (a.busy_ms ?? 0));
    return {
      online: true,
      endpoint: base,
      version: typeof info.version === "string" ? info.version : null,
      pending_permissions: Array.isArray(permRaw) ? permRaw.length : Array.isArray(permRaw?.data) ? permRaw.data.length : 0,
      sessions,
      error: null,
      server_now_ms: now,
    };
  } catch {
    return offline;
  }
}

async function fetchSnapshot(): Promise<Snapshot> {
  if (DEMO) return demoSnapshot();
  if (hasTauri) {
    try {
      const snap = await tauriInvoke<Snapshot>("get_snapshot");
      // is_running is already resolved server-side; keep as-is.
      return snap;
    } catch (e) {
      return {
        online: false, endpoint: null, version: null, pending_permissions: 0, sessions: [],
        error: `Backend error: ${String(e)}`, server_now_ms: Date.now(),
      };
    }
  }
  // Browser fallback is dev-only and must be opted into explicitly:
  // unauthenticated calls to a guessed port are not a product feature
  // (round1 F-14). The Tauri build never reaches here.
  if (!params.has("browser")) {
    return {
      online: false, endpoint: null, version: null, pending_permissions: 0, sessions: [],
      error: "OpenCode service not found. Run inside the nekopeek app, or add ?browser=1 for dev mode.",
      server_now_ms: Date.now(),
    };
  }
  return browserFetchSnapshot();
}

// fmtElapsed / fmtTokens / moodFor live in ./format.ts (unit-tested).

function sessionSince(s: SessionView): number | null {
  return s.is_running ? (s.busy_ms ?? s.created_ms) : null;
}

function catStateFor(snap: Snapshot): CatState {
  return moodFor({
    online: snap.online,
    pendingPermissions: snap.pending_permissions,
    anyRunning: snap.sessions.some((s) => s.is_running),
    lastDoneAt,
    now: Date.now(),
  });
}

const MOOD_LABEL: Record<CatState, string> = {
  idle: "Sleeping. No agents running.",
  running: "Working. Agents are running.",
  done: "Just finished a task.",
  worried: "Waiting for your permission.",
  offline: "OpenCode is offline.",
};

let lastCatKey = "";
function setCat(state: CatState): void {
  // Memoized (R3 C-10): tickTimers calls this every 500ms; identical
  // state+counts must not rewrite DOM attributes/labels every tick.
  const runningNow = snapshot?.sessions.filter((s) => s.is_running).length ?? 0;
  const pendingNow = snapshot?.pending_permissions ?? 0;
  const key = `${state}|${runningNow}|${pendingNow}`;
  if (key === lastCatKey) return;
  lastCatKey = key;
  for (const host of document.querySelectorAll(".cat-host")) {
    host.setAttribute("data-state", state);
    const svg = host.querySelector("svg");
    if (svg) svg.setAttribute("aria-label", `nekopeek cat: ${MOOD_LABEL[state]}`);
  }
  const pillButton = $("#pill-button");
  const running = snapshot?.sessions.filter((s) => s.is_running).length ?? 0;
  const pending = snapshot?.pending_permissions ?? 0;
  pillButton.setAttribute(
    "aria-label",
    `nekopeek. ${MOOD_LABEL[state]} ${running} running.` +
      (pending > 0 ? ` ${pending} waiting for permission.` : "") +
      ` Activate to expand the session list.`,
  );
}

const quietCheck = $<HTMLInputElement>("#quiet-check");

let lastToastMsg = "";
let lastToastAt = 0;

function showToast(msg: string, isError = false, force = false): void {
  // Cat-only (quiet) mode suppresses non-error toasts — except safety
  // messages (force), e.g. the click-through countdown (round2).
  if (quietCheck.checked && !isError && !force) return;
  // Identical repeat within 5s: keep the toast visible without
  // re-announcing (setting unchanged text is a no-op for AT anyway).
  const now = Date.now();
  const isRepeat = msg === lastToastMsg && now - lastToastAt < 5000;
  lastToastMsg = msg;
  lastToastAt = now;
  if (isRepeat && !toastEl.hidden) {
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => { toastEl.hidden = true; }, isError ? 8000 : 4000);
    return;
  }
  toastEl.textContent = msg;
  toastEl.classList.toggle("error", isError);
  // Errors route to the assertive alert role; info stays polite (QA P1).
  toastEl.setAttribute("role", isError ? "alert" : "status");
  toastEl.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { toastEl.hidden = true; }, isError ? 8000 : 4000);
}

function metaString(s: SessionView): string {
  const pair = [s.agent, s.model_id.replace(/-free$/, "")].filter(Boolean).join(" / ");
  return [pair, s.directory_name].filter(Boolean).join(", ");
}

function rowAriaLabel(s: SessionView, now: number): string {
  const state = s.is_running ? "running" : "idle";
  const since = sessionSince(s);
  const detail = since != null ? `elapsed ${fmtElapsed(now - since)}` : `${fmtTokens(s.tokens_output)} output tokens`;
  const meta = [s.agent, s.model_id.replace(/-free$/, ""), s.directory_name].filter(Boolean).join(", ");
  return [s.title, state, meta, detail].filter(Boolean).join(". ") + ".";
}

function fillRow(btn: HTMLButtonElement, s: SessionView, now: number): void {
  btn.setAttribute("aria-current", String(s.id === selectedId));
  btn.tabIndex = s.id === selectedId ? 0 : -1;
  // Don't churn the label of the row the user is focused on (QA P1),
  // EXCEPT when its running/idle state flips — that change matters
  // more than the churn (R3). Tracked via dataset.stateType.
  if (document.activeElement !== btn || btn.dataset.stateType !== s.state_type) {
    btn.setAttribute("aria-label", rowAriaLabel(s, now));
  }
  btn.dataset.stateType = s.state_type;
  const title = btn.querySelector(".session-title");
  if (title) title.textContent = s.title;
  const dot = btn.querySelector(".dot");
  if (dot) dot.className = `dot${s.is_running ? " running" : ""}`;
  const leftText = btn.querySelector(".session-meta-left-text");
  if (leftText) {
    leftText.textContent = metaString(s);
  }
  const right = btn.querySelector<HTMLElement>(".elapsed");
  if (right) {
    const since = sessionSince(s);
    if (since != null) {
      right.dataset.since = String(since);
      right.textContent = fmtElapsed(now - since);
    } else if (s.is_running) {
      // Running but the service gave no busy timestamp: say so instead
      // of presenting idle token counts (QA regression F-03).
      delete right.dataset.since;
      right.textContent = "running";
    } else {
      delete right.dataset.since;
      right.textContent = `${fmtTokens(s.tokens_output)} out`;
    }
  }
}

function buildRow(s: SessionView, now: number): HTMLLIElement {
  const li = document.createElement("li");
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "session-item";
  btn.dataset.sessionId = s.id;
  btn.addEventListener("click", () => selectSession(s.id, false));

  const title = document.createElement("div");
  title.className = "session-title";
  const meta = document.createElement("div");
  meta.className = "session-meta";
  const left = document.createElement("span");
  const dot = document.createElement("span");
  dot.className = "dot";
  dot.setAttribute("aria-hidden", "true");
  const leftText = document.createElement("span");
  leftText.className = "session-meta-left-text";
  left.append(dot, leftText);
  const right = document.createElement("span");
  right.className = "elapsed";
  right.setAttribute("aria-hidden", "true"); // visual ticker; row label carries state
  meta.append(left, right);
  btn.append(title, meta);
  fillRow(btn, s, now);
  li.append(btn);
  return li;
}

/**
 * Update the list WITHOUT destroying focus (round1 UX-03/C-15):
 * reuse existing rows when the id order is unchanged; when it changes,
 * rebuild but restore focus to the same session's row if it had focus.
 */
function normalizeRows(): void {
  // Exactly one row is Tab-reachable: the selected one, or the first
  // row when nothing is selected (round2 R2-04: after a selection
  // ends the list must not become unreachable).
  const rows = [...listEl.querySelectorAll<HTMLButtonElement>(".session-item")];
  rows.forEach((b, i) => {
    b.tabIndex = b.dataset.sessionId === selectedId || (selectedId == null && i === 0) ? 0 : -1;
  });
}

function renderSessions(): void {
  const snap = snapshot;
  const now = Date.now();
  const hadListFocus =
    document.activeElement instanceof HTMLElement && listEl.contains(document.activeElement);
  if (!snap || !snap.online || snap.sessions.length === 0) {
    listEl.replaceChildren();
    emptyEl.hidden = false;
    emptyEl.textContent = !snap?.online
      ? "OpenCode isn’t reachable. The cat is offline. It will reconnect on its own."
      : snap.sessions.length === 0 && snap.error
        ? `Couldn’t load sessions. ${snap.error}`
        : "No sessions yet. The cat is napping.";
    updateComposer();
    // Focus was in the (now destroyed) list: park it on the empty
    // state instead of dropping it to <body> (round2 UX-02/UX-22).
    if (hadListFocus) emptyEl.focus({ preventScroll: true });
    return;
  }
  emptyEl.hidden = true;
  const existing = [...listEl.querySelectorAll<HTMLButtonElement>(".session-item")];
  const sameOrder =
    existing.length === snap.sessions.length &&
    existing.every((b, i) => b.dataset.sessionId === snap.sessions[i].id);
  if (sameOrder) {
    snap.sessions.forEach((s, i) => fillRow(existing[i], s, now));
  } else {
    const focusedId =
      document.activeElement instanceof HTMLButtonElement
        ? document.activeElement.dataset.sessionId
        : undefined;
    listEl.replaceChildren(...snap.sessions.map((s) => buildRow(s, now)));
    if (focusedId) {
      const btn = listEl.querySelector<HTMLButtonElement>(`[data-session-id="${CSS.escape(focusedId)}"]`);
      // Session ended under focus: land on the first row, not <body>.
      (btn ?? listEl.querySelector<HTMLButtonElement>(".session-item"))?.focus({ preventScroll: true });
    }
  }
  normalizeRows();
  updateComposer();
}

function selectSession(id: string, focusInput = true): void {
  selectedId = id;
  everSelected = true;
  for (const btn of listEl.querySelectorAll<HTMLButtonElement>(".session-item")) {
    const on = btn.dataset.sessionId === id;
    btn.setAttribute("aria-current", String(on));
    btn.tabIndex = on ? 0 : -1;
  }
  updateComposer();
  if (focusInput) inputEl.focus();
}

function updateComposer(): void {
  const s = snapshot?.sessions.find((x) => x.id === selectedId) ?? null;
  const hasTarget = Boolean(s && snapshot?.online);
  const enabled = hasTarget && !sending;
  const hadInputFocus = document.activeElement === inputEl;
  const hadButtonFocus = document.activeElement === sendBtn || document.activeElement === interruptBtn;
  // Textarea stays enabled while sending (disabling the focused
  // element evicts focus to <body>); only the buttons lock (QA P1).
  inputEl.disabled = !hasTarget;
  sendBtn.disabled = !enabled;
  interruptBtn.disabled = !(enabled && s?.is_running);
  if (hadInputFocus && inputEl.disabled && expanded) {
    const row = listEl.querySelector<HTMLButtonElement>(".session-item");
    if (row) row.focus({ preventScroll: true });
    else emptyEl.focus({ preventScroll: true });
  } else if (hadButtonFocus && (sendBtn.disabled || interruptBtn.disabled) && expanded) {
    // Send/Stop disabled under focus (e.g. after click): park focus
    // in the composer instead of evicting to <body> (R3).
    if (!inputEl.disabled) inputEl.focus({ preventScroll: true });
  }
  targetEl.textContent = s ? `To: ${s.title}` : "Select a session";
  const label = s
    ? `Message to ${s.title}. Enter sends, Shift Enter adds a newline.`
    : "Message to selected session";
  if (inputEl.getAttribute("aria-label") !== label) inputEl.setAttribute("aria-label", label);
}

function renderPill(): void {
  const snap = snapshot;
  if (!snap || !snap.online) {
    countEl.textContent = "Offline";
    timerEl.textContent = "Not found";
    badgeEl.hidden = true;
    return;
  }
  const running = snap.sessions.filter((s) => s.is_running);
  countEl.textContent = running.length === 1 ? "1 running" : `${running.length} running`;
  if (snap.pending_permissions > 0) {
    badgeEl.hidden = false;
    badgeEl.textContent = String(snap.pending_permissions);
    // No title attr: the badge is pointer-events:none (unreachable);
    // the pending count lives in the pill aria-label + status line.
  } else {
    badgeEl.hidden = true;
  }
}

function tickTimers(): void {
  // Offline: leave the pill's "Not found" text alone (UX-24).
  if (!snapshot?.online) return;
  // Re-evaluate mood so "done" expires on time, not at next poll (round2).
  setCat(catStateFor(snapshot));
  const now = Date.now();
  const running = snapshot.sessions.filter((s) => s.is_running);
  let longest: string | null = null;
  let maxElapsed = -1;
  for (const s of running) {
    const since = sessionSince(s);
    if (since != null && now - since > maxElapsed) {
      maxElapsed = now - since;
      longest = fmtElapsed(maxElapsed);
    }
  }
  const pillTimer = longest ?? "";
  if (timerEl.textContent !== pillTimer) timerEl.textContent = pillTimer;
  for (const el of document.querySelectorAll<HTMLElement>("[data-since]")) {
    const since = Number(el.dataset.since);
    if (!Number.isFinite(since)) continue;
    const next = fmtElapsed(now - since);
    if (el.textContent !== next) el.textContent = next;
  }
}

function announce(text: string): void {
  // Throttled + coalesced (min 5s between announcements, round1 UX-07);
  // suppressed entirely in cat-only mode.
  if (quietCheck.checked) return;
  if (text === lastAnnounced) return;
  const wait = Math.max(0, 5000 - (Date.now() - lastAnnounceAt));
  pendingAnnounce = text;
  window.setTimeout(() => {
    if (pendingAnnounce !== text || quietCheck.checked) return;
    pendingAnnounce = null;
    lastAnnounced = text;
    lastAnnounceAt = Date.now();
    liveEl.textContent = text;
  }, wait);
}

let refreshInFlight = false;
let refreshPending = false;
let refreshPromise: Promise<void> | null = null;

async function refreshOnce(): Promise<void> {
  const seq = ++refreshSeq;
  progressEl.classList.add("working");
  try {
    const snap = await fetchSnapshot();
    // Out-of-order guard: a slow older poll must not overwrite newer state.
    if (seq !== refreshSeq) return;
    const runningNow = new Set(snap.sessions.filter((s) => s.is_running).map((s) => s.id));
    // "done" only when a session we SAW running is still listed but idle
    // in a successful online snapshot — not on offline/deletes (C-07).
    if (snap.online && !snap.error) {
      for (const id of prevRunning) {
        const s = snap.sessions.find((x) => x.id === id);
        if (s && !s.is_running) lastDoneAt = Date.now();
      }
    }
    prevRunning = runningNow;
    snapshot = snap;

    if (!snap.online) {
      statusEl.textContent = snap.error ?? "offline";
    } else {
      const running = snap.sessions.filter((s) => s.is_running).length;
      const ver =
        snap.version && /^\d/.test(snap.version)
          ? `v${snap.version}`
          : snap.endpoint ?? "local";
      // Permission clause FIRST when present: it must never be the
      // part that truncates away at the status line's width (R3 UX).
      statusEl.textContent =
        snap.pending_permissions > 0
          ? `${snap.pending_permissions} waiting for permission.`
          : `${ver}, ${running} running, ${snap.sessions.length} total.`;
    }
    setCat(catStateFor(snap));
    renderPill();
    tickTimers();
    // Never silently retarget the composer to a different session
    // (round1 C-14): if the selected session ended, selection clears
    // and the user picks again. Auto-select happens only once ever.
    if (selectedId && !snap.sessions.some((s) => s.id === selectedId)) {
      selectedId = null;
      targetEl.textContent = "Previous session ended. Select a session.";
    }
    if (!everSelected && !selectedId && snap.sessions.length > 0) {
      selectedId = snap.sessions[0].id;
      everSelected = true;
    }
    // Hidden panel: skip list DOM work entirely while collapsed (C-08).
    if (expanded) renderSessions();
    else updateComposer();

    const runningCount = snap.sessions.filter((s) => s.is_running).length;
    announce(
      !snap.online
        ? "OpenCode is offline."
        : snap.pending_permissions > 0
          ? `${snap.pending_permissions} waiting for permission.`
          : runningCount === 1
            ? "1 session running."
            : `${runningCount} sessions running.`,
    );
  } finally {
    if (seq === refreshSeq) progressEl.classList.remove("working");
  }
}

/**
 * Single-flight wrapper (round2/R3): overlapping poll/SSE/manual calls
 * coalesce into at most one queued re-run, and the returned promise
 * resolves only after that re-run too — so `refresh().then(focus)` in
 * setExpanded can never fire against pre-render rows.
 */
function refresh(): Promise<void> {
  if (refreshInFlight && refreshPromise) {
    refreshPending = true;
    return refreshPromise;
  }
  refreshInFlight = true;
  refreshPromise = (async () => {
    try {
      await refreshOnce();
      if (refreshPending) {
        refreshPending = false;
        await refreshOnce();
      }
    } finally {
      refreshInFlight = false;
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

function setExpanded(next: boolean): void {
  expanded = next;
  appEl.dataset.expanded = String(next);
  pillEl.hidden = next;
  panelEl.hidden = !next;
  $("#expand-btn").setAttribute("aria-expanded", String(next));
  $("#collapse-btn").setAttribute("aria-expanded", String(next));
  $("#pill-button").setAttribute("aria-expanded", String(next));
  void resizeWindow();
  restartPoll();
  if (next) {
    // Focus AFTER the refresh renders (round2 QA): focusing a row that
    // the async rebuild is about to replace loses focus to <body>.
    void refresh().then(() => {
      if (!expanded) return;
      const active = document.activeElement;
      if (active === document.body || active === $("#pill-button")) {
        const row =
          listEl.querySelector<HTMLButtonElement>(`[data-session-id="${CSS.escape(selectedId ?? "")}"]`) ??
          listEl.querySelector<HTMLButtonElement>(".session-item");
        // Empty/offline expand: focus the empty state, never a
        // disabled textarea (R3 UX-01: focus() on disabled = <body>).
        (row ?? (inputEl.disabled ? emptyEl : inputEl)).focus({ preventScroll: true });
      }
    });
  } else {
    $("#pill-button").focus({ preventScroll: true });
  }
}

async function sendMessage(text: string): Promise<void> {
  if (!selectedId || sending) return;
  sending = true;
  const sentText = text;
  sendBtn.textContent = "Sending…";
  updateComposer();
  try {
    if (DEMO) {
      await new Promise((r) => setTimeout(r, 350));
    } else if (hasTauri) {
      await tauriInvoke("send_prompt", { sessionId: selectedId, text });
    } else {
      const res = await fetch(`http://127.0.0.1:28894/api/session/${encodeURIComponent(selectedId)}/prompt`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    }
    // Clear only if the user didn't type something new meanwhile.
    if (inputEl.value.trim() === sentText) inputEl.value = "";
    showToast("Message sent to the agent.");
    void refresh();
  } catch (e) {
    showToast(`Could not send: ${String(e)}`, true);
  } finally {
    sending = false;
    sendBtn.textContent = "Send";
    updateComposer();
  }
}

async function interruptSelected(): Promise<void> {
  if (!selectedId || sending) return;
  sending = true;
  updateComposer();
  try {
    let interrupted = true;
    if (DEMO) {
      lastDoneAt = Date.now();
    } else if (hasTauri) {
      interrupted = await tauriInvoke<boolean>("interrupt_session", { sessionId: selectedId });
    } else {
      const res = await fetch(`http://127.0.0.1:28894/api/session/${encodeURIComponent(selectedId)}/interrupt`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    }
    showToast(interrupted ? "Stop sent." : "Nothing was running in that session.");
    void refresh();
  } catch (e) {
    showToast(`Could not stop: ${String(e)}`, true);
  } finally {
    sending = false;
    updateComposer();
  }
}

// ------- wiring -------
$("#expand-btn").addEventListener("click", (e) => {
  // Chevron is aria-hidden + untabbable; don't leave click-focus on it
  // inside the opening panel (R3 UX P2).
  (e.currentTarget as HTMLElement).blur();
  setExpanded(true);
});
$("#collapse-btn").addEventListener("click", () => setExpanded(false));
$("#refresh-btn").addEventListener("click", () => void refresh());
$("#composer").addEventListener("submit", (e) => {
  e.preventDefault();
  const text = inputEl.value.trim();
  if (text) void sendMessage(text);
});
inputEl.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    const text = inputEl.value.trim();
    if (text) void sendMessage(text);
  }
});
interruptBtn.addEventListener("click", () => void interruptSelected());
listEl.addEventListener("keydown", (e) => {
  const items = [...listEl.querySelectorAll<HTMLButtonElement>(".session-item")];
  if (items.length === 0) return;
  const idx = items.findIndex((b) => b.dataset.sessionId === selectedId);
  let next = idx;
  if (e.key === "ArrowDown") next = Math.min(items.length - 1, idx + 1);
  else if (e.key === "ArrowUp") next = Math.max(0, idx - 1);
  else if (e.key === "Home") next = 0;
  else if (e.key === "End") next = items.length - 1;
  else return;
  if (items[next]) {
    e.preventDefault();
    selectSession(items[next].dataset.sessionId ?? "", false);
    items[next].focus();
  }
});

// Esc hierarchy (round2 UX-01): if the click-through countdown is
// running, Esc CANCELS it (and stays in the panel). Otherwise Esc
// collapses from anywhere, including the textarea (round1 UX-08).
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (clickThroughTimer !== undefined) {
    window.clearInterval(clickThroughTimer);
    clickThroughTimer = undefined;
    clickCheck.checked = false;
    showToast("Click-through cancelled.", false, true);
    return;
  }
  if (expanded) setExpanded(false);
});

// The pill text is a real button (round1 UX-09); clicking the pill
// surface (outside the chevron) expands too.
const pillButton = $("#pill-button");
pillButton.addEventListener("click", () => setExpanded(true));
let pillSpaceArmed = false;
pillButton.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    setExpanded(true);
  } else if (e.key === " ") {
    e.preventDefault(); // Space activates on keyup (button pattern)
    pillSpaceArmed = true;
  }
});
pillButton.addEventListener("keyup", (e) => {
  if (e.key === " " && pillSpaceArmed) {
    e.preventDefault();
    pillSpaceArmed = false;
    setExpanded(true);
  }
});
pillEl.addEventListener("click", (e) => {
  if (e.target === pillEl) setExpanded(true);
});

sizeRange.value = String(Math.round(scale * 100));
opacityRange.value = String(Math.round(opacity * 100));
sizeRange.addEventListener("input", () => {
  scale = Number(sizeRange.value) / 100;
  applyScale();
});
opacityRange.addEventListener("input", () => {
  opacity = Number(opacityRange.value) / 100;
  applyOpacity();
});
ontopCheck.addEventListener("change", async () => {
  if (!hasTauri || DEMO) return;
  try {
    await tauriInvoke("set_always_on_top", { enabled: ontopCheck.checked });
  } catch (err) {
    ontopCheck.checked = !ontopCheck.checked;
    showToast(`Could not change always-on-top: ${String(err)}`, true);
  }
});

// Click-through safety (round1 UX-01/F-10): checking the box starts a
// visible 5-second countdown; unchecking before it ends cancels.
// After it applies, relaunching nekopeek (single-instance) turns it
// back off in Rust and emits clickthrough-reset.
clickCheck.addEventListener("change", () => {
  window.clearInterval(clickThroughTimer);
  clickThroughTimer = undefined; // no stale countdown handle (R3 C-08)
  if (!clickCheck.checked) {
    if (hasTauri && !DEMO) {
      void tauriInvoke("set_click_through", { enabled: false }).catch((err) =>
        showToast(`Could not turn click-through off: ${String(err)}`, true),
      );
    }
    return;
  }
  let remaining = 5;
  showToast(`Click-through turns on in ${remaining}s. Uncheck or press Esc to cancel. Relaunching nekopeek also turns it off.`, false, true);
  clickThroughTimer = window.setInterval(() => {
    remaining -= 1;
    if (remaining <= 0) {
      window.clearInterval(clickThroughTimer);
      clickThroughTimer = undefined;
      if (!clickCheck.checked) return;
      if (hasTauri && !DEMO) {
        void tauriInvoke("set_click_through", { enabled: true }).catch((err) => {
          clickCheck.checked = false;
          showToast(`Could not turn click-through on: ${String(err)}`, true);
        });
      }
      return;
    }
    showToast(`Click-through turns on in ${remaining}s. Uncheck or press Esc to cancel.`, false, true);
  }, 1000);
});

quietCheck.addEventListener("change", () => {
  if (quietCheck.checked) {
    pendingAnnounce = null;
    if (expanded) setExpanded(false);
  }
});

const snapButtons = [...document.querySelectorAll<HTMLButtonElement>("[data-snap]")];
for (const btn of snapButtons) {
  btn.addEventListener("click", async () => {
    const corner = btn.dataset.snap ?? "top-right";
    if (hasTauri && !DEMO) {
      try {
        await tauriInvoke("snap_corner", { corner });
      } catch (err) {
        showToast(`Could not snap: ${String(err)}`, true);
        return;
      }
    }
    for (const b of snapButtons) {
      b.setAttribute("aria-checked", String(b === btn));
      b.tabIndex = b === btn ? 0 : -1;
    }
  });
}
// Radiogroup keyboard pattern: arrows move + select (QA P2).
document
  .querySelector<HTMLDivElement>(".snap-row")
  ?.addEventListener("keydown", (e) => {
    if (!["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "Home", "End"].includes(e.key)) return;
    // Index from the FOCUSED button, not aria-checked: checked lags
    // focus while the async snap invoke is in flight (R3 UX).
    const focusedIdx = snapButtons.indexOf(document.activeElement as HTMLButtonElement);
    const idx = focusedIdx >= 0 ? focusedIdx : snapButtons.findIndex((b) => b.getAttribute("aria-checked") === "true");
    let next = idx;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (idx + 1) % snapButtons.length;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (idx - 1 + snapButtons.length) % snapButtons.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = snapButtons.length - 1;
    e.preventDefault();
    snapButtons[next]?.focus();
    snapButtons[next]?.click();
  });

applyScale(false);
applyOpacity();
void (async () => {
  await tauriListen();
  await refresh();
  void resizeWindow();
})();
// Adaptive poll fallback (SSE nudges also trigger refresh): 3s while
// expanded, 8s collapsed. The chain ALWAYS reschedules (round2 N-02:
// one refresh() rejection must never kill polling forever), and
// setExpanded() re-arms it so cadence changes take effect immediately.
let pollGen = 0;
function schedulePoll(): void {
  const gen = pollGen;
  pollTimer = window.setTimeout(async () => {
    try {
      await refresh();
    } catch {
      /* refresh buries its own errors; belt-and-braces */
    } finally {
      // Generation guard (R3 C-01): if restartPoll() fired while this
      // callback was awaiting, ITS schedule owns the chain now — a
      // second schedulePoll() here would double the poll chain forever.
      if (gen === pollGen) schedulePoll();
    }
  }, expanded ? 3000 : 8000);
}
function restartPoll(): void {
  pollGen++;
  window.clearTimeout(pollTimer);
  schedulePoll();
}
schedulePoll();
window.setInterval(tickTimers, 500);
