import {
  Application,
  Container,
  Graphics,
  Particle,
  ParticleContainer,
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
  FIXED_DT_SEC,
  HEAD_RADIUS_M,
  LEG_HEIGHT_M,
  LEG_WIDTH_M,
  PALETTE,
  PIXELS_PER_METER,
  TORSO_HEIGHT_M,
  TORSO_WIDTH_M,
  WALL_THICKNESS_M,
  WEAPON_HEIGHT_M,
  WEAPON_WIDTH_M,
} from '../config/constants';
import { STRINGS } from '../config/strings';
import { InputManager, InputState } from '../core/InputManager';
import { ObjectPool } from '../core/ObjectPool';
import { ImpactEvent, PhysicsWorld } from '../core/PhysicsWorld';
import { RagdollFighter } from '../core/RagdollFactory';

const MAX_PARTICLES = 240;
const HUD_UPDATE_INTERVAL_MS = 250;
const SHAKE_DECAY_PER_SEC = 14;
const MAX_SHAKE_PX = 16;
const TOUCH_JOYSTICK_RADIUS_PX = 60;
const TOUCH_JOYSTICK_KNOB_RADIUS_PX = 22;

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

function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') {
    return false;
  }
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

export class ArenaScene {
  private readonly app = new Application();
  private readonly worldContainer = new Container();
  private readonly arenaLayer = new Container();
  private readonly fightersLayer = new Container();
  private readonly uiLayer = new Container();

  private readonly arenaGraphics = new Graphics();
  private readonly joystickRing = new Graphics();
  private readonly joystickKnob = new Graphics();

  private particleTexture: Texture | null = null;
  private particlePool: ObjectPool<PooledParticle> | null = null;
  private readonly activeParticles: PooledParticle[] = [];

  private readonly fighterVisuals: FighterVisual[] = [];

  private titleText!: Text;
  private statusText!: Text;
  private fpsText!: Text;
  private controlsText!: Text;
  private audioPromptText!: Text;

  private containerElement: HTMLElement | null = null;
  private inputManager: InputManager | null = null;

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
    this.worldContainer.addChild(this.fightersLayer);

    this.buildArenaGraphics();
    this.arenaLayer.addChild(this.arenaGraphics);

    this.buildParticleSystem();
    this.buildFighterVisuals(physics);
    this.buildHudTexts();
    this.buildTouchJoystick();

    this.uiLayer.addChild(this.joystickRing);
    this.uiLayer.addChild(this.joystickKnob);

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

