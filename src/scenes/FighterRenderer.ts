import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import {
  ARENA_HEIGHT_M,
  ARM_HEIGHT_M,
  ARM_WIDTH_M,
  HEAD_RADIUS_M,
  LEG_HEIGHT_M,
  LEG_WIDTH_M,
  PALETTE,
  PIXELS_PER_METER,
  TORSO_HEIGHT_M,
  TORSO_WIDTH_M,
  ULTIMATE_MAX,
  WEAPON_HEIGHT_M,
  WEAPON_WIDTH_M,
  resolveFighterColors,
  type ColorblindMode,
  type WeaponId,
} from '../config/constants';
import type {
  FighterPartId,
  FighterSkinId,
} from '../config/assetPaths';
import { WEAPONS } from '../config/weapons';
import type { PhysicsWorld } from '../core/PhysicsWorld';
import type { RagdollFighter } from '../core/RagdollFactory';

const WEAPON_GRIP_ANCHOR_X = 0.1;
const WEAPON_GRIP_ANCHOR_Y = 0.5;
const WEAPON_PHYSICS_GRIP_OFFSET_RATIO = 0.42;
const WEAPON_VISUAL_SCALE = 1.38;
const SWING_TRAIL_CAPACITY = 10;
const SWING_TRAIL_MIN_ANG_VEL = 2.0;
const CRIT_WEAPON_FLASH_SEC = 0.16;
const HIT_FLASH_SEC = 0.13;
const SCARF_SEGMENTS = 8;
const GHOST_COUNT = 3;
const GHOST_LIFE_SEC = 0.24;
const scarfXs = new Float64Array(SCARF_SEGMENTS + 1);
const scarfYs = new Float64Array(SCARF_SEGMENTS + 1);

const WEAPON_TRAIL_COLORS: Record<WeaponId, { outer: number; inner: number }> = {
  knight_sword: { outer: 0xb2ebf2, inner: 0xffffff },
  long_spear: { outer: 0x80deea, inner: 0xffffff },
  war_hammer: { outer: 0xff9100, inner: 0xfff59d },
  frying_pan: { outer: 0xffab40, inner: 0xffe082 },
  laser_sword: { outer: 0x00e5ff, inner: 0xe0ffff },
  grenade_launcher: { outer: 0xffd54f, inner: 0xfff8e1 },
  shadow_scythe: { outer: 0x9c64ff, inner: 0xff6ad5 },
  rocket_gauntlet: { outer: 0xff7043, inner: 0xffd54f },
  tesla_staff: { outer: 0xffee58, inner: 0x80ffff },
  storm_chakram: { outer: 0x26e0c8, inner: 0xe0f7fa },
  frost_scepter: { outer: 0x81d4fa, inner: 0xffffff },
  gravity_railgun: { outer: 0x9c6ade, inner: 0xea80fc },
};

/**
 * Weapon weight shows in the trail: light blades leave a long bright arc,
 * heavy heads a short thick one, ranged arms a medium in-between streak.
 */
const SWING_TRAIL_LIFE_BY_WEAPON: Record<WeaponId, number> = {
  knight_sword: 0.22,
  long_spear: 0.2,
  war_hammer: 0.14,
  frying_pan: 0.15,
  laser_sword: 0.24,
  grenade_launcher: 0.13,
  shadow_scythe: 0.22,
  rocket_gauntlet: 0.17,
  tesla_staff: 0.18,
  storm_chakram: 0.19,
  frost_scepter: 0.2,
  gravity_railgun: 0.12,
};

const SWING_TRAIL_WIDTH_BY_WEAPON: Record<WeaponId, number> = {
  knight_sword: 4.2,
  long_spear: 3.4,
  war_hammer: 7.5,
  frying_pan: 6.5,
  laser_sword: 5.4,
  grenade_launcher: 3.6,
  shadow_scythe: 5.2,
  rocket_gauntlet: 6.8,
  tesla_staff: 4.0,
  storm_chakram: 4.6,
  frost_scepter: 4.2,
  gravity_railgun: 3.2,
};

interface FighterColors {
  primary: number;
  accent: number;
  outline: number;
}

function shade(color: number, factor: number): number {
  const r = Math.round(Math.min(255, ((color >> 16) & 0xff) * factor));
  const g = Math.round(Math.min(255, ((color >> 8) & 0xff) * factor));
  const b = Math.round(Math.min(255, (color & 0xff) * factor));
  return (r << 16) | (g << 8) | b;
}

export interface FighterVisual {
  fighter: RagdollFighter;
  torso: Container;
  head: Container;
  visor: Graphics;
  leftArm: Container;
  rightArm: Container;
  leftLeg: Container;
  rightLeg: Container;
  primaryColor: number;
  accentColor: number;
  weapon: Container | null;
  weaponTintTarget: Sprite | Graphics | null;
  weaponId: WeaponId;
  weaponCritFlashSec: number;
  swingTrail: Graphics | null;
  scarf: Graphics | null;
  buffAura: Graphics;
  stunOrbit: Container | null;
  flashOverlay: Graphics | null;
  hitFlashSec: number;
  weaponPunchSec: number;
  weaponPunchDurationSec: number;
  weaponPunchScale: number;
  weaponSpinSec: number;
  weaponSpinDurationSec: number;
  afterimageSec: number;
  afterimageCaptureSec: number;
  afterimageCount: number;
  ghosts: Graphics[];
  ghostXs: Float64Array;
  ghostYs: Float64Array;
  ghostAngles: Float64Array;
  ghostLife: Float64Array;
  trailTipXs: Float64Array;
  trailTipYs: Float64Array;
  trailBaseXs: Float64Array;
  trailBaseYs: Float64Array;
  trailAges: Float64Array;
  trailHead: number;
  trailCount: number;
}

/**
 * Stylized vector ragdolls: layered cel-shaded armour plates, glowing visors,
 * chest cores, shoulder pads, scarves that trail the ragdoll velocity, hit
 * flashes, stun stars and i-frame blinking. Zero allocations per frame.
 */
export class FighterRenderer {
  private readonly fighterVisuals: FighterVisual[] = [];
  private readonly fighterVisualsById = new Map<number, FighterVisual>();
  private readonly trailFillStyle = { color: 0xffffff, alpha: 0.5 };
  private readonly trailStrokeStyle = { color: 0xffffff, width: 3, alpha: 0.8 };
  private readonly scarfFillStyle = { color: 0xffffff, alpha: 0.58 };
  private readonly scarfStrokeStyle = { color: 0x081018, width: 1, alpha: 0.5 };
  private elapsedSec = 0;

