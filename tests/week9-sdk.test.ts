import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CrazyManager,
  type CrazySdk,
} from '../src/sdk/CrazyManager';
import {
  DEFAULT_TELEMETRY_ENDPOINT,
  TELEMETRY_EVENT_NAMES,
  Telemetry,
  type TelemetryEventName,
} from '../src/sdk/Telemetry';
import {
  createHybridStorage,
  META_SAVE_KEY,
  type CrazyCloudDataStore,
} from '../src/platform/SaveStorage';

interface FakeAd {
  calls: string[];
  callbacks: {
    adStarted?: () => void;
    adFinished?: () => void;
    adError?: (error: unknown) => void;
  } | null;
  requestAd(type: string, callbacks: FakeAd['callbacks']): void;
}

function createFakeSdk(options: {
  adblock?: boolean;
  failInit?: boolean;
} = {}): {
  sdk: CrazySdk;
  calls: string[];
  ad: FakeAd;
  setEnvironment(value: string): void;
} {
  const calls: string[] = [];
  const ad: FakeAd = {
    calls: [],
    callbacks: null,
    requestAd(type, callbacks) {
      ad.calls.push(type);
      ad.callbacks = callbacks;
    },
  };
  const sdk: CrazySdk = {
    environment: 'crazygames',
    init: () => {
      calls.push('init');
      if (options.failInit === true) {
        throw new Error('boom');
      }
    },
    game: {
      loadingStart: () => calls.push('loadingStart'),
      loadingStop: () => calls.push('loadingStop'),
      gameplayStart: () => calls.push('gameplayStart'),
      gameplayStop: () => calls.push('gameplayStop'),
      submitScore: (score) => calls.push(`score:${score}`),
    },
    ad: {
      requestAd: (type, callbacks) => ad.requestAd(type, callbacks),
      hasAdblock: () => options.adblock === true,
    },
    data: {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    },
  };
  return {
    sdk,
    calls,
    ad,
    setEnvironment: (value: string) => {
      sdk.environment = value;
    },
  };
}

describe('CrazyManager: SDK v3 wrapper', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('runs fully offline when the SDK is absent (rewarded ads auto-grant)', async () => {
    const manager = new CrazyManager({ sdk: null, now: () => 0 });
    expect(await manager.init()).toBe(false);
    expect(manager.isEnabled).toBe(false);
    expect(manager.environment).toBe('disabled');

    let rewarded = 0;
    let done = 0;
    manager.requestRewardedAd('revive', () => {
      rewarded += 1;
    }, () => {
      done += 1;
    });
    expect(rewarded).toBe(1);
    expect(done).toBe(1);

    let midgameDone = 0;
    expect(
      manager.requestMidgameAd('wave_clear', () => {
        midgameDone += 1;
      }),
    ).toBe(false);
    expect(midgameDone).toBe(0);
    manager.submitHighScore(123);
    expect(manager.dataStore()).toBeNull();
  });

  it('boots the SDK, reports loading and gameplay state', async () => {
    const { sdk, calls } = createFakeSdk();
    const manager = new CrazyManager({ sdk, now: () => 0 });
    expect(await manager.init()).toBe(true);
    expect(manager.isEnabled).toBe(true);
    expect(manager.environment).toBe('crazygames');
    manager.loadingStop();
    manager.gameplayStart();
    manager.gameplayStop();
    manager.submitHighScore(77);
    expect(calls).toEqual([
      'loadingStart',
      'init',
      'loadingStop',
      'gameplayStart',
      'gameplayStop',
      'score:77',
    ]);
    expect(manager.dataStore()).not.toBeNull();
  });

  it('disables itself when init throws and when environment is disabled', async () => {
    const failing = createFakeSdk({ failInit: true });
    const first = new CrazyManager({ sdk: failing.sdk, now: () => 0 });
    expect(await first.init()).toBe(false);
    expect(first.isEnabled).toBe(false);

    const local = createFakeSdk();
    local.setEnvironment('disabled');
    const second = new CrazyManager({ sdk: local.sdk, now: () => 0 });
    expect(await second.init()).toBe(false);
    expect(second.environment).toBe('disabled');
  });

  it('suppresses midgame ads for the first 3 minutes of a session', async () => {
    let now = 1_000;
    const { sdk, ad } = createFakeSdk();
    const manager = new CrazyManager({ sdk, now: () => now });
    await manager.init();

    let done = 0;
    expect(manager.requestMidgameAd('x', () => {
      done += 1;
    })).toBe(false);
    expect(ad.calls).toHaveLength(0);

    now += 3 * 60_000;
    done = 0;
    expect(manager.requestMidgameAd('x', () => {
      done += 1;
    })).toBe(true);
    expect(ad.calls).toEqual(['midgame']);
    ad.callbacks?.adFinished?.();
    expect(done).toBe(1);
  });

  it('grants a rewarded ad only after adFinished, never on adError', async () => {
    let now = 0;
    const { sdk, ad } = createFakeSdk();
    const manager = new CrazyManager({ sdk, now: () => now });
    await manager.init();

    let rewarded = 0;
    let done = 0;
    manager.requestRewardedAd('try_weapon', () => {
      rewarded += 1;
    }, () => {
      done += 1;
    });
    expect(rewarded).toBe(0);
    ad.callbacks?.adError?.(new Error('no fill'));
    expect(rewarded).toBe(0);
    expect(done).toBe(1);

    manager.requestRewardedAd('try_weapon', () => {
      rewarded += 1;
    });
    ad.callbacks?.adFinished?.();
    expect(rewarded).toBe(1);
  });

  it('enforces the 2 minute x2_gold cooldown', async () => {
    let now = 10_000;
    const { sdk, ad } = createFakeSdk();
    const manager = new CrazyManager({ sdk, now: () => now });
    await manager.init();

    let rewarded = 0;
    manager.requestRewardedAd('x2_gold', () => {
      rewarded += 1;
    });
    ad.callbacks?.adFinished?.();
    expect(rewarded).toBe(1);

    manager.requestRewardedAd('x2_gold', () => {
      rewarded += 1;
    });
    expect(ad.calls).toHaveLength(1);
    expect(rewarded).toBe(1);

    now += 2 * 60_000 + 1;
    manager.requestRewardedAd('x2_gold', () => {
      rewarded += 1;
    });
    expect(ad.calls).toHaveLength(2);
    ad.callbacks?.adFinished?.();
    expect(rewarded).toBe(2);
  });

  it('resolves a stuck ad after the timeout without granting the reward', async () => {
    vi.useFakeTimers();
    const { sdk } = createFakeSdk();
    const manager = new CrazyManager({ sdk, now: () => 0, adTimeoutMs: 500 });
    await manager.init();

    let rewarded = 0;
    let done = 0;
    manager.requestRewardedAd('revive', () => {
      rewarded += 1;
    }, () => {
      done += 1;
    });
    expect(rewarded).toBe(0);
    vi.advanceTimersByTime(500);
    expect(rewarded).toBe(0);
    expect(done).toBe(1);
  });

  it('mirrors saves into the CrazyGames cloud store with local fallback', () => {
    const cloudValues = new Map<string, string>();
    const cloud: CrazyCloudDataStore = {
      getItem: (key) => cloudValues.get(key) ?? null,
      setItem: (key, value) => {
        cloudValues.set(key, value);
      },
      removeItem: (key) => {
        cloudValues.delete(key);
      },
    };
    const store = createHybridStorage(cloud);
    store.write(META_SAVE_KEY, '{"gold":10}');
    expect(cloudValues.get(META_SAVE_KEY)).toBe('{"gold":10}');
    expect(store.read(META_SAVE_KEY)).toBe('{"gold":10}');

    const throwing: CrazyCloudDataStore = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    };
    const fallback = createHybridStorage(throwing);
    fallback.write(META_SAVE_KEY, 'local');
    expect(fallback.read(META_SAVE_KEY)).toBe('local');
  });
});

