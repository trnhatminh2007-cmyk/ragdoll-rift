/**
 * Week 7 playtest instrumentation (local only).
 *
 * Collects the metrics from Context.md §10.3 without a facilitator:
 * first input latency, max wave, drop-out at waves 1–2, playtime and FPS.
 * Results stay on the machine in `localStorage` and can be copied as text so
 * the tester only has to answer the three replay questions.
 *
 * Enable with `?playtest=1` (or automatically on the dev server). Every other
 * build stays completely inert. No network calls, no PII, no game logic.
 */

export type PlaytestDevice = 'desktop' | 'touch';
export type PlaytestEndReason = 'death' | 'victory' | 'quit' | 'match_end';

export interface PlaytestStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface PlaytestSession {
  label: string;
  sessionId: string;
  build: string;
  device: PlaytestDevice;
  viewport: string;
  startedAtIso: string;
  firstInputLatencyMs: number | null;
  maxWave: number;
  /** Duration of each completed wave, in order. */
  waveDurationsMs: number[];
  deaths: number;
  restarts: number;
  runs: number;
  playtimeMs: number;
  avgFps: number;
  endReason: PlaytestEndReason | null;
  droppedAtWave12: boolean;
}

export interface PlaytestLogOptions {
  storage?: PlaytestStorageLike;
  now?: () => number;
  build?: string;
  label?: string;
  device?: PlaytestDevice;
  viewport?: string;
}

const STORAGE_KEY = 'ragdoll.playtest.sessions.v1';
const MAX_STORED_SESSIONS = 20;
const WAVE_TWO = 2;

function createSessionId(): string {
  const random = Math.random().toString(36).slice(2, 10);
  return `pt-${Date.now().toString(36)}-${random}`;
}

export function detectPlaytestDevice(): PlaytestDevice {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'desktop';
  }
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const touchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0;
  return coarse || touchPoints > 0 ? 'touch' : 'desktop';
}

export class PlaytestLog {
  private readonly storage: PlaytestStorageLike | undefined;
  private readonly now: () => number;
  private readonly session: PlaytestSession;

  private readyAtMs = 0;
  private ready = false;
  private waveStartedAtMs = 0;
  private lastWave = 0;
  private fpsSum = 0;
  private fpsSamples = 0;
  private ended = false;
  private collectRevealed = false;
  private collectToggle: HTMLButtonElement | null = null;

  constructor(options: PlaytestLogOptions = {}) {
    this.storage = options.storage;
    // Wall clock, not performance.now(): a backgrounded or virtualised browser
    // can report page-relative time that drifts from real elapsed time.
    this.now = options.now ?? (() => Date.now());
    this.session = {
      label: options.label ?? 'unlabeled',
      sessionId: createSessionId(),
      build: options.build ?? 'dev',
      device: options.device ?? detectPlaytestDevice(),
      viewport: options.viewport ?? readViewport(),
      startedAtIso: new Date().toISOString(),
      firstInputLatencyMs: null,
      maxWave: 0,
      waveDurationsMs: [],
      deaths: 0,
      restarts: 0,
      runs: 0,
      playtimeMs: 0,
      avgFps: 0,
      endReason: null,
      droppedAtWave12: false,
    };
  }

  /** Called once the first frame is on screen: starts the latency clock. */
  noteReady(): void {
    if (this.ready) {
      return;
    }
    this.ready = true;
    this.readyAtMs = this.now();
    this.waveStartedAtMs = this.readyAtMs;
    this.session.runs = 1;
    // Week 7 playtest fix: testers need the Copy button during play, not only
    // after the run ends.
    this.revealCollectUi();
  }

  /** Called the first time real gameplay input arrives. */
  noteFirstInput(): void {
    if (!this.ready || this.session.firstInputLatencyMs !== null) {
      return;
    }
    this.session.firstInputLatencyMs = Math.max(0, this.now() - this.readyAtMs);
  }

  /** Call every fixed step; records wave duration when the wave changes. */
  setWave(wave: number): void {
    if (wave <= 0) {
      return;
    }
    if (wave === this.lastWave) {
      return;
    }
    const now = this.now();
    if (this.lastWave > 0 && this.lastWave < wave) {
      this.session.waveDurationsMs.push(Math.max(0, now - this.waveStartedAtMs));
    }
    this.waveStartedAtMs = now;
    this.lastWave = wave;
    if (wave > this.session.maxWave) {
      this.session.maxWave = wave;
    }
  }

  noteDeath(): void {
    this.session.deaths += 1;
    if (this.ended) {
      // The run can end in the same fixed step (gameover is detected before the
      // death event is read), so keep the stored copy in sync.
      this.flush();
    }
  }

  noteRestart(): void {
    this.session.restarts += 1;
    this.session.runs += 1;
    this.session.endReason = null;
    this.ended = false;
    this.waveStartedAtMs = this.now();
    this.lastWave = 0;
  }

