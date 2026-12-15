import * as planck from 'planck';
import {
  ARENA_HEIGHT_M,
  ULTIMATE_BLADE_STORM_SEC,
  ULTIMATE_BLADE_STORM_TICK_SEC,
  ULTIMATE_HYPER_BEAM_DELAY_SEC,
  ULTIMATE_METEOR_DELAY_SEC,
  ULTIMATE_MAX,
  ULTIMATE_PASSIVE_PER_SEC,
  ARENA_WIDTH_M,
  DEFAULT_DUMMY_COUNT,
  DUMMY_SPAWN_XS_M,
  DUMMY_SPAWN_Y_M,
  PLAYER_MAX_HP,
  PVP_HIT_INVULN_SEC,
  SLAM_WINDOW_SEC,
  MAX_ACTIVE_PROJECTILES,
  MAX_ACTIVE_RAGDOLLS,
  MAX_IMPACT_EVENTS_PER_STEP,
  type WeaponId,
} from '../config/constants';
import {
  DEFAULT_WEAPON_ID,
  WEAPONS,
  type WeaponDefinition,
  type WeaponUltimateId,
} from '../config/weapons';
import {
  applyBarrelAliveMask as applyBarrelAliveMaskImpl,
  applyGuestFighterMeta as applyGuestFighterMetaImpl,
  applyNetPose as applyNetPoseImpl,
  getBarrelAliveMask as getBarrelAliveMaskImpl,
  writeNetPose as writeNetPoseImpl,
} from './NetPoseSync';
import { createEmptyInputState, InputState } from './InputManager';
import { ObjectPool } from './ObjectPool';
import { createRagdoll, reconfigureFighterWeapon, type RagdollFighter } from './RagdollFactory';

import {
  createArenaBounds as createArenaBoundsImpl,
  respawnBarrels as respawnBarrelsImpl,
  detonateBarrel as detonateBarrelImpl,
  triggerShockwave as triggerShockwaveImpl,
  resolvePendingHazards as resolvePendingHazardsImpl,
} from './ArenaHazards';
import {
  queueOverlapImpacts as queueOverlapImpactsImpl,
  resolvePendingImpacts as resolvePendingImpactsImpl,
  fireGrenade as fireGrenadeImpl,
  fireClusterBurst as fireClusterBurstImpl,
  firePlasmaWave as firePlasmaWaveImpl,
  fireRiftImpaler as fireRiftImpalerImpl,
  fireNukeBarrage as fireNukeBarrageImpl,
  resolvePendingSlams as resolvePendingSlamsImpl,
  updateProjectiles as updateProjectilesImpl,
  recycleOutOfBoundsProjectiles as recycleOutOfBoundsProjectilesImpl,
  beginContact,
  damagePlayerFighter,
  DEFAULT_PROJECTILE_BOUND_PAD_M,
  MAX_PENDING_BARREL_HITS,
  MAX_PENDING_BOUNCE_CONTACTS,
  MAX_PENDING_SLAMS,
  MAX_PENDING_SPIKE_KILLS,
} from './CombatResolver';
import {
  castAdvancedSkill,
  castAdvancedUltimate,
  executeAdvancedDelayedUltimate,
  updateAdvancedStatuses,
} from './AdvancedWeapons';
import {
  fireChakram,
  fireFrostBolt,
  fireRailBolt,
  fireTeslaZap,
} from './AdvancedProjectiles';
import {
  updateGrounded as updateGroundedImpl,
  updatePlayerControls as updatePlayerControlsImpl,
  updateBalance as updateBalanceImpl,
  findNearestAimTarget,
} from './FighterController';
import {
  MAX_DAMAGE_EVENTS_PER_STEP,
  MAX_HAZARD_EVENTS_PER_STEP,
  pushHazardEvent,
} from './StepEvents';
import {
  DEFAULT_MAP_ID,
  getMapDefinition,
  type MapDefinition,
  type MapId,
} from '../config/maps';
import {
  createMapRuntime,
  switchActiveMap,
  updateMapRuntime,
} from './MapRuntime';
import { applyUltimateTick } from './UltimateTicks';
import {
  spawnDummy as spawnDummyImpl,
  isPlayerDead as isPlayerDeadImpl,
  isAnyPlayerDead as isAnyPlayerDeadImpl,
  enforceBoundaryContainment as enforceBoundaryContainmentImpl,
  resetPlayersForDuel as resetPlayersForDuelImpl,
  resetArena as resetArenaImpl,
} from './FighterLifecycle';
import { clamp, applyAimAssist } from './MathUtils';
export { applyAimAssist };
import {
  beginSkillAct,
  updateSkillAct,
} from './SkillChoreography';
import type { PhysicsWorldContext } from './PhysicsWorldContext';
import type {
  ArenaMode,
  DamageEvent,
  BarrelState,
  HazardEvent,
  ImpactEvent,
  MapRuntimeState,
  PhysicsStepOutput,
  PhysicsWorldOptions,
  PendingBarrelHit,
  PendingBounceContact,
  PendingImpact,
  PendingSlam,
  PendingSpikeKill,
  ProjectileState,
} from './PhysicsWorldTypes';
export type {
  ArenaMode,
  DamageEvent,
  ImpactEvent,
  HazardEvent,
  ProjectileKind,
  ProjectileOwner,
  ProjectileState,
  BarrelState,
  PhysicsStepOutput,
  PhysicsWorldOptions,
} from './PhysicsWorldTypes';

