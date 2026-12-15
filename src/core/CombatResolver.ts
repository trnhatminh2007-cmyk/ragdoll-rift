import * as planck from 'planck';
import {
  BARREL_TRIGGER_IMPACT_SPEED,
  BARREL_WEAPON_TRIGGER_SPEED,
  CRIT_DAMAGE_MULTIPLIER,
  CRIT_IMPACT_SPEED_MPS,
  CRIT_WAR_HAMMER_SPEED_MPS,
  GRENADE_BLAST_DAMAGE_MULT,
  GRENADE_BLAST_RADIUS_M,
  GRENADE_PROJECTILE_IMPULSE,
  GRENADE_PROJECTILE_LIFE_SEC,
  GRENADE_PROJECTILE_RADIUS_M,
  GRENADE_PROJECTILE_SPEED_MPS,
  HIT_STOP_HEAVY_MS,
  HIT_STOP_LIGHT_MS,
  HIT_STOP_NORMAL_MS,
  HIT_STOP_SKILL_MS,
  HIT_STOP_WALL_SLAM_MS,
  MAX_ACTIVE_PROJECTILES,
  MAX_IMPACT_EVENTS_PER_STEP,
  MINI_GRENADE_BLAST_RADIUS_M,
  MINI_GRENADE_DAMAGE_MULT,
  MINI_GRENADE_LIFE_SEC,
  MINI_GRENADE_SPEED_MPS,
  MIN_WEAPON_IMPACT_SPEED,
  PLASMA_WAVE_IMPULSE,
  PLASMA_WAVE_LIFE_SEC,
  PLASMA_WAVE_RADIUS_M,
  PLASMA_WAVE_SPEED_MPS,
  PVP_HIT_INVULN_SEC,
  SLAM_BOUNCE_MULT,
  SLAM_BONUS_DAMAGE_MAX,
  SLAM_COOLDOWN_SEC,
  SLAM_MIN_SPEED_MPS,
  SLAM_TORQUE_IMPULSE,
  SLAM_WINDOW_SEC,
  SPEAR_LUNGE_LIFE_SEC,
  SPEAR_LUNGE_RADIUS_M,
  SPEAR_LUNGE_SPEED_MPS,
  SWING_CONTACT_KNOCKBACK_MULT,
  SWING_CONTACT_MIN_DAMAGE_MULT,
  ULTIMATE_GAIN_DEALT,
  WEAPON_KNOCKBACK_IMPULSE,
} from '../config/constants';
import {
  WEAPONS,
  computeWeaponDamage as computeWeaponDamageFromDef,
} from '../config/weapons';
import {
  type FixtureTag,
  isFixtureTag,
  type RagdollFighter,
} from './RagdollFactory';
import type { PhysicsWorldContext } from './PhysicsWorldContext';
import { clamp } from './MathUtils';
import { findNearestAimTarget } from './FighterController';
import { pushHazardEvent } from './StepEvents';
import type {
  ProjectileKind,
  ProjectileState,
} from './PhysicsWorldTypes';

export const MAX_PENDING_BARREL_HITS = 8;
export const MAX_PENDING_BOUNCE_CONTACTS = 16;
export const MAX_PENDING_SPIKE_KILLS = 16;
export const MAX_PENDING_SLAMS = 16;
export const DEFAULT_PROJECTILE_BOUND_PAD_M = 2.5;

