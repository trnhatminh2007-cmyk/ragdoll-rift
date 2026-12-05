import {
  ARENA_CEILING_Y_M,
  ARENA_FLOOR_Y_M,
  ARENA_LEFT_WALL_X_M,
  ARENA_PLATFORMS,
  ARENA_RIGHT_WALL_X_M,
  DRAFT_TRIGGER_WAVES,
  ENEMY_ARCHETYPES,
  ENEMY_KILL_BASE_GOLD,
  ENEMY_KILL_BASE_XP,
  getWaveScaledHp,
  GRAVITY_Y,
  MAX_ACTIVE_ENEMIES,
  MAX_ACTIVE_SUPPLY_DROPS,
  SHOCKWAVE_BOMB_DAMAGE,
  SHOCKWAVE_BOMB_IMPULSE,
  SHOCKWAVE_BOMB_RADIUS_M,
  SUPPLY_DROP_MAX_INTERVAL_SEC,
  SUPPLY_DROP_MIN_INTERVAL_SEC,
  SUPPLY_HEAL_FRACTION,
  SUPPLY_PICKUP_RADIUS_M,
  WAVE_CLEAR_BASE_GOLD,
  WAVE_CLEAR_BASE_XP,
  type EnemyArchetypeId,
} from '../config/constants';
import { type UpgradeCardId, UpgradeSystem } from './UpgradeSystem';
import type {
  BossInfoSnapshot,
  PositionSnapshot,
  RunState,
  SupplyDropItem,
  SupplyDropKind,
  SupplyEvent,
  SupplyEventKind,
  WaveWorldPort,
} from './WaveTypes';

export interface WaveSpawnSpec {
  readonly archetype: EnemyArchetypeId;
  readonly count: number;
}

export interface WaveScheduleEntry {
  readonly wave: number;
  readonly spawns: readonly WaveSpawnSpec[];
  readonly bossArchetype: EnemyArchetypeId | null;
}

export interface WaveManagerOptions {
  supplyIntervalRangeSec?: readonly [number, number];
  rng?: () => number;
  enableRoguelite?: boolean;
  upgradeSystem?: UpgradeSystem;
}

export const WAVE_SCHEDULE: readonly WaveScheduleEntry[] = [
  {
    wave: 1,
    spawns: [
      { archetype: 'slime', count: 3 },
      { archetype: 'bat', count: 2 },
    ],
    bossArchetype: null,
  },
  {
    wave: 2,
    spawns: [
      { archetype: 'slime', count: 4 },
      { archetype: 'bat', count: 3 },
    ],
    bossArchetype: null,
  },
  {
    wave: 3,
    spawns: [
      { archetype: 'slime', count: 3 },
      { archetype: 'bat', count: 3 },
      { archetype: 'mummy', count: 2 },
    ],
    bossArchetype: null,
  },
  {
    wave: 4,
    spawns: [
      { archetype: 'slime', count: 4 },
      { archetype: 'bat', count: 3 },
      { archetype: 'mummy', count: 3 },
    ],
    bossArchetype: null,
  },
  {
    wave: 5,
    spawns: [
      { archetype: 'boss_golem', count: 1 },
      { archetype: 'slime', count: 2 },
      { archetype: 'bat', count: 2 },
    ],
    bossArchetype: 'boss_golem',
  },
  {
    wave: 6,
    spawns: [
      { archetype: 'slime', count: 3 },
      { archetype: 'bat', count: 3 },
      { archetype: 'mummy', count: 2 },
      { archetype: 'golem_small', count: 1 },
    ],
    bossArchetype: null,
  },
  {
    wave: 7,
    spawns: [
      { archetype: 'slime', count: 3 },
      { archetype: 'bat', count: 4 },
      { archetype: 'mummy', count: 3 },
      { archetype: 'golem_small', count: 2 },
    ],
    bossArchetype: null,
  },
  {
    wave: 8,
    spawns: [
      { archetype: 'slime', count: 4 },
      { archetype: 'bat', count: 4 },
      { archetype: 'mummy', count: 3 },
      { archetype: 'golem_small', count: 3 },
    ],
    bossArchetype: null,
  },
  {
    wave: 9,
    spawns: [
      { archetype: 'slime', count: 4 },
      { archetype: 'bat', count: 5 },
      { archetype: 'mummy', count: 4 },
      { archetype: 'golem_small', count: 3 },
    ],
    bossArchetype: null,
  },
  {
    wave: 10,
    spawns: [
      { archetype: 'boss_dragon', count: 1 },
      { archetype: 'mummy', count: 2 },
      { archetype: 'golem_small', count: 2 },
      { archetype: 'bat', count: 2 },
    ],
    bossArchetype: 'boss_dragon',
  },
] as const;

