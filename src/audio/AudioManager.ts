import { Howl, Howler, type HowlOptions } from 'howler';
import type { WeaponId } from '../config/constants';

export type BgmTrackId =
  | 'menu'
  | 'rift_colosseum'
  | 'sky_bridges'
  | 'magma_foundry'
  | 'cyber_lab';

export type SfxId =
  | 'swing_knight_sword'
  | 'swing_war_hammer'
  | 'swing_long_spear'
  | 'swing_frying_pan'
  | 'swing_laser_sword'
  | 'swing_grenade_launcher'
  | 'swing_shadow_scythe'
  | 'swing_rocket_gauntlet'
  | 'swing_tesla_staff'
  | 'swing_storm_chakram'
  | 'swing_frost_scepter'
  | 'swing_gravity_railgun'
  | 'hit'
  | 'death'
  | 'pickup'
  | 'player_hurt'
  | 'ui_click'
  | 'wave_start'
  | 'boss_spawn'
  | 'draft_open'
  | 'draft_pick'
  | 'victory'
  | 'game_over'
  | 'teleport'
  | 'pickup_buff'
  | 'crumble_crack'
  | 'bumper_boing'
  | 'parry_clang'
  | 'laser_gate'
  | 'meteor_impact'
  | 'ultimate_ready'
  | 'ultimate_cast'
  | 'round_start'
  | 'ko';

export interface AudioPlayOptions {
  rate?: number;
  volumeScale?: number;
}

export interface AudioController {
  readonly isMuted: boolean;
  readonly isUnlocked: boolean;
  readonly isIOS: boolean;
  unlock(): void;
  playSfx(id: SfxId, options?: AudioPlayOptions): void;
  startBgm(): void;
  stopBgm(): void;
  setBgmTrack?(track: BgmTrackId): void;
  setMuted(muted: boolean): void;
  toggleMute(): boolean;
  getSfxVolume(): number;
  setSfxVolume(volume: number): void;
  getBgmVolume(): number;
  setBgmVolume(volume: number): void;
  destroy(): void;
}

export interface HowlInstance {
  play(spriteOrId?: string | number): number;
  stop(id?: number): unknown;
  volume(volume: number): unknown;
  volume(volume: number, id: number): unknown;
  rate(rate: number, id?: number): unknown;
  playing(id?: number): boolean;
  unload(): unknown;
}

export type HowlFactory = (options: HowlOptions) => HowlInstance;

export interface NavigatorLike {
  readonly userAgent?: string;
  readonly platform?: string;
  readonly maxTouchPoints?: number;
}

export interface HowlerContextLike {
  readonly state?: string;
  resume(): Promise<void> | void;
}

export interface HowlerGlobalLike {
  ctx?: HowlerContextLike | null;
  mute(muted: boolean): unknown;
}

export interface AudioManagerOptions {
  createHowl?: HowlFactory;
  howler?: HowlerGlobalLike;
  isIOS?: boolean;
  navigator?: NavigatorLike;
  initialMuted?: boolean;
  sfxVolume?: number;
  bgmVolume?: number;
  /**
   * Production boots before any user gesture. Creating a Howl (or touching
   * Howler.mute) builds an AudioContext, which makes Chrome log
   * "The AudioContext was not allowed to start" until a gesture resumes it.
   * When true, Howl creation waits for the first unlock()/playSfx().
   */
  deferHowlInit?: boolean;
}

const DEFAULT_SFX_VOLUME = 0.75;
const DEFAULT_BGM_VOLUME = 0.35;
const MIN_PLAYBACK_RATE = 0.5;
const MAX_PLAYBACK_RATE = 4.0;
/** P2.6: short, cheap BGM dip so impact cues read on top of the loop. */
const BGM_DUCK_DURATION_MS = 180;
const BGM_DUCK_VOLUME_SCALE = 0.45;
const BGM_DUCK_SFX: ReadonlySet<SfxId> = new Set<SfxId>([
  'hit',
  'death',
  'ultimate_cast',
  'ko',
]);