export function beginContact(
  ctx: PhysicsWorldContext,
  contact: planck.Contact,
): void {
  const fixtureA = contact.getFixtureA();
  const fixtureB = contact.getFixtureB();
  const tagA = fixtureA.getUserData();
  const tagB = fixtureB.getUserData();

  if (!isFixtureTag(tagA) || !isFixtureTag(tagB)) {
    return;
  }

  // 1. Weapon vs Fighter impact
  let weaponFixture: planck.Fixture | null = null;
  let targetFixture: planck.Fixture | null = null;
  let targetFighterId = 0;

  if (
    tagA.kind === 'weapon' &&
    tagB.kind === 'fighter' &&
    tagA.fighterId !== tagB.fighterId
  ) {
    weaponFixture = fixtureA;
    targetFixture = fixtureB;
    targetFighterId = tagB.fighterId;
  } else if (
    tagB.kind === 'weapon' &&
    tagA.kind === 'fighter' &&
    tagB.fighterId !== tagA.fighterId
  ) {
    weaponFixture = fixtureB;
    targetFixture = fixtureA;
    targetFighterId = tagA.fighterId;
  }

  if (weaponFixture !== null && targetFixture !== null) {
    if (ctx._pendingImpactCount >= MAX_IMPACT_EVENTS_PER_STEP) {
      return;
    }

    const weaponBody = weaponFixture.getBody();
    const targetBody = targetFixture.getBody();

    let worldX = 0;
    let worldY = 0;
    const localManifold = contact.getManifold();
    if (localManifold.pointCount > 0) {
      contact.getWorldManifold(ctx._scratchManifold);
      const pt = ctx._scratchManifold.points[0];
      if (pt !== undefined) {
        worldX = pt.x;
        worldY = pt.y;
      } else {
        const pA = weaponBody.getPosition();
        const pB = targetBody.getPosition();
        worldX = (pA.x + pB.x) * 0.5;
        worldY = (pA.y + pB.y) * 0.5;
      }
    } else {
      const pA = weaponBody.getPosition();
      const pB = targetBody.getPosition();
      worldX = (pA.x + pB.x) * 0.5;
      worldY = (pA.y + pB.y) * 0.5;
    }

    const slot = ctx._pendingImpacts[ctx._pendingImpactCount];
    const weaponTag = weaponFixture.getUserData();
    slot.weaponBody = weaponBody;
    slot.targetBody = targetBody;
    slot.targetFighterId = targetFighterId;
    slot.attackerFighterId = isFixtureTag(weaponTag)
      ? weaponTag.fighterId
      : ctx.player.fighterId;
    slot.worldX = worldX;
    slot.worldY = worldY;
    slot.isSweep = false;
    ctx._pendingImpactCount += 1;
    return;
  }

  // 2. World hazard / hard-surface contacts
  let worldTag: FixtureTag | null = null;
  let otherTag: FixtureTag | null = null;
  let otherFixture: planck.Fixture | null = null;

  if (tagA.kind === 'world' && tagB.kind !== 'world') {
    worldTag = tagA;
    otherTag = tagB;
    otherFixture = fixtureB;
  } else if (tagB.kind === 'world' && tagA.kind !== 'world') {
    worldTag = tagB;
    otherTag = tagA;
    otherFixture = fixtureA;
  }

  if (worldTag === null || otherTag === null || otherFixture === null) {
    return;
  }

  // Wall-slam / floor-bounce: a launched duelist that hits a hard surface
  // during the brief post-hit window takes chip damage and bounces.
  if (
    otherTag.kind === 'fighter' &&
    (worldTag.part === 'wall' || worldTag.part === 'ground')
  ) {
    if (ctx._pendingSlamCount < MAX_PENDING_SLAMS) {
      const fighter = ctx.findFighterById(otherTag.fighterId);
      if (
        fighter !== null &&
        !fighter.dead &&
        fighter.slamWindowSec > 0 &&
        fighter.slamCooldownSec <= 0
      ) {
        const body = otherFixture.getBody();
        // Use the torso velocity so a limb-first wall contact still counts.
        const vel = fighter.bodies.torso.getLinearVelocity();
        const speed = Math.hypot(vel.x, vel.y);
        if (speed >= SLAM_MIN_SPEED_MPS) {
          let normalX = 0;
          let normalY = 1;
          let hitX = body.getPosition().x;
          let hitY = body.getPosition().y;
          if (contact.getManifold().pointCount > 0) {
            contact.getWorldManifold(ctx._scratchManifold);
            const n = ctx._scratchManifold.normal;
            const pt = ctx._scratchManifold.points[0];
            normalX = n.x;
            normalY = n.y;
            if (pt !== undefined) {
              hitX = pt.x;
              hitY = pt.y;
            }
          }
          // Box2D normals point A -> B. Flip when the fighter is fixture A so
          // the stored normal always pushes the fighter away from the surface.
          if (tagA.kind === 'fighter') {
            normalX = -normalX;
            normalY = -normalY;
          }
          const slot = ctx._pendingSlams[ctx._pendingSlamCount];
          slot.fighterId = fighter.fighterId;
          slot.worldX = hitX;
          slot.worldY = hitY;
          slot.normalX = normalX;
          slot.normalY = normalY;
          slot.speed = speed;
          slot.isWall = Math.abs(normalX) >= Math.abs(normalY);
          ctx._pendingSlamCount += 1;
          fighter.slamCooldownSec = SLAM_COOLDOWN_SEC;
          fighter.slamWindowSec = 0;
        }
      }
    }
  }

  if (worldTag.part === 'explosive_barrel') {
    if (ctx._pendingBarrelHitCount >= MAX_PENDING_BARREL_HITS) {
      return;
    }
    const otherBody = otherFixture.getBody();
    let impactSpeed = 0;
    if (otherTag.kind === 'weapon') {
      // A weapon swing always pops the barrel, whatever its contact speed.
      impactSpeed = BARREL_WEAPON_TRIGGER_SPEED;
    } else if (otherTag.kind === 'fighter') {
      const fighter = ctx.findFighterById(otherTag.fighterId);
      const v = otherBody.getLinearVelocity();
      const speed = Math.hypot(v.x, v.y);
      const launched =
        fighter !== null &&
        (fighter.stunTimerSec > 0 || fighter.slamWindowSec > 0);
      if (launched) {
        // KNOCKBACK: a launched duelist slammed into the barrel.
        impactSpeed = Math.max(speed, BARREL_TRIGGER_IMPACT_SPEED);
      } else if (Math.abs(v.y) > 4.5 && speed >= BARREL_TRIGGER_IMPACT_SPEED) {
        // A hard fall / dive (mostly vertical) still counts.
        impactSpeed = speed;
      } else {
        // Walking, running or a light brush must never pop a barrel.
        impactSpeed = 0;
      }
    } else {
      const v = otherBody.getLinearVelocity();
      impactSpeed = Math.hypot(v.x, v.y);
    }

    const slot = ctx._pendingBarrelHits[ctx._pendingBarrelHitCount];
    slot.barrelId = worldTag.hazardId ?? '';
    slot.triggeredByPlayer = true;
    slot.impactSpeed = impactSpeed;
    ctx._pendingBarrelHitCount += 1;
    return;
  }

  if (worldTag.part === 'bounce_pad' && otherTag.kind === 'fighter') {
    if (ctx._pendingBounceCount >= MAX_PENDING_BOUNCE_CONTACTS) {
      return;
    }
    const slot = ctx._pendingBounceContacts[ctx._pendingBounceCount];
    slot.fighterId = otherTag.fighterId;
    slot.hazardId = worldTag.hazardId ?? 'left';
    ctx._pendingBounceCount += 1;
    return;
  }

  if (worldTag.part === 'spike_pit' && otherTag.kind === 'fighter') {
    if (ctx._pendingSpikeKillCount >= MAX_PENDING_SPIKE_KILLS) {
      return;
    }
    const p = otherFixture.getBody().getPosition();
    const slot = ctx._pendingSpikeKills[ctx._pendingSpikeKillCount];
    slot.fighterId = otherTag.fighterId;
    slot.worldX = p.x;
    slot.worldY = p.y;
    ctx._pendingSpikeKillCount += 1;
  }
}

/**
 * A weapon that is already touching a fighter never fires a fresh
 * begin-contact event, so a swing that starts inside the rival used to deal no
 * damage. While the swing window is open, re-sample the touching contacts and
 * queue them as chip impacts so the hit still lands.
 */
