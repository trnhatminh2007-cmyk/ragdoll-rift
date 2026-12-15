import { MAX_IMPACT_EVENTS_PER_STEP } from '../config/constants';
import type {
  DamageEvent,
  HazardEvent,
  ImpactEvent,
  PhysicsStepOutput,
} from '../core/PhysicsWorld';

/**
 * Per-frame event buffers. Every array is allocated exactly once at boot and
 * reused for the whole session, so draining a physics step never allocates.
 * The counts live next to the arrays and are zeroed at the top of each frame.
 */
export const IMPACT_BUFFER_CAPACITY = MAX_IMPACT_EVENTS_PER_STEP * 4;
export const HAZARD_BUFFER_CAPACITY = 32 * 4;
export const DAMAGE_BUFFER_CAPACITY = 32 * 4;

export interface CombatBuffers {
  readonly impacts: ImpactEvent[];
  readonly hazards: HazardEvent[];
  readonly damages: DamageEvent[];
  impactCount: number;
  hazardCount: number;
  damageCount: number;
}

export function createCombatBuffers(): CombatBuffers {
  const impacts: ImpactEvent[] = [];
  for (let i = 0; i < IMPACT_BUFFER_CAPACITY; i++) {
    impacts.push({
      worldX: 0,
      worldY: 0,
      intensity: 0,
      targetFighterId: 0,
      damage: 0,
      isCrit: false,
      relSpeed: 0,
      killedTarget: false,
    });
  }

  const hazards: HazardEvent[] = [];
  for (let i = 0; i < HAZARD_BUFFER_CAPACITY; i++) {
    hazards.push({
      kind: 'bounce',
      worldX: 0,
      worldY: 0,
      intensity: 0,
      fighterId: 0,
      hazardId: '',
      dirX: 0,
    });
  }

  const damages: DamageEvent[] = [];
  for (let i = 0; i < DAMAGE_BUFFER_CAPACITY; i++) {
    damages.push({
      worldX: 0,
      worldY: 0,
      amount: 0,
      isCrit: false,
      isPlayerTarget: false,
      targetFighterId: 0,
    });
  }

  return {
    impacts,
    hazards,
    damages,
    impactCount: 0,
    hazardCount: 0,
    damageCount: 0,
  };
}

/** Zeroes the per-frame counts. Called at the top of the frame loop. */
export function resetCombatBufferCounts(buffers: CombatBuffers): void {
  buffers.impactCount = 0;
  buffers.hazardCount = 0;
  buffers.damageCount = 0;
}

/** Copies one physics step's events into the reusable buffers. */
export function drainStepOutput(
  buffers: CombatBuffers,
  stepOut: Readonly<PhysicsStepOutput>,
): void {
  const impactCount = stepOut.impactCount;
  for (let i = 0; i < impactCount; i++) {
    if (buffers.impactCount >= IMPACT_BUFFER_CAPACITY) {
      break;
    }
    const src = stepOut.impacts[i];
    const dst = buffers.impacts[buffers.impactCount];
    dst.worldX = src.worldX;
    dst.worldY = src.worldY;
    dst.intensity = src.intensity;
    dst.targetFighterId = src.targetFighterId;
    dst.damage = src.damage;
    dst.isCrit = src.isCrit;
    dst.relSpeed = src.relSpeed;
    dst.killedTarget = src.killedTarget;
    buffers.impactCount += 1;
  }

  const hazardCount = stepOut.hazardEventCount;
  for (let i = 0; i < hazardCount; i++) {
    if (buffers.hazardCount >= HAZARD_BUFFER_CAPACITY) {
      break;
    }
    const src = stepOut.hazardEvents[i];
    const dst = buffers.hazards[buffers.hazardCount];
    dst.kind = src.kind;
    dst.worldX = src.worldX;
    dst.worldY = src.worldY;
    dst.intensity = src.intensity;
    dst.fighterId = src.fighterId;
    dst.hazardId = src.hazardId;
    dst.dirX = src.dirX;
    buffers.hazardCount += 1;
  }

  const damageCount = stepOut.damageEventCount;
  for (let i = 0; i < damageCount; i++) {
    if (buffers.damageCount >= DAMAGE_BUFFER_CAPACITY) {
      break;
    }
    const src = stepOut.damageEvents[i];
    const dst = buffers.damages[buffers.damageCount];
    dst.worldX = src.worldX;
    dst.worldY = src.worldY;
    dst.amount = src.amount;
    dst.isCrit = src.isCrit;
    dst.isPlayerTarget = src.isPlayerTarget;
    dst.targetFighterId = src.targetFighterId;
    buffers.damageCount += 1;
  }
}

export function hasBlastHazard(buffers: CombatBuffers): boolean {
  for (let i = 0; i < buffers.hazardCount; i++) {
    const kind = buffers.hazards[i].kind;
    if (kind === 'barrel_explode' || kind === 'shockwave_blast') {
      return true;
    }
  }
  return false;
}

export function hasCritImpact(buffers: CombatBuffers): boolean {
  for (let i = 0; i < buffers.impactCount; i++) {
    if (buffers.impacts[i].isCrit) {
      return true;
    }
  }
  return false;
}