const SFX_IDS: readonly SfxId[] = [
  'swing_knight_sword',
  'swing_war_hammer',
  'swing_long_spear',
  'swing_frying_pan',
  'swing_laser_sword',
  'swing_grenade_launcher',
  'swing_shadow_scythe',
  'swing_rocket_gauntlet',
  'swing_tesla_staff',
  'swing_storm_chakram',
  'swing_frost_scepter',
  'swing_gravity_railgun',
  'hit',
  'death',
  'pickup',
  'player_hurt',
  'ui_click',
  'wave_start',
  'boss_spawn',
  'draft_open',
  'draft_pick',
  'victory',
  'game_over',
  'teleport',
  'pickup_buff',
  'crumble_crack',
  'bumper_boing',
  'parry_clang',
  'laser_gate',
  'meteor_impact',
  'ultimate_ready',
  'ultimate_cast',
  'round_start',
  'ko',
];

const SFX_PATHS: Readonly<Record<SfxId, string>> = {
  swing_knight_sword: './assets/audio/swing_knight_sword.mp3',
  swing_war_hammer: './assets/audio/swing_war_hammer.mp3',
  swing_long_spear: './assets/audio/swing_long_spear.mp3',
  swing_frying_pan: './assets/audio/swing_frying_pan.mp3',
  swing_laser_sword: './assets/audio/swing_laser_sword.mp3',
  swing_grenade_launcher: './assets/audio/swing_grenade_launcher.mp3',
  swing_shadow_scythe: './assets/audio/swing_shadow_scythe.mp3',
  swing_rocket_gauntlet: './assets/audio/swing_rocket_gauntlet.mp3',
  swing_tesla_staff: './assets/audio/swing_tesla_staff.mp3',
  swing_storm_chakram: './assets/audio/swing_storm_chakram.mp3',
  swing_frost_scepter: './assets/audio/swing_frost_scepter.mp3',
  swing_gravity_railgun: './assets/audio/swing_gravity_railgun.mp3',
  hit: './assets/audio/hit.mp3',
  death: './assets/audio/death.mp3',
  pickup: './assets/audio/pickup.mp3',
  player_hurt: './assets/audio/player_hurt.mp3',
  ui_click: './assets/audio/ui_click.mp3',
  wave_start: './assets/audio/wave_start.mp3',
  boss_spawn: './assets/audio/boss_spawn.mp3',
  draft_open: './assets/audio/draft_open.mp3',
  draft_pick: './assets/audio/draft_pick.mp3',
  victory: './assets/audio/victory.mp3',
  game_over: './assets/audio/game_over.mp3',
  teleport: './assets/audio/teleport.mp3',
  pickup_buff: './assets/audio/pickup_buff.mp3',
  crumble_crack: './assets/audio/crumble_crack.mp3',
  bumper_boing: './assets/audio/bumper_boing.mp3',
  parry_clang: './assets/audio/parry_clang.mp3',
  laser_gate: './assets/audio/laser_gate.mp3',
  meteor_impact: './assets/audio/meteor_impact.mp3',
  ultimate_ready: './assets/audio/ultimate_ready.mp3',
  ultimate_cast: './assets/audio/ultimate_cast.mp3',
  round_start: './assets/audio/round_start.mp3',
  ko: './assets/audio/ko.mp3',
};

const BGM_PATHS: Readonly<Record<BgmTrackId, string>> = {
  menu: './assets/audio/bgm_menu.mp3',
  rift_colosseum: './assets/audio/bgm_rift_colosseum.mp3',
  sky_bridges: './assets/audio/bgm_sky_bridges.mp3',
  magma_foundry: './assets/audio/bgm_magma_foundry.mp3',
  cyber_lab: './assets/audio/bgm_cyber_lab.mp3',
};