export function queueOverlapImpacts(ctx: PhysicsWorldContext): void {
  for (let p = 0; p < ctx.players.length; p++) {
    const attacker = ctx.players[p];
    if (attacker.dead || attacker.weaponBody === null) {
      continue;
    }
    if (attacker.swingContactTimerSec <= 0) {
      continue;
    }

    const weaponBody = attacker.weaponBody;
    for (let ce = weaponBody.getContactList(); ce !== null; ce = ce.next) {
      if (ctx._pendingImpactCount >= MAX_IMPACT_EVENTS_PER_STEP) {
        return;
      }
      const contact = ce.contact;
      if (!contact.isTouching()) {
        continue;
      }

      const fixtureA = contact.getFixtureA();
      const fixtureB = contact.getFixtureB();
      const tagA = fixtureA.getUserData();
      const tagB = fixtureB.getUserData();
      if (!isFixtureTag(tagA) || !isFixtureTag(tagB)) {
        continue;
      }

      let targetTag: FixtureTag | null = null;
      let targetIsA = false;
      if (tagA.kind === 'fighter') {
        targetTag = tagA;
        targetIsA = true;
      } else if (tagB.kind === 'fighter') {
        targetTag = tagB;
        targetIsA = false;
      }
      if (targetTag === null || targetTag.fighterId === attacker.fighterId) {
        continue;
      }

      const targetFighter = ctx.findFighterById(targetTag.fighterId);
      if (
        targetFighter === null ||
        targetFighter.dead ||
        targetFighter.hitCooldownSec > 0
      ) {
        continue;
      }

      let queuedIdx = -1;
      for (let i = 0; i < ctx._pendingImpactCount; i++) {
        if (ctx._pendingImpacts[i].targetFighterId === targetFighter.fighterId) {
          queuedIdx = i;
          break;
        }
      }
      if (queuedIdx >= 0) {
        ctx._pendingImpacts[queuedIdx].isSweep = true;
        continue;
      }

      let worldX = 0;
      let worldY = 0;
      if (contact.getManifold().pointCount > 0) {
        contact.getWorldManifold(ctx._scratchManifold);
        const pt = ctx._scratchManifold.points[0];
        if (pt !== undefined) {
          worldX = pt.x;
          worldY = pt.y;
        }
      }
      if (worldX === 0 && worldY === 0) {
        const targetCenter = targetFighter.bodies.torso.getWorldCenter();
        worldX = targetCenter.x;
        worldY = targetCenter.y;
      }

      const slot = ctx._pendingImpacts[ctx._pendingImpactCount];
      slot.weaponBody = weaponBody;
      slot.targetBody = targetIsA ? fixtureA.getBody() : fixtureB.getBody();
      slot.targetFighterId = targetFighter.fighterId;
      slot.attackerFighterId = attacker.fighterId;
      slot.worldX = worldX;
      slot.worldY = worldY;
      slot.isSweep = true;
      ctx._pendingImpactCount += 1;
    }
  }
}

