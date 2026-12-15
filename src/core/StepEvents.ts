import type { HazardEvent } from './PhysicsWorldTypes';
import type { PhysicsWorldContext } from './PhysicsWorldContext';

export const MAX_HAZARD_EVENTS_PER_STEP = 32;
export const MAX_DAMAGE_EVENTS_PER_STEP = 32;

export function pushDamageEvent(
  ctx: PhysicsWorldContext,
  worldX: number,
  worldY: number,
  amount: number,
  isCrit: boolean,
  isPlayerTarget: boolean,
  targetFighterId: number,
): void {
  const idx = ctx._stepOutput.damageEventCount;
  if (idx >= MAX_DAMAGE_EVENTS_PER_STEP) {
    return;
  }
  const ev = ctx._damageEvents[idx];
  ev.worldX = worldX;
  ev.worldY = worldY;
  ev.amount = amount;
  ev.isCrit = isCrit;
  ev.isPlayerTarget = isPlayerTarget;
  ev.targetFighterId = targetFighterId;
  ctx._stepOutput.damageEventCount = idx + 1;
}

export function pushHazardEvent(
  ctx: PhysicsWorldContext,
  kind: HazardEvent['kind'],
  worldX: number,
  worldY: number,
  intensity: number,
  fighterId: number,
  hazardId: string,
  dirX = 0,
): void {
  const idx = ctx._stepOutput.hazardEventCount;
  if (idx >= MAX_HAZARD_EVENTS_PER_STEP) {
    return;
  }
  const ev = ctx._hazardEvents[idx];
  ev.kind = kind;
  ev.worldX = worldX;
  ev.worldY = worldY;
  ev.intensity = intensity;
  ev.fighterId = fighterId;
  ev.hazardId = hazardId;
  ev.dirX = dirX;
  ctx._stepOutput.hazardEventCount = idx + 1;
}