  noteFps(fps: number): void {
    if (!Number.isFinite(fps) || fps <= 0) {
      return;
    }
    this.fpsSum += fps;
    this.fpsSamples += 1;
    this.session.avgFps = Math.round((this.fpsSum / this.fpsSamples) * 10) / 10;
  }

  /** Closes the current run. Safe to call more than once. */
  noteEnd(reason: PlaytestEndReason): void {
    if (this.ended) {
      return;
    }
    this.ended = true;
    this.session.endReason = reason;
    this.session.droppedAtWave12 = this.session.maxWave <= WAVE_TWO;
    this.session.playtimeMs = Math.max(0, this.now() - this.readyAtMs);
    this.flush();
    this.revealCollectUi();
  }

  getSummary(): PlaytestSession {
    const summary: PlaytestSession = {
      ...this.session,
      waveDurationsMs: [...this.session.waveDurationsMs],
    };
    summary.playtimeMs = this.currentPlaytimeMs();
    return summary;
  }

  private currentPlaytimeMs(): number {
    if (!this.ended && this.ready) {
      return Math.max(0, this.now() - this.readyAtMs);
    }
    return this.session.playtimeMs;
  }

  /** Compact single-line summary plus the per-wave breakdown. */
  toText(): string {
    const s = this.session;
    const latency =
      s.firstInputLatencyMs === null
        ? 'n/a'
        : `${(s.firstInputLatencyMs / 1000).toFixed(2)}s`;
    const lines = [
      `[playtest] label=${s.label} device=${s.device} viewport=${s.viewport} build=${s.build}`,
      `first_input_latency=${latency} max_wave=${s.maxWave} deaths=${s.deaths} restarts=${s.restarts}`,
      `playtime=${formatDuration(this.currentPlaytimeMs())} avg_fps=${s.avgFps} end=${s.endReason ?? 'running'}`,
      `dropout_wave_1_2=${s.maxWave <= WAVE_TWO ? 'YES' : 'no'}`,
    ];
    if (s.waveDurationsMs.length > 0) {
      const waves = s.waveDurationsMs
        .map((ms, index) => `W${index + 1} ${(ms / 1000).toFixed(0)}s`)
        .join(', ');
      lines.push(`waves: ${waves}`);
    }
    return lines.join('\n');
  }

  /**
   * Playtest-only DOM: a small button that opens the log so the tester can
   * copy it into the feedback form. Never created on normal builds.
   */
  revealCollectUi(): void {
    if (this.collectRevealed) {
      return;
    }
    if (typeof document === 'undefined' || document.body === null) {
      return;
    }
    this.collectRevealed = true;

    const wrap = document.createElement('div');
    // Touch builds keep the QA button in the top-right: the bottom-right is
    // where ATTACK/JUMP live, so a bottom-anchored button ate gameplay taps.
    // 96px clears the in-canvas mute pill (top-right) without covering it.
    const placement =
      detectPlaytestDevice() === 'touch'
        ? 'right:10px;top:96px;'
        : 'right:10px;bottom:118px;';
    wrap.style.cssText =
      `position:fixed;${placement}z-index:2147483000;font:12px/1.4 ui-monospace,monospace;color:#dff;`;

    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.textContent = 'Playtest log';
    this.collectToggle = toggle;
    toggle.style.cssText =
      'padding:8px 10px;border-radius:8px;border:1px solid #2f8f6f;background:#08161d;color:#9fe8c8;cursor:pointer;font:600 12px ui-monospace,monospace;';

    const panel = document.createElement('div');
    panel.style.cssText =
      'display:none;margin-top:6px;max-width:min(92vw,520px);background:#08161d;border:1px solid #2f8f6f;border-radius:8px;padding:8px;';

    const caption = document.createElement('div');
    caption.textContent =
      'When you stop: 1) Would you play again? (Yes/Maybe/No) 2) What frustrated you most? 3) What did you like most? Press Copy, then send the text together with your 3 answers.';
    caption.style.cssText =
      'margin-bottom:6px;font:11px/1.4 ui-monospace,monospace;color:#8fc9b4;';

    const textarea = document.createElement('textarea');
    textarea.readOnly = true;
    textarea.spellcheck = false;
    textarea.style.cssText =
      'width:100%;height:118px;box-sizing:border-box;background:#04101a;color:#cfe;border:0;font:11px/1.5 ui-monospace,monospace;resize:vertical;';

    const copy = document.createElement('button');
    copy.type = 'button';
    copy.textContent = 'Copy';
    copy.style.cssText =
      'margin-top:6px;padding:6px 10px;border-radius:6px;border:1px solid #2f8f6f;background:#0e2b26;color:#9fe8c8;cursor:pointer;font:600 11px ui-monospace,monospace;';

    toggle.addEventListener('click', () => {
      const open = panel.style.display === 'block';
      panel.style.display = open ? 'none' : 'block';
      if (!open) {
        textarea.value = this.toText();
        textarea.focus();
        textarea.select();
      }
    });
    copy.addEventListener('click', () => {
      const text = this.toText();
      textarea.value = text;
      textarea.select();
      copy.textContent = 'Copying...';
      void copyText(text).then((ok) => {
        // Clipboard API needs a secure context and permission; when the browser
        // denies it, the textarea is already selected for a manual Ctrl+C.
        copy.textContent = ok ? 'Copied' : 'Select the text, then Ctrl+C';
      });
    });

    panel.append(caption, textarea, copy);
    wrap.append(toggle, panel);
    document.body.appendChild(wrap);
  }

