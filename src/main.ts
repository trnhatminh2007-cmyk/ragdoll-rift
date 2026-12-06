import { AudioManager, WEAPON_SWING_SFX, type AudioPlayOptions } from './audio/AudioManager';
import {
  BOSS_KILL_SLOW_MO_DURATION_SEC,
  BOSS_KILL_SLOW_MO_SCALE,
  COOP_REVIVE_HP_FRACTION,
  DEFAULT_DUMMY_COUNT,
  MAX_ACTIVE_RAGDOLLS,
  MAX_IMPACT_EVENTS_PER_STEP,
  PLAYER_SPAWN_GRACE_SEC,
  POSITION_ITERATIONS,
  VELOCITY_ITERATIONS,
  type WeaponId,
} from './config/constants';
import { FixedTimestep } from './core/FixedTimestep';
import { createEmptyInputState, InputManager } from './core/InputManager';
import {
  DEFAULT_SETTINGS,
  normalizeSettings,
  serializeSettings,
  type GameSettings,
} from './config/settings';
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
import { DuelManager } from './gameplay/DuelManager';
import { MetaProgression } from './gameplay/MetaProgression';
import { TOTAL_WAVES, WaveManager } from './gameplay/WaveManager';
import type {
  BossInfoSnapshot,
  RunState,
  SupplyEvent,
} from './gameplay/WaveTypes';
import { WeaponSystem } from './gameplay/WeaponSystem';
import { installPlaytestLog } from './playtest/PlaytestLog';
import { ArenaScene, CombatSceneRenderState } from './scenes/ArenaScene';
import {
  isTouchOnlyDevice,
  ModeSelect,
  parsePlayModeParam,
  type PlayMode,
} from './ui/ModeSelect';
import { installRotateOverlay } from './ui/RotateOverlay';
import { loadGameFonts } from './ui/fonts';
import { MetaShopModal } from './ui/MetaShopModal';
import { SettingsModal } from './ui/SettingsModal';
import {
  createSafeStorage,
  META_SAVE_KEY,
  SETTINGS_SAVE_KEY,
} from './platform/SaveStorage';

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
  player2X?: number;
  player2Y?: number;
  player2Hp?: number;
  player2MaxHp?: number;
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
  touchButtonsVisible?: boolean;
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

/**
 * Week 6: pick 1P / Versus / Co-op before the physics world exists.
 * Stress and sandbox query harnesses stay solo so existing FPS tooling and
 * tests never wait on a menu.
 */
async function resolvePlayMode(
  mountElement: HTMLElement,
  baseOptions: ParsedWorldOptions,
): Promise<PlayMode> {
  if (
    typeof window === 'undefined' ||
    baseOptions.stressPreset !== 'none' ||
    baseOptions.mode === 'sandbox'
  ) {
    return '1p';
  }

  const override = parsePlayModeParam(window.location.search);
  if (override !== null) {
    return override;
  }

  const modeSelect = new ModeSelect(mountElement);
  try {
    return await modeSelect.show();
  } finally {
    modeSelect.destroy();
  }
}

