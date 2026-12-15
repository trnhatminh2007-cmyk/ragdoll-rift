import {
  Container,
  Graphics,
  Particle,
  ParticleContainer,
  Rectangle,
  Renderer,
  Sprite,
  TextStyle,
  Texture,
} from 'pixi.js';
import type { SfxId } from '../audio/AudioManager';
import type { PropAssetId } from '../config/assetManifest';
import {
  ARENA_HEIGHT_M,
  BOUNCE_PAD_COOLDOWN_SEC,
  BOUNCE_PAD_DEFS,
  HAZARD_PALETTE,
  MAX_ACTIVE_PROJECTILES,
  MAX_DEBRIS_ITEMS,
  MAX_VFX_PARTICLES,
  PALETTE,
} from '../config/constants';
import { type VfxSheetId } from '../config/vfxManifest';
import { ObjectPool } from '../core/ObjectPool';
import {
  type ImpactEvent,
  type PhysicsWorld,
  type ProjectileState,
} from '../core/PhysicsWorld';
import { FONT_BODY, FONT_DISPLAY } from '../ui/fonts';
import type { RagdollFighter } from '../core/RagdollFactory';
import type { CombatSceneRenderState } from './ArenaScene';
import { syncProjectileVisuals } from './projectileVisuals';
import { SkillVfxRenderer } from './SkillVfxRenderer';
import { VfxSpawnBase } from './VfxSpawnBase';
import type {
  PooledDebris,
  PooledParticle,
  PooledVfxAnim,
  ProjectileVisualSlot,
} from './VfxSpawnBase';

const SHAKE_DECAY_PER_SEC = 14;
const MAX_VFX_ANIM_SLOTS = 48;
const MAX_SHOCKWAVE_RINGS = 16;
const MAX_SHAKE_PX = 18;
const BARREL_WARN_RADIUS_M = 2.6;

/**
 * Owns every pooled combat effect: particles, debris, damage popups,
 * sprite-sheet animations, grenade projectiles, shockwave rings, screen shake
 * and hazard flashes. Signature skill / ultimate choreography lives in
 * `SkillVfxRenderer` and is fed the same pooled spawn primitives.
 */
export class VfxRenderer extends VfxSpawnBase {
  private readonly projectileVisuals: ProjectileVisualSlot[] = [];
  private readonly glacialWallSprites: Sprite[] = [];
  private readonly skillVfx: SkillVfxRenderer;
  private skillVfxFighters: readonly RagdollFighter[] | null = null;

  private vfxElapsedSec = 0;

  private shakeDirX = 0;
  private shakeDirY = 0;
  private cameraZoomPunch = 0;

  private readonly bouncePadGraphics: Container[] = [];
  private readonly bouncePadFlashSec: number[] = [];
  private readonly barrelGraphics: Container[] = [];

  private vfxAtlasTexture: Texture | null = null;
  private debrisTexture: Texture | null = null;

  constructor(host: VfxRendererHost) {
    super(host);
    const self = this;
    this.skillVfx = new SkillVfxRenderer({
      host: this.host,
      sheet: (
        id,
        x,
        y,
        h,
        rot,
        tint,
        stretchW,
        followFighterId = 0,
        offsetX = 0,
        offsetY = 0,
        additive = false,
      ) =>
        self.spawnVfxAnim(
          id,
          x,
          y,
          h,
          rot,
          tint,
          stretchW,
          followFighterId,
          offsetX,
          offsetY,
          additive,
        ),
      ring: (x, y, r, c, dur, sr, sa) =>
        self.spawnShockwaveRing(x, y, r, c, dur, sr, sa),
      burst: (x, y, i, sc, sm, shake) =>
        self.spawnBurstVfx(x, y, i, sc, sm, shake),
      shards: (x, y, cnt, i) => self.spawnArmorShards(x, y, cnt, i),
      debris: (x, y, cnt, i, t) => self.spawnDebrisBurst(x, y, cnt, i, t),
      pans: (x, y, cnt, i) => self.spawnPanDebris(x, y, cnt, i),
      punch: (dx, dy, str, zoom) => self.cameraPunch(dx, dy, str, zoom),
    });
  }

  get activeParticleCount(): number {
    return this.particlePool?.activeCount ?? 0;
  }
  get activeDamagePopupCount(): number {
    return this.damagePopupPool?.activeCount ?? 0;
  }
  get activeDebrisCount(): number {
    return this.debrisPool?.activeCount ?? 0;
  }

  setVfxFrames(sheetId: VfxSheetId, frames: Texture[]): void {
    this.vfxFramesBySheet.set(sheetId, frames);
  }