export const TOTAL_WAVES = WAVE_SCHEDULE.length;
const MAX_SPAWN_QUEUE_CAPACITY = 32;
const MAX_SUPPLY_EVENTS = 16;
const WAVE_CLEAR_DELAY_SEC = 1.5;
const STAGGER_SPAWN_COOLDOWN_SEC = 0.55;
const INITIAL_IMMEDIATE_SPAWNS = 2;
// Week 7 hotfix: if the player cannot reach a living enemy (enemy stuck on a
// platform or floating out of reach) the wave never clears. After this much
// time without a single kill, clear the remaining non-boss enemies so the run
// can continue. Normal waves always register a kill well before this.
const ANTI_STALL_NO_KILL_SEC = 20;

const LEFT_SAFE_SPAWN_MIN_X = 3.0;
const LEFT_SAFE_SPAWN_MAX_X = 11.0;
const RIGHT_SAFE_SPAWN_MIN_X = 19.0;
const RIGHT_SAFE_SPAWN_MAX_X = 27.0;

const CLEAR_FLOOR_SPAWN_RANGES: readonly (readonly [number, number])[] = [
  [2.2, 4.0],
  [10.8, 12.6],
  [17.4, 19.2],
  [26.0, 27.8],
] as const;

const STRESS_WAVE10_INITIAL_ROSTER: readonly EnemyArchetypeId[] = [
  'boss_dragon',
  'golem_small',
  'golem_small',
  'mummy',
  'mummy',
  'bat',
  'bat',
  'slime',
  'slime',
] as const;

const STRESS_WAVE10_CYCLE_ROSTER: readonly EnemyArchetypeId[] = [
  'golem_small',
  'mummy',
  'bat',
  'slime',
] as const;

const MIN_FLYING_SPAWN_Y_M = 5.3;
const TALL_GROUND_SCALE_THRESHOLD = 1.1;

const SUPPLY_SPAWN_Y_M = ARENA_CEILING_Y_M - 1.5;
const SUPPLY_REST_RADIUS_M = 0.45;
const SUPPLY_MAX_FALL_SPEED_MPS = 12.0;

interface MutableSupplyDropItem {
  id: number;
  kind: SupplyDropKind;
  x: number;
  y: number;
  vy: number;
  active: boolean;
}

export { getWaveScaledHp };

export class WaveManager {
  private readonly _rng: () => number;
  private readonly _supplyMinIntervalSec: number;
  private readonly _supplyMaxIntervalSec: number;
  private readonly _rogueliteEnabled: boolean;
  private readonly _upgradeSystem: UpgradeSystem | null;

  private readonly _spawnQueue: EnemyArchetypeId[];
  private _queueHead = 0;
  private _queueLength = 0;

  private readonly _supplyDrops: MutableSupplyDropItem[];
  private readonly _supplyEvents: SupplyEvent[];
  private _supplyEventCount = 0;
  private _nextSupplyDropId = 1;

  private readonly _playerPosScratch: PositionSnapshot = { x: 0, y: 0 };
  private readonly _bossInfoScratch: BossInfoSnapshot = {
    archetype: 'boss_golem',
    hp: 0,
    maxHp: 0,
  };

