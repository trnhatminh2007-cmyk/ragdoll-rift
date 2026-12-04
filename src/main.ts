import {
  DEFAULT_DUMMY_COUNT,
  MAX_ACTIVE_RAGDOLLS,
  MAX_IMPACT_EVENTS_PER_STEP,
  POSITION_ITERATIONS,
  VELOCITY_ITERATIONS,
  type WeaponId,
} from './config/constants';
import { FixedTimestep } from './core/FixedTimestep';
import { createEmptyInputState, InputManager } from './core/InputManager';
import {
  ArenaMode,
  HazardEvent,
  ImpactEvent,
  PhysicsWorld,
  PhysicsWorldOptions,
} from './core/PhysicsWorld';
import { TOTAL_WAVES, WaveManager } from './gameplay/WaveManager';
import type {
  BossInfoSnapshot,
  RunState,
  SupplyEvent,
} from './gameplay/WaveTypes';
import { WeaponSystem } from './gameplay/WeaponSystem';
import { ArenaScene, CombatSceneRenderState } from './scenes/ArenaScene';

export interface WobbleDebugState {
  fps: number;
  playerX: number;
  playerY: number;
  dummyKnockTotal: number;
  hitStopActive: boolean;
  fixedSteps: number;
  activeRagdolls: number;
  bodyCount: number;
  stressMode: boolean;
  mode: ArenaMode;
  wave: number;
  enemiesLeft: number;
  playerHp: number;
  playerMaxHp: number;
  activeWeaponId: WeaponId;
  runState: RunState;
  totalKilled: number;
}

declare global {
  interface Window {
    __WOBBLE_STATE__?: WobbleDebugState;
  }
}

const IMPACT_BUFFER_CAPACITY = MAX_IMPACT_EVENTS_PER_STEP * 4;
const HAZARD_BUFFER_CAPACITY = 32 * 4;
const SUPPLY_BUFFER_CAPACITY = 16 * 4;

function parseWorldOptions(): PhysicsWorldOptions {
  if (typeof window === 'undefined') {
    return { mode: 'combat', dummyCount: 0, continuousCollision: false };
  }

  const params = new URLSearchParams(window.location.search);
  const stressParam = params.get('stress');
  if (stressParam !== null) {
    const normalized = stressParam.trim().toLowerCase();
    let totalRagdolls: number | null = null;

    if (normalized === 'true') {
      totalRagdolls = MAX_ACTIVE_RAGDOLLS;
    } else if (/^\d+$/.test(normalized)) {
      const parsed = Number.parseInt(normalized, 10);
      if (parsed >= 2) {
        totalRagdolls = Math.min(parsed, MAX_ACTIVE_RAGDOLLS);
      }
    }

    if (totalRagdolls !== null) {
      return {
        mode: 'sandbox',
        dummyCount: totalRagdolls - 1,
        continuousCollision: true,
      };
    }
  }

  const modeParam = params.get('mode');
  if (modeParam !== null && modeParam.trim().toLowerCase() === 'sandbox') {
    return {
      mode: 'sandbox',
      dummyCount: DEFAULT_DUMMY_COUNT,
      continuousCollision: false,
    };
  }

  return {
    mode: 'combat',
    dummyCount: 0,
    continuousCollision: false,
  };
}

