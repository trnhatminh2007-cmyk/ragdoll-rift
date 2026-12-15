import { PVP_HIT_INVULN_SEC, SLAM_WINDOW_SEC } from '../config/constants';
import { WEAPONS, type WeaponDefinition } from '../config/weapons';
import { damagePlayerFighter } from './CombatResolver';
import { findNearestAimTarget } from './FighterController';
import type { PhysicsWorldContext } from './PhysicsWorldContext';
import type { RagdollFighter } from './RagdollFactory';
import { pushHazardEvent } from './StepEvents';
import { beginSkillAct } from './SkillChoreography';

function applySlow(
  target: RagdollFighter,
  seconds: number,
  factor: number,
): void {
  target.slowTimerSec = Math.max(target.slowTimerSec, seconds);
  target.slowFactor = Math.min(target.slowFactor, factor);
}

function strike(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
  target: RagdollFighter,
  damage: number,
  impulseX: number,
  impulseY: number,
  stunSec: number,
  grant: boolean,
): boolean {
  target.invulnTimerSec = 0;
  const landed = damagePlayerFighter(
    ctx,
    target,
    damage,
    impulseX,
    impulseY,
    PVP_HIT_INVULN_SEC,
    grant,
  );
  if (landed && grant) {
    ctx.addUltimate(fighter, damage * 0.35);
  }
  target.stunTimerSec = Math.max(target.stunTimerSec, stunSec);
  target.slamWindowSec = SLAM_WINDOW_SEC;
  target.lastAttackerFighterId = fighter.fighterId;
  return landed;
}

/**
 * Slot 7-12 normal skills. Returns true when the skill id belongs to this
 * module (so PhysicsWorld can fall through to the legacy switch otherwise).
 */
export function castAdvancedSkill(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
  def: WeaponDefinition,
  dirX: number,
  _dirY: number,
): boolean {
  // All advanced skills use the shared windup -> active -> impact beats.
  if (beginSkillAct(ctx, fighter, def.skill, dirX)) {
    return true;
  }

  return false;
}

/** Slot 7-12 ultimates. Returns true when handled here. */
export function castAdvancedUltimate(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
  def: WeaponDefinition,
  dirX: number,
  _dirY: number,
): boolean {
  const from = fighter.bodies.torso.getPosition();
  const target = findNearestAimTarget(ctx, fighter);
  if (target !== null) {
    const to = target.bodies.torso.getPosition();
    fighter.ultimateAimX = to.x;
    fighter.ultimateAimY = to.y;
  } else {
    fighter.ultimateAimX = from.x + dirX * 3;
    fighter.ultimateAimY = from.y;
  }

  switch (def.ultimate) {
    case 'death_spiral': {
      fighter.ultimateActiveSec = 1.0;
      fighter.ultimateTickSec = 0.25;
      pushHazardEvent(
        ctx,
        'ultimate',
        from.x,
        from.y,
        3.0,
        fighter.fighterId,
        'death_spiral',
      );
      ctx._stepOutput.hitStopTriggeredMs = Math.max(
        ctx._stepOutput.hitStopTriggeredMs,
        90,
      );
      return true;
    }
    case 'giga_piledriver': {
      fighter.ultimateDelaySec = 0.32;
      pushHazardEvent(
        ctx,
        'ultimate',
        from.x,
        from.y,
        2.4,
        fighter.fighterId,
        'giga_charge',
        dirX >= 0 ? 1 : -1,
      );
      return true;
    }
    case 'thunder_cage': {
      fighter.ultimateDelaySec = 0.3;
      pushHazardEvent(
        ctx,
        'ultimate',
        fighter.ultimateAimX,
        fighter.ultimateAimY,
        3.2,
        fighter.fighterId,
        'thunder_cage_charge',
      );
      return true;
    }
    case 'blade_vortex': {
      fighter.ultimateActiveSec = 1.3;
      fighter.ultimateTickSec = 0.22;
      fighter.ultimateAimX = (from.x + fighter.ultimateAimX) * 0.5;
      fighter.ultimateAimY = (from.y + fighter.ultimateAimY) * 0.5;
      pushHazardEvent(
        ctx,
        'ultimate',
        fighter.ultimateAimX,
        fighter.ultimateAimY,
        3.2,
        fighter.fighterId,
        'blade_vortex',
      );
      return true;
    }
    case 'blizzard_nova': {
      fighter.ultimateDelaySec = 0.35;
      pushHazardEvent(
        ctx,
        'ultimate',
        fighter.ultimateAimX,
        fighter.ultimateAimY,
        4.6,
        fighter.fighterId,
        'blizzard_charge',
      );
      return true;
    }
    case 'orbital_strike': {
      fighter.ultimateDelaySec = 0.35;
      pushHazardEvent(
        ctx,
        'ultimate',
        fighter.ultimateAimX,
        fighter.ultimateAimY,
        1.7,
        fighter.fighterId,
        'orbital_lock',
      );
      return true;
    }
    default:
      return false;
  }
}