  private _currentWave = 1;
  private _runState: RunState = 'playing';
  private _isWave10Stress = false;
  private _stressCycleIndex = 0;
  private _waveClearTimerSec = 0;
  private _spawnCooldownSec = 0;
  private _noKillTimerSec = 0;
  private _supplyDropTimerSec = 0;

  private _waveSpawnedCount = 0;
  private _waveKilledCount = 0;
  private _lastLivingCount = 0;
  private _totalKilled = 0;
  private _runGold = 0;
  private _runXp = 0;

  constructor(options: WaveManagerOptions = {}) {
    this._rng = options.rng ?? Math.random;
    this._rogueliteEnabled =
      options.enableRoguelite === false
        ? false
        : options.enableRoguelite === true || options.upgradeSystem !== undefined;
    this._upgradeSystem = this._rogueliteEnabled
      ? (options.upgradeSystem ?? new UpgradeSystem({ rng: this._rng }))
      : null;

    const rawRange = options.supplyIntervalRangeSec;
    if (rawRange !== undefined) {
      const minVal = Number.isFinite(rawRange[0])
        ? Math.max(0.01, rawRange[0])
        : SUPPLY_DROP_MIN_INTERVAL_SEC;
      const maxVal = Number.isFinite(rawRange[1])
        ? Math.max(minVal, rawRange[1])
        : Math.max(minVal, SUPPLY_DROP_MAX_INTERVAL_SEC);
      this._supplyMinIntervalSec = minVal;
      this._supplyMaxIntervalSec = maxVal;
    } else {
      this._supplyMinIntervalSec = SUPPLY_DROP_MIN_INTERVAL_SEC;
      this._supplyMaxIntervalSec = SUPPLY_DROP_MAX_INTERVAL_SEC;
    }

    this._spawnQueue = new Array<EnemyArchetypeId>(MAX_SPAWN_QUEUE_CAPACITY).fill('slime');

    this._supplyDrops = [];
    for (let i = 0; i < MAX_ACTIVE_SUPPLY_DROPS; i++) {
      this._supplyDrops.push({
        id: 0,
        kind: 'healing_apple',
        x: 0,
        y: 0,
        vy: 0,
        active: false,
      });
    }

    this._supplyEvents = [];
    for (let i = 0; i < MAX_SUPPLY_EVENTS; i++) {
      this._supplyEvents.push({
        kind: 'spawn',
        dropKind: 'healing_apple',
        worldX: 0,
        worldY: 0,
        amount: 0,
      });
    }

    this.startRun();
  }

  get currentWave(): number {
    return this._currentWave;
  }

  get runState(): RunState {
    return this._runState;
  }

  get isWave10Stress(): boolean {
    return this._isWave10Stress;
  }

  get queuedCount(): number {
    return this._queueLength;
  }

  get enemiesRemaining(): number {
    return this._lastLivingCount + this._queueLength;
  }

  get totalKilled(): number {
    return this._totalKilled;
  }

  get runGold(): number {
    return this._runGold;
  }

  get runXp(): number {
    return this._runXp;
  }

  get rogueliteEnabled(): boolean {
    return this._rogueliteEnabled;
  }

  get upgradeSystem(): UpgradeSystem | null {
    return this._upgradeSystem;
  }

  get waveClearRemainingSec(): number {
    return this._waveClearTimerSec;
  }

  get supplyDrops(): readonly SupplyDropItem[] {
    return this._supplyDrops;
  }

  get supplyEventCount(): number {
    return this._supplyEventCount;
  }

  get supplyEvents(): readonly SupplyEvent[] {
    return this._supplyEvents;
  }

  getActiveBoss(
    world: WaveWorldPort,
    out?: BossInfoSnapshot,
  ): BossInfoSnapshot | null {
    const target = out ?? this._bossInfoScratch;
    if (world.getActiveBossInfo(target)) {
      return target;
    }
    return null;
  }