  /** Feed the live fighter list to owner-anchored skill VFX. */
  setSkillVfxFighters(fighters: readonly RagdollFighter[]): void {
    this.skillVfxFighters = fighters;
    this.skillVfx.setFighters(fighters);
  }

  advanceTime(dtSec: number): void {
    this.vfxElapsedSec += dtSec;
  }

  /** Directional camera punch: shake biased along the blow plus a micro zoom. */
  cameraPunch(dirX: number, dirY: number, strength: number, zoom: number): void {
    const len = Math.hypot(dirX, dirY);
    this.shakeDirX = len > 0.001 ? dirX / len : 0;
    this.shakeDirY = len > 0.001 ? dirY / len : -1;
    this.shakeIntensityPx = Math.min(
      MAX_SHAKE_PX + 8,
      this.shakeIntensityPx + strength,
    );
    this.cameraZoomPunch = Math.max(this.cameraZoomPunch, zoom);
  }

  registerBouncePad(graphic: Container): void {
    this.bouncePadGraphics.push(graphic);
    this.bouncePadFlashSec.push(0);
  }

  registerBarrel(graphic: Container): void {
    this.barrelGraphics.push(graphic);
  }

  clearHazardRegistrations = (): void => { this.barrelGraphics.length = 0; this.bouncePadGraphics.length = 0; this.bouncePadFlashSec.length = 0; };
  buildProjectiles(): void {
    // Pooled grenade projectile visuals (zero alloc in render).
    const fireballFrames = this.vfxFramesBySheet.get('fireball_sheet');
    for (let i = 0; i < MAX_ACTIVE_PROJECTILES; i++) {
      const container = new Container();
      container.visible = false;

      const fallback = new Graphics()
        .circle(0, 0, 14)
        .fill({ color: 0xff9100, alpha: 0.45 })
        .circle(0, 0, 9.5)
        .fill(0xffab40)
        .circle(2, 0, 5)
        .fill(PALETTE.SPARK_COLOR);
      fallback.visible = false;

      const spearTrail = new Graphics()
        .moveTo(-76, 0)
        .lineTo(-10, -11)
        .lineTo(28, 0)
        .lineTo(-10, 11)
        .closePath()
        .fill({ color: 0x00e5ff, alpha: 0.45 })
        .moveTo(-52, 0)
        .lineTo(-4, -5.5)
        .lineTo(30, 0)
        .lineTo(-4, 5.5)
        .closePath()
        .fill({ color: 0xffd54f, alpha: 0.9 })
        .moveTo(-20, 0)
        .lineTo(2, -2.5)
        .lineTo(32, 0)
        .lineTo(2, 2.5)
        .closePath()
        .fill({ color: 0xffffff, alpha: 0.98 });
      spearTrail.visible = false;

      let sprite: Sprite | null = new Sprite(
        fireballFrames !== undefined && fireballFrames.length > 0
          ? fireballFrames[0]
          : Texture.EMPTY,
      );
      sprite.anchor.set(0.5, 0.5);
      sprite.width = 44;
      sprite.height = 44;
      sprite.tint = 0xffd54f;
      sprite.visible = false;

      container.addChild(fallback);
      container.addChild(spearTrail);
      if (sprite !== null) {
        container.addChild(sprite);
      }
      this.host.combatVfxLayer.addChild(container);
      this.projectileVisuals.push({ container, fallback, spearTrail, sprite });
    }

    this.skillVfx.build(this.host.combatVfxLayer);

    // Pre-allocated animated sprite-sheet VFX pool (zero alloc in render)
    this.vfxAnimPool = new ObjectPool<PooledVfxAnim>(
      () => {
        const sprite = new Sprite(Texture.EMPTY);
        sprite.anchor.set(0.5, 0.5);
        sprite.visible = false;
        this.host.combatVfxLayer.addChild(sprite);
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
          followFighterId: 0,
          followOffsetX: 0,
          followOffsetY: 0,
          additive: false,
        };
      },
      (slot) => {
        slot.sprite.visible = false;
        slot.sprite.tint = 0xffffff;
        slot.sprite.alpha = 1;
        slot.sprite.rotation = 0;
        slot.sprite.blendMode = 'normal';
        slot.frames = null;
        slot.frameCount = 0;
        slot.elapsedSec = 0;
        slot.followFighterId = 0;
        slot.followOffsetX = 0;
        slot.followOffsetY = 0;
        slot.additive = false;
      },
      MAX_VFX_ANIM_SLOTS,
    );