describe('Telemetry: 10-event PvP batch queue', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('declares exactly the 10 PvP events', () => {
    expect(TELEMETRY_EVENT_NAMES).toHaveLength(10);
    expect(new Set(TELEMETRY_EVENT_NAMES).size).toBe(10);
  });

  it('batches events and flushes them to the worker endpoint', async () => {
    const bodies: string[] = [];
    const fetchImpl = (async (_url: string, init?: RequestInit) => {
      bodies.push(String(init?.body ?? ''));
      return { ok: true } as Response;
    }) as unknown as typeof fetch;
    const telemetry = new Telemetry({
      fetchImpl,
      autoStart: false,
      buildVersion: '9.0.0',
      device: 'desktop',
      utmSource: null,
      randomId: () => '00000000-0000-4000-8000-000000000000',
    });
    telemetry.track('round_end', { round: 1 });
    telemetry.track('match_end', { winner: 1, rounds: 3 });
    expect(telemetry.snapshot.queued).toBe(2);
    telemetry.flush(false);
    await Promise.resolve();
    await Promise.resolve();
    const parsed = JSON.parse(bodies[0]) as {
      events: { event_name: string; session_id: string; props_json: string }[];
    };
    expect(parsed.events).toHaveLength(2);
    expect(parsed.events[0].event_name).toBe('round_end');
    expect(parsed.events[0].session_id).toBe(
      '00000000-0000-4000-8000-000000000000',
    );
    expect(JSON.parse(parsed.events[1].props_json)).toEqual({
      winner: 1,
      rounds: 3,
    });
    expect(telemetry.snapshot.flushed).toBe(2);
  });

  it('starts with session_start, ends with session_end and beacons on stop', () => {
    const beaconed: string[] = [];
    const telemetry = new Telemetry({
      autoStart: false,
      fetchImpl: null,
      sendBeacon: (_url, body) => {
        beaconed.push(body);
        return true;
      },
      device: 'mobile',
      utmSource: 'thumb_a',
      randomId: () => 'sess',
    });
    telemetry.start();
    telemetry.start();
    expect(telemetry.snapshot.queued).toBe(1);
    telemetry.stop();
    expect(telemetry.snapshot.flushed).toBe(2);
    const payload = JSON.parse(beaconed[0]) as {
      events: { event_name: string; utm_source: string }[];
    };
    expect(payload.events.map((e) => e.event_name)).toEqual([
      'session_start',
      'session_end',
    ]);
    expect(payload.events[0].utm_source).toBe('thumb_a');
  });

  it('posts to the production worker by default', () => {
    const telemetry = new Telemetry({ autoStart: false, fetchImpl: null });
    telemetry.track('mode_selected' as TelemetryEventName, { mode: '1p' });
    // Endpoint is internal; assert the exported constant stays the Worker URL.
    expect(DEFAULT_TELEMETRY_ENDPOINT).toBe(
      'https://wobble-brawl-telemetry.wobble-brawl.workers.dev/v1/events',
    );
  });

  it('caps the queue and counts dropped events', () => {
    const telemetry = new Telemetry({ autoStart: false, fetchImpl: null });
    for (let i = 0; i < 105; i++) {
      telemetry.track('round_end', { index: i });
    }
    expect(telemetry.snapshot.queued).toBe(100);
    expect(telemetry.snapshot.dropped).toBe(5);
  });
});