  private buildArenaGraphics(): void {
    const wPx = ARENA_WIDTH_M * PIXELS_PER_METER;
    const hPx = ARENA_HEIGHT_M * PIXELS_PER_METER;
    const wallPx = WALL_THICKNESS_M * PIXELS_PER_METER;

    this.arenaGraphics.clear();
    // Playable surface background
    this.arenaGraphics.rect(0, 0, wPx, hPx).fill(PALETTE.ARENA_SURFACE);

    // Subtle spatial reference grid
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

    // Floor, ceiling, left wall, right wall (matching PhysicsWorld static bounds)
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

    // Crisp inner playable arena outline
    this.arenaGraphics
      .rect(wallPx, wallPx, wPx - wallPx * 2, hPx - wallPx * 2)
      .stroke({ color: 0x60708f, width: 2 });

    // Jumpable static platforms (Y-up meters -> Y-down pixels)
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

  private buildFighterVisuals(physics: PhysicsWorld): void {
    for (let i = 0; i < physics.allFighters.length; i++) {
      const fighter = physics.allFighters[i];
      const visual = this.createFighterVisual(fighter);
      this.fighterVisuals.push(visual);

      // Layering: legs behind, left arm, torso, head, right arm + weapon in front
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

  private createFighterVisual(fighter: RagdollFighter): FighterVisual {
    const isPlayer = fighter.isPlayer;
    const primary = isPlayer ? PALETTE.PLAYER_PRIMARY : PALETTE.ENEMY_PRIMARY;
    const accent = isPlayer ? PALETTE.PLAYER_ACCENT : PALETTE.ENEMY_ACCENT;
    const outline = isPlayer ? PALETTE.PLAYER_OUTLINE : PALETTE.ENEMY_OUTLINE;
    const strokeW = isPlayer ? 3.5 : 3;

    const legW = LEG_WIDTH_M * PIXELS_PER_METER;
    const legH = LEG_HEIGHT_M * PIXELS_PER_METER;
    const leftLeg = new Graphics()
      .roundRect(-legW * 0.5, -legH * 0.5, legW, legH, 4)
      .fill(accent)
      .stroke({ color: outline, width: strokeW });
    const rightLeg = new Graphics()
      .roundRect(-legW * 0.5, -legH * 0.5, legW, legH, 4)
      .fill(accent)
      .stroke({ color: outline, width: strokeW });

    const armW = ARM_WIDTH_M * PIXELS_PER_METER;
    const armH = ARM_HEIGHT_M * PIXELS_PER_METER;
    const leftArm = new Graphics()
      .roundRect(-armW * 0.5, -armH * 0.5, armW, armH, 4)
      .fill(primary)
      .stroke({ color: outline, width: strokeW });
    const rightArm = new Graphics()
      .roundRect(-armW * 0.5, -armH * 0.5, armW, armH, 4)
      .fill(primary)
      .stroke({ color: outline, width: strokeW });

    const torsoW = TORSO_WIDTH_M * PIXELS_PER_METER;
    const torsoH = TORSO_HEIGHT_M * PIXELS_PER_METER;
    const torso = new Graphics()
      .roundRect(-torsoW * 0.5, -torsoH * 0.5, torsoW, torsoH, 6)
      .fill(primary)
      .stroke({ color: outline, width: strokeW })
      .rect(-torsoW * 0.3, -torsoH * 0.16, torsoW * 0.6, torsoH * 0.2)
      .fill(accent);

    const headR = HEAD_RADIUS_M * PIXELS_PER_METER;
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
      const weapW = WEAPON_WIDTH_M * PIXELS_PER_METER;
      const weapH = WEAPON_HEIGHT_M * PIXELS_PER_METER;
      weapon = new Graphics()
        .roundRect(-weapW * 0.5, -weapH * 0.5, weapW, weapH, 3)
        .fill(PALETTE.WEAPON_COLOR)
        .stroke({ color: PALETTE.PLAYER_OUTLINE, width: 3 })
        .rect(-weapW * 0.95, -weapH * 0.44, weapW * 1.9, weapH * 0.14)
        .fill(PALETTE.PLAYER_OUTLINE);
    }

    let overheadMarker: Graphics | null = null;
    if (!isPlayer) {
      overheadMarker = new Graphics()
        .moveTo(0, -9)
        .lineTo(7, 0)
        .lineTo(0, 9)
        .lineTo(-7, 0)
        .closePath()
        .fill(PALETTE.ENEMY_ACCENT)
        .stroke({ color: PALETTE.ENEMY_OUTLINE, width: 2 });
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
    this.fpsText = new Text({
      text: `${STRINGS.HUD_FPS}: 60`,
      style: hudStyle,
    });
    this.fpsText.anchor.set(1, 0);

    this.controlsText = new Text({
      text: STRINGS.CONTROLS_HINT_DESKTOP,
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

    for (let i = 0; i < this.fighterVisuals.length; i++) {
      const v = this.fighterVisuals[i];
      v.torso.scale.set(this.scaleRatio);
      v.head.scale.set(this.scaleRatio);
      v.leftArm.scale.set(this.scaleRatio);
      v.rightArm.scale.set(this.scaleRatio);
      v.leftLeg.scale.set(this.scaleRatio);
      v.rightLeg.scale.set(this.scaleRatio);
      if (v.weapon !== null) {
        v.weapon.scale.set(this.scaleRatio);
      }
      if (v.overheadMarker !== null) {
        v.overheadMarker.scale.set(this.scaleRatio);
      }
    }

    const padX = 16;
    const padY = 12;
    this.titleText.position.set(padX, padY);
    this.statusText.position.set(padX, padY + 24);
    this.fpsText.position.set(this.viewportWidth - padX, padY);
    this.layoutBottomHudTexts(padX, padY);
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

    this.lastDisplayedKnocks = -1;
    this.lastHudUpdateMs = -HUD_UPDATE_INTERVAL_MS;
  }

  render(
    physics: PhysicsWorld,
    input: Readonly<InputState>,
    hitEvents: readonly ImpactEvent[],
    hitEventCount: number,
    fps: number,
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

    // Sync all 6-body ragdolls & weapon from Y-up meters to Y-down pixels
    for (let i = 0; i < this.fighterVisuals.length; i++) {
      const v = this.fighterVisuals[i];
      const b = v.fighter.bodies;

      this.syncBodyGraphic(b.torso, v.torso);
      this.syncBodyGraphic(b.head, v.head);
      this.syncBodyGraphic(b.leftArm, v.leftArm);
      this.syncBodyGraphic(b.rightArm, v.rightArm);
      this.syncBodyGraphic(b.leftLeg, v.leftLeg);
      this.syncBodyGraphic(b.rightLeg, v.rightLeg);

      if (v.weapon !== null && v.fighter.weaponBody !== null) {
        this.syncBodyGraphic(v.fighter.weaponBody, v.weapon);
      }

      if (v.overheadMarker !== null) {
        const headPos = b.head.getPosition();
        const markerX = this.offsetX + headPos.x * this.scalePxPerMeter;
        const markerY =
          this.offsetY +
          (ARENA_HEIGHT_M - headPos.y) * this.scalePxPerMeter -
          28 * this.scaleRatio;
        v.overheadMarker.position.set(markerX, markerY);
      }
    }

    // Spawn PEGI 12 electric sparks + white impact smoke for impact events
    for (let i = 0; i < hitEventCount; i++) {
      const ev = hitEvents[i];
      this.spawnImpactVfx(ev.worldX, ev.worldY, ev.intensity);
    }

    this.updateShakeAndParticles(dtSec);
    this.updateTouchOverlay(input);
    this.updateHudThrottled(nowMs, physics, input, fps);

    this.app.render();
  }

  renderHitStopEffects(rawDeltaMs: number): void {
    if (!this.initialized || this.destroyed) {
      return;
    }
    this.lastRenderTimeMs = performance.now();
    const dtSec = Math.min(Math.max(rawDeltaMs, 0), 100) * 0.001;
    this.updateShakeAndParticles(dtSec);
    this.app.render();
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

  private spawnImpactVfx(
    worldX: number,
    worldY: number,
    intensity: number,
  ): void {
    const clampedIntensity = intensity < 0.4 ? 0.4 : intensity > 2.0 ? 2.0 : intensity;
    this.shakeIntensityPx = Math.min(
      MAX_SHAKE_PX,
      this.shakeIntensityPx + 4 + clampedIntensity * 5.5,
    );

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
      const speed = (140 + Math.random() * 240) * clampedIntensity * this.scaleRatio;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - 40 * this.scaleRatio;
      p.maxLifeSec = 0.18 + Math.random() * 0.14;
      p.lifeSec = p.maxLifeSec;
      p.startScale = (0.7 + Math.random() * 0.5) * this.scaleRatio;
      p.endScale = 0.05 * this.scaleRatio;
      p.gravityScale = 0.7;

      p.sprite.x = screenX;
      p.sprite.y = screenY;
      p.sprite.tint = PALETTE.SPARK_COLOR;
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
      p.sprite.tint = PALETTE.SMOKE_COLOR;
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
  ): void {
    if (nowMs - this.lastHudUpdateMs < HUD_UPDATE_INTERVAL_MS) {
      return;
    }
    this.lastHudUpdateMs = nowMs;

    const intFps = Math.round(fps);
    if (intFps !== this.lastDisplayedFps) {
      this.lastDisplayedFps = intFps;
      this.fpsText.text = `${STRINGS.HUD_FPS}: ${intFps}`;
    }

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

    if (input.isTouchActive !== this.lastDisplayedTouch) {
      this.lastDisplayedTouch = input.isTouchActive;
      this.controlsText.text = input.isTouchActive
        ? STRINGS.CONTROLS_HINT_MOBILE
        : STRINGS.CONTROLS_HINT_DESKTOP;
      this.layoutBottomHudTexts();
    }
  }

  destroy(): void {
    this.destroyed = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this.handleResize);
      window.visualViewport?.removeEventListener('resize', this.handleResize);
      window.removeEventListener('pointerdown', this.handleFirstGesture);
      window.removeEventListener('keydown', this.handleFirstGesture);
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