  startRun(): void {
    this._isWave10Stress = false;
    this._stressCycleIndex = 0;
    this._currentWave = 1;
    this._runState = 'playing';
    this._waveClearTimerSec = 0;
    this._spawnCooldownSec = 0;
    this._totalKilled = 0;
    this._runGold = 0;
    this._runXp = 0;
    this._lastLivingCount = 0;
    this._supplyEventCount = 0;
    this._nextSupplyDropId = 1;

    if (this._upgradeSystem !== null) {
      this._upgradeSystem.reset();
    }

    for (let i = 0; i < MAX_ACTIVE_SUPPLY_DROPS; i++) {
      const slot = this._supplyDrops[i];
      slot.id = 0;
      slot.x = 0;
      slot.y = 0;
      slot.vy = 0;
      slot.active = false;
    }

    this._supplyDropTimerSec = this.rollSupplyInterval();
    this.enqueueWave(this._currentWave);
  }

  startWave10Stress(world: WaveWorldPort): void {
    this._queueHead = 0;
    this._queueLength = 0;
    this._spawnCooldownSec = 0;
    this._waveClearTimerSec = 0;
    this._waveSpawnedCount = 0;
    this._waveKilledCount = 0;
    this._lastLivingCount = 0;
    this._totalKilled = 0;
    this._supplyEventCount = 0;
    this._nextSupplyDropId = 1;
    this._stressCycleIndex = 0;

    for (let i = 0; i < MAX_ACTIVE_SUPPLY_DROPS; i++) {
      const slot = this._supplyDrops[i];
      slot.id = 0;
      slot.x = 0;
      slot.y = 0;
      slot.vy = 0;
      slot.active = false;
    }

    this._supplyDropTimerSec = this.rollSupplyInterval();
    this._currentWave = 10;
    this._runState = 'playing';
    this._isWave10Stress = true;

    world.setStressImmortal(true);

    for (let i = 0; i < STRESS_WAVE10_INITIAL_ROSTER.length; i++) {
      if (world.getActiveEnemyCount() >= MAX_ACTIVE_ENEMIES) {
        break;
      }
      const archetype = STRESS_WAVE10_INITIAL_ROSTER[i];
      const spawnX = this.pickSafeEnemySpawnX(archetype);
      const spawnY = this.computeSafeSpawnY(archetype, spawnX);
      const scaledHp = getWaveScaledHp(archetype, this._currentWave);

      if (world.spawnEnemy(archetype, spawnX, spawnY, scaledHp)) {
        this._waveSpawnedCount += 1;
      }
    }

    this._lastLivingCount = world.getLivingEnemyCount();
  }

