import {
  Container,
  Graphics,
  Particle,
  Sprite,
  Text,
  TextStyle,
  Texture,
} from 'pixi.js';
import {
  ARENA_HEIGHT_M,
  ARMOR_SHARD_COLORS,
  MAX_DAMAGE_POPUPS,
  MAX_DEBRIS_ITEMS,
  MAX_VFX_PARTICLES,
  OFFSCREEN_RECYCLE_MARGIN_PX,
  PALETTE,
} from '../config/constants';
import { STRINGS } from '../config/strings';
import { ObjectPool } from '../core/ObjectPool';
import { VFX_SHEET_MANIFEST, type VfxSheetId } from '../config/vfxManifest';
import type { VfxRendererHost } from './VfxRenderer';

const MAX_SHAKE_PX = 18;
const POPUP_NORMAL_LIFE_SEC = 0.55;
const POPUP_CRIT_LIFE_SEC = 0.75;

// Damage-number tiers: light taps stay small, heavy hits pop bigger.
const DAMAGE_TIER_LIGHT = 8;
const DAMAGE_TIER_HEAVY = 25;
const MAX_SHOCKWAVE_RINGS = 16;
const MAX_VFX_ANIM_SLOTS = 48;
/** P2.2: hits on the same target inside this window share one number. */
const DAMAGE_POPUP_MERGE_WINDOW_SEC = 0.15;
/** P2.2: hard cap on concurrent damage numbers (status popups excluded). */
const MAX_CONCURRENT_DAMAGE_POPUPS = 6;
const POPUP_RISE_NORMAL_PX = -54;
const POPUP_RISE_CRIT_PX = -68;
const POPUP_DRIFT_SPREAD_PX = 22;
const POPUP_DRIFT_LIFT_PX = 12;
const POPUP_FALLBACK_SEED_COUNT = 97;

type ParticleKind = 'spark' | 'smoke' | 'shard';

export interface PooledParticle {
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

export interface PooledDebris {
  sprite: Sprite;
  vx: number;
  vy: number;
  angularVelocity: number;
  lifeSec: number;
  maxLifeSec: number;
  baseScale: number;
  gravityScale: number;
}

export interface PooledDamagePopup {
  text: Text;
  vx: number;
  vy: number;
  lifeSec: number;
  maxLifeSec: number;
  popScale: number;
  targetId?: number;
  accumulated?: number;
  isStatusPopup?: boolean;
  critLatch?: boolean;
  ageSec?: number;
  spawnX?: number;
  spawnY?: number;
  driftX?: number;
  driftY?: number;
}

interface TrackedDamagePopup extends PooledDamagePopup {
  targetId: number;
  accumulated: number;
  isStatusPopup: boolean;
  critLatch: boolean;
  ageSec: number;
  spawnX: number;
  spawnY: number;
  driftX: number;
  driftY: number;
}

export interface ProjectileVisualSlot {
  container: Container;
  fallback: Graphics;
  spearTrail: Graphics;
  sprite: Sprite | null;
}

export interface PooledVfxAnim {
  sprite: Sprite;
  frames: Texture[] | null;
  frameCount: number;
  fps: number;
  elapsedSec: number;
  worldX: number;
  worldY: number;
  baseScaleX: number;
  baseScaleY: number;
  /** Fighter torso to re-anchor to every frame, 0 = stay at the spawn point. */
  followFighterId: number;
  /** Offset added to the fighter's torso, in world metres. */
  followOffsetX: number;
  followOffsetY: number;
  /** Additive blending for energy / slash / lightning / laser sheets. */
  additive: boolean;
}

export interface ShockwaveRingSlot {
  graphic: Graphics;
  lifeSec: number;
  maxLifeSec: number;
  startScale: number;
  endScale: number;
  startAlpha: number;
}

/**
 * Pooled spawn helpers shared by `VfxRenderer`. Builds one effect at a time
 * (sprite-sheet anim, shockwave ring, particle bursts, armor shards, debris and
 * damage popups) and pushes it into the pools declared here.
 */
export abstract class VfxSpawnBase {
  protected readonly vfxFramesBySheet = new Map<VfxSheetId, Texture[]>();
  protected vfxAnimPool: ObjectPool<PooledVfxAnim> | null = null;
  protected readonly activeVfxAnims: PooledVfxAnim[] = [];
  protected readonly shockwaveRingVisuals: ShockwaveRingSlot[] = [];
  protected shockwaveRingCursor = 0;
  protected sparkTexture: Texture | null = null;
  protected smokeTexture: Texture | null = null;
  protected shardTexture: Texture | null = null;
  protected particlePool: ObjectPool<PooledParticle> | null = null;
  protected readonly activeParticles: PooledParticle[] = [];
  protected debrisPool: ObjectPool<PooledDebris> | null = null;
  protected debrisSpriteTexture: Texture | null = null;
  protected readonly activeDebris: PooledDebris[] = [];
  protected popupLightStyle!: TextStyle;
  protected popupNormalStyle!: TextStyle;
  protected popupHeavyStyle!: TextStyle;
  protected popupCritStyle!: TextStyle;
  protected popupPlayerHitStyle!: TextStyle;
  protected popupStatusStyle!: TextStyle;
  protected damagePopupPool: ObjectPool<PooledDamagePopup> | null = null;
  protected readonly activeDamagePopups: PooledDamagePopup[] = [];
  protected shakeIntensityPx = 0;
  protected shardColorCursor = 0;
  protected popupFallbackSeed = 0;
  protected popupDriftX = 0;
  protected popupDriftY = 0;

