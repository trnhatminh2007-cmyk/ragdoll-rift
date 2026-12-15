import { PVP_HIT_INVULN_SEC, SLAM_WINDOW_SEC, ULTIMATE_GAIN_DEALT } from '../config/constants';
import { WEAPONS, type WeaponDefinition, type WeaponSkillId } from '../config/weapons';
import { fireGravityOrb, fireRicochetDisc, fireVoidSlash } from './AdvancedProjectiles';
import { damagePlayerFighter } from './CombatResolver';
import { findNearestAimTarget } from './FighterController';
import type { PhysicsWorldContext } from './PhysicsWorldContext';
import type { RagdollFighter } from './RagdollFactory';
import { pushHazardEvent } from './StepEvents';

export const SKILL_ACT_NONE = 0;
export const SKILL_ACT_PARRY_DASH = 1;
export const SKILL_ACT_SEISMIC_SLAM = 2;
export const SKILL_ACT_PIERCING_LUNGE = 3;
export const SKILL_ACT_MEGA_BONK = 4;
export const SKILL_ACT_ROCKET_UPPERCUT = 5;
export const SKILL_ACT_SOUL_REAP = 6;
export const SKILL_ACT_ARC_TETHER = 7;
export const SKILL_ACT_RICOCHET_TOSS = 8;
export const SKILL_ACT_GLACIAL_WALL = 9;
export const SKILL_ACT_GRAVITY_WELL = 10;

export const SKILL_PHASE_NONE = 0;
export const SKILL_PHASE_WINDUP = 1;
export const SKILL_PHASE_ACTIVE = 2;

const WINDUP_SEC: Record<number, number> = {
  [SKILL_ACT_PARRY_DASH]: 0.09,
  [SKILL_ACT_SEISMIC_SLAM]: 0.14,
  [SKILL_ACT_PIERCING_LUNGE]: 0.1,
  [SKILL_ACT_MEGA_BONK]: 0.1,
  [SKILL_ACT_ROCKET_UPPERCUT]: 0.09,
  [SKILL_ACT_SOUL_REAP]: 0.1,
  [SKILL_ACT_ARC_TETHER]: 0.1,
  [SKILL_ACT_RICOCHET_TOSS]: 0.09,
  [SKILL_ACT_GLACIAL_WALL]: 0.12,
  [SKILL_ACT_GRAVITY_WELL]: 0.11,
};

const ACTIVE_SEC: Record<number, number> = {
  [SKILL_ACT_PARRY_DASH]: 0.3,
  [SKILL_ACT_SEISMIC_SLAM]: 0.65,
  [SKILL_ACT_PIERCING_LUNGE]: 0.26,
  [SKILL_ACT_MEGA_BONK]: 0.2,
  [SKILL_ACT_ROCKET_UPPERCUT]: 0.24,
  [SKILL_ACT_SOUL_REAP]: 0.12,
  [SKILL_ACT_ARC_TETHER]: 0.12,
  [SKILL_ACT_RICOCHET_TOSS]: 0.1,
  [SKILL_ACT_GLACIAL_WALL]: 0.12,
  [SKILL_ACT_GRAVITY_WELL]: 0.1,
};

const SKILL_TO_ACT: Record<WeaponSkillId, number> = {
  parry_dash: SKILL_ACT_PARRY_DASH,
  seismic_slam: SKILL_ACT_SEISMIC_SLAM,
  piercing_lunge: SKILL_ACT_PIERCING_LUNGE,
  mega_bonk: SKILL_ACT_MEGA_BONK,
  plasma_wave: SKILL_ACT_NONE,
  cluster_burst: SKILL_ACT_NONE,
  soul_reap: SKILL_ACT_SOUL_REAP,
  rocket_uppercut: SKILL_ACT_ROCKET_UPPERCUT,
  arc_tether: SKILL_ACT_ARC_TETHER,
  ricochet_toss: SKILL_ACT_RICOCHET_TOSS,
  glacial_wall: SKILL_ACT_GLACIAL_WALL,
  gravity_well: SKILL_ACT_GRAVITY_WELL,
};

/** Skill ids that use the shared 3-beat windup / active / impact state machine. */
export function skillActIdFor(skill: WeaponSkillId): number {
  return SKILL_TO_ACT[skill] ?? SKILL_ACT_NONE;
}