  update(dtSec: number, world: WaveWorldPort): void {
    this._supplyEventCount = 0;

    if (this._isWave10Stress) {
      this.updateWave10Stress(dtSec, world);
      return;
    }

    if (this._runState === 'victory' || this._runState === 'gameover') {
      return;
    }

    if (world.isPlayerDead()) {
      this._runState = 'gameover';
      return;
    }

    if (this._runState === 'drafting') {
      return;
    }

    const safeDt = dtSec > 0 && Number.isFinite(dtSec) ? dtSec : 0;
    this._noKillTimerSec += safeDt;

    if (this._runState === 'wave_clear') {
      this._waveClearTimerSec -= safeDt;
      if (this._waveClearTimerSec <= 0) {
        this._waveClearTimerSec = 0;
        if (
          this._rogueliteEnabled &&
          this._upgradeSystem !== null &&
          DRAFT_TRIGGER_WAVES.includes(this._currentWave) &&
          this._upgradeSystem.hasEligibleCards()
        ) {
          this._upgradeSystem.openDraft();
          this._runState = 'drafting';
        } else {
          this._currentWave += 1;
          world.respawnBarrels();
          this.enqueueWave(this._currentWave);
          this._runState = 'playing';
        }
      }
      return;
    }

    // Active 'playing' state
    if (this._spawnCooldownSec > 0) {
      this._spawnCooldownSec = Math.max(0, this._spawnCooldownSec - safeDt);
    }

    while (
      this._queueLength > 0 &&
      world.getActiveEnemyCount() < MAX_ACTIVE_ENEMIES &&
      this._spawnCooldownSec <= 0
    ) {
      const archetype = this._spawnQueue[this._queueHead];
      const spawnX = this.pickSafeEnemySpawnX(archetype);
      const spawnY = this.computeSafeSpawnY(archetype, spawnX);
      const scaledHp = getWaveScaledHp(
        archetype,
        this._currentWave,
        this._rogueliteEnabled,
      );

      if (!world.spawnEnemy(archetype, spawnX, spawnY, scaledHp)) {
        break;
      }

      this._queueHead = (this._queueHead + 1) % MAX_SPAWN_QUEUE_CAPACITY;
      this._queueLength -= 1;
      this._waveSpawnedCount += 1;

      if (this._waveSpawnedCount >= INITIAL_IMMEDIATE_SPAWNS) {
        this._spawnCooldownSec = STAGGER_SPAWN_COOLDOWN_SEC;
      }
    }

    this.updateSupplyDrops(safeDt, world);

    const living = world.getLivingEnemyCount();
    this._lastLivingCount = living;

    const xpGoldMult =
      this._rogueliteEnabled && this._upgradeSystem !== null
        ? this._upgradeSystem.modifiers.xpGoldMultiplier
        : 1;

    const waveKilled = this._waveSpawnedCount - living;
    if (waveKilled > this._waveKilledCount) {
      const deltaKills = waveKilled - this._waveKilledCount;
      this._totalKilled += deltaKills;
      this._waveKilledCount = waveKilled;
      this._noKillTimerSec = 0;
      this._runGold += Math.round(ENEMY_KILL_BASE_GOLD * deltaKills * xpGoldMult);
      this._runXp += Math.round(ENEMY_KILL_BASE_XP * deltaKills * xpGoldMult);
    }

    // Week 7 hotfix: break unreachable-enemy soft-locks (e.g. an enemy stuck
    // on a platform or floating out of reach). Only fires after the whole wave
    // has spawned and nothing has died for a long time, so normal waves are
    // never cut short.
    if (
      this._queueLength === 0 &&
      living > 0 &&
      this._noKillTimerSec >= ANTI_STALL_NO_KILL_SEC &&
      world.forceClearStuckEnemies !== undefined
    ) {
      if (world.forceClearStuckEnemies() > 0) {
        this._noKillTimerSec = 0;
      }
    }

    if (this._queueLength === 0 && living === 0) {
      this._runGold += Math.round(
        WAVE_CLEAR_BASE_GOLD * this._currentWave * xpGoldMult,
      );
      this._runXp += Math.round(
        WAVE_CLEAR_BASE_XP * this._currentWave * xpGoldMult,
      );
      if (this._currentWave >= TOTAL_WAVES) {
        this._runState = 'victory';
      } else {
        this._runState = 'wave_clear';
        this._waveClearTimerSec = WAVE_CLEAR_DELAY_SEC;
      }
    }
  }

  confirmDraftPick(slotIndex: number, world: WaveWorldPort): UpgradeCardId | null {
    if (this._runState !== 'drafting' || this._upgradeSystem === null) {
      return null;
    }
    const pickedId = this._upgradeSystem.pickCard(slotIndex);
    if (pickedId === null) {
      return null;
    }
    const newStackCount = this._upgradeSystem.getStackCount(pickedId);
    world.onUpgradeCardPicked?.(
      pickedId,
      newStackCount,
      this._upgradeSystem.modifiers,
    );
    world.applyUpgradeModifiers?.(this._upgradeSystem.modifiers);
    this._currentWave += 1;
    world.respawnBarrels();
    this.enqueueWave(this._currentWave);
    this._runState = 'playing';
    return pickedId;
  }

