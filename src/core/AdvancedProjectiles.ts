import type { PhysicsWorldContext } from './PhysicsWorldContext';
import type { RagdollFighter } from './RagdollFactory';
import { findNearestAimTarget } from './FighterController';
import { spawnProjectile } from './CombatResolver';

/** Compact aim helper shared by the slot 7-12 ranged weapons. */
function aim(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
): { dx: number; dy: number } {
  if (fighter.manualAimActive) {
    return {
      dx: Math.cos(fighter.worldAimAngleRad),
      dy: Math.sin(fighter.worldAimAngleRad),
    };
  }
  const target = findNearestAimTarget(ctx, fighter);
  const from = fighter.bodies.torso.getPosition();
  if (target === null) {
    return { dx: fighter === ctx.player ? 1 : -1, dy: 0 };
  }
  const to = target.bodies.torso.getPosition();
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len <= 0.0001) {
    return { dx: fighter === ctx.player ? 1 : -1, dy: 0 };
  }
  return { dx: dx / len, dy: dy / len };
}

export function fireVoidSlash(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
): void {
  const a = aim(ctx, fighter);
  const p = spawnProjectile(
    ctx,
    fighter,
    'void_slash',
    a.dx,
    a.dy,
    22,
    fighter.weaponSkillDamage,
    fighter.weaponSkillImpulse,
    0.55,
    0.8,
    0,
  );
  if (p !== null) {
    p.healOwner = 6;
    p.slowSec = 0.4;
  }
}

export function fireTeslaZap(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
): void {
  const a = aim(ctx, fighter);
  const p = spawnProjectile(
    ctx,
    fighter,
    'tesla_zap',
    a.dx,
    a.dy,
    42,
    fighter.weaponDamage,
    10,
    0.3,
    0.85,
    0,
  );
  if (p !== null) {
    p.slowSec = 0.55;
  }
}

export function fireChakram(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
): void {
  const a = aim(ctx, fighter);
  const p = spawnProjectile(
    ctx,
    fighter,
    'chakram_disc',
    a.dx,
    a.dy,
    24,
    fighter.weaponDamage,
    18,
    0.45,
    1.7,
    0,
  );
  if (p !== null) {
    p.boomerangSec = 0.55;
    p.hitsLeft = 2;
    p.hitCooldownSec = 0.18;
  }
}

export function fireRicochetDisc(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
): void {
  const a = aim(ctx, fighter);
  const p = spawnProjectile(
    ctx,
    fighter,
    'ricochet_disc',
    a.dx,
    a.dy,
    30,
    fighter.weaponSkillDamage,
    fighter.weaponSkillImpulse,
    0.45,
    1.6,
    0,
  );
  if (p !== null) {
    p.bouncesLeft = 3;
    p.hitsLeft = 3;
    p.hitCooldownSec = 0.16;
  }
}

export function fireFrostBolt(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
): void {
  const a = aim(ctx, fighter);
  const p = spawnProjectile(
    ctx,
    fighter,
    'frost_bolt',
    a.dx,
    a.dy,
    46,
    fighter.weaponDamage,
    9,
    0.28,
    0.95,
    0,
  );
  if (p !== null) {
    p.slowSec = 0.85;
  }
}

export function fireRailBolt(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
): void {
  const a = aim(ctx, fighter);
  const torso = fighter.bodies.torso;
  torso.applyLinearImpulse(
    ctx._scratchVecA.set(-a.dx * 9, 2.5),
    torso.getWorldCenter(),
    true,
  );
  spawnProjectile(
    ctx,
    fighter,
    'rail_bolt',
    a.dx,
    a.dy,
    86,
    fighter.weaponDamage,
    30,
    0.24,
    1.05,
    0,
  );
}

export function fireGravityOrb(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
): void {
  const a = aim(ctx, fighter);
  const p = spawnProjectile(
    ctx,
    fighter,
    'gravity_orb',
    a.dx,
    a.dy,
    0,
    0,
    0,
    0.6,
    1.85,
    3.2,
  );
  if (p === null) {
    return;
  }
  const from = fighter.bodies.torso.getPosition();
  const target = findNearestAimTarget(ctx, fighter);
  let dist = 3.4;
  if (target !== null) {
    const to = target.bodies.torso.getPosition();
    dist = Math.min(5.4, Math.max(2.0, Math.hypot(to.x - from.x, to.y - from.y)));
  }
  p.x = from.x + a.dx * dist;
  p.y = Math.max(1.2, from.y + a.dy * dist);
  p.vx = 0;
  p.vy = 0;
  p.damage = fighter.weaponSkillDamage;
  p.impulse = fighter.weaponSkillImpulse;
  p.pullRadiusM = 4.2;
  p.pullStrength = 62;
}