  /** Facilitator shortcut: reveal the UI if needed, then open/close the panel. */
  toggleCollectUi(): void {
    this.revealCollectUi();
    this.collectToggle?.click();
  }

  flush(): void {
    const storage = this.storage;
    if (storage === undefined) {
      return;
    }
    try {
      const summary = this.getSummary();
      const stored = readStoredSessions(storage).filter(
        (entry) => entry.sessionId !== summary.sessionId,
      );
      stored.push(summary);
      storage.setItem(
        STORAGE_KEY,
        JSON.stringify(stored.slice(-MAX_STORED_SESSIONS)),
      );
    } catch {
      // Storage can be full or disabled (private mode): playtest must never crash.
    }
  }
}

function readStoredSessions(storage: PlaytestStorageLike): PlaytestSession[] {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (raw === null) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PlaytestSession[]) : [];
  } catch {
    return [];
  }
}

function readViewport(): string {
  if (typeof window === 'undefined') {
    return 'unknown';
  }
  return `${window.innerWidth}x${window.innerHeight}`;
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}m${sec.toString().padStart(2, '0')}s`;
}

export function isPlaytestEnabled(search: string): boolean {
  if (search.length <= 1) {
    return false;
  }
  const params = new URLSearchParams(search);
  const value = params.get('playtest');
  return value === '1' || value === 'yes' || value === 'true';
}

export interface InstalledPlaytestLog {
  log: PlaytestLog;
  /** Ends the session when the tab closes. */
  dispose(): void;
}

/**
 * Creates the logger when the URL opts in. Exposes `window.__PLAYTEST__` with
 * `text`, `json`, `copy()` and `clear()` so the facilitator can collect data
 * from the tester's device without devtools.
 */
export function installPlaytestLog(
  search: string,
  options: PlaytestLogOptions = {},
): InstalledPlaytestLog | null {
  if (!isPlaytestEnabled(search)) {
    return null;
  }
  const params = new URLSearchParams(search);
  const storage =
    options.storage ??
    (typeof window !== 'undefined' ? window.localStorage : undefined);
  const log = new PlaytestLog({
    ...options,
    storage,
    label: options.label ?? params.get('label') ?? 'unlabeled',
    build: options.build ?? params.get('build') ?? 'dev',
  });
  // Make the log discoverable from the first frame: testers often close the tab
  // right after a run instead of pressing F9, and some never reach gameover.
  log.revealCollectUi();

  const onPageHide = (): void => {
    if (log.getSummary().endReason === null) {
      log.noteEnd('quit');
    }
  };
  // F9 opens the results panel at any time (facilitator shortcut).
  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'F9') {
      e.preventDefault();
      log.toggleCollectUi();
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('keydown', onKeyDown);
    (window as unknown as Record<string, unknown>).__PLAYTEST__ = {
      text: () => log.toText(),
      json: () => JSON.stringify(log.getSummary()),
      show: () => log.revealCollectUi(),
      copy: () => copyText(log.toText()),
      clear: () => {
        try {
          window.localStorage.removeItem(STORAGE_KEY);
        } catch {
          // ignore
        }
      },
    };
  }

  return {
    log,
    dispose: () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('pagehide', onPageHide);
        window.removeEventListener('keydown', onKeyDown);
      }
    },
  };
}

function copyText(text: string): Promise<boolean> {
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard !== undefined &&
    navigator.clipboard !== null &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    return navigator.clipboard.writeText(text).then(
      () => true,
      () => copyTextFallback(text),
    );
  }
  return Promise.resolve(copyTextFallback(text));
}

/**
 * Clipboard API is unavailable on insecure origins and can be denied by
 * permissions. A selected textarea + execCommand still works in those cases;
 * if even that fails, log the text so a facilitator can copy it from devtools.
 */
function copyTextFallback(text: string): boolean {
  if (typeof document === 'undefined' || document.body === null) {
    if (typeof console !== 'undefined') {
      console.info(text);
    }
    return false;
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', 'true');
  area.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
  document.body.appendChild(area);
  let ok = false;
  try {
    area.select();
    ok =
      typeof document.execCommand === 'function' &&
      document.execCommand('copy');
  } catch {
    ok = false;
  }
  area.remove();
  if (!ok && typeof console !== 'undefined') {
    console.info(text);
  }
  return ok;
}