  private updateWave10Stress(dtSec: number, world: WaveWorldPort): void {
    this._currentWave = 10;
    this._runState = 'playing';

    if (world.getPlayerHpFraction() < 0.5) {
      world.healPlayerFraction(1);
    }

    const safeDt = dtSec > 0 && Number.isFinite(dtSec) ? dtSec : 0;

    if (this._spawnCooldownSec > 0) {
      this._spawnCooldownSec = Math.max(0, this._spawnCooldownSec - safeDt);
    }

    while (
      world.getActiveEnemyCount() < MAX_ACTIVE_ENEMIES &&
      this._spawnCooldownSec <= 0
    ) {
      const archetype =
        this.getActiveBoss(world) === null
          ? 'boss_dragon'
          : this.nextStressEnemyArchetype();
      const spawnX = this.pickSafeEnemySpawnX(archetype);
      const spawnY = this.computeSafeSpawnY(archetype, spawnX);
      const scaledHp = getWaveScaledHp(archetype, this._currentWave);

      if (!world.spawnEnemy(archetype, spawnX, spawnY, scaledHp)) {
        break;
      }

      this._waveSpawnedCount += 1;
      this._spawnCooldownSec = STAGGER_SPAWN_COOLDOWN_SEC;
    }

    this.updateSupplyDrops(safeDt, world);

    const living = world.getLivingEnemyCount();
    this._lastLivingCount = living;

    const waveKilled = this._waveSpawnedCount - living;
    if (waveKilled > this._waveKilledCount) {
      this._totalKilled += waveKilled - this._waveKilledCount;
      this._waveKilledCount = waveKilled;
    }
  }

  private nextStressEnemyArchetype(): EnemyArchetypeId {
    const archetype = STRESS_WAVE10_CYCLE_ROSTER[this._stressCycleIndex];
    this._stressCycleIndex =
      (this._stressCycleIndex + 1) % STRESS_WAVE10_CYCLE_ROSTER.length;
    return archetype;
  }

  private enqueueWave(wave: number): void {
    this._queueHead = 0;
    this._queueLength = 0;
    this._waveSpawnedCount = 0;
    this._waveKilledCount = 0;
    this._lastLivingCount = 0;
    this._spawnCooldownSec = 0;
    this._noKillTimerSec = 0;

    const entry = WAVE_SCHEDULE[wave - 1];
    if (entry === undefined) {
      return;
    }

    for (let i = 0; i < entry.spawns.length; i++) {
      const spec = entry.spawns[i];
      for (let c = 0; c < spec.count; c++) {
        if (this._queueLength >= MAX_SPAWN_QUEUE_CAPACITY) {
          break;
        }
        const writeIdx =
          (this._queueHead + this._queueLength) % MAX_SPAWN_QUEUE_CAPACITY;
        this._spawnQueue[writeIdx] = spec.archetype;
        this._queueLength += 1;
      }
    }
  }