async function bootstrap(): Promise<void> {
  const mountElement = document.getElementById('app');
  if (mountElement === null) {
    return;
  }

  const inputManager = new InputManager();
  const worldOptions = parseWorldOptions();
  const physicsWorld = new PhysicsWorld(worldOptions);
  const isCombatMode = physicsWorld.arenaMode === 'combat';

  const weaponSystem = new WeaponSystem();
  const waveManager = new WaveManager();
  if (isCombatMode) {
    physicsWorld.equipWeapon(weaponSystem.getActiveWeapon());
  }

  const fixedTimestep = new FixedTimestep();
  const arenaScene = new ArenaScene();

  await arenaScene.init(mountElement, physicsWorld, inputManager);

  const inputState = createEmptyInputState();

  const impactBuffer: ImpactEvent[] = [];
  for (let i = 0; i < IMPACT_BUFFER_CAPACITY; i++) {
    impactBuffer.push({
      worldX: 0,
      worldY: 0,
      intensity: 0,
      targetFighterId: 0,
    });
  }

  const hazardBuffer: HazardEvent[] = [];
  for (let i = 0; i < HAZARD_BUFFER_CAPACITY; i++) {
    hazardBuffer.push({
      kind: 'bounce',
      worldX: 0,
      worldY: 0,
      intensity: 0,
      fighterId: 0,
      hazardId: '',
    });
  }

  const supplyBuffer: SupplyEvent[] = [];
  for (let i = 0; i < SUPPLY_BUFFER_CAPACITY; i++) {
    supplyBuffer.push({
      kind: 'spawn',
      dropKind: 'healing_apple',
      worldX: 0,
      worldY: 0,
      amount: 0,
    });
  }

  const bossInfoScratch: BossInfoSnapshot = {
    archetype: 'boss_golem',
    hp: 0,
    maxHp: 0,
  };

  const combatRenderState: CombatSceneRenderState = {
    wave: waveManager.currentWave,
    totalWaves: TOTAL_WAVES,
    enemiesRemaining: waveManager.enemiesRemaining,
    totalKilled: waveManager.totalKilled,
    runState: waveManager.runState,
    activeWeaponId: weaponSystem.activeWeaponId,
    activeBoss: null,
    hazardEvents: hazardBuffer,
    hazardEventCount: 0,
    supplyDrops: waveManager.supplyDrops,
    supplyEvents: supplyBuffer,
    supplyEventCount: 0,
  };

  let bufferedImpactCount = 0;
  let bufferedHazardCount = 0;
  let bufferedSupplyCount = 0;
  let totalFixedSteps = 0;
  let smoothedFps = 60;
  let fpsFrameCount = 0;
  let fpsWindowStartMs = performance.now();
  let lastFrameMs = fpsWindowStartMs;
  let hitStopRenderedThisFrame = false;

  const debugState: WobbleDebugState = {
    fps: 60,
    playerX: physicsWorld.player.bodies.torso.getPosition().x,
    playerY: physicsWorld.player.bodies.torso.getPosition().y,
    dummyKnockTotal: 0,
    hitStopActive: false,
    fixedSteps: 0,
    activeRagdolls: physicsWorld.allFighters.length,
    bodyCount: physicsWorld.getBodySnapshotCount(),
    stressMode: physicsWorld.isStressMode,
    mode: physicsWorld.arenaMode,
    wave: isCombatMode ? waveManager.currentWave : 1,
    enemiesLeft: isCombatMode
      ? waveManager.enemiesRemaining
      : physicsWorld.dummies.length,
    playerHp: physicsWorld.player.hp,
    playerMaxHp: physicsWorld.player.maxHp,
    activeWeaponId: weaponSystem.activeWeaponId,
    runState: isCombatMode ? waveManager.runState : 'playing',
    totalKilled: isCombatMode ? waveManager.totalKilled : 0,
  };
  window.__WOBBLE_STATE__ = debugState;

  const syncCombatRenderState = (): void => {
    combatRenderState.wave = waveManager.currentWave;
    combatRenderState.totalWaves = TOTAL_WAVES;
    combatRenderState.enemiesRemaining = waveManager.enemiesRemaining;
    combatRenderState.totalKilled = waveManager.totalKilled;
    combatRenderState.runState = waveManager.runState;
    combatRenderState.activeWeaponId = weaponSystem.activeWeaponId;
    combatRenderState.activeBoss = waveManager.getActiveBoss(
      physicsWorld,
      bossInfoScratch,
    );
    combatRenderState.hazardEventCount = bufferedHazardCount;
    combatRenderState.supplyEventCount = bufferedSupplyCount;
  };

  const onFixedStep = (dtSec: number): number => {
    inputManager.pollInput(inputState);

    if (isCombatMode && inputState.weaponSlotPressed !== 0) {
      const switched = weaponSystem.switchBySlot(inputState.weaponSlotPressed);
      if (switched !== null) {
        physicsWorld.equipWeapon(switched);
      }
    }

    physicsWorld.applyInput(inputState);
    const stepOut = physicsWorld.step(
      dtSec,
      VELOCITY_ITERATIONS,
      POSITION_ITERATIONS,
    );

    if (isCombatMode) {
      waveManager.update(dtSec, physicsWorld);

      const supplyCount = waveManager.supplyEventCount;
      for (let i = 0; i < supplyCount; i++) {
        if (bufferedSupplyCount >= SUPPLY_BUFFER_CAPACITY) {
          break;
        }
        const src = waveManager.supplyEvents[i];
        const dst = supplyBuffer[bufferedSupplyCount];
        dst.kind = src.kind;
        dst.dropKind = src.dropKind;
        dst.worldX = src.worldX;
        dst.worldY = src.worldY;
        dst.amount = src.amount;
        bufferedSupplyCount += 1;
      }
    }

    const impactCount = stepOut.impactCount;
    for (let i = 0; i < impactCount; i++) {
      if (bufferedImpactCount >= IMPACT_BUFFER_CAPACITY) {
        break;
      }
      const src = stepOut.impacts[i];
      const dst = impactBuffer[bufferedImpactCount];
      dst.worldX = src.worldX;
      dst.worldY = src.worldY;
      dst.intensity = src.intensity;
      dst.targetFighterId = src.targetFighterId;
      bufferedImpactCount += 1;
    }

    const hazardCount = stepOut.hazardEventCount;
    for (let i = 0; i < hazardCount; i++) {
      if (bufferedHazardCount >= HAZARD_BUFFER_CAPACITY) {
        break;
      }
      const src = stepOut.hazardEvents[i];
      const dst = hazardBuffer[bufferedHazardCount];
      dst.kind = src.kind;
      dst.worldX = src.worldX;
      dst.worldY = src.worldY;
      dst.intensity = src.intensity;
      dst.fighterId = src.fighterId;
      dst.hazardId = src.hazardId;
      bufferedHazardCount += 1;
    }

    totalFixedSteps += 1;
    return stepOut.hitStopTriggeredMs;
  };

  const onHitStopRender = (clampedDeltaMs: number): void => {
    hitStopRenderedThisFrame = true;
    arenaScene.renderHitStopEffects(clampedDeltaMs);
  };

  const onVisibilityChange = (): void => {
    if (document.hidden) {
      lastFrameMs = 0;
      fixedTimestep.reset();
    } else {
      const now = performance.now();
      lastFrameMs = now;
      fpsWindowStartMs = now;
      fpsFrameCount = 0;
    }
  };

  document.addEventListener('visibilitychange', onVisibilityChange);

  const frameLoop = (nowMs: number): void => {
    if (lastFrameMs <= 0) {
      lastFrameMs = nowMs;
      fpsWindowStartMs = nowMs;
      fpsFrameCount = 0;
      requestAnimationFrame(frameLoop);
      return;
    }

    const rawDeltaMs = nowMs - lastFrameMs;
    lastFrameMs = nowMs;

    fpsFrameCount += 1;
    const fpsWindowElapsedMs = nowMs - fpsWindowStartMs;
    if (fpsWindowElapsedMs >= 250) {
      const instantFps = (fpsFrameCount * 1000) / fpsWindowElapsedMs;
      smoothedFps = smoothedFps * 0.4 + instantFps * 0.6;
      fpsWindowStartMs = nowMs;
      fpsFrameCount = 0;
    }

    bufferedImpactCount = 0;
    bufferedHazardCount = 0;
    bufferedSupplyCount = 0;
    hitStopRenderedThisFrame = false;

    if (inputManager.consumeResetPressed()) {
      bufferedImpactCount = 0;
      bufferedHazardCount = 0;
      bufferedSupplyCount = 0;
      physicsWorld.resetArena();
      if (isCombatMode) {
        weaponSystem.reset();
        physicsWorld.equipWeapon(weaponSystem.getActiveWeapon());
        waveManager.startRun();
      }
      fixedTimestep.reset();
      arenaScene.resetEffects();
    }

    fixedTimestep.advance(rawDeltaMs, onFixedStep, onHitStopRender);

    if (!hitStopRenderedThisFrame) {
      if (isCombatMode) {
        syncCombatRenderState();
        arenaScene.render(
          physicsWorld,
          inputState,
          impactBuffer,
          bufferedImpactCount,
          smoothedFps,
          combatRenderState,
        );
      } else {
        arenaScene.render(
          physicsWorld,
          inputState,
          impactBuffer,
          bufferedImpactCount,
          smoothedFps,
        );
      }
    }

    const playerTorsoPos = physicsWorld.player.bodies.torso.getPosition();
    let knockTotal = 0;
    for (let i = 0; i < physicsWorld.dummies.length; i++) {
      knockTotal += physicsWorld.dummies[i].knockCount;
    }

    debugState.fps = Math.round(smoothedFps * 10) / 10;
    debugState.playerX = playerTorsoPos.x;
    debugState.playerY = playerTorsoPos.y;
    debugState.dummyKnockTotal = knockTotal;
    debugState.hitStopActive = fixedTimestep.hitStopRemainingMs > 0;
    debugState.fixedSteps = totalFixedSteps;
    debugState.activeRagdolls = physicsWorld.allFighters.length;
    debugState.bodyCount = physicsWorld.getBodySnapshotCount();
    debugState.stressMode = physicsWorld.isStressMode;
    debugState.mode = physicsWorld.arenaMode;
    debugState.wave = isCombatMode ? waveManager.currentWave : 1;
    debugState.enemiesLeft = isCombatMode
      ? waveManager.enemiesRemaining
      : physicsWorld.dummies.length;
    debugState.playerHp = physicsWorld.player.hp;
    debugState.playerMaxHp = physicsWorld.player.maxHp;
    debugState.activeWeaponId = weaponSystem.activeWeaponId;
    debugState.runState = isCombatMode ? waveManager.runState : 'playing';
    debugState.totalKilled = isCombatMode ? waveManager.totalKilled : 0;

    requestAnimationFrame(frameLoop);
  };

  // Render initial frame immediately so canvas is non-blank before first rAF
  if (isCombatMode) {
    syncCombatRenderState();
    arenaScene.render(
      physicsWorld,
      inputState,
      impactBuffer,
      0,
      smoothedFps,
      combatRenderState,
    );
  } else {
    arenaScene.render(physicsWorld, inputState, impactBuffer, 0, smoothedFps);
  }
  requestAnimationFrame(frameLoop);
}

void bootstrap();
