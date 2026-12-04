import { AudioManager, type AudioPlayOptions } from './audio/AudioManager';
import {
  BOSS_KILL_SLOW_MO_DURATION_SEC,
  BOSS_KILL_SLOW_MO_SCALE,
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
  type CombatSpecialEvent,
  CorpseFreezeSnapshot,
  DamageEvent,
  HazardEvent,
  ImpactEvent,
  KillEvent,
  type LightningArcEvent,
  PhysicsWorld,
  PhysicsWorldOptions,
} from './core/PhysicsWorld';
import { UpgradeSystem } from './gameplay/UpgradeSystem';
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
  slowMoActive: boolean;
  activeParticles: number;
  activePopups: number;
  activeFrozenCorpses: number;
  activeDebris: number;
  audioMuted: boolean;
  audioUnlocked: boolean;
  draftOpen?: boolean;
  activeUpgrades?: number;
  activeProjectiles?: number;
  runGold?: number;
}

declare global {
  interface Window {
    __WOBBLE_STATE__?: WobbleDebugState;
  }
}

type StressPreset = 'none' | 'wave10';

interface ParsedWorldOptions extends PhysicsWorldOptions {
  stressPreset: StressPreset;
}

const IMPACT_BUFFER_CAPACITY = MAX_IMPACT_EVENTS_PER_STEP * 4;
const HAZARD_BUFFER_CAPACITY = 32 * 4;
const SUPPLY_BUFFER_CAPACITY = 16 * 4;
const KILL_BUFFER_CAPACITY = MAX_ACTIVE_RAGDOLLS * 4;
const DAMAGE_BUFFER_CAPACITY = 32 * 4;
const CORPSE_FREEZE_BUFFER_CAPACITY = MAX_ACTIVE_RAGDOLLS * 4;
const LIGHTNING_ARC_BUFFER_CAPACITY = 16 * 4;
const SPECIAL_EVENT_BUFFER_CAPACITY = 32 * 4;

const HIT_SFX_CRIT_OPTIONS: AudioPlayOptions = { rate: 0.85 };
const HIT_SFX_NORMAL_OPTIONS: AudioPlayOptions = { rate: 1.05 };

function parseWorldOptions(): ParsedWorldOptions {
  if (typeof window === 'undefined') {
    return {
      mode: 'combat',
      dummyCount: 0,
      continuousCollision: false,
      stressPreset: 'none',
    };
  }

  const params = new URLSearchParams(window.location.search);
  const stressParam = params.get('stress');
  if (stressParam !== null) {
    const normalized = stressParam.trim().toLowerCase();
    if (normalized === 'wave10') {
      return {
        mode: 'combat',
        dummyCount: 0,
        continuousCollision: true,
        stressPreset: 'wave10',
      };
    }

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
        stressPreset: 'none',
      };
    }
  }

  const modeParam = params.get('mode');
  if (modeParam !== null && modeParam.trim().toLowerCase() === 'sandbox') {
    return {
      mode: 'sandbox',
      dummyCount: DEFAULT_DUMMY_COUNT,
      continuousCollision: false,
      stressPreset: 'none',
    };
  }

  return {
    mode: 'combat',
    dummyCount: 0,
    continuousCollision: false,
    stressPreset: 'none',
  };
}

