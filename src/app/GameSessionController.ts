import { AudioManager } from '../audio/AudioManager';
import {
  DEFAULT_SETTINGS,
  serializeSettings,
  type GameSettings,
} from '../config/settings';
import { STRINGS } from '../config/strings';
import { DEFAULT_MAP_ID, type MapId } from '../config/maps';
import { WEAPONS, WEAPON_SLOT_ORDER, type WeaponId } from '../config/weapons';
import { ULTIMATE_MAX } from '../config/constants';
import { FixedTimestep } from '../core/FixedTimestep';
import { createEmptyInputState, InputManager } from '../core/InputManager';
import { PhysicsWorld } from '../core/PhysicsWorld';
import { DuelManager } from '../gameplay/DuelManager';
import { LoadoutState } from '../gameplay/LoadoutState';
import { TrainingDummy, type TrainingDummyMode } from '../gameplay/TrainingDummy';
import { WeaponSystem } from '../gameplay/WeaponSystem';
import { WeaponUnlocks } from '../gameplay/WeaponUnlocks';
import type { BotDifficulty } from '../gameplay/BotAi';
import { OnlineBotAi } from '../net/OnlineBotAi';
import { OnlineClient } from '../net/OnlineClient';
import { SnapshotInterpolator } from '../net/SnapshotInterpolator';
import { ArenaScene, type CombatSceneRenderState } from '../scenes/ArenaScene';
import { CrazyManager } from '../sdk/CrazyManager';
import { Telemetry } from '../sdk/Telemetry';
import {
  CONTROL_HINT_SEEN_KEY,
  createHybridStorage,
  ONBOARDING_SAVE_KEY,
  SETTINGS_SAVE_KEY,
  WEAPON_UNLOCK_SAVE_KEY,
  type KeyValueStore,
} from '../platform/SaveStorage';
import { loadGameFonts } from '../ui/fonts';
import { ArmoryModal } from '../ui/ArmoryModal';
import { HomeHubOverlay } from '../ui/HomeHubOverlay';
import { LoadoutScreen } from '../ui/LoadoutScreen';
import { OnboardingOverlay } from '../ui/OnboardingOverlay';
import { OnlineLobbyModal } from '../ui/OnlineLobbyModal';
import { PauseModal } from '../ui/PauseModal';
import { installRotateOverlay } from '../ui/RotateOverlay';
import { SettingsModal } from '../ui/SettingsModal';
import { TrainingToolbar } from '../ui/TrainingToolbar';
import { showToast } from '../ui/toast';
import { isTouchOnlyDevice } from '../ui/touch';
import { CombatLoop } from './CombatLoop';
import { loadSettings, parseWorldOptions } from './worldOptions';

/**
 * PvP session owner.
 *
 * Boots the duel world, Pixi arena, HUD, CrazyGames SDK and telemetry, then
 * hands the fixed-step loop to `CombatLoop`. Everything that changes *between*
 * matches (round resets, rematch, main menu, pause, settings) lives here.
 */
export class GameSessionController {
  private readonly mountElement: HTMLElement;
  private storage: KeyValueStore = createHybridStorage(null);
  private readonly crazy = new CrazyManager();
  private telemetry = new Telemetry({
    buildVersion: '0.1.0',
    autoStart: false,
    fetchImpl: null,
    sendBeacon: null,
  });

  private settings: GameSettings = { ...DEFAULT_SETTINGS };
  private inputManager!: InputManager;
  private physicsWorld!: PhysicsWorld;
  private weaponSystem!: WeaponSystem;
  private duelManager!: DuelManager;
  private arenaScene!: ArenaScene;
  private audioManager!: AudioManager;
  private fixedTimestep!: FixedTimestep;
  private loop!: CombatLoop;
  private combatRenderState!: CombatSceneRenderState;

  private settingsModal!: SettingsModal;
  private pauseModal!: PauseModal;
  private armoryModal!: ArmoryModal;
  private loadoutScreen!: LoadoutScreen;
  private onlineLobbyModal!: OnlineLobbyModal;
  private homeHub: HomeHubOverlay | null = null;
  private onboarding: OnboardingOverlay | null = null;
  private screenCurtain: HTMLDivElement | null = null;
  private readonly unlocks = new WeaponUnlocks();
  private readonly loadout = new LoadoutState();
  private readonly onlineClient = new OnlineClient();
  private readonly interpolator = new SnapshotInterpolator();
  private readonly botAi = new OnlineBotAi();
  private readonly trainingDummy = new TrainingDummy();
  private trainingToolbar: TrainingToolbar | null = null;
  private sessionMode: 'local' | 'vs_ai' | 'training' | 'online' = 'local';
  private botDifficulty: BotDifficulty = 'normal';
  private onlineFlowMode: 'none' | 'human' | 'bot' = 'none';
  private onlineLocalPlayerIndex: 0 | 1 = 0;
  private quickMatchSearching = false;
  private quickMatchSec = 8;
  private quickMatchTimer: number | null = null;
  private onlineLoadoutSec = 15;
  private onlineLoadoutTimer: number | null = null;
  private unlockInFlight = false;

  private selectedMapId: MapId = DEFAULT_MAP_ID;
  private sandbox = false;
  private attractMode = false;
  private paused = false;
  private settingsOpenedFromPause = false;
  private firstInputTracked = false;
  private bootAtMs = 0;
  private lowFpsMs = 0;
  private lastFpsReportMs = 0;
  private telemetryStopped = false;
  private matchStarted = false;

  constructor(mountElement: HTMLElement) {
    this.mountElement = mountElement;
  }