  private updateSupplyDrops(dtSec: number, world: WaveWorldPort): void {
    this._supplyDropTimerSec -= dtSec;
    if (this._supplyDropTimerSec <= 0) {
      this._supplyDropTimerSec = this.rollSupplyInterval();
      this.trySpawnSupplyDrop();
    }

    let hasActiveDrop = false;
    for (let i = 0; i < MAX_ACTIVE_SUPPLY_DROPS; i++) {
      if (this._supplyDrops[i].active) {
        hasActiveDrop = true;
        break;
      }
    }
    if (!hasActiveDrop) {
      return;
    }

    const pickupRadiusSq = SUPPLY_PICKUP_RADIUS_M * SUPPLY_PICKUP_RADIUS_M;
    const magnetRadiusM =
      this._rogueliteEnabled && this._upgradeSystem !== null
        ? this._upgradeSystem.modifiers.magnetRadiusM
        : 0;
    const magnetSpeedMps =
      this._rogueliteEnabled && this._upgradeSystem !== null
        ? this._upgradeSystem.modifiers.magnetSpeedMps
        : 0;
    const magnetRadiusSq = magnetRadiusM * magnetRadiusM;

    for (let i = 0; i < MAX_ACTIVE_SUPPLY_DROPS; i++) {
      const drop = this._supplyDrops[i];
      if (!drop.active) {
        continue;
      }

      const prevY = drop.y;
      drop.vy = Math.max(-SUPPLY_MAX_FALL_SPEED_MPS, drop.vy + GRAVITY_Y * dtSec);
      drop.y += drop.vy * dtSec;

      let landed = false;
      for (let p = 0; p < ARENA_PLATFORMS.length; p++) {
        const plat = ARENA_PLATFORMS[p];
        const halfW = plat.width * 0.5;
        const restY = plat.centerY + plat.height * 0.5 + SUPPLY_REST_RADIUS_M;
        if (
          drop.x >= plat.centerX - halfW &&
          drop.x <= plat.centerX + halfW &&
          prevY >= restY &&
          drop.y <= restY
        ) {
          drop.y = restY;
          drop.vy = 0;
          landed = true;
          break;
        }
      }

      if (!landed) {
        const floorRestY = ARENA_FLOOR_Y_M + SUPPLY_REST_RADIUS_M;
        if (drop.y <= floorRestY) {
          drop.y = floorRestY;
          drop.vy = 0;
        }
      }

      const hasPlayerPos =
        world.getClosestPlayerPosition !== undefined
          ? world.getClosestPlayerPosition(
              drop.x,
              drop.y,
              this._playerPosScratch,
            )
          : world.getPlayerPosition(this._playerPosScratch);
      if (hasPlayerPos) {
        if (magnetRadiusM > 0 && magnetSpeedMps > 0) {
          const mdx = this._playerPosScratch.x - drop.x;
          const mdy = this._playerPosScratch.y - drop.y;
          const distSq = mdx * mdx + mdy * mdy;
          if (distSq > 0.0001 && distSq <= magnetRadiusSq) {
            const dist = Math.sqrt(distSq);
            const stepDist = Math.min(dist, magnetSpeedMps * dtSec);
            drop.x += (mdx / dist) * stepDist;
            drop.y += (mdy / dist) * stepDist;
            drop.vy = 0;
            if (drop.x < ARENA_LEFT_WALL_X_M + SUPPLY_REST_RADIUS_M) {
              drop.x = ARENA_LEFT_WALL_X_M + SUPPLY_REST_RADIUS_M;
            } else if (drop.x > ARENA_RIGHT_WALL_X_M - SUPPLY_REST_RADIUS_M) {
              drop.x = ARENA_RIGHT_WALL_X_M - SUPPLY_REST_RADIUS_M;
            }
            if (drop.y < ARENA_FLOOR_Y_M + SUPPLY_REST_RADIUS_M) {
              drop.y = ARENA_FLOOR_Y_M + SUPPLY_REST_RADIUS_M;
            }
          }
        }
        const dx = this._playerPosScratch.x - drop.x;
        const dy = this._playerPosScratch.y - drop.y;
        if (dx * dx + dy * dy <= pickupRadiusSq) {
          drop.active = false;
          if (drop.kind === 'healing_apple') {
            const healed = world.healPlayerFraction(SUPPLY_HEAL_FRACTION);
            this.pushSupplyEvent('heal_pickup', drop.kind, drop.x, drop.y, healed);
          } else {
            const hitCount = world.triggerShockwave(
              drop.x,
              drop.y,
              SHOCKWAVE_BOMB_RADIUS_M,
              SHOCKWAVE_BOMB_DAMAGE,
              SHOCKWAVE_BOMB_IMPULSE,
            );
            this.pushSupplyEvent(
              'shockwave_trigger',
              drop.kind,
              drop.x,
              drop.y,
              hitCount,
            );
          }
        }
      }
    }
  }

  private trySpawnSupplyDrop(): void {
    let freeSlot: MutableSupplyDropItem | null = null;
    for (let i = 0; i < MAX_ACTIVE_SUPPLY_DROPS; i++) {
      if (!this._supplyDrops[i].active) {
        freeSlot = this._supplyDrops[i];
        break;
      }
    }
    if (freeSlot === null) {
      return;
    }

    const kind: SupplyDropKind =
      this.nextRand() < 0.5 ? 'healing_apple' : 'shockwave_bomb';
    const spawnX = this.pickSafeSpawnX();
    const spawnY = SUPPLY_SPAWN_Y_M;

    freeSlot.id = this._nextSupplyDropId++;
    freeSlot.kind = kind;
    freeSlot.x = spawnX;
    freeSlot.y = spawnY;
    freeSlot.vy = 0;
    freeSlot.active = true;

    this.pushSupplyEvent('spawn', kind, spawnX, spawnY, 0);
  }

