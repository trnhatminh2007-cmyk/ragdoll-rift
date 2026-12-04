import * as planck from 'planck';
import {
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
  CRIT_WAR_HAMMER_SPEED_MPS,
  DEFAULT_DUMMY_COUNT,
  DUMMY_SPAWN_XS_M,
  DUMMY_SPAWN_Y_M,
  ENEMY_ARCHETYPES,
  type EnemyArchetypeId,
  EXPLOSIVE_BARREL_DEFS,
  GRAVITY_Y,
  GROUND_CONTACT_MIN_NORMAL_Y,
  HIP_LIMIT_RAD,
  HIT_COOLDOWN_SEC,
  HIT_STOP_DURATION_MS,
  JUMP_COOLDOWN_SEC,
  LEFT_ARM_MOTOR_TORQUE,
  LEG_HEIGHT_M,
  MAX_ACTIVE_RAGDOLLS,
  MAX_BODY_SPEED_MPS,
  MAX_IMPACT_EVENTS_PER_STEP,
  MIN_WEAPON_IMPACT_SPEED,
  NECK_MOTOR_TORQUE,
  OUTER_WALL_EXTENT_M,
  PLAYER_INVULN_DURATION_SEC,
  PLAYER_JUMP_IMPULSE,
  PLAYER_MAX_HP,
  PLAYER_MOVE_IMPULSE,
  PLAYER_MOVE_SPEED_MPS,
  PLAYER_SPAWN_X_M,
  PLAYER_SPAWN_Y_M,
  RIGHT_ARM_AIM_TORQUE,
  RIGHT_ARM_IDLE_TORQUE,
  SHOCKWAVE_BOMB_HIT_STOP_MS,
  SPIKE_PIT_DEF,
  STRESS_DUMMY_SPAWNS,
  WEAPON_HEIGHT_M,
  WEAPON_KNOCKBACK_IMPULSE,
  WEAPON_MAX_MOTOR_SPEED,
  WEAPON_PD_KD,
  WEAPON_PD_KP,
  type WeaponId,
} from '../config/constants';
import type {
  BossInfoSnapshot,
  PositionSnapshot,
  WaveWorldPort,
} from '../gameplay/WaveTypes';
import type { WeaponDefinition } from '../gameplay/WeaponSystem';
import { createEmptyInputState, InputState } from './InputManager';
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
}

export interface PhysicsWorldOptions {
  mode?: ArenaMode;
  dummyCount?: number;
  continuousCollision?: boolean;
}