/**
 * Beat 1: pull the hand / weapon into its windup pose. No hit-stop and no
 * damage happen here; only a tiny charge glow is emitted at the weapon tip.
 */
export function beginSkillAct(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
  skill: WeaponSkillId,
  dirX: number,
): boolean {
  const actId = skillActIdFor(skill);
  if (actId === SKILL_ACT_NONE) {
    return false;
  }
  fighter.skillActId = actId;
  fighter.skillActPhase = SKILL_PHASE_WINDUP;
  fighter.skillActTimerSec = WINDUP_SEC[actId];
  fighter.skillActDirX = dirX >= 0 ? 1 : -1;
  fighter.skillActHitMask = 0;
  if (skill === 'parry_dash') {
    // The guard is up from the cast frame; only the damage waits for contact.
    fighter.parryTimerSec = 0.38;
    fighter.swingContactTimerSec = 0.22;
    fighter.swingBoostTimerSec = 0.24;
  }
  const def = WEAPONS[fighter.weaponId];
  const from = fighter.bodies.torso.getPosition();
  pushHazardEvent(
    ctx,
    'skill_blast',
    from.x + fighter.skillActDirX * 0.5,
    from.y + 0.35,
    0.6,
    fighter.fighterId,
    `${def.skill}_windup`,
    fighter.skillActDirX,
  );
  return true;
}

function strikeTarget(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
  target: RagdollFighter,
  def: WeaponDefinition,
  impulseX: number,
  impulseY: number,
  stunSec: number,
  hitStopMs: number,
  hazardId: string,
): boolean {
  target.invulnTimerSec = 0;
  const landed = damagePlayerFighter(
    ctx,
    target,
    def.skillDamage,
    impulseX,
    impulseY,
    PVP_HIT_INVULN_SEC,
    true,
  );
  if (!landed) {
    return false;
  }
  target.stunTimerSec = Math.max(target.stunTimerSec, stunSec);
  target.slamWindowSec = SLAM_WINDOW_SEC;
  target.lastAttackerFighterId = fighter.fighterId;
  ctx.addUltimate(fighter, def.skillDamage * ULTIMATE_GAIN_DEALT);
  ctx._stepOutput.hitStopTriggeredMs = Math.max(
    ctx._stepOutput.hitStopTriggeredMs,
    hitStopMs,
  );
  const from = fighter.bodies.torso.getPosition();
  const to = target.bodies.torso.getPosition();
  pushHazardEvent(
    ctx,
    'skill_blast',
    to.x,
    to.y,
    1.3,
    fighter.fighterId,
    hazardId,
    to.x >= from.x ? 1 : -1,
  );
  return true;
}

function tryContactHit(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
  def: WeaponDefinition,
  reachM: number,
  impulseX: number,
  impulseY: number,
  stunSec: number,
  hitStopMs: number,
  hazardId: string,
): void {
  const from = fighter.bodies.torso.getPosition();
  for (let i = 0; i < ctx._fighters.length; i++) {
    const target = ctx._fighters[i];
    if (
      target === fighter ||
      target.dead ||
      target.destroyed ||
      (fighter.skillActHitMask & (1 << (i & 30))) !== 0
    ) {
      continue;
    }
    const to = target.bodies.torso.getPosition();
    if (Math.hypot(to.x - from.x, to.y - from.y) > reachM) {
      continue;
    }
    fighter.skillActHitMask |= 1 << (i & 30);
    if (hazardId === 'piercing_lunge' && target.parryTimerSec > 0) {
      target.parryTimerSec = 0;
    }
    strikeTarget(
      ctx,
      fighter,
      target,
      def,
      impulseX,
      impulseY,
      stunSec,
      hitStopMs,
      hazardId,
    );
    break;
  }
}

