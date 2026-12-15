import {
  PVP_HIT_INVULN_SEC,
  SLAM_WINDOW_SEC,
  ULTIMATE_BLADE_STORM_TICK_SEC,
} from '../config/constants';
import { applyAdvancedUltimateTick } from './AdvancedWeapons';
import { damagePlayerFighter } from './CombatResolver';
import type { PhysicsWorldContext } from './PhysicsWorldContext';
import type { RagdollFighter } from './RagdollFactory';
import { pushHazardEvent } from './StepEvents';

/** Blade Storm ticks (legacy) and the slot 7-12 channelled ultimates. */
export function applyUltimateTick(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
): void {
  if (fighter.dead) {
    fighter.activeUltimate = null;
    fighter.ultimateDelaySec = 0;
    fighter.ultimateActiveSec = 0;
    fighter.ultimateTickSec = 0;
    return;
  }
  if (fighter.activeUltimate !== 'blade_storm') {
    applyAdvancedUltimateTick(ctx, fighter);
    return;
  }
  const from = fighter.bodies.torso.getPosition();
  const impulseMag = fighter.ultimateActiveSec <= 0 ? 18 : 9;
  let hitAny = false;
  for (let i = 0; i < ctx._fighters.length; i++) {
    const target = ctx._fighters[i];
    if (target === fighter || target.dead || target.destroyed) {
      continue;
    }
    const to = target.bodies.torso.getPosition();
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    if (Math.hypot(dx, dy) > 3.4) {
      continue;
    }
    const len = Math.max(0.0001, Math.hypot(dx, dy + 0.2));
    const isFinal = fighter.ultimateActiveSec <= ULTIMATE_BLADE_STORM_TICK_SEC;
    target.invulnTimerSec = 0;
    damagePlayerFighter(
      ctx,
      target,
      isFinal ? 12 : 6,
      (dx / len) * impulseMag,
      ((dy + 0.2) / len) * impulseMag + (isFinal ? 8 : 3),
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
      'blade_storm_tick',
    );
    hitAny = true;
  }
  if (hitAny) {
    ctx._stepOutput.hitStopTriggeredMs = Math.max(
      ctx._stepOutput.hitStopTriggeredMs,
      fighter.ultimateActiveSec <= ULTIMATE_BLADE_STORM_TICK_SEC ? 120 : 35,
    );
  }
}
