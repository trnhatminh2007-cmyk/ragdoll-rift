import * as planck from 'planck';
import {
  MAX_ACTIVE_RAGDOLLS,
  MAX_BODY_SPEED_MPS,
} from '../config/constants';
import { DEFAULT_WEAPON_ID } from '../config/weapons';
import {
  createRagdoll,
  type RagdollFighter,
} from './RagdollFactory';
import type { PhysicsWorldContext } from './PhysicsWorldContext';
import type { PlanckBodySweep } from './PhysicsWorldTypes';
import { DEFAULT_PROJECTILE_BOUND_PAD_M } from './CombatResolver';
import { respawnBarrels } from './ArenaHazards';

export function spawnDummy(
  ctx: PhysicsWorldContext,
  spawnX: number,
  spawnY: number,
): RagdollFighter | null {
  if (ctx._fighters.length >= MAX_ACTIVE_RAGDOLLS) {
    return null;
  }
  const fighter = createRagdoll(ctx.world, {
    fighterId: ctx.nextFighterId++,
    isPlayer: false,
    spawnX,
    spawnY,
    withWeapon: false,
  });
  ctx._dummies.push(fighter);
  ctx._fighters.push(fighter);
  ctx.lastSpawnedFighter = fighter;
  return fighter;
}

export function isPlayerDead(ctx: PhysicsWorldContext): boolean {
  for (let i = 0; i < ctx.players.length; i++) {
    const p = ctx.players[i];
    if (!p.dead && p.hp > 0) {
      return false;
    }
  }
  return true;
}

export function isAnyPlayerDead(ctx: PhysicsWorldContext): boolean {
  for (let i = 0; i < ctx.players.length; i++) {
    const p = ctx.players[i];
    if (p.dead || p.hp <= 0) {
      return true;
    }
  }
  return false;
}

export function containBody(
  ctx: PhysicsWorldContext,
  body: planck.Body,
  inset: number,
): void {
  const vel = body.getLinearVelocity();
  let vx = vel.x;
  let vy = vel.y;

  const speedSq = vx * vx + vy * vy;
  const maxSpeedSq = MAX_BODY_SPEED_MPS * MAX_BODY_SPEED_MPS;
  if (speedSq > maxSpeedSq) {
    const scale = MAX_BODY_SPEED_MPS / Math.sqrt(speedSq);
    vx *= scale;
    vy *= scale;
    body.setLinearVelocity(ctx._scratchVecA.set(vx, vy));
  }

  const pos = body.getPosition();
  const map = ctx.activeMap;
  const minX = map.leftWallX + inset;
  const maxX = map.rightWallX - inset;
  const minY =
    map.voidBottom || map.lavaBottom ? -8 : map.floorY + inset;
  const maxY = map.ceilingY - inset;

  let clampedX = pos.x;
  let clampedY = pos.y;
  let clamped = false;

  if (clampedX < minX) {
    clampedX = minX;
    if (vx < 0) vx = 0;
    clamped = true;
  } else if (clampedX > maxX) {
    clampedX = maxX;
    if (vx > 0) vx = 0;
    clamped = true;
  }

  if (clampedY < minY) {
    clampedY = minY;
    if (vy < 0) vy = 0;
    clamped = true;
  } else if (clampedY > maxY) {
    clampedY = maxY;
    if (vy > 0) vy = 0;
    clamped = true;
  }

  if (clamped) {
    const prevAngle = body.getAngle();
    body.setTransform(ctx._scratchVecA.set(clampedX, clampedY), prevAngle);
    const sweep = (body as unknown as PlanckBodySweep).m_sweep;
    if (sweep !== undefined) {
      sweep.a = prevAngle;
      sweep.a0 = prevAngle;
    }
    body.setLinearVelocity(ctx._scratchVecB.set(vx, vy));
  }
}

export function enforceBoundaryContainment(ctx: PhysicsWorldContext): void {
  for (let i = 0; i < ctx._fighters.length; i++) {
    const f = ctx._fighters[i];
    if (f.destroyed) {
      continue;
    }
    const b = f.bodies;
    const s = f.scale;
    containBody(ctx, b.head, 0.28 * s);
    containBody(ctx, b.torso, 0.28 * s);
    containBody(ctx, b.leftArm, 0.14 * s);
    containBody(ctx, b.rightArm, 0.14 * s);
    containBody(ctx, b.leftLeg, 0.14 * s);
    containBody(ctx, b.rightLeg, 0.14 * s);
    if (f.weaponBody !== null) {
      containBody(ctx, f.weaponBody, 0.08);
    }
  }
}

function clearStepBuffers(ctx: PhysicsWorldContext): void {
  ctx._projectilePool.releaseAll();
  ctx._pendingImpactCount = 0;
  ctx._pendingBarrelHitCount = 0;
  ctx._pendingBounceCount = 0;
  ctx._pendingSpikeKillCount = 0;
  ctx._stepOutput.hitStopTriggeredMs = 0;
  ctx._stepOutput.impactCount = 0;
  ctx._stepOutput.hazardEventCount = 0;
  ctx._stepOutput.damageEventCount = 0;
  ctx._stepOutput.swingTriggeredThisStep = false;
  ctx._stepOutput.swingWeaponId = DEFAULT_WEAPON_ID;
  ctx._stepOutput.projectileFiredThisStep = false;
  ctx._stepOutput.skillFiredThisStep = false;
  ctx._stepOutput.skillWeaponId = DEFAULT_WEAPON_ID;
  ctx._stepOutput.ultimateFiredThisStep = false;
  ctx._stepOutput.ultimateWeaponId = DEFAULT_WEAPON_ID;
  ctx._stepOutput.knockdownThisStep = false;
}

