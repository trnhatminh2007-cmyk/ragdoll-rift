import {
  Application,
  Container,
  Graphics,
  Particle,
  ParticleContainer,
  Rectangle,
  Sprite,
  Text,
  TextStyle,
  Texture,
} from 'pixi.js';
import type { AudioController } from '../audio/AudioManager';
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

const HUD_UPDATE_INTERVAL_MS = 100;
const SHAKE_DECAY_PER_SEC = 14;
const MAX_SHAKE_PX = 18;
const TOUCH_JOYSTICK_RADIUS_PX = 60;
const TOUCH_JOYSTICK_KNOB_RADIUS_PX = 22;
const POPUP_NORMAL_LIFE_SEC = 0.55;
const POPUP_CRIT_LIFE_SEC = 0.75;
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
  weapon: Graphics | null;
  overheadMarker: Graphics | null;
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
  apple: Graphics;
  bomb: Graphics;
}

interface WeaponPillVisual {
  slot: 1 | 2 | 3;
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

function getWeaponDisplayName(weaponId: WeaponId): string {
  switch (weaponId) {
    case 'knight_sword':
      return STRINGS.WEAPON_KNIGHT_SWORD;
    case 'war_hammer':
      return STRINGS.WEAPON_WAR_HAMMER;
    case 'long_spear':
      return STRINGS.WEAPON_LONG_SPEAR;
  }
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
  private readonly lightningArcVisuals: LightningArcVisualSlot[] = [];
  private lightningArcCursor = 0;
  private readonly shockwaveRingVisuals: ShockwaveRingSlot[] = [];
  private shockwaveRingCursor = 0;
  private readonly shieldRingGraphic = new Graphics();
  private readonly stunStarsContainer = new Container();
  private readonly stunStarItems: Graphics[] = [];
  private vfxElapsedSec = 0;

  private readonly arenaGraphics = new Graphics();
  private readonly spikePitGraphics = new Graphics();
  private readonly bouncePadGraphics: Graphics[] = [];
  private readonly bouncePadFlashSec: number[] = [0, 0];
  private readonly barrelGraphics: Graphics[] = [];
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

  private popupNormalStyle!: TextStyle;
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
  private hpBarWidthPx = 220;
  private hpText!: Text;
  private waveStatusText!: Text;
  private weaponLabelText!: Text;
  private readonly weaponPills: WeaponPillVisual[] = [];
  private readonly weaponPillHitRects: HitRect[] = [
    { x: 0, y: 0, width: 0, height: 0 },
    { x: 0, y: 0, width: 0, height: 0 },
    { x: 0, y: 0, width: 0, height: 0 },
  ];

  private readonly bossHudContainer = new Container();
  private bossNameText!: Text;
  private bossBarBg!: Graphics;
  private bossBarFill!: Graphics;
  private bossBarWidthPx = 280;
  private waveClearBannerText!: Text;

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
  private overlayTitleText!: Text;
  private overlayStatsText!: Text;
  private overlayHintText!: Text;
  private restartButtonContainer!: Container;
  private restartButtonBg!: Graphics;
  private restartButtonText!: Text;
  private readonly restartButtonHitRect: HitRect = {
    x: 0,
    y: 0,
    width: 0,
    height: 0,
  };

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

    this.buildArenaGraphics();
    this.arenaLayer.addChild(this.arenaGraphics);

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
      const r = this.restartButtonHitRect;
      if (
        localX >= r.x &&
        localX <= r.x + r.width &&
        localY >= r.y &&
        localY <= r.y + r.height
      ) {
        return true;
      }
    }

