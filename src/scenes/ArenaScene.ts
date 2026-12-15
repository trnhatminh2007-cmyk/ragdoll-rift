import {
  Application,
  Assets,
  Container,
  Graphics,
  Rectangle,
  Sprite,
  Texture,
} from 'pixi.js';
import {
  FIGHTER_PART_IDS,
  FIGHTER_SKIN_IDS,
  MINI_PAN_PROP_ASSET_PATH,
  PROP_ASSET_PATHS,
  THEMED_MAP_PROP_IDS,
  getAbilityIconPath,
  getFighterPartPath,
  getMapBgPath,
  getMapThemedPropPath,
  getWeaponSpritePath,
  type ThemedMapPropId,
} from '../config/assetPaths';
import {
  AVAILABLE_UI_ASSETS,
  type PropAssetId,
  type UiAssetId,
} from '../config/assetManifest';
import { VFX_SHEET_MANIFEST, type VfxSheetId } from '../config/vfxManifest';
import type { AudioController, SfxId } from '../audio/AudioManager';
import {
  FIXED_DT_SEC,
  HAZARD_PALETTE,
  PALETTE,
  PIXELS_PER_METER,
  WALL_THICKNESS_M,
  type ColorblindMode,
  type WeaponId,
} from '../config/constants';
import {
  WEAPONS,
  WEAPON_SLOT_ORDER,
  type WeaponSkillId,
  type WeaponUltimateId,
} from '../config/weapons';
import type { InputManager, InputState } from '../core/InputManager';
import type { KeyBindings } from '../config/settings';
import {
  DEFAULT_MAP_ID,
  MAP_ORDER,
  getMapDefinition,
  type MapDefinition,
  type MapId,
} from '../config/maps';
import type {
  DamageEvent,
  HazardEvent,
  ImpactEvent,
  PhysicsWorld,
  ProjectileState,
} from '../core/PhysicsWorld';
import type { DuelPhase, DuelSide } from '../gameplay/DuelManager';
import { CombatHud } from '../ui/CombatHud';
import { FighterRenderer } from './FighterRenderer';
import { MapEventRenderer } from './MapEventRenderer';
import { MapRenderer } from './MapRenderer';
import { VfxRenderer } from './VfxRenderer';

const USED_PROP_IDS: readonly PropAssetId[] = [
  'platform',
  'bounce_pad',
  'spike_pit',
  'explosive_barrel',
  'healing_apple',
  'shockwave_bomb',
  'moving_platform',
  'crumble_platform',
  'saw_blade',
  'teleporter_pad',
  'bumper_orb',
  'wind_zone',
  'buff_fury',
  'buff_shield',
  'buff_haste',
  'meteor_hazard_warn',
  'supply_crate',
  'lava_surface',
  'void_mist',
  'laser_gate',
  'meteor_rock',
  'prop_grenade',
  'prop_nuke_warhead',
  'prop_frost_bolt',
  'prop_glacial_wall',
  'prop_spear_lunge',
  'prop_rail_bolt',
] as const;
const VFX_SHEET_IDS = Object.keys(VFX_SHEET_MANIFEST) as readonly VfxSheetId[];

const SKILL_ICON_IDS: readonly string[] = [
  ...WEAPON_SLOT_ORDER.map((id) => WEAPONS[id].skill),
  ...WEAPON_SLOT_ORDER.map((id) => WEAPONS[id].ultimate),
] as const;

/**
 * Dynamic camera framing budget, in metres. The zoom never goes tighter than
 * `CAMERA_MIN_VIEW_WIDTH_M` (fighters stay large: ~2.4 m body at >= 26 px/m on
 * an 800 px wide viewport) and never wider than the playfield itself
 * (`CAMERA_MAX_VIEW_WIDTH_M`, or the map width when a map is wider).
 * `CAMERA_FIGHTER_PADDING_M` keeps ~2 m of air around both fighters plus their
 * limbs/weapons so neither is ever clipped.
 */
const CAMERA_MIN_VIEW_WIDTH_M = 24;
const CAMERA_MAX_VIEW_WIDTH_M = 54;
/** Minimum vertical span so jumps and overhead swings are not cropped. */
const CAMERA_MIN_VIEW_HEIGHT_M = 10.5;
/** Horizontal breathing room around the two torso centres. */
const CAMERA_FIGHTER_PADDING_M = 5;
/** Vertical breathing room around the two torso centres. */
const CAMERA_FIGHTER_V_PADDING_M = 6;
/** Exponential smoothing rate: ~0.5 s to settle after a big separation. */
const CAMERA_ZOOM_LERP_RATE = 7;

const MAP_FRAME_THEME: Record<
  MapId,
  { borderFill: number; rimStroke: number; gridColor: number; smokeTint: number }
> = {
  rift_colosseum: {
    borderFill: 0x1e2536,
    rimStroke: 0x5c7399,
    gridColor: 0x3b4863,
    smokeTint: 0xb0bec5,
  },
  sky_bridges: {
    borderFill: 0x2c3c4c,
    rimStroke: 0x9ad8e8,
    gridColor: 0x4f6d82,
    smokeTint: 0xe0f7fa,
  },
  magma_foundry: {
    borderFill: 0x261614,
    rimStroke: 0xd96b27,
    gridColor: 0x592d1c,
    smokeTint: 0x7d5a4f,
  },
  cyber_lab: {
    borderFill: 0x14172b,
    rimStroke: 0x7c4dff,
    gridColor: 0x322b59,
    smokeTint: 0x9b82e6,
  },
};