export function resolvePendingImpacts(ctx: PhysicsWorldContext): void {
  for (let i = 0; i < ctx._pendingImpactCount; i++) {
    const pending = ctx._pendingImpacts[i];
    const weaponBody = pending.weaponBody;
    const targetBody = pending.targetBody;
    if (weaponBody === null || targetBody === null) {
      continue;
    }

    const attackerFighter =
      ctx.findFighterById(pending.attackerFighterId) ?? ctx.player;
    const attackerTorsoPos = attackerFighter.bodies.torso.getPosition();

    const targetFighter = ctx.findFighterById(pending.targetFighterId);
    if (
      targetFighter === null ||
      targetFighter.dead ||
      targetFighter.hitCooldownSec > 0 ||
      targetFighter === attackerFighter
    ) {
      continue;
    }

    const wCenter = weaponBody.getWorldCenter();
    const wLinVel = weaponBody.getLinearVelocity();
    const wAngVel = weaponBody.getAngularVelocity();
    const rx = pending.worldX - wCenter.x;
    const ry = pending.worldY - wCenter.y;
    const weaponPointVx = wLinVel.x - wAngVel * ry;
    const weaponPointVy = wLinVel.y + wAngVel * rx;

    const targetVel = targetBody.getLinearVelocity();
    const relVx = weaponPointVx - targetVel.x;
    const relVy = weaponPointVy - targetVel.y;
    const relSpeed = Math.hypot(relVx, relVy);

    if (relSpeed < MIN_WEAPON_IMPACT_SPEED && !pending.isSweep) {
      continue;
    }

    const targetTorsoPos = targetFighter.bodies.torso.getPosition();
    let dirX = targetTorsoPos.x - attackerTorsoPos.x;
    let dirY = targetTorsoPos.y - attackerTorsoPos.y + 0.35;

    if (relSpeed > 0.001) {
      dirX = dirX * 0.55 + (relVx / relSpeed) * 0.45;
      dirY = dirY * 0.55 + (relVy / relSpeed) * 0.45 + 0.25;
    }

    const dirLen = Math.hypot(dirX, dirY);
    if (dirLen > 0.0001) {
      dirX /= dirLen;
      dirY /= dirLen;
    } else {
      dirX = 1;
      dirY = 0.35;
    }

    // Knight sword Parry Dash: consume the window and reflect the blow.
    if (targetFighter.parryTimerSec > 0) {
      targetFighter.parryTimerSec = 0;
      targetFighter.invulnTimerSec = Math.max(
        targetFighter.invulnTimerSec,
        0.25,
      );
      attackerFighter.stunTimerSec = Math.max(
        attackerFighter.stunTimerSec,
        0.55,
      );
      const atk = attackerFighter.bodies.torso;
      atk.applyLinearImpulse(
        ctx._scratchVecB.set(-dirX * 18, Math.abs(dirY) * 8 + 6),
        atk.getWorldCenter(),
        true,
      );
      attackerFighter.invulnTimerSec = 0;
      damagePlayerFighter(
        ctx,
        attackerFighter,
        8,
        -dirX * 12,
        4,
        PVP_HIT_INVULN_SEC,
        true,
      );
      ctx.addUltimate(targetFighter, 12);
      pushHazardEvent(
        ctx,
        'parry',
        pending.worldX,
        pending.worldY,
        1.4,
        targetFighter.fighterId,
        'parry',
      );
      ctx._stepOutput.hitStopTriggeredMs = Math.max(
        ctx._stepOutput.hitStopTriggeredMs,
        HIT_STOP_SKILL_MS,
      );
      continue;
    }

    // Signature trait: heavier weapons launch further and spin the ragdoll.
    const massFactor = clamp(
      0.72 + attackerFighter.weaponMassKg * 0.42,
      0.8,
      1.9,
    );
    const isChipSweep =
      pending.isSweep && relSpeed < MIN_WEAPON_IMPACT_SPEED;
    const impulseMag = computeKnockbackImpulse(
      attackerFighter.weaponMassKg,
      attackerFighter.weaponKnockbackMult,
      relSpeed,
      isChipSweep,
    );
    const speedCrit =
      relSpeed >= CRIT_IMPACT_SPEED_MPS ||
      (attackerFighter.weaponId === 'war_hammer' &&
        relSpeed >= CRIT_WAR_HAMMER_SPEED_MPS);
    const isCrit = speedCrit;
    const isMegaBonk = attackerFighter.megaBonkTimerSec > 0;
    let damage = 0;
    if (isChipSweep) {
      damage = Math.max(
        1,
        Math.round(
          attackerFighter.weaponDamage * SWING_CONTACT_MIN_DAMAGE_MULT,
        ),
      );
    } else {
      const baseScaled = computeWeaponDamage(attackerFighter, relSpeed);
      damage = isCrit
        ? Math.max(1, Math.round(baseScaled * CRIT_DAMAGE_MULTIPLIER))
        : baseScaled;
      if (isMegaBonk) {
        damage = Math.max(1, Math.round(damage * 1.35));
      }
    }
    const fury = attackerFighter.furyTimerSec > 0 ? 1.35 : 1;
    const knockbackMag = (isChipSweep
      ? impulseMag * SWING_CONTACT_KNOCKBACK_MULT
      : impulseMag) * fury;
    damage = Math.max(1, Math.round(damage * fury));

    const wasDead = targetFighter.dead;
    const landed = damagePlayerFighter(
      ctx,
      targetFighter,
      damage,
      dirX * knockbackMag,
      dirY * knockbackMag + (isMegaBonk ? 12 : 0),
      PVP_HIT_INVULN_SEC,
      isCrit,
    );
    if (!landed) {
      continue;
    }

    targetFighter.lastAttackerFighterId = attackerFighter.fighterId;
    targetFighter.slamWindowSec = SLAM_WINDOW_SEC;
    targetFighter.bodies.torso.applyAngularImpulse(
      (dirX >= 0 ? 1 : -1) * (1.2 + massFactor) * SLAM_TORQUE_IMPULSE,
      true,
    );

    if (isMegaBonk) {
      attackerFighter.megaBonkTimerSec = 0;
      targetFighter.stunTimerSec = Math.max(targetFighter.stunTimerSec, 1.2);
      pushHazardEvent(
        ctx,
        'skill_blast',
        pending.worldX,
        pending.worldY,
        1.4,
        attackerFighter.fighterId,
        'mega_bonk',
      );
    }

    if (attackerFighter.weaponId === 'frying_pan') {
      // BONK: extra platform bounce plus the star / sound-wave cue.
      targetFighter.bodies.torso.applyLinearImpulse(
        ctx._scratchVecA.set(-dirX * 2.5, 9),
        targetFighter.bodies.torso.getWorldCenter(),
        true,
      );
      pushHazardEvent(
        ctx,
        'skill_blast',
        pending.worldX,
        pending.worldY,
        1.1,
        attackerFighter.fighterId,
        'pan_bonk',
      );
    } else if (attackerFighter.weaponId === 'shadow_scythe' && isCrit) {
      // Hooked by the tip of the blade: drag the victim back toward the reaper.
      const owner = attackerFighter.bodies.torso.getPosition();
      const backX = owner.x - pending.worldX;
      const backY = owner.y - pending.worldY;
      const backLen = Math.max(0.001, Math.hypot(backX, backY));
      const pull = 10 + attackerFighter.weaponDamage * 0.4;
      targetFighter.bodies.torso.applyLinearImpulse(
        ctx._scratchVecA.set(
          (backX / backLen) * pull,
          (backY / backLen) * pull + 3,
        ),
        targetFighter.bodies.torso.getWorldCenter(),
        true,
      );
    }

    const killedTarget = !wasDead && targetFighter.dead;
    if (
      damage > 0 &&
      attackerFighter.activeUltimate === null &&
      attackerFighter.ultimateActiveSec <= 0
    ) {
      ctx.addUltimate(attackerFighter, damage * ULTIMATE_GAIN_DEALT);
    }

    targetFighter.hitCooldownSec = attackerFighter.weaponHitCooldownSec;

    const outIdx = ctx._stepOutput.impactCount;
    if (outIdx < MAX_IMPACT_EVENTS_PER_STEP) {
      const outImpact = ctx._impacts[outIdx];
      outImpact.worldX = pending.worldX;
      outImpact.worldY = pending.worldY;
      outImpact.intensity = clamp(relSpeed / 10, 0.4, 2.0);
      outImpact.targetFighterId = targetFighter.fighterId;
      outImpact.damage = damage;
      outImpact.isCrit = isCrit;
      outImpact.relSpeed = relSpeed;
      outImpact.killedTarget = killedTarget;
      ctx._stepOutput.impactCount = outIdx + 1;
    }

    const hitStopMs = computeHitStopMs(
      damage,
      attackerFighter.weaponMassKg,
      isCrit,
      isMegaBonk,
    );
    ctx._stepOutput.hitStopTriggeredMs = Math.max(
      ctx._stepOutput.hitStopTriggeredMs,
      hitStopMs,
    );
  }

  ctx._pendingImpactCount = 0;

  // Resolve deferred barrel impacts strictly outside world.step()
  for (let i = 0; i < ctx._pendingBarrelHitCount; i++) {
    const hit = ctx._pendingBarrelHits[i];
    if (hit.impactSpeed >= BARREL_TRIGGER_IMPACT_SPEED) {
      ctx.detonateBarrel(hit.barrelId, hit.triggeredByPlayer);
    }
  }
  ctx._pendingBarrelHitCount = 0;
}

