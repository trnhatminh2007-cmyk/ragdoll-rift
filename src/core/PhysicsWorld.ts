import * as planck from 'planck';
import {
  AIM_ASSIST_MAX_RAD,
  AIM_SMOOTHING_RATE,
  ARENA_CEILING_Y_M,
  ARENA_FLOOR_Y_M,
  ARENA_HEIGHT_M,
  ARENA_LEFT_WALL_X_M,
  ARENA_PLATFORMS,
  ARENA_RIGHT_WALL_X_M,
  ARENA_WIDTH_M,
  ARM_MASS_KG,
  AUTO_STANDUP_ANGLE_RAD,
  AUTO_STANDUP_TORQUE_MULT,
  BARREL_BLAST_DAMAGE,
  BARREL_BLAST_IMPULSE,
  BARREL_BLAST_RADIUS_M,
  BARREL_HIT_STOP_MS,
  BARREL_TRIGGER_IMPACT_SPEED,
  BASE_LEG_MOTOR_TORQUE,
  BOSS_INITIAL_COOLDOWN_SEC,
  BOSS_TELEGRAPH_DURATION_SEC,
  BOUNCE_PAD_COOLDOWN_SEC,
  BOUNCE_PAD_DEFS,
  BOUNCE_PAD_LAUNCH_VY_MPS,
  CHEAT_STIFFNESS_DURATION_SEC,
  CHEAT_STIFFNESS_TORQUE_MULT,
  COLLISION_CATEGORY,
  COLLISION_MASK,
  CORPSE_DESPAWN_SEC,
  CRIT_DAMAGE_MULTIPLIER,
  CRIT_HIT_STOP_DURATION_MS,
  CRIT_IMPACT_SPEED_MPS,
  CRIT_LIFESTEAL_MIN_HEAL_BY_STACK,
  CRIT_WAR_HAMMER_SPEED_MPS,
  CROWD_SHOVE_IMPULSE,
  CROWD_SHOVE_MAX_TARGETS,
  CROWD_SHOVE_RADIUS_M,
  DEFAULT_DUMMY_COUNT,
  DRAGON_DIVE_DURATION_SEC,
  DRAGON_DIVE_SAFE_GUARD_SEC,
  DRAGON_FIREBALL_COUNT,
  DRAGON_FIREBALL_SPREAD_RAD,
  DRAGON_ROAR_KNOCKBACK_IMPULSE,
  DRAGON_ROAR_RADIUS_M,
  DRAGON_ROAR_STUN_SEC,
  DRAGON_SPECIAL_COOLDOWN_SEC,
  DUMMY_SPAWN_XS_M,
  DUMMY_SPAWN_Y_M,
  ENEMY_ARCHETYPES,
  type EnemyArchetypeId,
  EXPLOSIVE_BARREL_DEFS,
  FIREBALL_PROJECTILE_DAMAGE,
  FIREBALL_PROJECTILE_IMPULSE,
  FIREBALL_PROJECTILE_LIFE_SEC,
  FIREBALL_PROJECTILE_RADIUS_M,
  FIREBALL_PROJECTILE_SPEED_MPS,
  GOLEM_CHARGE_DAMAGE,
  GOLEM_CHARGE_DURATION_SEC,
  GOLEM_CHARGE_HIT_RANGE_M,
  GOLEM_CHARGE_KNOCKBACK_X,
  GOLEM_CHARGE_KNOCKBACK_Y,
  GOLEM_CHARGE_LEAP_VX,
  GOLEM_CHARGE_LEAP_VY,
  GOLEM_CHARGE_SPEED_MPS,
  GOLEM_PIT_LEAP_MARGIN_M,
  GOLEM_SLAM_DAMAGE,
  GOLEM_SLAM_HIT_STOP_MS,
  GOLEM_SLAM_KNOCKBACK_X,
  GOLEM_SLAM_KNOCKBACK_Y,
  GOLEM_SLAM_RADIUS_M,
  GOLEM_SLAM_TRIGGER_RANGE_M,
  GOLEM_SPECIAL_COOLDOWN_SEC,
  GOLEM_TELEGRAPH_MOVE_MULT,
  GRAVITY_Y,
  GROUND_CONTACT_MIN_NORMAL_Y,
  HIP_LIMIT_RAD,
  HIT_COOLDOWN_SEC,
  HIT_STOP_DURATION_MS,
  JUMP_COOLDOWN_SEC,
  KINETIC_SHIELD_REFLECT_RADIUS_M,
  LEFT_ARM_MOTOR_TORQUE,
  LEG_HEIGHT_M,
  MAX_ACTIVE_PROJECTILES,
  MAX_ACTIVE_RAGDOLLS,
  MAX_BODY_SPEED_MPS,
  MAX_DAMAGE_REDUCTION,
  MAX_IMPACT_EVENTS_PER_STEP,
  MIN_WEAPON_IMPACT_SPEED,
  NECK_MOTOR_TORQUE,
  OUTER_WALL_EXTENT_M,
  PLAYER_INVULN_DURATION_SEC,
  PLAYER_JUMP_IMPULSE,
  PLAYER_MAX_HP,
  PLAYER_MOVE_IMPULSE,
  PLAYER_MOVE_SPEED_MPS,
  PLAYER_CROWD_BREAK_IMPULSE,
  PLAYER_SPAWN_X_M,
  PLAYER_SPAWN_Y_M,
  PLAYER2_COOP_SPAWN_X_M,
  PLAYER2_SPAWN_Y_M,
  PLAYER2_VERSUS_SPAWN_X_M,
  PVP_HIT_INVULN_SEC,
  REVIVE_INVULN_DURATION_SEC,
  REVIVE_SHOCKWAVE_DAMAGE,
  REVIVE_SHOCKWAVE_IMPULSE,
  REVIVE_SHOCKWAVE_RADIUS_M,
  RIGHT_ARM_AIM_TORQUE,
  RIGHT_ARM_IDLE_TORQUE,
  SHOCKWAVE_BOMB_HIT_STOP_MS,
  SLASH_PROJECTILE_FAN_RAD,
  SLASH_PROJECTILE_IMPULSE,
  SLASH_PROJECTILE_LIFE_SEC,
  SLASH_PROJECTILE_RADIUS_M,
  SLASH_PROJECTILE_SPEED_MPS,
  SPIKE_PIT_DEF,
  STRESS_DUMMY_SPAWNS,
  SWING_CONTACT_MIN_DAMAGE_MULT,
  SWING_CONTACT_KNOCKBACK_MULT,
  SWING_CONTACT_WINDOW_SEC,
  WEAPON_HEIGHT_M,
  WEAPON_KNOCKBACK_IMPULSE,
  WEAPON_MASS_KG,
  WEAPON_MAX_MOTOR_SPEED,
  WEAPON_PD_KD,
  WEAPON_PD_KP,
  WEAPON_WIDTH_M,
  type WeaponId,
} from '../config/constants';
import type {
  UpgradeCardId,
  UpgradeModifiers,
} from '../gameplay/UpgradeSystem';
import type {
  BossInfoSnapshot,
  PositionSnapshot,
  WaveWorldPort,
} from '../gameplay/WaveTypes';
import type { WeaponDefinition } from '../gameplay/WeaponSystem';
import { createEmptyInputState, InputState } from './InputManager';
import { ObjectPool } from './ObjectPool';
import {
  createRagdoll,
  destroyRagdoll,
  FixtureTag,
  isFixtureTag,
  RAGDOLL_PART_NAMES,
  RagdollFighter,
  reconfigureFighterWeapon,
  RIGHT_SHOULDER_TORSO_LOCAL_X,
  RIGHT_SHOULDER_TORSO_LOCAL_Y,
  WorldFixturePart,
} from './RagdollFactory';

export type ArenaMode = 'sandbox' | 'combat';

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

export interface KillEvent {
  fighterId: number;
  archetype: EnemyArchetypeId | null;
  isBoss: boolean;
  worldX: number;
  worldY: number;
}

export interface DamageEvent {
  worldX: number;
  worldY: number;
  amount: number;
  isCrit: boolean;
  isPlayerTarget: boolean;
  targetFighterId: number;
}

export interface CorpseFreezeSnapshot {
  fighterId: number;
  archetype: EnemyArchetypeId | null;
  scale: number;
  torsoX: number;
  torsoY: number;
  torsoAngle: number;
  headX: number;
  headY: number;
  headAngle: number;
  leftArmX: number;
  leftArmY: number;
  leftArmAngle: number;
  rightArmX: number;
  rightArmY: number;
  rightArmAngle: number;
  leftLegX: number;
  leftLegY: number;
  leftLegAngle: number;
  rightLegX: number;
  rightLegY: number;
  rightLegAngle: number;
}

export interface HazardEvent {
  kind: 'spike_kill' | 'bounce' | 'barrel_explode' | 'shockwave_blast';
  worldX: number;
  worldY: number;
  intensity: number;
  fighterId: number;
  hazardId: string;
}

export type ProjectileKind = 'slash' | 'fireball';
export type ProjectileOwner = 'player' | 'enemy';

export interface ProjectileState {
  active: boolean;
  kind: ProjectileKind;
  owner: ProjectileOwner;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radiusM: number;
  damage: number;
  impulse: number;
  lifeSec: number;
  maxLifeSec: number;
}

export interface LightningArcEvent {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
}

export type CombatSpecialEventKind =
  | 'shield_block'
  | 'shield_recharge'
  | 'revive_burst'
  | 'lifesteal_heal'
  | 'boss_telegraph'
  | 'boss_slam'
  | 'boss_charge'
  | 'boss_roar'
  | 'boss_fireball'
  | 'player_stun'
  | 'explosive_kill';

export interface CombatSpecialEvent {
  kind: CombatSpecialEventKind;
  worldX: number;
  worldY: number;
  radiusM: number;
  amount: number;
  fighterId: number;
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
  enemiesKilledThisStep: number;
  bossKilledThisStep: boolean;
  killEventCount: number;
  killEvents: readonly KillEvent[];
  damageEventCount: number;
  damageEvents: readonly DamageEvent[];
  corpseFreezeCount: number;
  corpseFreezes: readonly CorpseFreezeSnapshot[];
  swingTriggeredThisStep: boolean;
  lightningArcCount: number;
  lightningArcs: readonly LightningArcEvent[];
  specialEventCount: number;
  specialEvents: readonly CombatSpecialEvent[];
}

export interface PhysicsWorldOptions {
  mode?: ArenaMode;
  dummyCount?: number;
  continuousCollision?: boolean;
  rng?: () => number;
  /** Week 6: spawn a local second player ('coop' survival or 'versus' duel). */
  localMultiplayer?: LocalMultiplayerMode;
}

export type LocalMultiplayerMode = 'coop' | 'versus';

interface PendingImpact {
  weaponBody: planck.Body | null;
  targetBody: planck.Body | null;
  targetFighterId: number;
  attackerFighterId: number;
  worldX: number;
  worldY: number;
  /** true when queued by the swing overlap sweep rather than begin-contact. */
  isSweep: boolean;
}

interface PendingBarrelHit {
  barrelId: string;
  triggeredByPlayer: boolean;
  impactSpeed: number;
}

interface PendingBounceContact {
  fighterId: number;
  hazardId: string;
}

interface PendingSpikeKill {
  fighterId: number;
  worldX: number;
  worldY: number;
}

interface PlanckBodySweep {
  m_sweep?: { a: number; a0: number };
}

const MAX_HAZARD_EVENTS_PER_STEP = 32;
const MAX_DAMAGE_EVENTS_PER_STEP = 32;
const MAX_LIGHTNING_ARCS_PER_STEP = 16;
const MAX_SPECIAL_EVENTS_PER_STEP = 32;
const MAX_PENDING_BARREL_HITS = 8;
const MAX_PENDING_BOUNCE_CONTACTS = 16;
const MAX_PENDING_SPIKE_KILLS = 16;
const BASE_AI_MOVE_IMPULSE = 1.45;
const AI_PLATFORM_DROP_REACH_M = 0.75;
const AI_STUCK_TRIGGER_SEC = 2.5;
const AI_STUCK_BOSS_TRIGGER_SEC = 4.0;
const AI_STUCK_MOVE_EPS_M = 0.35;
const DAMAGE_SPEED_RANGE_MPS = 10.0;
const DEFAULT_PROJECTILE_BOUND_PAD_M = 2.5;

function createNeutralUpgradeModifiers(): UpgradeModifiers {
  return {
    weaponScaleMult: 1,
    weaponKnockbackMult: 1,
    splitStrikeCount: 0,
    splitStrikeDmgRatio: 0,
    critLifestealRatio: 0,
    chainLightningTargets: 0,
    chainLightningDamage: 0,
    chainLightningRangeM: 0,
    bonusCritChance: 0,
    explosiveKillDamage: 0,
    explosiveKillRadiusM: 0,
    explosiveKillImpulse: 0,
    kineticShieldStacks: 0,
    kineticShieldCooldownSec: 0,
    kineticShieldReflectImpulse: 0,
    maxHpBonusFraction: 0,
    hpRegenPerSec: 0,
    damageReduction: 0,
    reviveStacks: 0,
    reviveHpFraction: 0,
    gravityScale: 1,
    extraJumps: 0,
    cooldownMult: 1,
    swingSpeedMult: 1,
    magnetRadiusM: 0,
    magnetSpeedMps: 0,
    xpGoldMultiplier: 1,
  };
}

function resetUpgradeModifiersInPlace(m: UpgradeModifiers): void {
  m.weaponScaleMult = 1;
  m.weaponKnockbackMult = 1;
  m.splitStrikeCount = 0;
  m.splitStrikeDmgRatio = 0;
  m.critLifestealRatio = 0;
  m.chainLightningTargets = 0;
  m.chainLightningDamage = 0;
  m.chainLightningRangeM = 0;
  m.bonusCritChance = 0;
  m.explosiveKillDamage = 0;
  m.explosiveKillRadiusM = 0;
  m.explosiveKillImpulse = 0;
  m.kineticShieldStacks = 0;
  m.kineticShieldCooldownSec = 0;
  m.kineticShieldReflectImpulse = 0;
  m.maxHpBonusFraction = 0;
  m.hpRegenPerSec = 0;
  m.damageReduction = 0;
  m.reviveStacks = 0;
  m.reviveHpFraction = 0;
  m.gravityScale = 1;
  m.extraJumps = 0;
  m.cooldownMult = 1;
  m.swingSpeedMult = 1;
  m.magnetRadiusM = 0;
  m.magnetSpeedMps = 0;
  m.xpGoldMultiplier = 1;
}

function copyUpgradeModifiers(
  src: Readonly<UpgradeModifiers>,
  dst: UpgradeModifiers,
): void {
  dst.weaponScaleMult = src.weaponScaleMult;
  dst.weaponKnockbackMult = src.weaponKnockbackMult;
  dst.splitStrikeCount = src.splitStrikeCount;
  dst.splitStrikeDmgRatio = src.splitStrikeDmgRatio;
  dst.critLifestealRatio = src.critLifestealRatio;
  dst.chainLightningTargets = src.chainLightningTargets;
  dst.chainLightningDamage = src.chainLightningDamage;
  dst.chainLightningRangeM = src.chainLightningRangeM;
  dst.bonusCritChance = src.bonusCritChance;
  dst.explosiveKillDamage = src.explosiveKillDamage;
  dst.explosiveKillRadiusM = src.explosiveKillRadiusM;
  dst.explosiveKillImpulse = src.explosiveKillImpulse;
  dst.kineticShieldStacks = src.kineticShieldStacks;
  dst.kineticShieldCooldownSec = src.kineticShieldCooldownSec;
  dst.kineticShieldReflectImpulse = src.kineticShieldReflectImpulse;
  dst.maxHpBonusFraction = src.maxHpBonusFraction;
  dst.hpRegenPerSec = src.hpRegenPerSec;
  dst.damageReduction = src.damageReduction;
  dst.reviveStacks = src.reviveStacks;
  dst.reviveHpFraction = src.reviveHpFraction;
  dst.gravityScale = src.gravityScale;
  dst.extraJumps = src.extraJumps;
  dst.cooldownMult = src.cooldownMult;
  dst.swingSpeedMult = src.swingSpeedMult;
  dst.magnetRadiusM = src.magnetRadiusM;
  dst.magnetSpeedMps = src.magnetSpeedMps;
  dst.xpGoldMultiplier = src.xpGoldMultiplier;
}

function normalizeAngle(angleRad: number): number {
  return Math.atan2(Math.sin(angleRad), Math.cos(angleRad));
}

/**
 * Week 6 mobile touch: if the drag aim is within `maxAssistRad` of the nearest
 * enemy, snap onto it so touch swings stay usable without pixel-perfect aim.
 */