function activeAdvancedSkill(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
  def: WeaponDefinition,
): void {
  const from = fighter.bodies.torso.getPosition();
  const dirX = fighter.skillActDirX;
  if (def.skill === 'soul_reap') {
    fireVoidSlash(ctx, fighter);
    pushHazardEvent(
      ctx,
      'skill_blast',
      from.x,
      from.y,
      1.4,
      fighter.fighterId,
      'soul_reap',
      dirX,
    );
    return;
  }
  if (def.skill === 'arc_tether') {
    const target = findNearestAimTarget(ctx, fighter);
    if (target !== null) {
      const to = target.bodies.torso.getPosition();
      if (Math.hypot(to.x - from.x, to.y - from.y) <= 7.5) {
        fighter.tetherTargetFighterId = target.fighterId;
        fighter.tetherTimerSec = 1.2;
        fighter.tetherTickSec = 0.3;
        strikeTarget(
          ctx,
          fighter,
          target,
          def,
          (to.x - from.x) * 0.6,
          6,
          0.2,
          60,
          'arc_tether',
        );
        target.slowTimerSec = Math.max(target.slowTimerSec, 1.4);
        target.slowFactor = Math.min(target.slowFactor, 0.45);
      }
    }
    return;
  }
  if (def.skill === 'ricochet_toss') {
    fireRicochetDisc(ctx, fighter);
    pushHazardEvent(
      ctx,
      'skill_blast',
      from.x,
      from.y,
      1.4,
      fighter.fighterId,
      'ricochet_toss',
      dirX,
    );
    return;
  }
  if (def.skill === 'gravity_well') {
    fireGravityOrb(ctx, fighter);
    pushHazardEvent(
      ctx,
      'skill_blast',
      from.x,
      from.y,
      3.2,
      fighter.fighterId,
      'gravity_well',
    );
    return;
  }
  if (def.skill === 'glacial_wall') {
    fighter.glacialWallSec = 1.6;
    fighter.glacialWallX = from.x + dirX * 1.3;
    fighter.glacialWallY = from.y;
    for (let i = 0; i < ctx._fighters.length; i++) {
      const rival = ctx._fighters[i];
      if (rival === fighter || rival.dead || rival.destroyed) {
        continue;
      }
      const to = rival.bodies.torso.getPosition();
      if (
        Math.hypot(
          to.x - fighter.glacialWallX,
          to.y - fighter.glacialWallY,
        ) <= 2.4
      ) {
        strikeTarget(
          ctx,
          fighter,
          rival,
          def,
          (to.x >= from.x ? 1 : -1) * 14,
          42,
          0.7,
          90,
          'glacial_wall',
        );
      }
    }
    pushHazardEvent(
      ctx,
      'skill_blast',
      fighter.glacialWallX,
      fighter.glacialWallY,
      2.4,
      fighter.fighterId,
      'glacial_wall',
    );
    return;
  }
  if (def.skill === 'rocket_uppercut') {
    const torso = fighter.bodies.torso;
    torso.applyLinearImpulse(
      ctx._scratchVecA.set(dirX * 18, 32),
      torso.getWorldCenter(),
      true,
    );
    tryContactHit(
      ctx,
      fighter,
      def,
      1.7,
      dirX * 14,
      58,
      1.1,
      90,
      'rocket_uppercut',
    );
  }
}

function impactGround(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
  def: WeaponDefinition,
): void {
  const from = fighter.bodies.torso.getPosition();
  ctx.triggerShockwave(
    from.x,
    from.y,
    3.4,
    def.skillDamage,
    def.skillImpulse,
    fighter.fighterId,
    fighter.fighterId,
    true,
  );
  pushHazardEvent(
    ctx,
    'skill_blast',
    from.x,
    from.y,
    3.4,
    fighter.fighterId,
    'seismic_slam',
  );
  ctx._stepOutput.hitStopTriggeredMs = Math.max(
    ctx._stepOutput.hitStopTriggeredMs,
    110,
  );
}

/**
 * Beat 2/3: advance the windup, spend the active window and resolve impact only
 * when the weapon / body really reaches something.
 */