/** Resolve delayed slot 7-12 ultimates (meteor-style delay timer). */
export function executeAdvancedDelayedUltimate(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
  kind: string,
): boolean {
  const def = WEAPONS[fighter.weaponId];
  const from = fighter.bodies.torso.getPosition();
  if (kind === 'giga_piledriver') {
    const torso = fighter.bodies.torso;
    torso.applyLinearImpulse(
      ctx._scratchVecA.set(
        fighter.ultimateAimX >= from.x ? 24 : -24,
        -6,
      ),
      torso.getWorldCenter(),
      true,
    );
    let hitAny = false;
    for (let i = 0; i < ctx._fighters.length; i++) {
      const rival = ctx._fighters[i];
      if (rival === fighter || rival.dead || rival.destroyed) {
        continue;
      }
      const to = rival.bodies.torso.getPosition();
      if (Math.hypot(to.x - fighter.ultimateAimX, to.y - from.y) <= 2.6) {
        hitAny =
          strike(
            ctx,
            fighter,
            rival,
            def.ultimateDamage,
            (to.x >= from.x ? 1 : -1) * 20,
            -46,
            1.4,
            true,
          ) || hitAny;
      }
    }
    ctx.triggerShockwave(
      fighter.ultimateAimX,
      1.2,
      2.8,
      hitAny ? 0 : def.ultimateDamage * 0.5,
      def.ultimateImpulse * 0.7,
      fighter.fighterId,
      fighter.fighterId,
      !hitAny,
    );
    pushHazardEvent(
      ctx,
      'ultimate',
      fighter.ultimateAimX,
      1.2,
      2.8,
      fighter.fighterId,
      'giga_piledriver',
    );
    ctx._stepOutput.hitStopTriggeredMs = Math.max(
      ctx._stepOutput.hitStopTriggeredMs,
      170,
    );
    return true;
  }
  if (kind === 'thunder_cage') {
    const x = fighter.ultimateAimX;
    const y = fighter.ultimateAimY;
    for (let i = 0; i < ctx._fighters.length; i++) {
      const rival = ctx._fighters[i];
      if (rival === fighter || rival.dead || rival.destroyed) {
        continue;
      }
      const to = rival.bodies.torso.getPosition();
      if (Math.hypot(to.x - x, to.y - y) <= 3.4) {
        strike(
          ctx,
          fighter,
          rival,
          def.ultimateDamage,
          (to.x >= x ? 1 : -1) * 12,
          44,
          1.2,
          true,
        );
        applySlow(rival, 2.0, 0.42);
      }
    }
    pushHazardEvent(
      ctx,
      'ultimate',
      x,
      y,
      3.4,
      fighter.fighterId,
      'thunder_cage',
    );
    ctx._stepOutput.hitStopTriggeredMs = Math.max(
      ctx._stepOutput.hitStopTriggeredMs,
      140,
    );
    return true;
  }
  if (kind === 'blizzard_nova') {
    const x = fighter.ultimateAimX;
    const y = fighter.ultimateAimY;
    for (let i = 0; i < ctx._fighters.length; i++) {
      const rival = ctx._fighters[i];
      if (rival === fighter || rival.dead || rival.destroyed) {
        continue;
      }
      const to = rival.bodies.torso.getPosition();
      if (Math.hypot(to.x - x, to.y - y) <= 4.6) {
        strike(
          ctx,
          fighter,
          rival,
          def.ultimateDamage,
          (to.x >= x ? 1 : -1) * 10,
          22,
          0.8,
          true,
        );
        applySlow(rival, 2.6, 0.4);
      }
    }
    pushHazardEvent(
      ctx,
      'ultimate',
      x,
      y,
      4.6,
      fighter.fighterId,
      'blizzard_nova',
    );
    ctx._stepOutput.hitStopTriggeredMs = Math.max(
      ctx._stepOutput.hitStopTriggeredMs,
      120,
    );
    return true;
  }
  if (kind === 'orbital_strike') {
    const x = fighter.ultimateAimX;
    const y = fighter.ultimateAimY;
    for (let i = 0; i < ctx._fighters.length; i++) {
      const rival = ctx._fighters[i];
      if (rival === fighter || rival.dead || rival.destroyed) {
        continue;
      }
      const to = rival.bodies.torso.getPosition();
      if (Math.hypot(to.x - x, to.y - y) <= 1.8) {
        strike(
          ctx,
          fighter,
          rival,
          def.ultimateDamage,
          (to.x >= x ? 1 : -1) * 8,
          -50,
          1.0,
          true,
        );
      }
    }
    pushHazardEvent(
      ctx,
      'ultimate',
      x,
      y,
      1.8,
      fighter.fighterId,
      'orbital_strike',
    );
    ctx._stepOutput.hitStopTriggeredMs = Math.max(
      ctx._stepOutput.hitStopTriggeredMs,
      160,
    );
    return true;
  }
  return false;
}