export function resetArena(ctx: PhysicsWorldContext): void {
  ctx._projMinX = -DEFAULT_PROJECTILE_BOUND_PAD_M;
  ctx._projMaxX = ctx.activeMap.widthM + DEFAULT_PROJECTILE_BOUND_PAD_M;
  ctx._projMinY = -DEFAULT_PROJECTILE_BOUND_PAD_M;
  ctx._projMaxY = ctx.activeMap.heightM + DEFAULT_PROJECTILE_BOUND_PAD_M;
  clearStepBuffers(ctx);

  for (let i = 0; i < ctx._fighters.length; i++) {
    resetFighterToSpawn(ctx, ctx._fighters[i]);
  }
  respawnBarrels(ctx);
}

/** Round reset: both duelists back on their marks, full HP, clean projectiles. */
export function resetPlayersForDuel(ctx: PhysicsWorldContext): void {
  for (let i = 0; i < ctx.players.length; i++) {
    const f = ctx.players[i];
    const prevGauge = f.ultimateGauge;
    resetFighterToSpawn(ctx, f);
    f.ultimateGauge = Math.min(50, Math.round(prevGauge * 0.5));
  }
  clearStepBuffers(ctx);
  respawnBarrels(ctx);
}

export function resetFighterToSpawn(
  ctx: PhysicsWorldContext,
  f: RagdollFighter,
): void {
  const sx = f.spawnX;
  const sy = f.spawnY;
  const s = f.scale;

  resetBody(ctx, f.bodies.torso, sx, sy);
  resetBody(ctx, f.bodies.head, sx, sy + 0.84 * s);
  resetBody(ctx, f.bodies.leftArm, sx - 0.36 * s, sy);
  resetBody(ctx, f.bodies.rightArm, sx + 0.36 * s, sy);
  resetBody(ctx, f.bodies.leftLeg, sx - 0.18 * s, sy - 0.86 * s);
  resetBody(ctx, f.bodies.rightLeg, sx + 0.18 * s, sy - 0.86 * s);
  if (f.weaponBody !== null) {
    const weaponOffsetY = -(0.32 * s + f.weaponReachM * 0.42);
    resetBody(ctx, f.weaponBody, sx + 0.36 * s, sy + weaponOffsetY);
  }

  f.hp = f.maxHp;
  f.dead = false;
  f.invulnTimerSec = 0;
  f.bounceCooldownSec = 0;
  f.cheatStiffnessTimerSec = 0;
  f.hitCooldownSec = 0;
  f.jumpCooldownSec = 0;
  f.grounded = false;
  f.knockCount = 0;
  f.walkPhase = 0;
  f.swingBoostTimerSec = 0;
  f.swingContactTimerSec = 0;
  f.swingDir = 1;
  f.smoothedAimAngleRad = 0;
  f.aimInitialized = false;
  f.aimWobblePhase = f.fighterId * 1.7;
  f.worldAimAngleRad = f.fighterId === 1 ? 0 : Math.PI;
  f.manualAimActive = false;
  f.stunTimerSec = 0;
  f.slowTimerSec = 0;
  f.slowFactor = 1;
  f.airJumpsUsed = 0;
  f.dashCooldownSec = 0;
  f.wallKickCooldownSec = 0;
  f.furyTimerSec = 0;
  f.shieldHp = 0;
  f.hasteTimerSec = 0;
  f.teleportCooldownSec = 0;
  f.sawCooldownSec = 0;
  f.bumperCooldownSec = 0;
  f.lavaCooldownSec = 0;
  f.tetherTimerSec = 0;
  f.tetherTickSec = 0;
  f.tetherTargetFighterId = 0;
  f.glacialWallSec = 0;
  f.glacialWallX = 0;
  f.glacialWallY = 0;
  f.ultimateAimX = 0;
  f.ultimateAimY = 0;
  f.skillCooldownSec = 0;
  f.parryTimerSec = 0;
  f.megaBonkTimerSec = 0;
  f.slamWindowSec = 0;
  f.slamCooldownSec = 0;
  f.lastAttackerFighterId = 0;
  f.ultimateGauge = 0;
  f.activeUltimate = null;
  f.ultimateDelaySec = 0;
  f.ultimateActiveSec = 0;
  f.ultimateTickSec = 0;
}

export function resetBody(
  ctx: PhysicsWorldContext,
  body: planck.Body,
  x: number,
  y: number,
): void {
  body.setTransform(ctx._scratchVecA.set(x, y), 0);
  body.setLinearVelocity(ctx._scratchVecB.set(0, 0));
  body.setAngularVelocity(0);
  body.setAwake(true);
}