async function bootstrap(): Promise<void> {
  const mountElement = document.getElementById('app');
  if (mountElement === null) {
    return;
  }

  const inputManager = new InputManager();
  const worldOptions = parseWorldOptions();
  const isWave10Stress = worldOptions.stressPreset === 'wave10';
  const physicsWorld = new PhysicsWorld(worldOptions);
  const isCombatMode = physicsWorld.arenaMode === 'combat';

  const weaponSystem = new WeaponSystem();
  const upgradeSystem = new UpgradeSystem();
  const waveManager = new WaveManager({
    upgradeSystem,
    enableRoguelite: !isWave10Stress,
  });
  if (isCombatMode) {
    physicsWorld.equipWeapon(weaponSystem.getActiveWeapon());
    if (isWave10Stress) {
      waveManager.startWave10Stress(physicsWorld);
    }
  }

  const audioManager = new AudioManager();
  const unlockAudioOnGesture = (): void => {
    audioManager.unlock();
    window.removeEventListener('pointerdown', unlockAudioOnGesture);
    window.removeEventListener('keydown', unlockAudioOnGesture);
  };
  window.addEventListener('pointerdown', unlockAudioOnGesture, { passive: true });
  window.addEventListener('keydown', unlockAudioOnGesture, { passive: true });

  const fixedTimestep = new FixedTimestep();
  const arenaScene = new ArenaScene();

  await arenaScene.init(
    mountElement,
    physicsWorld,
    inputManager,
    audioManager,
    { isWave10Stress },
  );

  const inputState = createEmptyInputState();

  const impactBuffer: ImpactEvent[] = [];
  for (let i = 0; i < IMPACT_BUFFER_CAPACITY; i++) {
    impactBuffer.push({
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

  const killBuffer: KillEvent[] = [];
  for (let i = 0; i < KILL_BUFFER_CAPACITY; i++) {
    killBuffer.push({
      fighterId: 0,
      archetype: null,
      isBoss: false,
      worldX: 0,
      worldY: 0,
    });
  }

  const damageBuffer: DamageEvent[] = [];
  for (let i = 0; i < DAMAGE_BUFFER_CAPACITY; i++) {
    damageBuffer.push({
      worldX: 0,
      worldY: 0,
      amount: 0,
      isCrit: false,
      isPlayerTarget: false,
      targetFighterId: 0,
    });
  }

  const corpseFreezeBuffer: CorpseFreezeSnapshot[] = [];
  for (let i = 0; i < CORPSE_FREEZE_BUFFER_CAPACITY; i++) {
    corpseFreezeBuffer.push({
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

  const bossInfoScratch: BossInfoSnapshot = {
    archetype: 'boss_golem',
    hp: 0,
    maxHp: 0,
  };

  const lightningArcBuffer: LightningArcEvent[] = [];
  for (let i = 0; i < LIGHTNING_ARC_BUFFER_CAPACITY; i++) {
    lightningArcBuffer.push({
      fromX: 0,
      fromY: 0,
      toX: 0,
      toY: 0,
    });
  }

  const specialEventBuffer: CombatSpecialEvent[] = [];
  for (let i = 0; i < SPECIAL_EVENT_BUFFER_CAPACITY; i++) {
    specialEventBuffer.push({
      kind: 'boss_telegraph',
      worldX: 0,
      worldY: 0,
      radiusM: 0,
      amount: 0,
      fighterId: 0,
    });
  }

  const getCardStackCount = (id: Parameters<typeof upgradeSystem.getStackCount>[0]): number =>
    upgradeSystem.getStackCount(id);

  const drainBufferedInputs = (): void => {
    inputManager.pollInput(inputState);
    inputManager.consumeResetPressed();
    inputState.moveX = 0;
    inputState.jumpPressed = false;
    inputState.resetPressed = false;
    inputState.swingTriggered = false;
    inputState.aimActive = false;
    inputState.weaponSlotPressed = 0;
  };

  arenaScene.setDraftCallbacks(
    (slotIndex: number) => {
      if (!isCombatMode || waveManager.runState !== 'drafting') {
        return;
      }
      const picked = waveManager.confirmDraftPick(slotIndex, physicsWorld);
      if (picked === null) {
        return;
      }
      audioManager.playSfx('pickup');
      arenaScene.hideDraftModal();
      drainBufferedInputs();
      fixedTimestep.reset();
    },
    () => {
      if (!isCombatMode || waveManager.runState !== 'drafting') {
        return;
      }
      upgradeSystem.requestReroll((rerolled) => {
        if (rerolled) {
          audioManager.playSfx('ui_click');
          arenaScene.showDraftModal(
            upgradeSystem.getOfferedCards(),
            getCardStackCount,
            upgradeSystem.getRerollsRemaining(),
          );
        }
      });
    },
  );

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
    killEvents: killBuffer,
    killEventCount: 0,
    damageEvents: damageBuffer,
    damageEventCount: 0,
    corpseFreezes: corpseFreezeBuffer,
    corpseFreezeCount: 0,
    isWave10Stress,
    slowMoActive: false,
    activeProjectiles: physicsWorld.activeProjectiles,
    lightningArcs: lightningArcBuffer,
    lightningArcCount: 0,
    specialEvents: specialEventBuffer,
    specialEventCount: 0,
    kineticShieldReady: physicsWorld.kineticShieldReady,
    playerStunned: physicsWorld.player.stunTimerSec > 0,
    weaponScaleMult: physicsWorld.weaponScaleMult,
    draftOfferedCards: upgradeSystem.getOfferedCards(),
    draftRerollsRemaining: upgradeSystem.getRerollsRemaining(),
    runGold: waveManager.runGold,
  };

  let bufferedImpactCount = 0;
  let bufferedHazardCount = 0;
  let bufferedSupplyCount = 0;
  let bufferedKillCount = 0;
  let bufferedDamageCount = 0;
  let bufferedCorpseFreezeCount = 0;
  let bufferedLightningArcCount = 0;
  let bufferedSpecialEventCount = 0;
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
    slowMoActive: fixedTimestep.isSlowMoActive,
    activeParticles: arenaScene.activeParticleCount,
    activePopups: arenaScene.activeDamagePopupCount,
    activeFrozenCorpses: arenaScene.activeFrozenCorpseCount,
    activeDebris: arenaScene.activeDebrisCount,
    audioMuted: audioManager.isMuted,
    audioUnlocked: audioManager.isUnlocked,
    draftOpen: false,
    activeUpgrades: upgradeSystem.getTotalStacksTaken(),
    activeProjectiles: physicsWorld.activeProjectiles.length,
    runGold: waveManager.runGold,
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
    combatRenderState.killEventCount = bufferedKillCount;
    combatRenderState.damageEventCount = bufferedDamageCount;
    combatRenderState.corpseFreezeCount = bufferedCorpseFreezeCount;
    combatRenderState.isWave10Stress = isWave10Stress;
    combatRenderState.slowMoActive = fixedTimestep.isSlowMoActive;
    combatRenderState.activeProjectiles = physicsWorld.activeProjectiles;
    combatRenderState.lightningArcCount = bufferedLightningArcCount;
    combatRenderState.specialEventCount = bufferedSpecialEventCount;
    combatRenderState.kineticShieldReady = physicsWorld.kineticShieldReady;
    combatRenderState.playerStunned = physicsWorld.player.stunTimerSec > 0;
    combatRenderState.weaponScaleMult = physicsWorld.weaponScaleMult;
    combatRenderState.draftOfferedCards = upgradeSystem.getOfferedCards();
    combatRenderState.draftRerollsRemaining = upgradeSystem.getRerollsRemaining();
    combatRenderState.runGold = waveManager.runGold;
  };

  const onFixedStep = (dtSec: number): number => {
    if (isCombatMode && waveManager.runState === 'drafting') {
      drainBufferedInputs();
      return 0;
    }

    inputManager.pollInput(inputState);

    if (isCombatMode && inputState.weaponSlotPressed !== 0) {
      const prevWeaponId = weaponSystem.activeWeaponId;
      const switched = weaponSystem.switchBySlot(inputState.weaponSlotPressed);
      if (switched !== null) {
        physicsWorld.equipWeapon(switched);
        if (switched.id !== prevWeaponId) {
          audioManager.playSfx('ui_click');
        }
      }
    }

    const wasPlayerDead = physicsWorld.isPlayerDead();

    physicsWorld.applyInput(inputState);
    const stepOut = physicsWorld.step(
      dtSec,
      VELOCITY_ITERATIONS,
      POSITION_ITERATIONS,
    );

    let playedPickupThisStep = false;
    if (isCombatMode) {
      waveManager.update(dtSec, physicsWorld);

      const supplyCount = waveManager.supplyEventCount;
      for (let i = 0; i < supplyCount; i++) {
        const src = waveManager.supplyEvents[i];
        if (
          !playedPickupThisStep &&
          (src.kind === 'heal_pickup' || src.kind === 'shockwave_trigger')
        ) {
          audioManager.playSfx('pickup');
          playedPickupThisStep = true;
        }
        if (bufferedSupplyCount < SUPPLY_BUFFER_CAPACITY) {
          const dst = supplyBuffer[bufferedSupplyCount];
          dst.kind = src.kind;
          dst.dropKind = src.dropKind;
          dst.worldX = src.worldX;
          dst.worldY = src.worldY;
          dst.amount = src.amount;
          bufferedSupplyCount += 1;
        }
      }
    }

    let hasCritOrBlast = false;
    const impactCount = stepOut.impactCount;
    for (let i = 0; i < impactCount; i++) {
      const src = stepOut.impacts[i];
      if (src.isCrit) {
        hasCritOrBlast = true;
      }
      if (bufferedImpactCount < IMPACT_BUFFER_CAPACITY) {
        const dst = impactBuffer[bufferedImpactCount];
        dst.worldX = src.worldX;
        dst.worldY = src.worldY;
        dst.intensity = src.intensity;
        dst.targetFighterId = src.targetFighterId;
        dst.damage = src.damage;
        dst.isCrit = src.isCrit;
        dst.relSpeed = src.relSpeed;
        dst.killedTarget = src.killedTarget;
        bufferedImpactCount += 1;
      }
    }

    let hasBlastHazard = false;
    const hazardCount = stepOut.hazardEventCount;
    for (let i = 0; i < hazardCount; i++) {
      const src = stepOut.hazardEvents[i];
      if (src.kind === 'barrel_explode' || src.kind === 'shockwave_blast') {
        hasBlastHazard = true;
        hasCritOrBlast = true;
      }
      if (bufferedHazardCount < HAZARD_BUFFER_CAPACITY) {
        const dst = hazardBuffer[bufferedHazardCount];
        dst.kind = src.kind;
        dst.worldX = src.worldX;
        dst.worldY = src.worldY;
        dst.intensity = src.intensity;
        dst.fighterId = src.fighterId;
        dst.hazardId = src.hazardId;
        bufferedHazardCount += 1;
      }
    }

    const killCount = stepOut.killEventCount;
    for (let i = 0; i < killCount; i++) {
      if (bufferedKillCount >= KILL_BUFFER_CAPACITY) {
        break;
      }
      const src = stepOut.killEvents[i];
      const dst = killBuffer[bufferedKillCount];
      dst.fighterId = src.fighterId;
      dst.archetype = src.archetype;
      dst.isBoss = src.isBoss;
      dst.worldX = src.worldX;
      dst.worldY = src.worldY;
      bufferedKillCount += 1;
    }

    const damageCount = stepOut.damageEventCount;
    for (let i = 0; i < damageCount; i++) {
      if (bufferedDamageCount >= DAMAGE_BUFFER_CAPACITY) {
        break;
      }
      const src = stepOut.damageEvents[i];
      const dst = damageBuffer[bufferedDamageCount];
      dst.worldX = src.worldX;
      dst.worldY = src.worldY;
      dst.amount = src.amount;
      dst.isCrit = src.isCrit;
      dst.isPlayerTarget = src.isPlayerTarget;
      dst.targetFighterId = src.targetFighterId;
      bufferedDamageCount += 1;
    }

    const corpseFreezeCount = stepOut.corpseFreezeCount;
    for (let i = 0; i < corpseFreezeCount; i++) {
      if (bufferedCorpseFreezeCount >= CORPSE_FREEZE_BUFFER_CAPACITY) {
        break;
      }
      const src = stepOut.corpseFreezes[i];
      const dst = corpseFreezeBuffer[bufferedCorpseFreezeCount];
      dst.fighterId = src.fighterId;
      dst.archetype = src.archetype;
      dst.scale = src.scale;
      dst.torsoX = src.torsoX;
      dst.torsoY = src.torsoY;
      dst.torsoAngle = src.torsoAngle;
      dst.headX = src.headX;
      dst.headY = src.headY;
      dst.headAngle = src.headAngle;
      dst.leftArmX = src.leftArmX;
      dst.leftArmY = src.leftArmY;
      dst.leftArmAngle = src.leftArmAngle;
      dst.rightArmX = src.rightArmX;
      dst.rightArmY = src.rightArmY;
      dst.rightArmAngle = src.rightArmAngle;
      dst.leftLegX = src.leftLegX;
      dst.leftLegY = src.leftLegY;
      dst.leftLegAngle = src.leftLegAngle;
      dst.rightLegX = src.rightLegX;
      dst.rightLegY = src.rightLegY;
      dst.rightLegAngle = src.rightLegAngle;
      bufferedCorpseFreezeCount += 1;
    }

    const arcCount = stepOut.lightningArcCount;
    for (let i = 0; i < arcCount; i++) {
      if (bufferedLightningArcCount >= LIGHTNING_ARC_BUFFER_CAPACITY) {
        break;
      }
      const src = stepOut.lightningArcs[i];
      const dst = lightningArcBuffer[bufferedLightningArcCount];
      dst.fromX = src.fromX;
      dst.fromY = src.fromY;
      dst.toX = src.toX;
      dst.toY = src.toY;
      bufferedLightningArcCount += 1;
    }

    const specialCount = stepOut.specialEventCount;
    for (let i = 0; i < specialCount; i++) {
      if (bufferedSpecialEventCount >= SPECIAL_EVENT_BUFFER_CAPACITY) {
        break;
      }
      const src = stepOut.specialEvents[i];
      const dst = specialEventBuffer[bufferedSpecialEventCount];
      dst.kind = src.kind;
      dst.worldX = src.worldX;
      dst.worldY = src.worldY;
      dst.radiusM = src.radiusM;
      dst.amount = src.amount;
      dst.fighterId = src.fighterId;
      bufferedSpecialEventCount += 1;
    }

    if (stepOut.bossKilledThisStep && !isWave10Stress) {
      fixedTimestep.triggerSlowMo(
        BOSS_KILL_SLOW_MO_DURATION_SEC,
        BOSS_KILL_SLOW_MO_SCALE,
      );
    }

    if (stepOut.swingTriggeredThisStep) {
      audioManager.playSfx('swing');
    }

    if (impactCount > 0 || hasBlastHazard) {
      audioManager.playSfx(
        'hit',
        hasCritOrBlast ? HIT_SFX_CRIT_OPTIONS : HIT_SFX_NORMAL_OPTIONS,
      );
    }

    const playerDiedThisStep = !wasPlayerDead && physicsWorld.isPlayerDead();
    if (killCount > 0 || playerDiedThisStep) {
      audioManager.playSfx('death');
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
    bufferedKillCount = 0;
    bufferedDamageCount = 0;
    bufferedCorpseFreezeCount = 0;
    bufferedLightningArcCount = 0;
    bufferedSpecialEventCount = 0;
    hitStopRenderedThisFrame = false;

    const isDraftingBeforeStep =
      isCombatMode && waveManager.runState === 'drafting';

    if (isDraftingBeforeStep) {
      if (!arenaScene.isDraftModalVisible()) {
        arenaScene.showDraftModal(
          upgradeSystem.getOfferedCards(),
          getCardStackCount,
          upgradeSystem.getRerollsRemaining(),
        );
      }
      drainBufferedInputs();
      fixedTimestep.reset();
    } else {
      if (arenaScene.isDraftModalVisible()) {
        arenaScene.hideDraftModal();
      }

      if (inputManager.consumeResetPressed()) {
        bufferedImpactCount = 0;
        bufferedHazardCount = 0;
        bufferedSupplyCount = 0;
        bufferedKillCount = 0;
        bufferedDamageCount = 0;
        bufferedCorpseFreezeCount = 0;
        bufferedLightningArcCount = 0;
        bufferedSpecialEventCount = 0;
        physicsWorld.resetArena();
        if (isCombatMode) {
          weaponSystem.reset();
          if (isWave10Stress) {
            waveManager.startWave10Stress(physicsWorld);
          } else {
            waveManager.startRun();
          }
          physicsWorld.equipWeapon(weaponSystem.getActiveWeapon());
        }
        fixedTimestep.reset();
        arenaScene.resetEffects();
        arenaScene.hideDraftModal();
      }

      fixedTimestep.advance(rawDeltaMs, onFixedStep, onHitStopRender);

      if (isCombatMode && waveManager.runState === 'drafting') {
        if (!arenaScene.isDraftModalVisible()) {
          arenaScene.showDraftModal(
            upgradeSystem.getOfferedCards(),
            getCardStackCount,
            upgradeSystem.getRerollsRemaining(),
          );
        }
        drainBufferedInputs();
        fixedTimestep.reset();
      }
    }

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
    debugState.slowMoActive = fixedTimestep.isSlowMoActive;
    debugState.activeParticles = arenaScene.activeParticleCount;
    debugState.activePopups = arenaScene.activeDamagePopupCount;
    debugState.activeFrozenCorpses = arenaScene.activeFrozenCorpseCount;
    debugState.activeDebris = arenaScene.activeDebrisCount;
    debugState.audioMuted = audioManager.isMuted;
    debugState.audioUnlocked = audioManager.isUnlocked;
    debugState.draftOpen = isCombatMode && waveManager.runState === 'drafting';
    debugState.activeUpgrades = upgradeSystem.getTotalStacksTaken();
    debugState.activeProjectiles = physicsWorld.activeProjectiles.length;
    debugState.runGold = waveManager.runGold;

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