/** Apply the wall-slam / floor-bounce bonus after `world.step()`. */
export function resolvePendingSlams(ctx: PhysicsWorldContext): void {
  // Position fallback: a fast launch that ended flush against a wall/floor
  // still slams even when Box2D does not fire a fresh begin-contact.
  for (let fIdx = 0; fIdx < ctx._fighters.length; fIdx++) {
    const fighter = ctx._fighters[fIdx];
    if (
      fighter.dead ||
      fighter.destroyed ||
      fighter.slamWindowSec <= 0 ||
      fighter.slamCooldownSec > 0 ||
      ctx._pendingSlamCount >= MAX_PENDING_SLAMS
    ) {
      continue;
    }
    const torso = fighter.bodies.torso;
    const pos = torso.getPosition();
    const vel = torso.getLinearVelocity();
    let nx = 0;
    let ny = 0;
    let speed = 0;
    const speedX = Math.abs(vel.x);
    const speedY = Math.abs(vel.y);
    if (pos.x >= ctx.activeMap.rightWallX - 0.85) {
      nx = -1;
      ny = 0;
      speed = Math.max(SLAM_MIN_SPEED_MPS, speedX);
    } else if (pos.x <= ctx.activeMap.leftWallX + 0.85) {
      nx = 1;
      ny = 0;
      speed = Math.max(SLAM_MIN_SPEED_MPS, speedX);
    } else if (pos.y <= ctx.activeMap.floorY + 0.95) {
      nx = 0;
      ny = 1;
      speed = Math.max(SLAM_MIN_SPEED_MPS, speedY);
    }
    if (speed > 0) {
      const slot = ctx._pendingSlams[ctx._pendingSlamCount];
      slot.fighterId = fighter.fighterId;
      slot.worldX = pos.x;
      slot.worldY = pos.y;
      slot.normalX = nx;
      slot.normalY = ny;
      slot.speed = speed;
      slot.isWall = nx !== 0;
      ctx._pendingSlamCount += 1;
      fighter.slamWindowSec = 0;
      fighter.slamCooldownSec = SLAM_COOLDOWN_SEC;
    }
  }

  for (let i = 0; i < ctx._pendingSlamCount; i++) {
    const slam = ctx._pendingSlams[i];
    const fighter = ctx.findFighterById(slam.fighterId);
    if (fighter === null || fighter.dead) {
      continue;
    }
    const bonus = Math.max(
      1,
      Math.min(SLAM_BONUS_DAMAGE_MAX, Math.round(slam.speed * 0.7)),
    );
    damagePlayerFighter(
      ctx,
      fighter,
      bonus,
      slam.normalX * slam.speed * 0.22,
      slam.normalY * slam.speed * 0.22,
      0.1,
      true,
    );

    // Bounce the ragdoll off the surface so a slam reads physically.
    for (const part of [
      fighter.bodies.torso,
      fighter.bodies.head,
      fighter.bodies.leftArm,
      fighter.bodies.rightArm,
      fighter.bodies.leftLeg,
      fighter.bodies.rightLeg,
    ]) {
      const vel = part.getLinearVelocity();
      const vn = vel.x * slam.normalX + vel.y * slam.normalY;
      if (vn < 0) {
        const bounce = -vn * SLAM_BOUNCE_MULT;
        part.setLinearVelocity(
          ctx._scratchVecA.set(
            vel.x + slam.normalX * bounce,
            vel.y + slam.normalY * bounce,
          ),
        );
      }
    }
    fighter.bodies.torso.applyTorque(
      (slam.isWall ? 1 : -1) * slam.speed * 0.12,
      true,
    );

    pushHazardEvent(
      ctx,
      'wall_slam',
      slam.worldX,
      slam.worldY,
      clamp(slam.speed / 10, 0.6, 2.0),
      fighter.fighterId,
      slam.isWall ? 'wall' : 'floor',
    );
    ctx._stepOutput.hitStopTriggeredMs = Math.max(
      ctx._stepOutput.hitStopTriggeredMs,
      HIT_STOP_WALL_SLAM_MS,
    );
  }
  ctx._pendingSlamCount = 0;
}

function ownerSlot(ctx: PhysicsWorldContext, fighter: RagdollFighter): 0 | 1 {
  return fighter === ctx.player ? 0 : 1;
}

export function spawnProjectile(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
  kind: ProjectileKind,
  dx: number,
  dy: number,
  speed: number,
  damage: number,
  impulse: number,
  radiusM: number,
  lifeSec: number,
  blastRadiusM: number,
  gravityScale = 0,
): ProjectileState | null {
  if (ctx._projectilePool.activeCount >= MAX_ACTIVE_PROJECTILES) {
    return null;
  }
  const from = fighter.bodies.torso.getPosition();
  const proj = ctx._projectilePool.acquire();
  const fury = fighter.furyTimerSec > 0 ? 1.35 : 1;
  proj.active = true;
  proj.kind = kind;
  proj.owner = ownerSlot(ctx, fighter);
  proj.ownerFighterId = fighter.fighterId;
  proj.x = from.x + dx * 0.8;
  proj.y = from.y + 0.3 + dy * 0.8;
  proj.vx = dx * speed;
  proj.vy = dy * speed;
  proj.radiusM = radiusM;
  proj.damage = Math.max(1, Math.round(damage * fury));
  proj.impulse = impulse * fury;
  proj.blastRadiusM = blastRadiusM;
  proj.gravityScale = gravityScale;
  proj.lifeSec = 0;
  proj.maxLifeSec = lifeSec;
  ctx._stepOutput.projectileFiredThisStep = true;
  return proj;
}

const _aimScratch = { dx: 1, dy: 0 };

function aimAtRival(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
): { dx: number; dy: number } {
  if (fighter.manualAimActive) {
    _aimScratch.dx = Math.cos(fighter.worldAimAngleRad);
    _aimScratch.dy = Math.sin(fighter.worldAimAngleRad);
    return _aimScratch;
  }
  const target = findNearestAimTarget(ctx, fighter);
  const fallbackX = fighter === ctx.player ? 1 : -1;
  if (target === null) {
    _aimScratch.dx = fallbackX;
    _aimScratch.dy = 0;
    return _aimScratch;
  }
  if (fighter.aimInitialized) {
    _aimScratch.dx = Math.cos(fighter.worldAimAngleRad);
    _aimScratch.dy = Math.sin(fighter.worldAimAngleRad);
    return _aimScratch;
  }
  const from = fighter.bodies.torso.getPosition();
  const to = target.bodies.torso.getPosition();
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len <= 0.0001) {
    _aimScratch.dx = fallbackX;
    _aimScratch.dy = 0;
    return _aimScratch;
  }
  _aimScratch.dx = dx / len;
  _aimScratch.dy = dy / len;
  return _aimScratch;
}

export function fireGrenade(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
): void {
  const aim = aimAtRival(ctx, fighter);
  spawnProjectile(
    ctx,
    fighter,
    'grenade',
    aim.dx,
    aim.dy,
    GRENADE_PROJECTILE_SPEED_MPS,
    Math.max(1, Math.round(fighter.weaponDamage * GRENADE_BLAST_DAMAGE_MULT)),
    GRENADE_PROJECTILE_IMPULSE,
    GRENADE_PROJECTILE_RADIUS_M,
    GRENADE_PROJECTILE_LIFE_SEC,
    GRENADE_BLAST_RADIUS_M,
    0.55,
  );
}