export interface CombatSceneRenderState {
  player1Hp: number;
  player1MaxHp: number;
  player2Hp: number;
  player2MaxHp: number;
  player1WeaponId: WeaponId;
  player2WeaponId: WeaponId;
  player1Loadout: readonly WeaponId[];
  player2Loadout: readonly WeaponId[];
  player1UltimateId: WeaponUltimateId;
  player2UltimateId: WeaponUltimateId;
  player1UltimateGauge: number;
  player2UltimateGauge: number;
  player1SkillId: WeaponSkillId;
  player2SkillId: WeaponSkillId;
  player1SkillCooldownSec: number;
  player2SkillCooldownSec: number;
  player1SkillCooldownMaxSec: number;
  player2SkillCooldownMaxSec: number;
  duelRound: number;
  duelP1Wins: number;
  duelP2Wins: number;
  duelPhase: DuelPhase;
  duelCountdownSec: number;
  duelFightAnnounceSec: number;
  duelRoundWinner: DuelSide;
  duelMatchWinner: DuelSide;
  hazardEvents: readonly HazardEvent[];
  hazardEventCount: number;
  damageEvents?: readonly DamageEvent[];
  damageEventCount?: number;
  activeProjectiles?: readonly ProjectileState[];
  slowMoActive?: boolean;
  onlinePingMs?: number;
  onlineOpponentLabel?: string | null;
  onlineDisconnected?: boolean;
}

function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') {
    return false;
  }
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

export class ArenaScene {
  private readonly app = new Application();
  private readonly worldContainer = new Container();
  private readonly arenaLayer = new Container();
  private readonly eventLayer = new Container();
  private readonly hazardLayer = new Container();
  private readonly fightersLayer = new Container();
  private readonly combatVfxLayer = new Container();
  private readonly debrisLayer = new Container();
  private readonly damagePopupLayer = new Container();
  private readonly uiLayer = new Container();

  private readonly arenaGraphics = new Graphics();
  private readonly riftGlowLayer = new Container();
  private readonly riftGlows: Graphics[] = [];
  private lobbyGlowIntensity = 0.55;
  private glowTimeSec = 0;
  private readonly weaponTextures = new Map<WeaponId, Texture>();
  private readonly fighterPartTextures = new Map<string, Texture>();
  private readonly skillTextures = new Map<string, Texture>();
  private panTexture: Texture | null = null;
  private readonly propTextures = new Map<PropAssetId, Texture>();
  private readonly mapPropTextures = new Map<string, Texture>();
  private readonly uiTextures = new Map<UiAssetId, Texture>();
  private readonly platformSprites: Sprite[] = [];
  private readonly mapBgTextures = new Map<MapId, Texture>();
  private arenaBgSprite: Sprite | null = null;
  private readonly spikePitGraphics = new Graphics();
  private spikePitSprite: Sprite | null = null;

  private fighterRenderer!: FighterRenderer;
  private vfx!: VfxRenderer;
  private hud!: CombatHud;

  private colorblindMode: ColorblindMode = 'default';
  private readonly displayedWeaponIds: [WeaponId, WeaponId] = [
    'knight_sword',
    'knight_sword',
  ];

  private containerElement: HTMLElement | null = null;
  private inputManager: InputManager | null = null;
  private audioController: AudioController | null = null;

  private offsetX = 0;
  private offsetY = 0;
  private scalePxPerMeter = PIXELS_PER_METER;
  private scaleRatio = 1;
  private activeMap: MapDefinition = getMapDefinition(DEFAULT_MAP_ID);
  private mapRenderer: MapRenderer | null = null;
  private eventRenderer: MapEventRenderer | null = null;
  private camCenterX = 21;
  private camCenterY = 9;
  private camInitialized = false;
  private viewportWidth = 1280;
  private viewportHeight = 720;

