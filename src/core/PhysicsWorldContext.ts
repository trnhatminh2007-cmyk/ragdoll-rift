import type * as planck from 'planck';

import type { MapDefinition } from '../config/maps';
import type { ObjectPool } from './ObjectPool';
import type { RagdollFighter } from './RagdollFactory';
import type {
  ArenaMode,
  BarrelState,
  DamageEvent,
  HazardEvent,
  ImpactEvent,
  MapRuntimeState,
  PendingBarrelHit,
  PendingBounceContact,
  PendingImpact,
  PendingSlam,
  PendingSpikeKill,
  PhysicsStepOutput,
  ProjectileState,
} from './PhysicsWorldTypes';

/**
 * Internal shape of PhysicsWorld shared by the split physics modules. It is a
 * narrowed view of the class instance (cast at the call boundary) so the
 * extraction does not have to widen the public API.
 */
export interface PhysicsWorldContext {
  world: planck.World;
  player: RagdollFighter;
  player2: RagdollFighter | null;
  players: RagdollFighter[];
  arenaMode: ArenaMode;
  activeMap: MapDefinition;
  _mapState: MapRuntimeState;

  _dummies: RagdollFighter[];
  _fighters: RagdollFighter[];
  _barrels: BarrelState[];
  nextFighterId: number;
  lastSpawnedFighter: RagdollFighter | null;

  _rng: () => number;

  _projectilePool: ObjectPool<ProjectileState>;
  _projMinX: number;
  _projMaxX: number;
  _projMinY: number;
  _projMaxY: number;

  _scratchVecA: planck.Vec2;
  _scratchVecB: planck.Vec2;
  _scratchManifold: planck.WorldManifold;

  _impacts: ImpactEvent[];
  _pendingImpacts: PendingImpact[];
  _pendingImpactCount: number;

  _hazardEvents: HazardEvent[];
  _damageEvents: DamageEvent[];
  _pendingBarrelHits: PendingBarrelHit[];
  _pendingBarrelHitCount: number;
  _pendingBounceContacts: PendingBounceContact[];
  _pendingBounceCount: number;
  _pendingSpikeKills: PendingSpikeKill[];
  _pendingSpikeKillCount: number;
  _pendingSlams: PendingSlam[];
  _pendingSlamCount: number;

  _stepOutput: PhysicsStepOutput;

  findFighterById(fighterId: number): RagdollFighter | null;
  fireGrenade(fighter: RagdollFighter): void;
  useSkill(fighter: RagdollFighter): boolean;
  useUltimate(fighter: RagdollFighter): boolean;
  addUltimate(fighter: RagdollFighter, amount: number): void;
  detonateBarrel(barrelId: string, triggeredByPlayer?: boolean): boolean;
  triggerShockwave(
    originX: number,
    originY: number,
    radiusM: number,
    damage: number,
    impulse: number,
    excludeFighterId?: number,
    attackerFighterId?: number,
    grantUltimateDealt?: boolean,
  ): number;
}