  protected constructor(protected readonly host: VfxRendererHost) {}

  protected getSmokeTint(): number {
    return this.host.getMapSmokeTint?.() ?? PALETTE.SMOKE_COLOR;
  }

  protected spawnVfxAnim(
    sheetId: VfxSheetId,
    worldX: number,
    worldY: number,
    targetHeightPx: number,
    rotationRad = 0,
    tint = 0xffffff,
    stretchWidthPx = 0,
    followFighterId = 0,
    offsetX = 0,
    offsetY = 0,
    additive = false,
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
    slot.followFighterId = followFighterId > 0 ? followFighterId : 0;
    slot.followOffsetX = offsetX;
    slot.followOffsetY = offsetY;
    slot.additive = additive;

    slot.sprite.texture = frames[0];
    slot.sprite.anchor.set(0.5, 0.5);
    slot.sprite.blendMode = additive ? 'add' : 'normal';
    slot.sprite.position.set(
      this.host.offsetX + worldX * this.host.scalePxPerMeter,
      this.host.offsetY +
        ((this.host.arenaHeightM ?? ARENA_HEIGHT_M) - worldY) * this.host.scalePxPerMeter,
    );
    slot.sprite.scale.set(
      scaleX * this.host.scaleRatio,
      scaleY * this.host.scaleRatio,
    );
    slot.sprite.rotation = rotationRad;
    slot.sprite.tint = tint;
    slot.sprite.alpha = 1;
    slot.sprite.visible = true;
    this.activeVfxAnims.push(slot);
  }