  private lastRenderTimeMs = 0;
  private readonly showDebugHud =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).has('debug');
  private lastSfxAtMs: Partial<Record<SfxId, number>> = {};
  private readonly sfxOptions: { volumeScale: number; rate: number } = {
    volumeScale: 1,
    rate: 1,
  };
  private keyBindings: KeyBindings | null = null;
  private controlHintShouldShow: (() => boolean) | null = null;
  private controlHintDismissedCb: (() => void) | null = null;
  private audioUnlocked = false;
  private initialized = false;
  private destroyed = false;

  get activeParticleCount(): number {
    return this.vfx.activeParticleCount;
  }

  get activeDamagePopupCount(): number {
    return this.vfx.activeDamagePopupCount;
  }

  get activeDebrisCount(): number {
    return this.vfx.activeDebrisCount;
  }

  /** Update the weapon label in the same frame as the keypress. */
  applyWeaponHudImmediate(slot: 0 | 1, weaponId: WeaponId): void {
    this.hud.applyWeaponHudImmediate(slot, weaponId);
  }

  /** The Live-Arena Home Hub draws its own DOM UI; hide the Pixi HUD under it. */
  setHudVisible(visible: boolean): void {
    this.uiLayer.visible = visible;
  }

  /** Control whether the 5s bottom keycap hint should display on this run. */
  setControlHintPersistence(
    shouldShow: () => boolean,
    onDismissed: () => void,
  ): void {
    this.controlHintShouldShow = shouldShow;
    this.controlHintDismissedCb = onDismissed;
  }

  /** Rename the P2 HUD slot for VS AI / Training. */
  setP2Label(label: string): void {
    this.hud.setP2Label(label);
  }

  setOverlayCallbacks(callbacks: {
    onOpenSettings: () => void;
    onPause: () => void;
    onRematch: () => void;
    onChangeLoadout?: () => void;
    onMainMenu: () => void;
  }): void {
    this.hud.setOverlayCallbacks(callbacks);
  }

  setKeyBindings(bindings: KeyBindings): void {
    this.keyBindings = bindings;
    if (this.hud !== undefined) {
      // Same frame: HUD keycaps + bottom controls hint rebuild from the new map.
      this.hud.setKeyBindings(bindings);
    }
  }

  /**
   * Colorblind swap. Fighter visuals bake their colors into Graphics, so they
   * are rebuilt once from the physics state.
   */
  setColorblindMode(mode: ColorblindMode): void {
    if (this.colorblindMode === mode) {
      return;
    }
    this.colorblindMode = mode;
    this.fighterRenderer.destroyAll();
  }

  private readonly handleResize = (): void => {
    if (!this.initialized || this.destroyed) {
      return;
    }
    this.app.resize();
    this.updateViewportLayout();
  };

  private readonly handleFirstGesture = (): void => {
    if (this.audioUnlocked && this.audioController?.isUnlocked !== false) {
      return;
    }
    this.audioController?.unlock();
    this.audioUnlocked = true;
    this.hud.hideAudioPrompt();
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', this.handleFirstGesture);
      window.removeEventListener('keydown', this.handleFirstGesture);
    }
  };

  private readonly handleMuteKeyDown = (e: KeyboardEvent): void => {
    if (
      e.code === 'KeyM' &&
      !e.repeat &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey
    ) {
      this.handleFirstGesture();
      this.hud.toggleAudioMute();
    }
  };

  async init(
    containerElement: HTMLElement,
    physics: PhysicsWorld,
    inputManager: InputManager,
    audioController?: AudioController,
  ): Promise<void> {
    this.containerElement = containerElement;
    this.inputManager = inputManager;
    this.audioController = audioController ?? null;
    this.displayedWeaponIds[0] = physics.player.weaponId;
    this.displayedWeaponIds[1] = physics.player2?.weaponId ?? physics.player.weaponId;

    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const resolution = Math.min(dpr, isIOSDevice() ? 1.5 : 2);

    await this.app.init({
      resizeTo: containerElement,
      backgroundColor: PALETTE.ARENA_BG,
      antialias: true,
      autoDensity: true,
      autoStart: false,
      resolution,
    });

    if (this.destroyed) {
      this.app.destroy(true, { children: true });
      return;
    }

    // QA/debug handle: lets the capture script render one frame on demand and
    // read the WebGL canvas, which is otherwise cleared by the compositor
    // before `toDataURL()` can see it. Also used by the automated playtests.
    (
      window as unknown as { __WOBBLE_APP__?: Application }
    ).__WOBBLE_APP__ = this.app;

    containerElement.appendChild(this.app.canvas);

    this.app.stage.addChild(this.worldContainer);
    this.app.stage.addChild(this.uiLayer);

    this.worldContainer.addChild(this.arenaLayer);
    this.worldContainer.addChild(this.eventLayer);
    this.worldContainer.addChild(this.hazardLayer);
    this.worldContainer.addChild(this.fightersLayer);
    this.worldContainer.addChild(this.combatVfxLayer);
    this.worldContainer.addChild(this.debrisLayer);
    this.worldContainer.addChild(this.damagePopupLayer);

    const scene = this;

    this.fighterRenderer = new FighterRenderer({
      get fightersLayer() {
        return scene.fightersLayer;
      },
      get weaponTextures() {
        return scene.weaponTextures;
      },
      get scaleRatio() {
        return scene.scaleRatio;
      },
      get offsetX() {
        return scene.offsetX;
      },
      get offsetY() {
        return scene.offsetY;
      },
      get scalePxPerMeter() {
        return scene.scalePxPerMeter;
      },
      get arenaHeightM() {
        return scene.activeMap.heightM;
      },
      get colorblindMode() {
        return scene.colorblindMode;
      },
      getFighterPartTexture: (skin, part) =>
        scene.fighterPartTextures.get(`${skin}:${part}`),
    });

    this.vfx = new VfxRenderer({
      get worldContainer() {
        return scene.worldContainer;
      },
      get combatVfxLayer() {
        return scene.combatVfxLayer;
      },
      get debrisLayer() {
        return scene.debrisLayer;
      },
      get damagePopupLayer() {
        return scene.damagePopupLayer;
      },
      get renderer() {
        return scene.app.renderer;
      },
      get offsetX() {
        return scene.offsetX;
      },
      get offsetY() {
        return scene.offsetY;
      },
      get scalePxPerMeter() {
        return scene.scalePxPerMeter;
      },
      get scaleRatio() {
        return scene.scaleRatio;
      },
      get viewportWidth() {
        return scene.viewportWidth;
      },
      get viewportHeight() {
        return scene.viewportHeight;
      },
      get arenaHeightM() {
        return scene.activeMap.heightM;
      },
      playSfx: (id, minIntervalMs, volumeScale, rate) =>
        scene.tryPlaySfx(id, minIntervalMs, volumeScale, rate),
      triggerHitFlash: (fighterId) =>
        scene.fighterRenderer.triggerHitFlash(fighterId),
      triggerWeaponScalePunch: (fighterId, scale, durationSec) =>
        scene.fighterRenderer.triggerWeaponScalePunch(
          fighterId,
          scale,
          durationSec,
        ),
      triggerWeaponSpin: (fighterId, durationSec) =>
        scene.fighterRenderer.triggerWeaponSpin(fighterId, durationSec),
      triggerAfterimage: (fighterId) =>
        scene.fighterRenderer.triggerAfterimage(fighterId),
      getPanTexture: () => scene.panTexture,
      getPropTexture: (id) => scene.propTextures.get(id),
      getMapSmokeTint: () => MAP_FRAME_THEME[scene.activeMap.id].smokeTint,
      triggerWeaponCritFlash: (targetFighterId, worldX, worldY) =>
        scene.fighterRenderer.triggerWeaponCritFlash(
          targetFighterId,
          worldX,
          worldY,
        ),
    });

    this.hud = new CombatHud({
      get uiLayer() {
        return scene.uiLayer;
      },
      get showDebugHud() {
        return scene.showDebugHud;
      },
      get colorblindMode() {
        return scene.colorblindMode;
      },
      getAudioController: () => scene.audioController,
      isAudioUnlocked: () =>
        scene.audioController?.isUnlocked ?? scene.audioUnlocked,
      onFirstGesture: () => scene.handleFirstGesture(),
      playSfx: (id, minIntervalMs, volumeScale) =>
        scene.tryPlaySfx(id, minIntervalMs, volumeScale),
      getWeaponTexture: (id) => scene.weaponTextures.get(id),
      getSkillTexture: (id) => scene.skillTextures.get(id),
      getUiTexture: (id) => scene.uiTextures.get(id),
      shouldShowControlHint: () => scene.controlHintShouldShow?.() ?? true,
      onControlHintDismissed: () => scene.controlHintDismissedCb?.(),
    });

    await this.preloadSceneAssets();
    if (this.destroyed) {
      this.app.destroy(true, { children: true });
      return;
    }

    this.buildRiftGlow();
    this.activeMap = physics.activeMap;
    this.arenaLayer.addChild(this.arenaGraphics);
    this.buildArenaGraphics();
    if (this.arenaBgSprite !== null) {
      this.arenaLayer.addChildAt(this.arenaBgSprite, 0);
    }
    this.buildCombatHazardVisuals();
    this.mapRenderer = new MapRenderer(this.hazardLayer, this.propTextures);
    this.mapRenderer.build(this.activeMap);
    this.eventRenderer = new MapEventRenderer(
      this.eventLayer,
      this.propTextures,
      this.scalePxPerMeter,
      this.scaleRatio,
    );
    this.eventRenderer.build(this.activeMap);

    this.vfx.buildProjectiles();
    this.vfx.buildParticleSystem();
    this.vfx.buildDebrisSystem();
    this.vfx.buildDamagePopupSystem();

    this.fighterRenderer.sync(physics);
    this.hud.build();
    this.setKeyBindings(this.keyBindings ?? inputManager.getKeyBindings());
    this.hud.layout(this.viewportWidth, this.viewportHeight);

    this.inputManager.setUiHitTest((clientX: number, clientY: number): boolean =>
      this.hitTestHudControls(clientX, clientY),
    );

    this.updateViewportLayout();
    this.lastRenderTimeMs = performance.now();

    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this.handleResize);
      window.visualViewport?.addEventListener('resize', this.handleResize);
      window.addEventListener('pointerdown', this.handleFirstGesture, {
        passive: true,
      });
      window.addEventListener('keydown', this.handleFirstGesture, {
        passive: true,
      });
      window.addEventListener('keydown', this.handleMuteKeyDown);
    }

    this.initialized = true;
  }

  private hitTestHudControls(clientX: number, clientY: number): boolean {
    if (!this.initialized || this.destroyed) {
      return false;
    }
    const rect = this.app.canvas.getBoundingClientRect();
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;
    return this.hud.hitTestLocal(localX, localY);
  }

  private async preloadSceneAssets(): Promise<void> {
    const weaponJobs = WEAPON_SLOT_ORDER.map(async (id) => {
      try {
        const tex = await Assets.load<Texture>(getWeaponSpritePath(id));
        if (tex != null && !this.destroyed) {
          this.weaponTextures.set(id, tex);
        }
      } catch {
        // Keep procedural Graphics fallback if texture fails to load
      }
    });
    const skillJobs = SKILL_ICON_IDS.map(async (id) => {
      try {
        const tex = await Assets.load<Texture>(getAbilityIconPath(id));

        if (tex != null && !this.destroyed) {
          this.skillTextures.set(id, tex);
        }
      } catch {
        // Keep the vector fallback icon if the PNG is not shipped yet.
      }
    });
    const panJob = (async () => {
      try {
        const tex = await Assets.load<Texture>(MINI_PAN_PROP_ASSET_PATH);
        if (tex != null && !this.destroyed) {
          this.panTexture = tex;
        }
      } catch {
        // Procedural debris fallback.
      }
    })();
    const propJobs = USED_PROP_IDS.map(async (id) => {
      try {
        const tex = await Assets.load<Texture>(PROP_ASSET_PATHS[id]);
        if (tex != null && !this.destroyed) {
          this.propTextures.set(id, tex);
        }
      } catch {
        // Keep procedural Graphics fallback if prop texture fails to load
      }
    });
    const vfxJobs = VFX_SHEET_IDS.map(async (id) => {
      try {
        const meta = VFX_SHEET_MANIFEST[id];
        const sheetTex = await Assets.load<Texture>(meta.path);
        if (sheetTex != null && !this.destroyed) {
          const frames: Texture[] = [];
          for (let i = 0; i < meta.frameCount; i++) {
            frames.push(
              new Texture({
                source: sheetTex.source,
                frame: new Rectangle(
                  i * meta.cellWidth,
                  0,
                  meta.cellWidth,
                  meta.cellHeight,
                ),
              }),
            );
          }
          this.vfx.setVfxFrames(id, frames);
        }
      } catch {
        // Keep procedural fallback VFX if sheet fails to load
      }
    });
    const mapBgJobs = MAP_ORDER.map(async (id) => {
      try {
        const tex = await Assets.load<Texture>(getMapBgPath(id));
        if (tex != null && !this.destroyed) {
          this.mapBgTextures.set(id, tex);
        }
      } catch {
        // Keep procedural dark slate grid fallback if backdrop fails to load
      }
    });
    const themedMapPropJobs = MAP_ORDER.flatMap((mapId) =>
      THEMED_MAP_PROP_IDS.map(async (kind) => {
        try {
          const tex = await Assets.load<Texture>(
            getMapThemedPropPath(mapId, kind),
          );
          if (tex != null && !this.destroyed) {
            this.mapPropTextures.set(`${mapId}:${kind}`, tex);
          }
        } catch {
          // Fall back to default prop texture if themed variant fails to load
        }
      }),
    );
    const uiJobs = AVAILABLE_UI_ASSETS.map(async (id) => {
      try {
        const tex = await Assets.load<Texture>(`./assets/ui/${id}.png`);
        if (tex != null && !this.destroyed) {
          this.uiTextures.set(id, tex);
        }
      } catch {
        // Keep Graphics fallback
      }
    });
    const fighterPartJobs = FIGHTER_SKIN_IDS.flatMap((skin) =>
      FIGHTER_PART_IDS.map(async (part) => {
        try {
          const tex = await Assets.load<Texture>(getFighterPartPath(skin, part));
          if (tex != null && !this.destroyed) {
            this.fighterPartTextures.set(`${skin}:${part}`, tex);
          }
        } catch {
          // Keep procedural Graphics fallback if fighter part sprite fails to load
        }
      }),
    );
    await Promise.all([
      ...weaponJobs,
      ...skillJobs,
      ...propJobs,
      ...vfxJobs,
      ...mapBgJobs,
      ...themedMapPropJobs,
      ...uiJobs,
      ...fighterPartJobs,
      panJob,
    ]);
  }

  /** Resolves a themed prop texture for the active map, falling back to shared props. */
  private getThemedPropTexture(kind: ThemedMapPropId): Texture | undefined {
    return (
      this.mapPropTextures.get(`${this.activeMap.id}:${kind}`) ??
      this.propTextures.get(kind)
    );
  }

  /** Animated Rift glow layers that give the arena depth behind the HUD. */
  private buildRiftGlow(): void {
    const specs = [
      { x: 600, y: 250, r: 300, color: 0x00e5ff, alpha: 0.1 },
      { x: 240, y: 420, r: 220, color: 0x00bcd4, alpha: 0.08 },
      { x: 980, y: 430, r: 240, color: 0x76ff03, alpha: 0.07 },
      { x: 600, y: 640, r: 320, color: 0x2b3344, alpha: 0.18 },
    ];
    for (const spec of specs) {
      const g = new Graphics()
        .circle(0, 0, spec.r)
        .fill({ color: spec.color, alpha: spec.alpha * 0.5 })
        .circle(0, 0, spec.r * 0.62)
        .fill({ color: spec.color, alpha: spec.alpha })
        .circle(0, 0, spec.r * 0.3)
        .fill({ color: 0xffffff, alpha: spec.alpha * 0.4 });
      g.position.set(spec.x, spec.y);
      this.riftGlowLayer.addChild(g);
      this.riftGlows.push(g);
    }
    this.arenaLayer.addChild(this.riftGlowLayer);
  }

  /** Brighter Rift ambience for the lobby, calmer during a match. */
  setLobbyMode(active: boolean): void {
    this.lobbyGlowIntensity = active ? 1 : 0.5;
  }

  private updateRiftGlow(dtSec: number): void {
    this.glowTimeSec += dtSec;
    for (let i = 0; i < this.riftGlows.length; i++) {
      const g = this.riftGlows[i];
      const phase = this.glowTimeSec * (0.35 + i * 0.08) + i * 1.7;
      g.x += Math.sin(phase) * 8 * dtSec;
      g.y += Math.cos(phase * 0.8) * 5 * dtSec;
      g.alpha =
        (0.55 + 0.45 * Math.sin(phase * 1.3)) * this.lobbyGlowIntensity;
      const s = 1 + Math.sin(phase) * 0.05;
      g.scale.set(s);
    }
  }

  private buildArenaGraphics(): void {
    const wPx = this.activeMap.widthM * PIXELS_PER_METER;
    const hPx = this.activeMap.heightM * PIXELS_PER_METER;
    const wallPx = WALL_THICKNESS_M * PIXELS_PER_METER;
    const bgTex = this.mapBgTextures.get(this.activeMap.id) ?? null;

    this.riftGlowLayer.tint = this.activeMap.accentColor;
    this.arenaGraphics.clear();
    if (bgTex !== null) {
      if (this.arenaBgSprite === null) {
        this.arenaBgSprite = new Sprite(bgTex);
        this.arenaBgSprite.anchor.set(0.5, 0.5);
      } else {
        this.arenaBgSprite.texture = bgTex;
      }
      if (this.arenaBgSprite.parent === null) {
        this.arenaLayer.addChildAt(this.arenaBgSprite, 0);
      }
      const texW = Math.max(1, bgTex.width);
      const texH = Math.max(1, bgTex.height);
      const bgScale = Math.max(wPx / texW, hPx / texH);
      this.arenaBgSprite.position.set(wPx * 0.5, hPx * 0.5);
      this.arenaBgSprite.scale.set(bgScale);
      this.arenaBgSprite.alpha = 0.88;
      this.arenaBgSprite.visible = true;
    } else {
      if (this.arenaBgSprite !== null) {
        this.arenaBgSprite.visible = false;
      }
      this.arenaGraphics.rect(0, 0, wPx, hPx).fill(PALETTE.ARENA_SURFACE);
    }

    const theme = MAP_FRAME_THEME[this.activeMap.id];
    const gridStepPx = 2 * PIXELS_PER_METER;
    const gridAlpha = bgTex !== null ? 0.08 : 0.28;
    for (let x = gridStepPx; x < wPx; x += gridStepPx) {
      this.arenaGraphics
        .moveTo(x, wallPx)
        .lineTo(x, hPx - wallPx)
        .stroke({ color: theme.gridColor, width: 1, alpha: gridAlpha });
    }
    for (let y = gridStepPx; y < hPx; y += gridStepPx) {
      this.arenaGraphics
        .moveTo(wallPx, y)
        .lineTo(wPx - wallPx, y)
        .stroke({ color: theme.gridColor, width: 1, alpha: gridAlpha });
    }

    this.arenaGraphics
      .rect(0, hPx - wallPx, wPx, wallPx)
      .fill(theme.borderFill);
    this.arenaGraphics.rect(0, 0, wPx, wallPx).fill(theme.borderFill);
    this.arenaGraphics
      .rect(0, wallPx, wallPx, hPx - wallPx * 2)
      .fill(theme.borderFill);
    this.arenaGraphics
      .rect(wPx - wallPx, wallPx, wallPx, hPx - wallPx * 2)
      .fill(theme.borderFill);

    this.arenaGraphics
      .rect(wallPx, wallPx, wPx - wallPx * 2, hPx - wallPx * 2)
      .stroke({ color: theme.rimStroke, width: 2.5 });

    for (let i = this.platformSprites.length - 1; i >= 0; i--) {
      const old = this.platformSprites[i];
      old.parent?.removeChild(old);
      old.destroy();
    }
    this.platformSprites.length = 0;

    const platformTex = this.getThemedPropTexture('platform');
    const mapPlatforms = this.activeMap.platforms;
    for (let i = 0; i < mapPlatforms.length; i++) {
      const p = mapPlatforms[i];
      if (p.kind !== 'static') {
        continue;
      }
      const platX = (p.centerX - p.width * 0.5) * PIXELS_PER_METER;
      const platY =
        (this.activeMap.heightM - (p.centerY + p.height * 0.5)) * PIXELS_PER_METER;
      const platW = p.width * PIXELS_PER_METER;
      const platH = p.height * PIXELS_PER_METER;

      if (platformTex !== undefined) {
        const sprite = new Sprite(platformTex);
        sprite.anchor.set(0.5, 0.22);
        sprite.position.set(p.centerX * PIXELS_PER_METER, platY);
        sprite.width = platW + 8;
        sprite.height = Math.max(platH * 1.65, 34);
        this.platformSprites.push(sprite);
        this.arenaLayer.addChild(sprite);
      } else {
        this.arenaGraphics
          .rect(platX, platY, platW, platH)
          .fill(theme.borderFill)
          .stroke({ color: theme.rimStroke, width: 2 });
        this.arenaGraphics
          .rect(platX + 1, platY + 1, platW - 2, 3)
          .fill(theme.rimStroke);
      }
    }
  }

  private buildCombatHazardVisuals(): void {
    this.spikePitGraphics.clear();
    if (this.spikePitSprite !== null) {
      this.spikePitSprite.visible = false;
    }
    const spike = this.activeMap.spikePit;
    if (spike !== null) {
      const pitW = spike.width * PIXELS_PER_METER;
      const pitH = spike.height * PIXELS_PER_METER;
      const pitLeft =
        (spike.centerX - spike.width * 0.5) * PIXELS_PER_METER;
      const pitTop =
        (this.activeMap.heightM - (spike.centerY + spike.height * 0.5)) *
        PIXELS_PER_METER;
    const spikeTex = this.propTextures.get('spike_pit');
    if (spikeTex !== undefined) {
      if (this.spikePitSprite === null) {
        this.spikePitSprite = new Sprite(spikeTex);
        this.spikePitSprite.anchor.set(0.5, 1);
      } else {
        this.spikePitSprite.texture = spikeTex;
      }
      this.spikePitSprite.position.set(
        spike.centerX * PIXELS_PER_METER,
        pitTop + pitH,
      );
      this.spikePitSprite.width = pitW;
      this.spikePitSprite.height = Math.max(pitH, 28);
      this.hazardLayer.addChild(this.spikePitSprite);
    } else {
      this.spikePitGraphics
        .rect(pitLeft, pitTop + pitH * 0.45, pitW, pitH * 0.55)
        .fill(HAZARD_PALETTE.SPIKE_PIT_BASE)
        .stroke({ color: HAZARD_PALETTE.SPIKE_PIT_CAUTION, width: 2 });

      const stripeW = 14;
      for (let sx = pitLeft + 4; sx < pitLeft + pitW - 10; sx += stripeW * 2) {
        this.spikePitGraphics
          .rect(
            sx,
            pitTop + pitH * 0.68,
            Math.min(stripeW, pitLeft + pitW - sx - 2),
            5,
          )
          .fill(HAZARD_PALETTE.SPIKE_PIT_CAUTION);
      }

      const spikeCount = 9;
      const spikeStep = pitW / spikeCount;
      for (let i = 0; i < spikeCount; i++) {
        const baseX = pitLeft + i * spikeStep;
        const midX = baseX + spikeStep * 0.5;
        const baseY = pitTop + pitH * 0.55;
        const tipY = pitTop - 2;
        this.spikePitGraphics
          .moveTo(baseX + 2, baseY)
          .lineTo(midX, tipY)
          .lineTo(baseX + spikeStep - 2, baseY)
          .closePath()
          .fill(HAZARD_PALETTE.SPIKE_PIT_STEEL)
          .stroke({ color: HAZARD_PALETTE.SPIKE_PIT_CAUTION, width: 1.5 });
      }
      this.hazardLayer.addChild(this.spikePitGraphics);
    }
  }

    const bounceTex = this.getThemedPropTexture('bounce_pad');
    const pads = this.activeMap.bouncePads;
    for (let i = 0; i < pads.length; i++) {
      const pad = pads[i];
      const padW = pad.width * PIXELS_PER_METER;
      const padH = pad.height * PIXELS_PER_METER;
      const root = new Container();
      if (bounceTex !== undefined) {
        const s = new Sprite(bounceTex);
        s.anchor.set(0.5, 0.5);
        s.width = padW;
        s.height = Math.max(padH, 18);
        root.addChild(s);
      } else {
        const g = new Graphics()
          .roundRect(-padW * 0.5, -padH * 0.5, padW, padH, 4)
          .fill(HAZARD_PALETTE.BOUNCE_PAD_PRIMARY)
          .stroke({ color: HAZARD_PALETTE.BOUNCE_PAD_ACCENT, width: 2 })
          .rect(-padW * 0.42, -padH * 0.5, padW * 0.84, 4)
          .fill(HAZARD_PALETTE.BOUNCE_PAD_ACCENT);
        root.addChild(g);
      }

      root.position.set(
        pad.centerX * PIXELS_PER_METER,
        (this.activeMap.heightM - pad.centerY) * PIXELS_PER_METER,
      );
      this.vfx.registerBouncePad(root);
      this.hazardLayer.addChild(root);
    }

    const barrelTex = this.getThemedPropTexture('explosive_barrel');
    const barrels = this.activeMap.barrels;
    for (let i = 0; i < barrels.length; i++) {
      const def = barrels[i];
      const bW = def.width * PIXELS_PER_METER;
      const bH = def.height * PIXELS_PER_METER;
      const root = new Container();
      if (barrelTex !== undefined) {
        const s = new Sprite(barrelTex);
        s.anchor.set(0.5, 0.5);
        s.width = bW;
        s.height = bH;
        root.addChild(s);
      } else {
        const g = new Graphics()
          .roundRect(-bW * 0.5, -bH * 0.5, bW, bH, 5)
          .fill(HAZARD_PALETTE.BARREL_PRIMARY)
          .stroke({ color: HAZARD_PALETTE.BARREL_OUTLINE, width: 2.5 })
          .rect(-bW * 0.46, -bH * 0.18, bW * 0.92, bH * 0.36)
          .fill(HAZARD_PALETTE.BARREL_ACCENT)
          .moveTo(0, -bH * 0.14)
          .lineTo(bW * 0.22, 0)
          .lineTo(0, bH * 0.14)
          .lineTo(-bW * 0.22, 0)
          .closePath()
          .fill(PALETTE.SPARK_COLOR);
        root.addChild(g);
      }

      root.position.set(
        def.centerX * PIXELS_PER_METER,
        (this.activeMap.heightM - def.centerY) * PIXELS_PER_METER,
      );
      this.vfx.registerBarrel(root);
      this.hazardLayer.addChild(root);
    }
  }

  private tryPlaySfx(
    id: SfxId,
    minIntervalMs = 0,
    volumeScale = 1,
    rate = 1,
  ): void {
    if (this.audioController === null || this.audioController.isMuted) {
      return;
    }
    const now = performance.now();
    const last = this.lastSfxAtMs[id] ?? -Infinity;
    if (now - last < minIntervalMs) {
      return;
    }
    this.lastSfxAtMs[id] = now;
    if (volumeScale === 1 && rate === 1) {
      this.audioController.playSfx(id);
    } else {
      this.sfxOptions.volumeScale = Math.max(0, volumeScale);
      this.sfxOptions.rate = rate;
      this.audioController.playSfx(id, this.sfxOptions);
    }
  }

  private updateViewportLayout(): void {
    const elWidth = this.containerElement?.clientWidth ?? 0;
    const elHeight = this.containerElement?.clientHeight ?? 0;
    const winWidth = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const winHeight = typeof window !== 'undefined' ? window.innerHeight : 720;

    this.viewportWidth = Math.max(1, elWidth > 0 ? elWidth : winWidth);
    this.viewportHeight = Math.max(1, elHeight > 0 ? elHeight : winHeight);

    const map = this.activeMap;
    this.scalePxPerMeter = Math.min(
      this.viewportWidth / map.widthM,
      this.viewportHeight / map.heightM,
    );
    if (!this.camInitialized) {
      this.camCenterX = map.widthM * 0.5;
      this.camCenterY = map.heightM * 0.5;
      this.camInitialized = true;
    }
    this.applyCameraView();
    this.fighterRenderer.applyVisualScaleAll();
    this.hud.layout(this.viewportWidth, this.viewportHeight);
  }

  private applyCameraView(): void {
    const map = this.activeMap;
    this.scaleRatio = this.scalePxPerMeter / PIXELS_PER_METER;
    this.offsetX =
      this.viewportWidth * 0.5 - this.camCenterX * this.scalePxPerMeter;
    this.offsetY =
      this.viewportHeight * 0.5 -
      (map.heightM - this.camCenterY) * this.scalePxPerMeter;
    this.inputManager?.setViewportTransform(
      this.offsetX,
      this.offsetY,
      this.scalePxPerMeter,
      map.heightM,
    );
    this.arenaLayer.position.set(this.offsetX, this.offsetY);
    this.arenaLayer.scale.set(this.scaleRatio);
    this.hazardLayer.position.set(this.offsetX, this.offsetY);
    this.hazardLayer.scale.set(this.scaleRatio);
    this.eventLayer.position.set(this.offsetX, this.offsetY);
    this.eventLayer.scale.set(this.scaleRatio);
    this.eventRenderer?.setTransform(this.scalePxPerMeter, this.scaleRatio);
    this.fighterRenderer?.applyVisualScaleAll();
  }

  private updateDynamicCamera(physics: PhysicsWorld, dtSec: number): void {
    const map = this.activeMap;
    const a = physics.player.bodies.torso.getPosition();
    const p2 = physics.player2;
    const b = p2 !== null ? p2.bodies.torso.getPosition() : a;
    const midX = (a.x + b.x) * 0.5;
    const midY = (a.y + b.y) * 0.5;
    const dx = Math.abs(a.x - b.x);
    const dy = Math.abs(a.y - b.y);

    // Tighter of "both fighters + padding" and the 24 m minimum width wins:
    // the view is never narrower than 24 m, and grows as the duel spreads out.
    const neededW = Math.max(
      CAMERA_MIN_VIEW_WIDTH_M,
      dx + CAMERA_FIGHTER_PADDING_M,
    );
    const neededH = Math.max(
      CAMERA_MIN_VIEW_HEIGHT_M,
      dy + CAMERA_FIGHTER_V_PADDING_M,
    );
    const fighterFitScale = Math.min(
      this.viewportWidth / neededW,
      this.viewportHeight / neededH,
    );

    // Zoom-out floor: the whole playfield width, so no map is cropped sideways
    // (a 56 m map keeps its extra 2 m instead of clipping the wall).
    const widestViewM = Math.max(CAMERA_MAX_VIEW_WIDTH_M, map.widthM);
    const minScale = this.viewportWidth / widestViewM;
    const desiredScale = Math.max(minScale, fighterFitScale);

    const k = 1 - Math.exp(-CAMERA_ZOOM_LERP_RATE * dtSec);
    this.scalePxPerMeter += (desiredScale - this.scalePxPerMeter) * k;
    const viewW = this.viewportWidth / this.scalePxPerMeter;
    const viewH = this.viewportHeight / this.scalePxPerMeter;
    const minX = viewW >= map.widthM ? map.widthM * 0.5 : viewW * 0.5;
    const maxX =
      viewW >= map.widthM ? map.widthM * 0.5 : map.widthM - viewW * 0.5;
    const minY = viewH >= map.heightM ? map.heightM * 0.5 : viewH * 0.5;
    const maxY =
      viewH >= map.heightM ? map.heightM * 0.5 : map.heightM - viewH * 0.5;
    const targetX = Math.max(minX, Math.min(maxX, midX));
    const targetY = Math.max(minY, Math.min(maxY, midY));
    this.camCenterX += (targetX - this.camCenterX) * k;
    this.camCenterY += (targetY - this.camCenterY) * k;
    this.applyCameraView();
  }

  /** Rebuild every map-bound visual after a pre-match arena pick. */
  setActiveMap(map: MapDefinition): void {
    if (this.activeMap.id === map.id && this.mapRenderer !== null) {
      return;
    }
    this.activeMap = map;
    this.camCenterX = map.widthM * 0.5;
    this.camCenterY = map.heightM * 0.5;
    this.camInitialized = false;
    this.hazardLayer.removeChildren();
    this.spikePitSprite = null;
    this.vfx.clearHazardRegistrations();
    if (this.mapRenderer === null) {
      this.mapRenderer = new MapRenderer(this.hazardLayer, this.propTextures);
    } else {
      this.mapRenderer.destroy();
    }
    this.mapRenderer.build(map);
    if (this.eventRenderer === null) {
      this.eventRenderer = new MapEventRenderer(
        this.eventLayer,
        this.propTextures,
        this.scalePxPerMeter,
        this.scaleRatio,
      );
    }
    this.eventRenderer.build(map);
    this.buildArenaGraphics();
    this.buildCombatHazardVisuals();
    this.updateViewportLayout();
  }

  setActiveMapById(id: MapId): void {
    this.setActiveMap(getMapDefinition(id));
  }

  get activeMapId(): MapId {
    return this.activeMap.id;
  }

  resetEffects(): void {
    this.worldContainer.position.set(0, 0);
    this.vfx.resetEffects();
    this.fighterRenderer.resetEffects();
    this.hud.resetEffects();
    this.displayedWeaponIds[0] = 'knight_sword';
    this.displayedWeaponIds[1] = 'knight_sword';
    this.lastSfxAtMs = {};
  }

  render(
    physics: PhysicsWorld,
    input: Readonly<InputState>,
    hitEvents: readonly ImpactEvent[],
    hitEventCount: number,
    fps: number,
    combatState?: CombatSceneRenderState,
  ): void {
    if (!this.initialized || this.destroyed) {
      return;
    }

    const nowMs = performance.now();
    const rawDeltaMs = nowMs - this.lastRenderTimeMs;
    this.lastRenderTimeMs = nowMs;
    const dtSec =
      rawDeltaMs > 0 ? Math.min(rawDeltaMs, 50) * 0.001 : FIXED_DT_SEC;
    this.vfx.advanceTime(dtSec);
    this.updateRiftGlow(dtSec);
    this.updateDynamicCamera(physics, dtSec);

    const map = this.activeMap;
    physics.recycleOutOfBoundsProjectiles(
      -2,
      map.widthM + 2,
      -3,
      map.heightM + 2,
    );
    this.mapRenderer?.update(
      physics._mapState,
      physics._mapState.elapsedSec,
    );
    this.eventRenderer?.update(
      physics._mapState,
      physics._mapState.elapsedSec,
    );

    this.fighterRenderer.sync(physics);
    this.syncWeaponVisuals(physics);
    this.fighterRenderer.render(dtSec);

    this.vfx.syncProjectiles(
      combatState?.activeProjectiles ?? physics.activeProjectiles,
    );
    this.vfx.setSkillVfxFighters(physics.allFighters);
    this.vfx.syncGlacialWalls(physics.allFighters);
    if (combatState !== undefined) {
      this.vfx.processCombatVfx(combatState);
    }
    this.vfx.updateBarrelAnimations(physics);
    this.vfx.updateBouncePadAnimations(dtSec);
    this.vfx.handleImpactEvents(physics, hitEvents, hitEventCount);
    this.vfx.updateAnimations(dtSec);
    this.vfx.updateShakeAndParticles(dtSec);
    this.vfx.updateDebris(dtSec);
    this.vfx.updateDamagePopups(dtSec);
    if (this.uiLayer.visible) {
      this.hud.updateTouchOverlay(input, this.inputManager);
      this.hud.update(nowMs, physics, input, fps, combatState);
    }

    this.app.render();
  }

  private syncWeaponVisuals(physics: PhysicsWorld): void {
    const p1Id = physics.player.weaponId;
    if (p1Id !== this.displayedWeaponIds[0]) {
      this.displayedWeaponIds[0] = p1Id;
      this.fighterRenderer.rebuildWeaponVisual(1, p1Id);
    }
    const p2 = physics.player2;
    if (p2 !== null && p2.weaponId !== this.displayedWeaponIds[1]) {
      this.displayedWeaponIds[1] = p2.weaponId;
      this.fighterRenderer.rebuildWeaponVisual(p2.fighterId, p2.weaponId);
    }
  }

  renderHitStopEffects(rawDeltaMs: number): void {
    if (!this.initialized || this.destroyed) {
      return;
    }
    this.lastRenderTimeMs = performance.now();
    const dtSec = Math.min(Math.max(rawDeltaMs, 0), 100) * 0.001;
    this.vfx.advanceTime(dtSec);
    this.vfx.updateBouncePadAnimations(dtSec);
    this.vfx.updateAnimations(dtSec);
    this.vfx.updateShakeAndParticles(dtSec);
    this.vfx.updateDebris(dtSec);
    this.vfx.updateDamagePopups(dtSec);
    this.app.render();
  }

  destroy(): void {
    this.destroyed = true;
    this.inputManager?.setUiHitTest(null);
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this.handleResize);
      window.visualViewport?.removeEventListener('resize', this.handleResize);
      window.removeEventListener('pointerdown', this.handleFirstGesture);
      window.removeEventListener('keydown', this.handleFirstGesture);
      window.removeEventListener('keydown', this.handleMuteKeyDown);
    }

    this.fighterRenderer.destroyAll();
    this.vfx.destroy();

    this.weaponTextures.clear();
    this.fighterPartTextures.clear();
    this.skillTextures.clear();
    this.panTexture = null;
    this.eventRenderer?.destroy();
    this.eventRenderer = null;
    this.propTextures.clear();
    this.mapPropTextures.clear();
    this.platformSprites.length = 0;
    this.spikePitSprite = null;
    this.mapBgTextures.clear();
    this.arenaBgSprite = null;

    if (this.initialized) {
      this.app.destroy(true, { children: true });
      this.initialized = false;
    }
  }
}