interface PendingImpact {
  weaponBody: planck.Body | null;
  targetBody: planck.Body | null;
  targetFighterId: number;
  worldX: number;
  worldY: number;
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
const MAX_PENDING_BARREL_HITS = 8;
const MAX_PENDING_BOUNCE_CONTACTS = 16;
const MAX_PENDING_SPIKE_KILLS = 16;
const BASE_AI_MOVE_IMPULSE = 1.45;
const DRAGON_DIVE_DURATION_SEC = 0.85;
const DAMAGE_SPEED_RANGE_MPS = 10.0;

function normalizeAngle(angleRad: number): number {
  return Math.atan2(Math.sin(angleRad), Math.cos(angleRad));
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export class PhysicsWorld implements WaveWorldPort {
  readonly world: planck.World;
  readonly player: RagdollFighter;
  readonly maxActiveRagdolls = MAX_ACTIVE_RAGDOLLS;
  readonly isStressMode: boolean;
  readonly arenaMode: ArenaMode;

  private readonly _dummies: RagdollFighter[] = [];
  private readonly _fighters: RagdollFighter[] = [];
  private readonly _barrels: BarrelState[] = [];
  readonly dummies: readonly RagdollFighter[] = this._dummies;
  readonly allFighters: readonly RagdollFighter[] = this._fighters;
  readonly barrels: readonly BarrelState[] = this._barrels;
  private nextFighterId = 2;
  private lastSpawnedFighter: RagdollFighter | null = null;

  private activeWeaponId: WeaponId = 'knight_sword';
  private activeWeaponReachM = WEAPON_HEIGHT_M;
  private activeWeaponDamage = 12;
  private activeWeaponKnockbackMult = 1.0;
  private activeWeaponSwingSpeedMult = 1.0;
  private activeWeaponHitCooldownSec = HIT_COOLDOWN_SEC;

  private readonly _input: InputState = createEmptyInputState();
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
      slot.weaponBody = weaponBody;
      slot.targetBody = targetBody;
      slot.targetFighterId = targetFighterId;
      slot.worldX = worldX;
      slot.worldY = worldY;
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
      slot.triggeredByPlayer = otherTag.fighterId === this.player.fighterId;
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
    this.isStressMode = options.continuousCollision === true;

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
        worldX: 0,
        worldY: 0,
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

    const defaultDummyCount =
      this.arenaMode === 'combat' ? 0 : DEFAULT_DUMMY_COUNT;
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

  isPlayerDead(): boolean {
    return this.player.dead || this.player.hp <= 0;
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
    if (this.player.dead || fraction <= 0) {
      return 0;
    }
    const prev = this.player.hp;
    const healAmount = Math.round(this.player.maxHp * fraction);
    this.player.hp = Math.min(this.player.maxHp, prev + healAmount);
    return this.player.hp - prev;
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

  equipWeapon(def: WeaponDefinition): void {
    reconfigureFighterWeapon(
      this.world,
      this.player,
      def.reachM,
      def.widthM,
      def.massKg,
    );
    this.activeWeaponId = def.id;
    this.activeWeaponReachM = def.reachM;
    this.activeWeaponDamage = def.damage;
    this.activeWeaponKnockbackMult = def.knockbackMultiplier;
    this.activeWeaponSwingSpeedMult = def.swingSpeedMultiplier;
    this.activeWeaponHitCooldownSec = def.hitCooldownSec;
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

      this.updateGrounded(fighter);

      if (fighter.isPlayer) {
        this.updatePlayerControls(fighter, dtSec);
      } else if (this.arenaMode === 'combat' && fighter.archetype !== null) {
        this.updateEnemyAI(fighter, dtSec);
      } else if (this.isStressMode) {
        this.updateStressDummyMovement(fighter, dtSec);
      } else {
        this.updateBalance(fighter, 0);
      }
    }

    // Consume one-shot input flags after applying to player
    this._input.jumpPressed = false;
    this._input.swingTriggered = false;

    this.world.step(dtSec, velocityIterations, positionIterations);

    this.resolvePendingImpacts();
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
      return;
    }
    const leftY = fighter.bodies.leftLeg.getPosition().y;
    const rightY = fighter.bodies.rightLeg.getPosition().y;
    const floorTolerance = ARENA_FLOOR_Y_M + 0.55 * scale;
    fighter.grounded = leftY <= floorTolerance || rightY <= floorTolerance;
  }

  private updatePlayerControls(fighter: RagdollFighter, dtSec: number): void {
    const moveX = clamp(this._input.moveX, -1, 1);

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
    } else {
      fighter.walkPhase = 0;
    }

    if (
      this._input.jumpPressed &&
      fighter.grounded &&
      fighter.jumpCooldownSec <= 0
    ) {
      const torso = fighter.bodies.torso;
      torso.applyLinearImpulse(
        this._scratchVecA.set(0, PLAYER_JUMP_IMPULSE),
        torso.getWorldCenter(),
        true,
      );
      fighter.jumpCooldownSec = JUMP_COOLDOWN_SEC;
      fighter.grounded = false;
    }

    this.updateBalance(fighter, moveX);
    this.updateWeaponAim(fighter, dtSec);
  }