/** Duel world: exactly two fighters, per-fighter weapon loadouts. */
export class PhysicsWorld {
  readonly world: planck.World;
  readonly player: RagdollFighter;
  readonly player2: RagdollFighter | null;
  readonly players: RagdollFighter[];
  readonly arenaMode: ArenaMode;
  activeMap: MapDefinition;
  _mapState: MapRuntimeState;
  readonly maxActiveRagdolls = MAX_ACTIVE_RAGDOLLS;

  private readonly _dummies: RagdollFighter[] = [];
  private readonly _fighters: RagdollFighter[] = [];
  private readonly _barrels: BarrelState[] = [];
  readonly dummies: readonly RagdollFighter[] = this._dummies;
  readonly allFighters: readonly RagdollFighter[] = this._fighters;
  readonly barrels: readonly BarrelState[] = this._barrels;
  nextFighterId = 2;
  lastSpawnedFighter: RagdollFighter | null = null;

  readonly _rng: () => number;

  private readonly _projectilePool: ObjectPool<ProjectileState>;
  _projMinX = -DEFAULT_PROJECTILE_BOUND_PAD_M;
  _projMaxX = ARENA_WIDTH_M + DEFAULT_PROJECTILE_BOUND_PAD_M;
  _projMinY = -DEFAULT_PROJECTILE_BOUND_PAD_M;
  _projMaxY = ARENA_HEIGHT_M + DEFAULT_PROJECTILE_BOUND_PAD_M;

  private readonly _input: InputState = createEmptyInputState();
  private readonly _player2Input: InputState = createEmptyInputState();
  private readonly _ultimateDirBySlot = new Float64Array(MAX_ACTIVE_RAGDOLLS + 16);
  private readonly _ultimateDirFallback = new Map<number, number>();
  readonly _scratchVecA = new planck.Vec2(0, 0);
  readonly _scratchVecB = new planck.Vec2(0, 0);
  readonly _scratchManifold = new planck.WorldManifold();

  readonly _impacts: ImpactEvent[];
  readonly _pendingImpacts: PendingImpact[];
  _pendingImpactCount = 0;

  readonly _hazardEvents: HazardEvent[];
  readonly _damageEvents: DamageEvent[];
  readonly _pendingBarrelHits: PendingBarrelHit[];
  _pendingBarrelHitCount = 0;
  readonly _pendingBounceContacts: PendingBounceContact[];
  _pendingBounceCount = 0;
  readonly _pendingSpikeKills: PendingSpikeKill[];
  _pendingSpikeKillCount = 0;
  readonly _pendingSlams: PendingSlam[];
  _pendingSlamCount = 0;

  readonly _stepOutput: PhysicsStepOutput;

  private readonly handleBeginContact = (contact: planck.Contact): void => {
    beginContact(this as unknown as PhysicsWorldContext, contact);
  };