  private pushSupplyEvent(
    kind: SupplyEventKind,
    dropKind: SupplyDropKind,
    worldX: number,
    worldY: number,
    amount: number,
  ): void {
    if (this._supplyEventCount >= MAX_SUPPLY_EVENTS) {
      return;
    }
    const ev = this._supplyEvents[this._supplyEventCount];
    ev.kind = kind;
    ev.dropKind = dropKind;
    ev.worldX = worldX;
    ev.worldY = worldY;
    ev.amount = amount;
    this._supplyEventCount += 1;
  }

  private rollSupplyInterval(): number {
    const span = this._supplyMaxIntervalSec - this._supplyMinIntervalSec;
    return this._supplyMinIntervalSec + this.nextRand() * span;
  }

  private pickSafeSpawnX(): number {
    const useLeft = this.nextRand() < 0.5;
    const t = this.nextRand();
    if (useLeft) {
      return (
        LEFT_SAFE_SPAWN_MIN_X +
        t * (LEFT_SAFE_SPAWN_MAX_X - LEFT_SAFE_SPAWN_MIN_X)
      );
    }
    return (
      RIGHT_SAFE_SPAWN_MIN_X +
      t * (RIGHT_SAFE_SPAWN_MAX_X - RIGHT_SAFE_SPAWN_MIN_X)
    );
  }

  private pickSafeEnemySpawnX(archetype: EnemyArchetypeId): number {
    const cfg = ENEMY_ARCHETYPES[archetype];
    if (!cfg.isFlying && cfg.scale > TALL_GROUND_SCALE_THRESHOLD) {
      const idx = Math.min(
        CLEAR_FLOOR_SPAWN_RANGES.length - 1,
        Math.floor(this.nextRand() * CLEAR_FLOOR_SPAWN_RANGES.length),
      );
      const range = CLEAR_FLOOR_SPAWN_RANGES[idx];
      return range[0] + this.nextRand() * (range[1] - range[0]);
    }
    return this.pickSafeSpawnX();
  }

  private computeSafeSpawnY(
    archetype: EnemyArchetypeId,
    spawnX: number,
  ): number {
    const cfg = ENEMY_ARCHETYPES[archetype];
    const maxSafeY = ARENA_CEILING_Y_M - 1.5 * cfg.scale;

    if (cfg.isFlying) {
      const platformClearY = 4.3 + 1.6 * cfg.scale + cfg.hoverHeightM;
      const rawFlyingY = Math.max(MIN_FLYING_SPAWN_Y_M, platformClearY);
      return rawFlyingY > maxSafeY ? maxSafeY : rawFlyingY;
    }

    let rawY = ARENA_FLOOR_Y_M + 1.6 * cfg.scale;
    const xPad = 0.3 * cfg.scale;
    const topReach = 1.25 * cfg.scale;
    for (let i = 0; i < ARENA_PLATFORMS.length; i++) {
      const plat = ARENA_PLATFORMS[i];
      const halfW = plat.width * 0.5 + xPad;
      const platBottomY = plat.centerY - plat.height * 0.5;
      const platTopY = plat.centerY + plat.height * 0.5;
      if (
        spawnX >= plat.centerX - halfW &&
        spawnX <= plat.centerX + halfW &&
        rawY + topReach >= platBottomY
      ) {
        rawY = platTopY + 1.4 * cfg.scale;
        break;
      }
    }

    return rawY > maxSafeY ? maxSafeY : rawY;
  }

  private nextRand(): number {
    const v = this._rng();
    if (!Number.isFinite(v)) {
      return 0;
    }
    return v < 0 ? 0 : v >= 1 ? 0.999999 : v;
  }
}