  protected spawnShockwaveRing(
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

    const screenX = this.host.offsetX + worldX * this.host.scalePxPerMeter;
    const screenY =
      this.host.offsetY +
      ((this.host.arenaHeightM ?? ARENA_HEIGHT_M) - worldY) * this.host.scalePxPerMeter;
    const endScale = (radiusM * this.host.scalePxPerMeter) / 100;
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

  protected isOffScreen(screenX: number, screenY: number): boolean {
    return (
      screenX < -OFFSCREEN_RECYCLE_MARGIN_PX ||
      screenX > this.host.viewportWidth + OFFSCREEN_RECYCLE_MARGIN_PX ||
      screenY < -OFFSCREEN_RECYCLE_MARGIN_PX ||
      screenY > this.host.viewportHeight + OFFSCREEN_RECYCLE_MARGIN_PX
    );
  }

  protected spawnBurstVfx(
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

    const screenX = this.host.offsetX + worldX * this.host.scalePxPerMeter;
    const screenY =
      this.host.offsetY +
      ((this.host.arenaHeightM ?? ARENA_HEIGHT_M) - worldY) * this.host.scalePxPerMeter;

    const sparkCount = Math.round(7 + clampedIntensity * 4);
    for (let i = 0; i < sparkCount; i++) {
      if (this.particlePool.activeCount >= MAX_VFX_PARTICLES) {
        break;
      }
      const p = this.particlePool.acquire();
      const angle = Math.random() * Math.PI * 2;
      const speed =
        (160 + Math.random() * 260) *
        clampedIntensity *
        this.host.scaleRatio;
      p.kind = 'spark';
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - 40 * this.host.scaleRatio;
      p.angularVelocity = 0;
      p.maxLifeSec = 0.18 + Math.random() * 0.14;
      p.lifeSec = p.maxLifeSec;
      p.startScale = (0.75 + Math.random() * 0.5) * this.host.scaleRatio;
      p.endScale = 0.08 * this.host.scaleRatio;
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

    // Keep impact smoke sparse and translucent so it never hides the hit point.
    const smokeCount = Math.round(0.5 + clampedIntensity * 0.8);
    for (let i = 0; i < smokeCount; i++) {
      if (this.particlePool.activeCount >= MAX_VFX_PARTICLES) {
        break;
      }
      const p = this.particlePool.acquire();
      const angle = Math.random() * Math.PI * 2;
      const speed = (25 + Math.random() * 55) * this.host.scaleRatio;
      p.kind = 'smoke';
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - 45 * this.host.scaleRatio;
      p.angularVelocity = (Math.random() - 0.5) * 1.2;
      p.maxLifeSec = 0.18 + Math.random() * 0.12;
      p.lifeSec = p.maxLifeSec;
      p.startScale = (0.5 + Math.random() * 0.3) * this.host.scaleRatio;
      p.endScale = (1.0 + Math.random() * 0.35) * this.host.scaleRatio;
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

  protected spawnDeathSmokePuff(
    worldX: number,
    worldY: number,
    scaleMult: number,
  ): void {
    const smokeTint = this.getSmokeTint();
    this.spawnVfxAnim('smoke_poof_sheet', worldX, worldY, 118 * scaleMult, 0, smokeTint);
    if (this.particlePool === null || this.smokeTexture === null) {
      return;
    }
    const screenX = this.host.offsetX + worldX * this.host.scalePxPerMeter;
    const screenY =
      this.host.offsetY +
      ((this.host.arenaHeightM ?? ARENA_HEIGHT_M) - worldY) * this.host.scalePxPerMeter;

    const count = Math.round(8 * scaleMult);
    for (let i = 0; i < count; i++) {
      if (this.particlePool.activeCount >= MAX_VFX_PARTICLES) {
        break;
      }
      const p = this.particlePool.acquire();
      const angle = Math.random() * Math.PI * 2;
      const speed =
        (28 + Math.random() * 88) * scaleMult * this.host.scaleRatio;
      p.kind = 'smoke';
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed * 0.6 - 70 * this.host.scaleRatio;
      p.angularVelocity = (Math.random() - 0.5) * 1.8;
      p.maxLifeSec = 0.42 + Math.random() * 0.25;
      p.lifeSec = p.maxLifeSec;
      p.startScale =
        (0.9 + Math.random() * 0.55) * scaleMult * this.host.scaleRatio;
      p.endScale =
        (2.1 + Math.random() * 0.8) * scaleMult * this.host.scaleRatio;
      p.startAlpha = 0.85;
      p.gravityScale = -0.15;

      p.sprite.texture = this.smokeTexture;
      p.sprite.x =
        screenX + (Math.random() - 0.5) * 16 * this.host.scaleRatio;
      p.sprite.y =
        screenY + (Math.random() - 0.5) * 16 * this.host.scaleRatio;
      p.sprite.tint = smokeTint;
      p.sprite.alpha = 0.85;
      p.sprite.scaleX = p.startScale;
      p.sprite.scaleY = p.startScale;
      p.sprite.rotation = Math.random() * Math.PI * 2;
      this.activeParticles.push(p);
    }
  }

  protected spawnArmorShards(
    worldX: number,
    worldY: number,
    count: number,
    intensity: number,
  ): void {
    if (this.particlePool === null || this.shardTexture === null) {
      return;
    }
    const clamped = intensity < 0.5 ? 0.5 : intensity > 2.0 ? 2.0 : intensity;
    const screenX = this.host.offsetX + worldX * this.host.scalePxPerMeter;
    const screenY =
      this.host.offsetY +
      ((this.host.arenaHeightM ?? ARENA_HEIGHT_M) - worldY) * this.host.scalePxPerMeter;

    for (let i = 0; i < count; i++) {
      if (this.particlePool.activeCount >= MAX_VFX_PARTICLES) {
        break;
      }
      const p = this.particlePool.acquire();
      const angle = -Math.PI * 0.15 - Math.random() * Math.PI * 0.7;
      const dirSign = i % 2 === 0 ? 1 : -1;
      const speed =
        (120 + Math.random() * 200) * clamped * this.host.scaleRatio;
      const color =
        ARMOR_SHARD_COLORS[this.shardColorCursor % ARMOR_SHARD_COLORS.length];
      this.shardColorCursor += 1;

      p.kind = 'shard';
      p.vx = Math.cos(angle) * speed * dirSign;
      p.vy = Math.sin(angle) * speed - 60 * this.host.scaleRatio;
      p.angularVelocity =
        (Math.random() > 0.5 ? 1 : -1) * (8 + Math.random() * 10);
      p.maxLifeSec = 0.42 + Math.random() * 0.24;
      p.lifeSec = p.maxLifeSec;
      p.startScale = (0.75 + Math.random() * 0.45) * this.host.scaleRatio;
      p.endScale = 0.35 * this.host.scaleRatio;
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

  protected spawnDebrisBurst(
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
    const screenX = this.host.offsetX + worldX * this.host.scalePxPerMeter;
    const screenY =
      this.host.offsetY +
      ((this.host.arenaHeightM ?? ARENA_HEIGHT_M) - worldY) * this.host.scalePxPerMeter;

    for (let i = 0; i < count; i++) {
      if (this.debrisPool.activeCount >= MAX_DEBRIS_ITEMS) {
        break;
      }
      const d = this.debrisPool.acquire();
      const angle = -Math.PI * 0.1 - Math.random() * Math.PI * 0.8;
      const speed =
        (130 + Math.random() * 210) * clamped * this.host.scaleRatio;
      d.vx = Math.cos(angle) * speed;
      d.vy = Math.sin(angle) * speed - 75 * this.host.scaleRatio;
      d.angularVelocity =
        (Math.random() > 0.5 ? 1 : -1) * (7 + Math.random() * 11);
      d.maxLifeSec = 0.55 + Math.random() * 0.3;
      d.lifeSec = d.maxLifeSec;
      d.baseScale = (0.75 + Math.random() * 0.55) * this.host.scaleRatio;
      d.gravityScale = 1.35;

      d.sprite.visible = true;
      d.sprite.alpha = 1;
      if (this.debrisSpriteTexture !== null) {
        d.sprite.texture = this.debrisSpriteTexture;
      }
      d.sprite.position.set(screenX, screenY);
      d.sprite.scale.set(d.baseScale);
      d.sprite.rotation = Math.random() * Math.PI * 2;
      d.sprite.tint =
        i % 2 === 0
          ? primaryTint
          : ARMOR_SHARD_COLORS[
              (this.shardColorCursor + i) % ARMOR_SHARD_COLORS.length
            ];
      this.activeDebris.push(d);
    }
  }

  protected acquireRecycledDamagePopup(): PooledDamagePopup | null {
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

  /**
   * P2.2: one damage number per target per 150 ms. Rapid combo hits accumulate
   * into the live popup instead of stacking new ones, and at most
   * `MAX_CONCURRENT_DAMAGE_POPUPS` damage numbers stay on screen (status
   * popups such as "+25 HP"/"FURY" are never recycled by this cap).
   */
  protected spawnDamagePopup(
    worldX: number,
    worldY: number,
    amount: number,
    isCrit: boolean,
    isPlayerTarget: boolean,
    targetId = -1,
  ): void {
    if (this.damagePopupPool === null) {
      return;
    }

    const live = this.findDamagePopup(targetId, DAMAGE_POPUP_MERGE_WINDOW_SEC);
    if (live !== null) {
      this.accumulateDamagePopup(live, amount, isCrit, isPlayerTarget);
      return;
    }

    if (this.countActiveDamagePopups() >= MAX_CONCURRENT_DAMAGE_POPUPS) {
      const sameTarget = this.findDamagePopup(
        targetId,
        Number.POSITIVE_INFINITY,
      );
      if (sameTarget !== null) {
        this.accumulateDamagePopup(sameTarget, amount, isCrit, isPlayerTarget);
        return;
      }
      this.recycleOldestDamagePopup();
    }

    this.spawnTrackedDamagePopup(
      worldX,
      worldY,
      amount,
      isCrit,
      isPlayerTarget,
      targetId,
    );
  }

  protected spawnStatusPopup(
    worldX: number,
    worldY: number,
    label: string,
    color: number,
  ): void {
    const popup = this.acquireRecycledDamagePopup();
    if (popup === null) {
      return;
    }
    const screenX = this.host.offsetX + worldX * this.host.scalePxPerMeter;
    const screenY =
      this.host.offsetY +
      ((this.host.arenaHeightM ?? ARENA_HEIGHT_M) - worldY) *
        this.host.scalePxPerMeter -
      20 * this.host.scaleRatio;
    popup.text.style = this.popupStatusStyle;
    popup.text.text = label;
    popup.text.tint = color;
    popup.maxLifeSec = 0.85;
    popup.popScale = 1.15;
    popup.vx = 0;
    popup.vy = -52 * this.host.scaleRatio;
    popup.lifeSec = popup.maxLifeSec;
    popup.text.position.set(screenX, screenY);
    popup.text.scale.set(popup.popScale * this.host.scaleRatio);
    popup.text.alpha = 1;
    popup.text.visible = true;
    this.activeDamagePopups.push(popup);
    this.trackDamagePopup(popup, -1, 0, true, false, screenX, screenY, 0, 0);
  }

  private findDamagePopup(
    targetId: number,
    maxAgeSec: number,
  ): PooledDamagePopup | null {
    if (targetId < 0) {
      return null;
    }
    for (let i = 0; i < this.activeDamagePopups.length; i++) {
      const track = this.activeDamagePopups[i] as TrackedDamagePopup;
      if (track.isStatusPopup === true || track.targetId !== targetId) {
        continue;
      }
      if (track.ageSec > maxAgeSec) {
        continue;
      }
      return this.activeDamagePopups[i];
    }
    return null;
  }

  private countActiveDamagePopups(): number {
    let count = 0;
    for (let i = 0; i < this.activeDamagePopups.length; i++) {
      const popup = this.activeDamagePopups[i] as TrackedDamagePopup;
      if (popup.isStatusPopup !== true) {
        count += 1;
      }
    }
    return count;
  }

  private recycleOldestDamagePopup(): void {
    for (let i = 0; i < this.activeDamagePopups.length; i++) {
      const popup = this.activeDamagePopups[i];
      if ((popup as TrackedDamagePopup).isStatusPopup === true) {
        continue;
      }
      this.activeDamagePopups.splice(i, 1);
      this.damagePopupPool?.release(popup);
      return;
    }
  }

  private spawnTrackedDamagePopup(
    worldX: number,
    worldY: number,
    amount: number,
    isCrit: boolean,
    isPlayerTarget: boolean,
    targetId: number,
  ): void {
    const pool = this.damagePopupPool;
    if (pool === null) {
      return;
    }

    let seed = targetId;
    if (seed < 0) {
      seed = this.popupFallbackSeed;
      this.popupFallbackSeed =
        (this.popupFallbackSeed + 1) % POPUP_FALLBACK_SEED_COUNT;
    }
    this.computePopupDrift(seed);

    const ratio = this.host.scaleRatio;
    const arenaHeight = this.host.arenaHeightM ?? ARENA_HEIGHT_M;
    const screenX =
      this.host.offsetX + worldX * this.host.scalePxPerMeter + this.popupDriftX;
    const screenY =
      this.host.offsetY +
      (arenaHeight - worldY) * this.host.scalePxPerMeter -
      14 * ratio +
      this.popupDriftY;

    const popup = pool.acquire();
    this.styleDamagePopup(popup, amount, isCrit, isPlayerTarget);
    popup.text.tint = 0xffffff;
    popup.vx = this.popupDriftX * 0.45;
    popup.vy = (isCrit ? POPUP_RISE_CRIT_PX : POPUP_RISE_NORMAL_PX) * ratio;
    popup.lifeSec = popup.maxLifeSec;
    popup.text.position.set(screenX, screenY);
    popup.text.scale.set(popup.popScale * ratio);
    popup.text.alpha = 1;
    popup.text.visible = true;
    this.activeDamagePopups.push(popup);
    this.trackDamagePopup(
      popup,
      targetId,
      amount,
      false,
      isCrit,
      screenX,
      screenY,
      this.popupDriftX,
      this.popupDriftY,
    );
  }

  private accumulateDamagePopup(
    popup: PooledDamagePopup,
    amount: number,
    isCrit: boolean,
    isPlayerTarget: boolean,
  ): void {
    const track = popup as TrackedDamagePopup;
    if (track.isStatusPopup === true) {
      return;
    }
    track.accumulated += amount;
    track.critLatch = track.critLatch || isCrit;
    track.ageSec = 0;

    this.styleDamagePopup(
      popup,
      track.accumulated,
      track.critLatch,
      isPlayerTarget,
    );
    popup.text.tint = 0xffffff;
    popup.lifeSec = popup.maxLifeSec;
    popup.text.position.set(track.spawnX, track.spawnY);
    popup.vx = track.driftX * 0.45;
    popup.vy =
      (track.critLatch ? POPUP_RISE_CRIT_PX : POPUP_RISE_NORMAL_PX) *
      this.host.scaleRatio;
    popup.text.alpha = 1;
    popup.text.visible = true;
  }

  private styleDamagePopup(
    popup: PooledDamagePopup,
    amount: number,
    isCrit: boolean,
    isPlayerTarget: boolean,
  ): void {
    const text = popup.text;
    if (isPlayerTarget) {
      text.style = this.popupPlayerHitStyle;
      text.text = `-${Math.round(amount)}`;
      popup.maxLifeSec = POPUP_NORMAL_LIFE_SEC;
      popup.popScale = 1.25;
    } else if (isCrit) {
      text.style = this.popupCritStyle;
      text.text = `${STRINGS.CRIT_POPUP_PREFIX}${Math.round(amount)}!`;
      popup.maxLifeSec = POPUP_CRIT_LIFE_SEC;
      popup.popScale = 1.5;
    } else if (amount < DAMAGE_TIER_LIGHT) {
      text.style = this.popupLightStyle;
      text.text = `${Math.round(amount)}`;
      popup.maxLifeSec = POPUP_NORMAL_LIFE_SEC * 0.8;
      popup.popScale = 0.95;
    } else if (amount >= DAMAGE_TIER_HEAVY) {
      text.style = this.popupHeavyStyle;
      text.text = `${Math.round(amount)}`;
      popup.maxLifeSec = POPUP_CRIT_LIFE_SEC;
      popup.popScale = 1.36;
    } else {
      text.style = this.popupNormalStyle;
      text.text = `${Math.round(amount)}`;
      popup.maxLifeSec = POPUP_NORMAL_LIFE_SEC;
      popup.popScale = 1.2;
    }
  }

  private computePopupDrift(seed: number): void {
    const hashed = Math.imul(seed + 1, 2654435761) >>> 0;
    const ratio = this.host.scaleRatio;
    this.popupDriftX =
      ((hashed & 0xff) / 255 - 0.5) * POPUP_DRIFT_SPREAD_PX * ratio;
    this.popupDriftY =
      -((hashed >>> 8) & 0xff) / 255 * POPUP_DRIFT_LIFT_PX * ratio;
  }

  private trackDamagePopup(
    popup: PooledDamagePopup,
    targetId: number,
    accumulated: number,
    isStatusPopup: boolean,
    critLatch: boolean,
    spawnX: number,
    spawnY: number,
    driftX: number,
    driftY: number,
  ): void {
    const track = popup as TrackedDamagePopup;
    track.targetId = targetId;
    track.accumulated = accumulated;
    track.isStatusPopup = isStatusPopup;
    track.critLatch = critLatch;
    track.ageSec = 0;
    track.spawnX = spawnX;
    track.spawnY = spawnY;
    track.driftX = driftX;
    track.driftY = driftY;
  }

  updateDamagePopups(dtSec: number): void {
    if (this.damagePopupPool === null || this.activeDamagePopups.length === 0) {
      return;
    }

    let i = 0;
    while (i < this.activeDamagePopups.length) {
      const popup = this.activeDamagePopups[i];
      (popup as TrackedDamagePopup).ageSec += dtSec;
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
        (popup.popScale + (1 - popup.popScale) * scaleT) *
        this.host.scaleRatio;
      popup.text.scale.set(currentScale);
      popup.text.alpha = t < 0.55 ? 1 : (1 - t) / 0.45;
      i += 1;
    }
  }

  buildDamagePopupPool(): void {
    this.damagePopupPool = new ObjectPool<PooledDamagePopup>(
      () => {
        const text = new Text({ text: '', style: this.popupNormalStyle });
        text.anchor.set(0.5, 0.5);
        text.visible = false;
        text.alpha = 0;
        this.host.damagePopupLayer.addChild(text);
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
        item.text.tint = 0xffffff;
        item.text.position.set(-9999, -9999);
        item.text.scale.set(1);
        item.lifeSec = 0;
      },
      MAX_DAMAGE_POPUPS,
    );
  }
}