function loadSettings(raw: string | null): GameSettings {
  if (raw === null) {
    return { ...DEFAULT_SETTINGS };
  }
  try {
    return normalizeSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

async function bootstrap(): Promise<void> {
  const mountElement = document.getElementById('app');
  if (mountElement === null) {
    return;
  }

  installRotateOverlay();

  // Bake the self-hosted fonts before any Pixi Text builds its glyph atlas.
  await loadGameFonts();

  // Week 8: progression + accessibility live outside the arena. Storage is
  // wrapped so private mode / disabled cookies fall back to memory.
  const storage = createSafeStorage();
  const meta = new MetaProgression();
  meta.load(storage.read(META_SAVE_KEY));
  let settings = loadSettings(storage.read(SETTINGS_SAVE_KEY));

  const persistMeta = (): void => {
    if (!meta.isDirty) {
      return;
    }
    storage.write(META_SAVE_KEY, meta.serialize());
    meta.markClean();
  };
  const persistSettings = (): void => {
    storage.write(SETTINGS_SAVE_KEY, serializeSettings(settings));
  };

  const inputManager = new InputManager();
  inputManager.setKeyBindings(settings.keyBindings);
  const worldOptions = parseWorldOptions();
  const playMode = await resolvePlayMode(mountElement, worldOptions);
  if (playMode !== '1p') {
    worldOptions.mode = 'combat';
    worldOptions.dummyCount = 0;
    worldOptions.localMultiplayer = playMode;
  }
  const isWave10Stress = worldOptions.stressPreset === 'wave10';
  const isTwoPlayer = worldOptions.localMultiplayer !== undefined;
  const isVersus = worldOptions.localMultiplayer === 'versus';
  const isCoop = worldOptions.localMultiplayer === 'coop';
  // Week 7: opt-in local playtest metrics (`?playtest=1&label=T1`). Inert
  // without the query param, so normal builds pay nothing.
  const playtest = installPlaytestLog(window.location.search);
  const physicsWorld = new PhysicsWorld(worldOptions);
  physicsWorld.applyMetaBonuses(
    meta.getMaxHpBonusFraction(),
    meta.getKnockbackMultiplier(),
    meta.getStunResist(),
  );
  const isCombatMode = physicsWorld.arenaMode === 'combat';
  // Keep the menu's [1]/[2]/[3] keypresses out of the first gameplay step.
  inputManager.pollInput(createEmptyInputState());
  // PvP is keyboard-only: both duelists auto-aim unless P1 presses Tab.
  inputManager.setTwoPlayerEnabled(isTwoPlayer, isVersus);

  const weaponSystem = new WeaponSystem();
  weaponSystem.setLoadout(meta.getUsableWeaponIds(), meta.getRunWeaponId());
  const upgradeSystem = new UpgradeSystem();
  const waveManager = new WaveManager({
    upgradeSystem,
    enableRoguelite: !isWave10Stress,
  });
  const duelManager = isVersus ? new DuelManager() : null;
  const usesWaveRun = isCombatMode && !isVersus;
  if (isCombatMode) {
    physicsWorld.equipWeapon(weaponSystem.getActiveWeapon());
    if (isWave10Stress) {
      waveManager.startWave10Stress(physicsWorld);
    } else {
      physicsWorld.grantPlayerSpawnGrace(PLAYER_SPAWN_GRACE_SEC);
    }
  }

  const audioManager = new AudioManager({ deferHowlInit: true });
  audioManager.setSfxVolume(settings.sfxVolume);
  audioManager.setBgmVolume(settings.bgmVolume);
  audioManager.setMuted(settings.muted);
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

  arenaScene.setColorblindMode(settings.colorblindMode);
  arenaScene.setWeaponLoadout(meta.getUsableWeaponIds());

  let lastRunGoldEarned = 0;
  let runEndBanked = false;

  const refreshWeaponLoadout = (): void => {
    const def = weaponSystem.setLoadout(
      meta.getUsableWeaponIds(),
      meta.getRunWeaponId(),
    );
    arenaScene.setWeaponLoadout(meta.getUsableWeaponIds());
    if (isCombatMode) {
      physicsWorld.equipWeapon(def);
      arenaScene.applyWeaponHudImmediate(def.id);
    }
  };

  // Week 9 replaces this with the CrazyGames rewarded-ad bridge. Until then the
  // try-before-buy flow grants immediately instead of blocking the player.
  const requestRewardedAd = (onReward: () => void): void => {
    onReward();
  };

  const shopModal = new MetaShopModal(mountElement, {
    onPurchaseStat: (id) => {
      const ok = meta.purchaseStat(id);
      if (ok) {
        physicsWorld.applyMetaBonuses(
          meta.getMaxHpBonusFraction(),
          meta.getKnockbackMultiplier(),
          meta.getStunResist(),
        );
        persistMeta();
        audioManager.playSfx('pickup');
      }
      return ok;
    },
    onUnlockWeapon: (id) => {
      const ok = meta.unlockWeapon(id);
      if (ok) {
        refreshWeaponLoadout();
        persistMeta();
        audioManager.playSfx('pickup');
      }
      return ok;
    },
    onEquipWeapon: (id) => {
      if (meta.equipWeapon(id)) {
        refreshWeaponLoadout();
        persistMeta();
      }
    },
    onTrialWeapon: (id) => {
      requestRewardedAd(() => {
        if (meta.grantTrialWeapon(id)) {
          refreshWeaponLoadout();
          persistMeta();
          audioManager.playSfx('ui_click');
        }
      });
    },
    onClose: () => {
      // Returning to the game-over card: nothing to resume yet.
    },
  });

  const settingsModal = new SettingsModal(mountElement, {
    onSettingsChanged: (next) => {
      settings = next;
      persistSettings();
      audioManager.setSfxVolume(next.sfxVolume);
      audioManager.setBgmVolume(next.bgmVolume);
      audioManager.setMuted(next.muted);
      inputManager.setKeyBindings(next.keyBindings);
      arenaScene.setColorblindMode(next.colorblindMode);
    },
    onClose: () => {
      // Gameplay resumes on the next frame.
    },
    isDesktop: !isTouchOnlyDevice(),
  });

  const openSettings = (): void => {
    if (settingsModal.visible) {
      return;
    }
    settingsModal.show(settings);
  };
  const openShop = (): void => {
    if (!isCombatMode || isVersus || isWave10Stress) {
      return;
    }
    shopModal.show(meta, lastRunGoldEarned);
  };

  arenaScene.setOverlayCallbacks({
    onOpenShop: openShop,
    onOpenSettings: openSettings,
  });

  const inputState = createEmptyInputState();
  const p2InputState = createEmptyInputState();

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
    inputManager.consumeShopPressed();
    inputManager.consumeSettingsPressed();
    inputState.moveX = 0;
    inputState.jumpPressed = false;
    inputState.resetPressed = false;
    inputState.swingTriggered = false;
    inputState.aimActive = false;
    inputState.weaponSlotPressed = 0;
    if (isTwoPlayer) {
      inputManager.pollSecondPlayerInput(p2InputState);
    }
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
    runGoldEarned: lastRunGoldEarned,
    hasSecondPlayer: isTwoPlayer,
    player2Hp: physicsWorld.player2?.hp ?? 0,
    player2MaxHp: physicsWorld.player2?.maxHp ?? 1,
    isVersus,
    duelRound: duelManager?.roundNumber ?? 1,
    duelP1Wins: duelManager?.p1Wins ?? 0,
    duelP2Wins: duelManager?.p2Wins ?? 0,
    duelPhase: duelManager?.phase ?? 'fight',
    duelRoundWinner: duelManager?.roundWinner ?? 0,
    duelMatchWinner: duelManager?.matchWinner ?? 0,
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
    combatRenderState.runGoldEarned = lastRunGoldEarned;
    combatRenderState.hasSecondPlayer = isTwoPlayer;
    combatRenderState.player2Hp = physicsWorld.player2?.hp ?? 0;
    combatRenderState.player2MaxHp = physicsWorld.player2?.maxHp ?? 1;
    combatRenderState.isVersus = isVersus;
    combatRenderState.duelRound = duelManager?.roundNumber ?? 1;
    combatRenderState.duelP1Wins = duelManager?.p1Wins ?? 0;
    combatRenderState.duelP2Wins = duelManager?.p2Wins ?? 0;
    combatRenderState.duelPhase = duelManager?.phase ?? 'fight';
    combatRenderState.duelRoundWinner = duelManager?.roundWinner ?? 0;
    combatRenderState.duelMatchWinner = duelManager?.matchWinner ?? 0;
  };

  const onFixedStep = (dtSec: number): number => {
    if (isCombatMode && waveManager.runState === 'drafting') {
      drainBufferedInputs();
      return 0;
    }

    inputManager.pollInput(inputState);
    if (isTwoPlayer) {
      inputManager.pollSecondPlayerInput(p2InputState);
    }

    if (playtest !== null) {
      if (
        inputState.moveX !== 0 ||
        inputState.jumpPressed ||
        inputState.swingTriggered ||
        inputState.weaponSlotPressed !== 0 ||
        inputState.resetPressed
      ) {
        playtest.log.noteFirstInput();
      }
    }

    if (isCombatMode && inputState.weaponSlotPressed !== 0) {
      const prevWeaponId = weaponSystem.activeWeaponId;
      const switched = weaponSystem.switchBySlot(inputState.weaponSlotPressed);
      if (switched !== null) {
        physicsWorld.equipWeapon(switched);
        arenaScene.applyWeaponHudImmediate(switched.id);
        if (switched.id !== prevWeaponId) {
          audioManager.playSfx('ui_click');
        }
      }
    }

    const wasAnyPlayerDead = physicsWorld.isAnyPlayerDead();

    physicsWorld.applyInput(inputState);
    if (isTwoPlayer) {
      physicsWorld.applySecondPlayerInput(p2InputState);
    }
    const stepOut = physicsWorld.step(
      dtSec,
      VELOCITY_ITERATIONS,
      POSITION_ITERATIONS,
    );

    let playedPickupThisStep = false;
    if (usesWaveRun) {
      const runStateBeforeUpdate = waveManager.runState;
      waveManager.update(dtSec, physicsWorld);
      if (playtest !== null) {
        playtest.log.setWave(waveManager.currentWave);
        if (waveManager.runState === 'gameover') {
          playtest.log.noteEnd('death');
        } else if (waveManager.runState === 'victory') {
          playtest.log.noteEnd('victory');
        }
      }
      if (
        isCoop &&
        runStateBeforeUpdate !== 'wave_clear' &&
        waveManager.runState === 'wave_clear'
      ) {
        // Co-op: a cleared wave brings the downed teammate back into the fight.
        physicsWorld.reviveDownedPlayers(COOP_REVIVE_HP_FRACTION);
      }

      // Week 8 meta economy: bank the run's gold exactly once, at the moment
      // the run ends, so the shop can spend it between attempts.
      if (
        !runEndBanked &&
        !isWave10Stress &&
        (waveManager.runState === 'gameover' ||
          waveManager.runState === 'victory')
      ) {
        runEndBanked = true;
        lastRunGoldEarned = meta.awardRunGold(waveManager.runGold);
        // Spend any trial that was active during this run now, at the moment it
        // ends. A trial bought later in the game-over shop survives into the
        // next run because the next run-end clears it, not the restart.
        meta.endRun();
        persistMeta();
        combatRenderState.runGoldEarned = lastRunGoldEarned;
      }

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

    if (duelManager !== null) {
      const p1 = physicsWorld.player;
      const p2 = physicsWorld.player2;
      if (p2 !== null) {
        const duelUpdate = duelManager.update(
          dtSec,
          !p1.dead && p1.hp > 0,
          !p2.dead && p2.hp > 0,
        );
        if (duelUpdate !== null) {
          if (duelUpdate.nextRoundStarted) {
            physicsWorld.resetPlayersForDuel();
          }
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
      audioManager.playSfx(
        WEAPON_SWING_SFX[weaponSystem.activeWeaponId] ?? 'swing_knight_sword',
      );
    }

    if (impactCount > 0 || hasBlastHazard) {
      audioManager.playSfx(
        'hit',
        hasCritOrBlast ? HIT_SFX_CRIT_OPTIONS : HIT_SFX_NORMAL_OPTIONS,
      );
    }

    const playerDiedThisStep =
      !wasAnyPlayerDead && physicsWorld.isAnyPlayerDead();
    if (killCount > 0 || playerDiedThisStep) {
      audioManager.playSfx('death');
    }
    if (playerDiedThisStep && playtest !== null) {
      playtest.log.noteDeath();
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
      if (playtest !== null) {
        playtest.log.noteFps(instantFps);
      }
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

    // Week 8: hotkeys for the meta shop / settings. Shop only between runs so
    // it cannot be used as a mid-fight pause. Opening either panel pauses the
    // simulation.
    if (!shopModal.visible && !settingsModal.visible) {
      if (inputManager.consumeSettingsPressed()) {
        openSettings();
      }
      if (
        inputManager.consumeShopPressed() &&
        isCombatMode &&
        !isVersus &&
        !isWave10Stress &&
        (waveManager.runState === 'gameover' ||
          waveManager.runState === 'victory')
      ) {
        openShop();
      }
    }

    if (shopModal.visible || settingsModal.visible) {
      drainBufferedInputs();
      fixedTimestep.reset();
    } else if (isDraftingBeforeStep) {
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
        if (playtest !== null) {
          playtest.log.noteRestart();
        }
        // Gold was banked (and the previous trial spent) when this run ended;
        // if the player abandons a live run instead, spend the trial now so it
        // cannot be reused. The next run re-applies the loadout, including any
        // trial bought in the game-over shop.
        if (usesWaveRun && !runEndBanked) {
          meta.endRun();
          persistMeta();
        }
        runEndBanked = false;
        lastRunGoldEarned = 0;
        combatRenderState.runGoldEarned = 0;
        bufferedImpactCount = 0;
        bufferedHazardCount = 0;
        bufferedSupplyCount = 0;
        bufferedKillCount = 0;
        bufferedDamageCount = 0;
        bufferedCorpseFreezeCount = 0;
        bufferedLightningArcCount = 0;
        bufferedSpecialEventCount = 0;
        if (duelManager !== null) {
          duelManager.reset();
        }
        physicsWorld.resetArena();
        if (usesWaveRun) {
          if (isWave10Stress) {
            waveManager.startWave10Stress(physicsWorld);
          } else {
            waveManager.startRun();
          }
          weaponSystem.setLoadout(
            meta.getUsableWeaponIds(),
            meta.getRunWeaponId(),
          );
          arenaScene.setWeaponLoadout(meta.getUsableWeaponIds());
          physicsWorld.equipWeapon(weaponSystem.getActiveWeapon());
          arenaScene.applyWeaponHudImmediate(weaponSystem.activeWeaponId);
          if (!isWave10Stress) {
            physicsWorld.grantPlayerSpawnGrace(PLAYER_SPAWN_GRACE_SEC);
          }
        } else if (isVersus) {
          weaponSystem.reset();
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
    const p2 = physicsWorld.player2;
    if (p2 !== null) {
      const p2Pos = p2.bodies.torso.getPosition();
      debugState.player2X = Math.round(p2Pos.x * 100) / 100;
      debugState.player2Y = Math.round(p2Pos.y * 100) / 100;
      debugState.player2Hp = p2.hp;
      debugState.player2MaxHp = p2.maxHp;
    }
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
    debugState.touchButtonsVisible = arenaScene.touchButtonsVisible;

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
  // Week 7 playtest: the first frame is on screen now, start the latency clock.
  if (playtest !== null) {
    playtest.log.noteReady();
  }
  requestAnimationFrame(frameLoop);
}

void bootstrap();