  private updateEnemyAI(fighter: RagdollFighter, dtSec: number): void {
    if (fighter.archetype === null) {
      this.updateBalance(fighter, 0);
      return;
    }
    if (this.player.dead) {
      if (ENEMY_ARCHETYPES[fighter.archetype].isFlying) {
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

    const cfg = ENEMY_ARCHETYPES[fighter.archetype];
    const torso = fighter.bodies.torso;
    const pos = torso.getPosition();
    const vel = torso.getLinearVelocity();
    const playerPos = this.player.bodies.torso.getPosition();
    const dx = playerPos.x - pos.x;
    const dy = playerPos.y - pos.y;
    const dist2D = Math.hypot(dx, dy);
    const dirX = dx >= 0 ? 1 : -1;
    const moveDir = Math.abs(dx) > cfg.attackRangeM * 0.55 ? dirX : 0;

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
        if (fighter.diveTimerSec >= cfg.diveIntervalSec) {
          targetY = playerPos.y + 0.35;
          if (
            fighter.diveTimerSec >=
            cfg.diveIntervalSec + DRAGON_DIVE_DURATION_SEC
          ) {
            fighter.diveTimerSec = 0;
          }
        }
      } else if (Math.abs(dx) <= 2.4 && fighter.attackCooldownSec <= 0) {
        // Swoop toward player when ready to melee strike
        targetY = playerPos.y + 0.4;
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
      // Ground enemy AI
      if (moveDir !== 0) {
        fighter.cheatStiffnessTimerSec = CHEAT_STIFFNESS_DURATION_SEC;
        fighter.walkPhase += dtSec * cfg.moveSpeedMps * 1.6;

        const targetVx = moveDir * cfg.moveSpeedMps;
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

      this.updateBalance(fighter, moveDir);
    }

    // Melee strike
    if (dist2D <= cfg.attackRangeM && fighter.attackCooldownSec <= 0) {
      torso.applyLinearImpulse(
        this._scratchVecA.set(
          dirX * 6.0 * fighter.massScale,
          dy > 0.3 ? 3.0 * fighter.massScale : 0,
        ),
        torso.getWorldCenter(),
        true,
      );
      fighter.attackCooldownSec = cfg.attackCooldownSec;
      if (this.player.invulnTimerSec <= 0) {
        this.damagePlayer(
          cfg.baseDamage,
          dirX * cfg.attackKnockbackImpulse,
          3.5,
        );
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

  private updateWeaponAim(fighter: RagdollFighter, dtSec: number): void {
    const torso = fighter.bodies.torso;
    const torsoPos = torso.getPosition();
    const torsoAngle = torso.getAngle();

    let aimAngleRad = this._input.aimAngleRad;
    if (!this._input.isTouchActive) {
      const cos = Math.cos(torsoAngle);
      const sin = Math.sin(torsoAngle);
      const shoulderWorldX =
        torsoPos.x +
        (RIGHT_SHOULDER_TORSO_LOCAL_X * cos -
          RIGHT_SHOULDER_TORSO_LOCAL_Y * sin);
      const shoulderWorldY =
        torsoPos.y +
        (RIGHT_SHOULDER_TORSO_LOCAL_X * sin +
          RIGHT_SHOULDER_TORSO_LOCAL_Y * cos);
      aimAngleRad = Math.atan2(
        this._input.pointerWorldY - shoulderWorldY,
        this._input.pointerWorldX - shoulderWorldX,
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

    if (this._input.swingTriggered) {
      if (!fighter.dead) {
        this._stepOutput.swingTriggeredThisStep = true;
      }
      fighter.swingDir =
        Math.abs(err) >= 0.08
          ? err >= 0
            ? 1
            : -1
          : relAngVel >= 0
            ? 1
            : -1;
      fighter.swingBoostTimerSec = 0.09;
      fighter.bodies.rightArm.applyAngularImpulse(
        fighter.swingDir * ARM_MASS_KG * 4.5,
        true,
      );
    }

    const isBoosted =
      this._input.aimActive ||
      this._input.swingTriggered ||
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
    const idx = this._stepOutput.killEventCount;
    if (idx < MAX_ACTIVE_RAGDOLLS) {
      const torsoPos = fighter.bodies.torso.getPosition();
      const ev = this._killEvents[idx];
      ev.fighterId = fighter.fighterId;
      ev.archetype = fighter.archetype;
      ev.isBoss = isBoss;
      ev.worldX = torsoPos.x;
      ev.worldY = torsoPos.y;
      this._stepOutput.killEventCount = idx + 1;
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

  damagePlayer(amount: number, impulseX: number, impulseY: number): boolean {
    if (this.player.dead || this.player.invulnTimerSec > 0 || amount <= 0) {
      return false;
    }
    const prevHp = this.player.hp;
    const minHp = this._stressImmortal ? 1 : 0;
    this.player.hp = Math.max(minHp, prevHp - amount);
    const appliedDamage = Math.max(0, prevHp - this.player.hp);
    this.player.invulnTimerSec = PLAYER_INVULN_DURATION_SEC;

    const torso = this.player.bodies.torso;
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
        this.player.fighterId,
      );
    }

    if (!this._stressImmortal && this.player.hp <= 0) {
      this.player.dead = true;
      this.disableFighterMotors(this.player);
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

  private resolvePendingImpacts(): void {
    const attackerTorsoPos = this.player.bodies.torso.getPosition();

    for (let i = 0; i < this._pendingImpactCount; i++) {
      const pending = this._pendingImpacts[i];
      const weaponBody = pending.weaponBody;
      const targetBody = pending.targetBody;
      if (weaponBody === null || targetBody === null) {
        continue;
      }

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

      if (relSpeed < MIN_WEAPON_IMPACT_SPEED) {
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
      const isCrit =
        relSpeed >= CRIT_IMPACT_SPEED_MPS ||
        (this.activeWeaponId === 'war_hammer' &&
          relSpeed >= CRIT_WAR_HAMMER_SPEED_MPS);
      let damage = 0;
      if (this.arenaMode === 'combat') {
        const baseScaled = this.computeWeaponDamage(relSpeed);
        damage = isCrit
          ? Math.max(1, Math.round(baseScaled * CRIT_DAMAGE_MULTIPLIER))
          : baseScaled;
      }

      const wasDead = targetFighter.dead;
      this.applyDamageToEnemy(
        targetFighter,
        damage,
        dirX * impulseMag,
        dirY * impulseMag,
        pending.worldX,
        pending.worldY,
        targetBody,
        isCrit,
      );
      const killedTarget = !wasDead && targetFighter.dead;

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

    // Mild outward push on player without self-damage on player-triggered blasts
    if (!this.player.dead) {
      const pPos = this.player.bodies.torso.getPosition();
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
        this.player.bodies.torso.applyLinearImpulse(
          this._scratchVecB.set(dirX * pushMag, dirY * pushMag),
          this.player.bodies.torso.getWorldCenter(),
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
  ): void {
    if (fighter.dead) {
      return;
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
        return;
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
    for (let i = 0; i < this._pendingSpikeKillCount; i++) {
      const sk = this._pendingSpikeKills[i];
      const f = this.findFighterById(sk.fighterId);
      if (f !== null && !f.dead) {
        const torsoPos = f.bodies.torso.getPosition();
        if (torsoPos.y <= ARENA_FLOOR_Y_M + 1.35 * f.scale) {
          this.killFighterBySpikePit(f, torsoPos.x, torsoPos.y);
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

    for (let i = 0; i < this._dummies.length; i++) {
      destroyRagdoll(this.world, this._dummies[i]);
    }
    this._dummies.length = 0;
    this._fighters.length = 0;
    this._fighters.push(this.player);
    this.nextFighterId = 2;
    this.lastSpawnedFighter = null;

    this.resetFighterToSpawn(this.player);
    this.respawnBarrels();
  }

  resetArena(): void {
    if (this.arenaMode === 'combat') {
      this.resetCombatRun();
      return;
    }

    this._stressImmortal = false;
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
        f.isPlayer && this.activeWeaponId !== 'knight_sword'
          ? -(0.32 * s + this.activeWeaponReachM * 0.42)
          : -0.8 * s;
      this.resetBody(f.weaponBody, sx + 0.36 * s, sy + weaponOffsetY);
    }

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
    f.swingDir = 1;
    f.smoothedAimAngleRad = 0;
    f.aimInitialized = false;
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
