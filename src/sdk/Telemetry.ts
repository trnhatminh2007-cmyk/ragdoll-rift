/**
 * Anonymous gameplay telemetry for Ragdoll Rift.
 *
 * Batch-queues the 14 events from `Context.md` §8 in memory and flushes every
 * 15 s (plus on `visibilitychange === 'hidden'` via `sendBeacon`) to the
 * Cloudflare Worker. The payload matches `workers/telemetry-worker.ts`:
 * `{ events: [{ session_id, build_ver, device, utm_source, event_name, props_json }] }`.
 *
 * Zero PII: the session id is random, props are enums/numbers only.
 */

export const TELEMETRY_EVENT_NAMES = [
  'session_start',
  'first_input_latency',
  'mode_selected',
  'round_end',
  'match_end',
  'ad_rewarded_prompt',
  'ad_rewarded_action',
  'ad_midgame_result',
  'fps_degradation',
  'session_end',
] as const;

export type TelemetryEventName = (typeof TELEMETRY_EVENT_NAMES)[number];

export type TelemetryProps = Readonly<
  Record<string, string | number | boolean | null>
>;

export const DEFAULT_TELEMETRY_ENDPOINT =
  'https://wobble-brawl-telemetry.wobble-brawl.workers.dev/v1/events';

const DEFAULT_FLUSH_INTERVAL_MS = 15_000;
const MAX_QUEUE_SIZE = 100;

export interface TelemetryEvent {
  session_id: string;
  build_ver: string;
  device: string;
  utm_source: string | null;
  event_name: TelemetryEventName;
  props_json: string | null;
  created_at: string | null;
}

export interface TelemetryOptions {
  endpoint?: string;
  buildVersion?: string;
  device?: string;
  utmSource?: string | null;
  flushIntervalMs?: number;
  now?: () => number;
  randomId?: () => string;
  fetchImpl?: typeof fetch | null;
  sendBeacon?: ((url: string, body: string) => boolean) | null;
  /** Set false in tests to avoid installing timers/listeners. */
  autoStart?: boolean;
}

export interface TelemetrySnapshot {
  sessionId: string;
  queued: number;
  flushed: number;
  dropped: number;
}

function defaultRandomId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // RFC 4122 v4 fallback for older embedded browsers.
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex: string[] = [];
  for (let i = 0; i < bytes.length; i++) {
    hex.push(bytes[i].toString(16).padStart(2, '0'));
  }
  const joined = hex.join('');
  return `${joined.slice(0, 8)}-${joined.slice(8, 12)}-${joined.slice(12, 16)}-${joined.slice(16, 20)}-${joined.slice(20)}`;
}

function detectDevice(): string {
  if (typeof window === 'undefined') {
    return 'unknown';
  }
  const touch =
    (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) ||
    (typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches);
  return touch ? 'mobile' : 'desktop';
}

function readUtmSource(): string | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const value = new URLSearchParams(window.location.search).get('utm_source');
  return value === null ? null : value.slice(0, 64);
}

export class Telemetry {
  private readonly endpoint: string;
  private readonly buildVersion: string;
  private readonly device: string;
  private readonly utmSource: string | null;
  private readonly flushIntervalMs: number;
  private readonly now: () => number;
  private readonly randomId: () => string;
  private readonly fetchImpl: typeof fetch | null;
  private readonly beaconImpl: ((url: string, body: string) => boolean) | null;
  private readonly autoStart: boolean;

  private sessionId: string;
  private queue: TelemetryEvent[] = [];
  private started = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private visibilityHandler: (() => void) | null = null;
  private flushedCount = 0;
  private droppedCount = 0;

  constructor(options: TelemetryOptions = {}) {
    this.endpoint = options.endpoint ?? DEFAULT_TELEMETRY_ENDPOINT;
    this.buildVersion = options.buildVersion ?? '0.1.0';
    this.device = options.device ?? detectDevice();
    this.utmSource =
      options.utmSource !== undefined ? options.utmSource : readUtmSource();
    this.flushIntervalMs =
      options.flushIntervalMs ?? DEFAULT_FLUSH_INTERVAL_MS;
    this.now = options.now ?? (() => Date.now());
    this.randomId = options.randomId ?? defaultRandomId;
    this.fetchImpl =
      options.fetchImpl ??
      (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
    this.beaconImpl =
      options.sendBeacon ??
      (typeof navigator !== 'undefined' &&
      typeof navigator.sendBeacon === 'function'
        ? (url, body) => navigator.sendBeacon(url, body)
        : null);
    this.autoStart = options.autoStart ?? true;
    this.sessionId = this.randomId();
  }

  get session(): string {
    return this.sessionId;
  }

  get snapshot(): TelemetrySnapshot {
    return {
      sessionId: this.sessionId,
      queued: this.queue.length,
      flushed: this.flushedCount,
      dropped: this.droppedCount,
    };
  }

  start(): void {
    if (this.started) {
      return;
    }
    this.started = true;
    if (this.autoStart && typeof window !== 'undefined') {
      this.visibilityHandler = () => {
        if (document.visibilityState === 'hidden') {
          this.flush(true);
        }
      };
      document.addEventListener('visibilitychange', this.visibilityHandler);
      this.timer = setInterval(() => {
        this.flush(false);
      }, this.flushIntervalMs);
    }
    this.track('session_start', { device: this.device });
  }

  track(name: TelemetryEventName, props?: TelemetryProps): void {
    if (this.queue.length >= MAX_QUEUE_SIZE) {
      this.droppedCount += 1;
      this.queue.shift();
    }
    this.queue.push({
      session_id: this.sessionId,
      build_ver: this.buildVersion,
      device: this.device,
      utm_source: this.utmSource,
      event_name: name,
      props_json: props === undefined ? null : JSON.stringify(props),
      created_at: new Date(this.now()).toISOString(),
    });
  }

  /** Flushes queued events. `beacon` is used for unload/hidden. */
  flush(useBeacon = false): void {
    if (this.queue.length === 0) {
      return;
    }
    const batch = this.queue;
    this.queue = [];
    const body = JSON.stringify({ events: batch });
    if (useBeacon && this.beaconImpl !== null) {
      try {
        if (this.beaconImpl(this.endpoint, body)) {
          this.flushedCount += batch.length;
          return;
        }
      } catch {
        // Fall through to fetch.
      }
    }
    if (this.fetchImpl === null) {
      this.droppedCount += batch.length;
      return;
    }
    try {
      void this.fetchImpl(this.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body,
        keepalive: true,
      })
        .then((response) => {
          if (response.ok) {
            this.flushedCount += batch.length;
          } else {
            this.droppedCount += batch.length;
          }
        })
        .catch(() => {
          this.droppedCount += batch.length;
        });
    } catch {
      this.droppedCount += batch.length;
    }
  }

  stop(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.visibilityHandler !== null) {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
      this.visibilityHandler = null;
    }
    this.track('session_end', {});
    this.flush(true);
    this.started = false;
  }

  destroy(): void {
    this.stop();
    this.queue = [];
  }
}
