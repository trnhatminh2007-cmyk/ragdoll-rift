import {
  SHAPE_HEX,
  type SkillVfxServices,
} from './SkillVfxRendererBase';
import type { VfxSheetId } from '../config/vfxManifest';
import type { VfxRendererHost } from './VfxRenderer';

/**
 * Layer budget for skill VFX: one signature sheet plus at most one accent
 * (ring / short arc / short beam) per beat, so a move reads instead of
 * covering the arena. Heights are clamped so a sheet can never fill the screen.
 */
export const SKILL_LAYER_CAP_PX = 190;
export const ULT_LAYER_CAP_PX = 280;

/** World-space point handed back by the fighter lookups. */
export interface SkillVfxPoint {
  x: number;
  y: number;
}

/** The subset of a pooled arc slot the signature handlers animate. */
export interface SkillVfxArcHandle {
  segments: number;
  ampPx: number;
}

/**
 * Optional extra sheet parameters understood by `VfxRenderer`. The shared
 * `SkillVfxServices.sheet` signature stays 7-wide for every other caller; this
 * view only widens it with optional trailing arguments.
 */
interface FollowSheetService {
  sheet(
    id: VfxSheetId,
    worldX: number,
    worldY: number,
    heightPx: number,
    rotationRad: number,
    tint: number,
    stretchWidthPx: number,
    followFighterId?: number,
    offsetX?: number,
    offsetY?: number,
    additive?: boolean,
  ): void;
}

/**
 * Spawn one signature sprite sheet, clamped to the normal-skill height cap.
 * `followFighterId > 0` re-anchors the sprite to that fighter's torso every
 * frame (`offsetX` / `offsetY` are metres in world space).
 */
export function paintSheet(
  services: SkillVfxServices,
  id: VfxSheetId,
  worldX: number,
  worldY: number,
  heightPx: number,
  rotationRad: number,
  tint: number,
  stretchWidthPx = 0,
  followFighterId = 0,
  offsetX = 0,
  offsetY = 0,
  additive = false,
): void {
  const h =
    heightPx > SKILL_LAYER_CAP_PX ? SKILL_LAYER_CAP_PX : heightPx;
  (services as unknown as FollowSheetService).sheet(
    id,
    worldX,
    worldY,
    h,
    rotationRad,
    tint,
    stretchWidthPx,
    followFighterId,
    offsetX,
    offsetY,
    additive,
  );
}

/** Ultimate signature sheet: readable, still far below the old screen-filling size. */
export function paintUltSheet(
  services: SkillVfxServices,
  id: VfxSheetId,
  worldX: number,
  worldY: number,
  heightPx: number,
  rotationRad: number,
  tint: number,
): void {
  const h = heightPx > ULT_LAYER_CAP_PX ? ULT_LAYER_CAP_PX : heightPx;
  (services as unknown as FollowSheetService).sheet(
    id,
    worldX,
    worldY,
    h,
    rotationRad,
    tint,
    0,
  );
}

/**
 * Pool access a signature handler needs from `SkillVfxRendererBase`.
 *
 * `SkillVfxRenderer` casts `this` to this interface once in its constructor, so
 * the handlers below stay free functions (keeps the class file under the
 * 1500-line budget) while still driving the shared, pre-built pools. Nothing
 * here allocates: no literal is created when an event is handled.
 */
export interface SkillVfxPainter {
  readonly services: SkillVfxServices;
  readonly elapsedSec: number;
  host(): VfxRendererHost;
  pose(fighterId: number): SkillVfxPoint | null;
  nearestPose(x: number, y: number, excludeId: number): SkillVfxPoint | null;
  spawnShape(
    kind: number,
    worldX: number,
    worldY: number,
    sizePx: number,
    color: number,
    lifeSec: number,
    scale0: number,
    scale1: number,
    rotation: number,
    rotSpeed: number,
    alpha0: number,
    risePx: number,
  ): void;
  spawnBeam(
    mode: number,
    ax: number,
    ay: number,
    bx: number,
    by: number,
    widthPx: number,
    color: number,
    lifeSec: number,
  ): void;
  spawnArc(
    ax: number,
    ay: number,
    bx: number,
    by: number,
    color: number,
    widthPx: number,
    segments: number,
    ampPx: number,
    lifeSec: number,
    tag: number,
  ): SkillVfxArcHandle | null;
  spawnText(label: string, worldX: number, worldY: number, seed: number): void;
}

// ================================================================ windup beat

const WINDUP_TINT: Readonly<Record<string, number>> = {
  parry_dash_windup: 0x80ffff,
  seismic_slam_windup: 0xffab40,
  piercing_lunge_windup: 0xffffff,
  mega_bonk_windup: 0xffd54f,
  rocket_uppercut_windup: 0xff9100,
  soul_reap_windup: 0xb388ff,
  arc_tether_windup: 0xfff176,
  ricochet_toss_windup: 0x26e0c8,
  glacial_wall_windup: 0x81d4fa,
  gravity_well_windup: 0xea80fc,
};

/**
 * Beat 1: a single small charge glow at the weapon / aim point. The parry guard
 * keeps exactly one hex so the block window is readable; everything else is
 * glow only (no equipment, no stacked fans).
 */
export function skillWindup(
  p: SkillVfxPainter,
  hazardId: string,
  worldX: number,
  worldY: number,
  dir: 1 | -1,
): void {
  const tint = WINDUP_TINT[hazardId] ?? 0xffffff;
  paintSheet(
    p.services,
    'hit_spark_sheet',
    worldX + dir * 0.08,
    worldY,
    54,
    0,
    tint,
    0,
    0,
    0,
    0,
    true,
  );
  if (hazardId === 'parry_dash_windup') {
    p.spawnShape(
      SHAPE_HEX,
      worldX + dir * 0.08,
      worldY,
      92,
      0x80ffff,
      0.16,
      0.7,
      1.12,
      0,
      2.2,
      0.9,
      0,
    );
  }
}