export function fireClusterBurst(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
): void {
  const aim = aimAtRival(ctx, fighter);
  const base = Math.atan2(aim.dy, aim.dx);
  for (let i = 0; i < 3; i++) {
    const angle = base + (i - 1) * 0.22;
    spawnProjectile(
      ctx,
      fighter,
      'mini_grenade',
      Math.cos(angle),
      Math.sin(angle),
      MINI_GRENADE_SPEED_MPS,
      Math.max(1, Math.round(fighter.weaponSkillDamage * MINI_GRENADE_DAMAGE_MULT)),
      fighter.weaponSkillImpulse * 0.8,
      GRENADE_PROJECTILE_RADIUS_M * 0.8,
      MINI_GRENADE_LIFE_SEC,
      MINI_GRENADE_BLAST_RADIUS_M,
      0.65,
    );
  }
}

export function firePlasmaWave(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
): void {
  const aim = aimAtRival(ctx, fighter);
  spawnProjectile(
    ctx,
    fighter,
    'plasma_wave',
    aim.dx,
    aim.dy,
    PLASMA_WAVE_SPEED_MPS,
    fighter.weaponSkillDamage,
    PLASMA_WAVE_IMPULSE,
    PLASMA_WAVE_RADIUS_M,
    PLASMA_WAVE_LIFE_SEC,
    0.8,
    0,
  );
}

export function firePiercingLunge(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
): void {
  const aim = aimAtRival(ctx, fighter);
  spawnProjectile(
    ctx,
    fighter,
    'spear_lunge',
    aim.dx,
    aim.dy,
    SPEAR_LUNGE_SPEED_MPS,
    fighter.weaponSkillDamage,
    fighter.weaponSkillImpulse,
    SPEAR_LUNGE_RADIUS_M,
    SPEAR_LUNGE_LIFE_SEC,
    0.6,
    0,
  );
}

export function fireRiftImpaler(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
): void {
  const aim = aimAtRival(ctx, fighter);
  spawnProjectile(
    ctx,
    fighter,
    'rift_impaler',
    aim.dx,
    0,
    36,
    fighter.weaponUltimateDamage,
    fighter.weaponUltimateImpulse,
    0.55,
    0.6,
    1.3,
    0,
  );
}

export function fireNukeBarrage(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
): void {
  const aim = aimAtRival(ctx, fighter);
  const base = Math.atan2(aim.dy, aim.dx);
  for (let i = 0; i < 5; i++) {
    const angle = base + (i - 2) * 0.2;
    spawnProjectile(
      ctx,
      fighter,
      'nuke_grenade',
      Math.cos(angle),
      Math.sin(angle) + 0.35,
      15 + i * 1.2,
      Math.max(1, Math.round(fighter.weaponUltimateDamage * 0.55)),
      fighter.weaponUltimateImpulse * 0.7,
      0.36,
      1.8,
      2.2,
      0.7,
    );
  }
}

function detonateProjectileBlast(
  ctx: PhysicsWorldContext,
  p: ProjectileState,
  directTargetId: number,
): void {
  const attacker = ctx.findFighterById(p.ownerFighterId);
  const isUltimateProj = p.kind === 'nuke_grenade';

  if (p.blastRadiusM > 0) {
    for (let i = 0; i < ctx._fighters.length; i++) {
      const target = ctx._fighters[i];
      if (
        target.dead ||
        target.destroyed ||
        target.fighterId === directTargetId ||
        target.fighterId === p.ownerFighterId
      ) {
        continue;
      }
      const pos = target.bodies.torso.getPosition();
      const dx = pos.x - p.x;
      const dy = pos.y - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist > p.blastRadiusM) {
        continue;
      }

      const falloff = Math.max(0.35, 1 - dist / p.blastRadiusM);
      const aoeDamage = Math.max(1, Math.round(p.damage * falloff));
      let bDirX = dx;
      let bDirY = dy + 0.35;
      const bLen = Math.hypot(bDirX, bDirY);
      if (bLen > 0.0001) {
        bDirX /= bLen;
        bDirY /= bLen;
      } else {
        bDirX = 0;
        bDirY = 1;
      }

      if (isUltimateProj) {
        target.invulnTimerSec = 0;
      }
      const landed = damagePlayerFighter(
        ctx,
        target,
        aoeDamage,
        bDirX * p.impulse * falloff,
        Math.max(4, bDirY * p.impulse * falloff),
        PVP_HIT_INVULN_SEC,
        p.kind !== 'mini_grenade',
      );
      target.slamWindowSec = SLAM_WINDOW_SEC;
      if (attacker !== null) {
        target.lastAttackerFighterId = attacker.fighterId;
        if (landed && !isUltimateProj && aoeDamage > 0) {
          ctx.addUltimate(attacker, aoeDamage * ULTIMATE_GAIN_DEALT);
        }
      }
    }

    for (let b = 0; b < ctx._barrels.length; b++) {
      const barrel = ctx._barrels[b];
      if (
        !barrel.exploded &&
        Math.hypot(barrel.x - p.x, barrel.y - p.y) <= p.blastRadiusM
      ) {
        ctx.detonateBarrel(barrel.id, true);
      }
    }
  }

  pushHazardEvent(
    ctx,
    'shockwave_blast',
    p.x,
    p.y,
    Math.max(0.8, p.blastRadiusM),
    directTargetId > 0 ? directTargetId : p.ownerFighterId,
    p.kind,
  );
}