    return false;
  }

  private buildArenaGraphics(): void {
    const wPx = ARENA_WIDTH_M * PIXELS_PER_METER;
    const hPx = ARENA_HEIGHT_M * PIXELS_PER_METER;
    const wallPx = WALL_THICKNESS_M * PIXELS_PER_METER;

    this.arenaGraphics.clear();
    this.arenaGraphics.rect(0, 0, wPx, hPx).fill(PALETTE.ARENA_SURFACE);

    const gridStepPx = 2 * PIXELS_PER_METER;
    for (let x = gridStepPx; x < wPx; x += gridStepPx) {
      this.arenaGraphics
        .moveTo(x, wallPx)
        .lineTo(x, hPx - wallPx)
        .stroke({ color: PALETTE.ARENA_BORDER, width: 1, alpha: 0.28 });
    }
    for (let y = gridStepPx; y < hPx; y += gridStepPx) {
      this.arenaGraphics
        .moveTo(wallPx, y)
        .lineTo(wPx - wallPx, y)
        .stroke({ color: PALETTE.ARENA_BORDER, width: 1, alpha: 0.28 });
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

    for (let i = 0; i < ARENA_PLATFORMS.length; i++) {
      const p = ARENA_PLATFORMS[i];
      const platX = (p.centerX - p.width * 0.5) * PIXELS_PER_METER;
      const platY =
        (ARENA_HEIGHT_M - (p.centerY + p.height * 0.5)) * PIXELS_PER_METER;
      const platW = p.width * PIXELS_PER_METER;
      const platH = p.height * PIXELS_PER_METER;

      this.arenaGraphics
        .rect(platX, platY, platW, platH)
        .fill(PALETTE.ARENA_BORDER)
        .stroke({ color: 0x60708f, width: 2 });
      this.arenaGraphics
        .rect(platX + 1, platY + 1, platW - 2, 3)
        .fill(0x8fa3bf);
    }
  }

  private buildCombatHazardVisuals(): void {
    // 1. Center Spike Pit (geometric metallic spikes + amber caution floor, zero red)
    const pitW = SPIKE_PIT_DEF.width * PIXELS_PER_METER;
    const pitH = SPIKE_PIT_DEF.height * PIXELS_PER_METER;
    const pitLeft = (SPIKE_PIT_DEF.centerX - SPIKE_PIT_DEF.width * 0.5) * PIXELS_PER_METER;
    const pitTop =
      (ARENA_HEIGHT_M - (SPIKE_PIT_DEF.centerY + SPIKE_PIT_DEF.height * 0.5)) *
      PIXELS_PER_METER;

    this.spikePitGraphics.clear();
    this.spikePitGraphics
      .rect(pitLeft, pitTop + pitH * 0.45, pitW, pitH * 0.55)
      .fill(HAZARD_PALETTE.SPIKE_PIT_BASE)
      .stroke({ color: HAZARD_PALETTE.SPIKE_PIT_CAUTION, width: 2 });

    // Caution stripes along pit base
    const stripeW = 14;
    for (let sx = pitLeft + 4; sx < pitLeft + pitW - 10; sx += stripeW * 2) {
      this.spikePitGraphics
        .rect(sx, pitTop + pitH * 0.68, Math.min(stripeW, pitLeft + pitW - sx - 2), 5)
        .fill(HAZARD_PALETTE.SPIKE_PIT_CAUTION);
    }

    // Geometric spikes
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

    // 2. Flanking Bounce Pads
    for (let i = 0; i < BOUNCE_PAD_DEFS.length; i++) {
      const pad = BOUNCE_PAD_DEFS[i];
      const padW = pad.width * PIXELS_PER_METER;
      const padH = pad.height * PIXELS_PER_METER;
      const g = new Graphics()
        .roundRect(-padW * 0.5, -padH * 0.5, padW, padH, 4)
        .fill(HAZARD_PALETTE.BOUNCE_PAD_PRIMARY)
        .stroke({ color: HAZARD_PALETTE.BOUNCE_PAD_ACCENT, width: 2 })
        .rect(-padW * 0.42, -padH * 0.5, padW * 0.84, 4)
        .fill(HAZARD_PALETTE.BOUNCE_PAD_ACCENT);

      g.position.set(
        pad.centerX * PIXELS_PER_METER,
        (ARENA_HEIGHT_M - pad.centerY) * PIXELS_PER_METER,
      );
      this.bouncePadGraphics.push(g);
      this.hazardLayer.addChild(g);
    }

    // 3. Explosive Barrels (amber/purple PEGI 12 hazard barrels)
    for (let i = 0; i < EXPLOSIVE_BARREL_DEFS.length; i++) {
      const def = EXPLOSIVE_BARREL_DEFS[i];
      const bW = def.width * PIXELS_PER_METER;
      const bH = def.height * PIXELS_PER_METER;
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

      g.position.set(
        def.centerX * PIXELS_PER_METER,
        (ARENA_HEIGHT_M - def.centerY) * PIXELS_PER_METER,
      );
      this.barrelGraphics.push(g);
      this.hazardLayer.addChild(g);
    }
  }

  private buildSupplyDropVisuals(): void {
    for (let i = 0; i < MAX_ACTIVE_SUPPLY_DROPS; i++) {
      const container = new Container();
      container.visible = false;

      const apple = new Graphics()
        .circle(0, 2, 13)
        .fill(HAZARD_PALETTE.SUPPLY_APPLE_PRIMARY)
        .stroke({ color: PALETTE.PLAYER_OUTLINE, width: 2.5 })
        .ellipse(4, -12, 6, 3.5)
        .fill(HAZARD_PALETTE.SUPPLY_APPLE_ACCENT)
        .rect(-2, -14, 4, 6)
        .fill(PALETTE.PLAYER_ACCENT);
      apple.visible = false;

      const bomb = new Graphics()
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
      bomb.visible = false;

      container.addChild(apple);
      container.addChild(bomb);
      this.hazardLayer.addChild(container);
      this.supplyDropVisuals.push({ container, apple, bomb });
    }
  }

  private buildCombatVfxSystem(): void {
    // 1. Pre-allocated pooled projectile visuals (zero alloc in render)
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

      const fireball = new Graphics()
        .circle(0, 0, 14)
        .fill({ color: 0xff9100, alpha: 0.45 })
        .circle(0, 0, 9.5)
        .fill(0xffab40)
        .circle(2, 0, 5)
        .fill(PALETTE.SPARK_COLOR);
      fireball.visible = false;

      container.addChild(slash);
      container.addChild(fireball);
      this.combatVfxLayer.addChild(container);
      this.projectileVisuals.push({ container, slash, fireball });
    }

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
    this.popupNormalStyle = new TextStyle({
      fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
      fontSize: 16,
      fontWeight: '800',
      fill: PALETTE.PLAYER_OUTLINE,
      stroke: { color: 0x0b0f17, width: 3 },
    });
    this.popupCritStyle = new TextStyle({
      fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
      fontSize: 24,
      fontWeight: '900',
      fill: PALETTE.PLAYER_ACCENT,
      stroke: { color: 0x0b0f17, width: 4 },
    });
    this.popupPlayerHitStyle = new TextStyle({
      fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
      fontSize: 17,
      fontWeight: '800',
      fill: PALETTE.ENEMY_PRIMARY,
      stroke: { color: 0x0b0f17, width: 3 },
    });
    this.popupHealStyle = new TextStyle({
      fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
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
      if (visual.weapon !== null) {
        this.fightersLayer.addChild(visual.weapon);
      }
      if (visual.overheadMarker !== null) {
        this.fightersLayer.addChild(visual.overheadMarker);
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
      this.detachAndDestroyGraphic(v.weapon);
    }
    if (v.overheadMarker !== null) {
      this.detachAndDestroyGraphic(v.overheadMarker);
    }
  }

  private detachAndDestroyGraphic(g: Graphics): void {
    if (g.parent !== null) {
      g.parent.removeChild(g);
    }
    g.destroy();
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

  private buildWeaponGraphic(weaponId: WeaponId): Graphics {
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

    const primary = isPlayer2
      ? PALETTE.PLAYER2_PRIMARY
      : isPlayer
        ? PALETTE.PLAYER_PRIMARY
        : (archCfg?.primaryColor ?? PALETTE.ENEMY_PRIMARY);
    const accent = isPlayer2
      ? PALETTE.PLAYER2_ACCENT
      : isPlayer
        ? PALETTE.PLAYER_ACCENT
        : (archCfg?.accentColor ?? PALETTE.ENEMY_ACCENT);
    const outline = isPlayer2
      ? PALETTE.PLAYER2_OUTLINE
      : isPlayer
        ? PALETTE.PLAYER_OUTLINE
        : (archCfg?.outlineColor ?? PALETTE.ENEMY_OUTLINE);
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

    let weapon: Graphics | null = null;
    if (fighter.weaponBody !== null) {
      weapon = this.buildWeaponGraphic(this.displayedWeaponId);
    }

    let overheadMarker: Graphics | null = null;
    if (!isPlayer) {
      const iconKind: OverheadIconKind = archCfg?.overheadIcon ?? 'diamond';
      overheadMarker = this.buildOverheadIcon(iconKind, accent, outline);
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
      overheadMarker,
    };
  }

  private rebuildPlayerWeaponVisual(weaponId: WeaponId): void {
    const playerVisual = this.fighterVisualsById.get(1);
    if (playerVisual === undefined) {
      this.displayedWeaponId = weaponId;
      return;
    }

    if (playerVisual.weapon !== null) {
      this.detachAndDestroyGraphic(playerVisual.weapon);
      playerVisual.weapon = null;
    }

    if (playerVisual.fighter.weaponBody !== null) {
      const nextWeapon = this.buildWeaponGraphic(weaponId);
      nextWeapon.scale.set(this.scaleRatio * this.displayedWeaponScaleMult);
      playerVisual.weapon = nextWeapon;
      const rightArmIdx = this.fightersLayer.children.indexOf(playerVisual.rightArm);
      if (rightArmIdx >= 0) {
        this.fightersLayer.addChildAt(nextWeapon, rightArmIdx + 1);
      } else {
        this.fightersLayer.addChild(nextWeapon);
      }
    }

    this.displayedWeaponId = weaponId;
  }

  private buildHudTexts(): void {
    const titleStyle = new TextStyle({
      fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
      fontSize: 18,
      fontWeight: '700',
      fill: PALETTE.PLAYER_OUTLINE,
    });
    const hudStyle = new TextStyle({
      fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
      fontSize: 14,
      fontWeight: '600',
      fill: 0xcfd8dc,
    });
    const hintStyle = new TextStyle({
      fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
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

    this.controlsText = new Text({
      text: this.isCombatMode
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
        fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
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

  private buildCombatHud(): void {
    this.combatHudContainer.visible = this.isCombatMode;
    this.bossHudContainer.visible = false;
    this.overlayContainer.visible = false;

    const hudStyle = new TextStyle({
      fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
      fontSize: 13,
      fontWeight: '600',
      fill: 0xeceff1,
    });
    const pillStyle = new TextStyle({
      fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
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
        fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
        fontSize: 13,
        fontWeight: '600',
        fill: PALETTE.PLAYER_ACCENT,
      }),
    });

    this.combatHudContainer.addChild(this.hpBarBg);
    this.combatHudContainer.addChild(this.hpBarFill);
    this.combatHudContainer.addChild(this.hpText);
    this.combatHudContainer.addChild(this.waveStatusText);
    this.combatHudContainer.addChild(this.weaponLabelText);

    // 3 clickable/tappable weapon selector pills
    for (let i = 0; i < WEAPON_SLOT_ORDER.length; i++) {
      const weaponId = WEAPON_SLOT_ORDER[i];
      const slot = (i + 1) as 1 | 2 | 3;
      const container = new Container();
      container.eventMode = 'static';
      container.cursor = 'pointer';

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
        fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
        fontSize: 24,
        fontWeight: '800',
        fill: PALETTE.SPARK_COLOR,
      }),
    });
    this.waveClearBannerText.anchor.set(0.5, 0);
    this.waveClearBannerText.visible = false;
    this.combatHudContainer.addChild(this.waveClearBannerText);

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
        fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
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
        fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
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
        fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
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
        fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
        fontSize: 30,
        fontWeight: '800',
        fill: PALETTE.PLAYER_ACCENT,
      }),
    });
    this.overlayTitleText.anchor.set(0.5, 0);

    this.overlayStatsText = new Text({
      text: `${STRINGS.OVERLAY_WAVE_REACHED}: 1 / 10\n${STRINGS.OVERLAY_DEFEATED}: 0`,
      style: new TextStyle({
        fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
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
        fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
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
      .roundRect(-84, -24, 168, 48, 8)
      .fill(PALETTE.PLAYER_PRIMARY)
      .stroke({ color: PALETTE.PLAYER_OUTLINE, width: 2.5 });
    this.restartButtonContainer.hitArea = new Rectangle(-84, -24, 168, 48);
    this.restartButtonText = new Text({
      text: STRINGS.OVERLAY_RESTART_BUTTON,
      style: new TextStyle({
        fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
        fontSize: 16,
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

    this.overlayContainer.addChild(this.overlayBackdrop);
    this.overlayContainer.addChild(this.overlayPanel);
    this.overlayContainer.addChild(this.overlayTitleText);
    this.overlayContainer.addChild(this.overlayStatsText);
    this.overlayContainer.addChild(this.overlayHintText);
    this.overlayContainer.addChild(this.restartButtonContainer);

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

    this.arenaGraphics.position.set(this.offsetX, this.offsetY);
    this.arenaGraphics.scale.set(this.scaleRatio);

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
    const muteW = isCompact ? 112 : 124;
    const muteH = isMobileTouch ? 48 : 30;
    const muteX = this.viewportWidth - padX - muteW;
    const muteY = padY + 24;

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
    }

    const hpBarY = padY + 26;
    this.hpBarBg.position.set(padX, hpBarY);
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

    this.waveStatusText.position.set(padX, hpBarY + 20 + stackedHpOffset);
    this.weaponLabelText.position.set(padX, hpBarY + 42 + stackedHpOffset);

    // 3 weapon selector pills (>= 48px height touch target on mobile)
    const pillsTopY = hpBarY + 64 + stackedHpOffset;
    const pillGap = isCompact ? 6 : 8;
    const availableW = Math.max(180, this.viewportWidth - padX * 2);
    const pillW = isCompact
      ? Math.floor((availableW - pillGap * 2) / 3)
      : 144;
    const pillH = isMobileTouch ? 48 : 36;

    for (let i = 0; i < this.weaponPills.length; i++) {
      const pill = this.weaponPills[i];
      const px = padX + i * (pillW + pillGap);
      const def = STARTER_WEAPONS[pill.weaponId];

      pill.container.position.set(px, pillsTopY);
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
      hit.y = pillsTopY;
      hit.width = pillW;
      hit.height = pillH;
    }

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

    const bossTopY = isCompact ? pillsTopY + pillH + 14 : padY;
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
      isCompact ? pillsTopY + pillH + 18 : padY + 42,
    );

    // Versus scoreboard stays top-center; the round banner sits mid-screen.
    this.duelScoreText.position.set(
      bossCenterX,
      isCompact ? pillsTopY + pillH + 16 : padY,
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

    const panelW = Math.min(360, this.viewportWidth - 32);
    const panelH = 240;
    const panelX = (this.viewportWidth - panelW) * 0.5;
    const panelY = (this.viewportHeight - panelH) * 0.5;

    this.overlayPanel
      .clear()
      .roundRect(panelX, panelY, panelW, panelH, 12)
      .fill(PALETTE.ARENA_BG)
      .stroke({ color: PALETTE.PLAYER_OUTLINE, width: 2.5 });

    this.overlayTitleText.position.set(this.viewportWidth * 0.5, panelY + 20);
    this.overlayStatsText.position.set(this.viewportWidth * 0.5, panelY + 68);
    this.overlayHintText.position.set(this.viewportWidth * 0.5, panelY + 130);

    const btnCenterX = this.viewportWidth * 0.5;
    const btnCenterY = panelY + 188;
    this.restartButtonContainer.position.set(btnCenterX, btnCenterY);
    this.restartButtonHitRect.x = btnCenterX - 84;
    this.restartButtonHitRect.y = btnCenterY - 24;
    this.restartButtonHitRect.width = 168;
    this.restartButtonHitRect.height = 48;
  }

  private layoutBottomHudTexts(padX = 16, padY = 12): void {
    const maxHudWidth = Math.max(1, this.viewportWidth - padX * 2);
    const portraitScale =
      this.viewportWidth < 460 ? this.viewportWidth / 460 : 1;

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
    this.lastDisplayedMaxHp = -1;
    this.lastDisplayedWave = -1;
    this.lastDisplayedEnemiesLeft = -1;
    this.lastDisplayedHudWeapon = '';
    this.lastDisplayedRunState = '';
    this.lastDisplayedTotalKilled = -1;
    this.lastDisplayedBossKey = '';
    this.lastHudUpdateMs = -HUD_UPDATE_INTERVAL_MS;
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
      }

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
              ? 0.55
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

      this.updateBouncePadAnimations(dtSec);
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
      slot.slash.visible = p.kind === 'slash';
      slot.fireball.visible = p.kind === 'fireball';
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
        g.scale.set(1 + 0.08 * ratio, 1 - 0.35 * ratio);
        g.tint = 0xe0f7fa;
      } else if (g.scale.y !== 1 || g.tint !== 0xffffff) {
        g.scale.set(1, 1);
        g.tint = 0xffffff;
      }
    }
  }

  private syncBodyGraphic(
    body: { getPosition(): { x: number; y: number }; getAngle(): number },
    graphic: Graphics,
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

    const smokeCount = Math.round(3 + clampedIntensity * 2);
    for (let i = 0; i < smokeCount; i++) {
      if (this.particlePool.activeCount >= MAX_VFX_PARTICLES) {
        break;
      }
      const p = this.particlePool.acquire();
      const angle = Math.random() * Math.PI * 2;
      const speed = (35 + Math.random() * 75) * this.scaleRatio;
      p.kind = 'smoke';
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - 55 * this.scaleRatio;
      p.angularVelocity = (Math.random() - 0.5) * 1.4;
      p.maxLifeSec = 0.32 + Math.random() * 0.22;
      p.lifeSec = p.maxLifeSec;
      p.startScale = (0.7 + Math.random() * 0.5) * this.scaleRatio;
      p.endScale = (1.65 + Math.random() * 0.7) * this.scaleRatio;
      p.startAlpha = 0.85;
      p.gravityScale = -0.15;

      p.sprite.texture = this.smokeTexture;
      p.sprite.x = screenX;
      p.sprite.y = screenY;
      p.sprite.tint = smokeColor;
      p.sprite.alpha = 0.85;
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
      fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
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
        const boss = combatState.activeBoss;
        if (boss !== null && boss.maxHp > 0) {
          this.bossHudContainer.visible = true;
          this.bossBarFill.scale.x = clamp(boss.hp / boss.maxHp, 0, 1);
          const bossKey = boss.archetype;
          if (bossKey !== this.lastDisplayedBossKey) {
            this.lastDisplayedBossKey = bossKey;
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

    const isStressWave10 = Boolean(
      this.isWave10Stress || combatState.isWave10Stress,
    );
    if (
      combatState.wave !== this.lastDisplayedWave ||
      combatState.enemiesRemaining !== this.lastDisplayedEnemiesLeft
    ) {
      this.lastDisplayedWave = combatState.wave;
      this.lastDisplayedEnemiesLeft = combatState.enemiesRemaining;
      this.waveStatusText.text = combatState.isVersus
        ? `${STRINGS.DUEL_ROUND_PREFIX}${combatState.duelRound ?? 1}`
        : isStressWave10
          ? `${STRINGS.HUD_STRESS_WAVE10_MODE}  |  ${STRINGS.HUD_ENEMIES_LEFT} ${combatState.enemiesRemaining}`
          : `${STRINGS.HUD_WAVE_PREFIX}${combatState.wave} / ${combatState.totalWaves}  |  ${STRINGS.HUD_ENEMIES_LEFT} ${combatState.enemiesRemaining}`;
      this.fitLeftHudTextsToMuteBoundary(16);
    }

    if (combatState.activeWeaponId !== this.lastDisplayedHudWeapon) {
      this.applyWeaponHudImmediate(combatState.activeWeaponId);
    }

    if (
      combatState.runState !== this.lastDisplayedRunState ||
      combatState.totalKilled !== this.lastDisplayedTotalKilled
    ) {
      this.lastDisplayedRunState = combatState.runState;
      this.lastDisplayedTotalKilled = combatState.totalKilled;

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
        this.overlayStatsText.text = `${STRINGS.OVERLAY_WAVE_REACHED}: ${combatState.wave} / ${combatState.totalWaves}\n${STRINGS.OVERLAY_DEFEATED}: ${combatState.totalKilled}`;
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

    if (this.initialized) {
      this.app.destroy(true, { children: true });
      this.initialized = false;
    }
  }
}
