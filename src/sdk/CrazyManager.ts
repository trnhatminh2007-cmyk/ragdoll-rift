/**
 * CrazyGames SDK v3 wrapper.
 *
 * Every call into `window.CrazyGames.SDK` is feature-detected and wrapped in
 * try/catch so the game runs identically when the SDK is absent (local dev,
 * AdBlock, or `environment === 'disabled'`): rewarded ads auto-grant, midgame
 * ads are skipped and scores are only stored locally.
 *
 * The manager is deliberately DOM-free and dependency-free so it can be unit
 * tested with an injected fake SDK.
 */

export type CrazyEnvironment = 'crazygames' | 'local' | 'disabled';

export interface CrazyAdCallbacks {
  adStarted?: () => void;
  adFinished?: () => void;
  adError?: (error: unknown) => void;
}

export interface CrazySdkDataStore {
  getItem?(key: string): string | null;
  setItem?(key: string, value: string): void;
  removeItem?(key: string): void;
}

export interface CrazySdkGame {
  loadingStart?(): void;
  loadingStop?(): void;
  gameplayStart?(): void;
  gameplayStop?(): void;
  submitScore?(score: number): void;
  happytime?(): void;
}

export interface CrazySdkAd {
  requestAd?(type: 'midgame' | 'rewarded', callbacks: CrazyAdCallbacks): void;
  hasAdblock?(): boolean;
}

export interface CrazySdk {
  init?(): Promise<void> | void;
  environment?: string;
  game?: CrazySdkGame;
  ad?: CrazySdkAd;
  data?: CrazySdkDataStore;
}

declare global {
  interface Window {
    CrazyGames?: { SDK?: CrazySdk };
  }
}

export type RewardedPlacement =
  | 'revive'
  | 'reroll'
  | 'try_weapon'
  | 'x2_gold'
  | 'weapon_unlock';

export interface CrazyManagerOptions {
  /** Injected SDK for tests; defaults to `window.CrazyGames?.SDK`. */
  sdk?: CrazySdk | null;
  now?: () => number;
  /** Ad request safety timeout. CrazyGames requires the game to keep running. */
  adTimeoutMs?: number;
  /** Midgame ads are suppressed for the first minutes of a session. */
  midgameUnlockMs?: number;
  /** Per-placement rewarded cooldown (x2_gold game design rule). */
  rewardedCooldownMs?: Partial<Record<RewardedPlacement, number>>;
  /** X2 gold is the only placement with a design cooldown. */
  onAdBlocked?: () => void;
}

const DEFAULT_AD_TIMEOUT_MS = 45_000;
const DEFAULT_MIDGAME_UNLOCK_MS = 3 * 60_000;
const DEFAULT_REWARDED_COOLDOWN_MS = 2 * 60_000;

export class CrazyManager {
  private readonly sdk: CrazySdk | null;
  private readonly now: () => number;
  private readonly adTimeoutMs: number;
  private readonly midgameUnlockMs: number;
  private readonly rewardedCooldowns: Record<RewardedPlacement, number>;
  private readonly onAdBlocked: (() => void) | null;

  private initialized = false;
  private enabled = false;
  private adBlocked = false;
  private adInFlight = false;
  private sessionStartMs = 0;
  private readonly rewardedLastAtMs: Record<RewardedPlacement, number> = {
    revive: -Infinity,
    reroll: -Infinity,
    try_weapon: -Infinity,
    x2_gold: -Infinity,
    weapon_unlock: -Infinity,
  };