/** Single source of truth shared by main.ts (simulation) and ArenaScene. */
export const WEAPON_SWING_SFX: Readonly<Record<WeaponId, SfxId>> = {
  knight_sword: 'swing_knight_sword',
  war_hammer: 'swing_war_hammer',
  long_spear: 'swing_long_spear',
  frying_pan: 'swing_frying_pan',
  laser_sword: 'swing_laser_sword',
  grenade_launcher: 'swing_grenade_launcher',
  shadow_scythe: 'swing_shadow_scythe',
  rocket_gauntlet: 'swing_rocket_gauntlet',
  tesla_staff: 'swing_tesla_staff',
  storm_chakram: 'swing_storm_chakram',
  frost_scepter: 'swing_frost_scepter',
  gravity_railgun: 'swing_gravity_railgun',
};

function clampUnitVolume(volume: number, fallback: number): number {
  if (Number.isNaN(volume)) {
    return fallback;
  }
  if (volume <= 0) {
    return 0;
  }
  if (volume >= 1) {
    return 1;
  }
  return volume;
}

function clampRate(rate: number): number {
  if (!Number.isFinite(rate)) {
    return 1;
  }
  if (rate <= MIN_PLAYBACK_RATE) {
    return MIN_PLAYBACK_RATE;
  }
  if (rate >= MAX_PLAYBACK_RATE) {
    return MAX_PLAYBACK_RATE;
  }
  return rate;
}

export function isIOSDevice(nav?: NavigatorLike): boolean {
  const target = nav ?? (typeof navigator !== 'undefined' ? navigator : undefined);
  if (!target) {
    return false;
  }
  const userAgent = target.userAgent ?? '';
  const platform = target.platform ?? '';
  const maxTouchPoints = target.maxTouchPoints ?? 0;
  return (
    /iPad|iPhone|iPod/.test(userAgent) ||
    (platform === 'MacIntel' && maxTouchPoints > 1)
  );
}

export class AudioManager implements AudioController {
  readonly isIOS: boolean;

