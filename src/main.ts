import {
  MAX_ACTIVE_RAGDOLLS,
  MAX_IMPACT_EVENTS_PER_STEP,
  POSITION_ITERATIONS,
  VELOCITY_ITERATIONS,
} from './config/constants';
import { FixedTimestep } from './core/FixedTimestep';
import { createEmptyInputState, InputManager } from './core/InputManager';
import { ImpactEvent, PhysicsWorld, PhysicsWorldOptions } from './core/PhysicsWorld';
import { ArenaScene } from './scenes/ArenaScene';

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
}

declare global {
  interface Window {
    __WOBBLE_STATE__?: WobbleDebugState;
  }
}

const IMPACT_BUFFER_CAPACITY = MAX_IMPACT_EVENTS_PER_STEP * 4;

function parseStressWorldOptions(): PhysicsWorldOptions | undefined {
  if (typeof window === 'undefined') {
    return undefined;
  }
  const stressParam = new URLSearchParams(window.location.search).get('stress');
  if (stressParam === null) {
    return undefined;
  }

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

  if (totalRagdolls === null) {
    return undefined;
  }

  return {
    dummyCount: totalRagdolls - 1,
    continuousCollision: true,
  };
}

async function bootstrap(): Promise<void> {
  const mountElement = document.getElementById('app');
  if (mountElement === null) {
    return;
  }

  const inputManager = new InputManager();
  const stressOptions = parseStressWorldOptions();
  const physicsWorld =
    stressOptions !== undefined
      ? new PhysicsWorld(stressOptions)
      : new PhysicsWorld();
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

  let bufferedImpactCount = 0;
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
  };
  window.__WOBBLE_STATE__ = debugState;

  const onFixedStep = (dtSec: number): number => {
    inputManager.pollInput(inputState);
    physicsWorld.applyInput(inputState);
    const stepOut = physicsWorld.step(
      dtSec,
      VELOCITY_ITERATIONS,
      POSITION_ITERATIONS,
    );

    const count = stepOut.impactCount;
    for (let i = 0; i < count; i++) {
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
    hitStopRenderedThisFrame = false;

    if (inputManager.consumeResetPressed()) {
      bufferedImpactCount = 0;
      physicsWorld.resetArena();
      fixedTimestep.reset();
      arenaScene.resetEffects();
    }

    fixedTimestep.advance(rawDeltaMs, onFixedStep, onHitStopRender);

    if (!hitStopRenderedThisFrame) {
      arenaScene.render(
        physicsWorld,
        inputState,
        impactBuffer,
        bufferedImpactCount,
        smoothedFps,
      );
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

    requestAnimationFrame(frameLoop);
  };

  // Render initial frame immediately so canvas is non-blank before first rAF
  arenaScene.render(physicsWorld, inputState, impactBuffer, 0, smoothedFps);
  requestAnimationFrame(frameLoop);
}

void bootstrap();