  constructor(private readonly host: FighterRendererHost) {}

  sync(physics: PhysicsWorld): void {
    for (let i = this.fighterVisuals.length - 1; i >= 0; i--) {
      if (this.fighterVisuals[i].fighter.destroyed) {
        this.destroyFighterVisualAt(i);
      }
    }

    for (let i = 0; i < physics.allFighters.length; i++) {
      const fighter = physics.allFighters[i];
      if (fighter.destroyed || this.fighterVisualsById.has(fighter.fighterId)) {
        continue;
      }
      const visual = this.createFighterVisual(fighter);
      this.applyVisualScale(visual, this.host.scaleRatio);
      this.fighterVisuals.push(visual);
      this.fighterVisualsById.set(fighter.fighterId, visual);

      // Scarf sits behind the body.
      if (visual.scarf !== null) {
        this.host.fightersLayer.addChild(visual.scarf);
      }
      this.host.fightersLayer.addChild(visual.buffAura);
      for (let g = 0; g < visual.ghosts.length; g++) {
        this.host.fightersLayer.addChild(visual.ghosts[g]);
      }
      this.host.fightersLayer.addChild(visual.leftLeg);
      this.host.fightersLayer.addChild(visual.rightLeg);
      this.host.fightersLayer.addChild(visual.leftArm);
      this.host.fightersLayer.addChild(visual.torso);
      this.host.fightersLayer.addChild(visual.head);
      this.host.fightersLayer.addChild(visual.rightArm);
      if (visual.flashOverlay !== null) {
        this.host.fightersLayer.addChild(visual.flashOverlay);
      }
      if (visual.swingTrail !== null) {
        this.host.fightersLayer.addChild(visual.swingTrail);
      }
      if (visual.weapon !== null) {
        this.host.fightersLayer.addChild(visual.weapon);
      }
      if (visual.stunOrbit !== null) {
        this.host.fightersLayer.addChild(visual.stunOrbit);
      }
    }
  }

  render(dtSec: number): void {
    this.elapsedSec += dtSec;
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

      // Gentle idle breathing: a 1-2px bob on the upper body when standing.
      const torsoVel = b.torso.getLinearVelocity();
      const idle =
        !f.dead &&
        f.grounded &&
        Math.abs(torsoVel.x) < 0.6 &&
        Math.abs(torsoVel.y) < 0.6 &&
        f.stunTimerSec <= 0;
      const bob = idle
        ? Math.sin(this.elapsedSec * 2.1 + f.fighterId * 1.7) *
          1.6 *
          this.host.scaleRatio
        : 0;
      if (bob !== 0) {
        v.torso.y += bob;
        v.head.y += bob;
        v.leftArm.y += bob;
        v.rightArm.y += bob;
      }

      if (v.weapon !== null && f.weaponBody !== null) {
        this.syncBodyGraphic(f.weaponBody, v.weapon);
        if (v.weaponCritFlashSec > 0) {
          v.weaponCritFlashSec = Math.max(0, v.weaponCritFlashSec - dtSec);
        }
        const flashFrac =
          v.weaponCritFlashSec > 0
            ? v.weaponCritFlashSec / CRIT_WEAPON_FLASH_SEC
            : 0;
        let scaleMult = this.host.scaleRatio * (1 + 0.14 * flashFrac);
        if (v.weaponPunchSec > 0) {
          const t = v.weaponPunchSec / v.weaponPunchDurationSec;
          scaleMult *= 1 + (v.weaponPunchScale - 1) * t;
          v.weaponPunchSec = Math.max(0, v.weaponPunchSec - dtSec);
        }
        if (v.weaponSpinSec > 0) {
          const t = 1 - v.weaponSpinSec / v.weaponSpinDurationSec;
          v.weapon.rotation =
            -f.weaponBody.getAngle() + t * Math.PI * 2;
          scaleMult *= 1 + 0.55 * Math.sin(t * Math.PI);
          v.weaponSpinSec = Math.max(0, v.weaponSpinSec - dtSec);
        }
        v.weapon.scale.set(scaleMult);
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
      this.updateScarf(v, f);
      this.updateAfterimages(v, f, dtSec);

      // Hit flash overlay on the torso.
      if (v.hitFlashSec > 0) {
        v.hitFlashSec = Math.max(0, v.hitFlashSec - dtSec);
      }
      if (v.flashOverlay !== null) {
        const torsoPos = b.torso.getPosition();
        const mapH = this.host.arenaHeightM ?? ARENA_HEIGHT_M;
        v.flashOverlay.position.set(
          this.host.offsetX + torsoPos.x * this.host.scalePxPerMeter,
          this.host.offsetY +
            (mapH - torsoPos.y) * this.host.scalePxPerMeter,
        );
        v.flashOverlay.rotation = -b.torso.getAngle();
        v.flashOverlay.alpha =
          v.hitFlashSec > 0 ? v.hitFlashSec / HIT_FLASH_SEC : 0;
        v.flashOverlay.visible = v.hitFlashSec > 0;
      }

      // Stun stars orbit the head while stunned.
      if (v.stunOrbit !== null) {
        const stunned = f.stunTimerSec > 0 && !f.dead;
        v.stunOrbit.visible = stunned;
        if (stunned) {
          const headPos = b.head.getPosition();
          const mapH = this.host.arenaHeightM ?? ARENA_HEIGHT_M;
          v.stunOrbit.position.set(
            this.host.offsetX + headPos.x * this.host.scalePxPerMeter,
            this.host.offsetY +
              (mapH - headPos.y) * this.host.scalePxPerMeter -
              22 * this.host.scaleRatio,
          );
          const base = this.elapsedSec * 5.4 + f.fighterId;
          for (let s = 0; s < v.stunOrbit.children.length; s++) {
            const star = v.stunOrbit.children[s];
            const a = base + (s * Math.PI * 2) / 3;
            star.position.set(
              Math.cos(a) * 17 * this.host.scaleRatio,
              Math.sin(a) * 6 * this.host.scaleRatio,
            );
            star.rotation = a;
          }
        }
      }

      if (!f.dead && (f.shieldHp > 0 || f.furyTimerSec > 0 || f.hasteTimerSec > 0)) {
        v.buffAura.visible = true;
        v.buffAura.position.set(v.torso.x, v.torso.y);
        v.buffAura.clear();
        const pulse = 0.5 + 0.5 * Math.sin(this.elapsedSec * 8 + f.fighterId);
        if (f.shieldHp > 0) {
          const r = 40 * f.scale;
          v.buffAura
            .circle(0, 0, r)
            .fill({ color: 0x40c4ff, alpha: 0.1 + 0.06 * pulse })
            .stroke({ color: 0x80d8ff, width: 2.5, alpha: 0.55 + 0.3 * pulse });
        }
        if (f.furyTimerSec > 0) {
          const r = 34 * f.scale + pulse * 4;
          v.buffAura
            .circle(0, 0, r)
            .stroke({ color: 0xff3d00, width: 3, alpha: 0.65 + 0.25 * pulse });
        }
        if (f.hasteTimerSec > 0) {
          const r = 30 * f.scale;
          const baseA = this.elapsedSec * 7;
          v.buffAura
            .arc(0, 0, r, baseA, baseA + 1.5)
            .stroke({ color: 0x00e5ff, width: 2.6, alpha: 0.8 })
            .arc(0, 0, r, baseA + Math.PI, baseA + Math.PI + 1.5)
            .stroke({ color: 0x00e5ff, width: 2.6, alpha: 0.8 });
        }
      } else {
        v.buffAura.visible = false;
      }

      const aliveAlpha =
        f.isPlayer && f.invulnTimerSec > 0
          ? Math.floor(f.invulnTimerSec * 20) % 2 === 0
            ? 0.4
            : 1
          : 1;
      this.setFighterVisualAlpha(v, f.dead ? 0.55 : aliveAlpha);
      const flashTint = v.hitFlashSec > 0 ? 0xfff3d0 : 0xffffff;
      this.setFighterVisualTint(v, f.dead ? 0x8a94a6 : flashTint);

      if (f.stunTimerSec > 0) {
        v.visor.tint = 0xff5252;
      } else if (f.parryTimerSec > 0) {
        v.visor.tint = 0x80ffff;
      } else if (
        f.activeUltimate !== null ||
        f.ultimateDelaySec > 0 ||
        f.ultimateActiveSec > 0
      ) {
        v.visor.tint =
          Math.floor(this.elapsedSec * 18) % 2 === 0 ? 0xfff176 : 0xffffff;
      } else if (f.ultimateGauge >= ULTIMATE_MAX) {
        v.visor.tint = 0xffd54f;
      } else {
        v.visor.tint = v.accentColor;
      }
    }
  }