  private readonly howler: HowlerGlobalLike;
  private readonly howlFactory: HowlFactory | null;
  private readonly deferHowlInit: boolean;
  private howlsCreated = false;
  private readonly sfxMap: Record<SfxId, HowlInstance | null> = {
    swing_knight_sword: null,
    swing_war_hammer: null,
    swing_long_spear: null,
    swing_frying_pan: null,
    swing_laser_sword: null,
    swing_grenade_launcher: null,
    swing_shadow_scythe: null,
    swing_rocket_gauntlet: null,
    swing_tesla_staff: null,
    swing_storm_chakram: null,
    swing_frost_scepter: null,
    swing_gravity_railgun: null,
    hit: null,
    death: null,
    pickup: null,
    player_hurt: null,
    ui_click: null,
    wave_start: null,
    boss_spawn: null,
    draft_open: null,
    draft_pick: null,
    victory: null,
    game_over: null,
    teleport: null,
    pickup_buff: null,
    crumble_crack: null,
    bumper_boing: null,
    parry_clang: null,
    laser_gate: null,
    meteor_impact: null,
    ultimate_ready: null,
    ultimate_cast: null,
    round_start: null,
    ko: null,
  };
  private bgm: HowlInstance | null = null;
  private activeBgmTrack: BgmTrackId = 'menu';
  private readonly bgmTracks: Partial<Record<BgmTrackId, HowlInstance>> = {};
  private sfxVolume: number;
  private bgmVolume: number;
  private _isMuted: boolean;
  private _isUnlocked = false;
  private destroyed = false;
  /** One in-flight duck window at a time; null when BGM sits at full volume. */
  private bgmDuckTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options?: AudioManagerOptions) {
    this.isIOS = options?.isIOS ?? isIOSDevice(options?.navigator);
    this.howler = options?.howler ?? Howler;
    this._isMuted = Boolean(options?.initialMuted ?? false);
    this.sfxVolume =
      options?.sfxVolume !== undefined
        ? clampUnitVolume(options.sfxVolume, DEFAULT_SFX_VOLUME)
        : DEFAULT_SFX_VOLUME;
    this.bgmVolume =
      options?.bgmVolume !== undefined
        ? clampUnitVolume(options.bgmVolume, DEFAULT_BGM_VOLUME)
        : DEFAULT_BGM_VOLUME;

    const howlFactory: HowlFactory | null =
      options?.createHowl ??
      (typeof window !== 'undefined'
        ? (howlOptions: HowlOptions): HowlInstance => new Howl(howlOptions)
        : null);
    this.howlFactory = howlFactory;
    this.deferHowlInit = Boolean(options?.deferHowlInit);

    if (!this.deferHowlInit) {
      this.createHowls();
    }
  }

  get isMuted(): boolean {
    return this._isMuted;
  }

  get isUnlocked(): boolean {
    return this._isUnlocked;
  }

  unlock(): void {
    if (this.destroyed) {
      return;
    }

    this.createHowls();
    this._isUnlocked = true;

    const ctx = this.howler.ctx;
    if (ctx && ctx.state === 'suspended') {
      void Promise.resolve(ctx.resume()).catch(() => {
        // Safe no-op when browser autoplay policy defers WebAudio resume
      });
    }

    if (!this._isMuted && this.bgm !== null && !this.bgm.playing()) {
      this.startBgm();
    }
  }

  playSfx(id: SfxId, options?: AudioPlayOptions): void {
    if (this.destroyed || this._isMuted) {
      return;
    }

    // With deferred init, a stray automatic cue (wave banner, boss spawn) must
    // not build an AudioContext before the player's first gesture. The unlock
    // listener is what enables audio, so drop the cue until then.
    if (this.deferHowlInit && !this._isUnlocked) {
      return;
    }

    this.createHowls();
    const howl = this.sfxMap[id];
    if (howl === null) {
      return;
    }

    const volumeScale =
      options?.volumeScale !== undefined && Number.isFinite(options.volumeScale)
        ? Math.max(0, options.volumeScale)
        : 1;
    const effectiveVolume = clampUnitVolume(this.sfxVolume * volumeScale, this.sfxVolume);

    const soundId = howl.play();
    howl.volume(effectiveVolume, soundId);

    if (options?.rate !== undefined && Number.isFinite(options.rate)) {
      howl.rate(clampRate(options.rate), soundId);
    }

    // P2.6: ducking is coalesced (one timer per window) and a no-op without BGM.
    if (BGM_DUCK_SFX.has(id)) {
      this.duckBgm();
    }
  }

  startBgm(): void {
    if (this.destroyed || this._isMuted) {
      return;
    }

    this.createHowls();
    if (this.bgm === null) {
      return;
    }

    if (!this.bgm.playing()) {
      this.bgm.volume(this.bgmVolume);
      this.bgm.play();
    }
  }

  stopBgm(): void {
    if (this.destroyed || this.bgm === null) {
      return;
    }

    this.bgm.stop();
  }

  setBgmTrack(track: BgmTrackId): void {
    if (this.destroyed) {
      return;
    }
    if (this.activeBgmTrack === track && this.bgm !== null) {
      if (!this._isMuted && this._isUnlocked && !this.bgm.playing()) {
        this.bgm.volume(this.bgmVolume);
        this.bgm.play();
      }
      return;
    }
    const wasPlaying = this.bgm?.playing() ?? false;
    this.bgm?.stop();
    this.activeBgmTrack = track;
    if (!this.howlsCreated || this.howlFactory === null) {
      return;
    }
    let next = this.bgmTracks[track];
    if (next === undefined) {
      next = this.howlFactory({
        src: [BGM_PATHS[track]],
        loop: true,
        volume: this.bgmVolume,
        html5: this.isIOS,
      });
      this.bgmTracks[track] = next;
    }
    this.bgm = next;
    if (!this._isMuted && (this._isUnlocked || wasPlaying)) {
      next.volume(this.bgmVolume);
      next.play();
    }
  }

  setMuted(muted: boolean): void {
    if (this.destroyed) {
      return;
    }

    this._isMuted = Boolean(muted);
    if (this.howlsCreated) {
      this.applyGlobalMute(this._isMuted);
    }

    if (!this._isMuted && this._isUnlocked && this.bgm !== null && !this.bgm.playing()) {
      this.startBgm();
    }
  }

  toggleMute(): boolean {
    this.setMuted(!this._isMuted);
    return this._isMuted;
  }

  getSfxVolume(): number {
    return this.sfxVolume;
  }

  setSfxVolume(volume: number): void {
    if (this.destroyed) {
      return;
    }

    this.sfxVolume = clampUnitVolume(volume, this.sfxVolume);
    for (const id of SFX_IDS) {
      this.sfxMap[id]?.volume(this.sfxVolume);
    }
  }

  getBgmVolume(): number {
    return this.bgmVolume;
  }

  setBgmVolume(volume: number): void {
    if (this.destroyed) {
      return;
    }

    this.bgmVolume = clampUnitVolume(volume, this.bgmVolume);
    this.bgm?.volume(this.bgmVolume);
    for (const key of Object.keys(this.bgmTracks) as BgmTrackId[]) {
      this.bgmTracks[key]?.volume(this.bgmVolume);
    }
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }

    this.destroyed = true;

    if (this.bgmDuckTimer !== null) {
      clearTimeout(this.bgmDuckTimer);
      this.bgmDuckTimer = null;
    }

    if (this.bgm !== null) {
      this.bgm.stop();
      this.bgm.unload();
      this.bgm = null;
    }
    for (const key of Object.keys(this.bgmTracks) as BgmTrackId[]) {
      const trackHowl = this.bgmTracks[key];
      if (trackHowl !== undefined) {
        trackHowl.stop();
        trackHowl.unload();
        delete this.bgmTracks[key];
      }
    }

    for (const id of SFX_IDS) {
      const howl = this.sfxMap[id];
      if (howl !== null) {
        howl.stop();
        howl.unload();
        this.sfxMap[id] = null;
      }
    }
  }

  private duckBgm(): void {
    if (this.destroyed || this._isMuted || this.bgm === null) {
      return;
    }
    if (this.bgmDuckTimer !== null) {
      // A hit landed inside the current dip: keep the existing window instead of
      // scheduling another timer (zero per-frame allocation).
      return;
    }
    this.bgm.volume(this.bgmVolume * BGM_DUCK_VOLUME_SCALE);
    this.bgmDuckTimer = setTimeout(() => {
      this.bgmDuckTimer = null;
      if (this.destroyed) {
        return;
      }
      this.bgm?.volume(this.bgmVolume);
    }, BGM_DUCK_DURATION_MS);
  }

  private createHowls(): void {
    if (this.howlsCreated || this.howlFactory === null) {
      return;
    }
    this.howlsCreated = true;
    const factory = this.howlFactory;
    for (const id of SFX_IDS) {
      this.sfxMap[id] = factory({
        src: [SFX_PATHS[id]],
        volume: this.sfxVolume,
        html5: this.isIOS,
      });
    }
    const initialBgm = factory({
      src: [BGM_PATHS[this.activeBgmTrack]],
      loop: true,
      volume: this.bgmVolume,
      html5: this.isIOS,
    });
    this.bgmTracks[this.activeBgmTrack] = initialBgm;
    this.bgm = initialBgm;
    this.applyGlobalMute(this._isMuted);
  }

  private applyGlobalMute(muted: boolean): void {
    if (typeof this.howler.mute === 'function') {
      this.howler.mute(muted);
    }
  }
}
