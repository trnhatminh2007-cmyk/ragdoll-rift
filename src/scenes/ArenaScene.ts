import {
  Application,
  Container,
  Graphics,
  Particle,
  ParticleContainer,
  Rectangle,
  Text,
  TextStyle,
  Texture,
} from 'pixi.js';
import { Howler } from 'howler';
import {
  ARENA_HEIGHT_M,
  ARENA_PLATFORMS,
  ARENA_WIDTH_M,
  ARM_HEIGHT_M,
  ARM_WIDTH_M,
  BOUNCE_PAD_COOLDOWN_SEC,
  BOUNCE_PAD_DEFS,
  CORPSE_DESPAWN_SEC,
  ENEMY_ARCHETYPES,
  EXPLOSIVE_BARREL_DEFS,
  FIXED_DT_SEC,
  HAZARD_PALETTE,
  HEAD_RADIUS_M,
  LEG_HEIGHT_M,
  LEG_WIDTH_M,
  MAX_ACTIVE_SUPPLY_DROPS,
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
import { HazardEvent, ImpactEvent, PhysicsWorld } from '../core/PhysicsWorld';
import { RagdollFighter } from '../core/RagdollFactory';
import type {
  BossInfoSnapshot,
  RunState,
  SupplyDropItem,
  SupplyEvent,
} from '../gameplay/WaveTypes';
import { STARTER_WEAPONS, WEAPON_SLOT_ORDER } from '../gameplay/WeaponSystem';

const MAX_PARTICLES = 280;
const HUD_UPDATE_INTERVAL_MS = 100;
const SHAKE_DECAY_PER_SEC = 14;
const MAX_SHAKE_PX = 18;
const TOUCH_JOYSTICK_RADIUS_PX = 60;
const TOUCH_JOYSTICK_KNOB_RADIUS_PX = 22;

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

interface PooledParticle {
  sprite: Particle;
  vx: number;
  vy: number;
  lifeSec: number;
  maxLifeSec: number;
  startScale: number;
  endScale: number;
  gravityScale: number;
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
  private readonly fightersLayer = new Container();
  private readonly uiLayer = new Container();

  private readonly arenaGraphics = new Graphics();
  private readonly spikePitGraphics = new Graphics();
  private readonly bouncePadGraphics: Graphics[] = [];
  private readonly bouncePadFlashSec: number[] = [0, 0];
  private readonly barrelGraphics: Graphics[] = [];
  private readonly supplyDropVisuals: SupplyDropVisual[] = [];

  private readonly joystickRing = new Graphics();
  private readonly joystickKnob = new Graphics();

  private particleTexture: Texture | null = null;
  private particlePool: ObjectPool<PooledParticle> | null = null;
  private readonly activeParticles: PooledParticle[] = [];

  private readonly fighterVisuals: FighterVisual[] = [];
  private readonly fighterVisualsById = new Map<number, FighterVisual>();

  private titleText!: Text;
  private statusText!: Text;
  private fpsText!: Text;
  private controlsText!: Text;
  private audioPromptText!: Text;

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

  private isCombatMode = false;
  private displayedWeaponId: WeaponId = 'knight_sword';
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
  private lastDisplayedTouch = false;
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

  private readonly handleResize = (): void => {
    if (!this.initialized || this.destroyed) {
      return;
    }
    this.app.resize();
    this.updateViewportLayout();
  };

  private readonly handleFirstGesture = (): void => {
    if (this.audioUnlocked) {
      return;
    }
    this.audioUnlocked = true;
    if (this.audioPromptText !== undefined) {
      this.audioPromptText.visible = false;
    }
    const ctx: AudioContext | undefined = Howler.ctx;
    if (ctx !== undefined && ctx !== null && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        // Safe no-op when browser autoplay policy defers WebAudio
      });
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', this.handleFirstGesture);
      window.removeEventListener('keydown', this.handleFirstGesture);
    }
  };

  async init(
    containerElement: HTMLElement,
    physics: PhysicsWorld,
    inputManager: InputManager,
  ): Promise<void> {
    this.containerElement = containerElement;
    this.inputManager = inputManager;
    this.isCombatMode = physics.arenaMode === 'combat';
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
    this.worldContainer.addChild(this.fightersLayer);

    this.buildArenaGraphics();
    this.arenaLayer.addChild(this.arenaGraphics);

    if (this.isCombatMode) {
      this.buildCombatHazardVisuals();
      this.buildSupplyDropVisuals();
    }

    this.buildParticleSystem();
    this.syncFighterVisuals(physics);
    this.buildHudTexts();
    this.buildCombatHud();
    this.buildTouchJoystick();

    this.uiLayer.addChild(this.joystickRing);
    this.uiLayer.addChild(this.joystickKnob);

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
    }

    this.initialized = true;
  }

  private hitTestHudControls(clientX: number, clientY: number): boolean {
    if (!this.initialized || this.destroyed || !this.isCombatMode) {
      return false;
    }
    const rect = this.app.canvas.getBoundingClientRect();
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;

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

  private buildParticleSystem(): void {
    const circleG = new Graphics().circle(6, 6, 6).fill(0xffffff);
    const tex = this.app.renderer.generateTexture(circleG);
    circleG.destroy();
    this.particleTexture = tex;

    const container = new ParticleContainer<Particle>({
      texture: tex,
      dynamicProperties: {
        position: true,
        rotation: true,
        vertex: true,
        color: true,
        uvs: false,
      },
    });
    this.worldContainer.addChild(container);

    this.particlePool = new ObjectPool<PooledParticle>(
      () => {
        const sprite = new Particle({
          texture: tex,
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
          vx: 0,
          vy: 0,
          lifeSec: 0,
          maxLifeSec: 1,
          startScale: 1,
          endScale: 0,
          gravityScale: 0,
        };
      },
      (item) => {
        item.sprite.alpha = 0;
        item.sprite.scaleX = 0;
        item.sprite.scaleY = 0;
        item.sprite.x = -9999;
        item.sprite.y = -9999;
        item.lifeSec = 0;
      },
      MAX_PARTICLES,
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
      v.weapon.scale.set(ratio);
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
    const archCfg =
      !isPlayer && fighter.archetype !== null
        ? ENEMY_ARCHETYPES[fighter.archetype]
        : null;

    const primary = isPlayer
      ? PALETTE.PLAYER_PRIMARY
      : (archCfg?.primaryColor ?? PALETTE.ENEMY_PRIMARY);
    const accent = isPlayer
      ? PALETTE.PLAYER_ACCENT
      : (archCfg?.accentColor ?? PALETTE.ENEMY_ACCENT);
    const outline = isPlayer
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
      nextWeapon.scale.set(this.scaleRatio);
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
        ? STRINGS.CONTROLS_HINT_COMBAT_DESKTOP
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

    for (let i = 0; i < this.fighterVisuals.length; i++) {
      this.applyVisualScale(this.fighterVisuals[i], this.scaleRatio);
    }

    const padX = 16;
    const padY = 12;
    this.titleText.position.set(padX, padY);
    this.statusText.position.set(padX, padY + 24);
    this.fpsText.position.set(this.viewportWidth - padX, padY);
    this.layoutCombatHud(padX, padY);
    this.layoutBottomHudTexts(padX, padY);
  }

  private layoutCombatHud(padX: number, padY: number): void {
    if (!this.isCombatMode) {
      return;
    }

    const isCompact = this.viewportWidth < 680;
    const isMobileTouch = isCompact || this.lastDisplayedTouch;

    // HP Bar
    const nextHpBarW = isCompact
      ? clamp(this.viewportWidth - 190, 110, 190)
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

    this.waveStatusText.position.set(padX, hpBarY + 20);
    this.weaponLabelText.position.set(padX, hpBarY + 42);

    // 3 weapon selector pills (>= 48px height touch target on mobile)
    const pillsTopY = hpBarY + 64;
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
    this.worldContainer.position.set(0, 0);

    while (this.activeParticles.length > 0) {
      const p = this.activeParticles.pop();
      if (p !== undefined && this.particlePool !== null) {
        this.particlePool.release(p);
      }
    }

    for (let i = this.fighterVisuals.length - 1; i >= 0; i--) {
      const v = this.fighterVisuals[i];
      if (v.fighter.destroyed) {
        this.destroyFighterVisualAt(i);
      } else {
        this.setFighterVisualAlpha(v, 1);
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

    // Sync dynamic enemies & weapon visuals
    this.syncFighterVisuals(physics);
    const activeWeaponId =
      combatState !== undefined
        ? combatState.activeWeaponId
        : physics.getActiveWeaponId();
    if (activeWeaponId !== this.displayedWeaponId) {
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
        const fadeAlpha = f.isPlayer
          ? 0.45
          : Math.max(0.15, 1 - f.deathTimerSec / CORPSE_DESPAWN_SEC);
        this.setFighterVisualAlpha(v, fadeAlpha);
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

    // Sync combat hazards & supply drops
    if (this.isCombatMode) {
      for (let i = 0; i < physics.barrels.length && i < this.barrelGraphics.length; i++) {
        this.barrelGraphics[i].visible = !physics.barrels[i].exploded;
      }

      if (combatState !== undefined) {
        this.syncSupplyDrops(combatState.supplyDrops);
        this.processCombatVfx(combatState);
      }

      this.updateBouncePadAnimations(dtSec);
    }

    // Spawn PEGI 12 electric sparks + white impact smoke for weapon impact events
    for (let i = 0; i < hitEventCount; i++) {
      const ev = hitEvents[i];
      this.spawnBurstVfx(
        ev.worldX,
        ev.worldY,
        ev.intensity,
        PALETTE.SPARK_COLOR,
        PALETTE.SMOKE_COLOR,
        true,
      );
    }

    this.updateShakeAndParticles(dtSec);
    this.updateTouchOverlay(input);
    this.updateHudThrottled(nowMs, physics, input, fps, combatState);

    this.app.render();
  }

  renderHitStopEffects(rawDeltaMs: number): void {
    if (!this.initialized || this.destroyed) {
      return;
    }
    this.lastRenderTimeMs = performance.now();
    const dtSec = Math.min(Math.max(rawDeltaMs, 0), 100) * 0.001;
    this.updateBouncePadAnimations(dtSec);
    this.updateShakeAndParticles(dtSec);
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
      } else if (ev.kind === 'shockwave_blast') {
        this.spawnBurstVfx(
          ev.worldX,
          ev.worldY,
          1.6,
          PALETTE.PLAYER_PRIMARY,
          PALETTE.SPARK_COLOR,
          true,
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

    if (this.particlePool === null) {
      return;
    }

    const screenX = this.offsetX + worldX * this.scalePxPerMeter;
    const screenY =
      this.offsetY + (ARENA_HEIGHT_M - worldY) * this.scalePxPerMeter;

    const sparkCount = Math.round(7 + clampedIntensity * 4);
    for (let i = 0; i < sparkCount; i++) {
      if (this.particlePool.activeCount >= MAX_PARTICLES) {
        break;
      }
      const p = this.particlePool.acquire();
      const angle = Math.random() * Math.PI * 2;
      const speed =
        (140 + Math.random() * 240) * clampedIntensity * this.scaleRatio;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - 40 * this.scaleRatio;
      p.maxLifeSec = 0.18 + Math.random() * 0.14;
      p.lifeSec = p.maxLifeSec;
      p.startScale = (0.7 + Math.random() * 0.5) * this.scaleRatio;
      p.endScale = 0.05 * this.scaleRatio;
      p.gravityScale = 0.7;

      p.sprite.x = screenX;
      p.sprite.y = screenY;
      p.sprite.tint = sparkColor;
      p.sprite.alpha = 1;
      p.sprite.scaleX = p.startScale * 1.6;
      p.sprite.scaleY = p.startScale * 0.55;
      p.sprite.rotation = angle;
      this.activeParticles.push(p);
    }

    const smokeCount = Math.round(3 + clampedIntensity * 2);
    for (let i = 0; i < smokeCount; i++) {
      if (this.particlePool.activeCount >= MAX_PARTICLES) {
        break;
      }
      const p = this.particlePool.acquire();
      const angle = Math.random() * Math.PI * 2;
      const speed = (35 + Math.random() * 75) * this.scaleRatio;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - 55 * this.scaleRatio;
      p.maxLifeSec = 0.3 + Math.random() * 0.2;
      p.lifeSec = p.maxLifeSec;
      p.startScale = (0.7 + Math.random() * 0.5) * this.scaleRatio;
      p.endScale = (1.6 + Math.random() * 0.7) * this.scaleRatio;
      p.gravityScale = -0.15;

      p.sprite.x = screenX;
      p.sprite.y = screenY;
      p.sprite.tint = smokeColor;
      p.sprite.alpha = 0.75;
      p.sprite.scaleX = p.startScale;
      p.sprite.scaleY = p.startScale;
      p.sprite.rotation = 0;
      this.activeParticles.push(p);
    }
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
      if (p.lifeSec <= 0) {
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
      if (p.gravityScale > 0) {
        p.sprite.scaleX = scale * 1.5;
        p.sprite.scaleY = scale * 0.55;
        p.sprite.rotation = Math.atan2(p.vy, p.vx);
        p.sprite.alpha = 1 - t;
      } else {
        p.sprite.scaleX = scale;
        p.sprite.scaleY = scale;
        p.sprite.alpha = 0.75 * (1 - t);
      }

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

    if (nowMs - this.lastHudUpdateMs < HUD_UPDATE_INTERVAL_MS) {
      return;
    }
    this.lastHudUpdateMs = nowMs;

    const intFps = Math.round(fps);
    if (intFps !== this.lastDisplayedFps) {
      this.lastDisplayedFps = intFps;
      this.fpsText.text = `${STRINGS.HUD_FPS}: ${intFps}`;
    }

    if (input.isTouchActive !== this.lastDisplayedTouch) {
      this.lastDisplayedTouch = input.isTouchActive;
      this.controlsText.text = input.isTouchActive
        ? STRINGS.CONTROLS_HINT_MOBILE
        : this.isCombatMode
          ? STRINGS.CONTROLS_HINT_COMBAT_DESKTOP
          : STRINGS.CONTROLS_HINT_DESKTOP;
      this.layoutCombatHud(16, 12);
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

    if (
      combatState.wave !== this.lastDisplayedWave ||
      combatState.enemiesRemaining !== this.lastDisplayedEnemiesLeft
    ) {
      this.lastDisplayedWave = combatState.wave;
      this.lastDisplayedEnemiesLeft = combatState.enemiesRemaining;
      this.waveStatusText.text = `${STRINGS.HUD_WAVE_PREFIX}${combatState.wave} / ${combatState.totalWaves}  |  ${STRINGS.HUD_ENEMIES_LEFT} ${combatState.enemiesRemaining}`;
    }

    if (combatState.activeWeaponId !== this.lastDisplayedHudWeapon) {
      this.lastDisplayedHudWeapon = combatState.activeWeaponId;
      this.weaponLabelText.text = `${STRINGS.HUD_WEAPON_LABEL} ${getWeaponDisplayName(combatState.activeWeaponId)}`;
      for (let i = 0; i < this.weaponPills.length; i++) {
        const pill = this.weaponPills[i];
        const isActive = pill.weaponId === combatState.activeWeaponId;
        pill.activeBg.visible = isActive;
        pill.inactiveBg.visible = !isActive;
      }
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
  }

  destroy(): void {
    this.destroyed = true;
    this.inputManager?.setUiHitTest(null);
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this.handleResize);
      window.visualViewport?.removeEventListener('resize', this.handleResize);
      window.removeEventListener('pointerdown', this.handleFirstGesture);
      window.removeEventListener('keydown', this.handleFirstGesture);
    }

    for (let i = this.fighterVisuals.length - 1; i >= 0; i--) {
      this.destroyFighterVisualAt(i);
    }

    this.activeParticles.length = 0;
    this.particlePool?.releaseAll();
    this.particleTexture?.destroy(true);
    this.particleTexture = null;

    if (this.initialized) {
      this.app.destroy(true, { children: true });
      this.initialized = false;
    }
  }
}