export function updateSkillAct(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
  dtSec: number,
): void {
  if (fighter.skillActPhase === SKILL_PHASE_NONE) {
    return;
  }
  if (fighter.dead || fighter.destroyed) {
    fighter.skillActPhase = SKILL_PHASE_NONE;
    fighter.skillActId = SKILL_ACT_NONE;
    fighter.skillActTimerSec = 0;
    return;
  }
  const def = WEAPONS[fighter.weaponId];
  fighter.skillActTimerSec -= dtSec;

  if (fighter.skillActPhase === SKILL_PHASE_WINDUP) {
    if (fighter.skillActTimerSec > 0) {
      return;
    }
    fighter.skillActPhase = SKILL_PHASE_ACTIVE;
    fighter.skillActTimerSec = ACTIVE_SEC[fighter.skillActId] ?? 0.2;
    const dirX = fighter.skillActDirX;
    const torso = fighter.bodies.torso;
    // Beat 2 start: the body actually moves now.
    if (fighter.skillActId === SKILL_ACT_PARRY_DASH) {
      torso.applyLinearImpulse(
        ctx._scratchVecA.set(dirX * 26, 9),
        torso.getWorldCenter(),
        true,
      );
      fighter.parryTimerSec = 0.38;
      fighter.swingContactTimerSec = 0.22;
    } else if (fighter.skillActId === SKILL_ACT_SEISMIC_SLAM) {
      const pos = torso.getPosition();
      if (pos.y > 1.6) {
        // Stale grounded flag from before the leap must not fake a ground hit.
        fighter.grounded = false;
      }
      torso.applyLinearImpulse(
        ctx._scratchVecA.set(dirX * 2, fighter.grounded ? -16 : -12),
        torso.getWorldCenter(),
        true,
      );
    } else if (fighter.skillActId === SKILL_ACT_PIERCING_LUNGE) {
      torso.applyLinearImpulse(
        ctx._scratchVecA.set(dirX * 20, 2),
        torso.getWorldCenter(),
        true,
      );
    } else if (fighter.skillActId === SKILL_ACT_MEGA_BONK) {
      fighter.bodies.rightArm.applyAngularImpulse(dirX * 7.5, true);
    } else {
      activeAdvancedSkill(ctx, fighter, def);
    }
    return;
  }

  // Active window: hitboxes travel with the body while it moves.
  const dirX = fighter.skillActDirX;
  if (fighter.skillActId === SKILL_ACT_SEISMIC_SLAM) {
    if (fighter.grounded || fighter.skillActTimerSec <= 0) {
      impactGround(ctx, fighter, def);
      fighter.skillActPhase = SKILL_PHASE_NONE;
      fighter.skillActId = SKILL_ACT_NONE;
      return;
    }
  } else if (fighter.skillActId === SKILL_ACT_MEGA_BONK) {
    tryContactHit(
      ctx,
      fighter,
      def,
      1.75,
      dirX * def.skillImpulse,
      def.skillImpulse * 0.6 + 10,
      1.2,
      110,
      'mega_bonk',
    );
  } else if (fighter.skillActId === SKILL_ACT_PARRY_DASH) {
    tryContactHit(
      ctx,
      fighter,
      def,
      1.35,
      dirX * 26,
      10,
      0.4,
      70,
      'parry_dash_hit',
    );
  } else if (fighter.skillActId === SKILL_ACT_PIERCING_LUNGE) {
    tryContactHit(
      ctx,
      fighter,
      def,
      2.0,
      dirX * def.skillImpulse,
      9,
      0.5,
      70,
      'piercing_lunge',
    );
  } else if (fighter.skillActId === SKILL_ACT_ROCKET_UPPERCUT) {
    tryContactHit(
      ctx,
      fighter,
      def,
      1.6,
      dirX * 12,
      52,
      1.1,
      90,
      'rocket_uppercut',
    );
  }

  if (fighter.skillActTimerSec <= 0) {
    fighter.skillActPhase = SKILL_PHASE_NONE;
    fighter.skillActId = SKILL_ACT_NONE;
    fighter.skillActTimerSec = 0;
  }
}

/**
 * Hand pose for the arm motor during a skill act. Windup pulls the weapon back,
 * the active window whips it through the aim line. Returns radians offset.
 */
export function skillActPoseOffset(fighter: RagdollFighter): number | null {
  if (fighter.skillActPhase === SKILL_PHASE_NONE) {
    return null;
  }
  const dir = fighter.skillActDirX;
  if (fighter.skillActPhase === SKILL_PHASE_WINDUP) {
    return -dir * 1.35;
  }
  if (fighter.skillActId === SKILL_ACT_SEISMIC_SLAM) {
    return dir * 0.45;
  }
  if (fighter.skillActId === SKILL_ACT_MEGA_BONK) {
    return dir * 0.85;
  }
  return dir * 0.6;
}