  constructor(options: CrazyManagerOptions = {}) {
    const injected =
      options.sdk !== undefined
        ? options.sdk
        : typeof window !== 'undefined'
          ? (window.CrazyGames?.SDK ?? null)
          : null;
    this.sdk = injected ?? null;
    this.now = options.now ?? (() => Date.now());
    this.adTimeoutMs = options.adTimeoutMs ?? DEFAULT_AD_TIMEOUT_MS;
    this.midgameUnlockMs = options.midgameUnlockMs ?? DEFAULT_MIDGAME_UNLOCK_MS;
    this.onAdBlocked = options.onAdBlocked ?? null;
    this.rewardedCooldowns = {
      revive: options.rewardedCooldownMs?.revive ?? 0,
      reroll: options.rewardedCooldownMs?.reroll ?? 0,
      try_weapon: options.rewardedCooldownMs?.try_weapon ?? 0,
      x2_gold: options.rewardedCooldownMs?.x2_gold ?? DEFAULT_REWARDED_COOLDOWN_MS,
      weapon_unlock: options.rewardedCooldownMs?.weapon_unlock ?? 0,
    };
    this.sessionStartMs = this.now();
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  get isInitialized(): boolean {
    return this.initialized;
  }

  get isAdBlocked(): boolean {
    return this.adBlocked;
  }

  get environment(): CrazyEnvironment {
    if (!this.enabled) {
      return 'disabled';
    }
    const raw = this.sdk?.environment;
    return raw === 'crazygames' ? 'crazygames' : 'local';
  }

  /** Called before the SDK init, per the CrazyGames loading contract. */
  loadingStart(): void {
    this.safeCall(() => this.sdk?.game?.loadingStart?.());
  }

  loadingStop(): void {
    this.safeCall(() => this.sdk?.game?.loadingStop?.());
  }

  /** Boots the SDK once. Never throws; returns whether the SDK is usable. */
  async init(): Promise<boolean> {
    if (this.initialized) {
      return this.enabled;
    }
    this.initialized = true;
    this.sessionStartMs = this.now();
    this.loadingStart();
    if (this.sdk === null) {
      this.enabled = false;
      return false;
    }
    try {
      await this.sdk.init?.();
    } catch {
      this.enabled = false;
      return false;
    }
    const environment = this.sdk.environment;
    this.enabled = environment !== 'disabled';
    if (this.enabled) {
      this.adBlocked = this.safeBoolean(() => this.sdk?.ad?.hasAdblock?.());
      if (this.adBlocked) {
        this.onAdBlocked?.();
      }
    }
    return this.enabled;
  }

  gameplayStart(): void {
    if (!this.enabled) {
      return;
    }
    this.safeCall(() => this.sdk?.game?.gameplayStart?.());
  }

  gameplayStop(): void {
    if (!this.enabled) {
      return;
    }
    this.safeCall(() => this.sdk?.game?.gameplayStop?.());
  }

  /** Returns false when the request was skipped (disabled, adblock, cooldown). */
  requestMidgameAd(trigger: string, onDone: () => void): boolean {
    void trigger;
    if (!this.canShowAd()) {
      return false;
    }
    if (this.now() - this.sessionStartMs < this.midgameUnlockMs) {
      return false;
    }
    return this.runAdRequest('midgame', () => {}, onDone);
  }

  /**
   * Rewarded ad. When the SDK is disabled or blocked, the reward is granted
   * immediately so the design never soft-locks behind an unavailable ad.
   */
  requestRewardedAd(
    placement: RewardedPlacement,
    onReward: () => void,
    onDone?: () => void,
  ): void {
    const done = onDone ?? (() => {});
    if (!this.enabled || this.adBlocked) {
      onReward();
      done();
      return;
    }
    const cooldown = this.rewardedCooldowns[placement];
    if (cooldown > 0 && this.now() - this.rewardedLastAtMs[placement] < cooldown) {
      done();
      return;
    }
    if (this.adInFlight) {
      done();
      return;
    }
    const requested = this.runAdRequest(
      'rewarded',
      () => {
        this.rewardedLastAtMs[placement] = this.now();
        onReward();
      },
      done,
    );
    // A rewarded request that never reaches the SDK is treated as an adblock /
    // unavailable-ad case: grant the reward so the flow never soft-locks.
    if (!requested) {
      onReward();
      done();
    }
  }

  /** Fire-and-forget score submission; local builds skip it silently. */
  submitHighScore(score: number): void {
    if (!this.enabled) {
      return;
    }
    this.safeCall(() => this.sdk?.game?.submitScore?.(score));
  }

  /** Storage adapter backed by `SDK.data` when available. */
  dataStore(): CrazySdkDataStore | null {
    return this.enabled ? (this.sdk?.data ?? null) : null;
  }

  destroy(): void {
    this.enabled = false;
    this.initialized = false;
    this.adInFlight = false;
  }

  private canShowAd(): boolean {
    if (!this.enabled || this.adBlocked || this.adInFlight) {
      return false;
    }
    const requestAd = this.sdk?.ad?.requestAd;
    return typeof requestAd === 'function';
  }

  private runAdRequest(
    type: 'midgame' | 'rewarded',
    onSuccess: () => void,
    onDone: () => void,
  ): boolean {
    const ad = this.sdk?.ad;
    const requestAd = ad?.requestAd;
    if (typeof requestAd !== 'function') {
      return false;
    }
    this.adInFlight = true;
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const finish = (rewarded: boolean): void => {
      if (settled) {
        return;
      }
      settled = true;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      this.adInFlight = false;
      if (rewarded) {
        onSuccess();
      }
      onDone();
    };
    // The SDK is required to keep the game running and to always call back.
    // A 45 s safety timeout resolves the promise even if it never does.
    timer = setTimeout(() => {
      finish(false);
    }, this.adTimeoutMs);
    try {
      requestAd.call(ad, type, {
        adStarted: () => {},
        adFinished: () => {
          finish(true);
        },
        adError: () => {
          finish(false);
        },
      });
    } catch {
      // Treat a throwing SDK as "ad unavailable"; the caller falls back to
      // granting the reward / continuing the game.
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      settled = true;
      this.adInFlight = false;
      return false;
    }
    return true;
  }

  private safeCall(fn: () => void): void {
    try {
      fn();
    } catch {
      // The SDK is best-effort; never break the game loop.
    }
  }

  private safeBoolean(fn: () => boolean | undefined): boolean {
    try {
      return fn() === true;
    } catch {
      return false;
    }
  }
}