  applyVisualScaleAll(): void {
    for (let i = 0; i < this.fighterVisuals.length; i++) {
      this.applyVisualScale(this.fighterVisuals[i], this.host.scaleRatio);
    }
  }

  destroyAll(): void {
    for (let i = this.fighterVisuals.length - 1; i >= 0; i--) {
      this.destroyFighterVisualAt(i);
    }
    this.fighterVisualsById.clear();
  }

  resetEffects(): void {
    for (let i = 0; i < this.fighterVisuals.length; i++) {
      const v = this.fighterVisuals[i];
      this.setFighterVisualAlpha(v, 1);
      this.setFighterVisualTint(v, 0xffffff);
      if (v.weapon !== null) {
        v.weapon.scale.set(this.host.scaleRatio);
      }
      v.weaponCritFlashSec = 0;
      v.hitFlashSec = 0;
      v.visor.tint = v.accentColor;
      if (v.weaponTintTarget !== null) {
        v.weaponTintTarget.tint = 0xffffff;
      }
      if (v.flashOverlay !== null) {
        v.flashOverlay.visible = false;
        v.flashOverlay.alpha = 0;
      }
      if (v.stunOrbit !== null) {
        v.stunOrbit.visible = false;
      }
      v.buffAura.visible = false;
      v.buffAura.clear();
      v.trailCount = 0;
      v.swingTrail?.clear();
    }
  }

  triggerHitFlash(fighterId: number): void {
    const visual = this.fighterVisualsById.get(fighterId);
    if (visual !== undefined) {
      visual.hitFlashSec = HIT_FLASH_SEC;
    }
  }

  triggerWeaponScalePunch(
    fighterId: number,
    scale: number,
    durationSec: number,
  ): void {
    const visual = this.fighterVisualsById.get(fighterId);
    if (visual === undefined) {
      return;
    }
    visual.weaponPunchScale = Math.max(1, scale);
    visual.weaponPunchDurationSec = Math.max(0.05, durationSec);
    visual.weaponPunchSec = visual.weaponPunchDurationSec;
  }

  triggerWeaponSpin(fighterId: number, durationSec: number): void {
    const visual = this.fighterVisualsById.get(fighterId);
    if (visual === undefined) {
      return;
    }
    visual.weaponSpinDurationSec = Math.max(0.1, durationSec);
    visual.weaponSpinSec = visual.weaponSpinDurationSec;
  }

  triggerAfterimage(fighterId: number): void {
    const visual = this.fighterVisualsById.get(fighterId);
    if (visual === undefined) {
      return;
    }
    visual.afterimageSec = 0.3;
    visual.afterimageCaptureSec = 0;
    visual.afterimageCount = 0;
  }