  async start(): Promise<void> {
    this.bootAtMs = performance.now();
    installRotateOverlay();

    // CrazyGames contract: loadingStart() before init(), loadingStop() once the
    // scene and fonts are ready. Both no-op when the SDK is absent.
    void this.crazy.loadingStart();
    await this.crazy.init();
    this.storage = createHybridStorage(this.crazy.dataStore());

    await loadGameFonts();

    this.settings = loadSettings(this.storage.read(SETTINGS_SAVE_KEY));
    this.unlocks.load(this.storage.read(WEAPON_UNLOCK_SAVE_KEY));
    this.telemetry = new Telemetry({
      buildVersion: '0.1.0',
      autoStart: true,
    });
    this.telemetry.start();

    this.inputManager = new InputManager();
    this.inputManager.setKeyBindings(this.settings.keyBindings);

    const parsed = parseWorldOptions();
    this.sandbox = parsed.sandbox;
    const startInHub = !this.sandbox && parsed.playMode === null;

    this.physicsWorld = new PhysicsWorld(parsed.world);
    // QA/debug handle used by the playtest scripts and the Phase 2 net layer.
    (
      window as unknown as { __WOBBLE_WORLD__?: PhysicsWorld }
    ).__WOBBLE_WORLD__ = this.physicsWorld;
    this.inputManager.pollInput(createEmptyInputState());
    this.inputManager.setTwoPlayerEnabled(parsed.world.mode !== 'sandbox');

    this.weaponSystem = new WeaponSystem();
    this.duelManager = new DuelManager();

    this.physicsWorld.equipWeapon(0, this.weaponSystem.getActiveWeapon(0));
    if (this.physicsWorld.player2 !== null) {
      this.physicsWorld.equipWeapon(1, this.weaponSystem.getActiveWeapon(1));
    }

    this.audioManager = new AudioManager({ deferHowlInit: true });
    this.audioManager.setSfxVolume(this.settings.sfxVolume);
    this.audioManager.setBgmVolume(this.settings.bgmVolume);
    this.audioManager.setMuted(this.settings.muted);
    this.installGestureUnlock();

    this.fixedTimestep = new FixedTimestep();
    this.arenaScene = new ArenaScene();
    await this.arenaScene.init(
      this.mountElement,
      this.physicsWorld,
      this.inputManager,
      this.audioManager,
    );
    this.arenaScene.setColorblindMode(this.settings.colorblindMode);
    this.arenaScene.setControlHintPersistence(
      () => this.storage.read(CONTROL_HINT_SEEN_KEY) !== '1',
      () => this.storage.write(CONTROL_HINT_SEEN_KEY, '1'),
    );
    this.arenaScene.setLobbyMode(true);
    this.audioManager.setBgmTrack?.('menu');

    this.buildModals();
    this.combatRenderState = this.createCombatRenderState();

    this.loop = new CombatLoop({
      physicsWorld: this.physicsWorld,
      duelManager: this.duelManager,
      weaponSystem: this.weaponSystem,
      arenaScene: this.arenaScene,
      audioManager: this.audioManager,
      fixedTimestep: this.fixedTimestep,
      inputManager: this.inputManager,
      combatRenderState: this.combatRenderState,
      isAttractMode: () => this.attractMode,
      isFrozen: () =>
        this.loop.activeOnlineRole !== 'host' &&
        this.loop.activeOnlineRole !== 'guest' &&
        (this.paused || this.settingsModal.visible || this.pauseModal.visible),
      isSandbox: () => this.sandbox,
      isTraining: () => this.sessionMode === 'training',
      trainingDummy: this.trainingDummy,
      onComboUpdate: (hits, damage) =>
        this.trainingToolbar?.updateCombo(hits, damage),
      onRestartRequested: () => this.handleMatchRematch(),
      onNextRoundStarted: (round) => this.equipRoundWeapons(round),
      onRoundEnded: (round, winner) =>
        this.telemetry.track('round_end', { round, winner }),
      onMatchEnded: (winner) => this.handleMatchEnded(winner),
      onFpsSample: (fps) => this.handleFpsSample(fps),
      onSettingsRequested: () => this.openSettings(false),
    });

    this.wireOnlineClientCallbacks();

    this.loop.start();
    (
      window as unknown as { __WOBBLE_ADVANCE__?: (seconds: number) => void }
    ).__WOBBLE_ADVANCE__ = (seconds: number) => this.loop.debugAdvance(seconds);
    this.installWindowHandlers();

    const roomCodeParam =
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('room')
        : null;

    if (!this.sandbox && roomCodeParam !== null && roomCodeParam.trim().length > 0) {
      this.attractMode = true;
      this.arenaScene.setHudVisible(false);
      this.openOnlineLobby(roomCodeParam);
      this.onlineClient.joinRoom(roomCodeParam);
    } else if (startInHub) {
      this.attractMode = true;
      this.buildHomeHub();
      this.homeHub?.show();
      this.arenaScene.setHudVisible(false);
    } else if (!this.sandbox) {
      this.attractMode = true;
      this.arenaScene.setHudVisible(false);
      if (parsed.playMode === 'online') {
        this.bootAtMs = performance.now();
        this.openOnlineLobby();
      } else {
        this.telemetry.track('mode_selected', { mode: 'local' });
        this.openLoadout();
        this.crazy.gameplayStart();
      }
    } else {
      this.arenaScene.setLobbyMode(false);
      this.arenaScene.setHudVisible(false);
      this.attractMode = false;
    }

    this.crazy.loadingStop();
  }

  // ---------------------------------------------------------------------
  // Match lifecycle
  // ---------------------------------------------------------------------