/** Per-tick AoE for channelled slot 7-12 ultimates. */
export function applyAdvancedUltimateTick(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
): boolean {
  const kind = fighter.activeUltimate;
  if (kind !== 'death_spiral' && kind !== 'blade_vortex') {
    return false;
  }
  const from = fighter.bodies.torso.getPosition();
  const isFinal =
    kind === 'death_spiral'
      ? fighter.ultimateActiveSec <= 0.25
      : fighter.ultimateActiveSec <= 0.22;
  for (let i = 0; i < ctx._fighters.length; i++) {
    const target = ctx._fighters[i];
    if (target === fighter || target.dead || target.destroyed) {
      continue;
    }
    const to = target.bodies.torso.getPosition();
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dist = Math.hypot(dx, dy);
    const radius = kind === 'death_spiral' ? 3.0 : 3.2;
    if (dist > radius) {
      continue;
    }
    const len = Math.max(0.0001, dist);
    target.invulnTimerSec = 0;
    const damage = isFinal ? 13 : 6;
    const dirMul = kind === 'death_spiral' && !isFinal ? -1 : 1;
    damagePlayerFighter(
      ctx,
      target,
      damage,
      dirMul * (dx / len) * 11,
      dirMul * ((dy + 0.2) / len) * 9 + (isFinal ? 9 : 2),
      PVP_HIT_INVULN_SEC,
      isFinal,
    );
    target.stunTimerSec = Math.max(target.stunTimerSec, 0.18);
    target.slamWindowSec = SLAM_WINDOW_SEC;
    target.lastAttackerFighterId = fighter.fighterId;
    pushHazardEvent(
      ctx,
      'ultimate',
      to.x,
      to.y,
      isFinal ? 2.0 : 0.9,
      fighter.fighterId,
      kind === 'death_spiral' ? 'death_spiral_tick' : 'blade_vortex_tick',
    );
  }
  ctx._stepOutput.hitStopTriggeredMs = Math.max(
    ctx._stepOutput.hitStopTriggeredMs,
    isFinal ? 110 : 35,
  );
  return true;
}