    // Pre-allocated shockwave ring graphics (100px unit radius)
    for (let i = 0; i < MAX_SHOCKWAVE_RINGS; i++) {
      const graphic = new Graphics()
        .circle(0, 0, 100)
        .stroke({ color: 0xffffff, width: 4 });
      graphic.visible = false;
      this.host.combatVfxLayer.addChild(graphic);
      this.shockwaveRingVisuals.push({
        graphic,
        lifeSec: 0,
        maxLifeSec: 0.35,
        startScale: 0.2,
        endScale: 1,
        startAlpha: 0.9,
      });
    }
  }

  buildParticleSystem(): void {
    const atlasG = new Graphics();
    atlasG
      .moveTo(1, 8)
      .lineTo(8, 5)
      .lineTo(15, 8)
      .lineTo(8, 11)
      .closePath()
      .fill(0xffffff);
    atlasG
      .circle(24, 8, 7)
      .fill({ color: 0xffffff, alpha: 0.45 })
      .circle(24, 8, 4.5)
      .fill({ color: 0xffffff, alpha: 0.92 });
    atlasG
      .moveTo(35, 3)
      .lineTo(45, 5)
      .lineTo(43, 13)
      .lineTo(34, 11)
      .closePath()
      .fill(0xffffff);

    const atlasTex = this.host.renderer.generateTexture({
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
    this.host.worldContainer.addChild(container);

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

  buildDebrisSystem(): void {
    const debrisG = new Graphics()
      .moveTo(2, 1)
      .lineTo(10, 2)
      .lineTo(11, 8)
      .lineTo(4, 11)
      .lineTo(1, 6)
      .closePath()
      .fill(0xffffff);
    const tex = this.host.renderer.generateTexture({
      target: debrisG,
      frame: new Rectangle(0, 0, 12, 12),
    });
    debrisG.destroy();
    this.debrisTexture = tex;
    this.debrisSpriteTexture = tex;

    this.debrisPool = new ObjectPool<PooledDebris>(
      () => {
        const sprite = new Sprite(tex);
        sprite.anchor.set(0.5);
        sprite.visible = false;
        sprite.alpha = 0;
        this.host.debrisLayer.addChild(sprite);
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

  buildDamagePopupSystem(): void {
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
      fill: PALETTE.DANGER,
      stroke: { color: 0x0b0f17, width: 3 },
    });
    this.popupStatusStyle = new TextStyle({
      fontFamily: FONT_DISPLAY,
      fontSize: 18,
      fontWeight: '900',
      fill: 0xffffff,
      stroke: { color: 0x0b0f17, width: 3.5 },
    });

    this.buildDamagePopupPool();
  }

  syncProjectiles(projectiles: readonly ProjectileState[]): void {
    syncProjectileVisuals(
      this.projectileVisuals,
      projectiles,
      this.vfxFramesBySheet,
      this.vfxElapsedSec,
      this.host.offsetX,
      this.host.offsetY,
      this.host.scalePxPerMeter,
      this.host.scaleRatio,
      this.host.arenaHeightM ?? ARENA_HEIGHT_M,
      this.host.getPropTexture,
    );
  }

  syncGlacialWalls(fighters: readonly RagdollFighter[]): void {
    const tex = this.host.getPropTexture?.('prop_glacial_wall');
    const arenaH = this.host.arenaHeightM ?? ARENA_HEIGHT_M;
    while (this.glacialWallSprites.length < 2) {
      const s = new Sprite(tex ?? Texture.EMPTY);
      s.anchor.set(0.5, 0.5);
      s.visible = false;
      this.host.combatVfxLayer.addChild(s);
      this.glacialWallSprites.push(s);
    }
    let idx = 0;
    for (let i = 0; i < fighters.length && idx < this.glacialWallSprites.length; i++) {
      const f = fighters[i];
      if (f.glacialWallSec <= 0 || tex === undefined) continue;
      const s = this.glacialWallSprites[idx++];
      s.texture = tex;
      s.visible = true;
      s.alpha = Math.min(1, f.glacialWallSec * 1.4);
      s.position.set(
        this.host.offsetX + f.glacialWallX * this.host.scalePxPerMeter,
        this.host.offsetY + (arenaH - f.glacialWallY) * this.host.scalePxPerMeter,
      );
      const targetH = 128 * this.host.scaleRatio;
      s.scale.set(targetH / Math.max(1, tex.height));
    }
    for (let i = idx; i < this.glacialWallSprites.length; i++) {
      this.glacialWallSprites[i].visible = false;
    }
  }
  processCombatVfx(combatState: CombatSceneRenderState): void {
    for (let i = 0; i < combatState.hazardEventCount; i++) {
      const ev = combatState.hazardEvents[i];
      if (ev.kind === 'barrel_explode') {
        this.spawnVfxAnim('explosion_sheet', ev.worldX, ev.worldY, 178);
        this.spawnBurstVfx(
          ev.worldX,
          ev.worldY,
          1.8,
          PALETTE.SPARK_COLOR,
          this.getSmokeTint(),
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
        const hid = ev.hazardId;
        if (hid === 'healing_apple') {
          this.host.playSfx('pickup_buff', 90, 1);
          this.spawnVfxAnim('heal_pickup_sheet', ev.worldX, ev.worldY, 150, 0, 0x76ff03);
          this.spawnShockwaveRing(ev.worldX, ev.worldY, 1.5, 0x76ff03, 0.35, 0.25, 0.85);
          this.spawnBurstVfx(ev.worldX, ev.worldY, 0.85, 0x76ff03, 0xb9f6ca, false);
          this.spawnStatusPopup(ev.worldX, ev.worldY, '+25 HP', 0x76ff03);
        } else if (hid === 'buff_fury') {
          this.host.playSfx('pickup_buff', 90, 1);
          this.spawnShockwaveRing(ev.worldX, ev.worldY, 1.85, 0xff3d00, 0.36, 0.25, 0.9);
          this.spawnShockwaveRing(ev.worldX, ev.worldY, 1.35, 0xffab40, 0.28, 0.2, 0.85);
          this.spawnBurstVfx(ev.worldX, ev.worldY, 1.0, 0xff5252, 0xffab40, false);
          this.spawnStatusPopup(ev.worldX, ev.worldY, 'FURY +35%', 0xff5252);
        } else if (hid === 'buff_haste') {
          this.host.playSfx('pickup_buff', 90, 1.15);
          this.spawnShockwaveRing(ev.worldX, ev.worldY, 1.85, 0x00e5ff, 0.34, 0.25, 0.9);
          this.spawnBurstVfx(ev.worldX, ev.worldY, 0.95, 0x00e5ff, 0x80ffff, false);
          this.spawnStatusPopup(ev.worldX, ev.worldY, 'HASTE!', 0x00e5ff);
        } else if (hid === 'buff_shield') {
          this.host.playSfx('pickup_buff', 90, 0.92);
          this.spawnShockwaveRing(ev.worldX, ev.worldY, 1.8, 0x40c4ff, 0.38, 0.3, 0.9);
          this.spawnShockwaveRing(ev.worldX, ev.worldY, 1.3, 0xffffff, 0.26, 0.25, 0.85);
          this.spawnBurstVfx(ev.worldX, ev.worldY, 0.85, 0x40c4ff, 0xe1f5fe, false);
          this.spawnStatusPopup(ev.worldX, ev.worldY, '+30 SHIELD', 0x40c4ff);
        } else if (hid === 'pickup_spawn') {
          this.spawnShockwaveRing(ev.worldX, ev.worldY, 1.25, 0xffe082, 0.32, 0.2, 0.55);
        } else if (hid === 'supply_open') {
          this.host.playSfx('pickup_buff', 90, 1);
          this.spawnShockwaveRing(ev.worldX, ev.worldY, 1.9, 0xffd54f, 0.36, 0.25, 0.85);
          this.spawnBurstVfx(ev.worldX, ev.worldY, 0.9, 0xffd54f, 0xffffff, false);
        } else if (hid === 'teleport') {
          this.host.playSfx('teleport', 120, 1);
          this.spawnShockwaveRing(ev.worldX, ev.worldY, 1.75, 0x00e5ff, 0.3, 0.2, 0.9);
          this.spawnShockwaveRing(ev.worldX, ev.worldY, 1.25, 0xea80fc, 0.25, 0.2, 0.85);
        } else if (hid === 'bumper_boing') {
          this.host.playSfx('bumper_boing', 90, 1);
          this.spawnShockwaveRing(ev.worldX, ev.worldY, 1.4, 0x00e5ff, 0.24, 0.3, 0.8);
        } else if (hid === 'crumble_crack') {
          this.host.playSfx('crumble_crack', 120, 0.8, 1.3);
          this.spawnVfxAnim('smoke_poof_sheet', ev.worldX, ev.worldY, 92, 0, this.getSmokeTint());
        } else if (hid === 'lava_burn' || hid === 'lava_surge_tick') {
          this.host.playSfx('hit', 120, 1.1, 0.7);
          this.spawnBurstVfx(ev.worldX, ev.worldY, 1.15, 0xff7043, 0xffd54f, true);
        } else if (hid === 'laser_gate_fire') {
          this.host.playSfx('laser_gate', 120, 0.9);
          this.spawnShockwaveRing(ev.worldX, ev.worldY, 1.6, 0xea80fc, 0.28, 0.2, 0.85);
          this.spawnBurstVfx(ev.worldX, ev.worldY, 0.9, 0xea80fc, 0x80ffff, false);
        } else if (hid === 'meteor_impact') {
          this.host.playSfx('meteor_impact', 110, 1.0);
          this.spawnVfxAnim('meteor_impact_sheet', ev.worldX, ev.worldY, 270, 0, 0xffab40);
          this.spawnVfxAnim('seismic_crack_sheet', ev.worldX, 1.22, 220, 0, 0xff9100);
          this.spawnShockwaveRing(ev.worldX, ev.worldY, 2.5, 0xff7043, 0.4, 0.15, 0.95);
          this.spawnBurstVfx(ev.worldX, ev.worldY, 1.6, 0xffab40, 0xff5722, true);
          this.cameraPunch(0, -1, 10, 0.02);
        } else if (
          hid === 'meteor_warn' ||
          hid === 'supply_warn' ||
          hid === 'lava_surge_warn' ||
          hid === 'wind_gust_warn' ||
          hid === 'rift_pulse_warn' ||
          hid === 'laser_gate_warn' ||
          hid === 'laser_gate_off' ||
          hid === 'pickup_taken'
        ) {
          // Visualized directly by MapEventRenderer without spurious explosion VFX.
        } else if (hid === 'nuke_grenade') {
          this.spawnShockwaveRing(
            ev.worldX,
            ev.worldY,
            Math.max(2.8, ev.intensity * 1.15),
            0xff6d00,
            0.48,
            0.14,
            1,
          );
          this.spawnShockwaveRing(
            ev.worldX,
            ev.worldY,
            Math.max(2.0, ev.intensity * 0.8),
            0xffd54f,
            0.36,
            0.1,
            0.9,
          );
          this.spawnVfxAnim(
            'explosion_sheet',
            ev.worldX,
            ev.worldY,
            235,
            0,
            0xff9100,
          );
          this.spawnVfxAnim(
            'nuke_mushroom_sheet',
            ev.worldX,
            ev.worldY,
            260,
            0,
            0xffd54f,
          );
          this.spawnBurstVfx(
            ev.worldX,
            ev.worldY,
            2.0,
            0xffd54f,
            0xff6d00,
            true,
          );
          this.spawnArmorShards(ev.worldX, ev.worldY, 10, 1.9);
          this.spawnDebrisBurst(ev.worldX, ev.worldY, 10, 1.9, 0xff6d00);
          this.cameraPunch(0, -1, 13, 0.025);
        } else {
          if (hid === 'mini_grenade') {
            this.spawnVfxAnim('smoke_poof_sheet', ev.worldX, ev.worldY, 96, 0, this.getSmokeTint());
          }
          this.spawnVfxAnim(
            'explosion_sheet',
            ev.worldX,
            ev.worldY,
            170,
            0,
            0x80f0ff,
          );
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
        }
      } else if (ev.kind === 'spike_kill') {
        this.spawnVfxAnim(
          'hit_spark_sheet',
          ev.worldX,
          ev.worldY,
          108,
          0,
          0xffab40,
        );
        this.spawnBurstVfx(
          ev.worldX,
          ev.worldY,
          0.95,
          HAZARD_PALETTE.SPIKE_PIT_CAUTION,
          this.getSmokeTint(),
          true,
        );
      } else if (ev.kind === 'wall_slam') {
        this.spawnVfxAnim('smoke_poof_sheet', ev.worldX, ev.worldY, 92, 0, this.getSmokeTint());
        this.spawnBurstVfx(
          ev.worldX,
          ev.worldY,
          clamp(ev.intensity, 0.6, 1.8),
          PALETTE.SPARK_COLOR,
          this.getSmokeTint(),
          true,
        );
        this.spawnDebrisBurst(
          ev.worldX,
          ev.worldY,
          4,
          ev.intensity,
          PALETTE.ARENA_BORDER,
        );
        this.host.playSfx('hit', 90, 1.15);
      } else if (ev.kind === 'parry') {
        this.spawnShockwaveRing(
          ev.worldX,
          ev.worldY,
          1.8,
          PALETTE.PLAYER_ACCENT,
          0.32,
          0.15,
          1,
        );
        this.spawnVfxAnim('hit_spark_sheet', ev.worldX, ev.worldY, 132, 0, 0xfff59d);
        this.spawnBurstVfx(
          ev.worldX,
          ev.worldY,
          1.2,
          PALETTE.PLAYER_ACCENT,
          PALETTE.PLAYER_OUTLINE,
          true,
        );
        this.host.playSfx('parry_clang', 100, 1.05);
        this.skillVfx.handleParryHit(ev.worldX, ev.worldY);
      } else if (ev.kind === 'skill_blast') {
        this.skillVfx.handleEvent(ev);
      } else if (ev.kind === 'ultimate') {
        this.skillVfx.handleEvent(ev);
      } else if (ev.kind === 'ko') {
        this.spawnVfxAnim('explosion_sheet', ev.worldX, ev.worldY, 220, 0, 0xffd54f);
        this.spawnShockwaveRing(
          ev.worldX,
          ev.worldY,
          4.2,
          PALETTE.PLAYER_ACCENT,
          0.55,
          0.1,
          1,
        );
        this.spawnBurstVfx(
          ev.worldX,
          ev.worldY,
          2,
          PALETTE.PLAYER_ACCENT,
          PALETTE.PLAYER_OUTLINE,
          true,
        );
        this.cameraPunch(0, -1, 14, 0.035);
      } else if (ev.kind === 'bounce') {
        for (let b = 0; b < BOUNCE_PAD_DEFS.length; b++) {
          if (BOUNCE_PAD_DEFS[b].id === ev.hazardId) {
            this.bouncePadFlashSec[b] = BOUNCE_PAD_COOLDOWN_SEC;
          }
        }
        this.spawnVfxAnim(
          'smoke_poof_sheet',
          ev.worldX,
          ev.worldY + 0.12,
          82,
          0,
          0xe0f7fa,
        );
        this.spawnBurstVfx(
          ev.worldX,
          ev.worldY,
          0.55,
          HAZARD_PALETTE.BOUNCE_PAD_ACCENT,
          this.getSmokeTint(),
          false,
        );
      }
    }

    const damageCount = combatState.damageEventCount ?? 0;
    const damageEvents = combatState.damageEvents;
    if (damageEvents !== undefined) {
      for (let i = 0; i < damageCount; i++) {
        const dv = damageEvents[i];
        if (dv.isPlayerTarget) {
          this.host.playSfx('player_hurt', 260);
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
  }

  /** Chef's Wrath: fling 6-8 mini pans that bounce and spin on the floor. */
  spawnPanDebris(
    worldX: number,
    worldY: number,
    count: number,
    intensity: number,
  ): void {
    if (this.debrisPool === null) {
      return;
    }
    const clamped = clamp(intensity, 0.6, 2);
    const screenX = this.host.offsetX + worldX * this.host.scalePxPerMeter;
    const screenY = this.host.offsetY + ((this.host.arenaHeightM ?? ARENA_HEIGHT_M) - worldY) * this.host.scalePxPerMeter;
    const panTex = this.host.getPanTexture?.() ?? this.debrisSpriteTexture;
    for (let i = 0; i < count; i++) {
      if (this.debrisPool.activeCount >= MAX_DEBRIS_ITEMS) {
        break;
      }
      const d = this.debrisPool.acquire();
      const angle = -Math.PI * 0.9 + Math.random() * Math.PI * 0.8;
      const speed =
        (120 + Math.random() * 190) * clamped * this.host.scaleRatio;
      d.vx = Math.cos(angle) * speed;
      d.vy = Math.sin(angle) * speed * 0.6 + 90 * this.host.scaleRatio;
      d.angularVelocity =
        (Math.random() > 0.5 ? 1 : -1) * (12 + Math.random() * 12);
      d.maxLifeSec = 0.75 + Math.random() * 0.35;
      d.lifeSec = d.maxLifeSec;
      d.baseScale = (0.38 + Math.random() * 0.2) * this.host.scaleRatio;
      d.gravityScale = 1.1;
      d.sprite.visible = true;
      d.sprite.alpha = 1;
      d.sprite.texture = panTex ?? Texture.EMPTY;
      d.sprite.position.set(screenX, screenY);
      d.sprite.scale.set(d.baseScale);
      d.sprite.rotation = Math.random() * Math.PI * 2;
      d.sprite.tint = i % 2 === 0 ? 0xffd54f : 0xffab40;
      this.activeDebris.push(d);
    }
  }

  handleImpactEvents(
    physics: PhysicsWorld,
    hitEvents: readonly ImpactEvent[],
    hitEventCount: number,
  ): void {
    for (let i = 0; i < hitEventCount; i++) {
      const ev = hitEvents[i];
      const speedNorm = ev.isCrit
        ? clamp((ev.relSpeed - 5) / 10, 0, 1)
        : clamp((ev.relSpeed - 2) / 8, 0, 1);
      const impactShake = ev.isCrit ? 12 + speedNorm * 10 : 4 + speedNorm * 8;
      const target = physics.findFighterById(ev.targetFighterId);
      let dirX = 0;
      let dirY = -1;
      if (target !== null) {
        const vel = target.bodies.torso.getLinearVelocity();
        const len = Math.hypot(vel.x, vel.y);
        if (len > 0.2) {
          dirX = vel.x / len;
          dirY = vel.y / len;
        }
      }
      this.cameraPunch(dirX, dirY, impactShake, ev.isCrit ? 0.02 : 0);
      this.host.triggerHitFlash(ev.targetFighterId);

      this.spawnVfxAnim(
        'hit_spark_sheet',
        ev.worldX,
        ev.worldY,
        ev.isCrit ? 132 : 90,
        (i * 1.15 + this.vfxElapsedSec * 3.1) % (Math.PI * 2),
        ev.isCrit ? 0xfff59d : 0xffffff,
      );

      if (ev.isCrit) {
        const critTarget = physics.findFighterById(ev.targetFighterId);
        if (critTarget !== null) {
          const slashRot = -Math.atan2(
            ev.worldY - critTarget.bodies.torso.getPosition().y,
            ev.worldX - critTarget.bodies.torso.getPosition().x,
          );
          this.spawnVfxAnim(
            'slash_arc_sheet',
            ev.worldX,
            ev.worldY,
            120,
            slashRot,
          );
        }
      }

      this.spawnBurstVfx(
        ev.worldX,
        ev.worldY,
        ev.intensity,
        PALETTE.SPARK_COLOR,
        this.getSmokeTint(),
        false,
      );

      if (ev.isCrit) {
        this.host.triggerWeaponCritFlash(
          ev.targetFighterId,
          ev.worldX,
          ev.worldY,
        );
        this.spawnArmorShards(ev.worldX, ev.worldY, 7, ev.intensity);
        this.spawnDebrisBurst(
          ev.worldX,
          ev.worldY,
          3,
          ev.intensity,
          PALETTE.PLAYER_ACCENT,
        );
      }
    }
  }

  updateAnimations(dtSec: number): void {
    this.skillVfx.update(dtSec);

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
      // Follow slots re-anchor to their fighter's torso; the rest stay static.
      const anchor = this.resolveFollowAnchor(anim);
      if (anchor !== null) {
        anim.sprite.position.set(
          this.host.offsetX + (anchor.x + anim.followOffsetX) * this.host.scalePxPerMeter,
          this.host.offsetY +
            ((this.host.arenaHeightM ?? ARENA_HEIGHT_M) -
              (anchor.y + anim.followOffsetY)) *
              this.host.scalePxPerMeter,
        );
      } else {
        anim.sprite.position.set(
          this.host.offsetX + anim.worldX * this.host.scalePxPerMeter,
          this.host.offsetY +
            ((this.host.arenaHeightM ?? ARENA_HEIGHT_M) - anim.worldY) *
              this.host.scalePxPerMeter,
        );
      }
      anim.sprite.scale.set(
        anim.baseScaleX * this.host.scaleRatio,
        anim.baseScaleY * this.host.scaleRatio,
      );
    }
  }

  /**
   * Live torso position for a follow slot. Reuses one scratch point so the hot
   * loop never allocates; returns null when the slot is static or the fighter
   * is gone (the sprite then falls back to its spawn point).
   */
  private readonly followAnchor = { x: 0, y: 0 };

  private resolveFollowAnchor(anim: PooledVfxAnim): { x: number; y: number } | null {
    const followId = anim.followFighterId;
    if (followId <= 0) {
      return null;
    }
    const fighters = this.skillVfxFighters;
    if (fighters === null) {
      return null;
    }
    for (let i = 0; i < fighters.length; i++) {
      const fighter = fighters[i];
      if (
        fighter.fighterId !== followId ||
        fighter.dead ||
        fighter.destroyed
      ) {
        continue;
      }
      const torsoPos = fighter.bodies.torso.getPosition();
      this.followAnchor.x = torsoPos.x;
      this.followAnchor.y = torsoPos.y;
      return this.followAnchor;
    }
    return null;
  }

  updateBarrelAnimations(physics: PhysicsWorld): void {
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

  updateBouncePadAnimations(dtSec: number): void {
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

  updateShakeAndParticles(dtSec: number): void {
    if (this.shakeIntensityPx > 0.05 || this.cameraZoomPunch > 0.0005) {
      const bias = this.shakeIntensityPx * 0.65;
      const shakeX =
        this.shakeDirX * bias +
        (Math.random() * 2 - 1) * this.shakeIntensityPx * 0.55;
      const shakeY =
        this.shakeDirY * bias +
        (Math.random() * 2 - 1) * this.shakeIntensityPx * 0.55;
      const zoom = 1 + this.cameraZoomPunch;
      this.host.worldContainer.scale.set(zoom);
      this.host.worldContainer.position.set(
        shakeX + (1 - zoom) * this.host.viewportWidth * 0.5,
        shakeY + (1 - zoom) * this.host.viewportHeight * 0.5,
      );
      this.shakeIntensityPx *= Math.exp(-SHAKE_DECAY_PER_SEC * dtSec);
      this.cameraZoomPunch *= Math.exp(-18 * dtSec);
    } else if (
      this.shakeIntensityPx !== 0 ||
      this.cameraZoomPunch !== 0 ||
      this.host.worldContainer.position.x !== 0 ||
      this.host.worldContainer.position.y !== 0 ||
      this.host.worldContainer.scale.x !== 1
    ) {
      this.shakeIntensityPx = 0;
      this.cameraZoomPunch = 0;
      this.host.worldContainer.scale.set(1);
      this.host.worldContainer.position.set(0, 0);
    }

    if (this.particlePool === null || this.activeParticles.length === 0) {
      return;
    }

    const gravityPx = 420 * this.host.scaleRatio;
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

  updateDebris(dtSec: number): void {
    if (this.debrisPool === null || this.activeDebris.length === 0) {
      return;
    }

    const gravityPx = 420 * this.host.scaleRatio;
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

  updateDamagePopups(dtSec: number): void {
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
        (popup.popScale + (1 - popup.popScale) * scaleT) *
        this.host.scaleRatio;
      popup.text.scale.set(currentScale);
      popup.text.alpha = t < 0.55 ? 1 : (1 - t) / 0.45;
      i += 1;
    }
  }

  resetEffects(): void {
    this.shakeIntensityPx = 0;
    this.shakeDirX = 0;
    this.shakeDirY = 0;
    this.cameraZoomPunch = 0;
    this.vfxElapsedSec = 0;
    this.host.worldContainer.scale.set(1);
    this.host.worldContainer.position.set(0, 0);

    this.skillVfx.reset();

    for (let i = 0; i < this.projectileVisuals.length; i++) {
      this.projectileVisuals[i].container.visible = false;
      this.projectileVisuals[i].spearTrail.visible = false;
    }

    for (let i = 0; i < this.shockwaveRingVisuals.length; i++) {
      this.shockwaveRingVisuals[i].graphic.visible = false;
      this.shockwaveRingVisuals[i].lifeSec = 0;
    }

    this.activeParticles.length = 0;
    this.particlePool?.releaseAll();

    this.activeVfxAnims.length = 0;
    this.vfxAnimPool?.releaseAll();

    this.activeDebris.length = 0;
    this.debrisPool?.releaseAll();

    this.activeDamagePopups.length = 0;
    this.damagePopupPool?.releaseAll();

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
  }

  destroy(): void {
    this.skillVfx.destroy();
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
  }
}

export interface VfxRendererHost {
  readonly worldContainer: Container;
  readonly combatVfxLayer: Container;
  readonly debrisLayer: Container;
  readonly damagePopupLayer: Container;
  readonly renderer: Renderer;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly scalePxPerMeter: number;
  readonly scaleRatio: number;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  readonly arenaHeightM?: number;
  playSfx(
    id: SfxId,
    minIntervalMs?: number,
    volumeScale?: number,
    rate?: number,
  ): void;
  triggerHitFlash(fighterId: number): void;
  triggerWeaponScalePunch(
    fighterId: number,
    scale: number,
    durationSec: number,
  ): void;
  triggerWeaponSpin(fighterId: number, durationSec: number): void;
  triggerAfterimage(fighterId: number): void;
  getPanTexture?(): Texture | null;
  getPropTexture?(id: PropAssetId): Texture | undefined;
  getMapSmokeTint?(): number;
  triggerWeaponCritFlash(
    targetFighterId: number,
    worldX: number,
    worldY: number,
  ): void;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}