export function updateProjectiles(
  ctx: PhysicsWorldContext,
  dtSec: number,
): void {
  const map = ctx.activeMap;
  const active = ctx._projectilePool.activeItemsView;
  for (let i = active.length - 1; i >= 0; i--) {
    const p = active[i];
    if (p.kind !== 'gravity_orb') {
      p.x += p.vx * dtSec;
      p.y += p.vy * dtSec;
    }
    p.lifeSec += dtSec;
    if (p.hitCooldownSec > 0) {
      p.hitCooldownSec = Math.max(0, p.hitCooldownSec - dtSec);
    }

    if (p.kind === 'chakram_disc' && p.lifeSec >= p.boomerangSec) {
      const owner = ctx.findFighterById(p.ownerFighterId);
      if (owner !== null) {
        const oPos = owner.bodies.torso.getPosition();
        const dx = oPos.x - p.x;
        const dy = oPos.y - p.y;
        const len = Math.hypot(dx, dy);
        if (len > 0.45) {
          const speed = 26;
          // Curve the return leg so the disc loops back instead of beelining.
          const curve =
            Math.sin((p.lifeSec / Math.max(0.001, p.maxLifeSec)) * Math.PI) *
            0.34;
          const nx = -dy / len;
          const ny = dx / len;
          p.vx = (dx / len) * speed + nx * speed * curve;
          p.vy = (dy / len) * speed + ny * speed * curve;
        } else {
          p.lifeSec = p.maxLifeSec;
        }
      }
    }

    let bounced = false;
    const canBounce =
      p.kind === 'grenade' ||
      p.kind === 'mini_grenade' ||
      p.kind === 'nuke_grenade' ||
      (p.kind === 'ricochet_disc' && p.bouncesLeft > 0);
    if (p.gravityScale > 0) {
      p.vy -= 10 * p.gravityScale * dtSec;
    }
    if (canBounce) {
      if (p.y <= map.floorY + p.radiusM) {
        p.y = map.floorY + p.radiusM;
        p.vy = Math.abs(p.vy) * 0.55;
        p.vx *= 0.9;
        bounced = true;
      } else if (p.y >= map.ceilingY - p.radiusM) {
        p.y = map.ceilingY - p.radiusM;
        p.vy = -Math.abs(p.vy) * 0.55;
        bounced = true;
      }
      if (p.x <= map.leftWallX + p.radiusM) {
        p.x = map.leftWallX + p.radiusM;
        p.vx = Math.abs(p.vx) * 0.7;
        bounced = true;
      } else if (p.x >= map.rightWallX - p.radiusM) {
        p.x = map.rightWallX - p.radiusM;
        p.vx = -Math.abs(p.vx) * 0.7;
        bounced = true;
      }
    }

    const fuseExpired = p.lifeSec >= p.maxLifeSec;
    let shouldRecycle =
      fuseExpired ||
      p.x < ctx._projMinX ||
      p.x > ctx._projMaxX ||
      p.y < ctx._projMinY ||
      p.y > ctx._projMaxY;

    if (!shouldRecycle) {
      for (let platIdx = 0; platIdx < map.platforms.length; platIdx++) {
        const plat = map.platforms[platIdx];
        if (plat.kind === 'moving') {
          continue;
        }
        const halfW = plat.width * 0.5;
        const halfH = plat.height * 0.5;
        const padW = canBounce ? halfW + p.radiusM : halfW;
        const padH = canBounce ? halfH + p.radiusM : halfH;
        const minX = plat.centerX - padW;
        const maxX = plat.centerX + padW;
        const minY = plat.centerY - padH;
        const maxY = plat.centerY + padH;
        if (p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY) {
          if (!canBounce) {
            shouldRecycle = true;
            break;
          }
          const penLeft = p.x - minX;
          const penRight = maxX - p.x;
          const penBottom = p.y - minY;
          const penTop = maxY - p.y;
          const minPen = Math.min(penLeft, penRight, penBottom, penTop);
          if (minPen === penTop) {
            p.y = maxY;
            p.vy = Math.abs(p.vy) * 0.55;
            p.vx *= 0.9;
            bounced = true;
          } else if (minPen === penBottom) {
            p.y = minY;
            p.vy = -Math.abs(p.vy) * 0.55;
            bounced = true;
          } else if (minPen === penLeft) {
            p.x = minX;
            p.vx = -Math.abs(p.vx) * 0.7;
            bounced = true;
          } else {
            p.x = maxX;
            p.vx = Math.abs(p.vx) * 0.7;
            bounced = true;
          }
        }
      }
    }

    if (bounced && p.kind === 'ricochet_disc') {
      p.bouncesLeft = Math.max(0, p.bouncesLeft - 1);
      pushHazardEvent(
        ctx,
        'shockwave_blast',
        p.x,
        p.y,
        0.6,
        0,
        'ricochet_disc',
      );
    }

    let directTargetId = 0;
    let hitDirX = 1;

    if (p.kind === 'gravity_orb') {
      if (!fuseExpired) {
        for (let fIdx = 0; fIdx < ctx._fighters.length; fIdx++) {
          const target = ctx._fighters[fIdx];
          if (target.dead || target.destroyed) {
            continue;
          }
          const tPos = target.bodies.torso.getPosition();
          const dx = p.x - tPos.x;
          const dy = p.y - tPos.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 0.0001 && dist <= p.pullRadiusM) {
            const pull = (p.pullStrength * dtSec) / dist;
            target.bodies.torso.applyLinearImpulse(
              ctx._scratchVecA.set(dx * pull, dy * pull + 1.2 * dtSec),
              target.bodies.torso.getWorldCenter(),
              true,
            );
          }
        }
        for (let bIdx = 0; bIdx < ctx._barrels.length; bIdx++) {
          const barrel = ctx._barrels[bIdx];
          if (barrel.exploded) {
            continue;
          }
          const dx = p.x - barrel.x;
          const dy = p.y - barrel.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 0.0001 && dist <= p.pullRadiusM) {
            const pull = (p.pullStrength * dtSec * 0.5) / dist;
            barrel.body.applyLinearImpulse(
              ctx._scratchVecA.set(dx * pull, dy * pull),
              barrel.body.getWorldCenter(),
              true,
            );
          }
        }
      } else {
        ctx.triggerShockwave(
          p.x,
          p.y,
          p.blastRadiusM,
          p.damage,
          p.impulse,
          p.ownerFighterId,
          p.ownerFighterId,
          true,
        );
        pushHazardEvent(
          ctx,
          'ultimate',
          p.x,
          p.y,
          p.blastRadiusM,
          p.ownerFighterId,
          'gravity_well_burst',
        );
        ctx._stepOutput.hitStopTriggeredMs = Math.max(
          ctx._stepOutput.hitStopTriggeredMs,
          90,
        );
        shouldRecycle = true;
      }
    }

    if (!shouldRecycle && p.kind !== 'gravity_orb') {
      const speed = Math.hypot(p.vx, p.vy);
      const dirX = speed > 0.0001 ? p.vx / speed : 1;
      const dirY = speed > 0.0001 ? p.vy / speed : 0;
      hitDirX = dirX;

      for (let fIdx = 0; fIdx < ctx._fighters.length; fIdx++) {
        const target = ctx._fighters[fIdx];
        if (
          target.dead ||
          target.destroyed ||
          p.ownerFighterId === target.fighterId
        ) {
          continue;
        }
        const pPos = target.bodies.torso.getPosition();
        const hitR = p.radiusM + 0.65 * target.scale;
        const dx = pPos.x - p.x;
        const dy = p.kind === 'rift_impaler' ? 0 : pPos.y - p.y;
        if (dx * dx + dy * dy <= hitR * hitR) {
          const canDeflect =
            p.kind === 'grenade' ||
            p.kind === 'mini_grenade' ||
            p.kind === 'plasma_wave';
          if (target.parryTimerSec > 0 && canDeflect) {
            p.vx = -p.vx;
            p.vy = -p.vy;
            p.ownerFighterId = target.fighterId;
            p.owner = ownerSlot(ctx, target);
            p.lifeSec = 0;
            target.parryTimerSec = 0;
            target.invulnTimerSec = Math.max(target.invulnTimerSec, 0.25);
            pushHazardEvent(
              ctx,
              'parry',
              p.x,
              p.y,
              1.3,
              target.fighterId,
              'parry',
            );
            ctx._stepOutput.hitStopTriggeredMs = Math.max(
              ctx._stepOutput.hitStopTriggeredMs,
              HIT_STOP_SKILL_MS,
            );
            break;
          }

          if (
            target.parryTimerSec > 0 &&
            (p.kind === 'spear_lunge' || p.kind === 'rift_impaler')
          ) {
            target.parryTimerSec = 0;
            target.stunTimerSec = Math.max(target.stunTimerSec, 0.6);
            pushHazardEvent(
              ctx,
              'skill_blast',
              p.x,
              p.y,
              1.2,
              target.fighterId,
              'guard_break',
            );
          }

          const isUltimateProj =
            p.kind === 'rift_impaler' || p.kind === 'nuke_grenade';
          if (isUltimateProj) {
            target.invulnTimerSec = 0;
          }
          const landed = damagePlayerFighter(
            ctx,
            target,
            p.damage,
            dirX * p.impulse,
            Math.max(3.5, dirY * p.impulse * 0.5),
            PVP_HIT_INVULN_SEC,
            p.kind !== 'mini_grenade',
          );
          const attacker = ctx.findFighterById(p.ownerFighterId);
          if (attacker !== null) {
            if (landed && !isUltimateProj && p.damage > 0) {
              ctx.addUltimate(attacker, p.damage * ULTIMATE_GAIN_DEALT);
            }
            target.lastAttackerFighterId = attacker.fighterId;
            if (landed && p.healOwner > 0) {
              attacker.hp = Math.min(attacker.maxHp, attacker.hp + p.healOwner);
              const aPos = attacker.bodies.torso.getPosition();
              pushHazardEvent(
                ctx,
                'shockwave_blast',
                aPos.x,
                aPos.y,
                1.4,
                attacker.fighterId,
                'soul_reap_heal',
              );
            }
          }
          if (p.slowSec > 0) {
            target.slowTimerSec = Math.max(target.slowTimerSec, p.slowSec);
            target.slowFactor = Math.min(target.slowFactor, 0.5);
          }
          if (p.kind === 'tesla_zap') {
            target.stunTimerSec = Math.max(target.stunTimerSec, 0.18);
          }
          target.slamWindowSec = SLAM_WINDOW_SEC;
          directTargetId = target.fighterId;
          if (p.hitsLeft > 1) {
            p.hitsLeft -= 1;
            p.hitCooldownSec = 0.18;
            p.x -= dirX * 0.3;
          } else {
            shouldRecycle = true;
          }
          break;
        }
      }
    }

    if (canBounce && (directTargetId > 0 || fuseExpired)) {
      detonateProjectileBlast(ctx, p, directTargetId);
    } else if (directTargetId > 0) {
      if (p.kind === 'rift_impaler') {
        pushHazardEvent(
          ctx,
          'ultimate',
          p.x,
          p.y,
          2.2,
          p.ownerFighterId,
          'rift_impaler',
          hitDirX >= 0 ? 1 : -1,
        );
      }
      pushHazardEvent(
        ctx,
        'shockwave_blast',
        p.x,
        p.y,
        Math.max(0.5, p.blastRadiusM),
        directTargetId,
        p.kind,
      );
    }

    if (shouldRecycle) {
      ctx._projectilePool.release(p);
    }
  }
}