/** Slow timers, Arc Tether ticks and Glacial Wall lifetime. */
export function updateAdvancedStatuses(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
  dtSec: number,
): void {
  if (fighter.slowTimerSec > 0) {
    fighter.slowTimerSec = Math.max(0, fighter.slowTimerSec - dtSec);
    if (fighter.slowTimerSec <= 0) {
      fighter.slowFactor = 1;
    }
  }
  if (fighter.glacialWallSec > 0) {
    const nextWall = Math.max(0, fighter.glacialWallSec - dtSec);
    const wallX = fighter.glacialWallX;
    const wallY = fighter.glacialWallY;
    for (let i = 0; i < ctx._fighters.length; i++) {
      const rival = ctx._fighters[i];
      if (rival === fighter || rival.dead || rival.destroyed) {
        continue;
      }
      const p = rival.bodies.torso.getPosition();
      const dx = p.x - wallX;
      const dy = p.y - wallY;
      const dist = Math.hypot(dx, dy);
      if (dist > 1.15) {
        continue;
      }
      // The ice wall is solid: shove intruders out and chill them.
      const len = Math.max(0.001, dist);
      const push = (1.15 - dist) * 24 + 6;
      rival.bodies.torso.applyLinearImpulse(
        ctx._scratchVecA.set(
          (dx / len) * push,
          (dy / len) * push * 0.35 + 2,
        ),
        rival.bodies.torso.getWorldCenter(),
        true,
      );
      applySlow(rival, 0.6, 0.6);
      rival.slowTimerSec = Math.max(rival.slowTimerSec, 0.6);
    }
    if (nextWall <= 0 && fighter.glacialWallSec > 0) {
      // The wall shatters when its lifetime ends.
      pushHazardEvent(
        ctx,
        'skill_blast',
        wallX,
        wallY,
        1.4,
        fighter.fighterId,
        'glacial_wall_shatter',
      );
    }
    fighter.glacialWallSec = nextWall;
  }
  if (fighter.tetherTimerSec > 0) {
    fighter.tetherTimerSec = Math.max(0, fighter.tetherTimerSec - dtSec);
    fighter.tetherTickSec -= dtSec;
    const target = ctx.findFighterById(fighter.tetherTargetFighterId);
    if (fighter.tetherTimerSec <= 0 || target === null || target.dead) {
      fighter.tetherTimerSec = 0;
      fighter.tetherTargetFighterId = 0;
      fighter.tetherTickSec = 0;
    } else {
      // Live cable: constant tension drags the victim toward the caster.
      const from = fighter.bodies.torso.getPosition();
      const to = target.bodies.torso.getPosition();
      const dx = from.x - to.x;
      const dy = from.y - to.y;
      const len = Math.max(0.001, Math.hypot(dx, dy));
      const tension = 26 * dtSec * 60;
      target.bodies.torso.applyLinearImpulse(
        ctx._scratchVecA.set(
          (dx / len) * tension,
          (dy / len) * tension * 0.4,
        ),
        target.bodies.torso.getWorldCenter(),
        true,
      );
      if (fighter.tetherTickSec <= 0) {
        fighter.tetherTickSec += 0.3;
        target.invulnTimerSec = 0;
        damagePlayerFighter(
          ctx,
          target,
          Math.max(1, Math.round(fighter.weaponSkillDamage * 0.3)),
          0,
          2,
          PVP_HIT_INVULN_SEC,
          false,
        );
        applySlow(target, 1.2, 0.45);
        pushHazardEvent(
          ctx,
          'skill_blast',
          to.x,
          to.y,
          1.2,
          fighter.fighterId,
          'arc_tether_tick',
        );
      }
    }
  }
}