  constructor(options: PhysicsWorldOptions = {}) {
    this.arenaMode = options.mode ?? 'duel';
    this._rng = options.rng ?? Math.random;
    this.activeMap = getMapDefinition(options.mapId ?? DEFAULT_MAP_ID);

    this.world = new planck.World({
      gravity: new planck.Vec2(0, -10),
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
        dirX: 0,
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

    this._projectilePool = new ObjectPool<ProjectileState>(
      () => ({
        active: false,
        kind: 'grenade',
        owner: 0,
        ownerFighterId: 0,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        radiusM: 0.35,
        damage: 0,
        impulse: 0,
        blastRadiusM: 0,
        gravityScale: 0,
        lifeSec: 0,
        maxLifeSec: 1,
        bouncesLeft: 0,
        boomerangSec: 0,
        hitsLeft: 1,
        slowSec: 0,
        healOwner: 0,
        pullRadiusM: 0,
        pullStrength: 0,
        hitCooldownSec: 0,
      }),
      (item) => {
        item.active = false;
        item.ownerFighterId = 0;
        item.x = 0;
        item.y = 0;
        item.vx = 0;
        item.vy = 0;
        item.damage = 0;
        item.impulse = 0;
        item.blastRadiusM = 0;
        item.gravityScale = 0;
        item.lifeSec = 0;
        item.maxLifeSec = 1;
        item.bouncesLeft = 0;
        item.boomerangSec = 0;
        item.hitsLeft = 1;
        item.slowSec = 0;
        item.healOwner = 0;
        item.pullRadiusM = 0;
        item.pullStrength = 0;
        item.hitCooldownSec = 0;
      },
      MAX_ACTIVE_PROJECTILES,
    );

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

    this._pendingSlams = [];
    for (let i = 0; i < MAX_PENDING_SLAMS; i++) {
      this._pendingSlams.push({
        fighterId: 0,
        worldX: 0,
        worldY: 0,
        normalX: 0,
        normalY: 1,
        speed: 0,
        isWall: false,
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

    this._stepOutput = {
      hitStopTriggeredMs: 0,
      impactCount: 0,
      impacts: this._impacts,
      hazardEventCount: 0,
      hazardEvents: this._hazardEvents,
      damageEventCount: 0,
      damageEvents: this._damageEvents,
      swingTriggeredThisStep: false,
      swingWeaponId: DEFAULT_WEAPON_ID,
      projectileFiredThisStep: false,
      skillFiredThisStep: false,
      skillWeaponId: DEFAULT_WEAPON_ID,
      ultimateFiredThisStep: false,
      ultimateWeaponId: DEFAULT_WEAPON_ID,
      knockdownThisStep: false,
    };

    this._projMinX = -DEFAULT_PROJECTILE_BOUND_PAD_M;
    this._projMaxX = this.activeMap.widthM + DEFAULT_PROJECTILE_BOUND_PAD_M;
    this._projMinY = -DEFAULT_PROJECTILE_BOUND_PAD_M;
    this._projMaxY = this.activeMap.heightM + DEFAULT_PROJECTILE_BOUND_PAD_M;

    this._mapState = createMapRuntime(this as unknown as PhysicsWorldContext);
    this.createArenaBounds();

    const startingWeapon = WEAPONS[DEFAULT_WEAPON_ID];
    this.player = createRagdoll(this.world, {
      fighterId: 1,
      isPlayer: true,
      spawnX: this.activeMap.spawns[0].x,
      spawnY: this.activeMap.spawns[0].y,
      withWeapon: true,
      maxHp: PLAYER_MAX_HP,
      weapon: startingWeapon,
    });
    this._fighters.push(this.player);
    this.players = [this.player];

    if (this.arenaMode === 'duel') {
      const p2 = createRagdoll(this.world, {
        fighterId: this.nextFighterId++,
        isPlayer: true,
        spawnX: this.activeMap.spawns[1].x,
        spawnY: this.activeMap.spawns[1].y,
        withWeapon: true,
        maxHp: PLAYER_MAX_HP,
        weapon: startingWeapon,
      });
      this.player2 = p2;
      this.players.push(p2);
      this._fighters.push(p2);
    } else {
      this.player2 = null;
      const rawDummyCount = options.dummyCount ?? DEFAULT_DUMMY_COUNT;
      const finiteDummyCount = Number.isFinite(rawDummyCount)
        ? Math.trunc(rawDummyCount)
        : DEFAULT_DUMMY_COUNT;
      const requestedDummies = clamp(
        finiteDummyCount,
        0,
        MAX_ACTIVE_RAGDOLLS - 1,
      );
      for (let i = 0; i < requestedDummies; i++) {
        const spawnX = DUMMY_SPAWN_XS_M[i] ?? 10 + (i % 7) * 2.2;
        this.spawnDummy(spawnX, DUMMY_SPAWN_Y_M);
      }
    }

    this.world.on('begin-contact', this.handleBeginContact);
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

  recycleOutOfBoundsProjectiles(
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
  ): void {
    recycleOutOfBoundsProjectilesImpl(
      this as unknown as PhysicsWorldContext,
      minX,
      maxX,
      minY,
      maxY,
    );
  }

  getFighter(index: 0 | 1): RagdollFighter {
    if (index === 1) {
      return this.player2 ?? this.player;
    }
    return this.player;
  }

  getActiveWeaponId(index: 0 | 1 = 0): WeaponId {
    return this.getFighter(index).weaponId;
  }

  getLastSpawnedFighter(): RagdollFighter | null {
    return this.lastSpawnedFighter;
  }

  spawnDummy(spawnX: number, spawnY: number): RagdollFighter | null {
    return spawnDummyImpl(this as unknown as PhysicsWorldContext, spawnX, spawnY);
  }

  isPlayerDead(): boolean {
    return isPlayerDeadImpl(this as unknown as PhysicsWorldContext);
  }

  isAnyPlayerDead(): boolean {
    return isAnyPlayerDeadImpl(this as unknown as PhysicsWorldContext);
  }

  equipWeapon(index: 0 | 1, def: WeaponDefinition): void {
    const fighter = this.getFighter(index);
    if (fighter.weaponBody === null) {
      return;
    }
    reconfigureFighterWeapon(this.world, fighter, def);
  }

  fireGrenade(fighter: RagdollFighter): void {
    const ctx = this as unknown as PhysicsWorldContext;
    switch (fighter.weaponId) {
      case 'tesla_staff': {
        fireTeslaZap(ctx, fighter);
        // Zigzag arc straight to the nearest target instead of a plain ball.
        const from = fighter.bodies.torso.getPosition();
        const target = findNearestAimTarget(ctx, fighter);
        let tx = from.x + (fighter === this.player ? 4 : -4);
        let ty = from.y;
        if (target !== null && !target.dead) {
          const to = target.bodies.torso.getPosition();
          tx = to.x;
          ty = to.y;
        }
        pushHazardEvent(
          ctx,
          'skill_blast',
          tx,
          ty,
          1.2,
          fighter.fighterId,
          'tesla_arc',
          tx >= from.x ? 1 : -1,
        );
        return;
      }
      case 'storm_chakram':
        fireChakram(ctx, fighter);
        return;
      case 'frost_scepter':
        fireFrostBolt(ctx, fighter);
        return;
      case 'gravity_railgun': {
        fireRailBolt(ctx, fighter);
        // Thin instantaneous rail: the SkillVfx layer draws the 3-layer ray.
        const from = fighter.bodies.torso.getPosition();
        pushHazardEvent(
          ctx,
          'skill_blast',
          from.x,
          from.y,
          1.0,
          fighter.fighterId,
          'rail_beam',
          fighter === this.player ? 1 : -1,
        );
        return;
      }
      default:
        fireGrenadeImpl(ctx, fighter);
        return;
    }
  }

  private setUltimateDirX(fighterId: number, dirX: number): void {
    if (fighterId >= 0 && fighterId < this._ultimateDirBySlot.length) {
      this._ultimateDirBySlot[fighterId] = dirX;
    } else {
      this._ultimateDirFallback.set(fighterId, dirX);
    }
  }

  private getUltimateDirX(fighterId: number): number {
    if (fighterId >= 0 && fighterId < this._ultimateDirBySlot.length) {
      return this._ultimateDirBySlot[fighterId];
    }
    return this._ultimateDirFallback.get(fighterId) ?? 0;
  }

  private clearUltimateDirXAll(): void {
    this._ultimateDirBySlot.fill(0);
    this._ultimateDirFallback.clear();
  }

  /**
   * Signature active skill for the fighter's current weapon. Returns false when
   * the fighter is dead or the cooldown is still running.
   */
  useSkill(fighter: RagdollFighter): boolean {
    if (fighter.dead || fighter.skillCooldownSec > 0) {
      return false;
    }
    const def = WEAPONS[fighter.weaponId];
    fighter.skillCooldownSec = def.skillCooldownSec;
    fighter.skillCooldownMaxSec = def.skillCooldownSec;
    this._stepOutput.skillFiredThisStep = true;
    this._stepOutput.skillWeaponId = fighter.weaponId;

    const target = findNearestAimTarget(
      this as unknown as PhysicsWorldContext,
      fighter,
    );
    const from = fighter.bodies.torso.getPosition();
    let dirX = fighter === this.player ? 1 : -1;
    let dirY = 0;
    if (fighter.manualAimActive) {
      dirX = Math.cos(fighter.worldAimAngleRad);
      dirY = Math.sin(fighter.worldAimAngleRad);
    } else if (target !== null && !target.dead) {
      const to = target.bodies.torso.getPosition();
      const dx = to.x - from.x;
      const dy = to.y - from.y + 0.2;
      const len = Math.hypot(dx, dy);
      if (len > 0.0001) {
        dirX = dx / len;
        dirY = dy / len;
      }
    }

    // Beats 1-3 live in SkillChoreography: windup -> active motion -> impact.
    // No hit-stop or damage happens on the cast frame anymore.
    if (
      beginSkillAct(
        this as unknown as PhysicsWorldContext,
        fighter,
        def.skill,
        dirX,
      )
    ) {
      return true;
    }

    switch (def.skill) {
      case 'plasma_wave': {
        firePlasmaWaveImpl(this as unknown as PhysicsWorldContext, fighter);
        pushHazardEvent(
          this as unknown as PhysicsWorldContext,
          'skill_blast',
          from.x,
          from.y,
          1.2,
          fighter.fighterId,
          'plasma_wave',
          dirX >= 0 ? 1 : -1,
        );
        break;
      }
      case 'cluster_burst': {
        fireClusterBurstImpl(this as unknown as PhysicsWorldContext, fighter);
        pushHazardEvent(
          this as unknown as PhysicsWorldContext,
          'skill_blast',
          from.x,
          from.y,
          1.4,
          fighter.fighterId,
          'cluster_burst',
        );
        break;
      }
      default:
        castAdvancedSkill(
          this as unknown as PhysicsWorldContext,
          fighter,
          def,
          dirX,
          dirY,
        );
        break;
    }
    return true;
  }

  /** Test/QA entry point: fire duelist `index`'s weapon skill. */
  useSkillForPlayer(index: 0 | 1): boolean {
    return this.useSkill(this.getFighter(index));
  }

  addUltimate(fighter: RagdollFighter, amount: number): void {
    if (!fighter.isPlayer || fighter.dead || amount <= 0) {
      return;
    }
    fighter.ultimateGauge = Math.min(
      ULTIMATE_MAX,
      fighter.ultimateGauge + amount,
    );
  }

  /** Fire the full-meter ultimate for the fighter's current weapon. */
  useUltimate(fighter: RagdollFighter): boolean {
    if (
      fighter.dead ||
      fighter.activeUltimate !== null ||
      fighter.ultimateGauge < ULTIMATE_MAX
    ) {
      return false;
    }
    const def = WEAPONS[fighter.weaponId];
    fighter.ultimateGauge = 0;
    fighter.activeUltimate = def.ultimate;
    this._stepOutput.ultimateFiredThisStep = true;
    this._stepOutput.ultimateWeaponId = fighter.weaponId;

    const target = findNearestAimTarget(
      this as unknown as PhysicsWorldContext,
      fighter,
    );
    const from = fighter.bodies.torso.getPosition();
    let dirX = fighter === this.player ? 1 : -1;
    let dirY = 0;
    if (fighter.manualAimActive) {
      dirX = Math.cos(fighter.worldAimAngleRad);
      dirY = Math.sin(fighter.worldAimAngleRad);
    } else if (target !== null && !target.dead) {
      const to = target.bodies.torso.getPosition();
      const dx = to.x - from.x;
      const dy = to.y - from.y + 0.2;
      const len = Math.hypot(dx, dy);
      if (len > 0.0001) {
        dirX = dx / len;
        dirY = dy / len;
      }
    }

    switch (def.ultimate) {
      case 'blade_storm': {
        const torso = fighter.bodies.torso;
        torso.applyLinearImpulse(
          this._scratchVecA.set(dirX * 20, dirY * 8 + 3),
          torso.getWorldCenter(),
          true,
        );
        fighter.ultimateActiveSec = ULTIMATE_BLADE_STORM_SEC;
        fighter.ultimateTickSec = ULTIMATE_BLADE_STORM_TICK_SEC;
        pushHazardEvent(
          this as unknown as PhysicsWorldContext,
          'ultimate',
          from.x,
          from.y,
          3.0,
          fighter.fighterId,
          'blade_storm',
        );
        this._stepOutput.hitStopTriggeredMs = Math.max(
          this._stepOutput.hitStopTriggeredMs,
          90,
        );
        break;
      }
      case 'meteor_smash': {
        const torso = fighter.bodies.torso;
        torso.applyLinearImpulse(
          this._scratchVecA.set(dirX * 8, 130),
          torso.getWorldCenter(),
          true,
        );
        fighter.ultimateDelaySec = ULTIMATE_METEOR_DELAY_SEC;
        pushHazardEvent(
          this as unknown as PhysicsWorldContext,
          'ultimate',
          from.x,
          from.y,
          2.2,
          fighter.fighterId,
          'meteor_charge',
        );
        break;
      }
      case 'rift_impaler': {
        fighter.ultimateDelaySec = 0.18;
        pushHazardEvent(
          this as unknown as PhysicsWorldContext,
          'ultimate',
          from.x,
          from.y,
          1.6,
          fighter.fighterId,
          'rift_charge',
          dirX >= 0 ? 1 : -1,
        );
        break;
      }
      case 'chefs_wrath': {
        for (let i = 0; i < this._fighters.length; i++) {
          const rival = this._fighters[i];
          if (rival === fighter || rival.dead || rival.destroyed) {
            continue;
          }
          const to = rival.bodies.torso.getPosition();
          const dx = to.x - from.x;
          const dy = to.y - from.y;
          if (Math.hypot(dx, dy) <= 3.4) {
            const len = Math.max(0.0001, Math.hypot(dx, dy + 0.2));
            const tDirX = dx / len;
            const tDirY = (dy + 0.2) / len;
            rival.invulnTimerSec = 0;
            damagePlayerFighter(
              this as unknown as PhysicsWorldContext,
              rival,
              def.ultimateDamage,
              tDirX * def.ultimateImpulse,
              Math.abs(tDirY) * def.ultimateImpulse + 18,
              PVP_HIT_INVULN_SEC,
              true,
            );
            rival.stunTimerSec = Math.max(rival.stunTimerSec, 1.6);
            rival.slamWindowSec = SLAM_WINDOW_SEC;
            rival.lastAttackerFighterId = fighter.fighterId;
          }
        }
        for (const barrel of this._barrels) {
          if (
            !barrel.exploded &&
            Math.hypot(barrel.x - from.x, barrel.y - from.y) <= 3.4
          ) {
            this.detonateBarrel(barrel.id, true);
          }
        }
        pushHazardEvent(
          this as unknown as PhysicsWorldContext,
          'ultimate',
          from.x,
          from.y,
          3.4,
          fighter.fighterId,
          'chefs_wrath',
        );
        fighter.activeUltimate = null;
        this._stepOutput.hitStopTriggeredMs = Math.max(
          this._stepOutput.hitStopTriggeredMs,
          130,
        );
        break;
      }
      case 'hyper_beam': {
        const beamDirX = fighter.manualAimActive
          ? Math.cos(fighter.worldAimAngleRad) >= 0
            ? 1
            : -1
          : target !== null && !target.dead
            ? target.bodies.torso.getPosition().x - from.x >= 0
              ? 1
              : -1
            : fighter === this.player
              ? 1
              : -1;
        this.setUltimateDirX(fighter.fighterId, beamDirX);
        fighter.ultimateDelaySec = ULTIMATE_HYPER_BEAM_DELAY_SEC;
        pushHazardEvent(
          this as unknown as PhysicsWorldContext,
          'ultimate',
          from.x,
          from.y,
          12,
          fighter.fighterId,
          'hyper_charge',
          beamDirX,
        );
        break;
      }
      case 'nuke_barrage': {
        fireNukeBarrageImpl(this as unknown as PhysicsWorldContext, fighter);
        pushHazardEvent(
          this as unknown as PhysicsWorldContext,
          'ultimate',
          from.x,
          from.y,
          2.2,
          fighter.fighterId,
          'nuke_barrage',
        );
        fighter.activeUltimate = null;
        this._stepOutput.hitStopTriggeredMs = Math.max(
          this._stepOutput.hitStopTriggeredMs,
          60,
        );
        break;
      }
      default:
        castAdvancedUltimate(
          this as unknown as PhysicsWorldContext,
          fighter,
          def,
          dirX,
          dirY,
        );
        break;
    }
    return true;
  }

  /** Test/QA entry point: fire duelist `index`'s ultimate. */
  useUltimateForPlayer(index: 0 | 1): boolean {
    return this.useUltimate(this.getFighter(index));
  }

  private createArenaBounds(): void {
    createArenaBoundsImpl(this as unknown as PhysicsWorldContext);
  }

  applyInput(input: Readonly<InputState>): void {
    this._input.moveX = input.moveX;
    this._input.jumpPressed = input.jumpPressed;
    this._input.aimAngleRad = input.aimAngleRad;
    this._input.aimActive = input.aimActive;
    this._input.swingTriggered = input.swingTriggered;
    this._input.skillTriggered = input.skillTriggered;
    this._input.ultimateTriggered = input.ultimateTriggered;
    this._input.dashTriggered = input.dashTriggered;
    this._input.dashDir = input.dashDir;
    this._input.isTouchActive = input.isTouchActive;
    this._input.pointerWorldX = input.pointerWorldX;
    this._input.pointerWorldY = input.pointerWorldY;
    this._input.autoAim = input.autoAim;
  }

  applySecondPlayerInput(input: Readonly<InputState>): void {
    this._player2Input.moveX = input.moveX;
    this._player2Input.jumpPressed = input.jumpPressed;
    this._player2Input.aimAngleRad = input.aimAngleRad;
    this._player2Input.aimActive = input.aimActive;
    this._player2Input.swingTriggered = input.swingTriggered;
    this._player2Input.skillTriggered = input.skillTriggered;
    this._player2Input.ultimateTriggered = input.ultimateTriggered;
    this._player2Input.dashTriggered = input.dashTriggered;
    this._player2Input.dashDir = input.dashDir;
    this._player2Input.isTouchActive = input.isTouchActive;
    this._player2Input.pointerWorldX = input.pointerWorldX;
    this._player2Input.pointerWorldY = input.pointerWorldY;
    this._player2Input.autoAim = input.autoAim;
  }

  private inputForFighter(fighter: RagdollFighter): InputState {
    return fighter === this.player ? this._input : this._player2Input;
  }

  private executeDelayedUltimate(fighter: RagdollFighter): void {
    if (fighter.dead) {
      fighter.activeUltimate = null;
      fighter.ultimateDelaySec = 0;
      fighter.ultimateActiveSec = 0;
      fighter.ultimateTickSec = 0;
      this.setUltimateDirX(fighter.fighterId, 0);
      return;
    }
    const kind = fighter.activeUltimate;
    if (kind === null) {
      return;
    }
    const def = WEAPONS[fighter.weaponId];
    const from = fighter.bodies.torso.getPosition();
    fighter.activeUltimate = null;

    if (kind === 'meteor_smash') {
      this.triggerShockwave(
        from.x,
        from.y,
        5.2,
        def.ultimateDamage,
        def.ultimateImpulse,
        fighter.fighterId,
        fighter.fighterId,
        false,
      );
      pushHazardEvent(
        this as unknown as PhysicsWorldContext,
        'ultimate',
        from.x,
        from.y,
        5.2,
        fighter.fighterId,
        'meteor_smash',
      );
      this._stepOutput.hitStopTriggeredMs = Math.max(
        this._stepOutput.hitStopTriggeredMs,
        140,
      );
      return;
    }

    if (kind === 'rift_impaler') {
      fireRiftImpalerImpl(this as unknown as PhysicsWorldContext, fighter);
      pushHazardEvent(
        this as unknown as PhysicsWorldContext,
        'ultimate',
        from.x,
        from.y,
        6,
        fighter.fighterId,
        'rift_impaler',
      );
      this._stepOutput.hitStopTriggeredMs = Math.max(
        this._stepOutput.hitStopTriggeredMs,
        90,
      );
      return;
    }

    if (kind === 'hyper_beam') {
      let dirX = this.getUltimateDirX(fighter.fighterId);
      if (dirX === 0) {
        const nearest = findNearestAimTarget(
          this as unknown as PhysicsWorldContext,
          fighter,
        );
        dirX =
          nearest !== null
            ? nearest.bodies.torso.getPosition().x - from.x >= 0
              ? 1
              : -1
            : fighter === this.player
              ? 1
              : -1;
      }
      this.setUltimateDirX(fighter.fighterId, 0);

      for (let i = 0; i < this._fighters.length; i++) {
        const target = this._fighters[i];
        if (target === fighter || target.dead || target.destroyed) {
          continue;
        }
        const to = target.bodies.torso.getPosition();
        if (
          (to.x - from.x) * dirX >= -1.0 &&
          Math.abs(to.y - from.y) <= 2.6
        ) {
          target.invulnTimerSec = 0;
          damagePlayerFighter(
            this as unknown as PhysicsWorldContext,
            target,
            def.ultimateDamage,
            dirX * def.ultimateImpulse,
            6,
            PVP_HIT_INVULN_SEC,
            true,
          );
          target.stunTimerSec = Math.max(target.stunTimerSec, 0.4);
          target.slamWindowSec = SLAM_WINDOW_SEC;
          target.lastAttackerFighterId = fighter.fighterId;
        }
      }
      pushHazardEvent(
        this as unknown as PhysicsWorldContext,
        'ultimate',
        from.x,
        from.y,
        14,
        fighter.fighterId,
        'hyper_beam',
        dirX,
      );
      this._stepOutput.hitStopTriggeredMs = Math.max(
        this._stepOutput.hitStopTriggeredMs,
        120,
      );
    }
    executeAdvancedDelayedUltimate(
      this as unknown as PhysicsWorldContext,
      fighter,
      kind,
    );
  }

  /** Switch arenas pre-match: rebuild static bodies and reset both fighters. */
  setActiveMap(mapId: MapId): void {
    switchActiveMap(this as unknown as PhysicsWorldContext, mapId);
  }
  step(
    dtSec: number,
    velocityIterations: number,
    positionIterations: number,
  ): Readonly<PhysicsStepOutput> {
    this._stepOutput.hitStopTriggeredMs = 0;
    this._stepOutput.impactCount = 0;
    this._stepOutput.hazardEventCount = 0;
    this._stepOutput.damageEventCount = 0;
    this._stepOutput.swingTriggeredThisStep = false;
    this._stepOutput.swingWeaponId = DEFAULT_WEAPON_ID;
    this._stepOutput.projectileFiredThisStep = false;
    this._stepOutput.skillFiredThisStep = false;
    this._stepOutput.skillWeaponId = DEFAULT_WEAPON_ID;
    this._stepOutput.ultimateFiredThisStep = false;
    this._stepOutput.ultimateWeaponId = DEFAULT_WEAPON_ID;
    this._stepOutput.knockdownThisStep = false;
    this._pendingImpactCount = 0;
    this._pendingBarrelHitCount = 0;
    this._pendingBounceCount = 0;
    this._pendingSpikeKillCount = 0;
    this._pendingSlamCount = 0;

    updateMapRuntime(this as unknown as PhysicsWorldContext, dtSec);

    for (let i = 0; i < this._fighters.length; i++) {
      const fighter = this._fighters[i];
      if (fighter.dead) {
        fighter.activeUltimate = null;
        fighter.ultimateDelaySec = 0;
        fighter.ultimateActiveSec = 0;
        fighter.ultimateTickSec = 0;
        this.setUltimateDirX(fighter.fighterId, 0);
        continue;
      }
      if (fighter.hitCooldownSec > 0) fighter.hitCooldownSec = Math.max(0, fighter.hitCooldownSec - dtSec);
      if (fighter.jumpCooldownSec > 0) fighter.jumpCooldownSec = Math.max(0, fighter.jumpCooldownSec - dtSec);
      if (fighter.invulnTimerSec > 0) fighter.invulnTimerSec = Math.max(0, fighter.invulnTimerSec - dtSec);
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
      if (fighter.stunTimerSec > 0) fighter.stunTimerSec = Math.max(0, fighter.stunTimerSec - dtSec);
      if (fighter.skillCooldownSec > 0) {
        const cdDt = fighter.hasteTimerSec > 0 ? dtSec * 1.4 : dtSec;
        fighter.skillCooldownSec = Math.max(0, fighter.skillCooldownSec - cdDt);
      }
      if (fighter.parryTimerSec > 0) fighter.parryTimerSec = Math.max(0, fighter.parryTimerSec - dtSec);
      if (fighter.megaBonkTimerSec > 0) {
        fighter.megaBonkTimerSec = Math.max(0, fighter.megaBonkTimerSec - dtSec);
      }
      if (fighter.slamWindowSec > 0) {
        fighter.slamWindowSec = Math.max(0, fighter.slamWindowSec - dtSec);
      }
      if (fighter.slamCooldownSec > 0) {
        fighter.slamCooldownSec = Math.max(0, fighter.slamCooldownSec - dtSec);
      }
      if (fighter.ultimateDelaySec > 0) {
        fighter.ultimateDelaySec = Math.max(0, fighter.ultimateDelaySec - dtSec);
        if (fighter.ultimateDelaySec <= 0) {
          this.executeDelayedUltimate(fighter);
        }
      }
      if (fighter.ultimateActiveSec > 0) {
        fighter.ultimateActiveSec = Math.max(
          0,
          fighter.ultimateActiveSec - dtSec,
        );
        fighter.ultimateTickSec -= dtSec;
        if (fighter.ultimateTickSec <= 0) {
          fighter.ultimateTickSec += ULTIMATE_BLADE_STORM_TICK_SEC;
          applyUltimateTick(this as unknown as PhysicsWorldContext, fighter);
        }
        if (fighter.ultimateActiveSec <= 0) {
          fighter.activeUltimate = null;
        }
      }

      if (!fighter.dead && fighter.isPlayer) {
        this.addUltimate(fighter, ULTIMATE_PASSIVE_PER_SEC * dtSec);
      }

      updateAdvancedStatuses(
        this as unknown as PhysicsWorldContext,
        fighter,
        dtSec,
      );
      updateSkillAct(this as unknown as PhysicsWorldContext, fighter, dtSec);

      this.updateGrounded(fighter);

      if (fighter.isPlayer) {
        this.updatePlayerControls(
          fighter,
          dtSec,
          this.inputForFighter(fighter),
        );
      } else {
        this.updateBalance(fighter, 0);
      }
    }

    // Consume one-shot input flags after applying to players
    this._input.jumpPressed = false;
    this._input.swingTriggered = false;
    this._input.skillTriggered = false;
    this._input.ultimateTriggered = false;
    this._player2Input.jumpPressed = false;
    this._player2Input.swingTriggered = false;
    this._player2Input.skillTriggered = false;
    this._player2Input.ultimateTriggered = false;

    this.world.step(dtSec, velocityIterations, positionIterations);

    this.queueOverlapImpacts();
    this.resolvePendingImpacts();
    this.updateProjectiles(dtSec);
    this.resolvePendingHazards();
    this.resolvePendingSlams();
    this.enforceBoundaryContainment();

    return this._stepOutput;
  }

  private updateGrounded(fighter: RagdollFighter): void {
    updateGroundedImpl(this as unknown as PhysicsWorldContext, fighter);
  }

  private updatePlayerControls(
    fighter: RagdollFighter,
    dtSec: number,
    input: Readonly<InputState>,
  ): void {
    updatePlayerControlsImpl(
      this as unknown as PhysicsWorldContext,
      fighter,
      dtSec,
      input,
    );
  }

  private updateBalance(fighter: RagdollFighter, moveX: number): void {
    updateBalanceImpl(this as unknown as PhysicsWorldContext, fighter, moveX);
  }

  findFighterById(fighterId: number): RagdollFighter | null {
    for (let i = 0; i < this._fighters.length; i++) {
      if (this._fighters[i].fighterId === fighterId) {
        return this._fighters[i];
      }
    }
    return null;
  }

  private updateProjectiles(dtSec: number): void {
    updateProjectilesImpl(this as unknown as PhysicsWorldContext, dtSec);
  }

  damagePlayer(amount: number, impulseX: number, impulseY: number): boolean {
    return damagePlayerFighter(
      this as unknown as PhysicsWorldContext,
      this.player,
      amount,
      impulseX,
      impulseY,
    );
  }

  /** Server-agnostic PvP damage entry point (also used by tests / Phase 2). */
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
    return damagePlayerFighter(
      this as unknown as PhysicsWorldContext,
      fighter,
      amount,
      impulseX,
      impulseY,
    );
  }

  private queueOverlapImpacts(): void {
    queueOverlapImpactsImpl(this as unknown as PhysicsWorldContext);
  }

  private resolvePendingImpacts(): void {
    resolvePendingImpactsImpl(this as unknown as PhysicsWorldContext);
  }

  detonateBarrel(barrelId: string, triggeredByPlayer = true): boolean {
    return detonateBarrelImpl(
      this as unknown as PhysicsWorldContext,
      barrelId,
      triggeredByPlayer,
    );
  }

  triggerShockwave(
    originX: number,
    originY: number,
    radiusM: number,
    damage: number,
    impulse: number,
    excludeFighterId = 0,
    attackerFighterId = 0,
    grantUltimateDealt = false,
  ): number {
    return triggerShockwaveImpl(
      this as unknown as PhysicsWorldContext,
      originX,
      originY,
      radiusM,
      damage,
      impulse,
      excludeFighterId,
      attackerFighterId,
      grantUltimateDealt,
    );
  }

  private resolvePendingHazards(): void {
    resolvePendingHazardsImpl(this as unknown as PhysicsWorldContext);
  }

  private resolvePendingSlams(): void {
    resolvePendingSlamsImpl(this as unknown as PhysicsWorldContext);
  }

  private enforceBoundaryContainment(): void {
    enforceBoundaryContainmentImpl(this as unknown as PhysicsWorldContext);
  }

  respawnBarrels(): void {
    respawnBarrelsImpl(this as unknown as PhysicsWorldContext);
  }

  resetCombatRun(): void {
    this.clearUltimateDirXAll();
    resetArenaImpl(this as unknown as PhysicsWorldContext);
  }

  /** Versus: reset both duelists onto their spawn marks for the next round. */
  resetPlayersForDuel(): void {
    this.clearUltimateDirXAll();
    resetPlayersForDuelImpl(this as unknown as PhysicsWorldContext);
  }

  resetArena(): void {
    this.clearUltimateDirXAll();
    resetArenaImpl(this as unknown as PhysicsWorldContext);
  }

  getBodySnapshotCount(): number {
    return this.world.getBodyCount();
  }

  /**
   * Pure zero-alloc snapshot export for Phase 2 online host relay.
   * Writes 14 body transforms (42 floats: P1 6 limbs + weapon, P2 6 limbs + weapon).
   */
  writeNetPose(out: Float32Array): void {
    writeNetPoseImpl(this as unknown as PhysicsWorldContext, out);
  }

  /**
   * Pure zero-alloc pose application for Phase 2 online guest rendering.
   * Updates body transforms without stepping Planck so FighterRenderer renders smoothly.
   */
  applyNetPose(pose: Readonly<Float32Array>, dtSec = 1 / 60): void {
    applyNetPoseImpl(this as unknown as PhysicsWorldContext, pose, dtSec);
  }

  getBarrelAliveMask(): number {
    return getBarrelAliveMaskImpl(this as unknown as PhysicsWorldContext);
  }

  applyBarrelAliveMask(mask: number): void {
    applyBarrelAliveMaskImpl(this as unknown as PhysicsWorldContext, mask);
  }

  /** Syncs non-physics fighter HUD/VFX metadata on an online guest client. */
  syncGuestFighterMeta(
    index: 0 | 1,
    hp: number,
    maxHp: number,
    ultimateGauge: number,
    skillCooldownSec: number,
    skillCooldownMaxSec: number,
    weaponId: WeaponId,
    flags: number,
    activeUlt: WeaponUltimateId | null,
  ): void {
    const fighter = index === 0 ? this.player : this.player2;
    applyGuestFighterMetaImpl(
      fighter,
      (id) => this.equipWeapon(index, WEAPONS[id]),
      hp,
      maxHp,
      ultimateGauge,
      skillCooldownSec,
      skillCooldownMaxSec,
      weaponId,
      flags,
      activeUlt,
    );
  }
}