  triggerWeaponCritFlash(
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
      bestVisual.weapon.scale.set(this.host.scaleRatio * 1.14);
      if (bestVisual.weaponTintTarget !== null) {
        bestVisual.weaponTintTarget.tint =
          bestVisual.weaponId === 'laser_sword' ? 0x80ffff : 0xfff59d;
      }
    }
  }

  rebuildWeaponVisual(fighterId: number, weaponId: WeaponId): void {
    const visual = this.fighterVisualsById.get(fighterId);
    if (visual === undefined) {
      return;
    }

    if (visual.weapon !== null) {
      this.detachAndDestroyContainer(visual.weapon);
      visual.weapon = null;
      visual.weaponTintTarget = null;
    }

    if (visual.fighter.weaponBody !== null) {
      const built = this.buildWeaponVisual(weaponId);
      built.root.scale.set(this.host.scaleRatio);
      visual.weapon = built.root;
      visual.weaponTintTarget = built.tintTarget;
      visual.weaponId = weaponId;
      visual.weaponCritFlashSec = 0;
      visual.trailCount = 0;
      visual.swingTrail?.clear();
      const rightArmIdx = this.host.fightersLayer.children.indexOf(
        visual.rightArm,
      );
      if (rightArmIdx >= 0) {
        this.host.fightersLayer.addChildAt(built.root, rightArmIdx + 1);
      } else {
        this.host.fightersLayer.addChild(built.root);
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

    this.detachAndDestroyContainer(v.leftLeg);
    this.detachAndDestroyContainer(v.rightLeg);
    this.detachAndDestroyContainer(v.leftArm);
    this.detachAndDestroyContainer(v.torso);
    this.detachAndDestroyContainer(v.head);
    this.detachAndDestroyContainer(v.rightArm);
    if (v.weapon !== null) this.detachAndDestroyContainer(v.weapon);
    if (v.swingTrail !== null) this.detachAndDestroyGraphic(v.swingTrail);
    if (v.scarf !== null) this.detachAndDestroyGraphic(v.scarf);
    this.detachAndDestroyGraphic(v.buffAura);
    if (v.flashOverlay !== null) this.detachAndDestroyGraphic(v.flashOverlay);
    if (v.stunOrbit !== null) this.detachAndDestroyContainer(v.stunOrbit);
    for (let g = 0; g < v.ghosts.length; g++) {
      this.detachAndDestroyGraphic(v.ghosts[g]);
    }
  }

  private detachAndDestroyGraphic(g: Graphics): void {
    if (g.parent !== null) g.parent.removeChild(g);
    g.destroy();
  }

  private detachAndDestroyContainer(c: Container): void {
    if (c.parent !== null) c.parent.removeChild(c);
    c.destroy({ children: true });
  }

  private applyVisualScale(v: FighterVisual, ratio: number): void {
    v.torso.scale.set(ratio);
    v.head.scale.set(ratio);
    v.leftArm.scale.set(ratio);
    v.rightArm.scale.set(ratio);
    v.leftLeg.scale.set(ratio);
    v.rightLeg.scale.set(ratio);
    if (v.weapon !== null) v.weapon.scale.set(ratio);
    if (v.stunOrbit !== null) v.stunOrbit.scale.set(ratio);
    v.buffAura.scale.set(ratio);
  }

  private buildWeaponVisual(weaponId: WeaponId): {
    root: Container;
    tintTarget: Sprite | Graphics;
  } {
    const def = WEAPONS[weaponId];
    const tex = this.host.weaponTextures.get(weaponId);
    if (tex !== undefined) {
      const targetLengthPx = def.reachM * PIXELS_PER_METER;
      const texW = Math.max(1, tex.width);
      const texH = Math.max(1, tex.height);
      const maxThicknessPx = Math.max(38, def.widthM * PIXELS_PER_METER * 3.2);
      const uniformScale = Math.min(
        (targetLengthPx * WEAPON_VISUAL_SCALE) / texW,
        maxThicknessPx / texH,
      );

      const sprite = new Sprite(tex);
      sprite.anchor.set(WEAPON_GRIP_ANCHOR_X, WEAPON_GRIP_ANCHOR_Y);
      sprite.rotation = Math.PI * 0.5;
      sprite.scale.set(uniformScale, uniformScale);
      sprite.position.set(
        0,
        -WEAPON_PHYSICS_GRIP_OFFSET_RATIO * targetLengthPx,
      );

      const root = new Container();
      root.addChild(sprite);
      return { root, tintTarget: sprite };
    }

    const fallback = this.buildWeaponGraphicFallback(weaponId);
    return { root: fallback, tintTarget: fallback };
  }

  private buildWeaponGraphicFallback(weaponId: WeaponId): Graphics {
    const def = WEAPONS[weaponId];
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

  private makePartSpriteContainer(
    tex: Texture,
    targetW: number,
    targetH: number,
    offsetY = 0,
  ): Container {
    const c = new Container();
    const sprite = new Sprite(tex);
    sprite.anchor.set(0.5, 0.5);
    sprite.width = targetW;
    sprite.height = targetH;
    sprite.position.set(0, offsetY);
    c.addChild(sprite);
    return c;
  }

  private createFighterVisual(fighter: RagdollFighter): FighterVisual {
    const isP1 = fighter.fighterId === 1;
    const side: 1 | 2 = isP1 ? 1 : 2;
    const skin: FighterSkinId = isP1 ? 'p1' : 'p2';
    const useSprites =
      fighter.isPlayer &&
      this.host.colorblindMode === 'default' &&
      this.host.getFighterPartTexture !== undefined;
    const headTex = useSprites
      ? this.host.getFighterPartTexture?.(skin, 'head')
      : undefined;
    const torsoTex = useSprites
      ? this.host.getFighterPartTexture?.(skin, 'torso')
      : undefined;
    const armTex = useSprites
      ? this.host.getFighterPartTexture?.(skin, 'arm')
      : undefined;
    const legTex = useSprites
      ? this.host.getFighterPartTexture?.(skin, 'leg')
      : undefined;
    const colors: FighterColors = fighter.isPlayer
      ? resolveFighterColors(this.host.colorblindMode, side)
      : { primary: 0x90a4ae, accent: 0xb0bec5, outline: 0xeceff1 };
    const s = fighter.scale;
    const primary = colors.primary;
    const accent = colors.accent;
    const outline = 0x0a0f17;
    const rim = colors.outline;
    const dark = shade(primary, 0.5);
    const mid = shade(primary, 0.72);
    const light = shade(primary, 1.35);

    const legW = LEG_WIDTH_M * s * PIXELS_PER_METER;
    const legH = LEG_HEIGHT_M * s * PIXELS_PER_METER;
    const armW = ARM_WIDTH_M * s * PIXELS_PER_METER;
    const armH = ARM_HEIGHT_M * s * PIXELS_PER_METER;
    const torsoW = TORSO_WIDTH_M * s * PIXELS_PER_METER;
    const torsoH = TORSO_HEIGHT_M * s * PIXELS_PER_METER;
    const headR = HEAD_RADIUS_M * s * PIXELS_PER_METER;

    const makeLimb = (w: number, h: number, topPadRatio = 0.45): Graphics => {
      const topPad = w * topPadRatio;
      return new Graphics()
        .roundRect(
          -w * 0.5,
          -h * 0.5 - topPad,
          w,
          h + topPad,
          Math.max(4, w * 0.44),
        )
        .fill(primary)
        .stroke({ color: outline, width: 1.6 })
        .roundRect(-w * 0.5 + 1, -h * 0.5 - topPad + 1, w * 0.42, h + topPad - 2, 2)
        .fill({ color: light, alpha: 0.55 })
        .roundRect(w * 0.06, -h * 0.36, w * 0.36, h * 0.72, 2)
        .fill({ color: dark, alpha: 0.7 });
    };

    const buildLegGraphic = (): Graphics => {
      const g = makeLimb(legW, legH, 0.55);
      g.roundRect(-legW * 0.62, -legH * 0.5, legW * 1.24, legH * 0.24, 3 * s)
        .fill(mid)
        .stroke({ color: outline, width: 1.4 });
      return g;
    };
    const buildArmGraphic = (): Graphics => {
      const g = makeLimb(armW, armH);
      g.roundRect(-armW * 0.72, -armH * 0.5, armW * 1.44, armH * 0.2, 2 * s)
        .fill(mid)
        .stroke({ color: outline, width: 1.3 });
      return g;
    };

    const leftLeg: Container =
      legTex !== undefined
        ? this.makePartSpriteContainer(legTex, legW * 1.55, legH * 1.48, -legW * 0.25)
        : buildLegGraphic();
    const rightLeg: Container =
      legTex !== undefined
        ? this.makePartSpriteContainer(legTex, legW * 1.55, legH * 1.48, -legW * 0.25)
        : buildLegGraphic();
    const leftArm: Container =
      armTex !== undefined
        ? this.makePartSpriteContainer(armTex, armW * 1.65, armH * 1.48, -armW * 0.22)
        : buildArmGraphic();
    const rightArm: Container =
      armTex !== undefined
        ? this.makePartSpriteContainer(armTex, armW * 1.65, armH * 1.48, -armW * 0.22)
        : buildArmGraphic();

    // Torso: broad shoulders tapering to a narrow waist with angular armor plates + neck collar.
    const torso: Container =
      torsoTex !== undefined
        ? this.makePartSpriteContainer(
            torsoTex,
            torsoW * 1.82,
            torsoH * 1.64,
            -torsoH * 0.08,
          )
        : new Graphics()
            // Neck connector tucked cleanly behind the helmet
            .roundRect(-torsoW * 0.2, -torsoH * 0.82, torsoW * 0.4, torsoH * 0.38, 4 * s)
            .fill(dark)
            .stroke({ color: outline, width: 1.4 })
            // Lower pelvis hip guard bridging smoothly into the legs
            .roundRect(-torsoW * 0.42, torsoH * 0.36, torsoW * 0.84, torsoH * 0.24, 4 * s)
            .fill(dark)
            .stroke({ color: outline, width: 1.4 })
            // Outer chest silhouette (broad upper chest -> narrow tapered waist)
            .moveTo(-torsoW * 0.68, -torsoH * 0.5)
            .lineTo(torsoW * 0.68, -torsoH * 0.5)
            .lineTo(torsoW * 0.72, -torsoH * 0.24)
            .lineTo(torsoW * 0.36, torsoH * 0.3)
            .lineTo(torsoW * 0.42, torsoH * 0.5)
            .lineTo(-torsoW * 0.42, torsoH * 0.5)
            .lineTo(-torsoW * 0.36, torsoH * 0.3)
            .lineTo(-torsoW * 0.72, -torsoH * 0.24)
            .closePath()
            .fill(primary)
            .stroke({ color: outline, width: 1.8 })
            // Angled inner breastplate
            .moveTo(-torsoW * 0.52, -torsoH * 0.4)
            .lineTo(torsoW * 0.52, -torsoH * 0.4)
            .lineTo(torsoW * 0.3, torsoH * 0.2)
            .lineTo(0, torsoH * 0.27)
            .lineTo(-torsoW * 0.3, torsoH * 0.2)
            .closePath()
            .fill(mid)
            .stroke({ color: rim, width: 1.1 })
            // Chest highlight facet
            .moveTo(-torsoW * 0.46, -torsoH * 0.36)
            .lineTo(-torsoW * 0.14, -torsoH * 0.36)
            .lineTo(-torsoW * 0.2, torsoH * 0.14)
            .lineTo(-torsoW * 0.3, torsoH * 0.12)
            .closePath()
            .fill({ color: light, alpha: 0.7 })
            // Angled left & right pauldrons
            .moveTo(-torsoW * 0.88, -torsoH * 0.4)
            .lineTo(-torsoW * 0.42, -torsoH * 0.56)
            .lineTo(-torsoW * 0.38, -torsoH * 0.26)
            .lineTo(-torsoW * 0.78, -torsoH * 0.2)
            .closePath()
            .fill(dark)
            .stroke({ color: rim, width: 1.2 })
            .moveTo(torsoW * 0.88, -torsoH * 0.4)
            .lineTo(torsoW * 0.42, -torsoH * 0.56)
            .lineTo(torsoW * 0.38, -torsoH * 0.26)
            .lineTo(torsoW * 0.78, -torsoH * 0.2)
            .closePath()
            .fill(dark)
            .stroke({ color: rim, width: 1.2 })
            // Energy core
            .circle(0, -torsoH * 0.08, torsoW * 0.16)
            .fill({ color: accent, alpha: 0.28 })
            .circle(0, -torsoH * 0.08, torsoW * 0.095)
            .fill(accent)
            .circle(0, -torsoH * 0.08, torsoW * 0.04)
            .fill(0xffffff)
            // Narrow tapered waist belt
            .moveTo(-torsoW * 0.4, torsoH * 0.25)
            .lineTo(torsoW * 0.4, torsoH * 0.25)
            .lineTo(torsoW * 0.35, torsoH * 0.44)
            .lineTo(-torsoW * 0.35, torsoH * 0.44)
            .closePath()
            .fill(dark)
            .stroke({ color: outline, width: 1.2 })
            .moveTo(-torsoW * 0.1, torsoH * 0.26)
            .lineTo(torsoW * 0.1, torsoH * 0.26)
            .lineTo(torsoW * 0.08, torsoH * 0.43)
            .lineTo(-torsoW * 0.08, torsoH * 0.43)
            .closePath()
            .fill(accent);

    // Head: container holding helmet shell/crest graphics (or sprite) and tintable visor.
    const head = new Container();
    const visor = new Graphics();
    let headShape: Container;
    if (headTex !== undefined) {
      headShape = this.makePartSpriteContainer(
        headTex,
        headR * 2.55,
        headR * 2.85,
        -headR * 0.28,
      );
      visor
        .roundRect(-headR * 0.52, -headR * 0.1, headR * 1.04, headR * 0.2, 2 * s)
        .fill(0xffffff)
        .roundRect(-headR * 0.52, -headR * 0.1, headR * 1.04, headR * 0.08, 2 * s)
        .fill({ color: 0xffffff, alpha: 0.65 });
    } else {
      const headGfx = new Graphics()
        .circle(0, 0, headR)
        .fill(primary)
        .stroke({ color: outline, width: 1.7 })
        .circle(-headR * 0.18, -headR * 0.24, headR * 0.62)
        .fill({ color: light, alpha: 0.35 });
      if (fighter.isPlayer) {
        headGfx
          .roundRect(-headR * 0.72, -headR * 0.2, headR * 1.44, headR * 0.44, 3 * s)
          .fill({ color: 0x0a1620, alpha: 0.9 })
          .stroke({ color: rim, width: 1.1 });
        visor
          .roundRect(-headR * 0.56, -headR * 0.1, headR * 1.12, headR * 0.2, 2 * s)
          .fill(0xffffff)
          .roundRect(-headR * 0.56, -headR * 0.1, headR * 1.12, headR * 0.08, 2 * s)
          .fill({ color: 0xffffff, alpha: 0.65 });
        // Crest: single blade for P1, twin fins for P2.
        if (isP1) {
          headGfx
            .moveTo(-headR * 0.12, -headR * 0.9)
            .lineTo(headR * 0.02, -headR * 1.75)
            .lineTo(headR * 0.22, -headR * 0.9)
            .closePath()
            .fill(accent)
            .stroke({ color: outline, width: 1.2 });
        } else {
          headGfx
            .moveTo(-headR * 0.5, -headR * 0.82)
            .lineTo(-headR * 0.18, -headR * 1.55)
            .lineTo(headR * 0.04, -headR * 0.86)
            .closePath()
            .fill(accent)
            .stroke({ color: outline, width: 1.2 })
            .moveTo(headR * 0.5, -headR * 0.82)
            .lineTo(headR * 0.18, -headR * 1.55)
            .lineTo(-headR * 0.04, -headR * 0.86)
            .closePath()
            .fill(accent)
            .stroke({ color: outline, width: 1.2 });
        }
      } else {
        visor
          .circle(-headR * 0.3, -headR * 0.05, headR * 0.12)
          .fill(0xffffff)
          .circle(headR * 0.3, -headR * 0.05, headR * 0.12)
          .fill(0xffffff);
      }
      headShape = headGfx;
    }
    visor.tint = accent;
    head.addChild(headShape);
    head.addChild(visor);

    let weapon: Container | null = null;
    let weaponTintTarget: Sprite | Graphics | null = null;
    let swingTrail: Graphics | null = null;
    if (fighter.weaponBody !== null) {
      const built = this.buildWeaponVisual(fighter.weaponId);
      weapon = built.root;
      weaponTintTarget = built.tintTarget;
      swingTrail = new Graphics();
    }

    const ghosts: Graphics[] = [];
    for (let g = 0; g < GHOST_COUNT; g++) {
      const ghost = new Graphics();
      ghost.visible = false;
      ghosts.push(ghost);
    }

    const scarf = fighter.isPlayer ? new Graphics() : null;
    const stunOrbit = new Container();
    stunOrbit.visible = false;
    for (let i = 0; i < 3; i++) {
      const star = new Graphics();
      this.drawStar(star);
      stunOrbit.addChild(star);
    }

    const flashOverlay = new Graphics()
      .moveTo(-torsoW * 0.72, -torsoH * 0.53)
      .lineTo(torsoW * 0.72, -torsoH * 0.53)
      .lineTo(torsoW * 0.76, -torsoH * 0.24)
      .lineTo(torsoW * 0.4, torsoH * 0.32)
      .lineTo(torsoW * 0.45, torsoH * 0.53)
      .lineTo(-torsoW * 0.45, torsoH * 0.53)
      .lineTo(-torsoW * 0.4, torsoH * 0.32)
      .lineTo(-torsoW * 0.76, -torsoH * 0.24)
      .closePath()
      .fill({ color: 0xffffff, alpha: 1 });
    flashOverlay.visible = false;
    flashOverlay.alpha = 0;
    const buffAura = new Graphics();
    buffAura.visible = false;

    return {
      fighter,
      torso,
      head,
      visor,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
      primaryColor: primary,
      accentColor: accent,
      weapon,
      weaponTintTarget,
      weaponId: fighter.weaponId,
      weaponCritFlashSec: 0,
      weaponPunchSec: 0,
      weaponPunchDurationSec: 0.18,
      weaponPunchScale: 1,
      weaponSpinSec: 0,
      weaponSpinDurationSec: 0.55,
      afterimageSec: 0,
      afterimageCaptureSec: 0,
      afterimageCount: 0,
      ghosts,
      ghostXs: new Float64Array(GHOST_COUNT * 6),
      ghostYs: new Float64Array(GHOST_COUNT * 6),
      ghostAngles: new Float64Array(GHOST_COUNT * 6),
      ghostLife: new Float64Array(GHOST_COUNT),
      swingTrail,
      scarf,
      buffAura,
      stunOrbit,
      flashOverlay,
      hitFlashSec: 0,
      trailTipXs: new Float64Array(SWING_TRAIL_CAPACITY),
      trailTipYs: new Float64Array(SWING_TRAIL_CAPACITY),
      trailBaseXs: new Float64Array(SWING_TRAIL_CAPACITY),
      trailBaseYs: new Float64Array(SWING_TRAIL_CAPACITY),
      trailAges: new Float64Array(SWING_TRAIL_CAPACITY),
      trailHead: 0,
      trailCount: 0,
    };
  }

  private drawStar(g: Graphics): void {
    const spikes = 4;
    const outer = 5;
    const inner = 2.2;
    for (let i = 0; i < spikes * 2; i++) {
      const r = i % 2 === 0 ? outer : inner;
      const a = (i * Math.PI) / spikes;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.closePath()
      .fill(PALETTE.PLAYER_ACCENT)
      .stroke({ color: 0x0a0f17, width: 1 });
  }

  /** Three fading body silhouettes left by Parry Dash. */
  private updateAfterimages(
    v: FighterVisual,
    f: RagdollFighter,
    dtSec: number,
  ): void {
    if (v.afterimageSec > 0) {
      v.afterimageSec = Math.max(0, v.afterimageSec - dtSec);
      v.afterimageCaptureSec -= dtSec;
      if (v.afterimageCount < GHOST_COUNT && v.afterimageCaptureSec <= 0) {
        this.captureGhost(v, f, v.afterimageCount);
        v.afterimageCount += 1;
        v.afterimageCaptureSec = 0.085;
      }
    }
    for (let g = 0; g < GHOST_COUNT; g++) {
      const ghost = v.ghosts[g];
      if (v.ghostLife[g] <= 0) {
        continue;
      }
      v.ghostLife[g] = Math.max(0, v.ghostLife[g] - dtSec);
      ghost.alpha = (v.ghostLife[g] / GHOST_LIFE_SEC) * 0.5;
      if (v.ghostLife[g] <= 0) {
        ghost.visible = false;
        ghost.clear();
      }
    }
  }

  private captureGhost(
    v: FighterVisual,
    f: RagdollFighter,
    ghostIndex: number,
  ): void {
    const ghost = v.ghosts[ghostIndex];
    const parts = [
      f.bodies.torso,
      f.bodies.head,
      f.bodies.leftArm,
      f.bodies.rightArm,
      f.bodies.leftLeg,
      f.bodies.rightLeg,
    ];
    const base = ghostIndex * 6;
    const mapH = this.host.arenaHeightM ?? ARENA_HEIGHT_M;
    for (let p = 0; p < parts.length; p++) {
      const pos = parts[p].getPosition();
      v.ghostXs[base + p] =
        this.host.offsetX + pos.x * this.host.scalePxPerMeter;
      v.ghostYs[base + p] =
        this.host.offsetY +
        (mapH - pos.y) * this.host.scalePxPerMeter;
      v.ghostAngles[base + p] = -parts[p].getAngle();
    }
    v.ghostLife[ghostIndex] = GHOST_LIFE_SEC;

    const px = this.host.scalePxPerMeter;
    const s = f.scale;
    ghost.clear();
    ghost.tint = 0x00e5ff;
    ghost.alpha = 0.5;
    ghost.visible = true;
    const torsoX = v.ghostXs[base];
    const torsoY = v.ghostYs[base];
    ghost
      .roundRect(
        torsoX - 0.34 * s * px,
        torsoY - 0.5 * s * px,
        0.68 * s * px,
        1.0 * s * px,
        5,
      )
      .fill({ color: 0xffffff, alpha: 0.9 });
    ghost
      .circle(v.ghostXs[base + 1], v.ghostYs[base + 1], 0.28 * s * px)
      .fill({ color: 0xffffff, alpha: 0.95 });
    for (let p = 2; p < 6; p++) {
      const w = (p < 4 ? 0.22 : 0.26) * s * px;
      const h = (p < 4 ? 0.68 : 0.8) * s * px;
      ghost
        .roundRect(
          v.ghostXs[base + p] - w * 0.5,
          v.ghostYs[base + p] - h * 0.5,
          w,
          h,
          4,
        )
        .fill({ color: 0xffffff, alpha: 0.8 });
    }
  }

  /** Soft scarf / energy ribbon that trails opposite torso velocity. */
  private updateScarf(v: FighterVisual, f: RagdollFighter): void {
    const g = v.scarf;
    if (g === null) return;
    const torso = f.bodies.torso;
    const pos = torso.getPosition();
    const vel = torso.getLinearVelocity();
    const speed = Math.hypot(vel.x, vel.y);
    const facing = f.fighterId === 1 ? 1 : -1;
    let tx = -facing;
    let ty = -0.15;
    if (speed > 0.5) {
      tx = -vel.x / speed;
      ty = vel.y / speed - 0.12;
      const invLen = 1 / Math.max(0.0001, Math.hypot(tx, ty));
      tx *= invLen;
      ty *= invLen;
    }
    const px = -ty;
    const py = tx;
    const mapH = this.host.arenaHeightM ?? ARENA_HEIGHT_M;
    const baseX =
      this.host.offsetX + (pos.x - facing * 0.18) * this.host.scalePxPerMeter;
    const baseY =
      this.host.offsetY +
      (mapH - (pos.y + 0.28)) * this.host.scalePxPerMeter;
    const length =
      (34 + Math.min(52, speed * 6.5)) * this.host.scaleRatio;
    const waveAmp = (4.5 + Math.min(5.5, speed * 0.55)) * this.host.scaleRatio;
    const ultBoost =
      f.ultimateGauge >= ULTIMATE_MAX ||
      f.activeUltimate !== null ||
      f.ultimateDelaySec > 0 ||
      f.ultimateActiveSec > 0;

    g.clear();
    for (let i = 0; i <= SCARF_SEGMENTS; i++) {
      const t = i / SCARF_SEGMENTS;
      const wave =
        Math.sin(this.elapsedSec * 7.2 - t * 3.8 + f.fighterId * 1.7) *
        waveAmp *
        t;
      scarfXs[i] = baseX + tx * length * t + px * wave;
      scarfYs[i] =
        baseY +
        ty * length * t +
        py * wave -
        t * t * 10 * this.host.scaleRatio;
    }
    g.moveTo(scarfXs[0], scarfYs[0]);
    for (let i = 1; i <= SCARF_SEGMENTS; i++) {
      g.lineTo(scarfXs[i], scarfYs[i]);
    }
    const baseWidth = ultBoost ? 9.0 : 7.5;
    const tipWidth = ultBoost ? 2.4 : 1.8;
    for (let i = SCARF_SEGMENTS; i >= 0; i--) {
      const t = i / SCARF_SEGMENTS;
      const width =
        (baseWidth - t * (baseWidth - tipWidth)) * this.host.scaleRatio;
      g.lineTo(scarfXs[i] + px * width, scarfYs[i] + py * width);
    }

    this.scarfFillStyle.color = ultBoost ? v.accentColor : v.primaryColor;
    this.scarfFillStyle.alpha = ultBoost ? 0.82 : 0.58;
    this.scarfStrokeStyle.color = ultBoost ? 0xffffff : 0x081018;
    this.scarfStrokeStyle.width = ultBoost ? 1.4 : 1;
    this.scarfStrokeStyle.alpha = ultBoost ? 0.78 : 0.5;
    g.closePath()
      .fill(this.scarfFillStyle)
      .stroke(this.scarfStrokeStyle);
  }

  private updateWeaponSwingTrail(
    v: FighterVisual,
    f: RagdollFighter,
    dtSec: number,
  ): void {
    const g = v.swingTrail;
    if (g === null) return;
    if (f.dead || f.destroyed || f.weaponBody === null) {
      if (v.trailCount > 0) {
        v.trailCount = 0;
        g.clear();
      }
      return;
    }

    let aliveCount = 0;
    // Skill act windup / active frames get a stronger, longer-lived trail.
    const actBoost = f.skillActPhase !== 0;
    const trailLife =
      SWING_TRAIL_LIFE_BY_WEAPON[v.weaponId] * (actBoost ? 1.3 : 1);
    const trailFillAlpha = actBoost ? 0.78 : 0.52;
    const trailStrokeAlpha = actBoost ? 1 : 0.88;
    const trailWidthScale = actBoost ? 1.5 : 1;
    for (let s = 0; s < v.trailCount; s++) {
      const idx =
        (v.trailHead - 1 - s + SWING_TRAIL_CAPACITY) % SWING_TRAIL_CAPACITY;
      const nextAge = v.trailAges[idx] + dtSec;
      if (nextAge < trailLife) {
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
      const def = WEAPONS[v.weaponId];
      const baseReachM = def.reachM;
      const tipDist =
        baseReachM *
        (0.9 * WEAPON_VISUAL_SCALE - WEAPON_PHYSICS_GRIP_OFFSET_RATIO);
      const baseDist =
        baseReachM *
        (0.25 * WEAPON_VISUAL_SCALE - WEAPON_PHYSICS_GRIP_OFFSET_RATIO);

      const writeIdx = v.trailHead;
      v.trailTipXs[writeIdx] = pos.x + sinA * tipDist;
      v.trailTipYs[writeIdx] = pos.y - cosA * tipDist;
      v.trailBaseXs[writeIdx] = pos.x + sinA * baseDist;
      v.trailBaseYs[writeIdx] = pos.y - cosA * baseDist;
      v.trailAges[writeIdx] = 0;
      v.trailHead = (writeIdx + 1) % SWING_TRAIL_CAPACITY;
      if (v.trailCount < SWING_TRAIL_CAPACITY) v.trailCount += 1;
    }

    if (v.trailCount < 2) {
      g.clear();
      return;
    }

    g.clear();
    const colors = WEAPON_TRAIL_COLORS[v.weaponId];
    const mapH = this.host.arenaHeightM ?? ARENA_HEIGHT_M;
    for (let s = 0; s < v.trailCount - 1; s++) {
      const idx0 =
        (v.trailHead - 1 - s + SWING_TRAIL_CAPACITY) % SWING_TRAIL_CAPACITY;
      const idx1 =
        (v.trailHead - 2 - s + SWING_TRAIL_CAPACITY) % SWING_TRAIL_CAPACITY;
      const fade = clamp(1 - v.trailAges[idx0] / trailLife, 0, 1);
      if (fade <= 0.02) continue;

      const b0x =
        this.host.offsetX + v.trailBaseXs[idx0] * this.host.scalePxPerMeter;
      const b0y =
        this.host.offsetY +
        (mapH - v.trailBaseYs[idx0]) * this.host.scalePxPerMeter;
      const t0x =
        this.host.offsetX + v.trailTipXs[idx0] * this.host.scalePxPerMeter;
      const t0y =
        this.host.offsetY +
        (mapH - v.trailTipYs[idx0]) * this.host.scalePxPerMeter;
      const t1x =
        this.host.offsetX + v.trailTipXs[idx1] * this.host.scalePxPerMeter;
      const t1y =
        this.host.offsetY +
        (mapH - v.trailTipYs[idx1]) * this.host.scalePxPerMeter;
      const b1x =
        this.host.offsetX + v.trailBaseXs[idx1] * this.host.scalePxPerMeter;
      const b1y =
        this.host.offsetY +
        (mapH - v.trailBaseYs[idx1]) * this.host.scalePxPerMeter;

      this.trailFillStyle.color = colors.outer;
      this.trailFillStyle.alpha = trailFillAlpha * fade;
      g.moveTo(b0x, b0y)
        .lineTo(t0x, t0y)
        .lineTo(t1x, t1y)
        .lineTo(b1x, b1y)
        .closePath()
        .fill(this.trailFillStyle);

      this.trailStrokeStyle.color = colors.inner;
      this.trailStrokeStyle.width = Math.max(
        2,
        SWING_TRAIL_WIDTH_BY_WEAPON[v.weaponId] *
          trailWidthScale *
          this.host.scaleRatio *
          fade,
      );
      this.trailStrokeStyle.alpha = trailStrokeAlpha * fade;
      g.moveTo(t0x, t0y).lineTo(t1x, t1y).stroke(this.trailStrokeStyle);
    }
  }

  private syncBodyGraphic(
    body: { getPosition(): { x: number; y: number }; getAngle(): number },
    graphic: Container,
  ): void {
    const pos = body.getPosition();
    const mapH = this.host.arenaHeightM ?? ARENA_HEIGHT_M;
    graphic.position.set(
      this.host.offsetX + pos.x * this.host.scalePxPerMeter,
      this.host.offsetY + (mapH - pos.y) * this.host.scalePxPerMeter,
    );
    graphic.rotation = -body.getAngle();
  }

  private setFighterVisualAlpha(v: FighterVisual, alpha: number): void {
    v.torso.alpha = alpha;
    v.head.alpha = alpha;
    v.leftArm.alpha = alpha;
    v.rightArm.alpha = alpha;
    v.leftLeg.alpha = alpha;
    v.rightLeg.alpha = alpha;
    if (v.weapon !== null) v.weapon.alpha = alpha;
    if (v.scarf !== null) v.scarf.alpha = alpha * 0.9;
  }

  private setFighterVisualTint(v: FighterVisual, tint: number): void {
    if (v.torso.tint === tint) return;
    v.torso.tint = tint;
    v.head.tint = tint;
    v.leftArm.tint = tint;
    v.rightArm.tint = tint;
    v.leftLeg.tint = tint;
    v.rightLeg.tint = tint;
  }
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export interface FighterRendererHost {
  readonly fightersLayer: Container;
  readonly weaponTextures: ReadonlyMap<WeaponId, Texture>;
  readonly scaleRatio: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly scalePxPerMeter: number;
  readonly arenaHeightM?: number;
  readonly colorblindMode: ColorblindMode;
  getFighterPartTexture?(
    skin: FighterSkinId,
    part: FighterPartId,
  ): Texture | undefined;
}
