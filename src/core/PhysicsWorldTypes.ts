import type * as planck from 'planck';
import type { WeaponId } from '../config/constants';
import type {
  MapDefinition,
  MapId,
  MapPlatformDef,
  MapSawDef,
} from '../config/maps';

export type PickupKind =
  | 'buff_fury'
  | 'buff_shield'
  | 'buff_haste'
  | 'healing_apple'
  | 'shockwave_bomb';

export interface MovingPlatformState {
  def: MapPlatformDef;
  body: planck.Body;
  x: number;
  y: number;
}

export interface CrumblePlatformState {
  def: MapPlatformDef;
  body: planck.Body;
  timerSec: number;
  downSec: number;
}

export interface SawState {
  def: MapSawDef;
  x: number;
  y: number;
  angle: number;
}

export interface PickupState {
  active: boolean;
  kind: PickupKind;
  x: number;
  y: number;
  vy: number;
  lifeSec: number;
}

export interface MapRuntimeState {
  map: MapDefinition;
  moving: MovingPlatformState[];
  crumble: CrumblePlatformState[];
  saws: SawState[];
  pickups: PickupState[];
  elapsedSec: number;
  nextPickupSec: number;
  /** Timed arena events: meteor rain, supply drops and per-map hazards. */
  events: MapEventRuntimeState;
}

export interface MeteorStrikeState {
  active: boolean;
  x: number;
  y: number;
  warnSec: number;
  struck: boolean;
}

export interface SupplyCrateState {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  hp: number;
  lifeSec: number;
}

export interface LaserGateState {
  x: number;
  yBottom: number;
  yTop: number;
  phase: number;
  firing: boolean;
  warned: boolean;
}

/**
 * Pre-allocated timed-event state. Everything is deterministic from the fixed
 * 60 Hz tick and the seeded RNG, so online snapshots stay in sync.
 */
export interface MapEventRuntimeState {
  nextEventSec: number;
  cycleIndex: number;
  activeKind: string;
  eventSec: number;
  meteors: MeteorStrikeState[];
  crates: SupplyCrateState[];
  gates: LaserGateState[];
  lavaSurgeSec: number;
  lavaSurgePhase: number;
  windGustSec: number;
  windGustDir: number;
  riftPulseSec: number;
  /** Dedicated xorshift seed so events replay identically on every client. */
  rngState: number;
}

export type ArenaMode = 'duel' | 'sandbox';

export interface ImpactEvent {
  worldX: number;
  worldY: number;
  intensity: number;
  targetFighterId: number;
  damage: number;
  isCrit: boolean;
  relSpeed: number;
  killedTarget: boolean;
}

export interface DamageEvent {
  worldX: number;
  worldY: number;
  amount: number;
  isCrit: boolean;
  isPlayerTarget: boolean;
  targetFighterId: number;
}

export type HazardEventKind =
  | 'spike_kill'
  | 'bounce'
  | 'barrel_explode'
  | 'shockwave_blast'
  | 'parry'
  | 'wall_slam'
  | 'skill_blast'
  | 'ultimate'
  | 'ko';

export interface HazardEvent {
  kind: HazardEventKind;
  worldX: number;
  worldY: number;
  intensity: number;
  fighterId: number;
  hazardId: string;
  dirX: number;
}

export type ProjectileKind =
  | 'grenade'
  | 'mini_grenade'
  | 'plasma_wave'
  | 'spear_lunge'
  | 'rift_impaler'
  | 'nuke_grenade'
  | 'void_slash'
  | 'chakram_disc'
  | 'ricochet_disc'
  | 'frost_bolt'
  | 'rail_bolt'
  | 'gravity_orb'
  | 'tesla_zap';

/** Which duel slot fired a pooled projectile (0 = P1, 1 = P2). */
export type ProjectileOwner = 0 | 1;

export interface ProjectileState {
  active: boolean;
  kind: ProjectileKind;
  owner: ProjectileOwner;
  ownerFighterId: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radiusM: number;
  damage: number;
  impulse: number;
  /** Small radial blast applied on impact (0 = single-target hit). */
  blastRadiusM: number;
  /** 0 = straight line; >0 makes the projectile arc/bounce. */
  gravityScale: number;
  lifeSec: number;
  maxLifeSec: number;
  /** Wall/floor bounces left before the projectile is recycled. */
  bouncesLeft: number;
  /** Discs with a positive value reverse toward their owner after this delay. */
  boomerangSec: number;
  /** How many fighter hits the projectile can still land. */
  hitsLeft: number;
  /** Slow applied on hit (seconds). */
  slowSec: number;
  /** Heal granted to the owner when the projectile lands. */
  healOwner: number;
  /** Gravity Well: pull radius / strength toward the orb center. */
  pullRadiusM: number;
  pullStrength: number;
  /** Per-projectile re-hit delay for multi-hit discs. */
  hitCooldownSec: number;
}

export interface BarrelState {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  exploded: boolean;
  body: planck.Body;
}

export interface PhysicsStepOutput {
  hitStopTriggeredMs: number;
  impactCount: number;
  impacts: readonly ImpactEvent[];
  hazardEventCount: number;
  hazardEvents: readonly HazardEvent[];
  damageEventCount: number;
  damageEvents: readonly DamageEvent[];
  swingTriggeredThisStep: boolean;
  swingWeaponId: WeaponId;
  /** Set when a ranged weapon fired; the loop plays the shot cue. */
  projectileFiredThisStep: boolean;
  /** Set when a weapon skill fired; the loop plays the skill cue. */
  skillFiredThisStep: boolean;
  skillWeaponId: WeaponId;
  /** Set when an ultimate fired; the loop plays the ultimate cue. */
  ultimateFiredThisStep: boolean;
  ultimateWeaponId: WeaponId;
  knockdownThisStep: boolean;
}

export interface PhysicsWorldOptions {
  /** Duel is the default. Sandbox keeps loose dummies for physics QA. */
  mode?: ArenaMode;
  dummyCount?: number;
  rng?: () => number;
  /** Arena map selected before the match starts. */
  mapId?: MapId;
}

export interface PendingImpact {
  weaponBody: planck.Body | null;
  targetBody: planck.Body | null;
  targetFighterId: number;
  attackerFighterId: number;
  worldX: number;
  worldY: number;
  /** true when queued by the swing overlap sweep rather than begin-contact. */
  isSweep: boolean;
}

export interface PendingBarrelHit {
  barrelId: string;
  triggeredByPlayer: boolean;
  impactSpeed: number;
}

export interface PendingBounceContact {
  fighterId: number;
  hazardId: string;
}

export interface PendingSpikeKill {
  fighterId: number;
  worldX: number;
  worldY: number;
}

/** A launched duelist hit the floor/wall hard enough to take slam damage. */
export interface PendingSlam {
  fighterId: number;
  worldX: number;
  worldY: number;
  normalX: number;
  normalY: number;
  speed: number;
  isWall: boolean;
}

export interface PlanckBodySweep {
  m_sweep?: { a: number; a0: number };
}