import { damagePlayerFighter } from './DamageResolver';
export { damagePlayerFighter };

export function recycleOutOfBoundsProjectiles(
  ctx: PhysicsWorldContext,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
): void {
  ctx._projMinX = minX;
  ctx._projMaxX = maxX;
  ctx._projMinY = minY;
  ctx._projMaxY = maxY;
  const active = ctx._projectilePool.activeItemsView;
  for (let i = active.length - 1; i >= 0; i--) {
    const p = active[i];
    if (p.x < minX || p.x > maxX || p.y < minY || p.y > maxY) {
      ctx._projectilePool.release(p);
    }
  }
}

/** Mass-weighted swing impulse (exported for balance tests). */
export function computeKnockbackImpulse(
  weaponMassKg: number,
  knockbackMultiplier: number,
  relSpeed: number,
  isChipSweep: boolean,
): number {
  const speedScale = clamp(relSpeed / 3.5, 1.0, 2.8);
  const massFactor = clamp(0.72 + weaponMassKg * 0.42, 0.8, 1.9);
  const impulse =
    WEAPON_KNOCKBACK_IMPULSE * speedScale * knockbackMultiplier * massFactor;
  return isChipSweep ? impulse * SWING_CONTACT_KNOCKBACK_MULT : impulse;
}

/** Weight-tiered hit-stop for the HUD/feel tests. */
export function computeHitStopMs(
  damage: number,
  weaponMassKg: number,
  isCrit: boolean,
  isMegaBonk: boolean,
): number {
  if (isMegaBonk) return 120;
  if (isCrit || weaponMassKg >= 1.2 || damage >= 25) {
    return HIT_STOP_HEAVY_MS;
  }
  if (damage < 8) return HIT_STOP_LIGHT_MS;
  return HIT_STOP_NORMAL_MS;
}

export function computeWeaponDamage(
  attacker: RagdollFighter,
  relSpeed: number,
): number {
  return computeWeaponDamageFromDef(WEAPONS[attacker.weaponId], relSpeed);
}

export function nextRand(ctx: PhysicsWorldContext): number {
  const v = ctx._rng();
  if (!Number.isFinite(v)) {
    return 0;
  }
  return v < 0 ? 0 : v >= 1 ? 0.999999 : v;
}