export function applyAimAssist(
  aimAngleRad: number,
  targetAngleRad: number,
  maxAssistRad: number,
): number {
  const diff = normalizeAngle(targetAngleRad - aimAngleRad);
  return Math.abs(diff) <= maxAssistRad ? targetAngleRad : aimAngleRad;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export class PhysicsWorld implements WaveWorldPort {
  readonly world: planck.World;
  readonly player: RagdollFighter;
  readonly players: RagdollFighter[];
  readonly player2: RagdollFighter | null;
  readonly localMultiplayerMode: LocalMultiplayerMode | null;
  readonly maxActiveRagdolls = MAX_ACTIVE_RAGDOLLS;
  readonly isStressMode: boolean;
  readonly arenaMode: ArenaMode;
  private readonly _pvpEnabled: boolean;

  private readonly _dummies: RagdollFighter[] = [];
  private readonly _fighters: RagdollFighter[] = [];
  private readonly _barrels: BarrelState[] = [];
  readonly dummies: readonly RagdollFighter[] = this._dummies;
  readonly allFighters: readonly RagdollFighter[] = this._fighters;
  readonly barrels: readonly BarrelState[] = this._barrels;
  private nextFighterId = 2;
  private lastSpawnedFighter: RagdollFighter | null = null;

  private activeWeaponId: WeaponId = 'knight_sword';
  private activeWeaponBaseReachM = WEAPON_HEIGHT_M;
  private activeWeaponBaseWidthM = WEAPON_WIDTH_M;
  private activeWeaponBaseMassKg = WEAPON_MASS_KG;
  private activeWeaponBaseDamage = 12;
  private activeWeaponBaseKnockbackMult = 1.0;
  private activeWeaponBaseSwingSpeedMult = 1.0;
  private activeWeaponBaseHitCooldownSec = HIT_COOLDOWN_SEC;

  private activeWeaponReachM = WEAPON_HEIGHT_M;
  private activeWeaponDamage = 12;
  private activeWeaponKnockbackMult = 1.0;
  private activeWeaponSwingSpeedMult = 1.0;
  private activeWeaponHitCooldownSec = HIT_COOLDOWN_SEC;

  private readonly _rng: () => number;
  private readonly _modifiers: UpgradeModifiers = createNeutralUpgradeModifiers();
  // Week 8 permanent meta stats, kept separate from the per-run draft cards so
  // a draft pick never wipes the shop bonuses.
  private metaMaxHpBonusFraction = 0;
  private metaWeaponKnockbackMult = 1;
  private metaStunResistFraction = 0;
  private _kineticShieldReady = false;
  private _kineticShieldTimerSec = 0;
  private _reviveUsedThisRun = false;
  private _hpRegenAccum = 0;
  private _inExplosiveKillBlast = false;
  private _pendingSlashSwing = false;
  private _pendingSlashAimAngleRad = 0;
  private _pendingSlashOriginX = 0;
  private _pendingSlashOriginY = 0;

  private readonly _projectilePool: ObjectPool<ProjectileState>;
  private _projMinX = -DEFAULT_PROJECTILE_BOUND_PAD_M;
  private _projMaxX = ARENA_WIDTH_M + DEFAULT_PROJECTILE_BOUND_PAD_M;
  private _projMinY = -DEFAULT_PROJECTILE_BOUND_PAD_M;
  private _projMaxY = ARENA_HEIGHT_M + DEFAULT_PROJECTILE_BOUND_PAD_M;
  private readonly _lightningArcs: LightningArcEvent[];
  private readonly _specialEvents: CombatSpecialEvent[];
  private readonly _lightningVisitedIds: number[] = [0, 0, 0, 0];

  private readonly _input: InputState = createEmptyInputState();
  private readonly _player2Input: InputState = createEmptyInputState();
  private readonly _scratchVecA = new planck.Vec2(0, 0);
  private readonly _scratchVecB = new planck.Vec2(0, 0);
  private readonly _scratchManifold = new planck.WorldManifold();

  private readonly _impacts: ImpactEvent[];
  private readonly _pendingImpacts: PendingImpact[];
  private _pendingImpactCount = 0;

  private readonly _hazardEvents: HazardEvent[];
  private readonly _killEvents: KillEvent[];
  private readonly _damageEvents: DamageEvent[];
  private readonly _corpseFreezes: CorpseFreezeSnapshot[];
  private _stressImmortal = false;
  private readonly _pendingBarrelHits: PendingBarrelHit[];
  private _pendingBarrelHitCount = 0;
  private readonly _pendingBounceContacts: PendingBounceContact[];
  private _pendingBounceCount = 0;
  private readonly _pendingSpikeKills: PendingSpikeKill[];
  private _pendingSpikeKillCount = 0;

  private readonly _pendingDestroyIds: number[];
  private _pendingDestroyCount = 0;
  private readonly _destroyedFighterIds: number[];
  private _destroyedFighterCount = 0;
  readonly destroyedFighterIds: readonly number[];

  private readonly _stepOutput: PhysicsStepOutput;

  private readonly handleBeginContact = (contact: planck.Contact): void => {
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
      if (this._pendingImpactCount >= MAX_IMPACT_EVENTS_PER_STEP) {
        return;
      }

      const weaponBody = weaponFixture.getBody();
      const targetBody = targetFixture.getBody();

      let worldX = 0;
      let worldY = 0;
      const localManifold = contact.getManifold();
      if (localManifold.pointCount > 0) {
        contact.getWorldManifold(this._scratchManifold);
        const pt = this._scratchManifold.points[0];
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

      const slot = this._pendingImpacts[this._pendingImpactCount];
      const weaponTag = weaponFixture.getUserData();
      slot.weaponBody = weaponBody;
      slot.targetBody = targetBody;
      slot.targetFighterId = targetFighterId;
      slot.attackerFighterId = isFixtureTag(weaponTag)
        ? weaponTag.fighterId
        : this.player.fighterId;
      slot.worldX = worldX;
      slot.worldY = worldY;
      slot.isSweep = false;
      this._pendingImpactCount += 1;
      return;
    }

    if (this.arenaMode !== 'combat') {
      return;
    }

    // 2. World hazard contacts (combat mode only)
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

    if (worldTag.part === 'explosive_barrel') {
      if (this._pendingBarrelHitCount >= MAX_PENDING_BARREL_HITS) {
        return;
      }
      const otherBody = otherFixture.getBody();
      let impactSpeed = 0;
      if (otherTag.kind === 'weapon') {
        let hitX = otherBody.getPosition().x;
        let hitY = otherBody.getPosition().y;
        if (contact.getManifold().pointCount > 0) {
          contact.getWorldManifold(this._scratchManifold);
          const pt = this._scratchManifold.points[0];
          if (pt !== undefined) {
            hitX = pt.x;
            hitY = pt.y;
          }
        }
        const wCenter = otherBody.getWorldCenter();
        const wLin = otherBody.getLinearVelocity();
        const wAng = otherBody.getAngularVelocity();
        const vx = wLin.x - wAng * (hitY - wCenter.y);
        const vy = wLin.y + wAng * (hitX - wCenter.x);
        impactSpeed = Math.hypot(vx, vy);
      } else {
        const v = otherBody.getLinearVelocity();
        impactSpeed = Math.hypot(v.x, v.y);
      }

      const slot = this._pendingBarrelHits[this._pendingBarrelHitCount];
      slot.barrelId = worldTag.hazardId ?? '';
      slot.triggeredByPlayer =
        otherTag.fighterId === this.player.fighterId ||
        (this.player2 !== null &&
          otherTag.fighterId === this.player2.fighterId);
      slot.impactSpeed = impactSpeed;
      this._pendingBarrelHitCount += 1;
      return;
    }

    if (worldTag.part === 'bounce_pad' && otherTag.kind === 'fighter') {
      if (this._pendingBounceCount >= MAX_PENDING_BOUNCE_CONTACTS) {
        return;
      }
      const slot = this._pendingBounceContacts[this._pendingBounceCount];
      slot.fighterId = otherTag.fighterId;
      slot.hazardId = worldTag.hazardId ?? 'left';
      this._pendingBounceCount += 1;
      return;
    }

    if (worldTag.part === 'spike_pit' && otherTag.kind === 'fighter') {
      if (this._pendingSpikeKillCount >= MAX_PENDING_SPIKE_KILLS) {
        return;
      }
      const p = otherFixture.getBody().getPosition();
      const slot = this._pendingSpikeKills[this._pendingSpikeKillCount];
      slot.fighterId = otherTag.fighterId;
      slot.worldX = p.x;
      slot.worldY = p.y;
      this._pendingSpikeKillCount += 1;
    }
  };

  constructor(options: PhysicsWorldOptions = {}) {
    this.arenaMode = options.mode ?? 'sandbox';
    this.localMultiplayerMode = options.localMultiplayer ?? null;
    this._pvpEnabled = this.localMultiplayerMode === 'versus';
    this.isStressMode = options.continuousCollision === true;
    this._rng = options.rng ?? Math.random;

    this.world = new planck.World({
      gravity: new planck.Vec2(0, GRAVITY_Y),
    });

    this._impacts = [];
    this._pendingImpacts = [];
    for (let i = 0; i < MAX_IMPACT_EVENTS_PER_STEP; i++) {
      this._impacts.push({
        worldX: 0,
        worldY: 0,
        intensity: 0,
        targetFighterId: 0,
        damage: 0,
        isCrit: false,
        relSpeed: 0,
        killedTarget: false,
      });
      this._pendingImpacts.push({
        weaponBody: null,
        targetBody: null,
        targetFighterId: 0,
        attackerFighterId: 0,
        worldX: 0,
        worldY: 0,
        isSweep: false,
      });
    }

    this._hazardEvents = [];
    for (let i = 0; i < MAX_HAZARD_EVENTS_PER_STEP; i++) {
      this._hazardEvents.push({
        kind: 'bounce',
        worldX: 0,
        worldY: 0,
        intensity: 0,
        fighterId: 0,
        hazardId: '',
      });
    }

    this._killEvents = [];
    for (let i = 0; i < MAX_ACTIVE_RAGDOLLS; i++) {
      this._killEvents.push({
        fighterId: 0,
        archetype: null,
        isBoss: false,
        worldX: 0,
        worldY: 0,
      });
    }

    this._damageEvents = [];
    for (let i = 0; i < MAX_DAMAGE_EVENTS_PER_STEP; i++) {
      this._damageEvents.push({
        worldX: 0,
        worldY: 0,
        amount: 0,
        isCrit: false,
        isPlayerTarget: false,
        targetFighterId: 0,
      });
    }

    this._lightningArcs = [];
    for (let i = 0; i < MAX_LIGHTNING_ARCS_PER_STEP; i++) {
      this._lightningArcs.push({
        fromX: 0,
        fromY: 0,
        toX: 0,
        toY: 0,
      });
    }

    this._specialEvents = [];
    for (let i = 0; i < MAX_SPECIAL_EVENTS_PER_STEP; i++) {
      this._specialEvents.push({
        kind: 'boss_telegraph',
        worldX: 0,
        worldY: 0,
        radiusM: 0,
        amount: 0,
        fighterId: 0,
      });
    }

    this._projectilePool = new ObjectPool<ProjectileState>(
      () => ({
        active: false,
        kind: 'slash',
        owner: 'player',
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        radiusM: 0.35,
        damage: 0,
        impulse: 0,
        lifeSec: 0,
        maxLifeSec: 1,
      }),
      (item) => {
        item.active = false;
        item.x = 0;
        item.y = 0;
        item.vx = 0;
        item.vy = 0;
        item.damage = 0;
        item.impulse = 0;
        item.lifeSec = 0;
        item.maxLifeSec = 1;
      },
      MAX_ACTIVE_PROJECTILES,
    );

    this._corpseFreezes = [];
    for (let i = 0; i < MAX_ACTIVE_RAGDOLLS; i++) {
      this._corpseFreezes.push({
        fighterId: 0,
        archetype: null,
        scale: 1,
        torsoX: 0,
        torsoY: 0,
        torsoAngle: 0,
        headX: 0,
        headY: 0,
        headAngle: 0,
        leftArmX: 0,
        leftArmY: 0,
        leftArmAngle: 0,
        rightArmX: 0,
        rightArmY: 0,
        rightArmAngle: 0,
        leftLegX: 0,
        leftLegY: 0,
        leftLegAngle: 0,
        rightLegX: 0,
        rightLegY: 0,
        rightLegAngle: 0,
      });
    }

    this._pendingBarrelHits = [];
    for (let i = 0; i < MAX_PENDING_BARREL_HITS; i++) {
      this._pendingBarrelHits.push({
        barrelId: '',
        triggeredByPlayer: false,
        impactSpeed: 0,
      });
    }

    this._pendingBounceContacts = [];
    for (let i = 0; i < MAX_PENDING_BOUNCE_CONTACTS; i++) {
      this._pendingBounceContacts.push({
        fighterId: 0,
        hazardId: 'left',
      });
    }

    this._pendingSpikeKills = [];
    for (let i = 0; i < MAX_PENDING_SPIKE_KILLS; i++) {
      this._pendingSpikeKills.push({
        fighterId: 0,
        worldX: 0,
        worldY: 0,
      });
    }

    this._pendingDestroyIds = [];
    this._destroyedFighterIds = [];
    for (let i = 0; i < MAX_ACTIVE_RAGDOLLS; i++) {
      this._pendingDestroyIds.push(0);
      this._destroyedFighterIds.push(0);
    }
    this.destroyedFighterIds = this._destroyedFighterIds;

    this._stepOutput = {
      hitStopTriggeredMs: 0,
      impactCount: 0,
      impacts: this._impacts,
      hazardEventCount: 0,
      hazardEvents: this._hazardEvents,
      enemiesKilledThisStep: 0,
      bossKilledThisStep: false,
      killEventCount: 0,
      killEvents: this._killEvents,
      damageEventCount: 0,
      damageEvents: this._damageEvents,
      corpseFreezeCount: 0,
      corpseFreezes: this._corpseFreezes,
      swingTriggeredThisStep: false,
      lightningArcCount: 0,
      lightningArcs: this._lightningArcs,
      specialEventCount: 0,
      specialEvents: this._specialEvents,
    };

    this.createArenaBounds();

    this.player = createRagdoll(this.world, {
      fighterId: 1,
      isPlayer: true,
      spawnX: PLAYER_SPAWN_X_M,
      spawnY: PLAYER_SPAWN_Y_M,
      withWeapon: true,
      maxHp: PLAYER_MAX_HP,
    });
    this._fighters.push(this.player);
    this.players = [this.player];

    if (this.localMultiplayerMode !== null) {
      const p2SpawnX =
        this.localMultiplayerMode === 'versus'
          ? PLAYER2_VERSUS_SPAWN_X_M
          : PLAYER2_COOP_SPAWN_X_M;
      const p2 = createRagdoll(this.world, {
        fighterId: this.nextFighterId++,
        isPlayer: true,
        spawnX: p2SpawnX,
        spawnY: PLAYER2_SPAWN_Y_M,
        withWeapon: true,
        maxHp: PLAYER_MAX_HP,
      });
      this.player2 = p2;
      this.players.push(p2);
      this._fighters.push(p2);
    } else {
      this.player2 = null;
    }

    const defaultDummyCount =
      this.arenaMode === 'combat' || this.localMultiplayerMode !== null
        ? 0
        : DEFAULT_DUMMY_COUNT;
    const rawDummyCount = options.dummyCount ?? defaultDummyCount;
    const finiteDummyCount = Number.isFinite(rawDummyCount)
      ? Math.trunc(rawDummyCount)
      : defaultDummyCount;
    const requestedDummies = clamp(finiteDummyCount, 0, MAX_ACTIVE_RAGDOLLS - 1);

    const useStressSpawns = requestedDummies > DUMMY_SPAWN_XS_M.length;
    for (let i = 0; i < requestedDummies; i++) {
      const spawnX = useStressSpawns
        ? STRESS_DUMMY_SPAWNS[i].x
        : DUMMY_SPAWN_XS_M[i];
      const spawnY = useStressSpawns
        ? STRESS_DUMMY_SPAWNS[i].y
        : DUMMY_SPAWN_Y_M;
      this.spawnDummy(spawnX, spawnY);
    }

    this.world.on('begin-contact', this.handleBeginContact);
  }

  get destroyedFighterCount(): number {
    return this._destroyedFighterCount;
  }

  get hazardEvents(): readonly HazardEvent[] {
    return this._hazardEvents;
  }

  get hazardEventCount(): number {
    return this._stepOutput.hazardEventCount;
  }

  get activeProjectiles(): readonly ProjectileState[] {
    return this._projectilePool.activeItemsView;
  }

  get kineticShieldReady(): boolean {
    return this._kineticShieldReady;
  }

  get weaponScaleMult(): number {
    return this._modifiers.weaponScaleMult;
  }

  get lightningArcs(): readonly LightningArcEvent[] {
    return this._lightningArcs;
  }

  get lightningArcCount(): number {
    return this._stepOutput.lightningArcCount;
  }

  get specialEvents(): readonly CombatSpecialEvent[] {
    return this._specialEvents;
  }

  get specialEventCount(): number {
    return this._stepOutput.specialEventCount;
  }

  recycleOutOfBoundsProjectiles(
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
  ): void {
    this._projMinX = minX;
    this._projMaxX = maxX;
    this._projMinY = minY;
    this._projMaxY = maxY;
    const active = this._projectilePool.activeItemsView;
    for (let i = active.length - 1; i >= 0; i--) {
      const p = active[i];
      if (p.x < minX || p.x > maxX || p.y < minY || p.y > maxY) {
        this._projectilePool.release(p);
      }
    }
  }

  getActiveWeaponId(): WeaponId {
    return this.activeWeaponId;
  }

  getLastSpawnedFighter(): RagdollFighter | null {
    return this.lastSpawnedFighter;
  }

  spawnDummy(spawnX: number, spawnY: number): RagdollFighter | null {
    if (this._fighters.length >= MAX_ACTIVE_RAGDOLLS) {
      return null;
    }
    const fighter = createRagdoll(this.world, {
      fighterId: this.nextFighterId++,
      isPlayer: false,
      spawnX,
      spawnY,
      withWeapon: false,
    });
    this._dummies.push(fighter);
    this._fighters.push(fighter);
    this.lastSpawnedFighter = fighter;
    return fighter;
  }

  spawnEnemyFighter(
    archetype: EnemyArchetypeId,
    spawnX: number,
    spawnY: number,
    maxHpOverride?: number,
  ): RagdollFighter | null {
    if (this._fighters.length >= MAX_ACTIVE_RAGDOLLS) {
      return null;
    }
    const cfg = ENEMY_ARCHETYPES[archetype];
    const maxHp =
      maxHpOverride !== undefined && Number.isFinite(maxHpOverride)
        ? Math.max(1, Math.round(maxHpOverride))
        : cfg.baseHp;
    const fighter = createRagdoll(this.world, {
      fighterId: this.nextFighterId++,
      isPlayer: false,
      spawnX,
      spawnY,
      withWeapon: false,
      archetype,
      scale: cfg.scale,
      massScale: cfg.massScale,
      maxHp,
    });
    this._dummies.push(fighter);
    this._fighters.push(fighter);
    this.lastSpawnedFighter = fighter;
    return fighter;
  }

  spawnEnemy(
    archetype: EnemyArchetypeId,
    spawnX: number,
    spawnY: number,
    maxHpOverride?: number,
  ): boolean {
    return (
      this.spawnEnemyFighter(archetype, spawnX, spawnY, maxHpOverride) !== null
    );
  }

  getActiveEnemyCount(): number {
    return this._dummies.length;
  }

  getLivingEnemyCount(): number {
    let count = 0;
    for (let i = 0; i < this._dummies.length; i++) {
      const e = this._dummies[i];
      if (!e.dead && e.hp > 0) {
        count += 1;
      }
    }
    return count;
  }

  /**
   * Week 7 hotfix: clears living non-boss enemies that the player cannot reach
   * (stuck on a platform or floating out of reach). Bosses are left alive so
   * they can never be force-removed mid-fight. Returns how many were cleared.
   */
  forceClearStuckEnemies(): number {
    let cleared = 0;
    for (let i = 0; i < this._dummies.length; i++) {
      const enemy = this._dummies[i];
      if (enemy.dead || enemy.hp <= 0) {
        continue;
      }
      if (
        enemy.archetype !== null &&
        ENEMY_ARCHETYPES[enemy.archetype].isBoss
      ) {
        continue;
      }
      this.markEnemyDead(enemy);
      cleared += 1;
    }
    return cleared;
  }

  isPlayerDead(): boolean {
    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[i];
      if (!p.dead && p.hp > 0) {
        return false;
      }
    }
    return true;
  }

  isAnyPlayerDead(): boolean {
    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[i];
      if (p.dead || p.hp <= 0) {
        return true;
      }
    }
    return false;
  }

  private getNearestLivingPlayer(
    fromX: number,
    fromY: number,
  ): RagdollFighter | null {
    let best: RagdollFighter | null = null;
    let bestSq = Number.POSITIVE_INFINITY;
    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[i];
      if (p.dead || p.hp <= 0) {
        continue;
      }
      const pos = p.bodies.torso.getPosition();
      const dx = pos.x - fromX;
      const dy = pos.y - fromY;
      const distSq = dx * dx + dy * dy;
      if (distSq < bestSq) {
        bestSq = distSq;
        best = p;
      }
    }
    return best;
  }

  getPlayerPosition(out: PositionSnapshot): boolean {
    if (this.player.destroyed) {
      return false;
    }
    const pos = this.player.bodies.torso.getPosition();
    out.x = pos.x;
    out.y = pos.y;
    return true;
  }

  /** Co-op: nearest living teammate to a supply drop (falls back to P1). */
  getClosestPlayerPosition(
    fromX: number,
    fromY: number,
    out: PositionSnapshot,
  ): boolean {
    const fighter = this.getNearestLivingPlayer(fromX, fromY) ?? this.player;
    if (fighter.destroyed) {
      return false;
    }
    const pos = fighter.bodies.torso.getPosition();
    out.x = pos.x;
    out.y = pos.y;
    return true;
  }

  getActiveBossInfo(out: BossInfoSnapshot): boolean {
    for (let i = 0; i < this._dummies.length; i++) {
      const e = this._dummies[i];
      if (e.dead || e.hp <= 0 || e.archetype === null) {
        continue;
      }
      if (ENEMY_ARCHETYPES[e.archetype].isBoss) {
        out.archetype = e.archetype;
        out.hp = e.hp;
        out.maxHp = e.maxHp;
        return true;
      }
    }
    return false;
  }

  healPlayerFraction(fraction: number): number {
    if (fraction <= 0) {
      return 0;
    }
    let healed = 0;
    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[i];
      if (p.dead) {
        continue;
      }
      const prev = p.hp;
      const healAmount = Math.round(p.maxHp * fraction);
      p.hp = Math.min(p.maxHp, prev + healAmount);
      healed += p.hp - prev;
    }
    return healed;
  }

  /**
   * Week 7 playtest hotfix: give the player a short damage-free window at the
   * start of a run so a bad first spawn cannot cost HP before the tester moves.
   */
  grantPlayerSpawnGrace(seconds: number): void {
    if (!Number.isFinite(seconds) || seconds <= 0) {
      return;
    }
    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[i];
      if (!p.dead) {
        p.invulnTimerSec = Math.max(p.invulnTimerSec, seconds);
      }
    }
  }

  getPlayerHpFraction(): number {
    if (this.player.dead || this.player.maxHp <= 0) {
      return 0;
    }
    return clamp(this.player.hp / this.player.maxHp, 0, 1);
  }

  setStressImmortal(enabled: boolean): void {
    this._stressImmortal = enabled;
  }

  respawnBarrels(): void {
    for (let i = 0; i < this._barrels.length; i++) {
      const b = this._barrels[i];
      b.exploded = false;
      b.body.setActive(true);
    }
  }

  private syncWeaponStatsAndBody(reconfigureBody: boolean): void {
    const scaleMult = this._modifiers.weaponScaleMult;
    this.activeWeaponReachM = this.activeWeaponBaseReachM * scaleMult;
    this.activeWeaponDamage = this.activeWeaponBaseDamage;
    this.activeWeaponKnockbackMult =
      this.activeWeaponBaseKnockbackMult *
      this._modifiers.weaponKnockbackMult *
      this.metaWeaponKnockbackMult;
    this.activeWeaponSwingSpeedMult =
      this.activeWeaponBaseSwingSpeedMult * this._modifiers.swingSpeedMult;
    this.activeWeaponHitCooldownSec =
      this.activeWeaponBaseHitCooldownSec * this._modifiers.cooldownMult;

    if (reconfigureBody) {
      for (let i = 0; i < this.players.length; i++) {
        reconfigureFighterWeapon(
          this.world,
          this.players[i],
          this.activeWeaponBaseReachM * scaleMult,
          this.activeWeaponBaseWidthM * scaleMult,
          this.activeWeaponBaseMassKg,
        );
      }
    }
  }

  private resolvePlayerMaxHp(): number {
    return Math.max(
      1,
      Math.round(
        PLAYER_MAX_HP *
          (1 + this._modifiers.maxHpBonusFraction + this.metaMaxHpBonusFraction),
      ),
    );
  }

  /**
   * Week 8 permanent shop stats. Called at boot and whenever the player buys a
   * meta upgrade. Separately stored from draft modifiers so the two stack.
   */
  applyMetaBonuses(
    maxHpBonusFraction: number,
    weaponKnockbackMult: number,
    stunResistFraction: number,
  ): void {
    this.metaMaxHpBonusFraction = Math.max(0, maxHpBonusFraction);
    this.metaWeaponKnockbackMult = Math.max(1, weaponKnockbackMult);
    this.metaStunResistFraction = clamp(stunResistFraction, 0, 0.8);

    const prevMaxHp = this.player.maxHp;
    const newMaxHp = this.resolvePlayerMaxHp();
    if (newMaxHp !== prevMaxHp) {
      for (let i = 0; i < this.players.length; i++) {
        const p = this.players[i];
        p.maxHp = newMaxHp;
        if (newMaxHp > prevMaxHp && !p.dead) {
          p.hp = Math.min(newMaxHp, p.hp + (newMaxHp - prevMaxHp));
        } else if (p.hp > newMaxHp) {
          p.hp = newMaxHp;
        }
      }
    }
    this.syncWeaponStatsAndBody(false);
  }

  equipWeapon(def: WeaponDefinition): void {
    this.activeWeaponId = def.id;
    this.activeWeaponBaseReachM = def.reachM;
    this.activeWeaponBaseWidthM = def.widthM;
    this.activeWeaponBaseMassKg = def.massKg;
    this.activeWeaponBaseDamage = def.damage;
    this.activeWeaponBaseKnockbackMult = def.knockbackMultiplier;
    this.activeWeaponBaseSwingSpeedMult = def.swingSpeedMultiplier;
    this.activeWeaponBaseHitCooldownSec = def.hitCooldownSec;
    this.syncWeaponStatsAndBody(true);
  }

  applyUpgradeModifiers(modifiers: Readonly<UpgradeModifiers>): void {
    const prevScaleMult = this._modifiers.weaponScaleMult;
    copyUpgradeModifiers(modifiers, this._modifiers);

    const prevMaxHp = this.player.maxHp;
    const newMaxHp = this.resolvePlayerMaxHp();
    if (newMaxHp !== prevMaxHp) {
      for (let i = 0; i < this.players.length; i++) {
        const p = this.players[i];
        p.maxHp = newMaxHp;
        if (newMaxHp > prevMaxHp && !p.dead) {
          p.hp = Math.min(newMaxHp, p.hp + (newMaxHp - prevMaxHp));
        } else if (p.hp > newMaxHp) {
          p.hp = newMaxHp;
        }
      }
    }

    const scaleChanged =
      Math.abs(this._modifiers.weaponScaleMult - prevScaleMult) > 1e-5;
    this.syncWeaponStatsAndBody(scaleChanged);

    for (let i = 0; i < this.players.length; i++) {
      if (this.players[i].grounded) {
        this.players[i].airJumpsRemaining = this._modifiers.extraJumps;
      }
    }
  }

  onUpgradeCardPicked(
    cardId: UpgradeCardId,
    _newStackCount: number,
    modifiers: Readonly<UpgradeModifiers>,
  ): void {
    const prevScaleMult = this._modifiers.weaponScaleMult;
    copyUpgradeModifiers(modifiers, this._modifiers);

    if (cardId === 'max_hp') {
      const prevMaxHp = this.player.maxHp;
      const newMaxHp = this.resolvePlayerMaxHp();
      const addedHp = Math.max(0, newMaxHp - prevMaxHp);
      for (let i = 0; i < this.players.length; i++) {
        const p = this.players[i];
        p.maxHp = newMaxHp;
        if (!p.dead) {
          p.hp = Math.min(newMaxHp, p.hp + addedHp);
        }
      }
    }

    if (cardId === 'giant_weapon' || cardId === 'cooldown_reduction') {
      const scaleChanged =
        cardId === 'giant_weapon' ||
        Math.abs(modifiers.weaponScaleMult - prevScaleMult) > 1e-5;
      this.syncWeaponStatsAndBody(scaleChanged);
    }

    if (cardId === 'kinetic_shield') {
      this._kineticShieldReady = true;
      this._kineticShieldTimerSec = 0;
    }

    if (cardId === 'extra_jump') {
      for (let i = 0; i < this.players.length; i++) {
        if (this.players[i].grounded) {
          this.players[i].airJumpsRemaining = modifiers.extraJumps;
        }
      }
    }
  }

  private createArenaBounds(): void {
    const halfOuter = OUTER_WALL_EXTENT_M * 0.5;
    const halfArenaW = ARENA_WIDTH_M * 0.5;
    const halfSpanW = halfArenaW + OUTER_WALL_EXTENT_M;
    const centerArenaY = ARENA_HEIGHT_M * 0.5;
    const halfSpanH = centerArenaY + OUTER_WALL_EXTENT_M;

    // Floor: inner top surface at y = ARENA_FLOOR_Y_M (1.0), sealed outward by OUTER_WALL_EXTENT_M
    this.createStaticBox(
      halfArenaW,
      ARENA_FLOOR_Y_M - halfOuter,
      halfSpanW,
      halfOuter,
      'ground',
    );
    // Ceiling: inner bottom surface at y = ARENA_CEILING_Y_M (15.0)
    this.createStaticBox(
      halfArenaW,
      ARENA_CEILING_Y_M + halfOuter,
      halfSpanW,
      halfOuter,
      'wall',
    );
    // Left wall: inner right surface at x = ARENA_LEFT_WALL_X_M (1.0)
    this.createStaticBox(
      ARENA_LEFT_WALL_X_M - halfOuter,
      centerArenaY,
      halfOuter,
      halfSpanH,
      'wall',
    );
    // Right wall: inner left surface at x = ARENA_RIGHT_WALL_X_M (29.0)
    this.createStaticBox(
      ARENA_RIGHT_WALL_X_M + halfOuter,
      centerArenaY,
      halfOuter,
      halfSpanH,
      'wall',
    );

    // Jumpable static platforms tagged as ground
    for (let i = 0; i < ARENA_PLATFORMS.length; i++) {
      const p = ARENA_PLATFORMS[i];
      this.createStaticBox(
        p.centerX,
        p.centerY,
        p.width * 0.5,
        p.height * 0.5,
        'ground',
      );
    }

    if (this.arenaMode === 'combat') {
      // Center Spike Pit sensor (instant kill on fall, clearable by jumping/bouncing)
      this.createStaticBox(
        SPIKE_PIT_DEF.centerX,
        SPIKE_PIT_DEF.centerY,
        SPIKE_PIT_DEF.width * 0.5,
        SPIKE_PIT_DEF.height * 0.5,
        'spike_pit',
        { isSensor: true, hazardId: 'center' },
      );

      // Flanking Bounce Pads (sensors)
      for (let i = 0; i < BOUNCE_PAD_DEFS.length; i++) {
        const pad = BOUNCE_PAD_DEFS[i];
        this.createStaticBox(
          pad.centerX,
          pad.centerY,
          pad.width * 0.5,
          pad.height * 0.5,
          'bounce_pad',
          { isSensor: true, hazardId: pad.id },
        );
      }

      // Explosive Barrels (solid static bodies deactivated on detonation)
      for (let i = 0; i < EXPLOSIVE_BARREL_DEFS.length; i++) {
        const def = EXPLOSIVE_BARREL_DEFS[i];
        const body = this.createStaticBox(
          def.centerX,
          def.centerY,
          def.width * 0.5,
          def.height * 0.5,
          'explosive_barrel',
          { isSensor: false, hazardId: def.id },
        );
        this._barrels.push({
          id: def.id,
          x: def.centerX,
          y: def.centerY,
          width: def.width,
          height: def.height,
          exploded: false,
          body,
        });
      }
    }
  }

  private createStaticBox(
    centerX: number,
    centerY: number,
    halfW: number,
    halfH: number,
    part: WorldFixturePart,
    opts?: { isSensor?: boolean; hazardId?: string },
  ): planck.Body {
    const body = this.world.createBody({
      type: 'static',
      position: new planck.Vec2(centerX, centerY),
    });
    const tag: FixtureTag =
      opts?.hazardId !== undefined
        ? { kind: 'world', fighterId: 0, part, hazardId: opts.hazardId }
        : { kind: 'world', fighterId: 0, part };
    body.createFixture(new planck.Box(halfW, halfH), {
      isSensor: opts?.isSensor === true,
      friction: part === 'ground' ? 0.5 : 0.2,
      restitution: 0.05,
      filterGroupIndex: 0,
      filterCategoryBits: COLLISION_CATEGORY.WORLD,
      filterMaskBits: COLLISION_MASK.WORLD,
      userData: tag,
    });
    return body;
  }

  applyInput(input: Readonly<InputState>): void {
    this._input.moveX = input.moveX;
    this._input.jumpPressed = input.jumpPressed;
    this._input.aimAngleRad = input.aimAngleRad;
    this._input.aimActive = input.aimActive;
    this._input.swingTriggered = input.swingTriggered;
    this._input.isTouchActive = input.isTouchActive;
    this._input.pointerWorldX = input.pointerWorldX;
    this._input.pointerWorldY = input.pointerWorldY;
    this._input.autoAim = input.autoAim;
  }

  /** Week 6: independent input buffer for the local second player. */
  applySecondPlayerInput(input: Readonly<InputState>): void {
    this._player2Input.moveX = input.moveX;
    this._player2Input.jumpPressed = input.jumpPressed;
    this._player2Input.aimAngleRad = input.aimAngleRad;
    this._player2Input.aimActive = input.aimActive;
    this._player2Input.swingTriggered = input.swingTriggered;
    this._player2Input.isTouchActive = input.isTouchActive;
    this._player2Input.pointerWorldX = input.pointerWorldX;
    this._player2Input.pointerWorldY = input.pointerWorldY;
    this._player2Input.autoAim = input.autoAim;
  }

  private inputForFighter(fighter: RagdollFighter): InputState {
    return fighter === this.player ? this._input : this._player2Input;
  }

  step(
    dtSec: number,
    velocityIterations: number,
    positionIterations: number,
  ): Readonly<PhysicsStepOutput> {
    this._stepOutput.hitStopTriggeredMs = 0;
    this._stepOutput.impactCount = 0;
    this._stepOutput.hazardEventCount = 0;
    this._stepOutput.enemiesKilledThisStep = 0;
    this._stepOutput.bossKilledThisStep = false;
    this._stepOutput.killEventCount = 0;
    this._stepOutput.damageEventCount = 0;
    this._stepOutput.corpseFreezeCount = 0;
    this._stepOutput.swingTriggeredThisStep = false;
    this._stepOutput.lightningArcCount = 0;
    this._stepOutput.specialEventCount = 0;
    this._pendingSlashSwing = false;
    this._pendingImpactCount = 0;
    this._pendingBarrelHitCount = 0;
    this._pendingBounceCount = 0;
    this._pendingSpikeKillCount = 0;
    this._pendingDestroyCount = 0;
    this._destroyedFighterCount = 0;
    for (let i = 0; i < MAX_ACTIVE_RAGDOLLS; i++) {
      this._destroyedFighterIds[i] = 0;
    }

    for (let i = 0; i < this._fighters.length; i++) {
      const fighter = this._fighters[i];
      if (fighter.hitCooldownSec > 0) {
        fighter.hitCooldownSec = Math.max(0, fighter.hitCooldownSec - dtSec);
      }
      if (fighter.jumpCooldownSec > 0) {
        fighter.jumpCooldownSec = Math.max(0, fighter.jumpCooldownSec - dtSec);
      }
      if (fighter.invulnTimerSec > 0) {
        fighter.invulnTimerSec = Math.max(0, fighter.invulnTimerSec - dtSec);
      }
      if (fighter.attackCooldownSec > 0) {
        fighter.attackCooldownSec = Math.max(
          0,
          fighter.attackCooldownSec - dtSec,
        );
      }
      if (fighter.bounceCooldownSec > 0) {
        fighter.bounceCooldownSec = Math.max(
          0,
          fighter.bounceCooldownSec - dtSec,
        );
      }
      if (fighter.cheatStiffnessTimerSec > 0) {
        fighter.cheatStiffnessTimerSec = Math.max(
          0,
          fighter.cheatStiffnessTimerSec - dtSec,
        );
      }
      if (fighter.swingBoostTimerSec > 0) {
        fighter.swingBoostTimerSec = Math.max(
          0,
          fighter.swingBoostTimerSec - dtSec,
        );
      }
      if (fighter.swingContactTimerSec > 0) {
        fighter.swingContactTimerSec = Math.max(
          0,
          fighter.swingContactTimerSec - dtSec,
        );
      }
      if (fighter.stunTimerSec > 0) {
        fighter.stunTimerSec = Math.max(0, fighter.stunTimerSec - dtSec);
      }

      if (fighter.dead) {
        if (!fighter.isPlayer) {
          fighter.deathTimerSec += dtSec;
          if (
            fighter.deathTimerSec >= CORPSE_DESPAWN_SEC &&
            this._pendingDestroyCount < MAX_ACTIVE_RAGDOLLS
          ) {
            this._pendingDestroyIds[this._pendingDestroyCount] =
              fighter.fighterId;
            this._pendingDestroyCount += 1;
          }
        }
        continue;
      }

      if (fighter.isPlayer) {
        if (
          this.arenaMode === 'combat' &&
          this._modifiers.hpRegenPerSec > 0 &&
          fighter.hp < fighter.maxHp
        ) {
          this._hpRegenAccum += this._modifiers.hpRegenPerSec * dtSec;
          if (this._hpRegenAccum >= 1) {
            const healWhole = Math.floor(this._hpRegenAccum);
            this._hpRegenAccum -= healWhole;
            fighter.hp = Math.min(fighter.maxHp, fighter.hp + healWhole);
          }
        } else {
          this._hpRegenAccum = 0;
        }

        if (
          this._modifiers.kineticShieldStacks > 0 &&
          !this._kineticShieldReady
        ) {
          const rechargeRate =
            this._modifiers.cooldownMult > 0
              ? 1 / this._modifiers.cooldownMult
              : 1;
          this._kineticShieldTimerSec -= dtSec * rechargeRate;
          if (this._kineticShieldTimerSec <= 0) {
            this._kineticShieldTimerSec = 0;
            this._kineticShieldReady = true;
            const pPos = fighter.bodies.torso.getPosition();
            this.pushSpecialEvent(
              'shield_recharge',
              pPos.x,
              pPos.y,
              KINETIC_SHIELD_REFLECT_RADIUS_M,
              0,
              fighter.fighterId,
            );
          }
        }

        if (this._modifiers.gravityScale < 1) {
          const buoyancyAccel = -GRAVITY_Y * (1 - this._modifiers.gravityScale);
          for (let p = 0; p < RAGDOLL_PART_NAMES.length; p++) {
            const body = fighter.bodies[RAGDOLL_PART_NAMES[p]];
            body.applyForceToCenter(
              this._scratchVecA.set(0, body.getMass() * buoyancyAccel),
              true,
            );
          }
          if (fighter.weaponBody !== null) {
            fighter.weaponBody.applyForceToCenter(
              this._scratchVecA.set(
                0,
                fighter.weaponBody.getMass() * buoyancyAccel,
              ),
              true,
            );
          }
        }
      }

      this.updateGrounded(fighter);

      if (fighter.isPlayer) {
        this.updatePlayerControls(fighter, dtSec, this.inputForFighter(fighter));
      } else if (this.arenaMode === 'combat' && fighter.archetype !== null) {
        this.updateEnemyAI(fighter, dtSec);
      } else if (this.isStressMode) {
        this.updateStressDummyMovement(fighter, dtSec);
      } else {
        this.updateBalance(fighter, 0);
      }
    }

    if (this._pendingSlashSwing) {
      this.spawnSplitStrikeSlashes();
    }

    // Consume one-shot input flags after applying to players
    this._input.jumpPressed = false;
    this._input.swingTriggered = false;
    if (this.player2 !== null) {
      this._player2Input.jumpPressed = false;
      this._player2Input.swingTriggered = false;
    }

    this.world.step(dtSec, velocityIterations, positionIterations);

    this.queueOverlapImpacts();
    this.resolvePendingImpacts();
    this.updateProjectiles(dtSec);
    this.resolvePendingHazards();
    this.enforceBoundaryContainment();
    this.destroyDeadFighters();

    return this._stepOutput;
  }

  private hasWorldContact(body: planck.Body): boolean {
    for (let ce = body.getContactList(); ce !== null; ce = ce.next) {
      if (!ce.contact.isTouching()) {
        continue;
      }
      const tagA = ce.contact.getFixtureA().getUserData();
      const tagB = ce.contact.getFixtureB().getUserData();
      if (
        (isFixtureTag(tagA) && tagA.kind === 'world') ||
        (isFixtureTag(tagB) && tagB.kind === 'world')
      ) {
        return true;
      }
    }
    return false;
  }

  private hasGroundContact(body: planck.Body): boolean {
    if (body.getLinearVelocity().y > 1.5) {
      return false;
    }
    for (let ce = body.getContactList(); ce !== null; ce = ce.next) {
      if (!ce.contact.isTouching()) {
        continue;
      }
      const tagA = ce.contact.getFixtureA().getUserData();
      const tagB = ce.contact.getFixtureB().getUserData();
      const aIsGround =
        isFixtureTag(tagA) && tagA.kind === 'world' && tagA.part === 'ground';
      const bIsGround =
        isFixtureTag(tagB) && tagB.kind === 'world' && tagB.part === 'ground';
      if (!aIsGround && !bIsGround) {
        continue;
      }
      if (ce.contact.getManifold().pointCount <= 0) {
        continue;
      }
      ce.contact.getWorldManifold(this._scratchManifold);
      const normalY = this._scratchManifold.normal.y;
      if (aIsGround && !bIsGround && normalY > GROUND_CONTACT_MIN_NORMAL_Y) {
        return true;
      }
      if (bIsGround && !aIsGround && normalY < -GROUND_CONTACT_MIN_NORMAL_Y) {
        return true;
      }
    }
    return false;
  }

  private isLegOnPlatformTop(legBody: planck.Body, scale: number): boolean {
    const pos = legBody.getPosition();
    const vel = legBody.getLinearVelocity();
    if (vel.y > 0.5) {
      return false;
    }
    const legBottomY = pos.y - LEG_HEIGHT_M * 0.5 * scale;
    for (let i = 0; i < ARENA_PLATFORMS.length; i++) {
      const p = ARENA_PLATFORMS[i];
      const halfW = p.width * 0.5;
      const topY = p.centerY + p.height * 0.5;
      if (
        pos.x >= p.centerX - halfW &&
        pos.x <= p.centerX + halfW &&
        legBottomY >= topY - 0.05 &&
        legBottomY <= topY + 0.08
      ) {
        return true;
      }
    }
    return false;
  }

  private updateGrounded(fighter: RagdollFighter): void {
    const scale = fighter.scale;
    if (
      this.hasGroundContact(fighter.bodies.leftLeg) ||
      this.hasGroundContact(fighter.bodies.rightLeg) ||
      this.isLegOnPlatformTop(fighter.bodies.leftLeg, scale) ||
      this.isLegOnPlatformTop(fighter.bodies.rightLeg, scale)
    ) {
      fighter.grounded = true;
      if (fighter.isPlayer) {
        fighter.airJumpsRemaining = this._modifiers.extraJumps;
      }
      return;
    }
    const leftY = fighter.bodies.leftLeg.getPosition().y;
    const rightY = fighter.bodies.rightLeg.getPosition().y;
    const floorTolerance = ARENA_FLOOR_Y_M + 0.55 * scale;
    fighter.grounded = leftY <= floorTolerance || rightY <= floorTolerance;
    if (fighter.grounded && fighter.isPlayer) {
      fighter.airJumpsRemaining = this._modifiers.extraJumps;
    }
  }

  private updatePlayerControls(
    fighter: RagdollFighter,
    dtSec: number,
    input: Readonly<InputState>,
  ): void {
    if (fighter.stunTimerSec > 0) {
      fighter.walkPhase = 0;
      this.updateBalance(fighter, 0);
      fighter.joints.rightShoulder.setMaxMotorTorque(RIGHT_ARM_IDLE_TORQUE * 0.4);
      fighter.joints.rightShoulder.setMotorSpeed(0);
      return;
    }

    const moveX = clamp(input.moveX, -1, 1);

    if (Math.abs(moveX) > 0.01) {
      fighter.cheatStiffnessTimerSec = CHEAT_STIFFNESS_DURATION_SEC;
      fighter.walkPhase += dtSec * 12 * Math.abs(moveX);

      const torso = fighter.bodies.torso;
      const vel = torso.getLinearVelocity();
      const targetVx = moveX * PLAYER_MOVE_SPEED_MPS;
      const deltaVx = targetVx - vel.x;
      const impulseX = clamp(
        deltaVx * 0.65,
        -PLAYER_MOVE_IMPULSE,
        PLAYER_MOVE_IMPULSE,
      );

      torso.applyLinearImpulse(
        this._scratchVecA.set(impulseX, 0),
        torso.getWorldCenter(),
        true,
      );

      this.shoveNearbyEnemies(fighter, moveX);
    } else {
      fighter.walkPhase = 0;
    }

    if (input.jumpPressed && fighter.jumpCooldownSec <= 0) {
      if (fighter.grounded) {
        const torso = fighter.bodies.torso;
        torso.applyLinearImpulse(
          this._scratchVecA.set(0, PLAYER_JUMP_IMPULSE),
          torso.getWorldCenter(),
          true,
        );
        fighter.jumpCooldownSec = JUMP_COOLDOWN_SEC;
        fighter.grounded = false;
      } else if (fighter.airJumpsRemaining > 0) {
        const torso = fighter.bodies.torso;
        const vel = torso.getLinearVelocity();
        if (vel.y < 0) {
          for (let p = 0; p < RAGDOLL_PART_NAMES.length; p++) {
            const body = fighter.bodies[RAGDOLL_PART_NAMES[p]];
            const bv = body.getLinearVelocity();
            if (bv.y < 0) {
              body.setLinearVelocity(this._scratchVecA.set(bv.x, 0));
            }
          }
          if (fighter.weaponBody !== null) {
            const wv = fighter.weaponBody.getLinearVelocity();
            if (wv.y < 0) {
              fighter.weaponBody.setLinearVelocity(this._scratchVecA.set(wv.x, 0));
            }
          }
        }
        torso.applyLinearImpulse(
          this._scratchVecA.set(0, PLAYER_JUMP_IMPULSE),
          torso.getWorldCenter(),
          true,
        );
        fighter.airJumpsRemaining -= 1;
        fighter.jumpCooldownSec = JUMP_COOLDOWN_SEC;
      }
    }

    this.updateBalance(fighter, moveX);
    this.updateWeaponAim(fighter, dtSec, input);
  }

  /**
   * Walk-through body-check: when a player pushes into a mob, nudge the
   * enemies out of the way instead of letting them wall the player in. The
   * impulses are per fixed step, so they stay small and mass-scaled.
   */
  private shoveNearbyEnemies(fighter: RagdollFighter, moveX: number): void {
    if (this.arenaMode !== 'combat') {
      return;
    }
    const torso = fighter.bodies.torso;
    const pos = torso.getPosition();
    const dir = moveX >= 0 ? 1 : -1;
    let shoved = 0;

    for (
      let i = 0;
      i < this._dummies.length && shoved < CROWD_SHOVE_MAX_TARGETS;
      i++
    ) {
      const enemy = this._dummies[i];
      if (enemy.dead) {
        continue;
      }
      const enemyTorso = enemy.bodies.torso;
      const enemyPos = enemyTorso.getPosition();
      const dx = enemyPos.x - pos.x;
      const dy = enemyPos.y - pos.y;
      if (dy < -1.5 || dy > 1.8) {
        continue;
      }
      if (Math.abs(dx) > CROWD_SHOVE_RADIUS_M) {
        continue;
      }
      // Only clear the enemies ahead/overlapping, never pull trailing ones.
      if (dx * dir < -CROWD_SHOVE_RADIUS_M * 0.45) {
        continue;
      }
      const falloff = 1 - Math.min(1, Math.abs(dx) / CROWD_SHOVE_RADIUS_M);
      const push =
        CROWD_SHOVE_IMPULSE * (0.45 + 0.55 * falloff) * enemy.massScale;
      enemyTorso.applyLinearImpulse(
        this._scratchVecB.set(dir * push, push * 0.25),
        enemyTorso.getWorldCenter(),
        true,
      );
      shoved += 1;
    }

    if (shoved > 0) {
      torso.applyLinearImpulse(
        this._scratchVecA.set(dir * PLAYER_CROWD_BREAK_IMPULSE * shoved, 0),
        torso.getWorldCenter(),
        true,
      );
    }
  }

  private updateEnemyAI(fighter: RagdollFighter, dtSec: number): void {
    if (fighter.archetype === null) {
      this.updateBalance(fighter, 0);
      return;
    }

    const cfg = ENEMY_ARCHETYPES[fighter.archetype];
    const torso = fighter.bodies.torso;
    const pos = torso.getPosition();
    const targetPlayer = this.getNearestLivingPlayer(pos.x, pos.y);
    if (targetPlayer === null) {
      if (cfg.isFlying) {
        const antiGrav = -GRAVITY_Y;
        for (let i = 0; i < RAGDOLL_PART_NAMES.length; i++) {
          const body = fighter.bodies[RAGDOLL_PART_NAMES[i]];
          body.applyForceToCenter(
            this._scratchVecA.set(0, body.getMass() * antiGrav),
            true,
          );
        }
      }
      this.updateBalance(fighter, 0);
      return;
    }

    const vel = torso.getLinearVelocity();
    const playerPos = targetPlayer.bodies.torso.getPosition();
    const dx = playerPos.x - pos.x;
    const dy = playerPos.y - pos.y;
    const dist2D = Math.hypot(dx, dy);
    const dirX = dx >= 0 ? 1 : -1;
    let moveDir = Math.abs(dx) > cfg.attackRangeM * 0.55 ? dirX : 0;
    if (!cfg.isFlying) {
      // Commit to walking off the platform once started; otherwise the normal
      // chase direction pulls the enemy back before both legs leave the edge.
      if (fighter.platformDropDir !== 0) {
        if (dy >= -1.0 || pos.y <= playerPos.y + 0.8) {
          fighter.platformDropDir = 0;
        } else {
          moveDir = fighter.platformDropDir;
        }
      }
      if (fighter.platformDropDir === 0 && dy < -1.6) {
        for (let pIdx = 0; pIdx < ARENA_PLATFORMS.length; pIdx++) {
          const plat = ARENA_PLATFORMS[pIdx];
          const halfW = plat.width * 0.5;
          if (
            pos.y > plat.centerY &&
            pos.x >= plat.centerX - halfW - AI_PLATFORM_DROP_REACH_M &&
            pos.x <= plat.centerX + halfW + AI_PLATFORM_DROP_REACH_M
          ) {
            const leftEdge = plat.centerX - halfW;
            const rightEdge = plat.centerX + halfW;
            if (playerPos.x < leftEdge) {
              fighter.platformDropDir = -1;
            } else if (playerPos.x > rightEdge) {
              fighter.platformDropDir = 1;
            } else {
              fighter.platformDropDir =
                pos.x - leftEdge <= rightEdge - pos.x ? -1 : 1;
            }
            moveDir = fighter.platformDropDir;
            break;
          }
        }
      }
    }

    // Stuck recovery: a grounded enemy (or boss) that cannot get closer for a
    // couple of seconds hops toward the player instead of idling forever.
    if (!cfg.isFlying) {
      const adx = pos.x - fighter.aiStuckAnchorX;
      const ady = pos.y - fighter.aiStuckAnchorY;
      if (adx * adx + ady * ady > AI_STUCK_MOVE_EPS_M * AI_STUCK_MOVE_EPS_M) {
        fighter.aiStuckAnchorX = pos.x;
        fighter.aiStuckAnchorY = pos.y;
        fighter.aiStuckTimerSec = 0;
      } else if (fighter.bossActionState === 'idle') {
        fighter.aiStuckTimerSec += dtSec;
      }
      const stuckLimit = cfg.isBoss
        ? AI_STUCK_BOSS_TRIGGER_SEC
        : AI_STUCK_TRIGGER_SEC;
      if (
        fighter.aiStuckTimerSec >= stuckLimit &&
        (cfg.isBoss || dist2D > cfg.attackRangeM) &&
        fighter.jumpCooldownSec <= 0
      ) {
        torso.applyLinearImpulse(
          this._scratchVecA.set(
            dirX * 7.0 * fighter.massScale,
            PLAYER_JUMP_IMPULSE * (cfg.isBoss ? 1.1 : 0.85) * fighter.massScale,
          ),
          torso.getWorldCenter(),
          true,
        );
        fighter.jumpCooldownSec = 0.8;
        fighter.grounded = false;
        fighter.platformDropDir = 0;
        fighter.aiStuckTimerSec = 0;
        fighter.aiStuckAnchorX = pos.x;
        fighter.aiStuckAnchorY = pos.y;
      }
    }

    if (cfg.isFlying) {
      // Cancel gravity across all 6 parts for smooth flight
      const antiGrav = -GRAVITY_Y;
      let totalMass = 0;
      for (let i = 0; i < RAGDOLL_PART_NAMES.length; i++) {
        const body = fighter.bodies[RAGDOLL_PART_NAMES[i]];
        const m = body.getMass();
        totalMass += m;
        body.applyForceToCenter(this._scratchVecA.set(0, m * antiGrav), true);
      }

      fighter.aiPhase += dtSec * cfg.bobSpeedRad;

      let targetY =
        playerPos.y +
        cfg.hoverHeightM +
        Math.sin(fighter.aiPhase) * cfg.bobAmplitudeM;

      if (cfg.diveIntervalSec > 0) {
        fighter.diveTimerSec += dtSec;
        if (
          fighter.diveTimerSec >= cfg.diveIntervalSec - BOSS_TELEGRAPH_DURATION_SEC &&
          fighter.diveTimerSec < cfg.diveIntervalSec
        ) {
          if (
            fighter.bossActionState !== 'telegraph' ||
            fighter.bossActionKind !== 'dive'
          ) {
            fighter.bossActionState = 'telegraph';
            fighter.bossActionKind = 'dive';
            fighter.bossActionTimerSec = Math.max(
              0,
              cfg.diveIntervalSec - fighter.diveTimerSec,
            );
            this.pushSpecialEvent(
              'boss_telegraph',
              pos.x,
              pos.y,
              cfg.attackRangeM,
              0,
              fighter.fighterId,
            );
          } else {
            fighter.bossActionTimerSec = Math.max(
              0,
              cfg.diveIntervalSec - fighter.diveTimerSec,
            );
          }
        } else if (fighter.diveTimerSec >= cfg.diveIntervalSec) {
          fighter.bossActionState = 'attack';
          fighter.bossActionKind = 'dive';
          fighter.bossActionTimerSec = Math.max(
            0,
            cfg.diveIntervalSec + DRAGON_DIVE_DURATION_SEC - fighter.diveTimerSec,
          );
          targetY = playerPos.y + 0.35;
          if (
            fighter.diveTimerSec >=
            cfg.diveIntervalSec + DRAGON_DIVE_DURATION_SEC
          ) {
            fighter.diveTimerSec = 0;
            fighter.bossActionState = 'idle';
            fighter.bossActionKind = 'none';
            fighter.bossActionTimerSec = 0;
          }
        }
      } else if (Math.abs(dx) <= 2.4 && fighter.attackCooldownSec <= 0) {
        // Swoop toward player when ready to melee strike
        targetY = playerPos.y + 0.4;
      }

      // Boss Dragon Fireball & Roar specials (never overlap dive telegraph window)
      if (fighter.archetype === 'boss_dragon') {
        if (fighter.bossActionState === 'idle') {
          if (fighter.bossCooldownSec > 0) {
            fighter.bossCooldownSec = Math.max(0, fighter.bossCooldownSec - dtSec);
          }
          if (
            fighter.bossCooldownSec <= 0 &&
            fighter.diveTimerSec < cfg.diveIntervalSec - DRAGON_DIVE_SAFE_GUARD_SEC
          ) {
            const chosenKind =
              fighter.bossAttackCursor % 2 === 1 && dist2D <= DRAGON_ROAR_RADIUS_M
                ? 'roar'
                : 'fireball';
            fighter.bossAttackCursor += 1;
            fighter.bossActionState = 'telegraph';
            fighter.bossActionKind = chosenKind;
            fighter.bossActionTimerSec = BOSS_TELEGRAPH_DURATION_SEC;
            this.pushSpecialEvent(
              'boss_telegraph',
              pos.x,
              pos.y,
              chosenKind === 'roar'
                ? DRAGON_ROAR_RADIUS_M
                : FIREBALL_PROJECTILE_RADIUS_M,
              0,
              fighter.fighterId,
            );
          }
        } else if (
          fighter.bossActionState === 'telegraph' &&
          (fighter.bossActionKind === 'fireball' ||
            fighter.bossActionKind === 'roar')
        ) {
          fighter.bossActionTimerSec -= dtSec;
          if (fighter.bossActionTimerSec <= 0) {
            if (fighter.bossActionKind === 'fireball') {
              this.spawnFireballProjectiles(
                pos.x,
                pos.y,
                Math.atan2(dy, dx),
              );
              this.pushSpecialEvent(
                'boss_fireball',
                pos.x,
                pos.y,
                FIREBALL_PROJECTILE_RADIUS_M,
                FIREBALL_PROJECTILE_DAMAGE,
                fighter.fighterId,
              );
            } else {
              this.pushSpecialEvent(
                'boss_roar',
                pos.x,
                pos.y,
                DRAGON_ROAR_RADIUS_M,
                DRAGON_ROAR_STUN_SEC,
                fighter.fighterId,
              );
              if (dist2D <= DRAGON_ROAR_RADIUS_M && !targetPlayer.dead) {
                if (this._kineticShieldReady) {
                  this.triggerKineticShieldBlock(0);
                } else {
                  targetPlayer.stunTimerSec =
                    DRAGON_ROAR_STUN_SEC * (1 - this.metaStunResistFraction);
                  targetPlayer.bodies.torso.applyLinearImpulse(
                    this._scratchVecB.set(
                      dirX * DRAGON_ROAR_KNOCKBACK_IMPULSE,
                      3.0,
                    ),
                    targetPlayer.bodies.torso.getWorldCenter(),
                    true,
                  );
                  this.pushSpecialEvent(
                    'player_stun',
                    playerPos.x,
                    playerPos.y,
                    0.8,
                    DRAGON_ROAR_STUN_SEC,
                    targetPlayer.fighterId,
                  );
                }
              }
            }
            fighter.bossActionState = 'idle';
            fighter.bossActionKind = 'none';
            fighter.bossActionTimerSec = 0;
            fighter.bossCooldownSec = DRAGON_SPECIAL_COOLDOWN_SEC;
          }
        }
      }

      const minFlightY = ARENA_FLOOR_Y_M + 1.5 * cfg.scale;
      const maxFlightY = ARENA_CEILING_Y_M - 1.5 * cfg.scale;
      targetY = clamp(targetY, minFlightY, maxFlightY);

      const errY = targetY - pos.y;
      const forceY = clamp(
        (errY * 18 - vel.y * 5.5) * totalMass,
        -65 * totalMass,
        65 * totalMass,
      );
      torso.applyForceToCenter(this._scratchVecA.set(0, forceY), true);

      if (moveDir !== 0) {
        fighter.walkPhase += dtSec * 8;
        const targetVx = moveDir * cfg.moveSpeedMps;
        const deltaVx = targetVx - vel.x;
        const maxHorizImpulse = 2.2 * fighter.massScale;
        const impulseX = clamp(
          deltaVx * 0.55 * fighter.massScale,
          -maxHorizImpulse,
          maxHorizImpulse,
        );
        torso.applyLinearImpulse(
          this._scratchVecA.set(impulseX, 0),
          torso.getWorldCenter(),
          true,
        );
      }

      this.updateBalance(fighter, moveDir * 0.3);
    } else {
      // Ground enemy AI (including boss_golem specials)
      let isGolemCharging = false;
      let moveSpeedMult = 1.0;

      if (fighter.archetype === 'boss_golem') {
        if (fighter.bossActionState === 'idle') {
          if (fighter.bossCooldownSec > 0) {
            fighter.bossCooldownSec = Math.max(0, fighter.bossCooldownSec - dtSec);
          }
          if (fighter.bossCooldownSec <= 0) {
            const chosenKind =
              dist2D <= GOLEM_SLAM_TRIGGER_RANGE_M
                ? fighter.bossAttackCursor % 2 === 0
                  ? 'slam'
                  : 'charge'
                : 'charge';
            fighter.bossAttackCursor += 1;
            fighter.bossActionState = 'telegraph';
            fighter.bossActionKind = chosenKind;
            fighter.bossActionTimerSec = BOSS_TELEGRAPH_DURATION_SEC;
            fighter.bossChargeDir = dirX;
            this.pushSpecialEvent(
              'boss_telegraph',
              pos.x,
              pos.y,
              chosenKind === 'slam'
                ? GOLEM_SLAM_RADIUS_M
                : GOLEM_CHARGE_HIT_RANGE_M,
              0,
              fighter.fighterId,
            );
          }
        } else if (fighter.bossActionState === 'telegraph') {
          moveSpeedMult = GOLEM_TELEGRAPH_MOVE_MULT;
          fighter.bossActionTimerSec -= dtSec;
          if (fighter.bossActionTimerSec <= 0) {
            if (fighter.bossActionKind === 'slam') {
              if (dist2D <= GOLEM_SLAM_RADIUS_M) {
                this.damagePlayerFighter(
                  targetPlayer,
                  GOLEM_SLAM_DAMAGE,
                  dirX * GOLEM_SLAM_KNOCKBACK_X,
                  GOLEM_SLAM_KNOCKBACK_Y,
                );
              }
              this.pushSpecialEvent(
                'boss_slam',
                pos.x,
                pos.y,
                GOLEM_SLAM_RADIUS_M,
                GOLEM_SLAM_DAMAGE,
                fighter.fighterId,
              );
              this._stepOutput.hitStopTriggeredMs = Math.max(
                this._stepOutput.hitStopTriggeredMs,
                GOLEM_SLAM_HIT_STOP_MS,
              );
              fighter.bossActionState = 'idle';
              fighter.bossActionKind = 'none';
              fighter.bossActionTimerSec = 0;
              fighter.bossCooldownSec = GOLEM_SPECIAL_COOLDOWN_SEC;
              fighter.attackCooldownSec = Math.max(
                fighter.attackCooldownSec,
                cfg.attackCooldownSec * 0.75,
              );
            } else if (fighter.bossActionKind === 'charge') {
              fighter.bossActionState = 'attack';
              fighter.bossActionTimerSec = GOLEM_CHARGE_DURATION_SEC;
              fighter.bossChargeDir = dirX;
              this.pushSpecialEvent(
                'boss_charge',
                pos.x,
                pos.y,
                GOLEM_CHARGE_HIT_RANGE_M,
                GOLEM_CHARGE_DAMAGE,
                fighter.fighterId,
              );
            }
          }
        } else if (
          fighter.bossActionState === 'attack' &&
          fighter.bossActionKind === 'charge'
        ) {
          isGolemCharging = true;
          fighter.cheatStiffnessTimerSec = CHEAT_STIFFNESS_DURATION_SEC;
          fighter.walkPhase += dtSec * 18;

          const chargeVx = fighter.bossChargeDir * GOLEM_CHARGE_SPEED_MPS;
          const deltaVx = chargeVx - vel.x;
          const maxChargeImpulse = 3.6 * fighter.massScale;
          const chargeImpulse = clamp(
            deltaVx * 0.85 * fighter.massScale,
            -maxChargeImpulse,
            maxChargeImpulse,
          );
          torso.applyLinearImpulse(
            this._scratchVecA.set(chargeImpulse, 0),
            torso.getWorldCenter(),
            true,
          );

          // Pit-clearing leap during charge so boss_golem never suicides into spike_pit
          const pitMinX = SPIKE_PIT_DEF.centerX - SPIKE_PIT_DEF.width * 0.5;
          const pitMaxX = SPIKE_PIT_DEF.centerX + SPIKE_PIT_DEF.width * 0.5;
          const leapRight =
            fighter.bossChargeDir > 0 &&
            pos.x >= pitMinX - GOLEM_PIT_LEAP_MARGIN_M &&
            pos.x <= pitMinX + 0.3;
          const leapLeft =
            fighter.bossChargeDir < 0 &&
            pos.x <= pitMaxX + GOLEM_PIT_LEAP_MARGIN_M &&
            pos.x >= pitMaxX - 0.3;

          if (
            fighter.grounded &&
            fighter.jumpCooldownSec <= 0 &&
            (leapRight || leapLeft)
          ) {
            const leapVx = fighter.bossChargeDir * GOLEM_CHARGE_LEAP_VX;
            for (let p = 0; p < RAGDOLL_PART_NAMES.length; p++) {
              fighter.bodies[RAGDOLL_PART_NAMES[p]].setLinearVelocity(
                this._scratchVecA.set(leapVx, GOLEM_CHARGE_LEAP_VY),
              );
            }
            fighter.jumpCooldownSec = 0.65;
            fighter.grounded = false;
          }

          fighter.bossActionTimerSec -= dtSec;
          const hitLeftWall =
            fighter.bossChargeDir < 0 &&
            pos.x <= ARENA_LEFT_WALL_X_M + 1.2 * fighter.scale;
          const hitRightWall =
            fighter.bossChargeDir > 0 &&
            pos.x >= ARENA_RIGHT_WALL_X_M - 1.2 * fighter.scale;

          if (dist2D <= GOLEM_CHARGE_HIT_RANGE_M) {
            this.damagePlayerFighter(
              targetPlayer,
              GOLEM_CHARGE_DAMAGE,
              fighter.bossChargeDir * GOLEM_CHARGE_KNOCKBACK_X,
              GOLEM_CHARGE_KNOCKBACK_Y,
            );
            fighter.bossActionState = 'idle';
            fighter.bossActionKind = 'none';
            fighter.bossActionTimerSec = 0;
            fighter.bossCooldownSec = GOLEM_SPECIAL_COOLDOWN_SEC;
            fighter.attackCooldownSec = Math.max(
              fighter.attackCooldownSec,
              cfg.attackCooldownSec * 0.75,
            );
          } else if (
            fighter.bossActionTimerSec <= 0 ||
            hitLeftWall ||
            hitRightWall
          ) {
            fighter.bossActionState = 'idle';
            fighter.bossActionKind = 'none';
            fighter.bossActionTimerSec = 0;
            fighter.bossCooldownSec = GOLEM_SPECIAL_COOLDOWN_SEC;
          }
        }
      }

      if (!isGolemCharging) {
        if (moveDir !== 0) {
          fighter.cheatStiffnessTimerSec = CHEAT_STIFFNESS_DURATION_SEC;
          fighter.walkPhase += dtSec * cfg.moveSpeedMps * moveSpeedMult * 1.6;

          const targetVx = moveDir * cfg.moveSpeedMps * moveSpeedMult;
          const deltaVx = targetVx - vel.x;
          const maxImpulse = BASE_AI_MOVE_IMPULSE * fighter.massScale;
          const impulseX = clamp(
            deltaVx * 0.65 * fighter.massScale,
            -maxImpulse,
            maxImpulse,
          );
          torso.applyLinearImpulse(
            this._scratchVecA.set(impulseX, 0),
            torso.getWorldCenter(),
            true,
          );
        } else {
          fighter.walkPhase = 0;
        }

        // Pit-jump avoidance across center spike_pit [13.2, 16.8]
        const pitMinX = SPIKE_PIT_DEF.centerX - SPIKE_PIT_DEF.width * 0.5;
        const pitMaxX = SPIKE_PIT_DEF.centerX + SPIKE_PIT_DEF.width * 0.5;
        const playerAcrossPit =
          (pos.x < pitMinX && playerPos.x > pitMinX + 0.3) ||
          (pos.x > pitMaxX && playerPos.x < pitMaxX - 0.3);
        const nearLeftPitEdge =
          pos.x >= pitMinX - 1.8 && pos.x <= pitMinX + 0.1 && dirX > 0;
        const nearRightPitEdge =
          pos.x >= pitMaxX - 0.1 && pos.x <= pitMaxX + 1.8 && dirX < 0;

        if (
          fighter.grounded &&
          fighter.jumpCooldownSec <= 0 &&
          playerAcrossPit &&
          (nearLeftPitEdge || nearRightPitEdge)
        ) {
          torso.applyLinearImpulse(
            this._scratchVecA.set(
              dirX * 16 * fighter.massScale,
              PLAYER_JUMP_IMPULSE * 0.78 * fighter.massScale,
            ),
            torso.getWorldCenter(),
            true,
          );
          fighter.jumpCooldownSec = 0.65;
          fighter.grounded = false;
        }

        // Hop over unexploded barrels blocking path
        if (
          moveDir !== 0 &&
          fighter.grounded &&
          fighter.jumpCooldownSec <= 0 &&
          Math.abs(vel.x) < 0.35
        ) {
          for (let bIdx = 0; bIdx < this._barrels.length; bIdx++) {
            const b = this._barrels[bIdx];
            if (
              !b.exploded &&
              Math.abs(pos.x - b.x) < 1.35 &&
              Math.sign(b.x - pos.x) === moveDir
            ) {
              torso.applyLinearImpulse(
                this._scratchVecA.set(
                  moveDir * 6.0 * fighter.massScale,
                  PLAYER_JUMP_IMPULSE * 0.65 * fighter.massScale,
                ),
                torso.getWorldCenter(),
                true,
              );
              fighter.jumpCooldownSec = 0.55;
              fighter.grounded = false;
              break;
            }
          }
        }

        // Periodic hop (slime)
        if (cfg.hopIntervalSec > 0 && cfg.hopImpulse > 0) {
          fighter.hopTimerSec += dtSec;
          if (
            fighter.hopTimerSec >= cfg.hopIntervalSec &&
            fighter.grounded &&
            fighter.jumpCooldownSec <= 0
          ) {
            torso.applyLinearImpulse(
              this._scratchVecA.set(moveDir * 3.0, cfg.hopImpulse),
              torso.getWorldCenter(),
              true,
            );
            fighter.hopTimerSec = 0;
            fighter.jumpCooldownSec = 0.35;
            fighter.grounded = false;
          }
        }
      }

      this.updateBalance(
        fighter,
        isGolemCharging ? fighter.bossChargeDir : moveDir,
      );

      if (isGolemCharging) {
        return;
      }
    }

    // Melee strike (suppressed while boss is telegraphing or executing a special attack)
    if (
      fighter.bossActionState === 'idle' &&
      dist2D <= cfg.attackRangeM &&
      fighter.attackCooldownSec <= 0
    ) {
      const isRogueliteBoss = cfg.isBoss && fighter.maxHp > cfg.baseHp;
      torso.applyLinearImpulse(
        this._scratchVecA.set(
          dirX * 6.0 * fighter.massScale,
          dy > 0.3 ? 3.0 * fighter.massScale : 0,
        ),
        torso.getWorldCenter(),
        true,
      );
      fighter.attackCooldownSec = isRogueliteBoss
        ? cfg.attackCooldownSec * 2.5
        : cfg.attackCooldownSec;
      if (targetPlayer.invulnTimerSec <= 0) {
        const meleeDmg = isRogueliteBoss
          ? Math.max(1, Math.round(cfg.baseDamage * 0.5))
          : cfg.baseDamage;
        const meleeKb = isRogueliteBoss
          ? cfg.attackKnockbackImpulse * 0.65
          : cfg.attackKnockbackImpulse;
        this.damagePlayerFighter(targetPlayer, meleeDmg, dirX * meleeKb, 3.5);
      }
    }
  }

  private updateStressDummyMovement(
    fighter: RagdollFighter,
    dtSec: number,
  ): void {
    const torso = fighter.bodies.torso;
    const pos = torso.getPosition();
    const playerX = this.player.bodies.torso.getPosition().x;
    const dx = playerX - pos.x;

    const desiredOffset = ((fighter.fighterId % 3) - 1) * 0.7;
    const targetDx = dx + desiredOffset;
    const moveX =
      targetDx > 0.35
        ? 0.85
        : targetDx < -0.35
          ? -0.85
          : fighter.fighterId % 2 === 0
            ? 0.45
            : -0.45;

    fighter.cheatStiffnessTimerSec = CHEAT_STIFFNESS_DURATION_SEC;
    fighter.walkPhase += dtSec * 10;

    const vel = torso.getLinearVelocity();
    const targetVx = moveX * (PLAYER_MOVE_SPEED_MPS * 0.78);
    const deltaVx = targetVx - vel.x;
    const impulseX = clamp(
      deltaVx * 0.55,
      -PLAYER_MOVE_IMPULSE * 0.85,
      PLAYER_MOVE_IMPULSE * 0.85,
    );

    torso.applyLinearImpulse(
      this._scratchVecA.set(impulseX, 0),
      torso.getWorldCenter(),
      true,
    );

    if (
      fighter.grounded &&
      fighter.jumpCooldownSec <= 0 &&
      Math.sin(fighter.walkPhase * 0.25 + fighter.fighterId * 1.3) > 0.96
    ) {
      torso.applyLinearImpulse(
        this._scratchVecA.set(0, PLAYER_JUMP_IMPULSE * 0.75),
        torso.getWorldCenter(),
        true,
      );
      fighter.jumpCooldownSec = JUMP_COOLDOWN_SEC * 4;
      fighter.grounded = false;
    }

    this.updateBalance(fighter, moveX);
  }

  private updateBalance(fighter: RagdollFighter, moveX: number): void {
    const torqueScale = Math.max(0.6, fighter.massScale * fighter.scale);
    const torso = fighter.bodies.torso;
    const torsoAngle = normalizeAngle(torso.getAngle());
    const torsoAngVel = torso.getAngularVelocity();
    const isNearUpright = Math.abs(torsoAngle) < AUTO_STANDUP_ANGLE_RAD;

    // Upright PD torque on Torso
    const kp = (isNearUpright ? 115 : 125) * torqueScale;
    const kd = (isNearUpright ? 16 : 14) * torqueScale;
    const rawTorque = -kp * torsoAngle - kd * torsoAngVel;
    const maxTorsoTorque = (isNearUpright ? 85 : 120) * torqueScale;
    torso.applyTorque(clamp(rawTorque, -maxTorsoTorque, maxTorsoTorque), true);

    // Leg hip motors (with Auto-Standup & Cheat-Stiffness multipliers)
    let legTorque = BASE_LEG_MOTOR_TORQUE * torqueScale;
    if (isNearUpright) {
      legTorque *= AUTO_STANDUP_TORQUE_MULT;
    }
    if (fighter.cheatStiffnessTimerSec > 0) {
      legTorque *= CHEAT_STIFFNESS_TORQUE_MULT;
    }

    const stride =
      Math.abs(moveX) > 0.05 ? Math.sin(fighter.walkPhase) * 0.42 : 0;
    const targetLeftHip = clamp(
      -torsoAngle * 0.35 + stride,
      -HIP_LIMIT_RAD,
      HIP_LIMIT_RAD,
    );
    const targetRightHip = clamp(
      -torsoAngle * 0.35 - stride,
      -HIP_LIMIT_RAD,
      HIP_LIMIT_RAD,
    );

    const leftHipErr = targetLeftHip - fighter.joints.leftHip.getJointAngle();
    const rightHipErr = targetRightHip - fighter.joints.rightHip.getJointAngle();

    fighter.joints.leftHip.setMaxMotorTorque(legTorque);
    fighter.joints.leftHip.setMotorSpeed(clamp(leftHipErr * 10, -10, 10));

    fighter.joints.rightHip.setMaxMotorTorque(legTorque);
    fighter.joints.rightHip.setMotorSpeed(clamp(rightHipErr * 10, -10, 10));

    // Neck motor keeps head upright with playful wobble
    const neckErr = -fighter.joints.neck.getJointAngle();
    fighter.joints.neck.setMaxMotorTorque(NECK_MOTOR_TORQUE * torqueScale);
    fighter.joints.neck.setMotorSpeed(clamp(neckErr * 8, -8, 8));

    // Left arm hangs naturally with light damping motor
    const leftArmErr = -fighter.joints.leftShoulder.getJointAngle();
    fighter.joints.leftShoulder.setMaxMotorTorque(
      LEFT_ARM_MOTOR_TORQUE * torqueScale,
    );
    fighter.joints.leftShoulder.setMotorSpeed(clamp(leftArmErr * 6, -6, 6));

    // Non-player fighters (dummies / enemies) also return right arm to natural rest pose
    if (!fighter.isPlayer) {
      const rightArmErr = -fighter.joints.rightShoulder.getJointAngle();
      fighter.joints.rightShoulder.setMaxMotorTorque(
        LEFT_ARM_MOTOR_TORQUE * torqueScale,
      );
      fighter.joints.rightShoulder.setMotorSpeed(clamp(rightArmErr * 6, -6, 6));
    }
  }

  private updateWeaponAim(
    fighter: RagdollFighter,
    dtSec: number,
    input: Readonly<InputState>,
  ): void {
    const torso = fighter.bodies.torso;
    const torsoPos = torso.getPosition();
    const torsoAngle = torso.getAngle();
    const cos = Math.cos(torsoAngle);
    const sin = Math.sin(torsoAngle);
    const shoulderWorldX =
      torsoPos.x +
      (RIGHT_SHOULDER_TORSO_LOCAL_X * cos - RIGHT_SHOULDER_TORSO_LOCAL_Y * sin);
    const shoulderWorldY =
      torsoPos.y +
      (RIGHT_SHOULDER_TORSO_LOCAL_X * sin + RIGHT_SHOULDER_TORSO_LOCAL_Y * cos);

    let aimAngleRad = input.aimAngleRad;
    if (input.autoAim) {
      const target = this.findNearestAimTarget(fighter);
      if (target !== null) {
        const targetPos = target.bodies.torso.getPosition();
        aimAngleRad = Math.atan2(
          targetPos.y - shoulderWorldY,
          targetPos.x - shoulderWorldX,
        );
      }
    } else if (input.isTouchActive) {
      const target = this.findNearestAimTarget(fighter);
      if (target !== null) {
        const targetPos = target.bodies.torso.getPosition();
        const targetAngle = Math.atan2(
          targetPos.y - shoulderWorldY,
          targetPos.x - shoulderWorldX,
        );
        aimAngleRad = applyAimAssist(
          aimAngleRad,
          targetAngle,
          AIM_ASSIST_MAX_RAD,
        );
      }
    } else {
      aimAngleRad = Math.atan2(
        input.pointerWorldY - shoulderWorldY,
        input.pointerWorldX - shoulderWorldX,
      );
    }

    const rawTarget = normalizeAngle(aimAngleRad + Math.PI * 0.5 - torsoAngle);
    if (!fighter.aimInitialized) {
      fighter.smoothedAimAngleRad = rawTarget;
      fighter.aimInitialized = true;
    } else {
      const alpha = 1 - Math.exp(-AIM_SMOOTHING_RATE * dtSec);
      fighter.smoothedAimAngleRad = normalizeAngle(
        fighter.smoothedAimAngleRad +
          normalizeAngle(rawTarget - fighter.smoothedAimAngleRad) * alpha,
      );
    }

    const currentJointAngle = normalizeAngle(
      fighter.joints.rightShoulder.getJointAngle(),
    );
    const err = normalizeAngle(fighter.smoothedAimAngleRad - currentJointAngle);
    const relAngVel =
      fighter.bodies.rightArm.getAngularVelocity() - torso.getAngularVelocity();

    if (input.swingTriggered) {
      if (!fighter.dead) {
        this._stepOutput.swingTriggeredThisStep = true;
        if (this._modifiers.splitStrikeCount > 0 && fighter === this.player) {
          this._pendingSlashSwing = true;
          this._pendingSlashAimAngleRad = aimAngleRad;
          this._pendingSlashOriginX = shoulderWorldX;
          this._pendingSlashOriginY = shoulderWorldY;
        }
      }
      fighter.swingDir =
        Math.abs(err) >= 0.08
          ? err >= 0
            ? 1
            : -1
          : relAngVel >= 0
            ? 1
            : -1;
      fighter.swingBoostTimerSec = 0.09 * this._modifiers.cooldownMult;
      fighter.swingContactTimerSec = SWING_CONTACT_WINDOW_SEC;
      fighter.bodies.rightArm.applyAngularImpulse(
        fighter.swingDir * ARM_MASS_KG * 4.5,
        true,
      );
    }

    const isBoosted =
      input.aimActive ||
      input.swingTriggered ||
      fighter.swingBoostTimerSec > 0;

    const kp = WEAPON_PD_KP * this.activeWeaponSwingSpeedMult;
    const maxSpeed = WEAPON_MAX_MOTOR_SPEED * this.activeWeaponSwingSpeedMult;

    if (isBoosted) {
      const boostAdd =
        fighter.swingBoostTimerSec > 0 ? fighter.swingDir * 6.0 : 0;
      const speed = clamp(
        err * (kp * 1.35) - relAngVel * WEAPON_PD_KD + boostAdd,
        -maxSpeed,
        maxSpeed,
      );
      fighter.joints.rightShoulder.setMaxMotorTorque(RIGHT_ARM_AIM_TORQUE);
      fighter.joints.rightShoulder.setMotorSpeed(speed);
    } else {
      const idleMax = 18 * this.activeWeaponSwingSpeedMult;
      const speed = clamp(
        err * kp - relAngVel * (WEAPON_PD_KD * 1.4),
        -idleMax,
        idleMax,
      );
      const idleTorque =
        fighter.weaponBody !== null && this.hasWorldContact(fighter.weaponBody)
          ? 4
          : RIGHT_ARM_IDLE_TORQUE;
      fighter.joints.rightShoulder.setMaxMotorTorque(idleTorque);
      fighter.joints.rightShoulder.setMotorSpeed(speed);
    }
  }

  findFighterById(fighterId: number): RagdollFighter | null {
    for (let i = 0; i < this._fighters.length; i++) {
      if (this._fighters[i].fighterId === fighterId) {
        return this._fighters[i];
      }
    }
    return null;
  }

  private findNearestAimTarget(fighter: RagdollFighter): RagdollFighter | null {
    const pos = fighter.bodies.torso.getPosition();
    let best: RagdollFighter | null = null;
    let bestDistSq = Number.POSITIVE_INFINITY;

    if (this._pvpEnabled) {
      for (let i = 0; i < this.players.length; i++) {
        const candidate = this.players[i];
        if (candidate === fighter || candidate.dead) {
          continue;
        }
        const cPos = candidate.bodies.torso.getPosition();
        const dx = cPos.x - pos.x;
        const dy = cPos.y - pos.y;
        const distSq = dx * dx + dy * dy;
        if (distSq < bestDistSq) {
          bestDistSq = distSq;
          best = candidate;
        }
      }
      return best;
    }

    for (let i = 0; i < this._dummies.length; i++) {
      const candidate = this._dummies[i];
      if (candidate.dead) {
        continue;
      }
      const cPos = candidate.bodies.torso.getPosition();
      const dx = cPos.x - pos.x;
      const dy = cPos.y - pos.y;
      const distSq = dx * dx + dy * dy;
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        best = candidate;
      }
    }
    return best;
  }

  private computeWeaponDamage(relSpeed: number): number {
    const baseDamage = this.activeWeaponDamage;
    const maxDamage = Math.max(baseDamage, Math.round(baseDamage * 1.5));
    if (!Number.isFinite(relSpeed) || relSpeed <= MIN_WEAPON_IMPACT_SPEED) {
      return Math.max(1, baseDamage);
    }
    const bonusT = Math.min(
      1,
      (relSpeed - MIN_WEAPON_IMPACT_SPEED) / DAMAGE_SPEED_RANGE_MPS,
    );
    const scaled = Math.round(baseDamage * (1 + 0.5 * bonusT));
    const clamped =
      scaled < baseDamage ? baseDamage : scaled > maxDamage ? maxDamage : scaled;
    return Math.max(1, clamped);
  }

  private disableFighterMotors(fighter: RagdollFighter): void {
    fighter.joints.neck.setMaxMotorTorque(0);
    fighter.joints.neck.setMotorSpeed(0);
    fighter.joints.leftShoulder.setMaxMotorTorque(0);
    fighter.joints.leftShoulder.setMotorSpeed(0);
    fighter.joints.rightShoulder.setMaxMotorTorque(0);
    fighter.joints.rightShoulder.setMotorSpeed(0);
    fighter.joints.leftHip.setMaxMotorTorque(0);
    fighter.joints.leftHip.setMotorSpeed(0);
    fighter.joints.rightHip.setMaxMotorTorque(0);
    fighter.joints.rightHip.setMotorSpeed(0);
  }

  private markEnemyDead(fighter: RagdollFighter): void {
    if (fighter.dead || fighter.isPlayer) {
      return;
    }
    fighter.hp = 0;
    fighter.dead = true;
    fighter.deathTimerSec = 0;
    this.disableFighterMotors(fighter);
    this._stepOutput.enemiesKilledThisStep += 1;
    const isBoss =
      fighter.archetype !== null && ENEMY_ARCHETYPES[fighter.archetype].isBoss;
    if (isBoss) {
      this._stepOutput.bossKilledThisStep = true;
    }
    const torsoPos = fighter.bodies.torso.getPosition();
    const idx = this._stepOutput.killEventCount;
    if (idx < MAX_ACTIVE_RAGDOLLS) {
      const ev = this._killEvents[idx];
      ev.fighterId = fighter.fighterId;
      ev.archetype = fighter.archetype;
      ev.isBoss = isBoss;
      ev.worldX = torsoPos.x;
      ev.worldY = torsoPos.y;
      this._stepOutput.killEventCount = idx + 1;
    }

    if (
      this.arenaMode === 'combat' &&
      !this._inExplosiveKillBlast &&
      this._modifiers.explosiveKillDamage > 0 &&
      this._modifiers.explosiveKillRadiusM > 0
    ) {
      this._inExplosiveKillBlast = true;
      const originX = torsoPos.x;
      const originY = torsoPos.y;
      const blastRadius = this._modifiers.explosiveKillRadiusM;
      const blastDamage = this._modifiers.explosiveKillDamage;
      const blastImpulse = this._modifiers.explosiveKillImpulse;
      try {
        for (let i = 0; i < this._dummies.length; i++) {
          const other = this._dummies[i];
          if (other.dead || other.fighterId === fighter.fighterId) {
            continue;
          }
          const oPos = other.bodies.torso.getPosition();
          const dx = oPos.x - originX;
          const dy = oPos.y - originY;
          const dist = Math.hypot(dx, dy);
          if (dist > blastRadius) {
            continue;
          }
          let dirX = dx;
          let dirY = dy + 0.35;
          const len = Math.hypot(dirX, dirY);
          if (len > 0.0001) {
            dirX /= len;
            dirY /= len;
          } else {
            dirX = 0;
            dirY = 1;
          }
          this.applyDamageToEnemy(
            other,
            blastDamage,
            dirX * blastImpulse,
            dirY * blastImpulse,
            oPos.x,
            oPos.y,
          );
        }
        this.pushSpecialEvent(
          'explosive_kill',
          originX,
          originY,
          blastRadius,
          blastDamage,
          fighter.fighterId,
        );
        this.pushHazardEvent(
          'shockwave_blast',
          originX,
          originY,
          1.15,
          fighter.fighterId,
          'explosive_kill',
        );
      } finally {
        this._inExplosiveKillBlast = false;
      }
    }
  }

  private pushDamageEvent(
    worldX: number,
    worldY: number,
    amount: number,
    isCrit: boolean,
    isPlayerTarget: boolean,
    targetFighterId: number,
  ): void {
    const idx = this._stepOutput.damageEventCount;
    if (idx >= MAX_DAMAGE_EVENTS_PER_STEP) {
      return;
    }
    const ev = this._damageEvents[idx];
    ev.worldX = worldX;
    ev.worldY = worldY;
    ev.amount = amount;
    ev.isCrit = isCrit;
    ev.isPlayerTarget = isPlayerTarget;
    ev.targetFighterId = targetFighterId;
    this._stepOutput.damageEventCount = idx + 1;
  }

  private applyDamageToEnemy(
    fighter: RagdollFighter,
    damage: number,
    impulseX: number,
    impulseY: number,
    hitWorldX: number,
    hitWorldY: number,
    hitBody?: planck.Body,
    isCrit = false,
  ): void {
    if (fighter.isPlayer || fighter.dead) {
      return;
    }
    const kbMult =
      fighter.archetype !== null
        ? ENEMY_ARCHETYPES[fighter.archetype].knockbackMultiplier
        : 1.0;

    const torso = fighter.bodies.torso;
    torso.applyLinearImpulse(
      this._scratchVecB.set(impulseX * kbMult, impulseY * kbMult),
      torso.getWorldCenter(),
      true,
    );
    if (hitBody !== undefined) {
      hitBody.applyLinearImpulse(
        this._scratchVecB.set(
          impulseX * kbMult * 0.35,
          impulseY * kbMult * 0.35,
        ),
        this._scratchVecA.set(hitWorldX, hitWorldY),
        true,
      );
    }

    fighter.knockCount += 1;

    if (this.arenaMode === 'combat') {
      const clampedDamage = Math.max(0, damage);
      fighter.hp = Math.max(0, fighter.hp - clampedDamage);
      if (clampedDamage > 0) {
        this.pushDamageEvent(
          hitWorldX,
          hitWorldY,
          clampedDamage,
          isCrit,
          false,
          fighter.fighterId,
        );
      }
      if (fighter.hp <= 0) {
        this.markEnemyDead(fighter);
      }
    }
  }

  private nextRand(): number {
    const v = this._rng();
    if (!Number.isFinite(v)) {
      return 0;
    }
    return v < 0 ? 0 : v >= 1 ? 0.999999 : v;
  }

  private pushSpecialEvent(
    kind: CombatSpecialEventKind,
    worldX: number,
    worldY: number,
    radiusM: number,
    amount: number,
    fighterId: number,
  ): void {
    const idx = this._stepOutput.specialEventCount;
    if (idx >= MAX_SPECIAL_EVENTS_PER_STEP) {
      return;
    }
    const ev = this._specialEvents[idx];
    ev.kind = kind;
    ev.worldX = worldX;
    ev.worldY = worldY;
    ev.radiusM = radiusM;
    ev.amount = amount;
    ev.fighterId = fighterId;
    this._stepOutput.specialEventCount = idx + 1;
  }

  private pushLightningArc(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
  ): void {
    const idx = this._stepOutput.lightningArcCount;
    if (idx >= MAX_LIGHTNING_ARCS_PER_STEP) {
      return;
    }
    const arc = this._lightningArcs[idx];
    arc.fromX = fromX;
    arc.fromY = fromY;
    arc.toX = toX;
    arc.toY = toY;
    this._stepOutput.lightningArcCount = idx + 1;
  }

  private spawnSplitStrikeSlashes(): void {
    const count = this._modifiers.splitStrikeCount;
    if (count <= 0 || this._modifiers.splitStrikeDmgRatio <= 0) {
      return;
    }
    const slashDamage = Math.max(
      1,
      Math.round(this.activeWeaponDamage * this._modifiers.splitStrikeDmgRatio),
    );
    const baseAngle = this._pendingSlashAimAngleRad;
    const originX = this._pendingSlashOriginX;
    const originY = this._pendingSlashOriginY;

    for (let i = 0; i < count; i++) {
      if (this._projectilePool.activeCount >= MAX_ACTIVE_PROJECTILES) {
        break;
      }
      const angleOffset =
        count === 1
          ? 0
          : count === 2
            ? (i === 0 ? -0.5 : 0.5) * SLASH_PROJECTILE_FAN_RAD
            : (i - 1) * SLASH_PROJECTILE_FAN_RAD;
      const angle = baseAngle + angleOffset;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);

      const proj = this._projectilePool.acquire();
      proj.active = true;
      proj.kind = 'slash';
      proj.owner = 'player';
      proj.x = originX + cos * 0.7;
      proj.y = originY + sin * 0.7;
      proj.vx = cos * SLASH_PROJECTILE_SPEED_MPS;
      proj.vy = sin * SLASH_PROJECTILE_SPEED_MPS;
      proj.radiusM = SLASH_PROJECTILE_RADIUS_M;
      proj.damage = slashDamage;
      proj.impulse = SLASH_PROJECTILE_IMPULSE;
      proj.lifeSec = 0;
      proj.maxLifeSec = SLASH_PROJECTILE_LIFE_SEC;
    }
  }

  private spawnFireballProjectiles(
    originX: number,
    originY: number,
    baseAngleRad: number,
  ): void {
    const count = DRAGON_FIREBALL_COUNT;
    for (let i = 0; i < count; i++) {
      if (this._projectilePool.activeCount >= MAX_ACTIVE_PROJECTILES) {
        break;
      }
      const offset = (i - (count - 1) * 0.5) * DRAGON_FIREBALL_SPREAD_RAD;
      const angle = baseAngleRad + offset;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);

      const proj = this._projectilePool.acquire();
      proj.active = true;
      proj.kind = 'fireball';
      proj.owner = 'enemy';
      proj.x = originX + cos * 0.95;
      proj.y = originY + sin * 0.95;
      proj.vx = cos * FIREBALL_PROJECTILE_SPEED_MPS;
      proj.vy = sin * FIREBALL_PROJECTILE_SPEED_MPS;
      proj.radiusM = FIREBALL_PROJECTILE_RADIUS_M;
      proj.damage = FIREBALL_PROJECTILE_DAMAGE;
      proj.impulse = FIREBALL_PROJECTILE_IMPULSE;
      proj.lifeSec = 0;
      proj.maxLifeSec = FIREBALL_PROJECTILE_LIFE_SEC;
    }
  }

  private updateProjectiles(dtSec: number): void {
    const active = this._projectilePool.activeItemsView;
    for (let i = active.length - 1; i >= 0; i--) {
      const p = active[i];
      p.x += p.vx * dtSec;
      p.y += p.vy * dtSec;
      p.lifeSec += dtSec;

      let shouldRecycle =
        p.lifeSec >= p.maxLifeSec ||
        p.y <= ARENA_FLOOR_Y_M ||
        p.x < this._projMinX ||
        p.x > this._projMaxX ||
        p.y < this._projMinY ||
        p.y > this._projMaxY;

      if (!shouldRecycle) {
        for (let platIdx = 0; platIdx < ARENA_PLATFORMS.length; platIdx++) {
          const plat = ARENA_PLATFORMS[platIdx];
          const halfW = plat.width * 0.5;
          const halfH = plat.height * 0.5;
          if (
            p.x >= plat.centerX - halfW &&
            p.x <= plat.centerX + halfW &&
            p.y >= plat.centerY - halfH &&
            p.y <= plat.centerY + halfH
          ) {
            shouldRecycle = true;
            break;
          }
        }
      }

      if (!shouldRecycle) {
        const speed = Math.hypot(p.vx, p.vy);
        const dirX = speed > 0.0001 ? p.vx / speed : 1;
        const dirY = speed > 0.0001 ? p.vy / speed : 0;

        if (p.owner === 'player') {
          for (let eIdx = 0; eIdx < this._dummies.length; eIdx++) {
            const enemy = this._dummies[eIdx];
            if (enemy.dead) {
              continue;
            }
            const ePos = enemy.bodies.torso.getPosition();
            const hitR = p.radiusM + 0.65 * enemy.scale;
            const dx = ePos.x - p.x;
            const dy = ePos.y - p.y;
            if (dx * dx + dy * dy <= hitR * hitR) {
              this.applyDamageToEnemy(
                enemy,
                p.damage,
                dirX * p.impulse,
                Math.max(2.0, dirY * p.impulse + 2.0),
                p.x,
                p.y,
              );
              shouldRecycle = true;
              break;
            }
          }
        } else {
          for (let pIdx = 0; pIdx < this.players.length; pIdx++) {
            const targetPlayer = this.players[pIdx];
            if (targetPlayer.dead) {
              continue;
            }
            const pPos = targetPlayer.bodies.torso.getPosition();
            const hitR = p.radiusM + 0.65 * targetPlayer.scale;
            const dx = pPos.x - p.x;
            const dy = pPos.y - p.y;
            if (dx * dx + dy * dy <= hitR * hitR) {
              this.damagePlayerFighter(
                targetPlayer,
                p.damage,
                dirX * p.impulse,
                Math.max(3.5, dirY * p.impulse * 0.5),
              );
              shouldRecycle = true;
              break;
            }
          }
        }
      }

      if (shouldRecycle) {
        this._projectilePool.release(p);
      }
    }
  }

  private triggerKineticShieldBlock(blockedDamage: number): void {
    this._kineticShieldReady = false;
    this._kineticShieldTimerSec = this._modifiers.kineticShieldCooldownSec;
    const pPos = this.player.bodies.torso.getPosition();
    const reflectImpulse = this._modifiers.kineticShieldReflectImpulse;

    for (let i = 0; i < this._dummies.length; i++) {
      const enemy = this._dummies[i];
      if (enemy.dead) {
        continue;
      }
      const ePos = enemy.bodies.torso.getPosition();
      const dx = ePos.x - pPos.x;
      const dy = ePos.y - pPos.y;
      const dist = Math.hypot(dx, dy);
      if (dist > KINETIC_SHIELD_REFLECT_RADIUS_M) {
        continue;
      }
      let dirX = dx;
      let dirY = dy + 0.35;
      const len = Math.hypot(dirX, dirY);
      if (len > 0.0001) {
        dirX /= len;
        dirY /= len;
      } else {
        dirX = 1;
        dirY = 0.35;
      }
      const kbMult =
        enemy.archetype !== null
          ? ENEMY_ARCHETYPES[enemy.archetype].knockbackMultiplier
          : 1.0;
      const torso = enemy.bodies.torso;
      torso.applyLinearImpulse(
        this._scratchVecB.set(
          dirX * reflectImpulse * kbMult,
          dirY * reflectImpulse * kbMult,
        ),
        torso.getWorldCenter(),
        true,
      );
    }

    this.pushSpecialEvent(
      'shield_block',
      pPos.x,
      pPos.y,
      KINETIC_SHIELD_REFLECT_RADIUS_M,
      blockedDamage,
      this.player.fighterId,
    );
  }

  private liftPlayerAboveSpikePit(f: RagdollFighter): void {
    const s = f.scale;
    const sx = clamp(
      f.bodies.torso.getPosition().x,
      ARENA_LEFT_WALL_X_M + 1.0,
      ARENA_RIGHT_WALL_X_M - 1.0,
    );
    const sy = 3.2;

    this.liftBody(f.bodies.torso, sx, sy, 11.0);
    this.liftBody(f.bodies.head, sx, sy + 0.84 * s, 11.0);
    this.liftBody(f.bodies.leftArm, sx - 0.36 * s, sy, 11.0);
    this.liftBody(f.bodies.rightArm, sx + 0.36 * s, sy, 11.0);
    this.liftBody(f.bodies.leftLeg, sx - 0.18 * s, sy - 0.86 * s, 11.0);
    this.liftBody(f.bodies.rightLeg, sx + 0.18 * s, sy - 0.86 * s, 11.0);
    if (f.weaponBody !== null) {
      const weaponOffsetY = -(0.32 * s + this.activeWeaponReachM * 0.42);
      this.liftBody(f.weaponBody, sx + 0.36 * s, sy + weaponOffsetY, 11.0);
    }
    f.grounded = false;
  }

  private liftBody(body: planck.Body, x: number, y: number, vy: number): void {
    body.setTransform(this._scratchVecA.set(x, y), 0);
    body.setLinearVelocity(this._scratchVecB.set(0, vy));
    body.setAngularVelocity(0);
    body.setAwake(true);
  }

  private tryTriggerPlayerRevive(
    fighter: RagdollFighter,
    fromSpikePit: boolean,
  ): boolean {
    if (
      this._modifiers.reviveStacks <= 0 ||
      this._reviveUsedThisRun ||
      this._stressImmortal
    ) {
      return false;
    }
    this._reviveUsedThisRun = true;
    const restoredHp = Math.max(
      1,
      Math.round(fighter.maxHp * this._modifiers.reviveHpFraction),
    );
    fighter.hp = restoredHp;
    fighter.dead = false;
    fighter.invulnTimerSec = REVIVE_INVULN_DURATION_SEC;
    fighter.stunTimerSec = 0;

    if (fromSpikePit) {
      this.liftPlayerAboveSpikePit(fighter);
    }

    const pPos = fighter.bodies.torso.getPosition();
    this.triggerShockwave(
      pPos.x,
      pPos.y,
      REVIVE_SHOCKWAVE_RADIUS_M,
      REVIVE_SHOCKWAVE_DAMAGE,
      REVIVE_SHOCKWAVE_IMPULSE,
    );
    this.pushSpecialEvent(
      'revive_burst',
      pPos.x,
      pPos.y,
      REVIVE_SHOCKWAVE_RADIUS_M,
      restoredHp,
      fighter.fighterId,
    );
    return true;
  }

  damagePlayer(amount: number, impulseX: number, impulseY: number): boolean {
    return this.damagePlayerFighter(this.player, amount, impulseX, impulseY);
  }

  /** Week 6: server-agnostic PvP damage entry points (also used by tests). */
  damagePlayerById(
    fighterId: number,
    amount: number,
    impulseX: number,
    impulseY: number,
  ): boolean {
    const fighter = this.findFighterById(fighterId);
    if (fighter === null || !fighter.isPlayer) {
      return false;
    }
    return this.damagePlayerFighter(fighter, amount, impulseX, impulseY);
  }

  private damagePlayerFighter(
    fighter: RagdollFighter,
    amount: number,
    impulseX: number,
    impulseY: number,
    invulnSec = PLAYER_INVULN_DURATION_SEC,
  ): boolean {
    if (fighter.dead || fighter.invulnTimerSec > 0 || amount <= 0) {
      return false;
    }
    if (this._kineticShieldReady) {
      this.triggerKineticShieldBlock(amount);
      return false;
    }

    const dr = clamp(this._modifiers.damageReduction, 0, MAX_DAMAGE_REDUCTION);
    const effectiveAmount =
      dr > 0 ? Math.max(1, Math.round(amount * (1 - dr))) : amount;

    const prevHp = fighter.hp;
    const minHp = this._stressImmortal ? 1 : 0;
    fighter.hp = Math.max(minHp, prevHp - effectiveAmount);
    const appliedDamage = Math.max(0, prevHp - fighter.hp);
    fighter.invulnTimerSec = invulnSec;

    const torso = fighter.bodies.torso;
    torso.applyLinearImpulse(
      this._scratchVecB.set(impulseX, impulseY),
      torso.getWorldCenter(),
      true,
    );

    if (this.arenaMode === 'combat' && appliedDamage > 0) {
      const pos = torso.getPosition();
      this.pushDamageEvent(
        pos.x,
        pos.y,
        appliedDamage,
        false,
        true,
        fighter.fighterId,
      );
    }

    if (!this._stressImmortal && fighter.hp <= 0) {
      if (!this.tryTriggerPlayerRevive(fighter, false)) {
        fighter.dead = true;
        this.disableFighterMotors(fighter);
      }
    }
    return true;
  }

  private pushHazardEvent(
    kind: HazardEvent['kind'],
    worldX: number,
    worldY: number,
    intensity: number,
    fighterId: number,
    hazardId: string,
  ): void {
    const idx = this._stepOutput.hazardEventCount;
    if (idx >= MAX_HAZARD_EVENTS_PER_STEP) {
      return;
    }
    const ev = this._hazardEvents[idx];
    ev.kind = kind;
    ev.worldX = worldX;
    ev.worldY = worldY;
    ev.intensity = intensity;
    ev.fighterId = fighterId;
    ev.hazardId = hazardId;
    this._stepOutput.hazardEventCount = idx + 1;
  }

  /**
   * A weapon that is already touching a fighter never fires a fresh
   * begin-contact event, so a swing that starts inside a crowd used to deal no
   * damage at all. While the swing window is open, re-sample the touching
   * contacts and queue them as chip impacts so the hit still lands.
   */
  private queueOverlapImpacts(): void {
    if (this.arenaMode !== 'combat') {
      return;
    }
    for (let p = 0; p < this.players.length; p++) {
      const attacker = this.players[p];
      if (attacker.dead || attacker.weaponBody === null) {
        continue;
      }
      if (attacker.swingContactTimerSec <= 0) {
        continue;
      }

      const weaponBody = attacker.weaponBody;
      for (let ce = weaponBody.getContactList(); ce !== null; ce = ce.next) {
        if (this._pendingImpactCount >= MAX_IMPACT_EVENTS_PER_STEP) {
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

        const targetFighter = this.findFighterById(targetTag.fighterId);
        if (
          targetFighter === null ||
          targetFighter.dead ||
          targetFighter.hitCooldownSec > 0
        ) {
          continue;
        }
        if (targetFighter.isPlayer && !this._pvpEnabled) {
          continue;
        }

        let queuedIdx = -1;
        for (let i = 0; i < this._pendingImpactCount; i++) {
          if (
            this._pendingImpacts[i].targetFighterId === targetFighter.fighterId
          ) {
            queuedIdx = i;
            break;
          }
        }
        if (queuedIdx >= 0) {
          // A begin-contact impact can be queued for the same target during the
          // same step. If the blade is already resting on the target, that
          // impact is below the minimum speed and gets dropped; promote it to a
          // sweep hit so a duelist parked against the other one still lands.
          // Only PvP needs this: in co-op the sweep below already covers
          // enemies that the blade is resting on.
          if (targetFighter.isPlayer && this._pvpEnabled) {
            this._pendingImpacts[queuedIdx].isSweep = true;
          }
          continue;
        }

        let worldX = 0;
        let worldY = 0;
        if (contact.getManifold().pointCount > 0) {
          contact.getWorldManifold(this._scratchManifold);
          const pt = this._scratchManifold.points[0];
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

        const slot = this._pendingImpacts[this._pendingImpactCount];
        slot.weaponBody = weaponBody;
        slot.targetBody = targetIsA ? fixtureA.getBody() : fixtureB.getBody();
        slot.targetFighterId = targetFighter.fighterId;
        slot.attackerFighterId = attacker.fighterId;
        slot.worldX = worldX;
        slot.worldY = worldY;
        slot.isSweep = true;
        this._pendingImpactCount += 1;
      }
    }
  }

  private resolvePendingImpacts(): void {
    for (let i = 0; i < this._pendingImpactCount; i++) {
      const pending = this._pendingImpacts[i];
      const weaponBody = pending.weaponBody;
      const targetBody = pending.targetBody;
      if (weaponBody === null || targetBody === null) {
        continue;
      }

      const attackerFighter =
        this.findFighterById(pending.attackerFighterId) ?? this.player;
      const attackerTorsoPos = attackerFighter.bodies.torso.getPosition();

      const targetFighter = this.findFighterById(pending.targetFighterId);
      if (
        targetFighter === null ||
        targetFighter.dead ||
        targetFighter.hitCooldownSec > 0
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

      // A sweep hit starts from an already-touching overlap, so it may connect
      // below the normal impact speed. It still deals chip damage.
      if (relSpeed < MIN_WEAPON_IMPACT_SPEED && !pending.isSweep) {
        continue;
      }

      const targetTorsoPos = targetFighter.bodies.torso.getPosition();
      let dirX = targetTorsoPos.x - attackerTorsoPos.x;
      let dirY = targetTorsoPos.y - attackerTorsoPos.y + 0.35;

      // Blend weapon velocity direction for authentic swing angle knockback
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

      const speedScale = clamp(relSpeed / 3.5, 1.0, 2.8);
      const impulseMag =
        WEAPON_KNOCKBACK_IMPULSE * speedScale * this.activeWeaponKnockbackMult;
      const speedCrit =
        relSpeed >= CRIT_IMPACT_SPEED_MPS ||
        (this.activeWeaponId === 'war_hammer' &&
          relSpeed >= CRIT_WAR_HAMMER_SPEED_MPS);
      const bonusCrit =
        !speedCrit &&
        this._modifiers.bonusCritChance > 0 &&
        this.nextRand() < this._modifiers.bonusCritChance;
      const isCrit = speedCrit || bonusCrit;
      let damage = 0;
      const isChipSweep =
        pending.isSweep && relSpeed < MIN_WEAPON_IMPACT_SPEED;
      if (this.arenaMode === 'combat') {
        if (isChipSweep) {
          damage = Math.max(
            1,
            Math.round(this.activeWeaponDamage * SWING_CONTACT_MIN_DAMAGE_MULT),
          );
        } else {
          const baseScaled = this.computeWeaponDamage(relSpeed);
          damage = isCrit
            ? Math.max(1, Math.round(baseScaled * CRIT_DAMAGE_MULTIPLIER))
            : baseScaled;
        }
      }
      const knockbackMag =
        isChipSweep && targetFighter.isPlayer
          ? impulseMag * SWING_CONTACT_KNOCKBACK_MULT
          : impulseMag;

      const wasDead = targetFighter.dead;
      if (targetFighter.isPlayer) {
        if (this._pvpEnabled) {
          this.damagePlayerFighter(
            targetFighter,
            damage,
            dirX * knockbackMag,
            dirY * knockbackMag,
            PVP_HIT_INVULN_SEC,
          );
        }
      } else {
        this.applyDamageToEnemy(
          targetFighter,
          damage,
          dirX * knockbackMag,
          dirY * knockbackMag,
          pending.worldX,
          pending.worldY,
          targetBody,
          isCrit,
        );
      }
      const killedTarget = !wasDead && targetFighter.dead;

      if (
        this.arenaMode === 'combat' &&
        isCrit &&
        !wasDead &&
        damage > 0 &&
        !attackerFighter.dead &&
        this._modifiers.critLifestealRatio > 0
      ) {
        const lsStack = clamp(
          Math.round(this._modifiers.critLifestealRatio / 0.15),
          1,
          3,
        );
        const minHeal = CRIT_LIFESTEAL_MIN_HEAL_BY_STACK[lsStack];
        const rawHeal = Math.max(
          minHeal,
          Math.round(damage * this._modifiers.critLifestealRatio),
        );
        const prevHp = attackerFighter.hp;
        attackerFighter.hp = Math.min(
          attackerFighter.maxHp,
          prevHp + rawHeal,
        );
        const actualHeal = attackerFighter.hp - prevHp;
        if (actualHeal > 0) {
          const pPos = attackerFighter.bodies.torso.getPosition();
          this.pushSpecialEvent(
            'lifesteal_heal',
            pPos.x,
            pPos.y,
            0.5,
            actualHeal,
            attackerFighter.fighterId,
          );
        }
      }

      if (
        this.arenaMode === 'combat' &&
        this._modifiers.chainLightningTargets > 0 &&
        this._modifiers.chainLightningDamage > 0
      ) {
        const maxTargets = Math.min(
          this._modifiers.chainLightningTargets,
          this._lightningVisitedIds.length,
        );
        const arcDamage = this._modifiers.chainLightningDamage;
        const arcRangeSq =
          this._modifiers.chainLightningRangeM *
          this._modifiers.chainLightningRangeM;
        let visitedCount = 0;
        let prevX = targetTorsoPos.x;
        let prevY = targetTorsoPos.y;

        for (let stepIdx = 0; stepIdx < maxTargets; stepIdx++) {
          let bestEnemy: RagdollFighter | null = null;
          let bestDistSq = arcRangeSq;

          for (let eIdx = 0; eIdx < this._dummies.length; eIdx++) {
            const candidate = this._dummies[eIdx];
            if (
              candidate.dead ||
              candidate.fighterId === targetFighter.fighterId
            ) {
              continue;
            }
            let alreadyHit = false;
            for (let v = 0; v < visitedCount; v++) {
              if (this._lightningVisitedIds[v] === candidate.fighterId) {
                alreadyHit = true;
                break;
              }
            }
            if (alreadyHit) {
              continue;
            }
            const cPos = candidate.bodies.torso.getPosition();
            const ldx = cPos.x - prevX;
            const ldy = cPos.y - prevY;
            const dSq = ldx * ldx + ldy * ldy;
            if (dSq <= bestDistSq) {
              bestDistSq = dSq;
              bestEnemy = candidate;
            }
          }

          if (bestEnemy === null) {
            break;
          }

          this._lightningVisitedIds[visitedCount] = bestEnemy.fighterId;
          visitedCount += 1;

          const bPos = bestEnemy.bodies.torso.getPosition();
          const bdx = bPos.x - prevX;
          const bdy = bPos.y - prevY;
          const bLen = Math.hypot(bdx, bdy);
          const lDirX = bLen > 0.0001 ? bdx / bLen : 1;
          this.applyDamageToEnemy(
            bestEnemy,
            arcDamage,
            lDirX * 2.5,
            1.5,
            bPos.x,
            bPos.y,
          );
          this.pushLightningArc(prevX, prevY, bPos.x, bPos.y);
          prevX = bPos.x;
          prevY = bPos.y;
        }
      }

      targetFighter.hitCooldownSec = this.activeWeaponHitCooldownSec;

      const outIdx = this._stepOutput.impactCount;
      if (outIdx < MAX_IMPACT_EVENTS_PER_STEP) {
        const outImpact = this._impacts[outIdx];
        outImpact.worldX = pending.worldX;
        outImpact.worldY = pending.worldY;
        outImpact.intensity = clamp(relSpeed / 10, 0.4, 2.0);
        outImpact.targetFighterId = targetFighter.fighterId;
        outImpact.damage = damage;
        outImpact.isCrit = isCrit;
        outImpact.relSpeed = relSpeed;
        outImpact.killedTarget = killedTarget;
        this._stepOutput.impactCount = outIdx + 1;
      }

      const hitStopMs = isCrit
        ? CRIT_HIT_STOP_DURATION_MS
        : HIT_STOP_DURATION_MS;
      this._stepOutput.hitStopTriggeredMs = Math.max(
        this._stepOutput.hitStopTriggeredMs,
        hitStopMs,
      );
    }

    this._pendingImpactCount = 0;

    // Resolve deferred barrel impacts strictly outside world.step()
    for (let i = 0; i < this._pendingBarrelHitCount; i++) {
      const hit = this._pendingBarrelHits[i];
      if (hit.impactSpeed >= BARREL_TRIGGER_IMPACT_SPEED) {
        this.detonateBarrel(hit.barrelId, hit.triggeredByPlayer);
      }
    }
    this._pendingBarrelHitCount = 0;
  }

  detonateBarrel(barrelId: string, triggeredByPlayer = true): boolean {
    let barrel: BarrelState | null = null;
    for (let i = 0; i < this._barrels.length; i++) {
      if (this._barrels[i].id === barrelId) {
        barrel = this._barrels[i];
        break;
      }
    }
    if (barrel === null || barrel.exploded) {
      return false;
    }

    barrel.exploded = true;
    barrel.body.setActive(false);

    // Radial AoE damage and knockback to living enemies within blast radius
    for (let i = 0; i < this._dummies.length; i++) {
      const enemy = this._dummies[i];
      if (enemy.dead) {
        continue;
      }
      const pos = enemy.bodies.torso.getPosition();
      const dx = pos.x - barrel.x;
      const dy = pos.y - barrel.y;
      const dist = Math.hypot(dx, dy);
      if (dist > BARREL_BLAST_RADIUS_M) {
        continue;
      }

      let dirX = dx;
      let dirY = dy + 0.45;
      const len = Math.hypot(dirX, dirY);
      if (len > 0.0001) {
        dirX /= len;
        dirY /= len;
      } else {
        dirX = 0;
        dirY = 1;
      }

      const falloff = Math.max(0.5, 1 - 0.5 * (dist / BARREL_BLAST_RADIUS_M));
      const impulseMag = BARREL_BLAST_IMPULSE * falloff;

      this.applyDamageToEnemy(
        enemy,
        BARREL_BLAST_DAMAGE,
        dirX * impulseMag,
        dirY * impulseMag,
        pos.x,
        pos.y,
      );
    }

    // Mild outward push on players without self-damage on player-triggered blasts
    for (let pIdx = 0; pIdx < this.players.length; pIdx++) {
      const pushedPlayer = this.players[pIdx];
      if (pushedPlayer.dead) {
        continue;
      }
      const pPos = pushedPlayer.bodies.torso.getPosition();
      const dx = pPos.x - barrel.x;
      const dy = pPos.y - barrel.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= BARREL_BLAST_RADIUS_M) {
        let dirX = dx;
        let dirY = dy + 0.4;
        const len = Math.hypot(dirX, dirY);
        if (len > 0.0001) {
          dirX /= len;
          dirY /= len;
        } else {
          dirX = 0;
          dirY = 1;
        }
        const pushScale = triggeredByPlayer ? 0.35 : 0.4;
        const pushMag = BARREL_BLAST_IMPULSE * pushScale;
        pushedPlayer.bodies.torso.applyLinearImpulse(
          this._scratchVecB.set(dirX * pushMag, dirY * pushMag),
          pushedPlayer.bodies.torso.getWorldCenter(),
          true,
        );
      }
    }

    // Chain-detonate nearby unexploded barrels
    for (let i = 0; i < this._barrels.length; i++) {
      const other = this._barrels[i];
      if (!other.exploded) {
        const d = Math.hypot(other.x - barrel.x, other.y - barrel.y);
        if (d <= BARREL_BLAST_RADIUS_M) {
          this.detonateBarrel(other.id, triggeredByPlayer);
        }
      }
    }

    this._stepOutput.hitStopTriggeredMs = Math.max(
      this._stepOutput.hitStopTriggeredMs,
      BARREL_HIT_STOP_MS,
    );
    this.pushHazardEvent(
      'barrel_explode',
      barrel.x,
      barrel.y,
      1.5,
      0,
      barrel.id,
    );
    return true;
  }

  triggerShockwave(
    originX: number,
    originY: number,
    radiusM: number,
    damage: number,
    impulse: number,
  ): number {
    let hitCount = 0;

    for (let i = 0; i < this._dummies.length; i++) {
      const enemy = this._dummies[i];
      if (enemy.dead) {
        continue;
      }
      const pos = enemy.bodies.torso.getPosition();
      const dx = pos.x - originX;
      const dy = pos.y - originY;
      const dist = Math.hypot(dx, dy);
      if (dist > radiusM) {
        continue;
      }

      let dirX = dx;
      let dirY = dy + 0.4;
      const len = Math.hypot(dirX, dirY);
      if (len > 0.0001) {
        dirX /= len;
        dirY /= len;
      } else {
        dirX = 1;
        dirY = 0.4;
        const n = Math.hypot(dirX, dirY);
        dirX /= n;
        dirY /= n;
      }

      this.applyDamageToEnemy(
        enemy,
        damage,
        dirX * impulse,
        dirY * impulse,
        pos.x,
        pos.y,
      );
      hitCount += 1;
    }

    for (let i = 0; i < this._barrels.length; i++) {
      const b = this._barrels[i];
      if (!b.exploded && Math.hypot(b.x - originX, b.y - originY) <= radiusM) {
        this.detonateBarrel(b.id, true);
      }
    }

    this._stepOutput.hitStopTriggeredMs = Math.max(
      this._stepOutput.hitStopTriggeredMs,
      SHOCKWAVE_BOMB_HIT_STOP_MS,
    );
    this.pushHazardEvent(
      'shockwave_blast',
      originX,
      originY,
      1.4,
      this.player.fighterId,
      'shockwave',
    );

    return hitCount;
  }

  private launchFighterOnBouncePad(
    fighter: RagdollFighter,
    hazardId: string,
  ): void {
    const vy = BOUNCE_PAD_LAUNCH_VY_MPS;
    for (let i = 0; i < RAGDOLL_PART_NAMES.length; i++) {
      const body = fighter.bodies[RAGDOLL_PART_NAMES[i]];
      const vel = body.getLinearVelocity();
      body.setLinearVelocity(this._scratchVecA.set(vel.x, vy));
    }
    if (fighter.weaponBody !== null) {
      const wVel = fighter.weaponBody.getLinearVelocity();
      fighter.weaponBody.setLinearVelocity(this._scratchVecA.set(wVel.x, vy));
    }
    fighter.bounceCooldownSec = BOUNCE_PAD_COOLDOWN_SEC;
    fighter.jumpCooldownSec = Math.max(
      fighter.jumpCooldownSec,
      BOUNCE_PAD_COOLDOWN_SEC,
    );
    fighter.grounded = false;
    if (fighter.isPlayer) {
      fighter.airJumpsRemaining = this._modifiers.extraJumps;
    }

    let padX = BOUNCE_PAD_DEFS[0].centerX;
    let padY = BOUNCE_PAD_DEFS[0].centerY + 0.18;
    for (let i = 0; i < BOUNCE_PAD_DEFS.length; i++) {
      if (BOUNCE_PAD_DEFS[i].id === hazardId) {
        padX = BOUNCE_PAD_DEFS[i].centerX;
        padY = BOUNCE_PAD_DEFS[i].centerY + 0.18;
        break;
      }
    }

    this.pushHazardEvent(
      'bounce',
      padX,
      padY,
      1.0,
      fighter.fighterId,
      hazardId,
    );
  }

  private killFighterBySpikePit(
    fighter: RagdollFighter,
    worldX: number,
    worldY: number,
  ): boolean {
    if (fighter.dead) {
      return false;
    }
    if (fighter.isPlayer) {
      if (this._stressImmortal) {
        fighter.hp = Math.max(1, fighter.hp);
        for (let i = 0; i < RAGDOLL_PART_NAMES.length; i++) {
          const body = fighter.bodies[RAGDOLL_PART_NAMES[i]];
          const vel = body.getLinearVelocity();
          body.setLinearVelocity(
            this._scratchVecA.set(vel.x, BOUNCE_PAD_LAUNCH_VY_MPS),
          );
        }
        if (fighter.weaponBody !== null) {
          const wVel = fighter.weaponBody.getLinearVelocity();
          fighter.weaponBody.setLinearVelocity(
            this._scratchVecA.set(wVel.x, BOUNCE_PAD_LAUNCH_VY_MPS),
          );
        }
        fighter.grounded = false;
        if (fighter.bounceCooldownSec <= 0) {
          fighter.bounceCooldownSec = BOUNCE_PAD_COOLDOWN_SEC;
          this.pushHazardEvent(
            'bounce',
            worldX,
            worldY,
            1.0,
            fighter.fighterId,
            'center',
          );
        }
        return false;
      }
      if (this.tryTriggerPlayerRevive(fighter, true)) {
        return true;
      }
      fighter.hp = 0;
      fighter.dead = true;
      fighter.invulnTimerSec = 0;
      this.disableFighterMotors(fighter);
    } else {
      this.markEnemyDead(fighter);
    }
    this.pushHazardEvent(
      'spike_kill',
      worldX,
      worldY,
      1.2,
      fighter.fighterId,
      'center',
    );
    return false;
  }

  private resolvePendingHazards(): void {
    if (this.arenaMode !== 'combat') {
      this._pendingBounceCount = 0;
      this._pendingSpikeKillCount = 0;
      return;
    }

    // 1. Bounce pads from contact sensor events
    for (let i = 0; i < this._pendingBounceCount; i++) {
      const bc = this._pendingBounceContacts[i];
      const f = this.findFighterById(bc.fighterId);
      if (f !== null && !f.dead && f.bounceCooldownSec <= 0) {
        this.launchFighterOnBouncePad(f, bc.hazardId);
      }
    }
    this._pendingBounceCount = 0;

    // Bounce pad overlap fallback for legs
    for (let i = 0; i < this._fighters.length; i++) {
      const f = this._fighters[i];
      if (f.dead || f.bounceCooldownSec > 0) {
        continue;
      }
      const leftPos = f.bodies.leftLeg.getPosition();
      const rightPos = f.bodies.rightLeg.getPosition();
      const legHalfH = LEG_HEIGHT_M * 0.5 * f.scale;
      const leftBottom = leftPos.y - legHalfH;
      const rightBottom = rightPos.y - legHalfH;

      for (let pIdx = 0; pIdx < BOUNCE_PAD_DEFS.length; pIdx++) {
        const pad = BOUNCE_PAD_DEFS[pIdx];
        const minX = pad.centerX - pad.width * 0.5;
        const maxX = pad.centerX + pad.width * 0.5;
        const leftOn =
          leftPos.x >= minX &&
          leftPos.x <= maxX &&
          leftBottom >= 1.0 &&
          leftBottom <= 1.45;
        const rightOn =
          rightPos.x >= minX &&
          rightPos.x <= maxX &&
          rightBottom >= 1.0 &&
          rightBottom <= 1.45;
        if (leftOn || rightOn) {
          this.launchFighterOnBouncePad(f, pad.id);
          break;
        }
      }
    }

    // 2. Spike pit kills from sensor contact events (only when torso isn't clearing overhead)
    // Track the player that already fell this step so the fallback loop below does not
    // double-kill (and skip) the second local player.
    let skipPlayerSpikeFighterId = -1;
    for (let i = 0; i < this._pendingSpikeKillCount; i++) {
      const sk = this._pendingSpikeKills[i];
      const f = this.findFighterById(sk.fighterId);
      if (f !== null && !f.dead) {
        if (f.isPlayer && f.fighterId === skipPlayerSpikeFighterId) {
          continue;
        }
        const torsoPos = f.bodies.torso.getPosition();
        if (torsoPos.y <= ARENA_FLOOR_Y_M + 1.35 * f.scale) {
          if (this.killFighterBySpikePit(f, torsoPos.x, torsoPos.y)) {
            skipPlayerSpikeFighterId = f.fighterId;
          }
        }
      }
    }
    this._pendingSpikeKillCount = 0;

    // Spike pit position fallback inside [13.25, 16.75]
    const spikeMinX = SPIKE_PIT_DEF.centerX - SPIKE_PIT_DEF.width * 0.5 + 0.05;
    const spikeMaxX = SPIKE_PIT_DEF.centerX + SPIKE_PIT_DEF.width * 0.5 - 0.05;
    for (let i = 0; i < this._fighters.length; i++) {
      const f = this._fighters[i];
      if (f.dead) {
        continue;
      }
      if (f.isPlayer && f.fighterId === skipPlayerSpikeFighterId) {
        continue;
      }
      const torsoPos = f.bodies.torso.getPosition();
      if (
        torsoPos.x >= spikeMinX &&
        torsoPos.x <= spikeMaxX &&
        torsoPos.y <= ARENA_FLOOR_Y_M + 1.35 * f.scale
      ) {
        this.killFighterBySpikePit(f, torsoPos.x, torsoPos.y);
      }
    }
  }

  private destroyDeadFighters(): void {
    if (this._pendingDestroyCount <= 0) {
      return;
    }

    for (let i = 0; i < this._pendingDestroyCount; i++) {
      const fighterId = this._pendingDestroyIds[i];
      let target: RagdollFighter | null = null;

      // Remove from _fighters in-place (shift + pop, zero array allocation)
      for (let fIdx = 0; fIdx < this._fighters.length; fIdx++) {
        if (this._fighters[fIdx].fighterId === fighterId) {
          target = this._fighters[fIdx];
          for (let j = fIdx; j < this._fighters.length - 1; j++) {
            this._fighters[j] = this._fighters[j + 1];
          }
          this._fighters.pop();
          break;
        }
      }

      // Remove from _dummies in-place (shift + pop, zero array allocation)
      for (let dIdx = 0; dIdx < this._dummies.length; dIdx++) {
        if (this._dummies[dIdx].fighterId === fighterId) {
          for (let j = dIdx; j < this._dummies.length - 1; j++) {
            this._dummies[j] = this._dummies[j + 1];
          }
          this._dummies.pop();
          break;
        }
      }

      if (target !== null) {
        const freezeIdx = this._stepOutput.corpseFreezeCount;
        if (freezeIdx < MAX_ACTIVE_RAGDOLLS) {
          const snap = this._corpseFreezes[freezeIdx];
          const b = target.bodies;
          const torsoPos = b.torso.getPosition();
          const headPos = b.head.getPosition();
          const leftArmPos = b.leftArm.getPosition();
          const rightArmPos = b.rightArm.getPosition();
          const leftLegPos = b.leftLeg.getPosition();
          const rightLegPos = b.rightLeg.getPosition();

          snap.fighterId = target.fighterId;
          snap.archetype = target.archetype;
          snap.scale = target.scale;
          snap.torsoX = torsoPos.x;
          snap.torsoY = torsoPos.y;
          snap.torsoAngle = b.torso.getAngle();
          snap.headX = headPos.x;
          snap.headY = headPos.y;
          snap.headAngle = b.head.getAngle();
          snap.leftArmX = leftArmPos.x;
          snap.leftArmY = leftArmPos.y;
          snap.leftArmAngle = b.leftArm.getAngle();
          snap.rightArmX = rightArmPos.x;
          snap.rightArmY = rightArmPos.y;
          snap.rightArmAngle = b.rightArm.getAngle();
          snap.leftLegX = leftLegPos.x;
          snap.leftLegY = leftLegPos.y;
          snap.leftLegAngle = b.leftLeg.getAngle();
          snap.rightLegX = rightLegPos.x;
          snap.rightLegY = rightLegPos.y;
          snap.rightLegAngle = b.rightLeg.getAngle();
          this._stepOutput.corpseFreezeCount = freezeIdx + 1;
        }

        destroyRagdoll(this.world, target);
        if (this._destroyedFighterCount < MAX_ACTIVE_RAGDOLLS) {
          this._destroyedFighterIds[this._destroyedFighterCount] = fighterId;
          this._destroyedFighterCount += 1;
        }
      }
    }

    this._pendingDestroyCount = 0;
  }

  private containBody(body: planck.Body, inset: number): void {
    const vel = body.getLinearVelocity();
    let vx = vel.x;
    let vy = vel.y;

    const speedSq = vx * vx + vy * vy;
    const maxSpeedSq = MAX_BODY_SPEED_MPS * MAX_BODY_SPEED_MPS;
    if (speedSq > maxSpeedSq) {
      const scale = MAX_BODY_SPEED_MPS / Math.sqrt(speedSq);
      vx *= scale;
      vy *= scale;
      body.setLinearVelocity(this._scratchVecA.set(vx, vy));
    }

    const pos = body.getPosition();
    const minX = ARENA_LEFT_WALL_X_M + inset;
    const maxX = ARENA_RIGHT_WALL_X_M - inset;
    const minY = ARENA_FLOOR_Y_M + inset;
    const maxY = ARENA_CEILING_Y_M - inset;

    let clampedX = pos.x;
    let clampedY = pos.y;
    let clamped = false;

    if (clampedX < minX) {
      clampedX = minX;
      if (vx < 0) vx = 0;
      clamped = true;
    } else if (clampedX > maxX) {
      clampedX = maxX;
      if (vx > 0) vx = 0;
      clamped = true;
    }

    if (clampedY < minY) {
      clampedY = minY;
      if (vy < 0) vy = 0;
      clamped = true;
    } else if (clampedY > maxY) {
      clampedY = maxY;
      if (vy > 0) vy = 0;
      clamped = true;
    }

    if (clamped) {
      const prevAngle = body.getAngle();
      body.setTransform(
        this._scratchVecA.set(clampedX, clampedY),
        prevAngle,
      );
      const sweep = (body as unknown as PlanckBodySweep).m_sweep;
      if (sweep !== undefined) {
        sweep.a = prevAngle;
        sweep.a0 = prevAngle;
      }
      body.setLinearVelocity(this._scratchVecB.set(vx, vy));
    }
  }

  private enforceBoundaryContainment(): void {
    for (let i = 0; i < this._fighters.length; i++) {
      const f = this._fighters[i];
      if (f.destroyed) {
        continue;
      }
      const b = f.bodies;
      const s = f.scale;
      this.containBody(b.head, 0.28 * s);
      this.containBody(b.torso, 0.28 * s);
      this.containBody(b.leftArm, 0.14 * s);
      this.containBody(b.rightArm, 0.14 * s);
      this.containBody(b.leftLeg, 0.14 * s);
      this.containBody(b.rightLeg, 0.14 * s);
      if (f.weaponBody !== null) {
        this.containBody(f.weaponBody, 0.08);
      }
    }
  }

  resetCombatRun(): void {
    this._stressImmortal = false;
    resetUpgradeModifiersInPlace(this._modifiers);
    this._kineticShieldReady = false;
    this._kineticShieldTimerSec = 0;
    this._reviveUsedThisRun = false;
    this._hpRegenAccum = 0;
    this._inExplosiveKillBlast = false;
    this._pendingSlashSwing = false;
    this._projMinX = -DEFAULT_PROJECTILE_BOUND_PAD_M;
    this._projMaxX = ARENA_WIDTH_M + DEFAULT_PROJECTILE_BOUND_PAD_M;
    this._projMinY = -DEFAULT_PROJECTILE_BOUND_PAD_M;
    this._projMaxY = ARENA_HEIGHT_M + DEFAULT_PROJECTILE_BOUND_PAD_M;
    this._projectilePool.releaseAll();

    this._pendingImpactCount = 0;
    this._pendingBarrelHitCount = 0;
    this._pendingBounceCount = 0;
    this._pendingSpikeKillCount = 0;
    this._pendingDestroyCount = 0;
    this._destroyedFighterCount = 0;
    for (let i = 0; i < MAX_ACTIVE_RAGDOLLS; i++) {
      this._destroyedFighterIds[i] = 0;
    }
    this._stepOutput.hitStopTriggeredMs = 0;
    this._stepOutput.impactCount = 0;
    this._stepOutput.hazardEventCount = 0;
    this._stepOutput.enemiesKilledThisStep = 0;
    this._stepOutput.bossKilledThisStep = false;
    this._stepOutput.killEventCount = 0;
    this._stepOutput.damageEventCount = 0;
    this._stepOutput.corpseFreezeCount = 0;
    this._stepOutput.swingTriggeredThisStep = false;
    this._stepOutput.lightningArcCount = 0;
    this._stepOutput.specialEventCount = 0;

    for (let i = 0; i < this._dummies.length; i++) {
      destroyRagdoll(this.world, this._dummies[i]);
    }
    this._dummies.length = 0;
    this._fighters.length = 0;
    for (let i = 0; i < this.players.length; i++) {
      this._fighters.push(this.players[i]);
    }
    this.nextFighterId = this.players.length + 1;
    this.lastSpawnedFighter = null;

    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[i];
      const startMaxHp = this.resolvePlayerMaxHp();
      p.maxHp = startMaxHp;
      p.hp = startMaxHp;
      this.resetFighterToSpawn(p);
    }
    this.syncWeaponStatsAndBody(true);
    this.respawnBarrels();
  }

  /** Week 6 co-op: bring downed teammates back after a cleared wave. */
  reviveDownedPlayers(hpFraction: number): void {
    const fraction = clamp(hpFraction, 0.01, 1);
    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[i];
      if (!p.dead) {
        continue;
      }
      this.resetFighterToSpawn(p);
      p.hp = Math.max(1, Math.round(p.maxHp * fraction));
      p.invulnTimerSec = REVIVE_INVULN_DURATION_SEC;
    }
  }

  /** Week 6 versus: reset both duelists onto their spawn marks. */
  resetPlayersForDuel(): void {
    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[i];
      this.resetFighterToSpawn(p);
    }
    this._projectilePool.releaseAll();
    this._pendingImpactCount = 0;
    this._pendingBarrelHitCount = 0;
    this._pendingBounceCount = 0;
    this._pendingSpikeKillCount = 0;
  }

  resetArena(): void {
    if (this.arenaMode === 'combat') {
      this.resetCombatRun();
      return;
    }

    this._stressImmortal = false;
    this._pendingSlashSwing = false;
    this._projectilePool.releaseAll();
    this._pendingImpactCount = 0;
    this._pendingBarrelHitCount = 0;
    this._pendingBounceCount = 0;
    this._pendingSpikeKillCount = 0;
    this._pendingDestroyCount = 0;
    this._destroyedFighterCount = 0;
    for (let i = 0; i < MAX_ACTIVE_RAGDOLLS; i++) {
      this._destroyedFighterIds[i] = 0;
    }
    this._stepOutput.hitStopTriggeredMs = 0;
    this._stepOutput.impactCount = 0;
    this._stepOutput.hazardEventCount = 0;
    this._stepOutput.enemiesKilledThisStep = 0;
    this._stepOutput.bossKilledThisStep = false;
    this._stepOutput.killEventCount = 0;
    this._stepOutput.damageEventCount = 0;
    this._stepOutput.corpseFreezeCount = 0;
    this._stepOutput.swingTriggeredThisStep = false;
    this._stepOutput.lightningArcCount = 0;
    this._stepOutput.specialEventCount = 0;

    for (let i = 0; i < this._fighters.length; i++) {
      this.resetFighterToSpawn(this._fighters[i]);
    }
  }

  private resetFighterToSpawn(f: RagdollFighter): void {
    const sx = f.spawnX;
    const sy = f.spawnY;
    const s = f.scale;

    this.resetBody(f.bodies.torso, sx, sy);
    this.resetBody(f.bodies.head, sx, sy + 0.84 * s);
    this.resetBody(f.bodies.leftArm, sx - 0.36 * s, sy);
    this.resetBody(f.bodies.rightArm, sx + 0.36 * s, sy);
    this.resetBody(f.bodies.leftLeg, sx - 0.18 * s, sy - 0.86 * s);
    this.resetBody(f.bodies.rightLeg, sx + 0.18 * s, sy - 0.86 * s);
    if (f.weaponBody !== null) {
      const weaponOffsetY =
        f.isPlayer &&
        (this.activeWeaponId !== 'knight_sword' ||
          Math.abs(this._modifiers.weaponScaleMult - 1) > 1e-5)
          ? -(0.32 * s + this.activeWeaponReachM * 0.42)
          : -0.8 * s;
      this.resetBody(f.weaponBody, sx + 0.36 * s, sy + weaponOffsetY);
    }

    const isBoss =
      f.archetype !== null && ENEMY_ARCHETYPES[f.archetype].isBoss;
    f.hp = f.maxHp;
    f.dead = false;
    f.deathTimerSec = 0;
    f.invulnTimerSec = 0;
    f.attackCooldownSec = 0;
    f.bounceCooldownSec = 0;
    f.hopTimerSec = 0;
    f.diveTimerSec = 0;
    f.cheatStiffnessTimerSec = 0;
    f.hitCooldownSec = 0;
    f.jumpCooldownSec = 0;
    f.grounded = false;
    f.knockCount = 0;
    f.walkPhase = 0;
    f.swingBoostTimerSec = 0;
    f.swingContactTimerSec = 0;
    f.swingDir = 1;
    f.smoothedAimAngleRad = 0;
    f.aimInitialized = false;
    f.stunTimerSec = 0;
    f.airJumpsRemaining = f.isPlayer ? this._modifiers.extraJumps : 0;
    f.bossActionState = 'idle';
    f.bossActionKind = 'none';
    f.bossActionTimerSec = 0;
    f.bossCooldownSec = isBoss ? BOSS_INITIAL_COOLDOWN_SEC : 0;
    f.bossAttackCursor = 0;
    f.bossChargeDir = 1;
    f.platformDropDir = 0;
    f.aiStuckTimerSec = 0;
    f.aiStuckAnchorX = sx;
    f.aiStuckAnchorY = sy;
  }

  private resetBody(body: planck.Body, x: number, y: number): void {
    body.setTransform(this._scratchVecA.set(x, y), 0);
    body.setLinearVelocity(this._scratchVecB.set(0, 0));
    body.setAngularVelocity(0);
    body.setAwake(true);
  }

  getBodySnapshotCount(): number {
    return this.world.getBodyCount();
  }
}
