import {
  Application,
  Assets,
  Container,
  Graphics,
  NineSliceSprite,
  Particle,
  ParticleContainer,
  Rectangle,
  Sprite,
  Text,
  TextStyle,
  Texture,
} from 'pixi.js';
import {
  AVAILABLE_PROP_ASSETS,
  AVAILABLE_UI_ASSETS,
  type PropAssetId,
  type UiAssetId,
} from '../config/assetManifest';
import {
  VFX_SHEET_MANIFEST,
  type VfxSheetId,
} from '../config/vfxManifest';
import type { AudioController, SfxId } from '../audio/AudioManager';
import {
  ARENA_HEIGHT_M,
  ARENA_PLATFORMS,
  ARENA_WIDTH_M,
  ARM_HEIGHT_M,
  ARM_WIDTH_M,
  ARMOR_SHARD_COLORS,
  BOUNCE_PAD_COOLDOWN_SEC,
  BOUNCE_PAD_DEFS,
  CORPSE_DESPAWN_SEC,
  CORPSE_FADE_ALPHA_START,
  CORPSE_FADE_DURATION_SEC,
  ENEMY_ARCHETYPES,
  EXPLOSIVE_BARREL_DEFS,
  FIXED_DT_SEC,
  HAZARD_PALETTE,
  HEAD_RADIUS_M,
  LEG_HEIGHT_M,
  LEG_WIDTH_M,
  MAX_ACTIVE_PROJECTILES,
  MAX_ACTIVE_SUPPLY_DROPS,
  MAX_DAMAGE_POPUPS,
  MAX_DEBRIS_ITEMS,
  MAX_FROZEN_CORPSES,
  MAX_VFX_PARTICLES,
  OFFSCREEN_RECYCLE_MARGIN_PX,
  OverheadIconKind,
  PALETTE,
  PIXELS_PER_METER,
  SPIKE_PIT_DEF,
  TORSO_HEIGHT_M,
  TORSO_WIDTH_M,
  WALL_THICKNESS_M,
  WEAPON_HEIGHT_M,
  WEAPON_WIDTH_M,
  resolveEnemyColors,
  type ColorblindMode,
  type WeaponId,
} from '../config/constants';
import { STRINGS } from '../config/strings';
import { InputManager, InputState } from '../core/InputManager';
import { ObjectPool } from '../core/ObjectPool';
import {
  type CombatSpecialEvent,
  CorpseFreezeSnapshot,
  DamageEvent,
  HazardEvent,
  ImpactEvent,
  KillEvent,
  type LightningArcEvent,
  PhysicsWorld,
  type ProjectileState,
} from '../core/PhysicsWorld';
import { RagdollFighter } from '../core/RagdollFactory';
import type { UpgradeCardId } from '../gameplay/UpgradeSystem';
import type {
  BossInfoSnapshot,
  RunState,
  SupplyDropItem,
  SupplyEvent,
} from '../gameplay/WaveTypes';
import { STARTER_WEAPONS, WEAPON_SLOT_ORDER } from '../gameplay/WeaponSystem';
import { DraftModal } from '../ui/DraftModal';
import { FONT_BODY, FONT_DISPLAY } from '../ui/fonts';
import { getWeaponDisplayName } from '../ui/weaponLabels';

const HUD_UPDATE_INTERVAL_MS = 100;
const SHAKE_DECAY_PER_SEC = 14;
const MAX_SHAKE_PX = 18;
const TOUCH_JOYSTICK_RADIUS_PX = 60;
const TOUCH_JOYSTICK_KNOB_RADIUS_PX = 22;
const POPUP_NORMAL_LIFE_SEC = 0.55;
const POPUP_CRIT_LIFE_SEC = 0.75;

// Damage-number tiers: light taps stay small, heavy hits pop bigger. Keeps a
// 12-damage sword poke from looking identical to a 30-damage hammer slam.
const DAMAGE_TIER_LIGHT = 8;
const DAMAGE_TIER_HEAVY = 25;
const STRESS_VFX_INTERVAL_SEC = 0.22;
const CORPSE_TEX_SIZE_PX = 32;
const MAX_LIGHTNING_VISUALS = 16;
const MAX_SHOCKWAVE_RINGS = 16;
const LIGHTNING_ARC_LIFE_SEC = 0.16;
const LIGHTNING_OUTER_STROKE = {
  color: PALETTE.PLAYER_PRIMARY,
  width: 5,
  alpha: 0.78,
};
const LIGHTNING_INNER_STROKE = {
  color: PALETTE.PLAYER_OUTLINE,
  width: 2,
  alpha: 1,
};

const WEAPON_ASSET_PATHS: Record<WeaponId, string> = {
  knight_sword: './assets/weapons/knight_sword.png',
  war_hammer: './assets/weapons/war_hammer.png',
  long_spear: './assets/weapons/long_spear.png',
  frying_pan: './assets/weapons/frying_pan.png',
  laser_sword: './assets/weapons/laser_sword.png',
  grenade_launcher: './assets/weapons/grenade_launcher.png',
};
const ARENA_BG_ASSET_PATH = './assets/arena/arena_bg.webp';
const PROP_ASSET_PATHS: Record<PropAssetId, string> = {
  platform: './assets/props/platform.png',
  bounce_pad: './assets/props/bounce_pad.png',
  spike_pit: './assets/props/spike_pit.png',
  explosive_barrel: './assets/props/explosive_barrel.png',
  healing_apple: './assets/props/healing_apple.png',
  shockwave_bomb: './assets/props/shockwave_bomb.png',
};
const UI_ASSET_PATHS: Record<UiAssetId, string> = {
  panel_frame: './assets/ui/panel_frame.png',
  card_frame: './assets/ui/card_frame.png',
  btn_primary: './assets/ui/btn_primary.png',
  btn_secondary: './assets/ui/btn_secondary.png',
};
const MAX_VFX_ANIM_SLOTS = 48;
const VFX_SHEET_IDS: readonly VfxSheetId[] = [
  'explosion_sheet',
  'hit_spark_sheet',
  'slash_arc_sheet',
  'lightning_sheet',
  'fireball_sheet',
  'smoke_poof_sheet',
  'heal_pickup_sheet',
] as const;

const BARREL_WARN_RADIUS_M = 2.6;
const WEAPON_GRIP_ANCHOR_X = 0.1;
const WEAPON_GRIP_ANCHOR_Y = 0.5;
const WEAPON_PHYSICS_GRIP_OFFSET_RATIO = 0.42;
const WEAPON_VISUAL_SCALE = 1.38;
const SWING_TRAIL_CAPACITY = 10;
const SWING_TRAIL_LIFE_SEC = 0.18;
const SWING_TRAIL_MIN_ANG_VEL = 2.0;
const CRIT_WEAPON_FLASH_SEC = 0.16;

const WEAPON_TRAIL_COLORS: Record<WeaponId, { outer: number; inner: number }> = {
  knight_sword: { outer: 0xb2ebf2, inner: 0xffffff },
  long_spear: { outer: 0x80deea, inner: 0xffffff },
  war_hammer: { outer: 0xff9100, inner: 0xfff59d },
  frying_pan: { outer: 0xffab40, inner: 0xffe082 },
  laser_sword: { outer: 0x00e5ff, inner: 0xe0ffff },
  grenade_launcher: { outer: 0xffd54f, inner: 0xfff8e1 },
};

export interface CombatSceneRenderState {
  wave: number;
  totalWaves: number;
  enemiesRemaining: number;
  totalKilled: number;
  runState: RunState;
  activeWeaponId: WeaponId;
  activeBoss: BossInfoSnapshot | null;
  hazardEvents: readonly HazardEvent[];
  hazardEventCount: number;
  supplyDrops: readonly SupplyDropItem[];
  supplyEvents: readonly SupplyEvent[];
  supplyEventCount: number;
  killEvents?: readonly KillEvent[];
  killEventCount?: number;
  damageEvents?: readonly DamageEvent[];
  damageEventCount?: number;
  corpseFreezes?: readonly CorpseFreezeSnapshot[];
  corpseFreezeCount?: number;
  isWave10Stress?: boolean;
  slowMoActive?: boolean;
  activeProjectiles?: readonly ProjectileState[];
  lightningArcs?: readonly LightningArcEvent[];
  lightningArcCount?: number;
  specialEvents?: readonly CombatSpecialEvent[];
  specialEventCount?: number;
  kineticShieldReady?: boolean;
  playerStunned?: boolean;
  weaponScaleMult?: number;
  draftOfferedCards?: readonly UpgradeCardId[];
  draftRerollsRemaining?: number;
  runGold?: number;
  /** Week 8: gold actually banked when this run ended (0 while playing). */
  runGoldEarned?: number;

  // Week 6: local 2P HUD & Versus Best-of-3 scoreboard
  hasSecondPlayer?: boolean;
  player2Hp?: number;
  player2MaxHp?: number;
  isVersus?: boolean;
  duelRound?: number;
  duelP1Wins?: number;
  duelP2Wins?: number;
  duelPhase?: 'fight' | 'round_end' | 'match_over';
  duelRoundWinner?: 0 | 1 | 2;
  duelMatchWinner?: 0 | 1 | 2;
}

interface FighterVisual {
  fighter: RagdollFighter;
  torso: Graphics;
  head: Graphics;
  leftArm: Graphics;
  rightArm: Graphics;
  leftLeg: Graphics;
  rightLeg: Graphics;
  weapon: Container | null;
  weaponTintTarget: Sprite | Graphics | null;
  weaponId: WeaponId;
  weaponCritFlashSec: number;
  swingTrail: Graphics | null;
  trailTipXs: Float64Array;
  trailTipYs: Float64Array;
  trailBaseXs: Float64Array;
  trailBaseYs: Float64Array;
  trailAges: Float64Array;
  trailHead: number;
  trailCount: number;
  overheadMarker: Graphics | null;
  /** Week 8 (B6): small overhead HP bar for regular enemies. */
  hpBar: Graphics | null;
  hpBarRatio: number;
}

type ParticleKind = 'spark' | 'smoke' | 'shard';

interface PooledParticle {
  sprite: Particle;
  kind: ParticleKind;
  vx: number;
  vy: number;
  angularVelocity: number;
  lifeSec: number;
  maxLifeSec: number;
  startScale: number;
  endScale: number;
  startAlpha: number;
  gravityScale: number;
}

interface PooledDebris {
  sprite: Sprite;
  vx: number;
  vy: number;
  angularVelocity: number;
  lifeSec: number;
  maxLifeSec: number;
  baseScale: number;
  gravityScale: number;
}

interface PooledDamagePopup {
  text: Text;
  vx: number;
  vy: number;
  lifeSec: number;
  maxLifeSec: number;
  popScale: number;
}

interface PooledFrozenCorpse {
  container: Container;
  torso: Sprite;
  head: Sprite;
  leftArm: Sprite;
  rightArm: Sprite;
  leftLeg: Sprite;
  rightLeg: Sprite;
  lifeSec: number;
  maxLifeSec: number;
}

interface SupplyDropVisual {
  container: Container;
  apple: Container;
  bomb: Container;
}

interface WeaponPillVisual {
  slot: 1 | 2 | 3 | 4 | 5 | 6;
  weaponId: WeaponId;
  container: Container;
  inactiveBg: Graphics;
  activeBg: Graphics;
  label: Text;
}

interface ProjectileVisualSlot {
  container: Container;
  slash: Graphics;
  fireball: Graphics;
  slashSprite: Sprite | null;
  fireballSprite: Sprite | null;
}

interface PooledVfxAnim {
  sprite: Sprite;
  frames: Texture[] | null;
  frameCount: number;
  fps: number;
  elapsedSec: number;
  worldX: number;
  worldY: number;
  baseScaleX: number;
  baseScaleY: number;
}

interface LightningArcVisualSlot {
  graphic: Graphics;
  lifeSec: number;
  maxLifeSec: number;
}

interface ShockwaveRingSlot {
  graphic: Graphics;
  lifeSec: number;
  maxLifeSec: number;
  startScale: number;
  endScale: number;
  startAlpha: number;
}

interface HitRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') {
    return false;
  }
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function isTouchDevice(): boolean {
  if (typeof navigator === 'undefined') {
    return false;
  }
  if (navigator.maxTouchPoints > 0) {
    return true;
  }
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches
  );
}

/**
 * `?touch=1` forces the touch layout so the mobile HUD can be checked on a
 * desktop browser. Real touch devices get it automatically.
 */
function isTouchLayoutForced(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  const params = new URLSearchParams(window.location.search);
  return params.get('touch') === '1';
}

export class ArenaScene {
  private readonly app = new Application();
  private readonly worldContainer = new Container();
  private readonly arenaLayer = new Container();
  private readonly hazardLayer = new Container();
  private readonly corpseLayer = new Container();
  private readonly fightersLayer = new Container();
  private readonly combatVfxLayer = new Container();
  private readonly debrisLayer = new Container();
  private readonly damagePopupLayer = new Container();
  private readonly uiLayer = new Container();

  private readonly _draftModal = new DraftModal();
  private readonly projectileVisuals: ProjectileVisualSlot[] = [];
  private readonly vfxFramesBySheet = new Map<VfxSheetId, Texture[]>();
  private vfxAnimPool: ObjectPool<PooledVfxAnim> | null = null;
  private readonly activeVfxAnims: PooledVfxAnim[] = [];
  private lastPlayerAirJumps = 0;
  private lastPlayerGrounded = true;
  private readonly lightningArcVisuals: LightningArcVisualSlot[] = [];
  private lightningArcCursor = 0;
  private readonly shockwaveRingVisuals: ShockwaveRingSlot[] = [];
  private shockwaveRingCursor = 0;
  private readonly shieldRingGraphic = new Graphics();
  private readonly stunStarsContainer = new Container();
  private readonly stunStarItems: Graphics[] = [];
  private vfxElapsedSec = 0;

  private readonly arenaGraphics = new Graphics();
  private readonly weaponTextures = new Map<WeaponId, Texture>();
  private readonly propTextures = new Map<PropAssetId, Texture>();
  private readonly uiTextures = new Map<UiAssetId, Texture>();
  private readonly platformSprites: Sprite[] = [];
  private arenaBgTexture: Texture | null = null;
  private arenaBgSprite: Sprite | null = null;
  private readonly trailFillStyle = { color: 0xffffff, alpha: 0.5 };
  private readonly trailStrokeStyle = { color: 0xffffff, width: 3, alpha: 0.8 };
  private readonly spikePitGraphics = new Graphics();
  private spikePitSprite: Sprite | null = null;
  private readonly bouncePadGraphics: Container[] = [];
  private readonly bouncePadFlashSec: number[] = [0, 0];
  private readonly barrelGraphics: Container[] = [];
  private readonly supplyDropVisuals: SupplyDropVisual[] = [];

  private readonly joystickRing = new Graphics();
  private readonly joystickKnob = new Graphics();

  // Week 7 hotfix: fixed touch buttons so mobile players do not have to
  // discover swipe-to-jump or drag-to-swing.
  private readonly touchButtonsContainer = new Container();
  private readonly touchAttackButton = new Container();
  private readonly touchJumpButton = new Container();
  private touchButtonRadiusPx = 42;
  private touchAttackCenterX = 0;
  private touchAttackCenterY = 0;
  private touchJumpCenterX = 0;
  private touchJumpCenterY = 0;

  private vfxAtlasTexture: Texture | null = null;
  private sparkTexture: Texture | null = null;
  private smokeTexture: Texture | null = null;
  private shardTexture: Texture | null = null;
  private particlePool: ObjectPool<PooledParticle> | null = null;
  private readonly activeParticles: PooledParticle[] = [];

  private debrisTexture: Texture | null = null;
  private debrisPool: ObjectPool<PooledDebris> | null = null;
  private readonly activeDebris: PooledDebris[] = [];

  private popupLightStyle!: TextStyle;
  private popupNormalStyle!: TextStyle;
  private popupHeavyStyle!: TextStyle;
  private popupCritStyle!: TextStyle;
  private popupPlayerHitStyle!: TextStyle;
  private popupHealStyle!: TextStyle;
  private damagePopupPool: ObjectPool<PooledDamagePopup> | null = null;
  private readonly activeDamagePopups: PooledDamagePopup[] = [];

  private corpseBoxTexture: Texture | null = null;
  private corpseCircleTexture: Texture | null = null;
  private frozenCorpsePool: ObjectPool<PooledFrozenCorpse> | null = null;
  private readonly activeFrozenCorpses: PooledFrozenCorpse[] = [];

  private readonly fighterVisuals: FighterVisual[] = [];
  private readonly fighterVisualsById = new Map<number, FighterVisual>();

  private titleText!: Text;
  private statusText!: Text;
  private fpsText!: Text;
  private controlsText!: Text;
  private audioPromptText!: Text;

  private muteButtonContainer!: Container;
  private muteButtonBg!: Graphics;
  private muteButtonText!: Text;
  private muteButtonWidthPx = 124;
  private muteButtonHeightPx = 30;
  private readonly muteButtonHitRect: HitRect = {
    x: 0,
    y: 0,
    width: 0,
    height: 0,
  };
  private lastDisplayedMuted = false;

  // Week 3 Combat HUD & Overlay containers
  private readonly combatHudContainer = new Container();
  private hpBarBg!: Graphics;
  private hpBarFill!: Graphics;
  private hpBarTrail!: Graphics;
  private displayedHpTrailRatio = 1;
  private lastHudFrameMs = 0;
  private goldPopSec = 0;
  private waveBadgeBg!: Graphics;
  private hpBarWidthPx = 220;
  private hpText!: Text;
  private waveStatusText!: Text;
  private weaponLabelText!: Text;
  private readonly weaponPills: WeaponPillVisual[] = [];
  private readonly weaponPillHitRects: HitRect[] = [
    { x: 0, y: 0, width: 0, height: 0 },
    { x: 0, y: 0, width: 0, height: 0 },
    { x: 0, y: 0, width: 0, height: 0 },
    { x: 0, y: 0, width: 0, height: 0 },
    { x: 0, y: 0, width: 0, height: 0 },
    { x: 0, y: 0, width: 0, height: 0 },
  ];
  private usableWeaponIds: ReadonlySet<WeaponId> = new Set<WeaponId>([
    'knight_sword',
    'war_hammer',
    'long_spear',
  ]);

  private readonly bossHudContainer = new Container();
  private bossNameText!: Text;
  private bossBarBg!: Graphics;
  private bossBarFill!: Graphics;
  private bossBarWidthPx = 280;
  private waveClearBannerText!: Text;

  // Week 8 Phase 3: Rift wave storytelling banner + throttled combat SFX.
  private waveBannerContainer!: Container;
  private waveBannerBg!: Graphics;
  private waveBannerTitle!: Text;
  private waveBannerSubtitle!: Text;
  private waveBannerSec = 0;
  private waveBannerBaseY = 0;
  private lastSfxAtMs: Partial<Record<SfxId, number>> = {};

  // Week 6: local P2 status bar + Versus score/banner
  private hasSecondPlayer = false;
  private isVersusMode = false;
  private p2HpBarBg!: Graphics;
  private p2HpBarFill!: Graphics;
  private p2HpText!: Text;
  private duelScoreText!: Text;
  private duelBannerText!: Text;
  private lastDisplayedDuelKey = '';
  private lastDisplayedP2Hp = -1;
  private lastDisplayedP2MaxHp = -1;

  private readonly overlayContainer = new Container();
  private overlayBackdrop!: Graphics;
  private overlayPanel!: Graphics;
  private overlayNineSlice: NineSliceSprite | null = null;
  private overlayTitleText!: Text;
  private overlayStatsText!: Text;
  private overlayHintText!: Text;
  private restartButtonContainer!: Container;
  private restartButtonBg!: Graphics;
  private restartBtnNineSlice: NineSliceSprite | null = null;
  private restartButtonText!: Text;
  private readonly restartButtonHitRect: HitRect = {
    x: 0,
    y: 0,
    width: 0,
    height: 0,
  };

  // Week 8: game-over overlay actions (meta shop + accessibility panel).
  private shopButtonContainer!: Container;
  private shopButtonBg!: Graphics;
  private shopBtnNineSlice: NineSliceSprite | null = null;
  private shopButtonText!: Text;
  private settingsButtonContainer!: Container;
  private settingsButtonBg!: Graphics;
  private settingsBtnNineSlice: NineSliceSprite | null = null;
  private settingsButtonText!: Text;
  private readonly shopButtonHitRect: HitRect = {
    x: 0,
    y: 0,
    width: 0,
    height: 0,
  };
  private readonly settingsButtonHitRect: HitRect = {
    x: 0,
    y: 0,
    width: 0,
    height: 0,
  };
  private onOpenShop: (() => void) | null = null;
  private onOpenSettings: (() => void) | null = null;

  // Week 8: gold HUD + onboarding + colorblind palette + i-frame flash.
  private goldText!: Text;
  private onboardingText!: Text;
  private onboardingHideAtMs = 0;
  private onboardingShown = false;
  private colorblindMode: ColorblindMode = 'default';
  private lastDisplayedGold = -1;
  private lastSeenGold = -1;

  private containerElement: HTMLElement | null = null;
  private inputManager: InputManager | null = null;
  private audioController: AudioController | null = null;

  private isCombatMode = false;
  private isWave10Stress = false;
  private stressVfxTimerSec = 0;
  private stressEnemyCursor = 0;
  private shardColorCursor = 0;
  private displayedWeaponId: WeaponId = 'knight_sword';
  private displayedWeaponScaleMult = 1;
  private offsetX = 0;
  private offsetY = 0;
  private scalePxPerMeter = PIXELS_PER_METER;
  private scaleRatio = 1;
  private viewportWidth = 1280;
  private viewportHeight = 720;

