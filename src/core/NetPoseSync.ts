import type * as planck from 'planck';
import type { WeaponId } from '../config/constants';
import { type WeaponUltimateId } from '../config/weapons';
import type { PhysicsWorldContext } from './PhysicsWorldContext';
import type { RagdollFighter } from './RagdollFactory';

function writeSingleBodyPose(
  body: planck.Body | null,
  out: Float32Array,
  offset: number,
): number {
  if (body !== null) {
    const pos = body.getPosition();
    out[offset] = pos.x;
    out[offset + 1] = pos.y;
    out[offset + 2] = body.getAngle();
  } else {
    out[offset] = 0;
    out[offset + 1] = 0;
    out[offset + 2] = 0;
  }
  return offset + 3;
}

function writeFighterPose(
  fighter: RagdollFighter | null,
  out: Float32Array,
  offset: number,
): number {
  if (fighter === null) {
    for (let i = 0; i < 21; i++) {
      out[offset + i] = 0;
    }
    return offset + 21;
  }
  const b = fighter.bodies;
  let cur = offset;
  cur = writeSingleBodyPose(b.head, out, cur);
  cur = writeSingleBodyPose(b.torso, out, cur);
  cur = writeSingleBodyPose(b.leftArm, out, cur);
  cur = writeSingleBodyPose(b.rightArm, out, cur);
  cur = writeSingleBodyPose(b.leftLeg, out, cur);
  cur = writeSingleBodyPose(b.rightLeg, out, cur);
  cur = writeSingleBodyPose(fighter.weaponBody, out, cur);
  return cur;
}

export function writeNetPose(
  ctx: PhysicsWorldContext,
  out: Float32Array,
): void {
  const next = writeFighterPose(ctx.players[0] ?? null, out, 0);
  writeFighterPose(ctx.players[1] ?? null, out, next);
}

function applySingleBodyPose(
  ctx: PhysicsWorldContext,
  body: planck.Body | null,
  isTorso: boolean,
  pose: Readonly<Float32Array>,
  offset: number,
  invDt: number,
): number {
  if (body !== null) {
    const nx = pose[offset];
    const ny = pose[offset + 1];
    const na = pose[offset + 2];
    if (isTorso) {
      const prev = body.getPosition();
      const dx = nx - prev.x;
      const dy = ny - prev.y;
      if (dx * dx + dy * dy < 9) {
        body.setLinearVelocity(ctx._scratchVecA.set(dx * invDt, dy * invDt));
      } else {
        body.setLinearVelocity(ctx._scratchVecA.set(0, 0));
      }
    } else {
      body.setLinearVelocity(ctx._scratchVecA.set(0, 0));
    }
    body.setAngularVelocity(0);
    body.setTransform(ctx._scratchVecB.set(nx, ny), na);
  }
  return offset + 3;
}

function applyFighterPose(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter | null,
  pose: Readonly<Float32Array>,
  offset: number,
  dtSec: number,
): number {
  if (fighter === null) {
    return offset + 21;
  }
  const b = fighter.bodies;
  const invDt = dtSec > 0.001 ? 1 / dtSec : 60;
  let cur = offset;
  cur = applySingleBodyPose(ctx, b.head, false, pose, cur, invDt);
  cur = applySingleBodyPose(ctx, b.torso, true, pose, cur, invDt);
  cur = applySingleBodyPose(ctx, b.leftArm, false, pose, cur, invDt);
  cur = applySingleBodyPose(ctx, b.rightArm, false, pose, cur, invDt);
  cur = applySingleBodyPose(ctx, b.leftLeg, false, pose, cur, invDt);
  cur = applySingleBodyPose(ctx, b.rightLeg, false, pose, cur, invDt);
  cur = applySingleBodyPose(ctx, fighter.weaponBody, false, pose, cur, invDt);
  return cur;
}

export function applyNetPose(
  ctx: PhysicsWorldContext,
  pose: Readonly<Float32Array>,
  dtSec = 1 / 60,
): void {
  const next = applyFighterPose(ctx, ctx.players[0] ?? null, pose, 0, dtSec);
  applyFighterPose(ctx, ctx.players[1] ?? null, pose, next, dtSec);
}

export function getBarrelAliveMask(ctx: PhysicsWorldContext): number {
  let mask = 0;
  for (let i = 0; i < ctx._barrels.length && i < 8; i++) {
    if (!ctx._barrels[i].exploded) {
      mask |= 1 << i;
    }
  }
  return mask;
}

export function applyBarrelAliveMask(
  ctx: PhysicsWorldContext,
  mask: number,
): void {
  for (let i = 0; i < ctx._barrels.length && i < 8; i++) {
    const alive = (mask & (1 << i)) !== 0;
    const barrel = ctx._barrels[i];
    if (barrel.exploded === alive) {
      barrel.exploded = !alive;
      barrel.body.setActive(alive);
    }
  }
}

export function applyGuestFighterMeta(
  fighter: RagdollFighter | null,
  equipFn: (weaponId: WeaponId) => void,
  hp: number,
  maxHp: number,
  ultimateGauge: number,
  skillCooldownSec: number,
  skillCooldownMaxSec: number,
  weaponId: WeaponId,
  flags: number,
  activeUlt: WeaponUltimateId | null,
): void {
  if (fighter === null) {
    return;
  }
  if (fighter.weaponId !== weaponId) {
    equipFn(weaponId);
  }
  fighter.hp = hp;
  fighter.maxHp = maxHp;
  fighter.ultimateGauge = ultimateGauge;
  fighter.skillCooldownSec = skillCooldownSec;
  fighter.skillCooldownMaxSec = skillCooldownMaxSec;
  fighter.dead = (flags & 1) !== 0;
  fighter.parryTimerSec = (flags & 2) !== 0 ? 0.1 : 0;
  fighter.stunTimerSec = (flags & 4) !== 0 ? 0.1 : 0;
  fighter.megaBonkTimerSec = (flags & 8) !== 0 ? 0.1 : 0;
  fighter.invulnTimerSec = (flags & 16) !== 0 ? 0.1 : 0;
  fighter.activeUltimate = activeUlt;
}