/** Frost wall expiry: the ice plane shatters outward from its own footprint. */
export function glacialWallShatter(
  p: SkillVfxPainter,
  x: number,
  y: number,
): void {
  paintSheet(p.services, 'frost_nova_sheet', x, y, 170, 0, 0xa5e7ff);
  p.services.ring(x, y, 1.1, 0xffffff, 0.28, 0.2, 0.9);
}

// ================================================================= frying pan

export function panMegaBonk(
  p: SkillVfxPainter,
  x: number,
  y: number,
  fighterId: number,
): void {
  const target = p.nearestPose(x, y, fighterId);
  const tx = target === null ? x : target.x;
  const ty = target === null ? y + 0.6 : target.y + 0.52;
  paintSheet(p.services, 'mega_bonk_sheet', tx, ty, 160, 0, 0xffd54f);
  p.services.ring(tx, ty - 0.12, 1.3, 0xffd54f, 0.32, 0.2, 1);
  p.host().triggerWeaponScalePunch(fighterId, 1.35, 0.18);
  p.host().playSfx('swing_frying_pan', 80, 1.35, 1.55);
}

export function panChefsWrath(
  p: SkillVfxPainter,
  x: number,
  y: number,
  fighterId: number,
): void {
  p.host().triggerWeaponSpin(fighterId, 0.7);
  paintUltSheet(p.services, 'chefs_wrath_sheet', x, y, 255, 0, 0xffe082);
  p.services.ring(x, y, 2.6, 0xffd54f, 0.46, 0.12, 1);
  p.services.punch(0, -1, 12, 0.03);
}

export function panNormalBonk(
  p: SkillVfxPainter,
  x: number,
  y: number,
  fighterId: number,
): void {
  paintSheet(p.services, 'mega_bonk_sheet', x, y + 0.4, 112, 0, 0xffd54f);
  p.services.ring(x, y, 1.0, 0xffe082, 0.28, 0.25, 0.95);
  p.host().triggerWeaponScalePunch(fighterId, 1.22, 0.14);
}

// =================================================================== grenade

export function grenadeClusterBurst(
  p: SkillVfxPainter,
  x: number,
  y: number,
  dir: 1 | -1,
  fighterId: number,
): void {
  const owner = p.pose(fighterId);
  const ox = owner === null ? x : owner.x;
  const oy = owner === null ? y : owner.y;
  paintSheet(p.services, 'cluster_burst_sheet', ox + dir * 0.3, oy + 0.3, 160, 0, 0xffab40);
  p.services.ring(ox + dir * 0.6, oy + 0.3, 1.5, 0xffd54f, 0.28, 0.2, 0.85);
  p.host().playSfx('swing_grenade_launcher', 80, 1.1, 1.2);
}

export function grenadeNukeBarrage(
  p: SkillVfxPainter,
  x: number,
  _y: number,
): void {
  paintUltSheet(p.services, 'nuke_mushroom_sheet', x, 1.3, 262, 0, 0xffd54f);
  p.services.ring(x, 1.2, 3.0, 0xff9100, 0.42, 0.12, 0.95);
  p.services.punch(0, -1, 12, 0.025);
  p.host().playSfx('hit', 60, 1.5, 0.55);
}

// ============================================================= shadow scythe

export function scytheSoulReap(
  p: SkillVfxPainter,
  x: number,
  y: number,
  dir: 1 | -1,
  fighterId: number,
): void {
  paintSheet(p.services, 'void_slash_sheet', x, y, 175, dir > 0 ? 0 : Math.PI, 0xb388ff, 0, 0, 0, 0, true);
  const owner = p.pose(fighterId);
  if (owner !== null) {
    const arc = p.spawnArc(x, y, owner.x, owner.y, 0xff6ad5, 4, 9, 22, 0.5, 3);
    if (arc !== null) {
      arc.segments = 9;
      arc.ampPx = 18;
    }
  } else {
    p.services.ring(x, y, 1.2, 0xb388ff, 0.28, 0.16, 1);
  }
  p.host().playSfx('swing_shadow_scythe', 70, 1, 0.9);
}

export function scytheSoulHeal(p: SkillVfxPainter, x: number, y: number): void {
  paintSheet(p.services, 'heal_pickup_sheet', x, y, 104, 0, 0x76ff03);
  p.services.ring(x, y, 0.9, 0x76ff03, 0.26, 0.2, 1);
}

export function scytheDeathSpiral(
  p: SkillVfxPainter,
  x: number,
  y: number,
  fighterId: number,
): void {
  paintUltSheet(p.services, 'death_spiral_sheet', x, y, 258, 0.3, 0xb388ff);
  p.services.ring(x, y, 2.6, 0xb388ff, 0.36, 0.14, 0.95);
  p.host().triggerWeaponSpin(fighterId, 0.7);
}

export function scytheDeathSpiralTick(
  p: SkillVfxPainter,
  x: number,
  y: number,
): void {
  const rot = (p.elapsedSec * 12) % (Math.PI * 2);
  paintSheet(p.services, 'death_spiral_sheet', x, y, 135, rot, 0xb388ff, 0, 0, 0, 0, true);
  p.services.ring(x, y, 1.2, 0xff6ad5, 0.22, 0.16, 0.9);
}