  private flashScreenTransition(): void {
    if (typeof document === 'undefined' || typeof this.mountElement.appendChild !== 'function') {
      return;
    }
    if (this.screenCurtain === null) {
      const curtain = document.createElement('div');
      curtain.id = 'screen-fade-curtain';
      curtain.style.cssText =
        'position:absolute;inset:0;z-index:80;pointer-events:none;background:#070b12;opacity:0;transition:opacity 200ms ease-out';
      this.mountElement.appendChild(curtain);
      this.screenCurtain = curtain;
    }
    const el = this.screenCurtain;
    el.style.transition = 'none';
    el.style.opacity = '0.72';
    void el.offsetWidth;
    el.style.transition = 'opacity 200ms ease-out';
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        el.style.opacity = '0';
      });
    } else {
      el.style.opacity = '0';
    }
  }

  private selectMap(mapId: MapId): void {
    this.selectedMapId = mapId;
    this.physicsWorld?.setActiveMap(mapId);
    this.arenaScene?.setActiveMapById(mapId);
    this.loadoutScreen?.setSelectedMap(mapId);
    this.onlineLobbyModal?.setSelectedMap(mapId);
  }

  private startMatch(): void {
    this.flashScreenTransition();
    this.audioManager.setBgmTrack?.(this.selectedMapId);
    this.physicsWorld?.setActiveMap(this.selectedMapId);
    this.arenaScene?.setActiveMapById(this.selectedMapId);
    this.paused = false;
    this.pauseModal.hide();
    this.armoryModal.hide();
    this.loadoutScreen.hide();
    this.onboarding?.hide();
    this.arenaScene.setLobbyMode(false);
    this.attractMode = false;
    this.homeHub?.hide();
    this.arenaScene.setHudVisible(true);
    this.matchStarted = true;
    this.inputManager.setKeyBindings(this.settings.keyBindings);

    this.weaponSystem.reset();
    this.physicsWorld.equipWeapon(0, this.weaponSystem.getActiveWeapon(0));
    if (this.physicsWorld.player2 !== null) {
      this.physicsWorld.equipWeapon(1, this.weaponSystem.getActiveWeapon(1));
    }
    this.arenaScene.applyWeaponHudImmediate(0, this.weaponSystem.getActiveWeaponId(0));
    this.arenaScene.applyWeaponHudImmediate(1, this.weaponSystem.getActiveWeaponId(1));

    this.arenaScene.setOverlayCallbacks({
      onOpenSettings: () => this.openSettings(false),
      onPause: () => this.pauseGame(),
      onRematch: () => this.handleMatchRematch(),
      onChangeLoadout: () => this.openLoadoutFromVictory(),
      onMainMenu: () => this.returnToMenu(),
    });
    if (this.sessionMode !== 'training') {
      this.trainingToolbar?.hide();
    }

    this.duelManager.reset();
    this.physicsWorld.resetArena();
    this.loop.resetForRestart();
    this.fixedTimestep.reset();
    this.crazy.gameplayStart();
  }

  /** Round 1/2/3 maps to each duelist's picked weapon slot. */
  private equipRoundWeapons(round: number): void {
    const index = Math.max(0, Math.min(2, round - 1));
    for (const player of [0, 1] as const) {
      const def = this.weaponSystem.setActiveIndex(player, index);
      this.physicsWorld.equipWeapon(player, def);
      this.arenaScene.applyWeaponHudImmediate(player, def.id);
    }
  }

  private handleMatchEnded(winner: 0 | 1 | 2): void {
    this.telemetry.track('match_end', { winner });
    this.audioManager.playSfx(winner === 0 ? 'game_over' : 'victory');
    this.pauseModal.hide();
    this.paused = false;
  }

  private returnToMenu(): void {
    this.flashScreenTransition();
    this.audioManager.setBgmTrack?.('menu');
    this.stopOnlineTimers();
    this.onlineClient.disconnect();
    this.onlineFlowMode = 'none';
    this.loop.setOnlineMode('none');
    this.loop.setTrainingAimEnabled(false);
    this.loop.setBotLabel(null);
    this.sessionMode = 'local';
    this.trainingToolbar?.hide();
    this.onlineLobbyModal.hide();
    this.matchStarted = false;
    this.arenaScene.setLobbyMode(true);
    this.paused = false;
    this.pauseModal.hide();
    this.armoryModal.hide();
    this.loadoutScreen.hide();
    this.onboarding?.hide();
    this.duelManager.reset();
    this.physicsWorld.resetArena();
    this.loop.resetForRestart();
    this.fixedTimestep.reset();
    this.attractMode = true;
    this.buildHomeHub();
    this.homeHub?.show();
    this.arenaScene.setHudVisible(false);
    this.arenaScene.setP2Label(STRINGS.DUEL_P2);
    this.arenaScene.setOverlayCallbacks({
      onOpenSettings: () => this.openSettings(false),
      onPause: () => this.pauseGame(),
      onRematch: () => this.handleMatchRematch(),
      onChangeLoadout: () => this.openLoadoutFromVictory(),
      onMainMenu: () => this.returnToMenu(),
    });
    this.crazy.gameplayStop();
  }

  private startLocalMatch(): void {
    this.stopOnlineTimers();
    this.onlineClient.disconnect();
    this.onlineFlowMode = 'none';
    this.loop.setOnlineMode('none');
    this.loop.setBotLabel(null);
    this.sessionMode = 'local';
    this.arenaScene.setP2Label(STRINGS.DUEL_P2);
    this.telemetry.track('mode_selected', { mode: 'local' });
    this.openLoadout();
  }

  /** Open the P1/P2 arsenal picker over the live arena. */
  private openLoadout(): void {
    this.flashScreenTransition();
    this.attractMode = true;
    this.arenaScene.setLobbyMode(true);
    this.homeHub?.hide();
    this.armoryModal.hide();
    this.onlineLobbyModal.hide();
    this.arenaScene.setHudVisible(false);
    this.loadout.reset();
    this.loadoutScreen.show('local', 0);
    this.crazy.gameplayStart();
  }

  private closeLoadoutToMenu(): void {
    this.flashScreenTransition();
    this.audioManager.setBgmTrack?.('menu');
    this.stopOnlineTimers();
    this.onlineClient.disconnect();
    this.onlineFlowMode = 'none';
    this.loop.setOnlineMode('none');
    this.loop.setBotLabel(null);
    this.sessionMode = 'local';
    this.loadoutScreen.hide();
    this.attractMode = true;
    this.buildHomeHub();
    this.homeHub?.show();
    this.arenaScene.setHudVisible(false);
    this.arenaScene.setP2Label(STRINGS.DUEL_P2);
  }

  private openLoadoutFromVictory(): void {
    if (this.sessionMode === 'vs_ai') {
      this.openVsAiLoadout();
      return;
    }
    if (this.sessionMode === 'local') {
      this.startLocalMatch();
    }
  }

  /** VS AI: P1 pick 3 weapons plus map and bot difficulty. */
  private openVsAiLoadout(): void {
    this.flashScreenTransition();
    this.stopOnlineTimers();
    this.onlineClient.disconnect();
    this.onlineFlowMode = 'none';
    this.loop.setOnlineMode('none');
    this.loop.setBotLabel(null);
    this.sessionMode = 'vs_ai';
    this.telemetry.track('mode_selected', { mode: 'vs_ai' });
    this.attractMode = true;
    this.arenaScene.setLobbyMode(true);
    this.homeHub?.hide();
    this.armoryModal.hide();
    this.onlineLobbyModal.hide();
    this.arenaScene.setHudVisible(false);
    this.loadout.reset();
    this.loadoutScreen.show('vs_ai', 0, this.botDifficulty);
    this.crazy.gameplayStart();
    this.maybeShowOnboarding();
  }

  /** First-run tutorial: once per browser, persisted under its own key. */
  private maybeShowOnboarding(): void {
    if (this.storage.read(ONBOARDING_SAVE_KEY) === '1') {
      return;
    }
    if (this.onboarding === null) {
      this.onboarding = new OnboardingOverlay(this.mountElement, {
        onDone: () => {
          this.storage.write(ONBOARDING_SAVE_KEY, '1');
          this.onboarding?.hide();
        },
      });
    }
    this.onboarding.show();
  }

  private botLabelForDifficulty(): string {
    if (this.botDifficulty === 'easy') {
      return STRINGS.DUEL_AI_EASY;
    }
    if (this.botDifficulty === 'hard') {
      return STRINGS.DUEL_AI_HARD;
    }
    return STRINGS.DUEL_AI_NORMAL;
  }

  private ensureTrainingToolbar(): TrainingToolbar {
    if (this.trainingToolbar === null) {
      this.trainingToolbar = new TrainingToolbar(this.mountElement, {
        onWeapon: (id) => this.equipTrainingWeapon(id),
        onMap: (id) => this.selectTrainingMap(id),
        onFullUlt: () => this.fillTrainingUltimate(),
        onDummyMode: (mode) => this.setTrainingDummyMode(mode),
        onReset: () => this.resetTraining(),
      });
    }
    return this.trainingToolbar;
  }

  /** Training room: sandbag P2, all 12 weapons, instant map swapping. */
  private startTraining(): void {
    this.flashScreenTransition();
    this.audioManager.setBgmTrack?.(this.selectedMapId);
    this.stopOnlineTimers();
    this.onlineClient.disconnect();
    this.onlineFlowMode = 'none';
    this.sessionMode = 'training';
    this.loop.setOnlineMode('none');
    this.loop.setTrainingAimEnabled(true);
    this.loop.setBotLabel(null);
    this.homeHub?.hide();
    this.armoryModal.hide();
    this.loadoutScreen.hide();
    this.onlineLobbyModal.hide();
    this.attractMode = false;
    this.paused = false;
    this.pauseModal.hide();
    this.arenaScene.setLobbyMode(false);
    this.arenaScene.setHudVisible(true);
    this.physicsWorld.setActiveMap(this.selectedMapId);
    this.arenaScene.setActiveMapById(this.selectedMapId);
    this.duelManager.reset();
    this.weaponSystem.setLoadout(1, [
      'long_spear',
      'war_hammer',
      'shadow_scythe',
    ]);
    this.physicsWorld.equipWeapon(1, WEAPONS.long_spear);
    this.equipTrainingWeapon('knight_sword');
    this.trainingDummy.reset();
    this.trainingDummy.setMode('stand');
    this.physicsWorld.resetPlayersForDuel();
    this.loop.resetForRestart();
    this.fixedTimestep.reset();
    this.matchStarted = true;
    this.arenaScene.setP2Label(STRINGS.DUEL_DUMMY);
    this.arenaScene.setOverlayCallbacks({
      onOpenSettings: () => this.openSettings(false),
      onPause: () => this.pauseGame(),
      onRematch: () => this.resetTraining(),
      onMainMenu: () => this.returnToMenu(),
    });
    const toolbar = this.ensureTrainingToolbar();
    toolbar.setDummyMode('stand');
    toolbar.setWeapon('knight_sword');
    toolbar.setMap(this.selectedMapId);
    toolbar.updateCombo(0, 0);
    toolbar.show();
    this.maybeShowOnboarding();
    this.telemetry.track('mode_selected', { mode: 'training' });
    this.crazy.gameplayStart();
  }

  /** Training lets every weapon be tried, even ones still locked in Armory. */
  private equipTrainingWeapon(id: WeaponId): void {
    if (this.sessionMode !== 'training') {
      return;
    }
    const others = WEAPON_SLOT_ORDER.filter(
      (cand) => cand !== id,
    ).slice(0, 2);
    this.weaponSystem.setLoadout(0, [id, others[0], others[1]]);
    this.weaponSystem.setActiveIndex(0, 0);
    this.physicsWorld.equipWeapon(0, WEAPONS[id]);
    this.arenaScene.applyWeaponHudImmediate(0, id);
    this.trainingToolbar?.setWeapon(id);
    this.audioManager.playSfx('ui_click');
  }

  private selectTrainingMap(mapId: MapId): void {
    if (this.sessionMode !== 'training') {
      return;
    }
    this.selectMap(mapId);
    this.audioManager.setBgmTrack?.(mapId);
    this.trainingToolbar?.setMap(mapId);
    this.resetTraining();
  }

  private fillTrainingUltimate(): void {
    if (this.sessionMode !== 'training') {
      return;
    }
    const p1 = this.physicsWorld.player;
    p1.ultimateGauge = ULTIMATE_MAX;
    p1.skillCooldownSec = 0;
    this.audioManager.playSfx('pickup_buff');
  }

  private setTrainingDummyMode(mode: TrainingDummyMode): void {
    this.trainingDummy.setMode(mode);
    this.trainingToolbar?.setDummyMode(mode);
  }

  private resetTraining(): void {
    this.trainingDummy.reset();
    this.duelManager.reset();
    this.physicsWorld.resetPlayersForDuel();
    this.loop.resetForRestart();
    this.fixedTimestep.reset();
  }

  private openArmory(): void {
    this.homeHub?.hide();
    this.arenaScene.setLobbyMode(true);
    this.attractMode = true;
    this.arenaScene.setHudVisible(false);
    this.armoryModal.show();
  }

  private closeArmory(): void {
    this.armoryModal.hide();
    this.attractMode = true;
    this.buildHomeHub();
    this.homeHub?.show();
    this.arenaScene.setHudVisible(false);
  }

  private beginMatchFromLoadout(): void {
    const p1 = this.loadout.getSlots(0).filter(
      (id): id is WeaponId => id !== null,
    );
    const p2 = this.loadout.getSlots(1).filter(
      (id): id is WeaponId => id !== null,
    );
    if (p1.length !== 3 || p2.length !== 3) {
      return;
    }
    if (this.sessionMode === 'vs_ai') {
      this.botDifficulty = this.loadoutScreen.getBotDifficulty();
      const botPicks = this.pickBotLoadout();
      this.weaponSystem.setLoadout(0, p1);
      this.weaponSystem.setLoadout(1, botPicks);
      this.botAi.setDifficulty(this.botDifficulty);
      this.loop.setOnlineMode('bot', null, null, this.botAi);
      this.loop.setBotLabel(this.botLabelForDifficulty());
      this.startMatch();
      this.botAi.setMap(this.physicsWorld.activeMap);
      this.arenaScene.setP2Label(this.botLabelForDifficulty());
      return;
    }
    this.weaponSystem.setLoadout(0, p1);
    this.weaponSystem.setLoadout(1, p2);
    this.startMatch();
  }

  /** Random but diverse 3-weapon AI loadout (one melee, one ranged, one wild). */
  private pickBotLoadout(): [WeaponId, WeaponId, WeaponId] {
    const melee: WeaponId[] = ['knight_sword', 'war_hammer', 'shadow_scythe'];
    const ranged: WeaponId[] = [
      'long_spear',
      'grenade_launcher',
      'frost_scepter',
    ];
    const wild: WeaponId[] = [
      'laser_sword',
      'tesla_staff',
      'storm_chakram',
      'gravity_railgun',
      'rocket_gauntlet',
      'frying_pan',
    ];
    const pick = (list: readonly WeaponId[]): WeaponId =>
      list[Math.floor(Math.random() * list.length)];
    const first = pick(melee);
    const second = pick(ranged);
    let third = pick(wild);
    if (third === first || third === second) {
      third = 'laser_sword';
    }
    return [first, second, third];
  }

  private persistUnlocks(): void {
    this.storage.write(WEAPON_UNLOCK_SAVE_KEY, this.unlocks.serialize());
  }

  /**
   * Rewarded-ad weapon unlock. The default web build has no ad SDK, so it
   * refuses to unlock silently: it shows the CrazyGames notice and leaves the
   * ownership untouched. Only `?devunlock=1` on a dev build grants instantly.
   */
  private requestWeaponUnlock(weaponId: WeaponId): void {
    if (this.unlocks.isUnlocked(weaponId) || this.unlockInFlight) {
      return;
    }
    this.unlockInFlight = true;
    this.armoryModal.setUnlocking(weaponId);
    this.loadoutScreen.setUnlocking(weaponId);
    const grant = (): void => {
      this.unlocks.unlock(weaponId);
      this.persistUnlocks();
      this.audioManager.playSfx('pickup');
      this.telemetry.track('ad_rewarded_action', {
        placement: 'weapon_unlock',
        result: 'rewarded',
      });
      this.finishUnlockUi();
    };
    if (this.crazy.isEnabled) {
      this.crazy.requestRewardedAd('weapon_unlock', grant, () => {
        this.finishUnlockUi();
      });
      return;
    }
    if (import.meta.env.DEV && this.devUnlockAllowed()) {
      window.setTimeout(grant, 650);
      return;
    }
    showToast(this.mountElement, STRINGS.ARMORY_AD_GAMING_ONLY);
    this.finishUnlockUi();
  }

  /** Dev-only escape hatch: `?devunlock=1` grants ad unlocks without an ad. */
  private devUnlockAllowed(): boolean {
    if (typeof window === 'undefined') {
      return false;
    }
    return (
      new URLSearchParams(window.location.search).get('devunlock') === '1'
    );
  }

  private finishUnlockUi(): void {
    this.unlockInFlight = false;
    this.armoryModal.setUnlocking(null);
    this.loadoutScreen.setUnlocking(null);
    this.armoryModal.refresh();
    this.loadoutScreen.refresh();
  }

  // ---------------------------------------------------------------------
  // Pause / modals
  // ---------------------------------------------------------------------

  private pauseGame(): void {
    if (
      this.paused ||
      this.homeHub?.visible === true ||
      this.armoryModal.visible ||
      this.loadoutScreen.visible ||
      this.pauseModal.visible ||
      this.sandbox
    ) {
      return;
    }
    this.paused = true;
    this.crazy.gameplayStop();
    this.pauseModal.show();
    this.audioManager.playSfx('ui_click');
  }

  private resumeGame(): void {
    if (this.pauseModal.visible) {
      this.pauseModal.hide();
    }
    this.paused = false;
    this.fixedTimestep.reset();
    this.crazy.gameplayStart();
  }

  private openSettings(fromPause: boolean): void {
    if (this.settingsModal.visible) {
      return;
    }
    this.settingsOpenedFromPause = fromPause;
    if (fromPause && this.pauseModal.visible) {
      this.pauseModal.hide();
    }
    this.paused = true;
    this.crazy.gameplayStop();
    this.settingsModal.show(this.settings);
  }

  private buildModals(): void {
    this.settingsModal = new SettingsModal(this.mountElement, {
      onSettingsChanged: (next) => {
        this.settings = next;
        this.persistSettings();
        this.audioManager.setSfxVolume(next.sfxVolume);
        this.audioManager.setBgmVolume(next.bgmVolume);
        this.audioManager.setMuted(next.muted);
        this.inputManager.setKeyBindings(next.keyBindings);
        this.arenaScene.setKeyBindings(next.keyBindings);
        this.homeHub?.setKeyBindings(next.keyBindings);
        this.arenaScene.setColorblindMode(next.colorblindMode);
      },
      onClose: () => {
        if (this.settingsOpenedFromPause) {
          this.settingsOpenedFromPause = false;
          this.pauseModal.show();
          return;
        }
        this.paused = false;
        if (!this.homeHub?.visible) {
          this.crazy.gameplayStart();
        }
        this.fixedTimestep.reset();
      },
      isDesktop: !isTouchOnlyDevice(),
    });

    this.pauseModal = new PauseModal(this.mountElement, {
      onResume: () => this.resumeGame(),
      onRestart: () => {
        this.pauseModal.hide();
        this.paused = false;
        this.startMatch();
      },
      onSettings: () => this.openSettings(true),
      onHome: () => {
        this.pauseModal.hide();
        this.paused = false;
        this.returnToMenu();
      },
      onClose: () => {
        // resumeGame() already restored gameplay and the clock.
      },
    });

    this.armoryModal = new ArmoryModal(this.mountElement, this.unlocks, {
      onRequestUnlock: (weaponId) => this.requestWeaponUnlock(weaponId),
      onClose: () => this.closeArmory(),
    });

    this.loadoutScreen = new LoadoutScreen(
      this.mountElement,
      this.loadout,
      this.unlocks,
      {
        onBothReady: () => this.beginMatchFromLoadout(),
        onLocalOnlineReady: () => this.handleOnlineLocalLoadoutReady(),
        onBack: () => this.closeLoadoutToMenu(),
        onRequestUnlock: (weaponId) => this.requestWeaponUnlock(weaponId),
        onSelectMap: (mapId) => this.selectMap(mapId),
      },
    );
    this.loadoutScreen.setSelectedMap(this.selectedMapId);

    this.onlineLobbyModal = new OnlineLobbyModal(this.mountElement, {
      onQuickMatch: () => this.startQuickMatch(),
      onCancelSearch: () => this.cancelOnlineSearch(),
      onCreateRoom: () => {
        this.stopOnlineTimers();
        this.onlineClient.createRoom();
      },
      onJoinRoom: (code) => {
        this.stopOnlineTimers();
        this.onlineClient.joinRoom(code);
      },
      onBotFallbackNow: () => this.enterBotFallbackLoadout(),
      onClose: () => this.closeOnlineLobbyToMenu(),
      onSelectMap: (mapId) => this.selectMap(mapId),
    });
    this.onlineLobbyModal.setSelectedMap(this.selectedMapId);

    this.arenaScene.setOverlayCallbacks({
      onOpenSettings: () => this.openSettings(false),
      onPause: () => this.pauseGame(),
      onRematch: () => this.handleMatchRematch(),
      onChangeLoadout: () => this.openLoadoutFromVictory(),
      onMainMenu: () => this.returnToMenu(),
    });
  }

  private buildHomeHub(): void {
    if (this.homeHub !== null) {
      return;
    }
    this.homeHub = new HomeHubOverlay(
      this.mountElement,
      {
        onLocal: () => this.startLocalMatch(),
        onVsAi: () => this.openVsAiLoadout(),
        onTraining: () => this.startTraining(),
        onOnline: () => this.openOnlineLobby(),
        onArmory: () => this.openArmory(),
        onSettings: () => this.openSettings(false),
      },
      { touchOnly: isTouchOnlyDevice() },
    );
    this.homeHub.setKeyBindings(this.settings.keyBindings);
  }

  // ---------------------------------------------------------------------
  // Online matchmaking & Bot fallback
  // ---------------------------------------------------------------------

  private wireOnlineClientCallbacks(): void {
    this.onlineClient.setCallbacks({
      onRoomCreated: (code) => {
        this.onlineLobbyModal.setRoomCreated(code);
      },
      onMatched: (role) => {
        this.stopOnlineTimers();
        this.onlineLobbyModal.hide();
        this.onlineFlowMode = 'human';
        this.onlineLocalPlayerIndex = role === 'host' ? 0 : 1;
        this.openOnlineLoadout();
      },
      onOpponentLoadout: (_weapons, ready) => {
        this.loadoutScreen.setOpponentReady(ready);
      },
      onMatchStart: (p1Weapons, p2Weapons) => {
        this.stopOnlineLoadoutTimer();
        this.weaponSystem.setLoadout(0, p1Weapons);
        this.weaponSystem.setLoadout(1, p2Weapons);
        const role = this.onlineClient.role ?? 'host';
        this.loop.setOnlineMode(role, this.onlineClient, this.interpolator, null);
        this.startMatch();
      },
      onRematchStart: () => {
        this.startMatch();
      },
      onOpponentLeft: () => {
        this.stopOnlineTimers();
        if (this.loadoutScreen.visible) {
          this.loadoutScreen.hide();
          this.onlineClient.disconnect();
          this.onlineFlowMode = 'none';
          this.onlineLobbyModal.show();
          this.onlineLobbyModal.setError(STRINGS.ONLINE_OPPONENT_LEFT);
          return;
        }
        if (this.matchStarted) {
          this.loop.setOnlineDisconnected(true);
        }
      },
      onError: (_code, message) => {
        if (this.quickMatchSearching) {
          return;
        }
        this.onlineLobbyModal.setError(message);
      },
    });
  }

  private openOnlineLobby(initialCode = ''): void {
    this.homeHub?.hide();
    this.armoryModal.hide();
    this.loadoutScreen.hide();
    this.arenaScene.setLobbyMode(true);
    this.attractMode = true;
    this.arenaScene.setHudVisible(false);
    this.onlineLobbyModal.show(initialCode);
  }

  private closeOnlineLobbyToMenu(): void {
    this.cancelOnlineSearch();
    this.onlineLobbyModal.hide();
    this.attractMode = true;
    this.buildHomeHub();
    this.homeHub?.show();
    this.arenaScene.setHudVisible(false);
  }

  private startQuickMatch(): void {
    this.stopOnlineTimers();
    this.quickMatchSearching = true;
    this.quickMatchSec = 8;
    this.onlineLobbyModal.setSearching(this.quickMatchSec);
    this.onlineClient.joinQueue();

    if (typeof window !== 'undefined') {
      this.quickMatchTimer = window.setInterval(() => {
        this.quickMatchSec -= 1;
        if (this.quickMatchSec <= 0) {
          this.enterBotFallbackLoadout();
        } else {
          this.onlineLobbyModal.setSearching(this.quickMatchSec);
        }
      }, 1000);
    }
  }

  private cancelOnlineSearch(): void {
    this.stopOnlineTimers();
    this.onlineClient.disconnect();
    this.onlineFlowMode = 'none';
    this.loop.setOnlineMode('none');
  }

  private enterBotFallbackLoadout(): void {
    this.stopOnlineTimers();
    this.onlineClient.disconnect();
    this.onlineLobbyModal.hide();
    this.onlineFlowMode = 'bot';
    this.onlineLocalPlayerIndex = 0;
    this.openOnlineLoadout();
    this.loadoutScreen.setOpponentReady(true);
  }

  private openOnlineLoadout(): void {
    this.attractMode = true;
    this.arenaScene.setLobbyMode(true);
    this.homeHub?.hide();
    this.armoryModal.hide();
    this.arenaScene.setHudVisible(false);
    this.loadout.reset();
    this.onlineLoadoutSec = 15;
    this.loadoutScreen.show('online', this.onlineLocalPlayerIndex);
    this.loadoutScreen.setCountdownSec(this.onlineLoadoutSec);
    if (this.onlineFlowMode === 'bot') {
      this.loadoutScreen.setOpponentReady(true);
    }
    this.crazy.gameplayStart();

    this.stopOnlineLoadoutTimer();
    if (typeof window !== 'undefined') {
      this.onlineLoadoutTimer = window.setInterval(() => {
        this.onlineLoadoutSec -= 1;
        this.loadoutScreen.setCountdownSec(this.onlineLoadoutSec);
        if (this.onlineLoadoutSec <= 0) {
          this.stopOnlineLoadoutTimer();
          this.fillLocalLoadoutDefaults(this.onlineLocalPlayerIndex);
          this.handleOnlineLocalLoadoutReady();
        }
      }, 1000);
    }
  }

  private fillLocalLoadoutDefaults(player: 0 | 1): void {
    for (const id of WEAPON_SLOT_ORDER) {
      if (this.loadout.isReady(player)) {
        break;
      }
      if (!this.unlocks.isUnlocked(id)) {
        continue;
      }
      if (this.loadout.getPickIndex(player, id) === 0) {
        this.loadout.toggleWeapon(player, id, (cand) =>
          this.unlocks.isUnlocked(cand),
        );
      }
    }
    this.loadoutScreen.refresh();
  }

  private handleOnlineLocalLoadoutReady(): void {
    const picked = this.loadout.getPickedWeapons(this.onlineLocalPlayerIndex);
    if (picked.length !== 3) {
      return;
    }
    const trio: [WeaponId, WeaponId, WeaponId] = [picked[0], picked[1], picked[2]];
    if (this.onlineFlowMode === 'bot') {
      this.stopOnlineLoadoutTimer();
      const botLoadout: [WeaponId, WeaponId, WeaponId] = [
        WEAPON_SLOT_ORDER[Math.floor(Math.random() * 3)],
        WEAPON_SLOT_ORDER[3],
        WEAPON_SLOT_ORDER[4 + Math.floor(Math.random() * 2)],
      ];
      this.weaponSystem.setLoadout(0, trio);
      this.weaponSystem.setLoadout(1, botLoadout);
      this.loop.setOnlineMode('bot', null, null, this.botAi);
      this.startMatch();
      return;
    }
    if (this.onlineFlowMode === 'human') {
      this.onlineClient.sendLoadoutReady(trio);
    }
  }

  private handleMatchRematch(): void {
    if (this.sessionMode === 'training') {
      this.resetTraining();
      return;
    }
    if (this.onlineFlowMode === 'human') {
      if (this.combatRenderState.onlineDisconnected) {
        this.returnToMenu();
        return;
      }
      this.onlineClient.sendRematch();
      return;
    }
    this.startMatch();
    if (this.sessionMode === 'vs_ai') {
      this.botAi.setMap(this.physicsWorld.activeMap);
      this.arenaScene.setP2Label(this.botLabelForDifficulty());
    }
  }

  private stopOnlineTimers(): void {
    this.quickMatchSearching = false;
    if (this.quickMatchTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.quickMatchTimer);
      this.quickMatchTimer = null;
    }
    this.stopOnlineLoadoutTimer();
  }

  private stopOnlineLoadoutTimer(): void {
    if (this.onlineLoadoutTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.onlineLoadoutTimer);
      this.onlineLoadoutTimer = null;
    }
  }

  // ---------------------------------------------------------------------
  // Wiring helpers
  // ---------------------------------------------------------------------

  private installGestureUnlock(): void {
    const unlock = (): void => {
      this.audioManager.unlock();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      if (!this.firstInputTracked) {
        this.firstInputTracked = true;
        this.telemetry.track('first_input_latency', {
          seconds:
            Math.round((performance.now() - this.bootAtMs) / 10) / 100,
        });
      }
      if (!this.attractMode) {
        this.crazy.gameplayStart();
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  private installWindowHandlers(): void {
    window.addEventListener('keydown', this.onGlobalKeyDown, {
      passive: false,
    });
    window.addEventListener('pagehide', this.onPageHideOnce);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  private readonly onGlobalKeyDown = (e: KeyboardEvent): void => {
    if (e.repeat) {
      return;
    }
    if (
      this.homeHub?.visible === true ||
      this.settingsModal.visible ||
      this.armoryModal.visible ||
      this.loadoutScreen.visible ||
      this.onlineLobbyModal.visible ||
      this.sandbox
    ) {
      return;
    }

    const matchOver =
      this.matchStarted &&
      (this.duelManager.phase === 'match_over' ||
        this.combatRenderState.duelPhase === 'match_over' ||
        this.combatRenderState.onlineDisconnected === true);

    if (matchOver) {
      if (e.code === 'KeyR') {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.handleMatchRematch();
        return;
      }
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.returnToMenu();
        return;
      }
    }

    if (e.code !== 'Escape' && e.code !== 'KeyP') {
      return;
    }
    e.preventDefault();
    if (this.pauseModal.visible) {
      this.resumeGame();
    } else if (!this.paused) {
      this.pauseGame();
    }
    // PauseModal also listens for Esc/P while it is open; stop this event here
    // so opening the pause menu cannot immediately close it again.
    e.stopImmediatePropagation();
  };

  private readonly onPageHideOnce = (): void => {
    if (this.telemetryStopped) {
      return;
    }
    this.telemetryStopped = true;
    this.crazy.gameplayStop();
    this.telemetry.stop();
  };

  private readonly onVisibilityChange = (): void => {
    if (document.hidden) {
      this.fixedTimestep.reset();
    }
  };

  private handleFpsSample(fps: number): void {
    if (fps >= 50) {
      this.lowFpsMs = 0;
      return;
    }
    this.lowFpsMs += 250;
    const now = performance.now();
    if (this.lowFpsMs >= 5000 && now - this.lastFpsReportMs >= 60_000) {
      this.lastFpsReportMs = now;
      this.telemetry.track('fps_degradation', {
        fps: Math.round(fps * 10) / 10,
        wave: 0,
      });
    }
  }

  private persistSettings(): void {
    this.storage.write(SETTINGS_SAVE_KEY, serializeSettings(this.settings));
  }

  private createCombatRenderState(): CombatSceneRenderState {
    return {
      player1Hp: this.physicsWorld.player.hp,
      player1MaxHp: this.physicsWorld.player.maxHp,
      player2Hp: this.physicsWorld.player2?.hp ?? 0,
      player2MaxHp: this.physicsWorld.player2?.maxHp ?? 1,
      player1WeaponId: this.weaponSystem.getActiveWeaponId(0),
      player2WeaponId: this.weaponSystem.getActiveWeaponId(1),
      player1Loadout: this.weaponSystem.getLoadout(0),
      player2Loadout: this.weaponSystem.getLoadout(1),
      player1UltimateId: this.weaponSystem.getActiveWeapon(0).ultimate,
      player2UltimateId: this.weaponSystem.getActiveWeapon(1).ultimate,
      player1UltimateGauge: 0,
      player2UltimateGauge: 0,
      player1SkillId: this.weaponSystem.getActiveWeapon(0).skill,
      player2SkillId: this.weaponSystem.getActiveWeapon(1).skill,
      player1SkillCooldownSec: 0,
      player2SkillCooldownSec: 0,
      player1SkillCooldownMaxSec: this.weaponSystem.getActiveWeapon(0).skillCooldownSec,
      player2SkillCooldownMaxSec: this.weaponSystem.getActiveWeapon(1).skillCooldownSec,
      duelRound: this.duelManager.roundNumber,
      duelP1Wins: this.duelManager.p1Wins,
      duelP2Wins: this.duelManager.p2Wins,
      duelPhase: this.duelManager.phase,
      duelCountdownSec: this.duelManager.countdownRemainingSec,
      duelFightAnnounceSec: this.duelManager.fightAnnounceSec,
      duelRoundWinner: this.duelManager.roundWinner,
      duelMatchWinner: this.duelManager.matchWinner,
      hazardEvents: [],
      hazardEventCount: 0,
      damageEvents: [],
      damageEventCount: 0,
      activeProjectiles: this.physicsWorld.activeProjectiles,
      slowMoActive: false,
    };
  }
}
