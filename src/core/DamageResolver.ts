import {
  PLAYER_INVULN_DURATION_SEC,
  ULTIMATE_GAIN_TAKEN,
} from '../config/constants';
import { disableFighterMotors } from './FighterController';
import type { PhysicsWorldContext } from './PhysicsWorldContext';
import type { RagdollFighter } from './RagdollFactory';
import { pushDamageEvent, pushHazardEvent } from './StepEvents';

/** Applies one damage instance, shield absorption and the KO transition. */
export function damagePlayerFighter(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
  amount: number,
  impulseX: number,
  impulseY: number,
  invulnSec = PLAYER_INVULN_DURATION_SEC,
  isCrit = false,
): boolean {
  if (fighter.dead || fighter.invulnTimerSec > 0 || amount <= 0) {
    return false;
  }

  let incoming = amount;
  if (fighter.shieldHp > 0) {
    const absorbed = Math.min(fighter.shieldHp, incoming);
    fighter.shieldHp -= absorbed;
    incoming -= absorbed;
    fighter.invulnTimerSec = Math.max(fighter.invulnTimerSec, 0.16);
    const pos = fighter.bodies.torso.getPosition();
    pushHazardEvent(
      ctx,
      'shockwave_blast',
      pos.x,
      pos.y,
      1.1,
      fighter.fighterId,
      'shield_absorb',
    );
  }

  const prevHp = fighter.hp;
  fighter.hp = Math.max(0, prevHp - incoming);
  const appliedDamage = Math.max(0, prevHp - fighter.hp);
  if (appliedDamage > 0) {
    ctx.addUltimate(fighter, appliedDamage * ULTIMATE_GAIN_TAKEN);
  }
  fighter.invulnTimerSec = invulnSec;

  const torso = fighter.bodies.torso;
  torso.applyLinearImpulse(
    ctx._scratchVecB.set(impulseX, impulseY),
    torso.getWorldCenter(),
    true,
  );

  if (appliedDamage > 0) {
    const pos = torso.getPosition();
    pushDamageEvent(
      ctx,
      pos.x,
      pos.y,
      appliedDamage,
      isCrit,
      fighter.isPlayer,
      fighter.fighterId,
    );
  }

  if (fighter.hp <= 0) {
    fighter.dead = true;
    fighter.invulnTimerSec = 0;
    fighter.activeUltimate = null;
    fighter.ultimateDelaySec = 0;
    fighter.ultimateActiveSec = 0;
    fighter.ultimateTickSec = 0;
    disableFighterMotors(ctx, fighter);
    ctx._stepOutput.knockdownThisStep = true;
    pushHazardEvent(
      ctx,
      'ko',
      torso.getPosition().x,
      torso.getPosition().y,
      1.6,
      fighter.fighterId,
      'ko',
    );
  }
  return true;
}