  private shakeIntensityPx = 0;
  private lastRenderTimeMs = 0;
  private lastHudUpdateMs = -HUD_UPDATE_INTERVAL_MS;
  private lastDisplayedFps = -1;
  private lastDisplayedKnocks = -1;
  private lastDisplayedTouch = isTouchDevice() || isTouchLayoutForced();
  private readonly touchDeviceSupported =
    isTouchDevice() || isTouchLayoutForced();
  /** FPS/debug text is opt-in (`?debug=1`) so normal builds look like a game. */
  private readonly showDebugHud =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).has('debug');
  private lastDisplayedHp = -1;
  private lastDisplayedMaxHp = -1;
  private lastDisplayedWave = -1;
  private lastDisplayedEnemiesLeft = -1;
  private lastDisplayedHudWeapon: WeaponId | '' = '';
  private lastDisplayedRunState: RunState | '' = '';
  private lastDisplayedTotalKilled = -1;
  private lastDisplayedBossKey = '';
  private audioUnlocked = false;
  private initialized = false;
  private destroyed = false;

  get activeParticleCount(): number {
    return this.particlePool?.activeCount ?? 0;
  }

  get touchButtonsVisible(): boolean {
    return this.touchButtonsContainer.visible;
  }

  /**
   * Week 7 hotfix: update the weapon pill highlight in the same frame as the
   * keypress instead of waiting for the throttled HUD tick.
   */
  applyWeaponHudImmediate(weaponId: WeaponId): void {
    if (
      this.weaponLabelText === undefined ||
      weaponId === this.lastDisplayedHudWeapon
    ) {
      return;
    }
    this.lastDisplayedHudWeapon = weaponId;
    this.weaponLabelText.text = `${STRINGS.HUD_WEAPON_LABEL} ${getWeaponDisplayName(weaponId)}`;
    this.fitLeftHudTextsToMuteBoundary(16);
    for (let i = 0; i < this.weaponPills.length; i++) {
      const pill = this.weaponPills[i];
      const isActive = pill.weaponId === weaponId;
      pill.activeBg.visible = isActive;
      pill.inactiveBg.visible = !isActive;
    }
  }

  setOverlayCallbacks(callbacks: {
    onOpenShop: () => void;
    onOpenSettings: () => void;
  }): void {
    this.onOpenShop = callbacks.onOpenShop;
    this.onOpenSettings = callbacks.onOpenSettings;
  }

  /** Week 8: hide pills for weapons the player has not unlocked (or trialled). */
  setWeaponLoadout(ids: readonly WeaponId[]): void {
    this.usableWeaponIds = new Set<WeaponId>(ids);
    for (let i = 0; i < this.weaponPills.length; i++) {
      const pill = this.weaponPills[i];
      pill.container.visible = this.usableWeaponIds.has(pill.weaponId);
    }
    if (this.initialized) {
      this.layoutCombatHud(16, 12);
    }
  }

  /**
   * Week 8 accessibility: swap the enemy team palette. Fighter visuals bake
   * their colors into Graphics, so they are rebuilt once from the physics state.
   */
  setColorblindMode(mode: ColorblindMode): void {
    if (this.colorblindMode === mode) {
      return;
    }
    this.colorblindMode = mode;
    for (let i = this.fighterVisuals.length - 1; i >= 0; i--) {
      this.destroyFighterVisualAt(i);
    }
    this.fighterVisualsById.clear();
  }

  get activeDamagePopupCount(): number {
    return this.damagePopupPool?.activeCount ?? 0;
  }
  get activeFrozenCorpseCount(): number {
    return this.frozenCorpsePool?.activeCount ?? 0;
  }

  get activeDebrisCount(): number {
    return this.debrisPool?.activeCount ?? 0;
  }

  get draftModal(): DraftModal {
    return this._draftModal;
  }

  setDraftCallbacks(
    onPick: (slotIndex: number) => void,
    onReroll: () => void,
  ): void {
    this._draftModal.setCallbacks(onPick, onReroll);
  }

  showDraftModal(
    offeredCards: readonly UpgradeCardId[],
    getStackCount: (id: UpgradeCardId) => number,
    rerollsRemaining: number,
  ): void {
    this._draftModal.show(offeredCards, getStackCount, rerollsRemaining);
  }

  hideDraftModal(): void {
    this._draftModal.hide();
  }

  isDraftModalVisible(): boolean {
    return this._draftModal.visible;
  }

  private readonly handleResize = (): void => {
    if (!this.initialized || this.destroyed) {
      return;
    }
    this.app.resize();
    this.updateViewportLayout();
  };

  private readonly handleFirstGesture = (): void => {
    if (this.audioUnlocked && this.audioController?.isUnlocked !== false) {
      return;
    }
    this.audioController?.unlock();
    this.audioUnlocked = true;
    if (this.audioPromptText !== undefined) {
      this.audioPromptText.visible = false;
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', this.handleFirstGesture);
      window.removeEventListener('keydown', this.handleFirstGesture);
    }
  };

  private readonly handleMuteKeyDown = (e: KeyboardEvent): void => {
    if (
      e.code === 'KeyM' &&
      !e.repeat &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey
    ) {
      this.handleFirstGesture();
      this.toggleAudioMute();
    }
  };

  async init(
    containerElement: HTMLElement,
    physics: PhysicsWorld,
    inputManager: InputManager,
    audioController?: AudioController,
    options?: { isWave10Stress?: boolean },
  ): Promise<void> {
    this.containerElement = containerElement;
    this.inputManager = inputManager;
    this.audioController = audioController ?? null;
    this.isCombatMode = physics.arenaMode === 'combat';
    this.isWave10Stress = Boolean(options?.isWave10Stress);
    this.hasSecondPlayer = physics.player2 !== null;
    this.isVersusMode = physics.localMultiplayerMode === 'versus';
    this.displayedWeaponId = physics.getActiveWeaponId();

    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const resolution = Math.min(dpr, isIOSDevice() ? 1.5 : 2);

    await this.app.init({
      resizeTo: containerElement,
      backgroundColor: PALETTE.ARENA_BG,
      antialias: true,
      autoDensity: true,
      autoStart: false,
      resolution,
    });

    if (this.destroyed) {
      this.app.destroy(true, { children: true });
      return;
    }

    containerElement.appendChild(this.app.canvas);

    this.app.stage.addChild(this.worldContainer);
    this.app.stage.addChild(this.uiLayer);

    this.worldContainer.addChild(this.arenaLayer);
    this.worldContainer.addChild(this.hazardLayer);
    this.worldContainer.addChild(this.corpseLayer);
    this.worldContainer.addChild(this.fightersLayer);
    this.worldContainer.addChild(this.combatVfxLayer);
    this.worldContainer.addChild(this.debrisLayer);

    await this.preloadSceneAssets();
    if (this.destroyed) {
      this.app.destroy(true, { children: true });
      return;
    }

    this.arenaLayer.addChild(this.arenaGraphics);
    this.buildArenaGraphics();
    if (this.arenaBgSprite !== null) {
      this.arenaLayer.addChildAt(this.arenaBgSprite, 0);
    }

    if (this.isCombatMode) {
      this.buildCombatHazardVisuals();
      this.buildSupplyDropVisuals();
    }

    this.buildCombatVfxSystem();
    this.buildParticleSystem();
    this.worldContainer.addChild(this.damagePopupLayer);
    this.buildDebrisSystem();
    this.buildDamagePopupSystem();
    this.buildFrozenCorpseSystem();

    this.syncFighterVisuals(physics);
    this.buildHudTexts();
    this.buildMuteButton();
    this.buildCombatHud();
    this.buildTouchJoystick();
    this.buildTouchButtons();

    this.uiLayer.addChild(this.joystickRing);
    this.uiLayer.addChild(this.joystickKnob);
    this.uiLayer.addChild(this.touchButtonsContainer);
    this.uiLayer.addChild(this._draftModal.container);

    this.inputManager.setUiHitTest((clientX: number, clientY: number): boolean =>
      this.hitTestHudControls(clientX, clientY),
    );

    this.updateViewportLayout();
    this.lastRenderTimeMs = performance.now();

    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this.handleResize);
      window.visualViewport?.addEventListener('resize', this.handleResize);
      window.addEventListener('pointerdown', this.handleFirstGesture, {
        passive: true,
      });
      window.addEventListener('keydown', this.handleFirstGesture, {
        passive: true,
      });
      window.addEventListener('keydown', this.handleMuteKeyDown);
    }

    this.initialized = true;
  }

  private hitTestHudControls(clientX: number, clientY: number): boolean {
    if (!this.initialized || this.destroyed) {
      return false;
    }
    if (this._draftModal.hitTest(clientX, clientY)) {
      return true;
    }
    const rect = this.app.canvas.getBoundingClientRect();
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;

    const muteRect = this.muteButtonHitRect;
    if (
      localX >= muteRect.x &&
      localX <= muteRect.x + muteRect.width &&
      localY >= muteRect.y &&
      localY <= muteRect.y + muteRect.height
    ) {
      return true;
    }

    if (!this.isCombatMode) {
      return false;
    }

    if (this.touchButtonsContainer.visible) {
      const r = this.touchButtonRadiusPx;
      const dxA = localX - this.touchAttackCenterX;
      const dyA = localY - this.touchAttackCenterY;
      if (dxA * dxA + dyA * dyA <= r * r) {
        return true;
      }
      const dxJ = localX - this.touchJumpCenterX;
      const dyJ = localY - this.touchJumpCenterY;
      if (dxJ * dxJ + dyJ * dyJ <= r * r) {
        return true;
      }
    }

    if (this.combatHudContainer.visible) {
      for (let i = 0; i < this.weaponPillHitRects.length; i++) {
        const r = this.weaponPillHitRects[i];
        if (
          localX >= r.x &&
          localX <= r.x + r.width &&
          localY >= r.y &&
          localY <= r.y + r.height
        ) {
          return true;
        }
      }
    }

    if (this.overlayContainer.visible) {
      if (this.hitTestRect(this.restartButtonHitRect, localX, localY)) {
        return true;
      }
      if (
        this.shopButtonContainer.visible &&
        this.hitTestRect(this.shopButtonHitRect, localX, localY)
      ) {
        return true;
      }
      if (
        this.settingsButtonContainer.visible &&
        this.hitTestRect(this.settingsButtonHitRect, localX, localY)
      ) {
        return true;
      }
    }

    return false;
  }

  private hitTestRect(r: HitRect, x: number, y: number): boolean {
    return x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height;
  }

  private async preloadSceneAssets(): Promise<void> {
    const weaponJobs = WEAPON_SLOT_ORDER.map(async (id) => {
      try {
        const tex = await Assets.load<Texture>(WEAPON_ASSET_PATHS[id]);
        if (tex != null && !this.destroyed) {
          this.weaponTextures.set(id, tex);
        }
      } catch {
        // Keep procedural Graphics fallback if texture fails to load
      }
    });
    const propJobs = AVAILABLE_PROP_ASSETS.map(async (id) => {
      try {
        const tex = await Assets.load<Texture>(PROP_ASSET_PATHS[id]);
        if (tex != null && !this.destroyed) {
          this.propTextures.set(id, tex);
        }
      } catch {
        // Keep procedural Graphics fallback if prop texture fails to load
      }
    });
    const uiJobs = AVAILABLE_UI_ASSETS.map(async (id) => {
      try {
        const tex = await Assets.load<Texture>(UI_ASSET_PATHS[id]);
        if (tex != null && !this.destroyed) {
          this.uiTextures.set(id, tex);
        }
      } catch {
        // Keep procedural Graphics fallback if UI texture fails to load
      }
    });
    const vfxJobs = VFX_SHEET_IDS.map(async (id) => {
      try {
        const meta = VFX_SHEET_MANIFEST[id];
        const sheetTex = await Assets.load<Texture>(meta.path);
        if (sheetTex != null && !this.destroyed) {
          const frames: Texture[] = [];
          for (let i = 0; i < meta.frameCount; i++) {
            frames.push(
              new Texture({
                source: sheetTex.source,
                frame: new Rectangle(
                  i * meta.cellWidth,
                  0,
                  meta.cellWidth,
                  meta.cellHeight,
                ),
              }),
            );
          }
          this.vfxFramesBySheet.set(id, frames);
        }
      } catch {
        // Keep procedural fallback VFX if sheet fails to load
      }
    });
    const arenaBgJob = (async () => {
      try {
        const tex = await Assets.load<Texture>(ARENA_BG_ASSET_PATH);
        if (tex != null && !this.destroyed) {
          this.arenaBgTexture = tex;
        }
      } catch {
        // Keep procedural dark slate grid fallback if backdrop fails to load
      }
    })();
    await Promise.all([
      ...weaponJobs,
      ...propJobs,
      ...uiJobs,
      ...vfxJobs,
      arenaBgJob,
    ]);
    if (!this.destroyed) {
      this._draftModal.setUiTextures({
        cardFrame: this.uiTextures.get('card_frame') ?? null,
        btnPrimary: this.uiTextures.get('btn_primary') ?? null,
        btnSecondary: this.uiTextures.get('btn_secondary') ?? null,
      });
    }
  }

  private buildArenaGraphics(): void {
    const wPx = ARENA_WIDTH_M * PIXELS_PER_METER;
    const hPx = ARENA_HEIGHT_M * PIXELS_PER_METER;
    const wallPx = WALL_THICKNESS_M * PIXELS_PER_METER;

    this.arenaGraphics.clear();
    if (this.arenaBgTexture !== null) {
      if (this.arenaBgSprite === null) {
        this.arenaBgSprite = new Sprite(this.arenaBgTexture);
        this.arenaBgSprite.anchor.set(0.5, 0.5);
      } else {
        this.arenaBgSprite.texture = this.arenaBgTexture;
      }
      const texW = Math.max(1, this.arenaBgTexture.width);
      const texH = Math.max(1, this.arenaBgTexture.height);
      const bgScale = Math.max(wPx / texW, hPx / texH);
      this.arenaBgSprite.position.set(wPx * 0.5, hPx * 0.5);
      this.arenaBgSprite.scale.set(bgScale);
      this.arenaBgSprite.alpha = 0.88;
    } else {
      this.arenaGraphics.rect(0, 0, wPx, hPx).fill(PALETTE.ARENA_SURFACE);
    }

    const gridStepPx = 2 * PIXELS_PER_METER;
    const gridAlpha = this.arenaBgTexture !== null ? 0.08 : 0.28;
    for (let x = gridStepPx; x < wPx; x += gridStepPx) {
      this.arenaGraphics
        .moveTo(x, wallPx)
        .lineTo(x, hPx - wallPx)
        .stroke({ color: PALETTE.ARENA_BORDER, width: 1, alpha: gridAlpha });
    }
    for (let y = gridStepPx; y < hPx; y += gridStepPx) {
      this.arenaGraphics
        .moveTo(wallPx, y)
        .lineTo(wPx - wallPx, y)
        .stroke({ color: PALETTE.ARENA_BORDER, width: 1, alpha: gridAlpha });
    }

    this.arenaGraphics
      .rect(0, hPx - wallPx, wPx, wallPx)
      .fill(PALETTE.ARENA_BORDER);
    this.arenaGraphics.rect(0, 0, wPx, wallPx).fill(PALETTE.ARENA_BORDER);
    this.arenaGraphics
      .rect(0, wallPx, wallPx, hPx - wallPx * 2)
      .fill(PALETTE.ARENA_BORDER);
    this.arenaGraphics
      .rect(wPx - wallPx, wallPx, wallPx, hPx - wallPx * 2)
      .fill(PALETTE.ARENA_BORDER);

    this.arenaGraphics
      .rect(wallPx, wallPx, wPx - wallPx * 2, hPx - wallPx * 2)
      .stroke({ color: 0x60708f, width: 2 });

    for (let i = this.platformSprites.length - 1; i >= 0; i--) {
      const old = this.platformSprites[i];
      old.parent?.removeChild(old);
      old.destroy();
    }
    this.platformSprites.length = 0;

    const platformTex = this.propTextures.get('platform');
    for (let i = 0; i < ARENA_PLATFORMS.length; i++) {
      const p = ARENA_PLATFORMS[i];
      const platX = (p.centerX - p.width * 0.5) * PIXELS_PER_METER;
      const platY =
        (ARENA_HEIGHT_M - (p.centerY + p.height * 0.5)) * PIXELS_PER_METER;
      const platW = p.width * PIXELS_PER_METER;
      const platH = p.height * PIXELS_PER_METER;

      if (platformTex !== undefined) {
        const sprite = new Sprite(platformTex);
        // Align cyan beveled landing deck directly to platY while keeping rune face crisp below
        sprite.anchor.set(0.5, 0.22);
        sprite.position.set(p.centerX * PIXELS_PER_METER, platY);
        sprite.width = platW + 8;
        sprite.height = Math.max(platH * 1.65, 34);
        this.platformSprites.push(sprite);
        this.arenaLayer.addChild(sprite);
      } else {
        this.arenaGraphics
          .rect(platX, platY, platW, platH)
          .fill(PALETTE.ARENA_BORDER)
          .stroke({ color: 0x60708f, width: 2 });
        this.arenaGraphics
          .rect(platX + 1, platY + 1, platW - 2, 3)
          .fill(0x8fa3bf);
      }
    }
  }

  private buildCombatHazardVisuals(): void {
    // 1. Center Spike Pit (sprite or procedural geometric metallic spikes)
    const pitW = SPIKE_PIT_DEF.width * PIXELS_PER_METER;
    const pitH = SPIKE_PIT_DEF.height * PIXELS_PER_METER;
    const pitLeft = (SPIKE_PIT_DEF.centerX - SPIKE_PIT_DEF.width * 0.5) * PIXELS_PER_METER;
    const pitTop =
      (ARENA_HEIGHT_M - (SPIKE_PIT_DEF.centerY + SPIKE_PIT_DEF.height * 0.5)) *
      PIXELS_PER_METER;

    this.spikePitGraphics.clear();
    const spikeTex = this.propTextures.get('spike_pit');
    if (spikeTex !== undefined) {
      if (this.spikePitSprite === null) {
        this.spikePitSprite = new Sprite(spikeTex);
        this.spikePitSprite.anchor.set(0.5, 1);
      } else {
        this.spikePitSprite.texture = spikeTex;
      }
      this.spikePitSprite.position.set(
        SPIKE_PIT_DEF.centerX * PIXELS_PER_METER,
        pitTop + pitH,
      );
      this.spikePitSprite.width = pitW;
      this.spikePitSprite.height = Math.max(pitH, 28);
      this.hazardLayer.addChild(this.spikePitSprite);
    } else {
      this.spikePitGraphics
        .rect(pitLeft, pitTop + pitH * 0.45, pitW, pitH * 0.55)
        .fill(HAZARD_PALETTE.SPIKE_PIT_BASE)
        .stroke({ color: HAZARD_PALETTE.SPIKE_PIT_CAUTION, width: 2 });

      const stripeW = 14;
      for (let sx = pitLeft + 4; sx < pitLeft + pitW - 10; sx += stripeW * 2) {
        this.spikePitGraphics
          .rect(sx, pitTop + pitH * 0.68, Math.min(stripeW, pitLeft + pitW - sx - 2), 5)
          .fill(HAZARD_PALETTE.SPIKE_PIT_CAUTION);
      }

      const spikeCount = 9;
      const spikeStep = pitW / spikeCount;
      for (let i = 0; i < spikeCount; i++) {
        const baseX = pitLeft + i * spikeStep;
        const midX = baseX + spikeStep * 0.5;
        const baseY = pitTop + pitH * 0.55;
        const tipY = pitTop - 2;
        this.spikePitGraphics
          .moveTo(baseX + 2, baseY)
          .lineTo(midX, tipY)
          .lineTo(baseX + spikeStep - 2, baseY)
          .closePath()
          .fill(HAZARD_PALETTE.SPIKE_PIT_STEEL)
          .stroke({ color: HAZARD_PALETTE.SPIKE_PIT_CAUTION, width: 1.5 });
      }
      this.hazardLayer.addChild(this.spikePitGraphics);
    }

    // 2. Flanking Bounce Pads
    const bounceTex = this.propTextures.get('bounce_pad');
    for (let i = 0; i < BOUNCE_PAD_DEFS.length; i++) {
      const pad = BOUNCE_PAD_DEFS[i];
      const padW = pad.width * PIXELS_PER_METER;
      const padH = pad.height * PIXELS_PER_METER;
      const root = new Container();
      if (bounceTex !== undefined) {
        const s = new Sprite(bounceTex);
        s.anchor.set(0.5, 0.5);
        s.width = padW;
        s.height = Math.max(padH, 18);
        root.addChild(s);
      } else {
        const g = new Graphics()
          .roundRect(-padW * 0.5, -padH * 0.5, padW, padH, 4)
          .fill(HAZARD_PALETTE.BOUNCE_PAD_PRIMARY)
          .stroke({ color: HAZARD_PALETTE.BOUNCE_PAD_ACCENT, width: 2 })
          .rect(-padW * 0.42, -padH * 0.5, padW * 0.84, 4)
          .fill(HAZARD_PALETTE.BOUNCE_PAD_ACCENT);
        root.addChild(g);
      }

      root.position.set(
        pad.centerX * PIXELS_PER_METER,
        (ARENA_HEIGHT_M - pad.centerY) * PIXELS_PER_METER,
      );
      this.bouncePadGraphics.push(root);
      this.hazardLayer.addChild(root);
    }

    // 3. Explosive Barrels (amber/purple PEGI 12 hazard barrels)
    const barrelTex = this.propTextures.get('explosive_barrel');
    for (let i = 0; i < EXPLOSIVE_BARREL_DEFS.length; i++) {
      const def = EXPLOSIVE_BARREL_DEFS[i];
      const bW = def.width * PIXELS_PER_METER;
      const bH = def.height * PIXELS_PER_METER;
      const root = new Container();
      if (barrelTex !== undefined) {
        const s = new Sprite(barrelTex);
        s.anchor.set(0.5, 0.5);
        s.width = bW;
        s.height = bH;
        root.addChild(s);
      } else {
        const g = new Graphics()
          .roundRect(-bW * 0.5, -bH * 0.5, bW, bH, 5)
          .fill(HAZARD_PALETTE.BARREL_PRIMARY)
          .stroke({ color: HAZARD_PALETTE.BARREL_OUTLINE, width: 2.5 })
          .rect(-bW * 0.46, -bH * 0.18, bW * 0.92, bH * 0.36)
          .fill(HAZARD_PALETTE.BARREL_ACCENT)
          .moveTo(0, -bH * 0.14)
          .lineTo(bW * 0.22, 0)
          .lineTo(0, bH * 0.14)
          .lineTo(-bW * 0.22, 0)
          .closePath()
          .fill(PALETTE.SPARK_COLOR);
        root.addChild(g);
      }

      root.position.set(
        def.centerX * PIXELS_PER_METER,
        (ARENA_HEIGHT_M - def.centerY) * PIXELS_PER_METER,
      );
      this.barrelGraphics.push(root);
      this.hazardLayer.addChild(root);
    }
  }

  private buildSupplyDropVisuals(): void {
    const appleTex = this.propTextures.get('healing_apple');
    const bombTex = this.propTextures.get('shockwave_bomb');
    for (let i = 0; i < MAX_ACTIVE_SUPPLY_DROPS; i++) {
      const container = new Container();
      container.visible = false;

      let apple: Container;
      if (appleTex !== undefined) {
        const s = new Sprite(appleTex);
        s.anchor.set(0.5, 0.5);
        s.width = 30;
        s.height = 30;
        apple = s;
      } else {
        apple = new Graphics()
          .circle(0, 2, 13)
          .fill(HAZARD_PALETTE.SUPPLY_APPLE_PRIMARY)
          .stroke({ color: PALETTE.PLAYER_OUTLINE, width: 2.5 })
          .ellipse(4, -12, 6, 3.5)
          .fill(HAZARD_PALETTE.SUPPLY_APPLE_ACCENT)
          .rect(-2, -14, 4, 6)
          .fill(PALETTE.PLAYER_ACCENT);
      }
      apple.visible = false;

      let bomb: Container;
      if (bombTex !== undefined) {
        const s = new Sprite(bombTex);
        s.anchor.set(0.5, 0.5);
        s.width = 32;
        s.height = 32;
        bomb = s;
      } else {
        bomb = new Graphics()
          .circle(0, 2, 13)
          .fill(HAZARD_PALETTE.SUPPLY_BOMB_PRIMARY)
          .stroke({ color: PALETTE.PLAYER_OUTLINE, width: 2.5 })
          .moveTo(0, -8)
          .lineTo(4, 0)
          .lineTo(10, 2)
          .lineTo(4, 5)
          .lineTo(0, 11)
          .lineTo(-4, 5)
          .lineTo(-10, 2)
          .lineTo(-4, 0)
          .closePath()
          .fill(HAZARD_PALETTE.SUPPLY_BOMB_ACCENT);
      }
      bomb.visible = false;

      container.addChild(apple);
      container.addChild(bomb);
      this.hazardLayer.addChild(container);
      this.supplyDropVisuals.push({ container, apple, bomb });
    }
  }

  private buildCombatVfxSystem(): void {
    // 1. Pre-allocated pooled projectile visuals (zero alloc in render)
    const slashFrames = this.vfxFramesBySheet.get('slash_arc_sheet');
    const fireballFrames = this.vfxFramesBySheet.get('fireball_sheet');
    for (let i = 0; i < MAX_ACTIVE_PROJECTILES; i++) {
      const container = new Container();
      container.visible = false;

      const slash = new Graphics()
        .moveTo(-10, -16)
        .quadraticCurveTo(18, 0, -10, 16)
        .quadraticCurveTo(4, 0, -10, -16)
        .closePath()
        .fill({ color: PALETTE.PLAYER_PRIMARY, alpha: 0.9 })
        .stroke({ color: PALETTE.PLAYER_ACCENT, width: 2.5 });
      slash.visible = false;

      let slashSprite: Sprite | null = null;
      if (slashFrames !== undefined && slashFrames.length > 0) {
        slashSprite = new Sprite(slashFrames[0]);
        slashSprite.anchor.set(0.5, 0.5);
        slashSprite.width = 48;
        slashSprite.height = 64;
        slashSprite.visible = false;
      }

      const fireball = new Graphics()
        .circle(0, 0, 14)
        .fill({ color: 0xff9100, alpha: 0.45 })
        .circle(0, 0, 9.5)
        .fill(0xffab40)
        .circle(2, 0, 5)
        .fill(PALETTE.SPARK_COLOR);
      fireball.visible = false;

      let fireballSprite: Sprite | null = null;
      if (fireballFrames !== undefined && fireballFrames.length > 0) {
        fireballSprite = new Sprite(fireballFrames[0]);
        fireballSprite.anchor.set(0.68, 0.5);
        fireballSprite.width = 62;
        fireballSprite.height = 38;
        fireballSprite.visible = false;
      }

      container.addChild(slash);
      if (slashSprite !== null) {
        container.addChild(slashSprite);
      }
      container.addChild(fireball);
      if (fireballSprite !== null) {
        container.addChild(fireballSprite);
      }
      this.combatVfxLayer.addChild(container);
      this.projectileVisuals.push({
        container,
        slash,
        fireball,
        slashSprite,
        fireballSprite,
      });
    }

    // 1b. Pre-allocated animated sprite-sheet VFX pool (zero alloc in render)
    this.vfxAnimPool = new ObjectPool<PooledVfxAnim>(
      () => {
        const sprite = new Sprite(Texture.EMPTY);
        sprite.anchor.set(0.5, 0.5);
        sprite.visible = false;
        this.combatVfxLayer.addChild(sprite);
        return {
          sprite,
          frames: null,
          frameCount: 0,
          fps: 16,
          elapsedSec: 0,
          worldX: 0,
          worldY: 0,
          baseScaleX: 1,
          baseScaleY: 1,
        };
      },
      (slot) => {
        slot.sprite.visible = false;
        slot.sprite.tint = 0xffffff;
        slot.sprite.alpha = 1;
        slot.sprite.rotation = 0;
        slot.frames = null;
        slot.frameCount = 0;
        slot.elapsedSec = 0;
      },
      MAX_VFX_ANIM_SLOTS,
    );

    // 2. Pre-allocated lightning arc graphics
    for (let i = 0; i < MAX_LIGHTNING_VISUALS; i++) {
      const graphic = new Graphics();
      graphic.visible = false;
      this.combatVfxLayer.addChild(graphic);
      this.lightningArcVisuals.push({
        graphic,
        lifeSec: 0,
        maxLifeSec: LIGHTNING_ARC_LIFE_SEC,
      });
    }

    // 3. Pre-allocated shockwave / telegraph ring graphics (100px unit radius)
    for (let i = 0; i < MAX_SHOCKWAVE_RINGS; i++) {
      const graphic = new Graphics()
        .circle(0, 0, 100)
        .stroke({ color: 0xffffff, width: 4 });
      graphic.visible = false;
      this.combatVfxLayer.addChild(graphic);
      this.shockwaveRingVisuals.push({
        graphic,
        lifeSec: 0,
        maxLifeSec: 0.35,
        startScale: 0.2,
        endScale: 1,
        startAlpha: 0.9,
      });
    }

    // 4. Player Kinetic Shield aura ring
    this.shieldRingGraphic
      .circle(0, 0, 36)
      .fill({ color: PALETTE.PLAYER_PRIMARY, alpha: 0.1 })
      .stroke({ color: PALETTE.PLAYER_PRIMARY, width: 3, alpha: 0.85 });
    this.shieldRingGraphic.visible = false;
    this.combatVfxLayer.addChild(this.shieldRingGraphic);

    // 5. Rotating geometric stun stars (PEGI 12, zero red)
    this.stunStarsContainer.visible = false;
    const spikes = 5;
    const outerR = 6.5;
    const innerR = 3;
    for (let s = 0; s < 3; s++) {
      const star = new Graphics();
      for (let k = 0; k < spikes * 2; k++) {
        const r = k % 2 === 0 ? outerR : innerR;
        const a = (k * Math.PI) / spikes - Math.PI * 0.5;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (k === 0) {
          star.moveTo(px, py);
        } else {
          star.lineTo(px, py);
        }
      }
      star
        .closePath()
        .fill(s % 2 === 0 ? PALETTE.PLAYER_ACCENT : PALETTE.PLAYER_PRIMARY)
        .stroke({ color: PALETTE.PLAYER_OUTLINE, width: 1.5 });
      this.stunStarItems.push(star);
      this.stunStarsContainer.addChild(star);
    }
    this.combatVfxLayer.addChild(this.stunStarsContainer);
  }

  private buildParticleSystem(): void {
    const atlasG = new Graphics();
    // Slot 0 (0..16): spark - elongated diamond
    atlasG
      .moveTo(1, 8)
      .lineTo(8, 5)
      .lineTo(15, 8)
      .lineTo(8, 11)
      .closePath()
      .fill(0xffffff);
    // Slot 1 (16..32): smoke - soft puff circle
    atlasG
      .circle(24, 8, 7)
      .fill({ color: 0xffffff, alpha: 0.45 })
      .circle(24, 8, 4.5)
      .fill({ color: 0xffffff, alpha: 0.92 });
    // Slot 2 (32..48): shard - faceted armor shard polygon
    atlasG
      .moveTo(35, 3)
      .lineTo(45, 5)
      .lineTo(43, 13)
      .lineTo(34, 11)
      .closePath()
      .fill(0xffffff);

    const atlasTex = this.app.renderer.generateTexture({
      target: atlasG,
      frame: new Rectangle(0, 0, 48, 16),
    });
    atlasG.destroy();
    this.vfxAtlasTexture = atlasTex;

    const sparkTex = new Texture({
      source: atlasTex.source,
      frame: new Rectangle(0, 0, 16, 16),
    });
    const smokeTex = new Texture({
      source: atlasTex.source,
      frame: new Rectangle(16, 0, 16, 16),
    });
    const shardTex = new Texture({
      source: atlasTex.source,
      frame: new Rectangle(32, 0, 16, 16),
    });
    this.sparkTexture = sparkTex;
    this.smokeTexture = smokeTex;
    this.shardTexture = shardTex;

    const container = new ParticleContainer<Particle>({
      texture: atlasTex,
      dynamicProperties: {
        position: true,
        rotation: true,
        vertex: true,
        color: true,
        uvs: true,
      },
    });
    this.worldContainer.addChild(container);

    this.particlePool = new ObjectPool<PooledParticle>(
      () => {
        const sprite = new Particle({
          texture: sparkTex,
          anchorX: 0.5,
          anchorY: 0.5,
          x: -9999,
          y: -9999,
          scaleX: 0,
          scaleY: 0,
          alpha: 0,
          tint: 0xffffff,
        });
        container.addParticle(sprite);
        return {
          sprite,
          kind: 'spark',
          vx: 0,
          vy: 0,
          angularVelocity: 0,
          lifeSec: 0,
          maxLifeSec: 1,
          startScale: 1,
          endScale: 0,
          startAlpha: 1,
          gravityScale: 0,
        };
      },
      (item) => {
        item.sprite.alpha = 0;
        item.sprite.scaleX = 0;
        item.sprite.scaleY = 0;
        item.sprite.x = -9999;
        item.sprite.y = -9999;
        item.sprite.rotation = 0;
        item.lifeSec = 0;
        item.angularVelocity = 0;
      },
      MAX_VFX_PARTICLES,
    );
  }

  private buildDebrisSystem(): void {
    const debrisG = new Graphics()
      .moveTo(2, 1)
      .lineTo(10, 2)
      .lineTo(11, 8)
      .lineTo(4, 11)
      .lineTo(1, 6)
      .closePath()
      .fill(0xffffff);
    const tex = this.app.renderer.generateTexture({
      target: debrisG,
      frame: new Rectangle(0, 0, 12, 12),
    });
    debrisG.destroy();
    this.debrisTexture = tex;

    this.debrisPool = new ObjectPool<PooledDebris>(
      () => {
        const sprite = new Sprite(tex);
        sprite.anchor.set(0.5);
        sprite.visible = false;
        sprite.alpha = 0;
        this.debrisLayer.addChild(sprite);
        return {
          sprite,
          vx: 0,
          vy: 0,
          angularVelocity: 0,
          lifeSec: 0,
          maxLifeSec: 0.6,
          baseScale: 1,
          gravityScale: 1.35,
        };
      },
      (item) => {
        item.sprite.visible = false;
        item.sprite.alpha = 0;
        item.sprite.position.set(-9999, -9999);
        item.sprite.rotation = 0;
        item.lifeSec = 0;
      },
      MAX_DEBRIS_ITEMS,
    );
  }

  private buildDamagePopupSystem(): void {
    this.popupLightStyle = new TextStyle({
      fontFamily: FONT_BODY,
      fontSize: 13,
      fontWeight: '700',
      fill: 0xcfd8dc,
      stroke: { color: 0x0b0f17, width: 3 },
    });
    this.popupNormalStyle = new TextStyle({
      fontFamily: FONT_BODY,
      fontSize: 16,
      fontWeight: '800',
      fill: PALETTE.PLAYER_OUTLINE,
      stroke: { color: 0x0b0f17, width: 3 },
    });
    this.popupHeavyStyle = new TextStyle({
      fontFamily: FONT_DISPLAY,
      fontSize: 21,
      fontWeight: '900',
      fill: 0xffb74d,
      stroke: { color: 0x0b0f17, width: 4 },
    });
    this.popupCritStyle = new TextStyle({
      fontFamily: FONT_DISPLAY,
      fontSize: 24,
      fontWeight: '900',
      fill: PALETTE.PLAYER_ACCENT,
      stroke: { color: 0x0b0f17, width: 4 },
    });
    this.popupPlayerHitStyle = new TextStyle({
      fontFamily: FONT_BODY,
      fontSize: 17,
      fontWeight: '800',
      fill: PALETTE.ENEMY_PRIMARY,
      stroke: { color: 0x0b0f17, width: 3 },
    });
    this.popupHealStyle = new TextStyle({
      fontFamily: FONT_BODY,
      fontSize: 18,
      fontWeight: '800',
      fill: HAZARD_PALETTE.SUPPLY_APPLE_PRIMARY,
      stroke: { color: 0x0b0f17, width: 3 },
    });

    this.damagePopupPool = new ObjectPool<PooledDamagePopup>(
      () => {
        const text = new Text({ text: '', style: this.popupNormalStyle });
        text.anchor.set(0.5, 0.5);
        text.visible = false;
        text.alpha = 0;
        this.damagePopupLayer.addChild(text);
        return {
          text,
          vx: 0,
          vy: 0,
          lifeSec: 0,
          maxLifeSec: POPUP_NORMAL_LIFE_SEC,
          popScale: 1,
        };
      },
      (item) => {
        item.text.visible = false;
        item.text.alpha = 0;
        item.text.position.set(-9999, -9999);
        item.text.scale.set(1);
        item.lifeSec = 0;
      },
      MAX_DAMAGE_POPUPS,
    );
  }

  private buildFrozenCorpseSystem(): void {
    const boxG = new Graphics()
      .roundRect(1, 1, CORPSE_TEX_SIZE_PX - 2, CORPSE_TEX_SIZE_PX - 2, 5)
      .fill(0xffffff)
      .stroke({ color: 0xeceff1, width: 2 });
    this.corpseBoxTexture = this.app.renderer.generateTexture({
      target: boxG,
      frame: new Rectangle(0, 0, CORPSE_TEX_SIZE_PX, CORPSE_TEX_SIZE_PX),
    });
    boxG.destroy();

    const circleG = new Graphics()
      .circle(CORPSE_TEX_SIZE_PX * 0.5, CORPSE_TEX_SIZE_PX * 0.5, CORPSE_TEX_SIZE_PX * 0.5 - 2)
      .fill(0xffffff)
      .stroke({ color: 0xeceff1, width: 2 });
    this.corpseCircleTexture = this.app.renderer.generateTexture({
      target: circleG,
      frame: new Rectangle(0, 0, CORPSE_TEX_SIZE_PX, CORPSE_TEX_SIZE_PX),
    });
    circleG.destroy();

    const boxTex = this.corpseBoxTexture;
    const circleTex = this.corpseCircleTexture;

    this.frozenCorpsePool = new ObjectPool<PooledFrozenCorpse>(
      () => {
        const container = new Container();
        container.visible = false;
        container.alpha = 0;

        const leftLeg = new Sprite(boxTex);
        leftLeg.anchor.set(0.5);
        const rightLeg = new Sprite(boxTex);
        rightLeg.anchor.set(0.5);
        const leftArm = new Sprite(boxTex);
        leftArm.anchor.set(0.5);
        const torso = new Sprite(boxTex);
        torso.anchor.set(0.5);
        const head = new Sprite(circleTex);
        head.anchor.set(0.5);
        const rightArm = new Sprite(boxTex);
        rightArm.anchor.set(0.5);

        container.addChild(leftLeg);
        container.addChild(rightLeg);
        container.addChild(leftArm);
        container.addChild(torso);
        container.addChild(head);
        container.addChild(rightArm);
        this.corpseLayer.addChild(container);

        return {
          container,
          torso,
          head,
          leftArm,
          rightArm,
          leftLeg,
          rightLeg,
          lifeSec: 0,
          maxLifeSec: CORPSE_FADE_DURATION_SEC,
        };
      },
      (item) => {
        item.container.visible = false;
        item.container.alpha = 0;
        item.lifeSec = 0;
      },
      MAX_FROZEN_CORPSES,
    );
  }

  private syncFighterVisuals(physics: PhysicsWorld): void {
    // 1. Remove any visuals whose fighter was explicitly destroyed this step or reset
    for (let i = 0; i < physics.destroyedFighterCount; i++) {
      const id = physics.destroyedFighterIds[i];
      if (id !== 0 && this.fighterVisualsById.has(id)) {
        this.removeFighterVisualById(id);
      }
    }

    for (let i = this.fighterVisuals.length - 1; i >= 0; i--) {
      const v = this.fighterVisuals[i];
      if (v.fighter.destroyed) {
        this.destroyFighterVisualAt(i);
      }
    }

    // 2. Create visuals for newly spawned fighters
    for (let i = 0; i < physics.allFighters.length; i++) {
      const fighter = physics.allFighters[i];
      if (fighter.destroyed || this.fighterVisualsById.has(fighter.fighterId)) {
        continue;
      }
      const visual = this.createFighterVisual(fighter);
      this.applyVisualScale(visual, this.scaleRatio);
      this.fighterVisuals.push(visual);
      this.fighterVisualsById.set(fighter.fighterId, visual);

      this.fightersLayer.addChild(visual.leftLeg);
      this.fightersLayer.addChild(visual.rightLeg);
      this.fightersLayer.addChild(visual.leftArm);
      this.fightersLayer.addChild(visual.torso);
      this.fightersLayer.addChild(visual.head);
      this.fightersLayer.addChild(visual.rightArm);
      if (visual.swingTrail !== null) {
        this.fightersLayer.addChild(visual.swingTrail);
      }
      if (visual.weapon !== null) {
        this.fightersLayer.addChild(visual.weapon);
      }
      if (visual.overheadMarker !== null) {
        this.fightersLayer.addChild(visual.overheadMarker);
      }
      if (visual.hpBar !== null) {
        this.fightersLayer.addChild(visual.hpBar);
      }
    }
  }

  private removeFighterVisualById(fighterId: number): void {
    for (let i = this.fighterVisuals.length - 1; i >= 0; i--) {
      if (this.fighterVisuals[i].fighter.fighterId === fighterId) {
        this.destroyFighterVisualAt(i);
        return;
      }
    }
  }

  private destroyFighterVisualAt(index: number): void {
    const v = this.fighterVisuals[index];
    this.fighterVisualsById.delete(v.fighter.fighterId);

    const lastIdx = this.fighterVisuals.length - 1;
    if (index !== lastIdx) {
      this.fighterVisuals[index] = this.fighterVisuals[lastIdx];
    }
    this.fighterVisuals.pop();

    this.detachAndDestroyGraphic(v.leftLeg);
    this.detachAndDestroyGraphic(v.rightLeg);
    this.detachAndDestroyGraphic(v.leftArm);
    this.detachAndDestroyGraphic(v.torso);
    this.detachAndDestroyGraphic(v.head);
    this.detachAndDestroyGraphic(v.rightArm);
    if (v.weapon !== null) {
      this.detachAndDestroyContainer(v.weapon);
    }
    if (v.swingTrail !== null) {
      this.detachAndDestroyGraphic(v.swingTrail);
    }
    if (v.overheadMarker !== null) {
      this.detachAndDestroyGraphic(v.overheadMarker);
    }
    if (v.hpBar !== null) {
      this.detachAndDestroyGraphic(v.hpBar);
    }
  }

  private detachAndDestroyGraphic(g: Graphics): void {
    if (g.parent !== null) {
      g.parent.removeChild(g);
    }
    g.destroy();
  }

  private detachAndDestroyContainer(c: Container): void {
    if (c.parent !== null) {
      c.parent.removeChild(c);
    }
    c.destroy({ children: true });
  }

  private applyVisualScale(v: FighterVisual, ratio: number): void {
    v.torso.scale.set(ratio);
    v.head.scale.set(ratio);
    v.leftArm.scale.set(ratio);
    v.rightArm.scale.set(ratio);
    v.leftLeg.scale.set(ratio);
    v.rightLeg.scale.set(ratio);
    if (v.weapon !== null) {
      const weaponMult = v.fighter.isPlayer ? this.displayedWeaponScaleMult : 1;
      v.weapon.scale.set(ratio * weaponMult);
    }
    if (v.overheadMarker !== null) {
      v.overheadMarker.scale.set(ratio);
    }
  }

  private buildWeaponVisual(weaponId: WeaponId): {
    root: Container;
    tintTarget: Sprite | Graphics;
  } {
    const def = STARTER_WEAPONS[weaponId];
    const tex = this.weaponTextures.get(weaponId);
    if (tex !== undefined) {
      const targetLengthPx = def.reachM * PIXELS_PER_METER;
      const targetWidthPx = def.widthM * PIXELS_PER_METER;
      const texW = Math.max(1, tex.width);
      const texH = Math.max(1, tex.height);
      const scaleX = (targetLengthPx * WEAPON_VISUAL_SCALE) / texW;
      const scaleY = Math.max(
        scaleX,
        (targetWidthPx * WEAPON_VISUAL_SCALE) / texH,
      );

      const sprite = new Sprite(tex);
      sprite.anchor.set(WEAPON_GRIP_ANCHOR_X, WEAPON_GRIP_ANCHOR_Y);
      sprite.rotation = Math.PI * 0.5;
      sprite.scale.set(scaleX, scaleY);
      sprite.position.set(0, -WEAPON_PHYSICS_GRIP_OFFSET_RATIO * targetLengthPx);

      const root = new Container();
      root.addChild(sprite);
      return { root, tintTarget: sprite };
    }

    const fallback = this.buildWeaponGraphicFallback(weaponId);
    return { root: fallback, tintTarget: fallback };
  }

  private buildWeaponGraphicFallback(weaponId: WeaponId): Graphics {
    const def = STARTER_WEAPONS[weaponId];
    const weapW = def.widthM * PIXELS_PER_METER;
    const weapH = def.reachM * PIXELS_PER_METER;

    if (weaponId === 'war_hammer') {
      const shaftW = Math.max(4, weapW * 0.48);
      const headH = weapH * 0.3;
      const headW = weapW * 2.1;
      return new Graphics()
        .roundRect(-shaftW * 0.5, -weapH * 0.5, shaftW, weapH * 0.78, 2)
        .fill(PALETTE.ARENA_BORDER)
        .stroke({ color: def.accentColor, width: 2 })
        .roundRect(-headW * 0.5, weapH * 0.18, headW, headH, 4)
        .fill(def.color)
        .stroke({ color: PALETTE.PLAYER_OUTLINE, width: 3 });
    }

    if (weaponId === 'long_spear') {
      const shaftW = Math.max(4, weapW * 0.8);
      const tipH = weapH * 0.24;
      return new Graphics()
        .roundRect(-shaftW * 0.5, -weapH * 0.5, shaftW, weapH * 0.8, 2)
        .fill(PALETTE.ARENA_BORDER)
        .stroke({ color: def.accentColor, width: 2 })
        .moveTo(-weapW * 1.15, weapH * 0.26)
        .lineTo(0, weapH * 0.5 + tipH * 0.15)
        .lineTo(weapW * 1.15, weapH * 0.26)
        .closePath()
        .fill(def.color)
        .stroke({ color: PALETTE.PLAYER_OUTLINE, width: 2.5 });
    }

    // Default: knight_sword (matches Week 2 proportions)
    const fallbackW = WEAPON_WIDTH_M * PIXELS_PER_METER;
    const fallbackH = WEAPON_HEIGHT_M * PIXELS_PER_METER;
    const bladeW = weapW > 0 ? weapW : fallbackW;
    const bladeH = weapH > 0 ? weapH : fallbackH;
    return new Graphics()
      .roundRect(-bladeW * 0.5, -bladeH * 0.5, bladeW, bladeH, 3)
      .fill(def.color)
      .stroke({ color: def.accentColor, width: 3 })
      .rect(-bladeW * 0.95, -bladeH * 0.44, bladeW * 1.9, bladeH * 0.14)
      .fill(def.accentColor);
  }

  private buildOverheadIcon(
    kind: OverheadIconKind,
    accent: number,
    outline: number,
  ): Graphics {
    const g = new Graphics();
    switch (kind) {
      case 'circle':
        g.circle(0, 0, 7)
          .fill(accent)
          .stroke({ color: outline, width: 2 });
        break;
      case 'wings':
        g.moveTo(0, 2)
          .lineTo(-10, -6)
          .lineTo(-5, 5)
          .lineTo(0, 2)
          .lineTo(5, 5)
          .lineTo(10, -6)
          .closePath()
          .fill(accent)
          .stroke({ color: outline, width: 2 });
        break;
      case 'square':
        g.rect(-7, -7, 14, 14)
          .fill(accent)
          .stroke({ color: outline, width: 2 });
        break;
      case 'crown':
        g.moveTo(-11, 6)
          .lineTo(-11, -5)
          .lineTo(-5, 1)
          .lineTo(0, -8)
          .lineTo(5, 1)
          .lineTo(11, -5)
          .lineTo(11, 6)
          .closePath()
          .fill(PALETTE.WEAPON_COLOR)
          .stroke({ color: outline, width: 2 });
        break;
      case 'star': {
        const spikes = 5;
        const outerR = 10;
        const innerR = 4.5;
        for (let i = 0; i < spikes * 2; i++) {
          const r = i % 2 === 0 ? outerR : innerR;
          const angle = (i * Math.PI) / spikes - Math.PI * 0.5;
          const x = Math.cos(angle) * r;
          const y = Math.sin(angle) * r;
          if (i === 0) {
            g.moveTo(x, y);
          } else {
            g.lineTo(x, y);
          }
        }
        g.closePath()
          .fill(PALETTE.SPARK_COLOR)
          .stroke({ color: outline, width: 2 });
        break;
      }
      case 'diamond':
      default:
        g.moveTo(0, -9)
          .lineTo(7, 0)
          .lineTo(0, 9)
          .lineTo(-7, 0)
          .closePath()
          .fill(accent)
          .stroke({ color: outline, width: 2 });
        break;
    }
    return g;
  }

  private createFighterVisual(fighter: RagdollFighter): FighterVisual {
    const isPlayer = fighter.isPlayer;
    // P1 keeps the cyan identity; the local P2 duelist uses lime so both
    // player ragdolls stay readable against the orange/purple enemies.
    const isPlayer2 = isPlayer && fighter.fighterId !== 1;
    const archCfg =
      !isPlayer && fighter.archetype !== null
        ? ENEMY_ARCHETYPES[fighter.archetype]
        : null;

    const enemyBase = resolveEnemyColors(this.colorblindMode, {
      primary: archCfg?.primaryColor ?? PALETTE.ENEMY_PRIMARY,
      accent: archCfg?.accentColor ?? PALETTE.ENEMY_ACCENT,
      outline: archCfg?.outlineColor ?? PALETTE.ENEMY_OUTLINE,
    });

    const primary = isPlayer2
      ? PALETTE.PLAYER2_PRIMARY
      : isPlayer
        ? PALETTE.PLAYER_PRIMARY
        : enemyBase.primary;
    const accent = isPlayer2
      ? PALETTE.PLAYER2_ACCENT
      : isPlayer
        ? PALETTE.PLAYER_ACCENT
        : enemyBase.accent;
    const outline = isPlayer2
      ? PALETTE.PLAYER2_OUTLINE
      : isPlayer
        ? PALETTE.PLAYER_OUTLINE
        : enemyBase.outline;
    const strokeW = isPlayer || archCfg?.isBoss ? 3.5 : 3;
    const s = fighter.scale;

    const legW = LEG_WIDTH_M * s * PIXELS_PER_METER;
    const legH = LEG_HEIGHT_M * s * PIXELS_PER_METER;
    const leftLeg = new Graphics()
      .roundRect(-legW * 0.5, -legH * 0.5, legW, legH, 4 * s)
      .fill(accent)
      .stroke({ color: outline, width: strokeW });
    const rightLeg = new Graphics()
      .roundRect(-legW * 0.5, -legH * 0.5, legW, legH, 4 * s)
      .fill(accent)
      .stroke({ color: outline, width: strokeW });

    const armW = ARM_WIDTH_M * s * PIXELS_PER_METER;
    const armH = ARM_HEIGHT_M * s * PIXELS_PER_METER;
    const leftArm = new Graphics()
      .roundRect(-armW * 0.5, -armH * 0.5, armW, armH, 4 * s)
      .fill(primary)
      .stroke({ color: outline, width: strokeW });
    const rightArm = new Graphics()
      .roundRect(-armW * 0.5, -armH * 0.5, armW, armH, 4 * s)
      .fill(primary)
      .stroke({ color: outline, width: strokeW });

    const torsoW = TORSO_WIDTH_M * s * PIXELS_PER_METER;
    const torsoH = TORSO_HEIGHT_M * s * PIXELS_PER_METER;
    const torso = new Graphics()
      .roundRect(-torsoW * 0.5, -torsoH * 0.5, torsoW, torsoH, 6 * s)
      .fill(primary)
      .stroke({ color: outline, width: strokeW })
      .rect(-torsoW * 0.3, -torsoH * 0.16, torsoW * 0.6, torsoH * 0.2)
      .fill(accent);

    const headR = HEAD_RADIUS_M * s * PIXELS_PER_METER;
    const head = new Graphics()
      .circle(0, 0, headR)
      .fill(primary)
      .stroke({ color: outline, width: strokeW });

    if (isPlayer) {
      head
        .roundRect(-headR * 0.55, -headR * 0.25, headR * 1.1, headR * 0.38, 2)
        .fill(accent);
    } else {
      head.circle(0, 0, headR * 0.35).fill(accent);
    }

    // Week 5: Visible armor plating on Wave 5 boss_golem (torso chest plate, shoulder pauldrons & brow guard)
    if (fighter.archetype === 'boss_golem') {
      const armorFill = 0x546e7a;
      const armorTrim = 0xcfd8dc;
      torso
        .roundRect(
          -torsoW * 0.42,
          -torsoH * 0.44,
          torsoW * 0.84,
          torsoH * 0.54,
          5 * s,
        )
        .fill(armorFill)
        .stroke({ color: armorTrim, width: 2.5 })
        .roundRect(
          -torsoW * 0.22,
          -torsoH * 0.28,
          torsoW * 0.44,
          torsoH * 0.22,
          3 * s,
        )
        .fill(PALETTE.PLAYER_ACCENT);

      leftArm
        .roundRect(-armW * 0.82, -armH * 0.56, armW * 1.64, armH * 0.36, 5 * s)
        .fill(armorFill)
        .stroke({ color: armorTrim, width: 2.5 });
      rightArm
        .roundRect(-armW * 0.82, -armH * 0.56, armW * 1.64, armH * 0.36, 5 * s)
        .fill(armorFill)
        .stroke({ color: armorTrim, width: 2.5 });

      head
        .roundRect(-headR * 0.92, -headR * 0.88, headR * 1.84, headR * 0.52, 4 * s)
        .fill(armorFill)
        .stroke({ color: armorTrim, width: 2.5 });
    }

    this.applyArchetypeSilhouette(
      isPlayer,
      archCfg?.id ?? null,
      { torso, head, leftArm, rightArm, leftLeg, rightLeg },
      {
        torsoW,
        torsoH,
        headR,
        armW,
        armH,
        legW,
        legH,
        s,
        strokeW,
        primary,
        accent,
        outline,
      },
    );

    let weapon: Container | null = null;
    let weaponTintTarget: Sprite | Graphics | null = null;
    let swingTrail: Graphics | null = null;
    if (fighter.weaponBody !== null) {
      const built = this.buildWeaponVisual(this.displayedWeaponId);
      weapon = built.root;
      weaponTintTarget = built.tintTarget;
      swingTrail = new Graphics();
    }

    let overheadMarker: Graphics | null = null;
    let hpBar: Graphics | null = null;
    if (!isPlayer) {
      const iconKind: OverheadIconKind = archCfg?.overheadIcon ?? 'diamond';
      overheadMarker = this.buildOverheadIcon(iconKind, accent, outline);
      // Boss HP lives in the top HUD; regular enemies get a compact bar that
      // only appears once damaged, so the screen stays clean at full HP.
      if (!archCfg?.isBoss) {
        hpBar = new Graphics();
        hpBar.visible = false;
      }
    }

    return {
      fighter,
      torso,
      head,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
      weapon,
      weaponTintTarget,
      weaponId: this.displayedWeaponId,
      weaponCritFlashSec: 0,
      swingTrail,
      trailTipXs: new Float64Array(SWING_TRAIL_CAPACITY),
      trailTipYs: new Float64Array(SWING_TRAIL_CAPACITY),
      trailBaseXs: new Float64Array(SWING_TRAIL_CAPACITY),
      trailBaseYs: new Float64Array(SWING_TRAIL_CAPACITY),
      trailAges: new Float64Array(SWING_TRAIL_CAPACITY),
      trailHead: 0,
      trailCount: 0,
      overheadMarker,
      hpBar,
      hpBarRatio: 1,
    };
  }

  /**
   * Per-archetype silhouette pass. The ragdoll keeps the same physics bodies,
   * but each enemy family reads as a different creature at a glance: blob
   * slimes, winged bats, bandaged mummies, blocky golems and horned dragons.
   */
  private applyArchetypeSilhouette(
    isPlayer: boolean,
    archetypeId: string | null,
    parts: {
      torso: Graphics;
      head: Graphics;
      leftArm: Graphics;
      rightArm: Graphics;
      leftLeg: Graphics;
      rightLeg: Graphics;
    },
    dims: {
      torsoW: number;
      torsoH: number;
      headR: number;
      armW: number;
      armH: number;
      legW: number;
      legH: number;
      s: number;
      strokeW: number;
      primary: number;
      accent: number;
      outline: number;
    },
  ): void {
    const { torso, head, leftArm, rightArm, leftLeg, rightLeg } = parts;
    const {
      torsoW,
      torsoH,
      headR,
      armW,
      armH,
      legH,
      s,
      strokeW,
      primary,
      accent,
      outline,
    } = dims;
    if (isPlayer) {
      // Knight crest + belt so the player silhouette differs from enemies.
      head
        .roundRect(-headR * 0.16, -headR * 1.62, headR * 0.32, headR * 0.6, 2)
        .fill(accent)
        .stroke({ color: outline, width: 1.5 });
      torso
        .roundRect(-torsoW * 0.5, -torsoH * 0.05, torsoW, torsoH * 0.16, 3)
        .fill(accent);
      return;
    }

    if (archetypeId === 'slime') {
      // Blob body, no legs, stubby arms, two big eyes.
      leftLeg.visible = false;
      rightLeg.visible = false;
      torso
        .clear()
        .roundRect(
          -torsoW * 0.62,
          -torsoH * 0.4,
          torsoW * 1.24,
          torsoH * 0.98,
          torsoH * 0.48,
        )
        .fill(primary)
        .stroke({ color: outline, width: strokeW })
        .ellipse(-torsoW * 0.2, -torsoH * 0.12, torsoW * 0.18, torsoH * 0.12)
        .fill({ color: 0xffffff, alpha: 0.2 });
      leftArm
        .clear()
        .ellipse(0, 0, armW * 0.95, armH * 0.52)
        .fill(primary)
        .stroke({ color: outline, width: strokeW });
      rightArm
        .clear()
        .ellipse(0, 0, armW * 0.95, armH * 0.52)
        .fill(primary)
        .stroke({ color: outline, width: strokeW });
      head
        .clear()
        .circle(0, 0, headR * 1.08)
        .fill(primary)
        .stroke({ color: outline, width: strokeW })
        .circle(-headR * 0.34, -headR * 0.08, headR * 0.18)
        .fill(outline)
        .circle(headR * 0.34, -headR * 0.08, headR * 0.18)
        .fill(outline)
        .circle(-headR * 0.4, -headR * 0.16, headR * 0.06)
        .fill(0xffffff)
        .circle(headR * 0.28, -headR * 0.16, headR * 0.06)
        .fill(0xffffff);
      return;
    }

    if (archetypeId === 'bat' || archetypeId === 'boss_dragon') {
      // Winged silhouette: arms become wings; head grows ears/horns.
      const isDragon = archetypeId === 'boss_dragon';
      torso
        .clear()
        .roundRect(
          -torsoW * 0.34,
          -torsoH * 0.5,
          torsoW * 0.68,
          torsoH,
          5 * s,
        )
        .fill(primary)
        .stroke({ color: outline, width: strokeW });
      const wingReach = isDragon ? 5.4 : 4.4;
      const drawWing = (g: Graphics, dir: number): void => {
        g.clear()
          .moveTo(0, 0)
          .quadraticCurveTo(
            dir * armW * 2.4,
            -armH * (isDragon ? 2.4 : 1.9),
            dir * armW * wingReach,
            -armH * 0.2,
          )
          .quadraticCurveTo(
            dir * armW * 2.8,
            armH * 0.4,
            dir * armW * 1.1,
            armH * 0.55,
          )
          .quadraticCurveTo(dir * armW * 0.4, armH * 0.12, 0, 0)
          .fill(accent)
          .stroke({ color: outline, width: strokeW });
      };
      drawWing(leftArm, -1);
      drawWing(rightArm, 1);
      leftLeg
        .clear()
        .roundRect(-armW * 0.35, -legH * 0.5, armW * 0.7, legH, 3 * s)
        .fill(accent)
        .stroke({ color: outline, width: strokeW });
      rightLeg
        .clear()
        .roundRect(-armW * 0.35, -legH * 0.5, armW * 0.7, legH, 3 * s)
        .fill(accent)
        .stroke({ color: outline, width: strokeW });
      head
        .moveTo(-headR * 0.78, -headR * 0.5)
        .lineTo(-headR * 0.44, -headR * (isDragon ? 1.95 : 1.7))
        .lineTo(-headR * 0.04, -headR * 0.72)
        .closePath()
        .fill(primary)
        .stroke({ color: outline, width: strokeW })
        .moveTo(headR * 0.78, -headR * 0.5)
        .lineTo(headR * 0.44, -headR * (isDragon ? 1.95 : 1.7))
        .lineTo(headR * 0.04, -headR * 0.72)
        .closePath()
        .fill(primary)
        .stroke({ color: outline, width: strokeW })
        .circle(-headR * 0.28, -headR * 0.02, headR * 0.14)
        .fill(accent)
        .circle(headR * 0.28, -headR * 0.02, headR * 0.14)
        .fill(accent);
      if (isDragon) {
        head
          .moveTo(-headR * 0.2, headR * 0.55)
          .lineTo(0, headR * 1.25)
          .lineTo(headR * 0.2, headR * 0.55)
          .closePath()
          .fill(accent)
          .stroke({ color: outline, width: strokeW });
      }
      return;
    }

    if (archetypeId === 'mummy') {
      // Bandage wraps across torso, head and limbs.
      const wrap = 0xf5e6c8;
      for (let i = 0; i < 4; i++) {
        const y = -torsoH * 0.5 + ((i + 0.5) * torsoH) / 4;
        torso
          .rect(-torsoW * 0.5, y - 1.2 * s, torsoW, 2.4 * s)
          .fill({ color: wrap, alpha: 0.9 });
      }
      head
        .clear()
        .roundRect(-headR * 0.95, -headR * 1.05, headR * 1.9, headR * 2.1, 6 * s)
        .fill(wrap)
        .stroke({ color: outline, width: strokeW })
        .rect(-headR * 0.6, -headR * 0.28, headR * 0.44, headR * 0.24)
        .fill(outline)
        .rect(headR * 0.16, -headR * 0.28, headR * 0.44, headR * 0.24)
        .fill(outline)
        .rect(-headR * 0.95, -headR * 0.4, headR * 1.9, 2 * s)
        .fill({ color: 0xc9b48a, alpha: 0.85 });
      leftArm
        .rect(-armW * 0.5, -armH * 0.16, armW, 2 * s)
        .fill({ color: wrap, alpha: 0.85 });
      rightArm
        .rect(-armW * 0.5, -armH * 0.16, armW, 2 * s)
        .fill({ color: wrap, alpha: 0.85 });
      return;
    }

    if (archetypeId === 'golem_small' || archetypeId === 'boss_golem') {
      // Blocky head + oversized fists; the boss keeps its armour plating.
      if (archetypeId === 'golem_small') {
        head
          .clear()
          .roundRect(-headR * 0.95, -headR * 0.95, headR * 1.9, headR * 1.9, 5 * s)
          .fill(primary)
          .stroke({ color: outline, width: strokeW })
          .roundRect(
            -headR * 0.55,
            -headR * 0.22,
            headR * 1.1,
            headR * 0.22,
            2 * s,
          )
          .fill(accent);
      }
      const fist = (g: Graphics): void => {
        g.circle(0, -armH * 0.42, armW * 0.72)
          .fill(primary)
          .stroke({ color: outline, width: strokeW })
          .circle(0, armH * 0.42, armW * 0.72)
          .fill(primary)
          .stroke({ color: outline, width: strokeW });
      };
      fist(leftArm);
      fist(rightArm);
      return;
    }
  }

  private rebuildPlayerWeaponVisual(weaponId: WeaponId): void {
    const playerVisual = this.fighterVisualsById.get(1);
    if (playerVisual === undefined) {
      this.displayedWeaponId = weaponId;
      return;
    }

    if (playerVisual.weapon !== null) {
      this.detachAndDestroyContainer(playerVisual.weapon);
      playerVisual.weapon = null;
      playerVisual.weaponTintTarget = null;
    }

    if (playerVisual.fighter.weaponBody !== null) {
      const built = this.buildWeaponVisual(weaponId);
      built.root.scale.set(this.scaleRatio * this.displayedWeaponScaleMult);
      playerVisual.weapon = built.root;
      playerVisual.weaponTintTarget = built.tintTarget;
      playerVisual.weaponId = weaponId;
      playerVisual.weaponCritFlashSec = 0;
      playerVisual.trailCount = 0;
      playerVisual.swingTrail?.clear();
      const rightArmIdx = this.fightersLayer.children.indexOf(playerVisual.rightArm);
      if (rightArmIdx >= 0) {
        this.fightersLayer.addChildAt(built.root, rightArmIdx + 1);
      } else {
        this.fightersLayer.addChild(built.root);
      }
    }

    this.displayedWeaponId = weaponId;
  }

  private buildHudTexts(): void {
    const titleStyle = new TextStyle({
      fontFamily: FONT_BODY,
      fontSize: 18,
      fontWeight: '700',
      fill: PALETTE.PLAYER_OUTLINE,
    });
    const hudStyle = new TextStyle({
      fontFamily: FONT_BODY,
      fontSize: 14,
      fontWeight: '600',
      fill: 0xcfd8dc,
    });
    const hintStyle = new TextStyle({
      fontFamily: FONT_BODY,
      fontSize: 13,
      fontWeight: '500',
      fill: PALETTE.PLAYER_ACCENT,
    });

    this.titleText = new Text({ text: STRINGS.TITLE, style: titleStyle });
    this.statusText = new Text({
      text: `${STRINGS.HUD_WAVE}  |  ${STRINGS.HUD_DUMMIES_KNOCKED}: 0`,
      style: hudStyle,
    });
    this.statusText.visible = !this.isCombatMode;

    this.fpsText = new Text({
      text: `${STRINGS.HUD_FPS}: 60`,
      style: hudStyle,
    });
    this.fpsText.anchor.set(1, 0);
    this.fpsText.visible = this.showDebugHud;

    this.controlsText = new Text({
      text:
        this.touchDeviceSupported || this.lastDisplayedTouch
          ? STRINGS.CONTROLS_HINT_MOBILE
          : this.isCombatMode
            ? this.hasSecondPlayer
              ? STRINGS.CONTROLS_HINT_TWO_PLAYER
              : STRINGS.CONTROLS_HINT_COMBAT_DESKTOP
            : STRINGS.CONTROLS_HINT_DESKTOP,
      style: hintStyle,
    });
    this.controlsText.anchor.set(0.5, 1);

    this.audioPromptText = new Text({
      text: STRINGS.AUDIO_PROMPT,
      style: hudStyle,
    });
    this.audioPromptText.anchor.set(1, 1);
    this.audioPromptText.alpha = 0.75;

    this.uiLayer.addChild(this.titleText);
    this.uiLayer.addChild(this.statusText);
    this.uiLayer.addChild(this.fpsText);
    this.uiLayer.addChild(this.controlsText);
    this.uiLayer.addChild(this.audioPromptText);
  }

  private buildMuteButton(): void {
    this.muteButtonContainer = new Container();
    this.muteButtonContainer.eventMode = 'static';
    this.muteButtonContainer.cursor = 'pointer';

    this.muteButtonBg = new Graphics();
    const initialMuted = this.audioController?.isMuted ?? false;
    this.lastDisplayedMuted = initialMuted;
    this.muteButtonText = new Text({
      text: initialMuted ? STRINGS.HUD_MUTE_ON : STRINGS.HUD_MUTE_OFF,
      style: new TextStyle({
        fontFamily: FONT_BODY,
        fontSize: 12,
        fontWeight: '700',
        fill: PALETTE.PLAYER_OUTLINE,
      }),
    });
    this.muteButtonText.anchor.set(0.5, 0.5);

    this.muteButtonContainer.on('pointerdown', () => {
      this.handleFirstGesture();
      this.toggleAudioMute();
    });

    this.muteButtonContainer.addChild(this.muteButtonBg);
    this.muteButtonContainer.addChild(this.muteButtonText);
    this.uiLayer.addChild(this.muteButtonContainer);
  }

  private toggleAudioMute(): void {
    if (this.audioController === null) {
      return;
    }
    const muted = this.audioController.toggleMute();
    this.updateMuteButtonLabel(muted);
    if (!muted) {
      this.audioController.playSfx('ui_click');
    }
  }

  private updateMuteButtonLabel(muted: boolean): void {
    this.lastDisplayedMuted = muted;
    if (this.muteButtonText !== undefined) {
      this.muteButtonText.text = muted
        ? STRINGS.HUD_MUTE_ON
        : STRINGS.HUD_MUTE_OFF;
      this.muteButtonText.style.fill = muted
        ? PALETTE.ENEMY_OUTLINE
        : PALETTE.PLAYER_OUTLINE;
    }
  }

  /**
   * Event-based SFX with a small per-sound throttle. The simulation can emit
   * several damage events in one frame during a big swing; without this the
   * mixer would stack a dozen copies of the same click.
   */
  private tryPlaySfx(
    id: SfxId,
    minIntervalMs = 0,
    volumeScale = 1,
  ): void {
    if (this.audioController === null || this.audioController.isMuted) {
      return;
    }
    const now = performance.now();
    const last = this.lastSfxAtMs[id] ?? -Infinity;
    if (now - last < minIntervalMs) {
      return;
    }
    this.lastSfxAtMs[id] = now;
    if (volumeScale >= 0.999) {
      this.audioController.playSfx(id);
    } else {
      this.audioController.playSfx(id, {
        volumeScale: Math.max(0, volumeScale),
      });
    }
  }

  /**
   * Big centered wave card: "WAVE 3 / 10  WINGS IN THE DARK" plus one line of
   * Rift flavour. Fades/slides in, holds, then fades out before combat starts.
   */
  private showRiftWaveBanner(wave: number, totalWaves: number): void {
    if (this.waveBannerContainer === undefined) {
      return;
    }
    const titles = STRINGS.RIFT_WAVE_TITLES;
    const subtitles = STRINGS.RIFT_WAVE_SUBTITLES;
    const idx = clamp(
      Math.round(wave) - 1,
      0,
      Math.max(0, titles.length - 1),
    );
    const title = titles[idx] ?? '';
    const subtitle = subtitles[idx] ?? '';
    const compact = this.viewportWidth < 680 || this.viewportHeight < 500;

    this.waveBannerTitle.style.fontSize = compact ? 22 : 30;
    this.waveBannerTitle.text = `${STRINGS.RIFT_WAVE_TITLE_PREFIX}${wave} / ${totalWaves}  ${title}`;
    this.waveBannerSubtitle.style.fontSize = compact ? 12 : 13;
    this.waveBannerSubtitle.text = subtitle;

    const maxW = Math.max(160, Math.min(620, this.viewportWidth - 48));
    this.waveBannerTitle.scale.set(1);
    if (this.waveBannerTitle.width > maxW) {
      this.waveBannerTitle.scale.set(maxW / this.waveBannerTitle.width);
    }
    this.waveBannerSubtitle.scale.set(1);
    if (this.waveBannerSubtitle.width > maxW) {
      this.waveBannerSubtitle.scale.set(maxW / this.waveBannerSubtitle.width);
    }

    const contentW = Math.max(
      this.waveBannerTitle.width,
      this.waveBannerSubtitle.width,
    );
    const bannerH = compact ? 58 : 68;
    this.waveBannerBg
      .clear()
      .roundRect(-contentW * 0.5 - 20, -bannerH * 0.5, contentW + 40, bannerH, 11)
      .fill({ color: 0x0b0f17, alpha: 0.58 })
      .stroke({ color: PALETTE.ARENA_BORDER, width: 1.5, alpha: 0.9 });

    this.waveBannerSec = 2.8;
    this.waveBannerContainer.alpha = 0;
    this.waveBannerContainer.position.y = this.waveBannerBaseY;
    this.waveBannerContainer.visible = true;
  }

  private buildCombatHud(): void {
    this.combatHudContainer.visible = this.isCombatMode;
    this.bossHudContainer.visible = false;
    this.overlayContainer.visible = false;

    const hudStyle = new TextStyle({
      fontFamily: FONT_BODY,
      fontSize: 13,
      fontWeight: '600',
      fill: 0xeceff1,
    });
    const pillStyle = new TextStyle({
      fontFamily: FONT_BODY,
      fontSize: 12,
      fontWeight: '700',
      fill: PALETTE.PLAYER_OUTLINE,
    });

    // Player HP bar (pre-built background + fill scaled via scale.x)
    this.hpBarBg = new Graphics()
      .roundRect(0, 0, this.hpBarWidthPx, 14, 4)
      .fill(0x141923)
      .stroke({ color: PALETTE.PLAYER_OUTLINE, width: 1.5, alpha: 0.75 });
    this.hpBarFill = new Graphics()
      .roundRect(0, 0, this.hpBarWidthPx - 4, 10, 3)
      .fill(PALETTE.PLAYER_PRIMARY);
    // Lingering "damage ghost" behind the instant fill: catches the eye after
    // a hit and eases back to the real HP instead of popping.
    this.hpBarTrail = new Graphics()
      .roundRect(0, 0, this.hpBarWidthPx - 4, 10, 3)
      .fill({ color: 0xffcc80, alpha: 0.9 });
    this.waveBadgeBg = new Graphics();
    this.hpText = new Text({
      text: `${STRINGS.HUD_HP_LABEL} 100 / 100`,
      style: hudStyle,
    });
    this.waveStatusText = new Text({
      text: `${STRINGS.HUD_WAVE_PREFIX}1 / 10  |  ${STRINGS.HUD_ENEMIES_LEFT} 0`,
      style: hudStyle,
    });
    this.weaponLabelText = new Text({
      text: `${STRINGS.HUD_WEAPON_LABEL} ${STRINGS.WEAPON_KNIGHT_SWORD}`,
      style: new TextStyle({
        fontFamily: FONT_BODY,
        fontSize: 13,
        fontWeight: '600',
        fill: PALETTE.PLAYER_ACCENT,
      }),
    });
    this.goldText = new Text({
      text: `${STRINGS.HUD_GOLD_PREFIX} 0`,
      style: new TextStyle({
        fontFamily: FONT_BODY,
        fontSize: 13,
        fontWeight: '700',
        fill: PALETTE.PLAYER_ACCENT,
      }),
    });

    this.onboardingText = new Text({
      text: this.isVersusMode
        ? STRINGS.ONBOARDING_HINT_VERSUS
        : this.hasSecondPlayer
          ? STRINGS.ONBOARDING_HINT_COOP
          : this.touchDeviceSupported || this.lastDisplayedTouch
            ? STRINGS.ONBOARDING_HINT_TOUCH
            : STRINGS.ONBOARDING_HINT,
      style: new TextStyle({
        fontFamily: FONT_BODY,
        fontSize: 16,
        fontWeight: '600',
        fill: PALETTE.PLAYER_OUTLINE,
        align: 'center',
        wordWrap: true,
        wordWrapWidth: 640,
        lineHeight: 22,
      }),
    });
    this.onboardingText.anchor.set(0.5, 0.5);
    this.onboardingText.visible = false;

    this.combatHudContainer.addChild(this.hpBarBg);
    this.combatHudContainer.addChild(this.hpBarTrail);
    this.combatHudContainer.addChild(this.hpBarFill);
    this.combatHudContainer.addChild(this.hpText);
    this.combatHudContainer.addChild(this.waveBadgeBg);
    this.combatHudContainer.addChild(this.waveStatusText);
    this.combatHudContainer.addChild(this.weaponLabelText);
    this.combatHudContainer.addChild(this.goldText);

    // 3 clickable/tappable weapon selector pills
    for (let i = 0; i < WEAPON_SLOT_ORDER.length; i++) {
      const weaponId = WEAPON_SLOT_ORDER[i];
      const slot = (i + 1) as 1 | 2 | 3 | 4 | 5 | 6;
      const container = new Container();
      container.eventMode = 'static';
      container.cursor = 'pointer';
      container.visible = this.usableWeaponIds.has(weaponId);

      const inactiveBg = new Graphics();
      const activeBg = new Graphics();
      activeBg.visible = weaponId === this.displayedWeaponId;
      inactiveBg.visible = weaponId !== this.displayedWeaponId;

      const label = new Text({
        text: `[${slot}] ${getWeaponDisplayName(weaponId)}`,
        style: pillStyle,
      });
      label.anchor.set(0.5, 0.5);

      container.on('pointerdown', () => {
        if (this._draftModal.visible) {
          return;
        }
        this.handleFirstGesture();
        if (weaponId === this.displayedWeaponId) {
          this.audioController?.playSfx('ui_click');
        }
        this.inputManager?.queueWeaponSlot(slot);
      });

      container.addChild(inactiveBg);
      container.addChild(activeBg);
      container.addChild(label);
      this.combatHudContainer.addChild(container);
      this.weaponPills.push({
        slot,
        weaponId,
        container,
        inactiveBg,
        activeBg,
        label,
      });
    }

    // Wave Clear banner
    this.waveClearBannerText = new Text({
      text: STRINGS.HUD_WAVE_CLEAR,
      style: new TextStyle({
        fontFamily: FONT_DISPLAY,
        fontSize: 24,
        fontWeight: '800',
        fill: PALETTE.SPARK_COLOR,
      }),
    });
    this.waveClearBannerText.anchor.set(0.5, 0);
    this.waveClearBannerText.visible = false;
    this.combatHudContainer.addChild(this.waveClearBannerText);

    // Week 8 Phase 3: Rift wave storytelling banner (title + one-line flavor).
    this.waveBannerContainer = new Container();
    this.waveBannerContainer.visible = false;
    this.waveBannerContainer.alpha = 0;
    this.waveBannerBg = new Graphics();
    this.waveBannerTitle = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: FONT_DISPLAY,
        fontSize: 30,
        fontWeight: '900',
        fill: PALETTE.PLAYER_ACCENT,
        stroke: { color: 0x0b0f17, width: 5 },
        letterSpacing: 1,
      }),
    });
    this.waveBannerTitle.anchor.set(0.5, 0.5);
    this.waveBannerSubtitle = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: FONT_BODY,
        fontSize: 13,
        fontWeight: '600',
        fill: 0xcfd8dc,
        stroke: { color: 0x0b0f17, width: 3 },
      }),
    });
    this.waveBannerSubtitle.anchor.set(0.5, 0.5);
    this.waveBannerContainer.addChild(this.waveBannerBg);
    this.waveBannerContainer.addChild(this.waveBannerTitle);
    this.waveBannerContainer.addChild(this.waveBannerSubtitle);
    this.combatHudContainer.addChild(this.waveBannerContainer);

    // Week 6: P2 HP bar (only visible when a local second player exists)
    this.p2HpBarBg = new Graphics()
      .roundRect(0, 0, this.hpBarWidthPx, 14, 4)
      .fill(0x141923)
      .stroke({ color: PALETTE.PLAYER2_OUTLINE, width: 1.5, alpha: 0.75 });
    this.p2HpBarFill = new Graphics()
      .roundRect(0, 0, this.hpBarWidthPx - 4, 10, 3)
      .fill(PALETTE.PLAYER2_PRIMARY);
    this.p2HpText = new Text({
      text: `${STRINGS.DUEL_P2} 100 / 100`,
      style: hudStyle,
    });
    this.p2HpBarBg.visible = false;
    this.p2HpBarFill.visible = false;
    this.p2HpText.visible = false;
    this.combatHudContainer.addChild(this.p2HpBarBg);
    this.combatHudContainer.addChild(this.p2HpBarFill);
    this.combatHudContainer.addChild(this.p2HpText);

    // Week 6: Versus scoreboard (top-center) + round/match banner
    this.duelScoreText = new Text({
      text: `${STRINGS.DUEL_P1} 0 - 0 ${STRINGS.DUEL_P2}`,
      style: new TextStyle({
        fontFamily: FONT_BODY,
        fontSize: 18,
        fontWeight: '800',
        fill: PALETTE.PLAYER2_PRIMARY,
      }),
    });
    this.duelScoreText.anchor.set(0.5, 0);
    this.duelScoreText.visible = false;
    this.duelBannerText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: FONT_DISPLAY,
        fontSize: 30,
        fontWeight: '800',
        fill: PALETTE.PLAYER2_PRIMARY,
        align: 'center',
        wordWrap: true,
        wordWrapWidth: 520,
      }),
    });
    this.duelBannerText.anchor.set(0.5, 0.5);
    this.duelBannerText.visible = false;
    this.combatHudContainer.addChild(this.duelScoreText);
    this.combatHudContainer.addChild(this.duelBannerText);

    // Top-center Boss HP Bar
    this.bossNameText = new Text({
      text: STRINGS.BOSS_GOLEM,
      style: new TextStyle({
        fontFamily: FONT_BODY,
        fontSize: 15,
        fontWeight: '700',
        fill: PALETTE.ENEMY_OUTLINE,
      }),
    });
    this.bossNameText.anchor.set(0.5, 0);

    this.bossBarBg = new Graphics()
      .roundRect(0, 0, this.bossBarWidthPx, 14, 4)
      .fill(0x141923)
      .stroke({ color: PALETTE.ENEMY_OUTLINE, width: 1.5 });
    this.bossBarFill = new Graphics()
      .roundRect(0, 0, this.bossBarWidthPx - 4, 10, 3)
      .fill(PALETTE.ENEMY_PRIMARY);

    this.bossHudContainer.addChild(this.bossNameText);
    this.bossHudContainer.addChild(this.bossBarBg);
    this.bossHudContainer.addChild(this.bossBarFill);

    // Center Victory / Game Over Overlay
    this.overlayBackdrop = new Graphics();
    this.overlayPanel = new Graphics();
    this.overlayTitleText = new Text({
      text: STRINGS.OVERLAY_VICTORY_TITLE,
      style: new TextStyle({
        fontFamily: FONT_DISPLAY,
        fontSize: 30,
        fontWeight: '800',
        fill: PALETTE.PLAYER_ACCENT,
      }),
    });
    this.overlayTitleText.anchor.set(0.5, 0);

    this.overlayStatsText = new Text({
      text: `${STRINGS.OVERLAY_WAVE_REACHED}: 1 / 10\n${STRINGS.OVERLAY_DEFEATED}: 0`,
      style: new TextStyle({
        fontFamily: FONT_BODY,
        fontSize: 16,
        fontWeight: '600',
        fill: PALETTE.PLAYER_OUTLINE,
        align: 'center',
        lineHeight: 24,
      }),
    });
    this.overlayStatsText.anchor.set(0.5, 0);

    this.overlayHintText = new Text({
      text: STRINGS.OVERLAY_RESTART_HINT,
      style: new TextStyle({
        fontFamily: FONT_BODY,
        fontSize: 13,
        fontWeight: '500',
        fill: 0xcfd8dc,
      }),
    });
    this.overlayHintText.anchor.set(0.5, 0);

    this.restartButtonContainer = new Container();
    this.restartButtonContainer.eventMode = 'static';
    this.restartButtonContainer.cursor = 'pointer';
    this.restartButtonBg = new Graphics()
      .roundRect(-72, -22, 144, 44, 8)
      .fill(PALETTE.PLAYER_PRIMARY)
      .stroke({ color: PALETTE.PLAYER_OUTLINE, width: 2.5 });
    this.restartButtonContainer.hitArea = new Rectangle(-72, -22, 144, 44);
    this.restartButtonText = new Text({
      text: STRINGS.OVERLAY_RESTART_BUTTON,
      style: new TextStyle({
        fontFamily: FONT_BODY,
        fontSize: 15,
        fontWeight: '800',
        fill: PALETTE.ARENA_BG,
      }),
    });
    this.restartButtonText.anchor.set(0.5, 0.5);
    this.restartButtonContainer.on('pointerdown', () => {
      if (this._draftModal.visible) {
        return;
      }
      this.handleFirstGesture();
      this.audioController?.playSfx('ui_click');
      this.inputManager?.queueReset();
    });
    this.restartButtonContainer.addChild(this.restartButtonBg);
    this.restartButtonContainer.addChild(this.restartButtonText);

    // Week 8: open the meta shop / accessibility panel from the game-over card.
    this.shopButtonContainer = new Container();
    this.shopButtonContainer.eventMode = 'static';
    this.shopButtonContainer.cursor = 'pointer';
    this.shopButtonBg = new Graphics()
      .roundRect(-72, -22, 144, 44, 8)
      .fill(PALETTE.ARENA_SURFACE)
      .stroke({ color: PALETTE.PLAYER_ACCENT, width: 2.5 });
    this.shopButtonContainer.hitArea = new Rectangle(-72, -22, 144, 44);
    this.shopButtonText = new Text({
      text: STRINGS.OVERLAY_SHOP_BUTTON,
      style: new TextStyle({
        fontFamily: FONT_BODY,
        fontSize: 14,
        fontWeight: '800',
        fill: PALETTE.PLAYER_ACCENT,
      }),
    });
    this.shopButtonText.anchor.set(0.5, 0.5);
    this.shopButtonContainer.on('pointerdown', () => {
      if (this._draftModal.visible) {
        return;
      }
      this.handleFirstGesture();
      this.audioController?.playSfx('ui_click');
      this.onOpenShop?.();
    });
    this.shopButtonContainer.addChild(this.shopButtonBg);
    this.shopButtonContainer.addChild(this.shopButtonText);

    this.settingsButtonContainer = new Container();
    this.settingsButtonContainer.eventMode = 'static';
    this.settingsButtonContainer.cursor = 'pointer';
    this.settingsButtonBg = new Graphics()
      .roundRect(-90, -19, 180, 38, 8)
      .fill(PALETTE.ARENA_SURFACE)
      .stroke({ color: PALETTE.ARENA_BORDER, width: 2 });
    this.settingsButtonContainer.hitArea = new Rectangle(-90, -19, 180, 38);
    this.settingsButtonText = new Text({
      text: STRINGS.OVERLAY_SETTINGS_BUTTON,
      style: new TextStyle({
        fontFamily: FONT_BODY,
        fontSize: 13,
        fontWeight: '700',
        fill: PALETTE.PLAYER_OUTLINE,
      }),
    });
    this.settingsButtonText.anchor.set(0.5, 0.5);
    this.settingsButtonContainer.on('pointerdown', () => {
      if (this._draftModal.visible) {
        return;
      }
      this.handleFirstGesture();
      this.audioController?.playSfx('ui_click');
      this.onOpenSettings?.();
    });
    this.settingsButtonContainer.addChild(this.settingsButtonBg);
    this.settingsButtonContainer.addChild(this.settingsButtonText);

    const panelTex = this.uiTextures.get('panel_frame');
    if (panelTex !== undefined) {
      this.overlayNineSlice = new NineSliceSprite({
        texture: panelTex,
        leftWidth: 48,
        topHeight: 48,
        rightWidth: 48,
        bottomHeight: 48,
      });
    }

    const btnPrimaryTex = this.uiTextures.get('btn_primary');
    if (btnPrimaryTex !== undefined) {
      this.restartBtnNineSlice = new NineSliceSprite({
        texture: btnPrimaryTex,
        leftWidth: 24,
        topHeight: 24,
        rightWidth: 24,
        bottomHeight: 24,
      });
      this.restartBtnNineSlice.anchor.set(0.5, 0.5);
      this.restartBtnNineSlice.width = 144;
      this.restartBtnNineSlice.height = 44;
      this.restartButtonBg.clear();
      this.restartButtonText.style.fill = 0x0f141e;
      this.restartButtonContainer.addChildAt(this.restartBtnNineSlice, 0);
    }

    const btnSecondaryTex = this.uiTextures.get('btn_secondary') ?? btnPrimaryTex;
    if (btnSecondaryTex !== undefined) {
      this.shopBtnNineSlice = new NineSliceSprite({
        texture: btnSecondaryTex,
        leftWidth: 24,
        topHeight: 24,
        rightWidth: 24,
        bottomHeight: 24,
      });
      this.shopBtnNineSlice.anchor.set(0.5, 0.5);
      this.shopBtnNineSlice.width = 144;
      this.shopBtnNineSlice.height = 44;
      this.shopButtonBg.clear();
      this.shopButtonContainer.addChildAt(this.shopBtnNineSlice, 0);

      this.settingsBtnNineSlice = new NineSliceSprite({
        texture: btnSecondaryTex,
        leftWidth: 24,
        topHeight: 24,
        rightWidth: 24,
        bottomHeight: 24,
      });
      this.settingsBtnNineSlice.anchor.set(0.5, 0.5);
      this.settingsBtnNineSlice.width = 180;
      this.settingsBtnNineSlice.height = 38;
      this.settingsButtonBg.clear();
      this.settingsButtonContainer.addChildAt(this.settingsBtnNineSlice, 0);
    }

    this.overlayContainer.addChild(this.overlayBackdrop);
    this.overlayContainer.addChild(this.overlayPanel);
    if (this.overlayNineSlice !== null) {
      this.overlayContainer.addChild(this.overlayNineSlice);
    }
    this.overlayContainer.addChild(this.overlayTitleText);
    this.overlayContainer.addChild(this.overlayStatsText);
    this.overlayContainer.addChild(this.overlayHintText);
    this.overlayContainer.addChild(this.restartButtonContainer);
    this.overlayContainer.addChild(this.shopButtonContainer);
    this.overlayContainer.addChild(this.settingsButtonContainer);

    this.uiLayer.addChild(this.onboardingText);
    this.uiLayer.addChild(this.combatHudContainer);
    this.uiLayer.addChild(this.bossHudContainer);
    this.uiLayer.addChild(this.overlayContainer);
  }

  private updateViewportLayout(): void {
    const elWidth = this.containerElement?.clientWidth ?? 0;
    const elHeight = this.containerElement?.clientHeight ?? 0;
    const winWidth = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const winHeight = typeof window !== 'undefined' ? window.innerHeight : 720;

    this.viewportWidth = Math.max(1, elWidth > 0 ? elWidth : winWidth);
    this.viewportHeight = Math.max(1, elHeight > 0 ? elHeight : winHeight);

    const scaleX = this.viewportWidth / ARENA_WIDTH_M;
    const scaleY = this.viewportHeight / ARENA_HEIGHT_M;
    this.scalePxPerMeter = Math.min(scaleX, scaleY);
    this.scaleRatio = this.scalePxPerMeter / PIXELS_PER_METER;
    this.offsetX =
      (this.viewportWidth - ARENA_WIDTH_M * this.scalePxPerMeter) * 0.5;
    this.offsetY =
      (this.viewportHeight - ARENA_HEIGHT_M * this.scalePxPerMeter) * 0.5;

    this.inputManager?.setViewportTransform(
      this.offsetX,
      this.offsetY,
      this.scalePxPerMeter,
    );

    this.arenaLayer.position.set(this.offsetX, this.offsetY);
    this.arenaLayer.scale.set(this.scaleRatio);

    this.hazardLayer.position.set(this.offsetX, this.offsetY);
    this.hazardLayer.scale.set(this.scaleRatio);

    this.corpseLayer.position.set(this.offsetX, this.offsetY);
    this.corpseLayer.scale.set(this.scaleRatio);

    for (let i = 0; i < this.fighterVisuals.length; i++) {
      this.applyVisualScale(this.fighterVisuals[i], this.scaleRatio);
    }

    const padX = 16;
    const padY = 12;
    this.titleText.position.set(padX, padY);
    this.statusText.position.set(padX, padY + 24);
    this.fpsText.position.set(this.viewportWidth - padX, padY);
    this.layoutMuteButton(padX, padY);
    this.layoutCombatHud(padX, padY);
    this.layoutTouchButtons();
    this.fitLeftHudTextsToMuteBoundary(padX);
    this.layoutBottomHudTexts(padX, padY);
    this._draftModal.layout(this.viewportWidth, this.viewportHeight);
  }

  private fitTextToMaxWidth(text: Text, maxWidth: number): void {
    text.scale.set(1);
    if (text.width > maxWidth && text.width > 0) {
      text.scale.set(maxWidth / text.width);
    }
  }

  private fitLeftHudTextsToMuteBoundary(padX = 16): void {
    const muteLeft = this.muteButtonHitRect.x;
    if (muteLeft <= padX + 80) {
      return;
    }
    const maxLeftW = Math.max(80, muteLeft - padX - 8);
    if (this.statusText !== undefined) {
      this.fitTextToMaxWidth(this.statusText, maxLeftW);
    }
    if (this.waveStatusText !== undefined) {
      this.fitTextToMaxWidth(this.waveStatusText, maxLeftW);
    }
    if (this.weaponLabelText !== undefined) {
      this.fitTextToMaxWidth(this.weaponLabelText, maxLeftW);
    }
  }

  private layoutMuteButton(padX: number, padY: number): void {
    const isCompact = this.viewportWidth < 680;
    const isMobileTouch = isCompact || this.lastDisplayedTouch;
    const isShortMobile =
      isMobileTouch &&
      this.viewportHeight < 500 &&
      this.viewportWidth > this.viewportHeight;
    const muteW = isCompact ? 112 : 124;
    const muteH = isShortMobile ? 34 : isMobileTouch ? 48 : 30;
    const muteX = this.viewportWidth - padX - muteW;
    const muteY = isShortMobile ? padY : padY + 24;

    if (
      muteW !== this.muteButtonWidthPx ||
      muteH !== this.muteButtonHeightPx ||
      this.muteButtonBg.width === 0
    ) {
      this.muteButtonWidthPx = muteW;
      this.muteButtonHeightPx = muteH;
      this.muteButtonBg
        .clear()
        .roundRect(0, 0, muteW, muteH, 6)
        .fill({ color: 0x161c28, alpha: 0.88 })
        .stroke({ color: PALETTE.ARENA_BORDER, width: 1.5 });
      this.muteButtonContainer.hitArea = new Rectangle(0, 0, muteW, muteH);
    }

    this.muteButtonContainer.position.set(muteX, muteY);
    this.muteButtonText.scale.set(1);
    const maxTextW = Math.max(20, muteW - 10);
    if (this.muteButtonText.width > maxTextW) {
      this.muteButtonText.scale.set(maxTextW / this.muteButtonText.width);
    }
    this.muteButtonText.position.set(muteW * 0.5, muteH * 0.5);

    this.muteButtonHitRect.x = muteX;
    this.muteButtonHitRect.y = muteY;
    this.muteButtonHitRect.width = muteW;
    this.muteButtonHitRect.height = muteH;
  }

  private layoutTouchButtons(): void {
    const r = this.touchButtonRadiusPx;
    const margin = 18;
    const gap = 14;
    this.touchAttackCenterX = this.viewportWidth - margin - r;
    this.touchAttackCenterY = this.viewportHeight - margin - r;
    this.touchJumpCenterX = this.touchAttackCenterX;
    this.touchJumpCenterY =
      this.touchAttackCenterY - (r * 2 + gap);
    this.touchAttackButton.position.set(
      this.touchAttackCenterX,
      this.touchAttackCenterY,
    );
    this.touchJumpButton.position.set(
      this.touchJumpCenterX,
      this.touchJumpCenterY,
    );
  }

  private layoutCombatHud(padX: number, padY: number): void {
    if (!this.isCombatMode) {
      return;
    }

    const isCompact = this.viewportWidth < 680;
    const isMobileTouch = isCompact || this.lastDisplayedTouch;
    const isShortMobile =
      isMobileTouch &&
      this.viewportHeight < 500 &&
      this.viewportWidth > this.viewportHeight;

    // HP Bar (leave clear horizontal room on narrow portrait for top-right Mute button)
    const nextHpBarW = isCompact
      ? clamp(this.viewportWidth - 250, 100, 160)
      : 220;
    if (nextHpBarW !== this.hpBarWidthPx) {
      this.hpBarWidthPx = nextHpBarW;
      this.hpBarBg
        .clear()
        .roundRect(0, 0, nextHpBarW, 14, 4)
        .fill(0x141923)
        .stroke({ color: PALETTE.PLAYER_OUTLINE, width: 1.5, alpha: 0.75 });
      this.hpBarFill
        .clear()
        .roundRect(0, 0, nextHpBarW - 4, 10, 3)
        .fill(PALETTE.PLAYER_PRIMARY);
      this.hpBarTrail
        .clear()
        .roundRect(0, 0, nextHpBarW - 4, 10, 3)
        .fill({ color: 0xffcc80, alpha: 0.9 });
    }

    const hpBarY = isShortMobile ? padY + 24 : padY + 26;
    this.hpBarBg.position.set(padX, hpBarY);
    this.hpBarTrail.position.set(padX + 2, hpBarY + 2);
    this.hpBarTrail.scale.x = this.displayedHpTrailRatio;
    this.hpBarFill.position.set(padX + 2, hpBarY + 2);
    this.hpText.position.set(padX + this.hpBarWidthPx + 8, hpBarY - 1);

    const stackedHpOffset = this.hasSecondPlayer ? 20 : 0;
    if (this.hasSecondPlayer) {
      this.p2HpBarBg
        .clear()
        .roundRect(0, 0, this.hpBarWidthPx, 14, 4)
        .fill(0x141923)
        .stroke({ color: PALETTE.PLAYER2_OUTLINE, width: 1.5, alpha: 0.75 });
      this.p2HpBarFill
        .clear()
        .roundRect(0, 0, this.hpBarWidthPx - 4, 10, 3)
        .fill(PALETTE.PLAYER2_PRIMARY);
      this.p2HpBarBg.position.set(padX, hpBarY + 20);
      this.p2HpBarFill.position.set(padX + 2, hpBarY + 22);
      this.p2HpText.position.set(padX + this.hpBarWidthPx + 8, hpBarY + 19);
    }
    this.p2HpBarBg.visible = this.hasSecondPlayer;
    this.p2HpBarFill.visible = this.hasSecondPlayer;
    this.p2HpText.visible = this.hasSecondPlayer;

    this.waveStatusText.position.set(
      padX,
      isShortMobile ? padY + 44 + stackedHpOffset : hpBarY + 20 + stackedHpOffset,
    );
    const waveBadgeW = Math.max(84, this.waveStatusText.width + 18);
    const waveBadgeH = this.waveStatusText.height + 8;
    this.waveBadgeBg
      .clear()
      .roundRect(-9, -4, waveBadgeW, waveBadgeH, 9)
      .fill({ color: PALETTE.ARENA_SURFACE, alpha: 0.86 })
      .stroke({ color: PALETTE.ARENA_BORDER, width: 1.5 });
    this.waveBadgeBg.position.copyFrom(this.waveStatusText.position);
    this.weaponLabelText.visible = !isShortMobile;
    this.weaponLabelText.position.set(
      padX,
      hpBarY + 42 + stackedHpOffset,
    );
    this.goldText.position.set(
      isShortMobile
        ? Math.max(padX + 150, padX + this.waveStatusText.width + 14)
        : padX,
      isShortMobile ? padY + 44 + stackedHpOffset : hpBarY + 62 + stackedHpOffset,
    );

    // Weapon selector pills in rows of 3 (>= 48px height on touch)
    const pillsTopY = isShortMobile
      ? -1 // recomputed below once the visible row count is known
      : hpBarY + 84 + stackedHpOffset;
    const pillGap = isCompact ? 6 : 8;
    const pillColumns = 3;
    const availableW = Math.max(180, this.viewportWidth - padX * 2);
    let pillW = isCompact
      ? Math.floor((availableW - pillGap * (pillColumns - 1)) / pillColumns)
      : 144;
    // Short landscape phones put the dock on the bottom band, which is also
    // where ATTACK/JUMP sit on the right. Reserve that corner so the pills
    // never land under a touch button.
    const touchButtonsReserved =
      (this.touchDeviceSupported || this.lastDisplayedTouch) &&
      !this.hasSecondPlayer;
    if (isShortMobile) {
      const dockRight = touchButtonsReserved
        ? this.viewportWidth - 18 - this.touchButtonRadiusPx * 2 - 12
        : this.viewportWidth - padX;
      const dockWidth = Math.max(120, dockRight - padX);
      pillW = Math.max(
        84,
        Math.floor((dockWidth - pillGap * (pillColumns - 1)) / pillColumns),
      );
    }
    const pillH = isMobileTouch ? 48 : 36;

    let visiblePillCount = 0;
    for (let i = 0; i < this.weaponPills.length; i++) {
      if (this.weaponPills[i].container.visible) {
        visiblePillCount += 1;
      }
    }

    const pillRows = Math.max(
      1,
      Math.ceil(Math.max(1, visiblePillCount) / pillColumns),
    );
    // On short landscape phones the top-left HUD would cover half the screen,
    // so the weapon dock moves to the free bottom-center band instead.
    const pillsTopYResolved = isShortMobile
      ? this.viewportHeight -
        padY -
        pillRows * pillH -
        Math.max(0, pillRows - 1) * pillGap
      : pillsTopY;
    const pillsLeftX = padX;

    let visibleIndex = 0;
    for (let i = 0; i < this.weaponPills.length; i++) {
      const pill = this.weaponPills[i];
      if (!pill.container.visible) {
        const hit = this.weaponPillHitRects[i];
        hit.width = 0;
        hit.height = 0;
        continue;
      }
      const col = visibleIndex % pillColumns;
      const row = Math.floor(visibleIndex / pillColumns);
      const px = pillsLeftX + col * (pillW + pillGap);
      const py = pillsTopYResolved + row * (pillH + pillGap);
      const def = STARTER_WEAPONS[pill.weaponId];

      pill.container.position.set(px, py);
      pill.container.hitArea = new Rectangle(0, 0, pillW, pillH);

      pill.inactiveBg
        .clear()
        .roundRect(0, 0, pillW, pillH, 6)
        .fill({ color: 0x161c28, alpha: 0.86 })
        .stroke({ color: PALETTE.ARENA_BORDER, width: 1.5 });

      pill.activeBg
        .clear()
        .roundRect(0, 0, pillW, pillH, 6)
        .fill({ color: 0x223047, alpha: 0.96 })
        .stroke({ color: def.color, width: 2.5 });

      pill.label.scale.set(1);
      const maxLabelW = Math.max(20, pillW - 10);
      if (pill.label.width > maxLabelW) {
        pill.label.scale.set(maxLabelW / pill.label.width);
      }
      pill.label.position.set(pillW * 0.5, pillH * 0.5);

      const hit = this.weaponPillHitRects[i];
      hit.x = px;
      hit.y = py;
      hit.width = pillW;
      hit.height = pillH;
      visibleIndex += 1;
    }

    const pillsBottomY = isShortMobile
      ? padY + 58 + stackedHpOffset
      : pillsTopY + pillRows * pillH + Math.max(0, pillRows - 1) * pillGap;

    // Boss HP Bar (top-center on wide, below pills on narrow)
    const nextBossW = clamp(this.viewportWidth - padX * 2, 180, 300);
    if (nextBossW !== this.bossBarWidthPx) {
      this.bossBarWidthPx = nextBossW;
      this.bossBarBg
        .clear()
        .roundRect(0, 0, nextBossW, 14, 4)
        .fill(0x141923)
        .stroke({ color: PALETTE.ENEMY_OUTLINE, width: 1.5 });
      this.bossBarFill
        .clear()
        .roundRect(0, 0, nextBossW - 4, 10, 3)
        .fill(PALETTE.ENEMY_PRIMARY);
    }

    const bossTopY = isCompact ? pillsBottomY + 14 : padY;
    const bossCenterX = this.viewportWidth * 0.5;
    this.bossNameText.position.set(bossCenterX, bossTopY);
    this.bossBarBg.position.set(
      bossCenterX - this.bossBarWidthPx * 0.5,
      bossTopY + 20,
    );
    this.bossBarFill.position.set(
      bossCenterX - this.bossBarWidthPx * 0.5 + 2,
      bossTopY + 22,
    );

    this.waveClearBannerText.position.set(
      bossCenterX,
      isCompact ? pillsBottomY + 18 : padY + 42,
    );

    // Rift wave banner sits below the top HUD on every aspect ratio. The floor
    // is derived from the real HUD bottom so the card never kisses the wave
    // badge on short landscape phones, where the weapon dock moved to the
    // bottom band and pillsBottomY is only a nominal value.
    const hudBottomEstimate = isShortMobile
      ? padY + 62 + stackedHpOffset
      : pillsBottomY + 10;
    const bannerHalfHeight = isShortMobile ? 32 : 38;
    this.waveBannerBaseY = Math.max(
      hudBottomEstimate + bannerHalfHeight + 6,
      this.viewportHeight * 0.24,
    );
    this.waveBannerContainer.position.set(bossCenterX, this.waveBannerBaseY);
    this.waveBannerTitle.position.set(0, isShortMobile ? -7 : -9);
    this.waveBannerSubtitle.position.set(0, isShortMobile ? 20 : 24);

    // Versus scoreboard stays top-center; the round banner sits mid-screen.
    this.duelScoreText.position.set(
      bossCenterX,
      isCompact ? pillsBottomY + 16 : padY,
    );
    this.duelBannerText.position.set(
      bossCenterX,
      this.viewportHeight * 0.32,
    );
    this.duelBannerText.style.wordWrapWidth = Math.min(
      520,
      this.viewportWidth - padX * 2,
    );

    // Victory / Game Over Overlay
    this.overlayBackdrop
      .clear()
      .rect(0, 0, this.viewportWidth, this.viewportHeight)
      .fill({ color: 0x0b0f17, alpha: 0.72 });

    const panelW = Math.min(380, this.viewportWidth - 32);
    const panelH = 300;
    const panelX = (this.viewportWidth - panelW) * 0.5;
    const panelY = (this.viewportHeight - panelH) * 0.5;

    if (this.overlayNineSlice !== null) {
      this.overlayNineSlice.position.set(panelX, panelY);
      this.overlayNineSlice.width = panelW;
      this.overlayNineSlice.height = panelH;
      this.overlayPanel.clear();
    } else {
      this.overlayPanel
        .clear()
        .roundRect(panelX, panelY, panelW, panelH, 12)
        .fill(PALETTE.ARENA_BG)
        .stroke({ color: PALETTE.PLAYER_OUTLINE, width: 2.5 });
    }

    this.overlayTitleText.position.set(this.viewportWidth * 0.5, panelY + 18);
    this.overlayStatsText.position.set(this.viewportWidth * 0.5, panelY + 58);
    this.overlayHintText.position.set(this.viewportWidth * 0.5, panelY + 126);

    const btnCenterX = this.viewportWidth * 0.5;
    const rowY = panelY + 168;
    const shopVisible =
      this.isCombatMode && !this.isVersusMode && !this.isWave10Stress;
    const restartX = shopVisible ? btnCenterX - 76 : btnCenterX;
    this.restartButtonContainer.position.set(restartX, rowY);
    this.shopButtonContainer.position.set(btnCenterX + 76, rowY);
    this.settingsButtonContainer.position.set(btnCenterX, rowY + 58);

    this.restartButtonHitRect.x = restartX - 72;
    this.restartButtonHitRect.y = rowY - 22;
    this.restartButtonHitRect.width = 144;
    this.restartButtonHitRect.height = 44;
    this.shopButtonHitRect.x = btnCenterX + 76 - 72;
    this.shopButtonHitRect.y = rowY - 22;
    this.shopButtonHitRect.width = 144;
    this.shopButtonHitRect.height = 44;
    this.settingsButtonHitRect.x = btnCenterX - 90;
    this.settingsButtonHitRect.y = rowY + 58 - 19;
    this.settingsButtonHitRect.width = 180;
    this.settingsButtonHitRect.height = 38;

    // On short landscape phones the top HUD reaches ~100px down, so a 24%
    // anchor would draw the hint on top of HP/Wave/Weapon/Gold. Push it toward
    // the middle of the free play area instead.
    const onboardingY =
      this.viewportHeight < 520
        ? this.viewportHeight * 0.46
        : this.viewportHeight * 0.24;
    this.onboardingText.position.set(this.viewportWidth * 0.5, onboardingY);
    this.onboardingText.style.wordWrapWidth = Math.min(
      640,
      Math.max(240, this.viewportWidth - 48),
    );
  }

  private layoutBottomHudTexts(padX = 16, padY = 12): void {
    const maxHudWidth = Math.max(1, this.viewportWidth - padX * 2);
    const portraitScale =
      this.viewportWidth < 460 ? this.viewportWidth / 460 : 1;
    const isShortMobile =
      (this.touchDeviceSupported || this.lastDisplayedTouch) &&
      this.viewportHeight < 500 &&
      this.viewportWidth > this.viewportHeight;

    // On short landscape the weapon dock owns the bottom band, so the hint
    // line is dropped (the onboarding hint teaches controls and the touch
    // buttons are labelled) and the pre-unlock audio prompt moves under the
    // top-right mute button instead of sitting on the dock.
    if (isShortMobile) {
      this.controlsText.visible = false;
      this.controlsText.scale.set(1);
      this.audioPromptText.scale.set(1);
      if (this.audioPromptText.width > this.viewportWidth * 0.5) {
        this.audioPromptText.scale.set(
          (this.viewportWidth * 0.5) / this.audioPromptText.width,
        );
      }
      this.audioPromptText.position.set(
        this.viewportWidth - padX,
        padY + this.muteButtonHeightPx + 16,
      );
      return;
    }
    this.controlsText.visible = true;

    this.controlsText.scale.set(1);
    const controlsNaturalW = this.controlsText.width;
    const controlsScale =
      controlsNaturalW > 0
        ? Math.min(portraitScale, maxHudWidth / controlsNaturalW)
        : portraitScale;
    this.controlsText.scale.set(controlsScale);
    this.controlsText.position.set(
      this.viewportWidth * 0.5,
      this.viewportHeight - padY,
    );

    this.audioPromptText.scale.set(1);
    const audioNaturalW = this.audioPromptText.width;
    const audioScale =
      audioNaturalW > 0
        ? Math.min(portraitScale, maxHudWidth / audioNaturalW)
        : portraitScale;
    this.audioPromptText.scale.set(audioScale);
    this.audioPromptText.position.set(
      this.viewportWidth - padX,
      this.viewportHeight - padY - this.controlsText.height - 6,
    );
  }

  resetEffects(): void {
    this.shakeIntensityPx = 0;
    this.stressVfxTimerSec = 0;
    this.vfxElapsedSec = 0;
    this.displayedWeaponScaleMult = 1;
    this.worldContainer.position.set(0, 0);
    this.onboardingShown = false;
    this.onboardingHideAtMs = 0;
    this.onboardingText.visible = false;

    this._draftModal.hide();

    for (let i = 0; i < this.projectileVisuals.length; i++) {
      this.projectileVisuals[i].container.visible = false;
    }
    for (let i = 0; i < this.lightningArcVisuals.length; i++) {
      this.lightningArcVisuals[i].graphic.visible = false;
      this.lightningArcVisuals[i].lifeSec = 0;
    }
    for (let i = 0; i < this.shockwaveRingVisuals.length; i++) {
      this.shockwaveRingVisuals[i].graphic.visible = false;
      this.shockwaveRingVisuals[i].lifeSec = 0;
    }
    this.shieldRingGraphic.visible = false;
    this.stunStarsContainer.visible = false;

    this.activeParticles.length = 0;
    this.particlePool?.releaseAll();

    this.activeVfxAnims.length = 0;
    this.vfxAnimPool?.releaseAll();
    this.lastPlayerAirJumps = 0;
    this.lastPlayerGrounded = true;

    this.activeDebris.length = 0;
    this.debrisPool?.releaseAll();

    this.activeDamagePopups.length = 0;
    this.damagePopupPool?.releaseAll();

    this.activeFrozenCorpses.length = 0;
    this.frozenCorpsePool?.releaseAll();

    for (let i = this.fighterVisuals.length - 1; i >= 0; i--) {
      const v = this.fighterVisuals[i];
      if (v.fighter.destroyed) {
        this.destroyFighterVisualAt(i);
      } else {
        this.setFighterVisualAlpha(v, 1);
        this.setFighterVisualTint(v, 0xffffff);
        if (v.weapon !== null && v.fighter.isPlayer) {
          v.weapon.scale.set(this.scaleRatio);
        }
        v.weaponCritFlashSec = 0;
        if (v.weaponTintTarget !== null) {
          v.weaponTintTarget.tint = 0xffffff;
        }
        v.trailCount = 0;
        v.swingTrail?.clear();
        if (v.overheadMarker !== null) {
          v.overheadMarker.visible = true;
        }
      }
    }

    for (let i = 0; i < this.bouncePadFlashSec.length; i++) {
      this.bouncePadFlashSec[i] = 0;
      const pad = this.bouncePadGraphics[i];
      if (pad !== undefined) {
        pad.scale.set(1, 1);
        pad.tint = 0xffffff;
      }
    }

    for (let i = 0; i < this.barrelGraphics.length; i++) {
      this.barrelGraphics[i].visible = true;
    }

    for (let i = 0; i < this.supplyDropVisuals.length; i++) {
      this.supplyDropVisuals[i].container.visible = false;
    }

    this.overlayContainer.visible = false;
    this.bossHudContainer.visible = false;
    this.waveClearBannerText.visible = false;

    this.lastDisplayedKnocks = -1;
    this.lastDisplayedHp = -1;
    this.displayedHpTrailRatio = 1;
    this.lastHudFrameMs = 0;
    this.goldPopSec = 0;
    this.lastSeenGold = -1;
    this.lastDisplayedMaxHp = -1;
    this.lastDisplayedWave = -1;
    this.lastDisplayedEnemiesLeft = -1;
    this.lastDisplayedHudWeapon = '';
    this.lastDisplayedRunState = '';
    this.lastDisplayedTotalKilled = -1;
    this.lastDisplayedBossKey = '';
    this.lastHudUpdateMs = -HUD_UPDATE_INTERVAL_MS;
    this.waveBannerSec = 0;
    if (this.waveBannerContainer !== undefined) {
      this.waveBannerContainer.visible = false;
      this.waveBannerContainer.alpha = 0;
    }
    this.lastSfxAtMs = {};
  }

  private setFighterVisualAlpha(v: FighterVisual, alpha: number): void {
    v.torso.alpha = alpha;
    v.head.alpha = alpha;
    v.leftArm.alpha = alpha;
    v.rightArm.alpha = alpha;
    v.leftLeg.alpha = alpha;
    v.rightLeg.alpha = alpha;
    if (v.weapon !== null) {
      v.weapon.alpha = alpha;
    }
  }

  private setFighterVisualTint(v: FighterVisual, tint: number): void {
    if (v.torso.tint === tint) {
      return;
    }
    v.torso.tint = tint;
    v.head.tint = tint;
    v.leftArm.tint = tint;
    v.rightArm.tint = tint;
    v.leftLeg.tint = tint;
    v.rightLeg.tint = tint;
  }

  render(
    physics: PhysicsWorld,
    input: Readonly<InputState>,
    hitEvents: readonly ImpactEvent[],
    hitEventCount: number,
    fps: number,
    combatState?: CombatSceneRenderState,
  ): void {
    if (!this.initialized || this.destroyed) {
      return;
    }

    const nowMs = performance.now();
    const rawDeltaMs = nowMs - this.lastRenderTimeMs;
    this.lastRenderTimeMs = nowMs;
    const dtSec =
      rawDeltaMs > 0
        ? Math.min(rawDeltaMs, 50) * 0.001
        : FIXED_DT_SEC;
    this.vfxElapsedSec += dtSec;

    // Recycle off-screen pooled projectiles beyond viewport bounds + 100px margin
    if (this.scalePxPerMeter > 0) {
      const minX =
        (-OFFSCREEN_RECYCLE_MARGIN_PX - this.offsetX) / this.scalePxPerMeter;
      const maxX =
        (this.viewportWidth + OFFSCREEN_RECYCLE_MARGIN_PX - this.offsetX) /
        this.scalePxPerMeter;
      const minY =
        ARENA_HEIGHT_M -
        (this.viewportHeight + OFFSCREEN_RECYCLE_MARGIN_PX - this.offsetY) /
          this.scalePxPerMeter;
      const maxY =
        ARENA_HEIGHT_M -
        (-OFFSCREEN_RECYCLE_MARGIN_PX - this.offsetY) / this.scalePxPerMeter;
      physics.recycleOutOfBoundsProjectiles(minX, maxX, minY, maxY);
    }

    // Sync dynamic enemies & weapon visuals (including Giant Weapon scale)
    this.syncFighterVisuals(physics);
    const activeWeaponId =
      combatState !== undefined
        ? combatState.activeWeaponId
        : physics.getActiveWeaponId();
    const targetWeaponScaleMult =
      combatState?.weaponScaleMult ?? physics.weaponScaleMult;
    if (
      activeWeaponId !== this.displayedWeaponId ||
      Math.abs(targetWeaponScaleMult - this.displayedWeaponScaleMult) > 1e-4
    ) {
      this.displayedWeaponScaleMult = targetWeaponScaleMult;
      this.rebuildPlayerWeaponVisual(activeWeaponId);
    }

    // Sync all 6-body ragdolls & weapon from Y-up meters to Y-down pixels
    for (let i = 0; i < this.fighterVisuals.length; i++) {
      const v = this.fighterVisuals[i];
      const f = v.fighter;
      const b = f.bodies;

      this.syncBodyGraphic(b.torso, v.torso);
      this.syncBodyGraphic(b.head, v.head);
      this.syncBodyGraphic(b.leftArm, v.leftArm);
      this.syncBodyGraphic(b.rightArm, v.rightArm);
      this.syncBodyGraphic(b.leftLeg, v.leftLeg);
      this.syncBodyGraphic(b.rightLeg, v.rightLeg);

      if (v.weapon !== null && f.weaponBody !== null) {
        this.syncBodyGraphic(f.weaponBody, v.weapon);
        if (v.weaponCritFlashSec > 0) {
          v.weaponCritFlashSec = Math.max(0, v.weaponCritFlashSec - dtSec);
        }
        const weaponMult = f.isPlayer ? this.displayedWeaponScaleMult : 1;
        const flashFrac =
          v.weaponCritFlashSec > 0
            ? v.weaponCritFlashSec / CRIT_WEAPON_FLASH_SEC
            : 0;
        const flashScale = 1 + 0.14 * flashFrac;
        v.weapon.scale.set(this.scaleRatio * weaponMult * flashScale);
        if (v.weaponTintTarget !== null) {
          v.weaponTintTarget.tint =
            flashFrac > 0
              ? v.weaponId === 'laser_sword'
                ? 0x80ffff
                : 0xfff59d
              : 0xffffff;
        }
      }
      this.updateWeaponSwingTrail(v, f, dtSec);

      if (f.dead) {
        const fadeFrac = clamp(f.deathTimerSec / CORPSE_DESPAWN_SEC, 0, 1);
        const fadeAlpha = f.isPlayer
          ? 0.45
          : 1 - (1 - CORPSE_FADE_ALPHA_START) * fadeFrac;
        this.setFighterVisualAlpha(v, fadeAlpha);
        this.setFighterVisualTint(v, 0xffffff);
        if (v.overheadMarker !== null) {
          v.overheadMarker.visible = false;
        }
      } else {
        const aliveAlpha =
          f.isPlayer && f.invulnTimerSec > 0
            ? Math.floor(f.invulnTimerSec * 20) % 2 === 0
              ? 0.4
              : 1
            : 1;
        this.setFighterVisualAlpha(v, aliveAlpha);

        // 0.5s boss telegraph color flash (~12Hz amber/gold warning)
        if (
          !f.isPlayer &&
          (f.archetype === 'boss_golem' || f.archetype === 'boss_dragon') &&
          f.bossActionState === 'telegraph'
        ) {
          const flashOn = Math.floor(f.bossActionTimerSec * 24) % 2 === 0;
          this.setFighterVisualTint(v, flashOn ? 0xffd54f : 0xff7043);
        } else {
          this.setFighterVisualTint(v, 0xffffff);
        }

        if (v.hpBar !== null) {
          const maxHp = f.maxHp > 0 ? f.maxHp : 1;
          const hpRatio = clamp(f.hp / maxHp, 0, 1);
          // Only damaged regular enemies show a bar; full-HP enemies stay clean.
          v.hpBar.visible = hpRatio < 0.995;
          if (v.hpBar.visible) {
            const barW = Math.max(28, 34 * f.scale * this.scaleRatio);
            const barH = Math.max(4, 4.5 * this.scaleRatio);
            if (Math.abs(hpRatio - v.hpBarRatio) > 0.005) {
              v.hpBarRatio = hpRatio;
              v.hpBar
                .clear()
                .roundRect(-barW * 0.5 - 1, -1, barW + 2, barH + 2, 2)
                .fill({ color: 0x0b0e14, alpha: 0.85 })
                .roundRect(-barW * 0.5, 0, barW, barH, 1.5)
                .fill({ color: 0x141923, alpha: 0.9 })
                .roundRect(
                  -barW * 0.5,
                  0,
                  barW * hpRatio,
                  barH,
                  1.5,
                )
                .fill(
                  hpRatio > 0.5
                    ? 0x76ff03
                    : hpRatio > 0.25
                      ? 0xffd54f
                      : 0xff8a65,
                );
            }
            const headPos = b.head.getPosition();
            v.hpBar.position.set(
              this.offsetX + headPos.x * this.scalePxPerMeter,
              this.offsetY +
                (ARENA_HEIGHT_M - headPos.y) * this.scalePxPerMeter -
                42 * f.scale * this.scaleRatio,
            );
          } else {
            // Force a redraw the next time this enemy takes damage.
            v.hpBarRatio = -1;
          }
        }

        if (v.overheadMarker !== null) {
          v.overheadMarker.visible = true;
          const headPos = b.head.getPosition();
          const markerX = this.offsetX + headPos.x * this.scalePxPerMeter;
          const markerY =
            this.offsetY +
            (ARENA_HEIGHT_M - headPos.y) * this.scalePxPerMeter -
            28 * f.scale * this.scaleRatio;
          v.overheadMarker.position.set(markerX, markerY);
        }
      }
    }

    // Sync combat hazards, supply drops, projectiles, shield/stun overlays, kills & popups
    if (this.isCombatMode) {
      for (
        let i = 0;
        i < physics.barrels.length && i < this.barrelGraphics.length;
        i++
      ) {
        this.barrelGraphics[i].visible = !physics.barrels[i].exploded;
      }

      const projectiles =
        combatState?.activeProjectiles ?? physics.activeProjectiles;
      this.syncProjectiles(projectiles);
      this.syncPlayerStatusOverlays(physics, combatState);

      if (combatState !== undefined) {
        this.syncSupplyDrops(combatState.supplyDrops);
        this.processCombatVfx(combatState);
      }

      this.updateBarrelAnimations(physics);
      this.updateBouncePadAnimations(dtSec);

      // Extra Jump air-puff detection (smoke_poof_sheet under feet)
      const p = physics.player;
      if (
        !p.dead &&
        !p.grounded &&
        !this.lastPlayerGrounded &&
        p.airJumpsRemaining < this.lastPlayerAirJumps
      ) {
        const tPos = p.bodies.torso.getPosition();
        this.spawnVfxAnim('smoke_poof_sheet', tPos.x, tPos.y - 0.72, 84, 0, 0xe0f7fa);
      }
      this.lastPlayerAirJumps = p.airJumpsRemaining;
      this.lastPlayerGrounded = p.grounded;
    }

    // Spawn PEGI 12 electric sparks, smoke, armor shards & velocity-scaled shake for impacts
    for (let i = 0; i < hitEventCount; i++) {
      const ev = hitEvents[i];
      const speedNorm = ev.isCrit
        ? clamp((ev.relSpeed - 5) / 10, 0, 1)
        : clamp((ev.relSpeed - 2) / 8, 0, 1);
      const impactShake = ev.isCrit ? 12 + speedNorm * 10 : 4 + speedNorm * 8;
      this.shakeIntensityPx = Math.min(
        MAX_SHAKE_PX,
        this.shakeIntensityPx + impactShake,
      );

      this.spawnVfxAnim(
        'hit_spark_sheet',
        ev.worldX,
        ev.worldY,
        ev.isCrit ? 132 : 90,
        (i * 1.15 + this.vfxElapsedSec * 3.1) % (Math.PI * 2),
        ev.isCrit ? 0xfff59d : 0xffffff,
      );

      if (
        this.displayedWeaponId === 'grenade_launcher' &&
        (ev.isCrit || ev.intensity >= 0.75)
      ) {
        this.spawnVfxAnim('explosion_sheet', ev.worldX, ev.worldY, 130);
      } else if (ev.isCrit) {
        const pPos = physics.player.bodies.torso.getPosition();
        const slashRot = -Math.atan2(ev.worldY - pPos.y, ev.worldX - pPos.x);
        this.spawnVfxAnim('slash_arc_sheet', ev.worldX, ev.worldY, 120, slashRot);
      }

      this.spawnBurstVfx(
        ev.worldX,
        ev.worldY,
        ev.intensity,
        PALETTE.SPARK_COLOR,
        PALETTE.SMOKE_COLOR,
        false,
      );

      const targetArch = this.findFighterArchetype(physics, ev.targetFighterId);
      const isArmoredTarget =
        targetArch === 'boss_golem' ||
        targetArch === 'boss_dragon' ||
        targetArch === 'golem_small';

      if (ev.isCrit || isArmoredTarget) {
        const shardCount = ev.isCrit ? 7 : 4;
        this.spawnArmorShards(ev.worldX, ev.worldY, shardCount, ev.intensity);
      }

      if (ev.isCrit) {
        this.triggerWeaponCritFlash(ev.targetFighterId, ev.worldX, ev.worldY);
        this.spawnDebrisBurst(
          ev.worldX,
          ev.worldY,
          3,
          ev.intensity,
          PALETTE.PLAYER_ACCENT,
        );
      }
    }

    // Wave 10 stress continuous showcase VFX
    if (this.isWave10Stress || combatState?.isWave10Stress) {
      this.emitWave10StressVfx(physics, dtSec);
    }

    this.updateCombatVfxAnimations(dtSec);
    this.updateShakeAndParticles(dtSec);
    this.updateDebris(dtSec);
    this.updateDamagePopups(dtSec);
    this.updateFrozenCorpses(dtSec);
    this.updateTouchOverlay(input);
    this.updateHudThrottled(nowMs, physics, input, fps, combatState);

    if (this._draftModal.visible) {
      this._draftModal.update(dtSec);
    }

    this.app.render();
  }

  renderHitStopEffects(rawDeltaMs: number): void {
    if (!this.initialized || this.destroyed) {
      return;
    }
    this.lastRenderTimeMs = performance.now();
    const dtSec = Math.min(Math.max(rawDeltaMs, 0), 100) * 0.001;
    this.vfxElapsedSec += dtSec;
    this.updateBouncePadAnimations(dtSec);
    this.updateCombatVfxAnimations(dtSec);
    this.updateShakeAndParticles(dtSec);
    this.updateDebris(dtSec);
    this.updateDamagePopups(dtSec);
    this.updateFrozenCorpses(dtSec);
    this.app.render();
  }

  private syncSupplyDrops(drops: readonly SupplyDropItem[]): void {
    for (let i = 0; i < MAX_ACTIVE_SUPPLY_DROPS; i++) {
      const visual = this.supplyDropVisuals[i];
      const drop = i < drops.length ? drops[i] : undefined;
      if (drop === undefined || !drop.active) {
        visual.container.visible = false;
        continue;
      }
      visual.container.visible = true;
      visual.container.position.set(
        drop.x * PIXELS_PER_METER,
        (ARENA_HEIGHT_M - drop.y) * PIXELS_PER_METER,
      );
      visual.apple.visible = drop.kind === 'healing_apple';
      visual.bomb.visible = drop.kind === 'shockwave_bomb';
    }
  }

  private findFighterArchetype(
    physics: PhysicsWorld,
    fighterId: number,
  ): RagdollFighter['archetype'] {
    const visual = this.fighterVisualsById.get(fighterId);
    if (visual !== undefined) {
      return visual.fighter.archetype;
    }
    for (let i = 0; i < physics.allFighters.length; i++) {
      const f = physics.allFighters[i];
      if (f.fighterId === fighterId) {
        return f.archetype;
      }
    }
    return null;
  }

  private processCombatVfx(combatState: CombatSceneRenderState): void {
    for (let i = 0; i < combatState.hazardEventCount; i++) {
      const ev = combatState.hazardEvents[i];
      if (ev.kind === 'barrel_explode') {
        this.spawnVfxAnim('explosion_sheet', ev.worldX, ev.worldY, 178);
        this.spawnBurstVfx(
          ev.worldX,
          ev.worldY,
          1.8,
          PALETTE.SPARK_COLOR,
          PALETTE.SMOKE_COLOR,
          true,
        );
        this.spawnArmorShards(ev.worldX, ev.worldY, 8, 1.5);
        this.spawnDebrisBurst(
          ev.worldX,
          ev.worldY,
          7,
          1.6,
          HAZARD_PALETTE.BARREL_PRIMARY,
        );
      } else if (ev.kind === 'shockwave_blast') {
        this.spawnVfxAnim('explosion_sheet', ev.worldX, ev.worldY, 170, 0, 0x80f0ff);
        this.spawnBurstVfx(
          ev.worldX,
          ev.worldY,
          1.6,
          PALETTE.PLAYER_PRIMARY,
          PALETTE.SPARK_COLOR,
          true,
        );
        this.spawnArmorShards(ev.worldX, ev.worldY, 6, 1.35);
        this.spawnDebrisBurst(
          ev.worldX,
          ev.worldY,
          6,
          1.4,
          PALETTE.PLAYER_PRIMARY,
        );
      } else if (ev.kind === 'spike_kill') {
        this.spawnVfxAnim('hit_spark_sheet', ev.worldX, ev.worldY, 108, 0, 0xffab40);
        this.spawnBurstVfx(
          ev.worldX,
          ev.worldY,
          0.95,
          HAZARD_PALETTE.SPIKE_PIT_CAUTION,
          PALETTE.SMOKE_COLOR,
          true,
        );
      } else if (ev.kind === 'bounce') {
        for (let b = 0; b < BOUNCE_PAD_DEFS.length; b++) {
          if (BOUNCE_PAD_DEFS[b].id === ev.hazardId) {
            this.bouncePadFlashSec[b] = BOUNCE_PAD_COOLDOWN_SEC;
          }
        }
        this.spawnVfxAnim('smoke_poof_sheet', ev.worldX, ev.worldY + 0.12, 82, 0, 0xe0f7fa);
        this.spawnBurstVfx(
          ev.worldX,
          ev.worldY,
          0.55,
          HAZARD_PALETTE.BOUNCE_PAD_ACCENT,
          PALETTE.SMOKE_COLOR,
          false,
        );
      }
    }

    for (let i = 0; i < combatState.supplyEventCount; i++) {
      const ev = combatState.supplyEvents[i];
      if (ev.kind === 'heal_pickup') {
        this.spawnVfxAnim('heal_pickup_sheet', ev.worldX, ev.worldY, 130);
        this.spawnBurstVfx(
          ev.worldX,
          ev.worldY,
          0.85,
          HAZARD_PALETTE.SUPPLY_APPLE_PRIMARY,
          HAZARD_PALETTE.SUPPLY_APPLE_ACCENT,
          false,
        );
        if (ev.amount > 0) {
          this.spawnHealPopup(ev.worldX, ev.worldY, ev.amount);
        }
      } else if (ev.kind === 'spawn') {
        this.spawnBurstVfx(
          ev.worldX,
          ev.worldY,
          0.45,
          PALETTE.PLAYER_ACCENT,
          PALETTE.SMOKE_COLOR,
          false,
        );
      }
    }

    const killCount = combatState.killEventCount ?? 0;
    const killEvents = combatState.killEvents;
    if (killEvents !== undefined) {
      for (let i = 0; i < killCount; i++) {
        const kv = killEvents[i];
        this.spawnDeathSmokePuff(kv.worldX, kv.worldY, kv.isBoss ? 1.5 : 1.0);
        if (kv.isBoss) {
          this.spawnArmorShards(kv.worldX, kv.worldY, 10, 1.5);
          this.spawnDebrisBurst(
            kv.worldX,
            kv.worldY,
            8,
            1.5,
            PALETTE.PLAYER_ACCENT,
          );
          this.shakeIntensityPx = Math.min(
            MAX_SHAKE_PX,
            this.shakeIntensityPx + 12,
          );
        }
      }
    }

    const damageCount = combatState.damageEventCount ?? 0;
    const damageEvents = combatState.damageEvents;
    if (damageEvents !== undefined) {
      for (let i = 0; i < damageCount; i++) {
        const dv = damageEvents[i];
        if (dv.isPlayerTarget) {
          this.tryPlaySfx('player_hurt', 260);
        }
        this.spawnDamagePopup(
          dv.worldX,
          dv.worldY,
          dv.amount,
          dv.isCrit,
          dv.isPlayerTarget,
        );
      }
    }

    const corpseFreezeCount = combatState.corpseFreezeCount ?? 0;
    const corpseFreezes = combatState.corpseFreezes;
    if (corpseFreezes !== undefined) {
      for (let i = 0; i < corpseFreezeCount; i++) {
        this.spawnFrozenCorpse(corpseFreezes[i]);
      }
    }

    const arcCount = combatState.lightningArcCount ?? 0;
    const arcs = combatState.lightningArcs;
    if (arcs !== undefined) {
      for (let i = 0; i < arcCount; i++) {
        const arc = arcs[i];
        this.spawnLightningArc(arc.fromX, arc.fromY, arc.toX, arc.toY);
        this.spawnBurstVfx(
          arc.toX,
          arc.toY,
          0.55,
          PALETTE.PLAYER_PRIMARY,
          PALETTE.PLAYER_OUTLINE,
          false,
        );
      }
    }

    const specialCount = combatState.specialEventCount ?? 0;
    const specials = combatState.specialEvents;
    if (specials !== undefined) {
      for (let i = 0; i < specialCount; i++) {
        const ev = specials[i];
        switch (ev.kind) {
          case 'boss_telegraph':
            this.spawnShockwaveRing(
              ev.worldX,
              ev.worldY,
              Math.max(1.2, ev.radiusM),
              0xffd54f,
              0.42,
              0.25,
              0.85,
            );
            break;
          case 'boss_slam':
            this.spawnShockwaveRing(
              ev.worldX,
              ev.worldY,
              ev.radiusM,
              0xffab40,
              0.38,
              0.2,
              0.95,
            );
            this.spawnVfxAnim('hit_spark_sheet', ev.worldX, ev.worldY, 165, 0, 0xffd54f);
            this.spawnBurstVfx(
              ev.worldX,
              ev.worldY,
              1.6,
              0xffab40,
              PALETTE.SMOKE_COLOR,
              true,
            );
            this.spawnArmorShards(ev.worldX, ev.worldY, 6, 1.35);
            break;
          case 'boss_roar':
            this.spawnShockwaveRing(
              ev.worldX,
              ev.worldY,
              ev.radiusM,
              0xce93d8,
              0.45,
              0.15,
              0.95,
            );
            this.shakeIntensityPx = Math.min(
              MAX_SHAKE_PX,
              this.shakeIntensityPx + 7,
            );
            break;
          case 'boss_charge':
            this.spawnBurstVfx(
              ev.worldX,
              ev.worldY,
              0.95,
              0xffab40,
              PALETTE.SMOKE_COLOR,
              false,
            );
            this.shakeIntensityPx = Math.min(
              MAX_SHAKE_PX,
              this.shakeIntensityPx + 5,
            );
            break;
          case 'boss_fireball':
            this.spawnBurstVfx(
              ev.worldX,
              ev.worldY,
              0.75,
              0xff9100,
              PALETTE.SPARK_COLOR,
              false,
            );
            break;
          case 'revive_burst':
            this.spawnVfxAnim('heal_pickup_sheet', ev.worldX, ev.worldY, 172);
            this.spawnShockwaveRing(
              ev.worldX,
              ev.worldY,
              ev.radiusM,
              PALETTE.PLAYER_PRIMARY,
              0.48,
              0.15,
              1,
            );
            this.spawnShockwaveRing(
              ev.worldX,
              ev.worldY,
              ev.radiusM * 0.72,
              PALETTE.PLAYER_ACCENT,
              0.36,
              0.2,
              0.95,
            );
            this.spawnBurstVfx(
              ev.worldX,
              ev.worldY,
              1.7,
              PALETTE.PLAYER_PRIMARY,
              PALETTE.PLAYER_ACCENT,
              true,
            );
            if (ev.amount > 0) {
              this.spawnHealPopup(ev.worldX, ev.worldY, ev.amount);
            }
            break;
          case 'explosive_kill':
            this.spawnVfxAnim('explosion_sheet', ev.worldX, ev.worldY, 154);
            this.spawnShockwaveRing(
              ev.worldX,
              ev.worldY,
              ev.radiusM,
              0xffab40,
              0.34,
              0.2,
              0.9,
            );
            break;
          case 'shield_block':
            this.spawnVfxAnim('hit_spark_sheet', ev.worldX, ev.worldY, 128, 0, 0x80f0ff);
            this.spawnShockwaveRing(
              ev.worldX,
              ev.worldY,
              ev.radiusM,
              PALETTE.PLAYER_PRIMARY,
              0.32,
              0.25,
              0.95,
            );
            this.spawnBurstVfx(
              ev.worldX,
              ev.worldY,
              1.05,
              PALETTE.PLAYER_PRIMARY,
              PALETTE.PLAYER_OUTLINE,
              false,
            );
            break;
          case 'shield_recharge':
            this.spawnShockwaveRing(
              ev.worldX,
              ev.worldY,
              1.4,
              0x80deea,
              0.28,
              0.4,
              0.8,
            );
            break;
          case 'lifesteal_heal':
            this.spawnVfxAnim('heal_pickup_sheet', ev.worldX, ev.worldY, 100);
            if (ev.amount > 0) {
              this.spawnHealPopup(ev.worldX, ev.worldY, ev.amount);
            }
            break;
          case 'player_stun':
            this.spawnBurstVfx(
              ev.worldX,
              ev.worldY + 0.7,
              0.7,
              PALETTE.PLAYER_ACCENT,
              PALETTE.PLAYER_PRIMARY,
              false,
            );
            break;
          default:
            break;
        }
      }
    }
  }

  private syncProjectiles(projectiles: readonly ProjectileState[]): void {
    const slashFrames = this.vfxFramesBySheet.get('slash_arc_sheet');
    const fireballFrames = this.vfxFramesBySheet.get('fireball_sheet');
    const slashMeta = VFX_SHEET_MANIFEST.slash_arc_sheet;
    const fireballMeta = VFX_SHEET_MANIFEST.fireball_sheet;

    const count = Math.min(projectiles.length, this.projectileVisuals.length);
    for (let i = 0; i < count; i++) {
      const p = projectiles[i];
      const slot = this.projectileVisuals[i];
      if (!p.active) {
        slot.container.visible = false;
        continue;
      }
      const screenX = this.offsetX + p.x * this.scalePxPerMeter;
      const screenY =
        this.offsetY + (ARENA_HEIGHT_M - p.y) * this.scalePxPerMeter;
      slot.container.visible = true;
      slot.container.position.set(screenX, screenY);
      slot.container.rotation = -Math.atan2(p.vy, p.vx);
      slot.container.scale.set(this.scaleRatio);

      const isSlash = p.kind === 'slash';
      const isFireball = p.kind === 'fireball';
      if (slot.slashSprite !== null && slashFrames !== undefined) {
        slot.slash.visible = false;
        slot.slashSprite.visible = isSlash;
        if (isSlash) {
          const idx =
            Math.floor(this.vfxElapsedSec * slashMeta.fps) % slashFrames.length;
          slot.slashSprite.texture = slashFrames[idx];
        }
      } else {
        slot.slash.visible = isSlash;
      }

      if (slot.fireballSprite !== null && fireballFrames !== undefined) {
        slot.fireball.visible = false;
        slot.fireballSprite.visible = isFireball;
        if (isFireball) {
          const idx =
            Math.floor(this.vfxElapsedSec * fireballMeta.fps) %
            fireballFrames.length;
          slot.fireballSprite.texture = fireballFrames[idx];
        }
      } else {
        slot.fireball.visible = isFireball;
      }
    }
    for (let i = count; i < this.projectileVisuals.length; i++) {
      this.projectileVisuals[i].container.visible = false;
    }
  }

  private syncPlayerStatusOverlays(
    physics: PhysicsWorld,
    combatState?: CombatSceneRenderState,
  ): void {
    const player = physics.player;
    if (player.dead || player.destroyed) {
      this.shieldRingGraphic.visible = false;
      this.stunStarsContainer.visible = false;
      return;
    }

    const shieldReady =
      combatState?.kineticShieldReady ?? physics.kineticShieldReady;
    if (shieldReady) {
      const torsoPos = player.bodies.torso.getPosition();
      const pulse = 1 + 0.05 * Math.sin(this.vfxElapsedSec * 5);
      this.shieldRingGraphic.visible = true;
      this.shieldRingGraphic.position.set(
        this.offsetX + torsoPos.x * this.scalePxPerMeter,
        this.offsetY + (ARENA_HEIGHT_M - torsoPos.y) * this.scalePxPerMeter,
      );
      this.shieldRingGraphic.scale.set(this.scaleRatio * pulse);
    } else {
      this.shieldRingGraphic.visible = false;
    }

    const isStunned =
      combatState?.playerStunned ?? player.stunTimerSec > 0;
    if (isStunned) {
      const headPos = player.bodies.head.getPosition();
      this.stunStarsContainer.visible = true;
      this.stunStarsContainer.position.set(
        this.offsetX + headPos.x * this.scalePxPerMeter,
        this.offsetY +
          (ARENA_HEIGHT_M - headPos.y) * this.scalePxPerMeter -
          28 * player.scale * this.scaleRatio,
      );
      this.stunStarsContainer.scale.set(this.scaleRatio);
      const baseAngle = this.vfxElapsedSec * 5.2;
      for (let s = 0; s < this.stunStarItems.length; s++) {
        const star = this.stunStarItems[s];
        const a = baseAngle + (s * Math.PI * 2) / this.stunStarItems.length;
        star.position.set(Math.cos(a) * 18, Math.sin(a) * 6.5);
        star.rotation = baseAngle + s;
      }
    } else {
      this.stunStarsContainer.visible = false;
    }
  }

  private spawnLightningArc(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
  ): void {
    const slot =
      this.lightningArcVisuals[this.lightningArcCursor % MAX_LIGHTNING_VISUALS];
    this.lightningArcCursor =
      (this.lightningArcCursor + 1) % MAX_LIGHTNING_VISUALS;

    const x0 = this.offsetX + fromX * this.scalePxPerMeter;
    const y0 = this.offsetY + (ARENA_HEIGHT_M - fromY) * this.scalePxPerMeter;
    const x1 = this.offsetX + toX * this.scalePxPerMeter;
    const y1 = this.offsetY + (ARENA_HEIGHT_M - toY) * this.scalePxPerMeter;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    const nx = len > 0.001 ? -dy / len : 0;
    const ny = len > 0.001 ? dx / len : 1;
    const jitter = Math.min(18 * this.scaleRatio, len * 0.22);

    const g = slot.graphic;
    g.clear();
    const segments = 5;
    for (let pass = 0; pass < 2; pass++) {
      g.moveTo(x0, y0);
      for (let s = 1; s < segments; s++) {
        const t = s / segments;
        const sign = (s % 2 === 0 ? 1 : -1) * (0.65 + ((s * 37) % 10) * 0.05);
        g.lineTo(
          x0 + dx * t + nx * jitter * sign,
          y0 + dy * t + ny * jitter * sign,
        );
      }
      g.lineTo(x1, y1);
      g.stroke(pass === 0 ? LIGHTNING_OUTER_STROKE : LIGHTNING_INNER_STROKE);
    }

    g.visible = true;
    g.alpha = 1;
    slot.lifeSec = LIGHTNING_ARC_LIFE_SEC;
    slot.maxLifeSec = LIGHTNING_ARC_LIFE_SEC;

    if (len > 4) {
      const midX = (fromX + toX) * 0.5;
      const midY = (fromY + toY) * 0.5;
      const rot = Math.atan2(dy, dx);
      const stretchPx = Math.max(48, len / Math.max(0.25, this.scaleRatio));
      const heightPx = clamp(stretchPx * 0.42, 46, 86);
      this.spawnVfxAnim(
        'lightning_sheet',
        midX,
        midY,
        heightPx,
        rot,
        0xffffff,
        stretchPx,
      );
    }
  }

  private spawnVfxAnim(
    sheetId: VfxSheetId,
    worldX: number,
    worldY: number,
    targetHeightPx: number,
    rotationRad = 0,
    tint = 0xffffff,
    stretchWidthPx = 0,
  ): void {
    if (this.vfxAnimPool === null) {
      return;
    }
    const frames = this.vfxFramesBySheet.get(sheetId);
    if (frames === undefined || frames.length === 0) {
      return;
    }
    if (this.vfxAnimPool.activeCount >= MAX_VFX_ANIM_SLOTS) {
      return;
    }

    const meta = VFX_SHEET_MANIFEST[sheetId];
    const slot = this.vfxAnimPool.acquire();
    const scaleY = targetHeightPx / Math.max(1, meta.cellHeight);
    const scaleX =
      stretchWidthPx > 0
        ? stretchWidthPx / Math.max(1, meta.cellWidth)
        : scaleY;

    slot.frames = frames;
    slot.frameCount = frames.length;
    slot.fps = meta.fps;
    slot.elapsedSec = 0;
    slot.worldX = worldX;
    slot.worldY = worldY;
    slot.baseScaleX = scaleX;
    slot.baseScaleY = scaleY;

    slot.sprite.texture = frames[0];
    slot.sprite.anchor.set(0.5, sheetId === 'heal_pickup_sheet' ? 0.78 : 0.5);
    slot.sprite.position.set(
      this.offsetX + worldX * this.scalePxPerMeter,
      this.offsetY + (ARENA_HEIGHT_M - worldY) * this.scalePxPerMeter,
    );
    slot.sprite.scale.set(scaleX * this.scaleRatio, scaleY * this.scaleRatio);
    slot.sprite.rotation = rotationRad;
    slot.sprite.tint = tint;
    slot.sprite.alpha = 1;
    slot.sprite.visible = true;
    this.activeVfxAnims.push(slot);
  }

  private spawnShockwaveRing(
    worldX: number,
    worldY: number,
    radiusM: number,
    color: number,
    durationSec: number,
    startRatio: number,
    startAlpha: number,
  ): void {
    const slot =
      this.shockwaveRingVisuals[
        this.shockwaveRingCursor % MAX_SHOCKWAVE_RINGS
      ];
    this.shockwaveRingCursor =
      (this.shockwaveRingCursor + 1) % MAX_SHOCKWAVE_RINGS;

    const screenX = this.offsetX + worldX * this.scalePxPerMeter;
    const screenY =
      this.offsetY + (ARENA_HEIGHT_M - worldY) * this.scalePxPerMeter;
    const endScale = (radiusM * this.scalePxPerMeter) / 100;
    const startScale = endScale * startRatio;

    slot.graphic.position.set(screenX, screenY);
    slot.graphic.tint = color;
    slot.graphic.scale.set(startScale);
    slot.graphic.alpha = startAlpha;
    slot.graphic.visible = true;
    slot.lifeSec = durationSec;
    slot.maxLifeSec = durationSec;
    slot.startScale = startScale;
    slot.endScale = endScale;
    slot.startAlpha = startAlpha;
  }

  private updateCombatVfxAnimations(dtSec: number): void {
    for (let i = 0; i < this.lightningArcVisuals.length; i++) {
      const slot = this.lightningArcVisuals[i];
      if (slot.lifeSec <= 0) {
        continue;
      }
      slot.lifeSec -= dtSec;
      if (slot.lifeSec <= 0) {
        slot.lifeSec = 0;
        slot.graphic.visible = false;
      } else {
        slot.graphic.alpha = slot.lifeSec / slot.maxLifeSec;
      }
    }

    for (let i = 0; i < this.shockwaveRingVisuals.length; i++) {
      const slot = this.shockwaveRingVisuals[i];
      if (slot.lifeSec <= 0) {
        continue;
      }
      slot.lifeSec -= dtSec;
      if (slot.lifeSec <= 0) {
        slot.lifeSec = 0;
        slot.graphic.visible = false;
      } else {
        const t = 1 - slot.lifeSec / slot.maxLifeSec;
        const ease = 1 - Math.pow(1 - t, 2);
        const scale =
          slot.startScale + (slot.endScale - slot.startScale) * ease;
        slot.graphic.scale.set(scale);
        slot.graphic.alpha = slot.startAlpha * (1 - t);
      }
    }

    for (let i = this.activeVfxAnims.length - 1; i >= 0; i--) {
      const anim = this.activeVfxAnims[i];
      anim.elapsedSec += dtSec;
      const frameIdx = Math.floor(anim.elapsedSec * anim.fps);
      if (anim.frames === null || frameIdx >= anim.frameCount) {
        const lastIdx = this.activeVfxAnims.length - 1;
        if (i !== lastIdx) {
          this.activeVfxAnims[i] = this.activeVfxAnims[lastIdx];
        }
        this.activeVfxAnims.pop();
        this.vfxAnimPool?.release(anim);
        continue;
      }
      anim.sprite.texture = anim.frames[frameIdx];
      anim.sprite.position.set(
        this.offsetX + anim.worldX * this.scalePxPerMeter,
        this.offsetY + (ARENA_HEIGHT_M - anim.worldY) * this.scalePxPerMeter,
      );
      anim.sprite.scale.set(
        anim.baseScaleX * this.scaleRatio,
        anim.baseScaleY * this.scaleRatio,
      );
    }
  }

  private updateBarrelAnimations(physics: PhysicsWorld): void {
    for (
      let i = 0;
      i < physics.barrels.length && i < this.barrelGraphics.length;
      i++
    ) {
      const b = physics.barrels[i];
      const g = this.barrelGraphics[i];
      g.visible = !b.exploded;
      if (b.exploded) {
        continue;
      }
      let nearFighter = false;
      for (let f = 0; f < physics.allFighters.length; f++) {
        const fighter = physics.allFighters[f];
        if (fighter.dead || fighter.destroyed) {
          continue;
        }
        const pos = fighter.bodies.torso.getPosition();
        const dx = pos.x - b.x;
        const dy = pos.y - b.y;
        if (dx * dx + dy * dy <= BARREL_WARN_RADIUS_M * BARREL_WARN_RADIUS_M) {
          nearFighter = true;
          break;
        }
      }
      if (nearFighter) {
        const pulseOn = Math.floor(this.vfxElapsedSec * 10) % 2 === 0;
        g.tint = pulseOn ? 0xffd54f : 0xff8a65;
      } else if (g.tint !== 0xffffff) {
        g.tint = 0xffffff;
      }
    }
  }

  private updateBouncePadAnimations(dtSec: number): void {
    for (let i = 0; i < this.bouncePadFlashSec.length; i++) {
      const t = this.bouncePadFlashSec[i];
      const g = this.bouncePadGraphics[i];
      if (g === undefined) {
        continue;
      }
      if (t > 0) {
        const nextT = Math.max(0, t - dtSec);
        this.bouncePadFlashSec[i] = nextT;
        const ratio = nextT / BOUNCE_PAD_COOLDOWN_SEC;
        g.scale.set(1 + 0.14 * ratio, 1 - 0.42 * ratio);
        g.tint = 0xe0f7fa;
      } else if (g.scale.y !== 1 || g.tint !== 0xffffff) {
        g.scale.set(1, 1);
        g.tint = 0xffffff;
      }
    }
  }

  private triggerWeaponCritFlash(
    targetFighterId: number,
    worldX: number,
    worldY: number,
  ): void {
    let bestVisual: FighterVisual | null = null;
    let bestDistSq = Infinity;
    for (let i = 0; i < this.fighterVisuals.length; i++) {
      const v = this.fighterVisuals[i];
      if (
        !v.fighter.isPlayer ||
        v.fighter.dead ||
        v.fighter.fighterId === targetFighterId ||
        v.weapon === null ||
        v.fighter.weaponBody === null
      ) {
        continue;
      }
      const pos = v.fighter.weaponBody.getPosition();
      const dx = pos.x - worldX;
      const dy = pos.y - worldY;
      const distSq = dx * dx + dy * dy;
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        bestVisual = v;
      }
    }
    if (bestVisual !== null && bestVisual.weapon !== null) {
      bestVisual.weaponCritFlashSec = CRIT_WEAPON_FLASH_SEC;
      const weaponMult = bestVisual.fighter.isPlayer
        ? this.displayedWeaponScaleMult
        : 1;
      bestVisual.weapon.scale.set(this.scaleRatio * weaponMult * 1.14);
      if (bestVisual.weaponTintTarget !== null) {
        bestVisual.weaponTintTarget.tint =
          bestVisual.weaponId === 'laser_sword' ? 0x80ffff : 0xfff59d;
      }
    }
  }

  private updateWeaponSwingTrail(
    v: FighterVisual,
    f: RagdollFighter,
    dtSec: number,
  ): void {
    const g = v.swingTrail;
    if (g === null) {
      return;
    }
    if (f.dead || f.destroyed || f.weaponBody === null) {
      if (v.trailCount > 0) {
        v.trailCount = 0;
        g.clear();
      }
      return;
    }

    // Age samples and drop expired tail entries
    let aliveCount = 0;
    for (let s = 0; s < v.trailCount; s++) {
      const idx =
        (v.trailHead - 1 - s + SWING_TRAIL_CAPACITY) % SWING_TRAIL_CAPACITY;
      const nextAge = v.trailAges[idx] + dtSec;
      if (nextAge < SWING_TRAIL_LIFE_SEC) {
        v.trailAges[idx] = nextAge;
        aliveCount += 1;
      } else {
        break;
      }
    }
    v.trailCount = aliveCount;

    const angVel = Math.abs(f.weaponBody.getAngularVelocity());
    if (angVel >= SWING_TRAIL_MIN_ANG_VEL) {
      const pos = f.weaponBody.getPosition();
      const angle = f.weaponBody.getAngle();
      const sinA = Math.sin(angle);
      const cosA = Math.cos(angle);
      const def = STARTER_WEAPONS[v.weaponId];
      const weaponMult = f.isPlayer ? this.displayedWeaponScaleMult : 1;
      const baseReachM = def.reachM * weaponMult;
      const tipDist =
        baseReachM * (0.9 * WEAPON_VISUAL_SCALE - WEAPON_PHYSICS_GRIP_OFFSET_RATIO);
      const baseDist =
        baseReachM * (0.25 * WEAPON_VISUAL_SCALE - WEAPON_PHYSICS_GRIP_OFFSET_RATIO);

      const writeIdx = v.trailHead;
      v.trailTipXs[writeIdx] = pos.x + sinA * tipDist;
      v.trailTipYs[writeIdx] = pos.y - cosA * tipDist;
      v.trailBaseXs[writeIdx] = pos.x + sinA * baseDist;
      v.trailBaseYs[writeIdx] = pos.y - cosA * baseDist;
      v.trailAges[writeIdx] = 0;
      v.trailHead = (writeIdx + 1) % SWING_TRAIL_CAPACITY;
      if (v.trailCount < SWING_TRAIL_CAPACITY) {
        v.trailCount += 1;
      }
    }

    if (v.trailCount < 2) {
      g.clear();
      return;
    }

    g.clear();
    const colors = WEAPON_TRAIL_COLORS[v.weaponId];
    for (let s = 0; s < v.trailCount - 1; s++) {
      const idx0 =
        (v.trailHead - 1 - s + SWING_TRAIL_CAPACITY) % SWING_TRAIL_CAPACITY;
      const idx1 =
        (v.trailHead - 2 - s + SWING_TRAIL_CAPACITY) % SWING_TRAIL_CAPACITY;
      const fade = clamp(1 - v.trailAges[idx0] / SWING_TRAIL_LIFE_SEC, 0, 1);
      if (fade <= 0.02) {
        continue;
      }

      const b0x = this.offsetX + v.trailBaseXs[idx0] * this.scalePxPerMeter;
      const b0y =
        this.offsetY +
        (ARENA_HEIGHT_M - v.trailBaseYs[idx0]) * this.scalePxPerMeter;
      const t0x = this.offsetX + v.trailTipXs[idx0] * this.scalePxPerMeter;
      const t0y =
        this.offsetY +
        (ARENA_HEIGHT_M - v.trailTipYs[idx0]) * this.scalePxPerMeter;
      const t1x = this.offsetX + v.trailTipXs[idx1] * this.scalePxPerMeter;
      const t1y =
        this.offsetY +
        (ARENA_HEIGHT_M - v.trailTipYs[idx1]) * this.scalePxPerMeter;
      const b1x = this.offsetX + v.trailBaseXs[idx1] * this.scalePxPerMeter;
      const b1y =
        this.offsetY +
        (ARENA_HEIGHT_M - v.trailBaseYs[idx1]) * this.scalePxPerMeter;

      this.trailFillStyle.color = colors.outer;
      this.trailFillStyle.alpha = 0.52 * fade;
      g.moveTo(b0x, b0y)
        .lineTo(t0x, t0y)
        .lineTo(t1x, t1y)
        .lineTo(b1x, b1y)
        .closePath()
        .fill(this.trailFillStyle);

      this.trailStrokeStyle.color = colors.inner;
      this.trailStrokeStyle.width = Math.max(2, 4.5 * this.scaleRatio * fade);
      this.trailStrokeStyle.alpha = 0.88 * fade;
      g.moveTo(t0x, t0y).lineTo(t1x, t1y).stroke(this.trailStrokeStyle);
    }
  }

  private syncBodyGraphic(
    body: { getPosition(): { x: number; y: number }; getAngle(): number },
    graphic: Container,
  ): void {
    const pos = body.getPosition();
    graphic.position.set(
      this.offsetX + pos.x * this.scalePxPerMeter,
      this.offsetY + (ARENA_HEIGHT_M - pos.y) * this.scalePxPerMeter,
    );
    graphic.rotation = -body.getAngle();
  }

  private isOffScreen(screenX: number, screenY: number): boolean {
    return (
      screenX < -OFFSCREEN_RECYCLE_MARGIN_PX ||
      screenX > this.viewportWidth + OFFSCREEN_RECYCLE_MARGIN_PX ||
      screenY < -OFFSCREEN_RECYCLE_MARGIN_PX ||
      screenY > this.viewportHeight + OFFSCREEN_RECYCLE_MARGIN_PX
    );
  }

  private spawnBurstVfx(
    worldX: number,
    worldY: number,
    intensity: number,
    sparkColor: number,
    smokeColor: number,
    addShake: boolean,
  ): void {
    const clampedIntensity =
      intensity < 0.4 ? 0.4 : intensity > 2.0 ? 2.0 : intensity;
    if (addShake) {
      this.shakeIntensityPx = Math.min(
        MAX_SHAKE_PX,
        this.shakeIntensityPx + 4 + clampedIntensity * 5.5,
      );
    }

    if (
      this.particlePool === null ||
      this.sparkTexture === null ||
      this.smokeTexture === null
    ) {
      return;
    }

    const screenX = this.offsetX + worldX * this.scalePxPerMeter;
    const screenY =
      this.offsetY + (ARENA_HEIGHT_M - worldY) * this.scalePxPerMeter;

    const sparkCount = Math.round(7 + clampedIntensity * 4);
    for (let i = 0; i < sparkCount; i++) {
      if (this.particlePool.activeCount >= MAX_VFX_PARTICLES) {
        break;
      }
      const p = this.particlePool.acquire();
      const angle = Math.random() * Math.PI * 2;
      const speed =
        (160 + Math.random() * 260) * clampedIntensity * this.scaleRatio;
      p.kind = 'spark';
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - 40 * this.scaleRatio;
      p.angularVelocity = 0;
      p.maxLifeSec = 0.18 + Math.random() * 0.14;
      p.lifeSec = p.maxLifeSec;
      p.startScale = (0.75 + Math.random() * 0.5) * this.scaleRatio;
      p.endScale = 0.08 * this.scaleRatio;
      p.startAlpha = 1;
      p.gravityScale = 0.7;

      p.sprite.texture = this.sparkTexture;
      p.sprite.x = screenX;
      p.sprite.y = screenY;
      p.sprite.tint = sparkColor;
      p.sprite.alpha = 1;
      p.sprite.scaleX = p.startScale * 1.35;
      p.sprite.scaleY = p.startScale * 0.75;
      p.sprite.rotation = Math.atan2(p.vy, p.vx);
      this.activeParticles.push(p);
    }

    // Week 8 (B7): keep impact smoke sparse and translucent so it never hides
    // the fighter or the hit point. Sparks and hit-stop carry the feedback.
    const smokeCount = Math.round(0.5 + clampedIntensity * 0.8);
    for (let i = 0; i < smokeCount; i++) {
      if (this.particlePool.activeCount >= MAX_VFX_PARTICLES) {
        break;
      }
      const p = this.particlePool.acquire();
      const angle = Math.random() * Math.PI * 2;
      const speed = (25 + Math.random() * 55) * this.scaleRatio;
      p.kind = 'smoke';
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - 45 * this.scaleRatio;
      p.angularVelocity = (Math.random() - 0.5) * 1.2;
      p.maxLifeSec = 0.18 + Math.random() * 0.12;
      p.lifeSec = p.maxLifeSec;
      p.startScale = (0.5 + Math.random() * 0.3) * this.scaleRatio;
      p.endScale = (1.0 + Math.random() * 0.35) * this.scaleRatio;
      p.startAlpha = 0.38;
      p.gravityScale = -0.15;

      p.sprite.texture = this.smokeTexture;
      p.sprite.x = screenX;
      p.sprite.y = screenY;
      p.sprite.tint = smokeColor;
      p.sprite.alpha = 0.38;
      p.sprite.scaleX = p.startScale;
      p.sprite.scaleY = p.startScale;
      p.sprite.rotation = 0;
      this.activeParticles.push(p);
    }
  }

  private spawnDeathSmokePuff(
    worldX: number,
    worldY: number,
    scaleMult: number,
  ): void {
    this.spawnVfxAnim('smoke_poof_sheet', worldX, worldY, 118 * scaleMult);
    if (this.particlePool === null || this.smokeTexture === null) {
      return;
    }
    const screenX = this.offsetX + worldX * this.scalePxPerMeter;
    const screenY =
      this.offsetY + (ARENA_HEIGHT_M - worldY) * this.scalePxPerMeter;

    const count = Math.round(8 * scaleMult);
    for (let i = 0; i < count; i++) {
      if (this.particlePool.activeCount >= MAX_VFX_PARTICLES) {
        break;
      }
      const p = this.particlePool.acquire();
      const angle = Math.random() * Math.PI * 2;
      const speed = (28 + Math.random() * 88) * scaleMult * this.scaleRatio;
      p.kind = 'smoke';
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed * 0.6 - 70 * this.scaleRatio;
      p.angularVelocity = (Math.random() - 0.5) * 1.8;
      p.maxLifeSec = 0.42 + Math.random() * 0.25;
      p.lifeSec = p.maxLifeSec;
      p.startScale = (0.9 + Math.random() * 0.55) * scaleMult * this.scaleRatio;
      p.endScale = (2.1 + Math.random() * 0.8) * scaleMult * this.scaleRatio;
      p.startAlpha = 0.85;
      p.gravityScale = -0.15;

      p.sprite.texture = this.smokeTexture;
      p.sprite.x = screenX + (Math.random() - 0.5) * 16 * this.scaleRatio;
      p.sprite.y = screenY + (Math.random() - 0.5) * 16 * this.scaleRatio;
      p.sprite.tint = PALETTE.SMOKE_COLOR;
      p.sprite.alpha = 0.85;
      p.sprite.scaleX = p.startScale;
      p.sprite.scaleY = p.startScale;
      p.sprite.rotation = Math.random() * Math.PI * 2;
      this.activeParticles.push(p);
    }
  }

  private spawnArmorShards(
    worldX: number,
    worldY: number,
    count: number,
    intensity: number,
  ): void {
    if (this.particlePool === null || this.shardTexture === null) {
      return;
    }
    const clamped = intensity < 0.5 ? 0.5 : intensity > 2.0 ? 2.0 : intensity;
    const screenX = this.offsetX + worldX * this.scalePxPerMeter;
    const screenY =
      this.offsetY + (ARENA_HEIGHT_M - worldY) * this.scalePxPerMeter;

    for (let i = 0; i < count; i++) {
      if (this.particlePool.activeCount >= MAX_VFX_PARTICLES) {
        break;
      }
      const p = this.particlePool.acquire();
      const angle = -Math.PI * 0.15 - Math.random() * Math.PI * 0.7;
      const dirSign = i % 2 === 0 ? 1 : -1;
      const speed = (120 + Math.random() * 200) * clamped * this.scaleRatio;
      const color =
        ARMOR_SHARD_COLORS[this.shardColorCursor % ARMOR_SHARD_COLORS.length];
      this.shardColorCursor += 1;

      p.kind = 'shard';
      p.vx = Math.cos(angle) * speed * dirSign;
      p.vy = Math.sin(angle) * speed - 60 * this.scaleRatio;
      p.angularVelocity = (Math.random() > 0.5 ? 1 : -1) * (8 + Math.random() * 10);
      p.maxLifeSec = 0.42 + Math.random() * 0.24;
      p.lifeSec = p.maxLifeSec;
      p.startScale = (0.75 + Math.random() * 0.45) * this.scaleRatio;
      p.endScale = 0.35 * this.scaleRatio;
      p.startAlpha = 1;
      p.gravityScale = 1.25;

      p.sprite.texture = this.shardTexture;
      p.sprite.x = screenX;
      p.sprite.y = screenY;
      p.sprite.tint = color;
      p.sprite.alpha = 1;
      p.sprite.scaleX = p.startScale;
      p.sprite.scaleY = p.startScale;
      p.sprite.rotation = Math.random() * Math.PI * 2;
      this.activeParticles.push(p);
    }
  }

  private spawnDebrisBurst(
    worldX: number,
    worldY: number,
    count: number,
    intensity: number,
    primaryTint: number,
  ): void {
    if (this.debrisPool === null) {
      return;
    }
    const clamped = intensity < 0.5 ? 0.5 : intensity > 2.0 ? 2.0 : intensity;
    const screenX = this.offsetX + worldX * this.scalePxPerMeter;
    const screenY =
      this.offsetY + (ARENA_HEIGHT_M - worldY) * this.scalePxPerMeter;

    for (let i = 0; i < count; i++) {
      if (this.debrisPool.activeCount >= MAX_DEBRIS_ITEMS) {
        break;
      }
      const d = this.debrisPool.acquire();
      const angle = -Math.PI * 0.1 - Math.random() * Math.PI * 0.8;
      const speed = (130 + Math.random() * 210) * clamped * this.scaleRatio;
      d.vx = Math.cos(angle) * speed;
      d.vy = Math.sin(angle) * speed - 75 * this.scaleRatio;
      d.angularVelocity =
        (Math.random() > 0.5 ? 1 : -1) * (7 + Math.random() * 11);
      d.maxLifeSec = 0.55 + Math.random() * 0.3;
      d.lifeSec = d.maxLifeSec;
      d.baseScale = (0.75 + Math.random() * 0.55) * this.scaleRatio;
      d.gravityScale = 1.35;

      d.sprite.visible = true;
      d.sprite.alpha = 1;
      d.sprite.position.set(screenX, screenY);
      d.sprite.scale.set(d.baseScale);
      d.sprite.rotation = Math.random() * Math.PI * 2;
      d.sprite.tint =
        i % 2 === 0
          ? primaryTint
          : ARMOR_SHARD_COLORS[(this.shardColorCursor + i) % ARMOR_SHARD_COLORS.length];
      this.activeDebris.push(d);
    }
  }

  private acquireRecycledDamagePopup(): PooledDamagePopup | null {
    if (this.damagePopupPool === null) {
      return null;
    }
    if (this.damagePopupPool.activeCount >= MAX_DAMAGE_POPUPS) {
      const oldest = this.activeDamagePopups.shift();
      if (oldest !== undefined) {
        this.damagePopupPool.release(oldest);
      }
    }
    return this.damagePopupPool.acquire();
  }

  private spawnDamagePopup(
    worldX: number,
    worldY: number,
    amount: number,
    isCrit: boolean,
    isPlayerTarget: boolean,
  ): void {
    const popup = this.acquireRecycledDamagePopup();
    if (popup === null) {
      return;
    }
    const screenX =
      this.offsetX +
      worldX * this.scalePxPerMeter +
      (Math.random() - 0.5) * 18 * this.scaleRatio;
    const screenY =
      this.offsetY +
      (ARENA_HEIGHT_M - worldY) * this.scalePxPerMeter -
      14 * this.scaleRatio;

    if (isPlayerTarget) {
      popup.text.style = this.popupPlayerHitStyle;
      popup.text.text = `-${Math.round(amount)}`;
      popup.maxLifeSec = POPUP_NORMAL_LIFE_SEC;
      popup.popScale = 1.25;
    } else if (isCrit) {
      popup.text.style = this.popupCritStyle;
      popup.text.text = `${STRINGS.CRIT_POPUP_PREFIX}${Math.round(amount)}!`;
      popup.maxLifeSec = POPUP_CRIT_LIFE_SEC;
      popup.popScale = 1.5;
    } else if (amount < DAMAGE_TIER_LIGHT) {
      popup.text.style = this.popupLightStyle;
      popup.text.text = `${Math.round(amount)}`;
      popup.maxLifeSec = POPUP_NORMAL_LIFE_SEC * 0.8;
      popup.popScale = 0.95;
    } else if (amount >= DAMAGE_TIER_HEAVY) {
      popup.text.style = this.popupHeavyStyle;
      popup.text.text = `${Math.round(amount)}`;
      popup.maxLifeSec = POPUP_CRIT_LIFE_SEC;
      popup.popScale = 1.36;
    } else {
      popup.text.style = this.popupNormalStyle;
      popup.text.text = `${Math.round(amount)}`;
      popup.maxLifeSec = POPUP_NORMAL_LIFE_SEC;
      popup.popScale = 1.2;
    }

    popup.vx = (Math.random() - 0.5) * 24 * this.scaleRatio;
    popup.vy = (isCrit ? -68 : -54) * this.scaleRatio;
    popup.lifeSec = popup.maxLifeSec;
    popup.text.position.set(screenX, screenY);
    popup.text.scale.set(popup.popScale * this.scaleRatio);
    popup.text.alpha = 1;
    popup.text.visible = true;
    this.activeDamagePopups.push(popup);
  }

  private spawnHealPopup(worldX: number, worldY: number, amount: number): void {
    const popup = this.acquireRecycledDamagePopup();
    if (popup === null) {
      return;
    }
    const screenX = this.offsetX + worldX * this.scalePxPerMeter;
    const screenY =
      this.offsetY +
      (ARENA_HEIGHT_M - worldY) * this.scalePxPerMeter -
      18 * this.scaleRatio;

    popup.text.style = this.popupHealStyle;
    popup.text.text = `+${Math.round(amount)} ${STRINGS.HEAL_POPUP_SUFFIX}`;
    popup.maxLifeSec = POPUP_CRIT_LIFE_SEC + 0.25;
    popup.popScale = 1.3;
    popup.vx = 0;
    popup.vy = -52 * this.scaleRatio;
    popup.lifeSec = popup.maxLifeSec;
    popup.text.position.set(screenX, screenY);
    popup.text.scale.set(popup.popScale * this.scaleRatio);
    popup.text.alpha = 1;
    popup.text.visible = true;
    this.activeDamagePopups.push(popup);
  }

  private spawnFrozenCorpse(snap: CorpseFreezeSnapshot): void {
    if (this.frozenCorpsePool === null) {
      return;
    }
    if (this.frozenCorpsePool.activeCount >= MAX_FROZEN_CORPSES) {
      const oldest = this.activeFrozenCorpses.shift();
      if (oldest !== undefined) {
        this.frozenCorpsePool.release(oldest);
      }
    }

    const corpse = this.frozenCorpsePool.acquire();
    const archCfg =
      snap.archetype !== null ? ENEMY_ARCHETYPES[snap.archetype] : null;
    const primary = archCfg?.primaryColor ?? PALETTE.ENEMY_PRIMARY;
    const accent = archCfg?.accentColor ?? PALETTE.ENEMY_ACCENT;
    const s = snap.scale;

    const torsoW = TORSO_WIDTH_M * s * PIXELS_PER_METER;
    const torsoH = TORSO_HEIGHT_M * s * PIXELS_PER_METER;
    const headD = HEAD_RADIUS_M * 2 * s * PIXELS_PER_METER;
    const armW = ARM_WIDTH_M * s * PIXELS_PER_METER;
    const armH = ARM_HEIGHT_M * s * PIXELS_PER_METER;
    const legW = LEG_WIDTH_M * s * PIXELS_PER_METER;
    const legH = LEG_HEIGHT_M * s * PIXELS_PER_METER;

    corpse.torso.position.set(
      snap.torsoX * PIXELS_PER_METER,
      (ARENA_HEIGHT_M - snap.torsoY) * PIXELS_PER_METER,
    );
    corpse.torso.rotation = -snap.torsoAngle;
    corpse.torso.width = torsoW;
    corpse.torso.height = torsoH;
    corpse.torso.tint = primary;

    corpse.head.position.set(
      snap.headX * PIXELS_PER_METER,
      (ARENA_HEIGHT_M - snap.headY) * PIXELS_PER_METER,
    );
    corpse.head.rotation = -snap.headAngle;
    corpse.head.width = headD;
    corpse.head.height = headD;
    corpse.head.tint = primary;

    corpse.leftArm.position.set(
      snap.leftArmX * PIXELS_PER_METER,
      (ARENA_HEIGHT_M - snap.leftArmY) * PIXELS_PER_METER,
    );
    corpse.leftArm.rotation = -snap.leftArmAngle;
    corpse.leftArm.width = armW;
    corpse.leftArm.height = armH;
    corpse.leftArm.tint = primary;

    corpse.rightArm.position.set(
      snap.rightArmX * PIXELS_PER_METER,
      (ARENA_HEIGHT_M - snap.rightArmY) * PIXELS_PER_METER,
    );
    corpse.rightArm.rotation = -snap.rightArmAngle;
    corpse.rightArm.width = armW;
    corpse.rightArm.height = armH;
    corpse.rightArm.tint = primary;

    corpse.leftLeg.position.set(
      snap.leftLegX * PIXELS_PER_METER,
      (ARENA_HEIGHT_M - snap.leftLegY) * PIXELS_PER_METER,
    );
    corpse.leftLeg.rotation = -snap.leftLegAngle;
    corpse.leftLeg.width = legW;
    corpse.leftLeg.height = legH;
    corpse.leftLeg.tint = accent;

    corpse.rightLeg.position.set(
      snap.rightLegX * PIXELS_PER_METER,
      (ARENA_HEIGHT_M - snap.rightLegY) * PIXELS_PER_METER,
    );
    corpse.rightLeg.rotation = -snap.rightLegAngle;
    corpse.rightLeg.width = legW;
    corpse.rightLeg.height = legH;
    corpse.rightLeg.tint = accent;

    corpse.maxLifeSec = CORPSE_FADE_DURATION_SEC;
    corpse.lifeSec = CORPSE_FADE_DURATION_SEC;
    corpse.container.alpha = CORPSE_FADE_ALPHA_START;
    corpse.container.visible = true;
    this.activeFrozenCorpses.push(corpse);
  }

  private emitWave10StressVfx(physics: PhysicsWorld, dtSec: number): void {
    this.stressVfxTimerSec += dtSec;
    if (this.stressVfxTimerSec < STRESS_VFX_INTERVAL_SEC) {
      return;
    }
    this.stressVfxTimerSec = 0;

    if (
      this.particlePool === null ||
      this.particlePool.activeCount >= MAX_VFX_PARTICLES - 24
    ) {
      return;
    }

    const total = physics.allFighters.length;
    if (total <= 1) {
      return;
    }

    let target: RagdollFighter | null = null;
    for (let attempt = 0; attempt < total; attempt++) {
      const idx = (this.stressEnemyCursor + attempt) % total;
      const candidate = physics.allFighters[idx];
      if (!candidate.isPlayer && !candidate.dead && !candidate.destroyed) {
        target = candidate;
        this.stressEnemyCursor = (idx + 1) % total;
        break;
      }
    }

    if (target === null) {
      return;
    }

    const pos = target.bodies.torso.getPosition();
    this.spawnBurstVfx(
      pos.x,
      pos.y,
      0.85,
      PALETTE.SPARK_COLOR,
      PALETTE.SMOKE_COLOR,
      false,
    );
    this.spawnArmorShards(pos.x, pos.y, 3, 0.85);
    this.spawnDamagePopup(
      pos.x,
      pos.y + 0.6,
      18,
      this.stressEnemyCursor % 3 === 0,
      false,
    );
  }

  private updateShakeAndParticles(dtSec: number): void {
    if (this.shakeIntensityPx > 0.05) {
      const shakeX = (Math.random() * 2 - 1) * this.shakeIntensityPx;
      const shakeY = (Math.random() * 2 - 1) * this.shakeIntensityPx;
      this.worldContainer.position.set(shakeX, shakeY);
      this.shakeIntensityPx *= Math.exp(-SHAKE_DECAY_PER_SEC * dtSec);
    } else if (
      this.shakeIntensityPx !== 0 ||
      this.worldContainer.position.x !== 0 ||
      this.worldContainer.position.y !== 0
    ) {
      this.shakeIntensityPx = 0;
      this.worldContainer.position.set(0, 0);
    }

    if (this.particlePool === null || this.activeParticles.length === 0) {
      return;
    }

    const gravityPx = 420 * this.scaleRatio;
    let i = 0;
    while (i < this.activeParticles.length) {
      const p = this.activeParticles[i];
      p.lifeSec -= dtSec;
      if (p.lifeSec <= 0 || this.isOffScreen(p.sprite.x, p.sprite.y)) {
        const lastIdx = this.activeParticles.length - 1;
        if (i !== lastIdx) {
          this.activeParticles[i] = this.activeParticles[lastIdx];
        }
        this.activeParticles.pop();
        this.particlePool.release(p);
        continue;
      }

      p.vy += gravityPx * p.gravityScale * dtSec;
      p.sprite.x += p.vx * dtSec;
      p.sprite.y += p.vy * dtSec;

      const t = 1 - p.lifeSec / p.maxLifeSec;
      const scale = p.startScale + (p.endScale - p.startScale) * t;
      if (p.kind === 'spark') {
        p.sprite.scaleX = scale * 1.35;
        p.sprite.scaleY = scale * 0.75;
        p.sprite.rotation = Math.atan2(p.vy, p.vx);
        p.sprite.alpha = p.startAlpha * (1 - t);
      } else if (p.kind === 'shard') {
        p.sprite.scaleX = scale;
        p.sprite.scaleY = scale;
        p.sprite.rotation += p.angularVelocity * dtSec;
        p.sprite.alpha = t < 0.7 ? 1 : (1 - t) / 0.3;
      } else {
        p.sprite.scaleX = scale;
        p.sprite.scaleY = scale;
        p.sprite.rotation += p.angularVelocity * dtSec;
        p.sprite.alpha = p.startAlpha * (1 - t);
      }

      i += 1;
    }
  }

  private updateDebris(dtSec: number): void {
    if (this.debrisPool === null || this.activeDebris.length === 0) {
      return;
    }

    const gravityPx = 420 * this.scaleRatio;
    let i = 0;
    while (i < this.activeDebris.length) {
      const d = this.activeDebris[i];
      d.lifeSec -= dtSec;
      if (d.lifeSec <= 0 || this.isOffScreen(d.sprite.x, d.sprite.y)) {
        const lastIdx = this.activeDebris.length - 1;
        if (i !== lastIdx) {
          this.activeDebris[i] = this.activeDebris[lastIdx];
        }
        this.activeDebris.pop();
        this.debrisPool.release(d);
        continue;
      }

      d.vy += gravityPx * d.gravityScale * dtSec;
      d.sprite.x += d.vx * dtSec;
      d.sprite.y += d.vy * dtSec;
      d.sprite.rotation += d.angularVelocity * dtSec;

      const t = 1 - d.lifeSec / d.maxLifeSec;
      d.sprite.alpha = t < 0.65 ? 1 : (1 - t) / 0.35;
      i += 1;
    }
  }

  private updateDamagePopups(dtSec: number): void {
    if (this.damagePopupPool === null || this.activeDamagePopups.length === 0) {
      return;
    }

    let i = 0;
    while (i < this.activeDamagePopups.length) {
      const popup = this.activeDamagePopups[i];
      popup.lifeSec -= dtSec;
      if (popup.lifeSec <= 0 || this.isOffScreen(popup.text.x, popup.text.y)) {
        this.activeDamagePopups.splice(i, 1);
        this.damagePopupPool.release(popup);
        continue;
      }

      popup.text.x += popup.vx * dtSec;
      popup.text.y += popup.vy * dtSec;
      popup.vy *= Math.exp(-3.2 * dtSec);

      const t = 1 - popup.lifeSec / popup.maxLifeSec;
      const scaleT = t < 0.2 ? t / 0.2 : 1;
      const currentScale =
        (popup.popScale + (1 - popup.popScale) * scaleT) * this.scaleRatio;
      popup.text.scale.set(currentScale);
      popup.text.alpha = t < 0.55 ? 1 : (1 - t) / 0.45;
      i += 1;
    }
  }

  private updateFrozenCorpses(dtSec: number): void {
    if (
      this.frozenCorpsePool === null ||
      this.activeFrozenCorpses.length === 0
    ) {
      return;
    }

    let i = 0;
    while (i < this.activeFrozenCorpses.length) {
      const c = this.activeFrozenCorpses[i];
      c.lifeSec -= dtSec;
      const screenX = this.offsetX + c.torso.x * this.scaleRatio;
      const screenY = this.offsetY + c.torso.y * this.scaleRatio;
      if (c.lifeSec <= 0 || this.isOffScreen(screenX, screenY)) {
        this.activeFrozenCorpses.splice(i, 1);
        this.frozenCorpsePool.release(c);
        continue;
      }

      const ratio = clamp(c.lifeSec / c.maxLifeSec, 0, 1);
      c.container.alpha = CORPSE_FADE_ALPHA_START * ratio;
      i += 1;
    }
  }

  private buildTouchJoystick(): void {
    this.joystickRing
      .circle(0, 0, TOUCH_JOYSTICK_RADIUS_PX)
      .fill({ color: PALETTE.ARENA_SURFACE, alpha: 0.3 })
      .stroke({ color: PALETTE.PLAYER_OUTLINE, width: 2, alpha: 0.5 });
    this.joystickRing.visible = false;

    this.joystickKnob
      .circle(0, 0, TOUCH_JOYSTICK_KNOB_RADIUS_PX)
      .fill({ color: PALETTE.PLAYER_PRIMARY, alpha: 0.72 })
      .stroke({ color: PALETTE.PLAYER_OUTLINE, width: 2, alpha: 0.9 });
    this.joystickKnob.visible = false;
  }

  private buildTouchButtons(): void {
    const r = this.touchButtonRadiusPx;
    const style = new TextStyle({
      fontFamily: FONT_BODY,
      fontSize: 13,
      fontWeight: '700',
      fill: PALETTE.PLAYER_OUTLINE,
    });
    const addContent = (container: Container, label: string, accent: number): void => {
      const bg = new Graphics()
        .circle(0, 0, r)
        .fill({ color: PALETTE.ARENA_SURFACE, alpha: 0.55 })
        .stroke({ color: accent, width: 3, alpha: 0.95 });
      const text = new Text({ text: label, style });
      text.anchor.set(0.5, 0.5);
      container.addChild(bg);
      container.addChild(text);
      container.hitArea = new Rectangle(-r, -r, r * 2, r * 2);
      container.eventMode = 'static';
      container.cursor = 'pointer';
    };

    addContent(this.touchAttackButton, STRINGS.TOUCH_SWING, PALETTE.PLAYER_PRIMARY);
    addContent(this.touchJumpButton, STRINGS.TOUCH_JUMP, PALETTE.PLAYER_ACCENT);

    this.touchAttackButton.on('pointerdown', () => {
      this.handleFirstGesture();
      this.inputManager?.queueTouchSwing();
    });
    this.touchJumpButton.on('pointerdown', () => {
      this.handleFirstGesture();
      this.inputManager?.queueTouchJump();
    });

    this.touchButtonsContainer.addChild(this.touchAttackButton);
    this.touchButtonsContainer.addChild(this.touchJumpButton);
    this.touchButtonsContainer.visible = false;
  }

  private updateTouchOverlay(input: Readonly<InputState>): void {
    const im = this.inputManager;
    if (im !== null && input.isTouchActive && im.touchJoystickActive) {
      const ox = im.touchJoystickOriginX;
      const oy = im.touchJoystickOriginY;
      const dx = im.touchJoystickCurrentX - ox;
      const dy = im.touchJoystickCurrentY - oy;
      const dist = Math.hypot(dx, dy);
      const clampedDist =
        dist > TOUCH_JOYSTICK_RADIUS_PX ? TOUCH_JOYSTICK_RADIUS_PX : dist;
      const kx = dist > 0.001 ? ox + (dx / dist) * clampedDist : ox;
      const ky = dist > 0.001 ? oy + (dy / dist) * clampedDist : oy;

      this.joystickRing.position.set(ox, oy);
      this.joystickRing.visible = true;
      this.joystickKnob.position.set(kx, ky);
      this.joystickKnob.visible = true;
    } else if (this.joystickRing.visible || this.joystickKnob.visible) {
      this.joystickRing.visible = false;
      this.joystickKnob.visible = false;
    }

    const showButtons =
      (this.touchDeviceSupported || this.lastDisplayedTouch) &&
      this.isCombatMode &&
      !this.hasSecondPlayer &&
      this.combatHudContainer.visible &&
      !this.overlayContainer.visible &&
      !this._draftModal.isVisible();
    if (this.touchButtonsContainer.visible !== showButtons) {
      this.touchButtonsContainer.visible = showButtons;
    }
  }

  private updateHudThrottled(
    nowMs: number,
    physics: PhysicsWorld,
    input: Readonly<InputState>,
    fps: number,
    combatState?: CombatSceneRenderState,
  ): void {
    // Immediate bar/overlay updates when combat state changes even between text throttles
    if (this.isCombatMode) {
      const hp = physics.player.hp;
      const maxHp = physics.player.maxHp > 0 ? physics.player.maxHp : 1;
      const hpRatio = clamp(hp / maxHp, 0, 1);
      if (this.hpBarFill.scale.x !== hpRatio) {
        this.hpBarFill.scale.x = hpRatio;
      }

      const hudDt =
        this.lastHudFrameMs > 0
          ? Math.min(0.1, (nowMs - this.lastHudFrameMs) / 1000)
          : 1 / 60;
      this.lastHudFrameMs = nowMs;
      if (this.displayedHpTrailRatio < hpRatio) {
        this.displayedHpTrailRatio = hpRatio;
      } else if (this.displayedHpTrailRatio > hpRatio) {
        this.displayedHpTrailRatio = Math.max(
          hpRatio,
          this.displayedHpTrailRatio - hudDt * 0.85,
        );
      }
      if (this.hpBarTrail.scale.x !== this.displayedHpTrailRatio) {
        this.hpBarTrail.scale.x = this.displayedHpTrailRatio;
      }

      if (combatState !== undefined) {
        const goldNow = combatState.runGold ?? 0;
        if (this.lastSeenGold >= 0 && goldNow > this.lastSeenGold) {
          this.goldPopSec = 0.3;
        }
        this.lastSeenGold = goldNow;
      }
      if (this.goldPopSec > 0) {
        this.goldPopSec = Math.max(0, this.goldPopSec - hudDt);
        const popT = 1 - this.goldPopSec / 0.3;
        this.goldText.scale.set(1 + 0.2 * Math.sin(Math.PI * popT));
      } else if (this.goldText.scale.x !== 1) {
        this.goldText.scale.set(1);
      }

      // Rift wave banner fade/slide. Cheap scalar math only.
      if (this.waveBannerSec > 0) {
        this.waveBannerSec = Math.max(0, this.waveBannerSec - hudDt);
        const bannerT = 1 - this.waveBannerSec / 2.8;
        const fadeIn = Math.min(1, bannerT / 0.12);
        const fadeOut = Math.min(1, this.waveBannerSec / 0.45);
        this.waveBannerContainer.alpha = Math.min(fadeIn, fadeOut);
        this.waveBannerContainer.y = this.waveBannerBaseY - 12 * (1 - fadeIn);
        if (this.waveBannerSec <= 0) {
          this.waveBannerContainer.visible = false;
        }
      }

      if (this.hasSecondPlayer && combatState !== undefined) {
        const p2MaxHp =
          combatState.player2MaxHp !== undefined && combatState.player2MaxHp > 0
            ? combatState.player2MaxHp
            : 1;
        const p2Hp = combatState.player2Hp ?? 0;
        const p2Ratio = clamp(p2Hp / p2MaxHp, 0, 1);
        if (this.p2HpBarFill.scale.x !== p2Ratio) {
          this.p2HpBarFill.scale.x = p2Ratio;
        }
      }

      this.duelScoreText.visible = this.isVersusMode;

      if (combatState !== undefined) {
        if (combatState.runState === 'playing' && !this.onboardingShown) {
          this.onboardingShown = true;
          this.onboardingHideAtMs = nowMs + 4500;
          this.onboardingText.visible = true;
        }
        const tookAction =
          input.moveX !== 0 || input.jumpPressed || input.swingTriggered;
        if (
          this.onboardingText.visible &&
          (tookAction ||
            nowMs >= this.onboardingHideAtMs ||
            combatState.runState === 'gameover' ||
            combatState.runState === 'victory')
        ) {
          this.onboardingText.visible = false;
        }
        if (combatState.runState === 'drafting') {
          this.onboardingText.visible = false;
        }
      }

      if (combatState !== undefined) {
        const boss = combatState.activeBoss;
        if (boss !== null && boss.maxHp > 0) {
          this.bossHudContainer.visible = true;
          this.bossBarFill.scale.x = clamp(boss.hp / boss.maxHp, 0, 1);
          const bossKey = boss.archetype;
          if (bossKey !== this.lastDisplayedBossKey) {
            this.lastDisplayedBossKey = bossKey;
            this.tryPlaySfx('boss_spawn', 900);
            this.bossNameText.text =
              boss.archetype === 'boss_dragon'
                ? STRINGS.BOSS_DRAGON
                : STRINGS.BOSS_GOLEM;
          }
        } else if (this.bossHudContainer.visible) {
          this.bossHudContainer.visible = false;
          this.lastDisplayedBossKey = '';
        }

        if (
          combatState.runState === 'victory' ||
          combatState.runState === 'gameover'
        ) {
          this.overlayContainer.visible = true;
          // Shop only exists for solo roguelite runs; settings stays reachable
          // everywhere (including versus) for accessibility.
          this.shopButtonContainer.visible =
            this.isCombatMode && !this.isVersusMode && !this.isWave10Stress;
          this.waveClearBannerText.visible = false;
        } else {
          this.overlayContainer.visible = false;
          this.waveClearBannerText.visible =
            combatState.runState === 'wave_clear';
        }
      }
    }

    if (this.audioPromptText !== undefined) {
      this.audioPromptText.visible = !(
        this.audioController?.isUnlocked ?? this.audioUnlocked
      );
    }

    const muted = this.audioController?.isMuted ?? false;
    if (muted !== this.lastDisplayedMuted) {
      this.updateMuteButtonLabel(muted);
    }

    if (nowMs - this.lastHudUpdateMs < HUD_UPDATE_INTERVAL_MS) {
      return;
    }
    this.lastHudUpdateMs = nowMs;

    const intFps = Math.round(fps);
    if (intFps !== this.lastDisplayedFps) {
      this.lastDisplayedFps = intFps;
      this.fpsText.text = `${STRINGS.HUD_FPS}: ${intFps}`;
    }

    if (!this.touchDeviceSupported && input.isTouchActive !== this.lastDisplayedTouch) {
      this.lastDisplayedTouch = input.isTouchActive;
      this.controlsText.text = input.isTouchActive
        ? STRINGS.CONTROLS_HINT_MOBILE
        : this.isCombatMode
          ? this.hasSecondPlayer
            ? STRINGS.CONTROLS_HINT_TWO_PLAYER
            : STRINGS.CONTROLS_HINT_COMBAT_DESKTOP
          : STRINGS.CONTROLS_HINT_DESKTOP;
      this.layoutMuteButton(16, 12);
      this.layoutCombatHud(16, 12);
      this.fitLeftHudTextsToMuteBoundary(16);
      this.layoutBottomHudTexts();
    }

    if (!this.isCombatMode) {
      let knockTotal = 0;
      for (let i = 0; i < physics.dummies.length; i++) {
        knockTotal += physics.dummies[i].knockCount;
      }
      if (knockTotal !== this.lastDisplayedKnocks) {
        this.lastDisplayedKnocks = knockTotal;
        const modeLabel = physics.isStressMode
          ? STRINGS.HUD_STRESS_MODE
          : STRINGS.HUD_WAVE;
        this.statusText.text = `${modeLabel}  |  ${STRINGS.HUD_DUMMIES_KNOCKED}: ${knockTotal}`;
        this.fitLeftHudTextsToMuteBoundary(16);
      }
      return;
    }

    // Combat HUD text updates
    const hp = physics.player.hp;
    const maxHp = physics.player.maxHp;
    if (hp !== this.lastDisplayedHp || maxHp !== this.lastDisplayedMaxHp) {
      this.lastDisplayedHp = hp;
      this.lastDisplayedMaxHp = maxHp;
      this.hpText.text = `${STRINGS.HUD_HP_LABEL} ${hp} / ${maxHp}`;
    }

    if (combatState === undefined) {
      return;
    }

    const runGold = combatState.runGold ?? 0;
    this.goldText.visible = !combatState.isVersus;
    if (runGold !== this.lastDisplayedGold) {
      this.lastDisplayedGold = runGold;
      this.goldText.text = `${STRINGS.HUD_GOLD_PREFIX} ${runGold}`;
    }

    const isStressWave10 = Boolean(
      this.isWave10Stress || combatState.isWave10Stress,
    );
    if (
      combatState.wave !== this.lastDisplayedWave ||
      combatState.enemiesRemaining !== this.lastDisplayedEnemiesLeft
    ) {
      const waveChanged = combatState.wave !== this.lastDisplayedWave;
      this.lastDisplayedWave = combatState.wave;
      this.lastDisplayedEnemiesLeft = combatState.enemiesRemaining;
      this.waveStatusText.text = combatState.isVersus
        ? `${STRINGS.DUEL_ROUND_PREFIX}${combatState.duelRound ?? 1}`
        : isStressWave10
          ? `${STRINGS.HUD_STRESS_WAVE10_MODE}  |  ${STRINGS.HUD_ENEMIES_LEFT} ${combatState.enemiesRemaining}`
          : `${STRINGS.HUD_WAVE_PREFIX}${combatState.wave} / ${combatState.totalWaves}  |  ${STRINGS.HUD_ENEMIES_LEFT} ${combatState.enemiesRemaining}`;
      this.fitLeftHudTextsToMuteBoundary(16);

      if (
        waveChanged &&
        !combatState.isVersus &&
        !isStressWave10 &&
        combatState.runState === 'playing'
      ) {
        this.showRiftWaveBanner(combatState.wave, combatState.totalWaves);
        this.tryPlaySfx('wave_start', 600);
      }
    }

    if (combatState.activeWeaponId !== this.lastDisplayedHudWeapon) {
      this.applyWeaponHudImmediate(combatState.activeWeaponId);
    }

    if (
      combatState.runState !== this.lastDisplayedRunState ||
      combatState.totalKilled !== this.lastDisplayedTotalKilled
    ) {
      const previousRunState = this.lastDisplayedRunState;
      this.lastDisplayedRunState = combatState.runState;
      this.lastDisplayedTotalKilled = combatState.totalKilled;

      if (
        combatState.runState === 'drafting' &&
        previousRunState !== 'drafting'
      ) {
        this.tryPlaySfx('draft_open', 400);
      } else if (
        previousRunState === 'drafting' &&
        combatState.runState === 'playing'
      ) {
        this.tryPlaySfx('draft_pick', 200);
      } else if (
        combatState.runState === 'victory' &&
        previousRunState !== 'victory'
      ) {
        this.tryPlaySfx('victory', 1500);
      } else if (
        combatState.runState === 'gameover' &&
        previousRunState !== 'gameover'
      ) {
        this.tryPlaySfx('game_over', 1500);
      }

      if (
        combatState.runState === 'victory' ||
        combatState.runState === 'gameover'
      ) {
        const isVictory = combatState.runState === 'victory';
        this.overlayTitleText.text = isVictory
          ? STRINGS.OVERLAY_VICTORY_TITLE
          : STRINGS.OVERLAY_GAME_OVER_TITLE;
        this.overlayTitleText.style.fill = isVictory
          ? PALETTE.PLAYER_ACCENT
          : PALETTE.ENEMY_PRIMARY;
        const bankedGold = combatState.runGoldEarned ?? 0;
        const goldLine =
          bankedGold > 0
            ? `\n${STRINGS.OVERLAY_RUN_GOLD}: ${bankedGold}`
            : '';
        this.overlayStatsText.text = `${STRINGS.OVERLAY_WAVE_REACHED}: ${combatState.wave} / ${combatState.totalWaves}\n${STRINGS.OVERLAY_DEFEATED}: ${combatState.totalKilled}${goldLine}`;
      }
    }

    if (this.hasSecondPlayer) {
      const p2Hp = combatState.player2Hp ?? 0;
      const p2MaxHp = combatState.player2MaxHp ?? 1;
      if (
        p2Hp !== this.lastDisplayedP2Hp ||
        p2MaxHp !== this.lastDisplayedP2MaxHp
      ) {
        this.lastDisplayedP2Hp = p2Hp;
        this.lastDisplayedP2MaxHp = p2MaxHp;
        this.p2HpText.text = `${STRINGS.DUEL_P2} ${p2Hp} / ${p2MaxHp}`;
      }
    }

    if (combatState.isVersus) {
      const p1Wins = combatState.duelP1Wins ?? 0;
      const p2Wins = combatState.duelP2Wins ?? 0;
      const phase = combatState.duelPhase ?? 'fight';
      const roundWinner = combatState.duelRoundWinner ?? 0;
      const matchWinner = combatState.duelMatchWinner ?? 0;
      const duelKey = `${p1Wins}:${p2Wins}:${phase}:${roundWinner}:${matchWinner}:${combatState.duelRound ?? 1}`;
      if (duelKey !== this.lastDisplayedDuelKey) {
        this.lastDisplayedDuelKey = duelKey;
        this.duelScoreText.text = `${STRINGS.DUEL_P1} ${p1Wins} - ${p2Wins} ${STRINGS.DUEL_P2}`;
        this.duelScoreText.style.fill =
          p2Wins > p1Wins ? PALETTE.PLAYER2_PRIMARY : PALETTE.PLAYER_PRIMARY;

        if (phase === 'match_over') {
          this.duelBannerText.visible = true;
          this.duelBannerText.text =
            matchWinner === 2
              ? `${STRINGS.DUEL_P2}${STRINGS.DUEL_WINS_MATCH}`
              : `${STRINGS.DUEL_P1}${STRINGS.DUEL_WINS_MATCH}`;
          this.duelBannerText.style.fill =
            matchWinner === 2
              ? PALETTE.PLAYER2_PRIMARY
              : PALETTE.PLAYER_PRIMARY;
        } else if (phase === 'round_end') {
          this.duelBannerText.visible = true;
          this.duelBannerText.text =
            roundWinner === 0
              ? STRINGS.DUEL_DRAW_ROUND
              : roundWinner === 2
                ? `${STRINGS.DUEL_P2}${STRINGS.DUEL_WINS_ROUND}`
                : `${STRINGS.DUEL_P1}${STRINGS.DUEL_WINS_ROUND}`;
          this.duelBannerText.style.fill =
            roundWinner === 2
              ? PALETTE.PLAYER2_PRIMARY
              : roundWinner === 1
                ? PALETTE.PLAYER_PRIMARY
                : PALETTE.PLAYER_OUTLINE;
        } else {
          this.duelBannerText.visible = false;
          this.duelBannerText.text = '';
        }
      }
    } else {
      this.duelBannerText.visible = false;
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.inputManager?.setUiHitTest(null);
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this.handleResize);
      window.visualViewport?.removeEventListener('resize', this.handleResize);
      window.removeEventListener('pointerdown', this.handleFirstGesture);
      window.removeEventListener('keydown', this.handleFirstGesture);
      window.removeEventListener('keydown', this.handleMuteKeyDown);
    }

    for (let i = this.fighterVisuals.length - 1; i >= 0; i--) {
      this.destroyFighterVisualAt(i);
    }

    this.activeParticles.length = 0;
    this.particlePool?.releaseAll();

    this.activeVfxAnims.length = 0;
    this.vfxAnimPool?.releaseAll();
    for (const frames of this.vfxFramesBySheet.values()) {
      for (let i = 0; i < frames.length; i++) {
        frames[i].destroy(false);
      }
    }
    this.vfxFramesBySheet.clear();

    this.activeDebris.length = 0;
    this.debrisPool?.releaseAll();

    this.activeDamagePopups.length = 0;
    this.damagePopupPool?.releaseAll();

    this.activeFrozenCorpses.length = 0;
    this.frozenCorpsePool?.releaseAll();

    this._draftModal.destroy();

    this.sparkTexture?.destroy(false);
    this.sparkTexture = null;
    this.smokeTexture?.destroy(false);
    this.smokeTexture = null;
    this.shardTexture?.destroy(false);
    this.shardTexture = null;
    this.vfxAtlasTexture?.destroy(true);
    this.vfxAtlasTexture = null;

    this.debrisTexture?.destroy(true);
    this.debrisTexture = null;

    this.corpseBoxTexture?.destroy(true);
    this.corpseBoxTexture = null;
    this.corpseCircleTexture?.destroy(true);
    this.corpseCircleTexture = null;

    this.weaponTextures.clear();
    this.propTextures.clear();
    this.uiTextures.clear();
    this.platformSprites.length = 0;
    this.spikePitSprite = null;
    this.overlayNineSlice = null;
    this.restartBtnNineSlice = null;
    this.shopBtnNineSlice = null;
    this.settingsBtnNineSlice = null;
    this.arenaBgTexture = null;
    this.arenaBgSprite = null;

    if (this.initialized) {
      this.app.destroy(true, { children: true });
      this.initialized = false;
    }
  }
}
