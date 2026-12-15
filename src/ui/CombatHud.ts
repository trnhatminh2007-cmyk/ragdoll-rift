import {
  Container,
  Graphics,
  NineSliceSprite,
  Sprite,
  Text,
  TextStyle,
  Texture,
} from 'pixi.js';
import type { AudioController, SfxId } from '../audio/AudioManager';
import type { UiAssetId } from '../config/assetManifest';
import {
  PALETTE,
  resolveFighterColors,
  ULTIMATE_MAX,
  type ColorblindMode,
  type WeaponId,
} from '../config/constants';
import { DEFAULT_KEY_BINDINGS, type KeyBindings } from '../config/settings';
import { STRINGS } from '../config/strings';
import { WEAPONS, type WeaponSkillId, type WeaponUltimateId } from '../config/weapons';
import type { InputState } from '../core/InputManager';
import type { PhysicsWorld } from '../core/PhysicsWorld';
import type { CombatSceneRenderState } from '../scenes/ArenaScene';
import { FONT_BODY, FONT_DISPLAY } from './fonts';
import {
  drawSkillVectorIcon,
  drawUiVectorIcon,
  drawUltimateVectorIcon,
  drawWeaponVectorIcon,
} from './hudIcons';
import {
  createHudButton,
  drawHudBackdrop,
  hitTestButton,
  hitTestRect,
  layoutHudButton,
  type HudButton,
} from './hudButtons';
import { formatKeyCodeLabel } from './icons';
import { getWeaponDisplayName } from './weaponLabels';

const PAD = 16;
const BAR_HEIGHT = 16;
const HUD_UPDATE_INTERVAL_MS = 100;
const CENTER_BTN_W = 34;
const CENTER_BTN_H = 30;
const LOADOUT_SLOT_COUNT = 3;

export interface CombatHudHost {
  readonly uiLayer: Container;
  readonly showDebugHud: boolean;
  readonly colorblindMode: ColorblindMode;
  getAudioController(): AudioController | null;
  isAudioUnlocked(): boolean;
  onFirstGesture(): void;
  playSfx(id: SfxId, minIntervalMs?: number, volumeScale?: number): void;
  getWeaponTexture?(id: WeaponId): Texture | undefined;
  getUiTexture?(id: UiAssetId): Texture | undefined;
  getSkillTexture?(id: string): Texture | undefined;
  shouldShowControlHint?(): boolean;
  onControlHintDismissed?(): void;
}

export interface CombatHudCallbacks {
  onOpenSettings(): void;
  onPause(): void;
  onRematch(): void;
  onChangeLoadout?(): void;
  onMainMenu(): void;
}

interface PlayerHudWidgets {
  readonly side: 1 | 2;
  readonly group: Container;
  readonly backdrop: Graphics;
  readonly barBg: Graphics;
  readonly barGhost: Graphics;
  readonly barFill: Graphics;
  readonly barTicks: Graphics;
  readonly label: Text;
  readonly hpText: Text;
  readonly weaponText: Text;
  readonly actionRow: Container;
  readonly slotContainers: readonly Container[];
  readonly slotBgs: readonly Graphics[];
  readonly slotIcons: readonly Graphics[];
  readonly slotSprites: readonly Sprite[];
  readonly weaponKeyBg: Graphics;
  readonly weaponKeyText: Text;
  readonly skillContainer: Container;
  readonly skillBg: Graphics;
  readonly skillIcon: Graphics;
  readonly skillSprite: Sprite;
  readonly skillCdFill: Graphics;
  readonly skillCdText: Text;
  readonly skillKeyBg: Graphics;
  readonly skillKeyText: Text;
  readonly ultContainer: Container;
  readonly ultGlowRing: Graphics;
  readonly ultBg: Graphics;
  readonly ultIcon: Graphics;
  readonly ultSprite: Sprite;
  readonly ultPctText: Text;
  readonly ultBarBg: Graphics;
  readonly ultBarFill: Graphics;
  readonly ultKeyBg: Graphics;
  readonly ultKeyText: Text;
  lastHp: number;
  lastMaxHp: number;
  ghostRatio: number;
  lastGhostDrawnRatio: number;
  lastWeapon: WeaponId | '';
  readonly lastLoadout: WeaponId[];
  lastSkillId: WeaponSkillId | '';
  lastSkillCdCeil: number;
  lastUltId: WeaponUltimateId | '';
  lastUltPct: number;
  lastUltReady: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/**
 * Icon-first PvP HUD: mirrored P1/P2 HP bars, 3 weapon icon slots with active
 * highlight, Normal Skill icon + cooldown overlay, Ultimate icon + % gauge +
 * per-frame 100% glow pulse, and top-center Score flanked by Audio/Pause icons.
 * Strictly zero-alloc in `update()`.
 */
export class CombatHud {
  private readonly host: CombatHudHost;
  private callbacks: CombatHudCallbacks = {
    onOpenSettings: () => {},
    onPause: () => {},
    onRematch: () => {},
    onMainMenu: () => {},
  };

  private viewportWidth = 1280;
  private viewportHeight = 720;
  private keyBindings: KeyBindings = { ...DEFAULT_KEY_BINDINGS };

  private readonly p1: PlayerHudWidgets;
  private readonly p2: PlayerHudWidgets;
  private readonly topGroup = new Container();
  private readonly topBackdrop = new Graphics();
  private readonly centerGroup = new Container();
  private readonly overlayGroup = new Container();
  private readonly bottomGroup = new Container();

  private readonly scoreText!: Text;
  private readonly roundText!: Text;
  private readonly onlineStatusText!: Text;
  private readonly countdownText!: Text;
  private readonly roundBannerText!: Text;
  private readonly controlsText!: Text;
  private readonly fpsText!: Text;
  private readonly audioPromptText!: Text;

  private readonly overlayDim = new Graphics();
  private readonly overlayPanelBg = new Graphics();
  private overlayPanelNine: NineSliceSprite | null = null;
  private readonly overlayTitle!: Text;
  private readonly overlaySubtitle!: Text;
  private readonly rematchButton: HudButton;
  private readonly loadoutButton: HudButton;
  private readonly menuButton: HudButton;

  private readonly muteButton = new Container();
  private readonly muteBg = new Graphics();
  private muteNine: NineSliceSprite | null = null;
  private readonly muteIcon = new Graphics();
  private readonly pauseButton = new Container();
  private readonly pauseBg = new Graphics();
  private pauseNine: NineSliceSprite | null = null;
  private readonly pauseIcon = new Graphics();

  private barWidth = 320;
  private wepSize = 34;
  private abSize = 38;
  private lastP1Wins = -1;
  private lastP2Wins = -1;
  private lastDuelRound = -1;
  private lastDuelPhase = '';
  private lastCountdownTenths = -1;
  private lastRoundWinner = -1;
  private lastMatchWinner = -1;
  private lastFightAnnounce = -1;
  private lastOnlineBadge = '';
  private lastOnlineDisconnected = false;
  private lastDisplayedMuted: boolean | null = null;
  private lastColorblind: ColorblindMode | null = null;
  private lastHudUpdateMs = -HUD_UPDATE_INTERVAL_MS;
  private lastDisplayedFps = -1;
  private onboardingShown = false;
  private onboardingHideAtMs = 0;

  constructor(host: CombatHudHost) {
    this.host = host;

    this.p1 = this.createPlayerWidgets(1);
    this.p2 = this.createPlayerWidgets(2);

    this.scoreText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: FONT_DISPLAY,
        fontSize: 24,
        fontWeight: '900',
        fill: PALETTE.PLAYER_OUTLINE,
        stroke: { color: 0x0b0f17, width: 4 },
      }),
    });
    this.scoreText.anchor.set(0.5, 0);

    this.roundText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: FONT_BODY,
        fontSize: 11,
        fontWeight: '700',
        fill: 0x90a4ae,
      }),
    });
    this.roundText.anchor.set(0.5, 0);

    this.onlineStatusText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: FONT_BODY,
        fontSize: 10,
        fontWeight: '800',
        fill: 0x76ff03,
      }),
    });
    this.onlineStatusText.anchor.set(0.5, 0);
    this.onlineStatusText.visible = false;

    this.countdownText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: FONT_DISPLAY,
        fontSize: 96,
        fontWeight: '900',
        fill: PALETTE.PLAYER_ACCENT,
        stroke: { color: 0x0b0f17, width: 8 },
      }),
    });
    this.countdownText.anchor.set(0.5, 0.5);

    this.roundBannerText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: FONT_DISPLAY,
        fontSize: 34,
        fontWeight: '900',
        fill: PALETTE.PLAYER_OUTLINE,
        stroke: { color: 0x0b0f17, width: 6 },
      }),
    });
    this.roundBannerText.anchor.set(0.5, 0.5);

    this.controlsText = new Text({
      text: STRINGS.CONTROLS_HINT_PVP_SHORT,
      style: new TextStyle({
        fontFamily: FONT_BODY,
        fontSize: 13,
        fontWeight: '600',
        fill: PALETTE.PLAYER_ACCENT,
        stroke: { color: 0x070b12, width: 3 },
      }),
    });
    this.controlsText.anchor.set(0.5, 1);
    this.controlsText.visible = false;

    this.fpsText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: FONT_BODY,
        fontSize: 12,
        fontWeight: '600',
        fill: 0x90a4ae,
      }),
    });
    this.fpsText.visible = this.host.showDebugHud;

    this.audioPromptText = new Text({
      text: STRINGS.AUDIO_PROMPT,
      style: new TextStyle({
        fontFamily: FONT_BODY,
        fontSize: 12,
        fontWeight: '600',
        fill: 0xcfd8dc,
      }),
    });
    this.audioPromptText.anchor.set(1, 1);
    this.audioPromptText.alpha = 0.75;

    this.overlayTitle = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: FONT_DISPLAY,
        fontSize: 64,
        fontWeight: '900',
        fill: PALETTE.PLAYER_ACCENT,
        stroke: { color: 0x0b0f17, width: 8 },
      }),
    });
    this.overlayTitle.anchor.set(0.5, 0.5);
    this.overlaySubtitle = new Text({
      text: STRINGS.DUEL_BEST_OF,
      style: new TextStyle({
        fontFamily: FONT_BODY,
        fontSize: 16,
        fontWeight: '700',
        fill: 0xcfd8dc,
      }),
    });
    this.overlaySubtitle.anchor.set(0.5, 0.5);

    this.rematchButton = createHudButton(STRINGS.DUEL_REMATCH_BUTTON, true);
    this.loadoutButton = createHudButton(STRINGS.DUEL_CHANGE_LOADOUT_BUTTON, false);
    this.menuButton = createHudButton(STRINGS.DUEL_MAIN_MENU_BUTTON, false);
    this.rematchButton.container.on('pointerdown', () => this.callbacks.onRematch());
    this.loadoutButton.container.on('pointerdown', () =>
      this.callbacks.onChangeLoadout?.(),
    );
    this.menuButton.container.on('pointerdown', () => this.callbacks.onMainMenu());

    this.muteButton.eventMode = 'static';
    this.muteButton.cursor = 'pointer';
    this.muteButton.addChild(this.muteBg, this.muteIcon);
    this.muteButton.on('pointerdown', () => {
      this.host.onFirstGesture();
      this.toggleAudioMute();
    });

    this.pauseButton.eventMode = 'static';
    this.pauseButton.cursor = 'pointer';
    this.pauseButton.addChild(this.pauseBg, this.pauseIcon);
    this.pauseButton.on('pointerdown', () => this.callbacks.onPause());

    this.syncKeycapLabels();
  }

  private createPlayerWidgets(side: 1 | 2): PlayerHudWidgets {
    type FontWeight = '400' | '500' | '600' | '700' | '800' | '900';
    const mkStyle = (size: number, weight: FontWeight, fill: number): TextStyle =>
      new TextStyle({
        fontFamily: FONT_BODY,
        fontSize: size,
        fontWeight: weight,
        fill,
      });

    const primary = side === 1 ? PALETTE.PLAYER_PRIMARY : PALETTE.PLAYER2_PRIMARY;
    const group = new Container();
    const backdrop = new Graphics();
    const barBg = new Graphics();
    const barGhost = new Graphics();
    const barFill = new Graphics();
    const barTicks = new Graphics();

    const label = new Text({
      text: side === 1 ? STRINGS.DUEL_P1 : STRINGS.DUEL_P2,
      style: mkStyle(16, '800', primary),
    });
    label.anchor.set(side === 1 ? 0 : 1, 0);

    const hpText = new Text({
      text: '100 / 100',
      style: mkStyle(12, '700', 0xcfd8dc),
    });
    hpText.anchor.set(side === 1 ? 1 : 0, 0);

    const weaponText = new Text({
      text: '',
      style: mkStyle(11, '700', 0xffd54f),
    });
    weaponText.anchor.set(side === 1 ? 0 : 1, 0);

    const actionRow = new Container();
    const slotContainers: Container[] = [];
    const slotBgs: Graphics[] = [];
    const slotIcons: Graphics[] = [];
    const slotSprites: Sprite[] = [];
    for (let i = 0; i < LOADOUT_SLOT_COUNT; i++) {
      const sc = new Container();
      const sbg = new Graphics();
      const sicon = new Graphics();
      const ssprite = new Sprite(Texture.EMPTY);
      ssprite.anchor.set(0.5, 0.5);
      ssprite.rotation = -0.24;
      ssprite.visible = false;
      sc.addChild(sbg, sicon, ssprite);
      actionRow.addChild(sc);
      slotContainers.push(sc);
      slotBgs.push(sbg);
      slotIcons.push(sicon);
      slotSprites.push(ssprite);
    }

    const weaponKeyBg = new Graphics();
    const weaponKeyText = new Text({
      text: '',
      style: mkStyle(9, '800', 0xcfd8dc),
    });
    weaponKeyText.anchor.set(0.5, 0.5);
    actionRow.addChild(weaponKeyBg, weaponKeyText);

    const skillContainer = new Container();
    const skillBg = new Graphics();
    const skillIcon = new Graphics();
    const skillSprite = new Sprite(Texture.EMPTY);
    skillSprite.anchor.set(0.5, 0.5);
    skillSprite.visible = false;
    const skillCdFill = new Graphics();
    skillCdFill.visible = false;
    const skillCdText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: FONT_BODY,
        fontSize: 12,
        fontWeight: '900',
        fill: 0xffffff,
        stroke: { color: 0x05080f, width: 3 },
      }),
    });
    skillCdText.anchor.set(0.5, 0.5);
    skillCdText.visible = false;
    const skillKeyBg = new Graphics();
    const skillKeyText = new Text({
      text: '',
      style: mkStyle(9, '800', 0x80deea),
    });
    skillKeyText.anchor.set(0.5, 0.5);
    skillContainer.addChild(
      skillBg,
      skillIcon,
      skillSprite,
      skillCdFill,
      skillCdText,
      skillKeyBg,
      skillKeyText,
    );
    actionRow.addChild(skillContainer);

    const ultContainer = new Container();
    const ultGlowRing = new Graphics();
    const ultSprite = new Sprite(Texture.EMPTY);
    ultSprite.anchor.set(0.5, 0.5);
    ultSprite.visible = false;
    ultGlowRing.visible = false;
    const ultBg = new Graphics();
    const ultIcon = new Graphics();
    const ultPctText = new Text({
      text: '0%',
      style: new TextStyle({
        fontFamily: FONT_BODY,
        fontSize: 8.5,
        fontWeight: '900',
        fill: 0xffd54f,
        stroke: { color: 0x05080f, width: 2.5 },
      }),
    });
    ultPctText.anchor.set(0.5, 1);
    const ultBarBg = new Graphics();
    const ultBarFill = new Graphics();
    const ultKeyBg = new Graphics();
    const ultKeyText = new Text({
      text: '',
      style: mkStyle(9, '800', 0xffd54f),
    });
    ultKeyText.anchor.set(0.5, 0.5);
    ultContainer.addChild(
      ultGlowRing,
      ultBg,
      ultIcon,
      ultSprite,
      ultPctText,
      ultBarBg,
      ultBarFill,
      ultKeyBg,
      ultKeyText,
    );
    actionRow.addChild(ultContainer);

    group.addChild(backdrop, barBg, barGhost, barFill, barTicks, label, hpText, weaponText, actionRow);

    return {
      side,
      group,
      backdrop,
      barBg,
      barGhost,
      barFill,
      barTicks,
      label,
      hpText,
      weaponText,
      actionRow,
      slotContainers,
      slotBgs,
      slotIcons,
      slotSprites,
      weaponKeyBg,
      weaponKeyText,
      skillContainer,
      skillBg,
      skillIcon,
      skillSprite,
      skillCdFill,
      skillCdText,
      skillKeyBg,
      skillKeyText,
      ultContainer,
      ultGlowRing,
      ultBg,
      ultIcon,
      ultSprite,
      ultPctText,
      ultBarBg,
      ultBarFill,
      ultKeyBg,
      ultKeyText,
      lastHp: -1,
      lastMaxHp: -1,
      ghostRatio: 1,
      lastGhostDrawnRatio: -1,
      lastWeapon: '',
      lastLoadout: ['knight_sword', 'war_hammer', 'long_spear'],
      lastSkillId: '',
      lastSkillCdCeil: -1,
      lastUltId: '',
      lastUltPct: -1,
      lastUltReady: false,
    };
  }

  setOverlayCallbacks(callbacks: CombatHudCallbacks): void {
    this.callbacks = callbacks;
  }

  /** Rename the P2 slot for VS AI / Training (e.g. `AI (NORMAL)`, `DUMMY`). */
  setP2Label(label: string): void {
    this.p2.label.text = label;
  }

  /**
   * Sync keycap badges on weapon slots, skill box, and ultimate box, and
   * rebuild the controls hint so a remap shows up immediately.
   */
  setKeyBindings(bindings: KeyBindings): void {
    this.keyBindings = { ...bindings };
    this.syncKeycapLabels();
    this.refreshControlsHint();
  }

  /** Rebuild the bottom controls hint using compact keycaps. */
  private refreshControlsHint(): void {
    this.controlsText.text = STRINGS.CONTROLS_HINT_PVP_SHORT;
  }

  private syncKeycapLabels(): void {
    const kb = this.keyBindings;
    this.p1.weaponKeyText.text = `${formatKeyCodeLabel(kb.p1WeaponPrev)}/${formatKeyCodeLabel(kb.p1WeaponNext)}`;
    this.p1.skillKeyText.text = formatKeyCodeLabel(kb.p1Skill);
    this.p1.ultKeyText.text = formatKeyCodeLabel(kb.p1Ultimate);

    this.p2.weaponKeyText.text = `${formatKeyCodeLabel(kb.p2WeaponPrev)}/${formatKeyCodeLabel(kb.p2WeaponNext)}`;
    this.p2.skillKeyText.text = formatKeyCodeLabel(kb.p2Skill);
    this.p2.ultKeyText.text = formatKeyCodeLabel(kb.p2Ultimate);

    this.redrawKeycapBackgrounds(this.p1);
    this.redrawKeycapBackgrounds(this.p2);
  }

  private redrawKeycapBackgrounds(w: PlayerHudWidgets): void {
    const drawPill = (g: Graphics, textW: number, borderColor: number): void => {
      const pw = Math.max(18, textW + 8);
      const ph = 13;
      g.clear();
      g.roundRect(-pw * 0.5, -ph * 0.5, pw, ph, 3)
        .fill({ color: 0x0b1019, alpha: 0.94 })
        .stroke({ color: borderColor, width: 1 });
    };
    drawPill(w.weaponKeyBg, w.weaponKeyText.width, 0x45526b);
    drawPill(w.skillKeyBg, w.skillKeyText.width, 0x00bcd4);
    drawPill(w.ultKeyBg, w.ultKeyText.width, 0xffd54f);
  }

  private makeNineSlice(
    assetId: UiAssetId,
    slice: number,
  ): NineSliceSprite | null {
    const tex = this.host.getUiTexture?.(assetId);
    if (tex === undefined) {
      return null;
    }
    return new NineSliceSprite({
      texture: tex,
      leftWidth: slice,
      topHeight: slice,
      rightWidth: slice,
      bottomHeight: slice,
    });
  }

  build(): void {
    this.topGroup.addChild(this.topBackdrop, this.scoreText, this.roundText, this.onlineStatusText);
    this.centerGroup.addChild(this.countdownText, this.roundBannerText);

    this.overlayPanelNine = this.makeNineSlice('panel_frame', 48);
    this.muteNine = this.makeNineSlice('btn_secondary', 24);
    if (this.muteNine !== null) {
      this.muteButton.addChildAt(this.muteNine, 0);
      this.muteBg.visible = false;
    }
    this.pauseNine = this.makeNineSlice('btn_secondary', 24);
    if (this.pauseNine !== null) {
      this.pauseButton.addChildAt(this.pauseNine, 0);
      this.pauseBg.visible = false;
    }

    this.overlayGroup.visible = false;
    this.overlayGroup.addChild(
      this.overlayDim,
      this.overlayPanelNine ?? this.overlayPanelBg,
      this.overlayTitle,
      this.overlaySubtitle,
      this.rematchButton.container,
      this.loadoutButton.container,
      this.menuButton.container,
    );

    this.bottomGroup.addChild(
      this.controlsText,
      this.fpsText,
      this.audioPromptText,
    );
    this.host.uiLayer.addChild(
      this.p1.group,
      this.p2.group,
      this.topGroup,
      this.centerGroup,
      this.overlayGroup,
      this.muteButton,
      this.pauseButton,
      this.bottomGroup,
    );
    this.updateMuteButtonIcon(this.host.getAudioController()?.isMuted ?? false);
  }

  layout(viewportWidth: number, viewportHeight: number): void {
    this.viewportWidth = Math.max(1, viewportWidth);
    this.viewportHeight = Math.max(1, viewportHeight);
    const vw = this.viewportWidth;
    const vh = this.viewportHeight;
    const compact = vw < 1000;

    this.barWidth = clamp(vw * 0.28, 150, 320);
    this.wepSize = compact ? 28 : 34;
    this.abSize = compact ? 30 : 38;

    this.layoutPlayerWidgets(this.p1, PAD, PAD);
    this.layoutPlayerWidgets(this.p2, vw - PAD, PAD);

    // Top-center score flanked cleanly by Audio (left) and Pause (right).
    this.topGroup.position.set(vw * 0.5, PAD);
    this.scoreText.style.fontSize = compact ? 20 : 24;
    this.roundText.position.set(0, compact ? 24 : 28);
    this.onlineStatusText.position.set(0, compact ? 37 : 42);

    const scoreHalfW = compact ? 66 : 84;
    drawHudBackdrop(this.topBackdrop, -scoreHalfW - 4, -4, scoreHalfW * 2 + 8, compact ? 52 : 58, 0x607d8b);
    const btnGap = compact ? 8 : 14;
    this.muteButton.position.set(
      vw * 0.5 - scoreHalfW - btnGap - CENTER_BTN_W,
      PAD + 3,
    );
    if (this.muteNine !== null) {
      this.muteNine.width = CENTER_BTN_W;
      this.muteNine.height = CENTER_BTN_H;
    } else {
      this.muteBg.clear();
      this.muteBg
        .roundRect(0, 0, CENTER_BTN_W, CENTER_BTN_H, 8)
        .fill({ color: 0x141923, alpha: 0.92 })
        .stroke({ color: 0x45526b, width: 1.5 });
    }
    this.muteIcon.position.set(CENTER_BTN_W * 0.5, CENTER_BTN_H * 0.5);
    this.updateMuteButtonIcon(this.host.getAudioController()?.isMuted ?? false);

    this.pauseButton.position.set(vw * 0.5 + scoreHalfW + btnGap, PAD + 3);
    if (this.pauseNine !== null) {
      this.pauseNine.width = CENTER_BTN_W;
      this.pauseNine.height = CENTER_BTN_H;
    } else {
      this.pauseBg.clear();
      this.pauseBg
        .roundRect(0, 0, CENTER_BTN_W, CENTER_BTN_H, 8)
        .fill({ color: 0x141923, alpha: 0.92 })
        .stroke({ color: 0x45526b, width: 1.5 });
    }
    this.pauseIcon.position.set(CENTER_BTN_W * 0.5, CENTER_BTN_H * 0.5);
    drawUiVectorIcon(this.pauseIcon, 'pause', 16, PALETTE.PLAYER_OUTLINE);

    this.centerGroup.position.set(vw * 0.5, vh * 0.42);

    this.overlayDim.clear();
    this.overlayDim
      .rect(0, 0, vw, vh)
      .fill({ color: 0x080c14, alpha: 0.78 });

    const overlayCenterY = vh * 0.5;
    const panelW = Math.min(680, vw * 0.88);
    const panelH = 264;
    const panelX = vw * 0.5 - panelW * 0.5;
    const panelY = overlayCenterY - panelH * 0.5 - 8;
    if (this.overlayPanelNine !== null) {
      this.overlayPanelNine.position.set(panelX, panelY);
      this.overlayPanelNine.width = panelW;
      this.overlayPanelNine.height = panelH;
    } else {
      this.overlayPanelBg.clear();
      this.overlayPanelBg
        .roundRect(panelX, panelY, panelW, panelH, 16)
        .fill({ color: 0x101724, alpha: 0.96 })
        .stroke({ color: 0x45526b, width: 2 });
    }
    this.overlayTitle.position.set(vw * 0.5, overlayCenterY - 72);
    this.overlaySubtitle.position.set(vw * 0.5, overlayCenterY - 18);

    const btnW = Math.min(198, Math.floor((panelW - 44) / 3));
    const btnH = 52;
    const gap = 10;
    const rowLeft = vw * 0.5 - (btnW * 3 + gap * 2) * 0.5;
    layoutHudButton(
      this.rematchButton,
      rowLeft,
      overlayCenterY + 28,
      btnW,
      btnH,
      true,
      (id, slice) => this.makeNineSlice(id, slice),
    );
    layoutHudButton(
      this.loadoutButton,
      rowLeft + btnW + gap,
      overlayCenterY + 28,
      btnW,
      btnH,
      false,
      (id, slice) => this.makeNineSlice(id, slice),
    );
    layoutHudButton(
      this.menuButton,
      rowLeft + (btnW + gap) * 2,
      overlayCenterY + 28,
      btnW,
      btnH,
      false,
      (id, slice) => this.makeNineSlice(id, slice),
    );

    this.bottomGroup.position.set(0, vh);
    this.controlsText.position.set(vw * 0.5, -PAD);
    this.refreshControlsHint();
    this.fpsText.position.set(PAD, -PAD - 16);
    this.audioPromptText.position.set(vw - PAD, -PAD);
  }

  private layoutPlayerWidgets(
    w: PlayerHudWidgets,
    groupX: number,
    groupY: number,
  ): void {
    const isP1 = w.side === 1;
    const barY = 20;
    const compact = this.viewportWidth < 1000;
    const wepSize = this.wepSize;
    const abSize = this.abSize;
    const wepGap = compact ? 4 : 6;
    const groupGap = compact ? 8 : 12;
    const abGap = compact ? 6 : 8;

    w.group.position.set(groupX, groupY);
    const barX = isP1 ? 0 : -this.barWidth;
    w.barBg.clear();
    w.barBg
      .roundRect(barX - 2, barY - 2, this.barWidth + 4, BAR_HEIGHT + 4, 7)
      .fill({ color: 0x070b12, alpha: 0.95 })
      .stroke({ color: 0x607d8b, width: 1.5 });
    w.barBg
      .roundRect(barX, barY, this.barWidth, BAR_HEIGHT, 5)
      .fill({ color: 0x0d1420, alpha: 0.96 })
      .stroke({ color: 0x263245, width: 1 });

    w.barTicks.clear();
    for (let seg = 1; seg <= 3; seg++) {
      const tx = barX + (this.barWidth * seg) / 4;
      w.barTicks
        .moveTo(tx, barY + 2)
        .lineTo(tx, barY + BAR_HEIGHT - 2)
        .stroke({ color: 0x070b12, width: 1.5, alpha: 0.45 });
    }

    w.label.position.set(0, 0);
    w.weaponText.position.set(isP1 ? 28 : -28, 3);
    w.hpText.position.set(isP1 ? this.barWidth : -this.barWidth, 2);

    const wepTotalW = LOADOUT_SLOT_COUNT * wepSize + (LOADOUT_SLOT_COUNT - 1) * wepGap;
    const totalRowW = wepTotalW + groupGap + abSize + abGap + abSize;
    const rowY = barY + BAR_HEIGHT + 6;
    const bgW = Math.max(this.barWidth, totalRowW) + 16;
    const bgX = isP1 ? -8 : -bgW + 8;
    const colors = resolveFighterColors(this.host.colorblindMode, w.side);
    drawHudBackdrop(w.backdrop, bgX, -6, bgW, rowY + abSize + 24, colors.primary);
    w.actionRow.position.set(isP1 ? 0 : -totalRowW, rowY);

    const wepStartX = isP1 ? 0 : abSize + abGap + abSize + groupGap;
    const wepY = (abSize - wepSize) * 0.5;
    for (let i = 0; i < LOADOUT_SLOT_COUNT; i++) {
      const sx = wepStartX + i * (wepSize + wepGap);
      w.slotContainers[i].position.set(sx, wepY);
      w.slotIcons[i].position.set(wepSize * 0.5, wepSize * 0.5);
      w.slotSprites[i].position.set(wepSize * 0.5, wepSize * 0.5);
    }

    const keyY = abSize + 9;
    w.weaponKeyBg.position.set(wepStartX + wepTotalW * 0.5, keyY);
    w.weaponKeyText.position.set(wepStartX + wepTotalW * 0.5, keyY);

    const skillX = isP1 ? wepTotalW + groupGap : abSize + abGap;
    w.skillContainer.position.set(skillX, 0);
    w.skillBg.clear();
    w.skillBg
      .roundRect(-1, -1, abSize + 2, abSize + 2, 8)
      .fill({ color: 0x070b12, alpha: 0.96 })
      .stroke({ color: 0x00e5ff, width: 1.8 });
    w.skillBg
      .roundRect(1.5, 1.5, abSize - 3, abSize - 3, 6)
      .fill({ color: 0x101a29, alpha: 0.92 })
      .stroke({ color: 0x80deea, width: 0.8, alpha: 0.35 });
    w.skillBg
      .circle(abSize * 0.5, abSize * 0.5, abSize * 0.34)
      .fill({ color: 0x00e5ff, alpha: 0.12 });
    w.skillIcon.position.set(abSize * 0.5, abSize * 0.5);
    w.skillSprite.position.set(abSize * 0.5, abSize * 0.5);
    w.skillCdFill.clear();
    w.skillCdFill
      .roundRect(1, -abSize + 1, abSize - 2, abSize - 2, 6)
      .fill({ color: 0x05080f, alpha: 0.78 });
    w.skillCdFill.position.set(0, abSize);
    w.skillCdText.position.set(abSize * 0.5, abSize * 0.5);
    w.skillKeyBg.position.set(abSize * 0.5, keyY);
    w.skillKeyText.position.set(abSize * 0.5, keyY);

    const ultX = isP1 ? skillX + abSize + abGap : 0;
    w.ultContainer.position.set(ultX, 0);
    w.ultGlowRing.clear();
    w.ultGlowRing
      .roundRect(-abSize * 0.5 - 3, -abSize * 0.5 - 3, abSize + 6, abSize + 6, 9)
      .stroke({ color: 0xffd54f, width: 2.5 });
    w.ultGlowRing.position.set(abSize * 0.5, abSize * 0.5);

    w.ultBg.clear();
    w.ultBg
      .roundRect(-1, -1, abSize + 2, abSize + 2, 8)
      .fill({ color: 0x070b12, alpha: 0.96 })
      .stroke({ color: 0xffd54f, width: 1.8 });
    w.ultBg
      .roundRect(1.5, 1.5, abSize - 3, abSize - 3, 6)
      .fill({ color: 0x16141d, alpha: 0.92 })
      .stroke({ color: 0xffe082, width: 0.8, alpha: 0.35 });
    w.ultBg
      .circle(abSize * 0.5, abSize * 0.42, abSize * 0.32)
      .fill({ color: 0xffd54f, alpha: 0.14 });
    w.ultIcon.position.set(abSize * 0.5, abSize * 0.42);
    w.ultSprite.position.set(abSize * 0.5, abSize * 0.42);
    w.ultPctText.position.set(abSize * 0.5, abSize - 1);

    w.ultBarBg.clear();
    w.ultBarBg
      .roundRect(0, abSize + 1, abSize, 4, 2)
      .fill({ color: 0x0b0f17, alpha: 0.95 })
      .stroke({ color: 0x45526b, width: 1 });
    w.ultBarFill.clear();
    w.ultBarFill.roundRect(0, 0, abSize, 4, 2).fill(0xffd54f);
    w.ultBarFill.position.set(0, abSize + 1);

    w.ultKeyBg.position.set(abSize * 0.5, abSize + 13);
    w.ultKeyText.position.set(abSize * 0.5, abSize + 13);

    this.redrawKeycapBackgrounds(w);

    // Force icon & bar redraw on next sync
    w.lastHp = -1;
    w.lastGhostDrawnRatio = -1;
    w.lastWeapon = '';
    w.lastSkillId = '';
    w.lastUltId = '';
    w.lastUltPct = -1;
    this.refreshPlayerLoadoutIcons(w, w.lastLoadout, w.lastWeapon || w.lastLoadout[0]);
  }

  applyWeaponHudImmediate(slot: 0 | 1, weaponId: WeaponId): void {
    const w = slot === 0 ? this.p1 : this.p2;
    this.syncPlayerWeapon(w, weaponId);
  }

  hitTestLocal(localX: number, localY: number): boolean {
    if (this.overlayGroup.visible) {
      if (
        this.rematchButton.container.visible &&
        hitTestRect(this.rematchButton.rect, localX, localY)
      ) {
        return true;
      }
      if (
        this.loadoutButton.container.visible &&
        hitTestRect(this.loadoutButton.rect, localX, localY)
      ) {
        return true;
      }
      if (hitTestRect(this.menuButton.rect, localX, localY)) {
        return true;
      }
    }
    return (
      hitTestButton(this.muteButton, CENTER_BTN_W, CENTER_BTN_H, localX, localY) ||
      hitTestButton(this.pauseButton, CENTER_BTN_W, CENTER_BTN_H, localX, localY)
    );
  }

  updateTouchOverlay(_input: Readonly<InputState>, _manager: unknown): void {
    // Touch pads are intentionally absent in Phase 1: local 2P is keyboard-only.
  }

  update(
    nowMs: number,
    physics: PhysicsWorld,
    _input: Readonly<InputState>,
    fps: number,
    combatState?: CombatSceneRenderState,
  ): void {
    const p1Hp = combatState?.player1Hp ?? physics.player.hp;
    const p1MaxHp = combatState?.player1MaxHp ?? physics.player.maxHp;
    const p2 = physics.player2;
    const p2Hp = combatState?.player2Hp ?? p2?.hp ?? 0;
    const p2MaxHp = combatState?.player2MaxHp ?? p2?.maxHp ?? 1;

    if (this.host.colorblindMode !== this.lastColorblind) {
      this.lastColorblind = this.host.colorblindMode;
      this.p1.lastHp = -1;
      this.p2.lastHp = -1;
      this.p1.lastWeapon = '';
      this.p2.lastWeapon = '';
    }

    const p1Ratio = clamp(p1Hp / Math.max(1, p1MaxHp), 0, 1);
    if (p1Hp !== this.p1.lastHp || p1MaxHp !== this.p1.lastMaxHp) {
      this.p1.lastHp = p1Hp;
      this.p1.lastMaxHp = p1MaxHp;
      if (p1Ratio > this.p1.ghostRatio) {
        this.p1.ghostRatio = p1Ratio;
      }
      const colors1 = resolveFighterColors(this.host.colorblindMode, 1);
      this.drawBar(this.p1.barFill, p1Ratio, false, colors1.primary);
      this.p1.label.style.fill = colors1.primary;
      this.p1.hpText.text = `${Math.round(p1Hp)} / ${Math.round(p1MaxHp)}`;
    }
    this.updateGhostBar(this.p1, p1Ratio, false);

    if (p2 !== null) {
      const p2Ratio = clamp(p2Hp / Math.max(1, p2MaxHp), 0, 1);
      if (p2Hp !== this.p2.lastHp || p2MaxHp !== this.p2.lastMaxHp) {
        this.p2.lastHp = p2Hp;
        this.p2.lastMaxHp = p2MaxHp;
        if (p2Ratio > this.p2.ghostRatio) {
          this.p2.ghostRatio = p2Ratio;
        }
        const colors2 = resolveFighterColors(this.host.colorblindMode, 2);
        this.drawBar(this.p2.barFill, p2Ratio, true, colors2.primary);
        this.p2.label.style.fill = colors2.primary;
        this.p2.hpText.text = `${Math.round(p2Hp)} / ${Math.round(p2MaxHp)}`;
      }
      this.updateGhostBar(this.p2, p2Ratio, true);
    }

    const p1Weapon = combatState?.player1WeaponId ?? physics.player.weaponId;
    const p2Weapon =
      combatState?.player2WeaponId ?? p2?.weaponId ?? physics.player.weaponId;

    if (combatState !== undefined) {
      this.syncLoadoutIfChanged(this.p1, combatState.player1Loadout, p1Weapon);
      if (p2 !== null) {
        this.syncLoadoutIfChanged(this.p2, combatState.player2Loadout, p2Weapon);
      }
    }

    if (p1Weapon !== this.p1.lastWeapon) {
      this.syncPlayerWeapon(this.p1, p1Weapon);
    }
    if (p2 !== null && p2Weapon !== this.p2.lastWeapon) {
      this.syncPlayerWeapon(this.p2, p2Weapon);
    }

    // Per-frame smooth cooldown fill & 100% Ultimate glow pulse (zero-alloc).
    if (combatState !== undefined) {
      this.updateAbilitiesPerFrame(
        nowMs,
        this.p1,
        combatState.player1SkillId,
        combatState.player1SkillCooldownSec,
        combatState.player1SkillCooldownMaxSec,
        combatState.player1UltimateId,
        combatState.player1UltimateGauge,
      );
      if (p2 !== null) {
        this.updateAbilitiesPerFrame(
          nowMs,
          this.p2,
          combatState.player2SkillId,
          combatState.player2SkillCooldownSec,
          combatState.player2SkillCooldownMaxSec,
          combatState.player2UltimateId,
          combatState.player2UltimateGauge,
        );
      }
    }

    const muted = this.host.getAudioController()?.isMuted ?? false;
    if (muted !== this.lastDisplayedMuted) {
      this.updateMuteButtonIcon(muted);
    }
    this.audioPromptText.visible = !this.host.isAudioUnlocked();
    this.p2.group.visible = p2 !== null;

    if (combatState !== undefined) {
      this.updateDuelState(nowMs, combatState);
    }
    if (nowMs - this.lastHudUpdateMs < HUD_UPDATE_INTERVAL_MS) {
      return;
    }
    this.lastHudUpdateMs = nowMs;

    const intFps = Math.round(fps);
    if (intFps !== this.lastDisplayedFps) {
      this.lastDisplayedFps = intFps;
      this.fpsText.text = `${STRINGS.HUD_FPS}: ${intFps}`;
    }
  }

  private syncLoadoutIfChanged(
    w: PlayerHudWidgets,
    loadout: readonly WeaponId[],
    activeWeapon: WeaponId,
  ): void {
    let changed = false;
    for (let i = 0; i < LOADOUT_SLOT_COUNT; i++) {
      const id = loadout[i] ?? w.lastLoadout[i];
      if (id !== w.lastLoadout[i]) {
        w.lastLoadout[i] = id;
        changed = true;
      }
    }
    if (changed) {
      this.refreshPlayerLoadoutIcons(w, w.lastLoadout, activeWeapon);
    }
  }

  private syncPlayerWeapon(w: PlayerHudWidgets, weaponId: WeaponId): void {
    w.lastWeapon = weaponId;
    w.weaponText.text = getWeaponDisplayName(weaponId);
    this.refreshPlayerLoadoutIcons(w, w.lastLoadout, weaponId);
    const def = WEAPONS[weaponId];
    if (def.skill !== w.lastSkillId) {
      w.lastSkillId = def.skill;
      const skillTex = this.host.getSkillTexture?.(def.skill);
      if (skillTex !== undefined && skillTex.width > 0) {
        w.skillIcon.visible = false;
        w.skillSprite.visible = true;
        w.skillSprite.texture = skillTex;
        const span = this.abSize * 0.72;
        const scale = Math.min(span / skillTex.width, span / skillTex.height);
        w.skillSprite.scale.set(scale);
      } else {
        w.skillSprite.visible = false;
        w.skillIcon.visible = true;
        drawSkillVectorIcon(w.skillIcon, def.skill, Math.round(this.abSize * 0.74));
      }
    }
    if (def.ultimate !== w.lastUltId) {
      w.lastUltId = def.ultimate;
      const ultTex = this.host.getSkillTexture?.(def.ultimate);
      if (ultTex !== undefined && ultTex.width > 0) {
        w.ultIcon.visible = false;
        w.ultSprite.visible = true;
        w.ultSprite.texture = ultTex;
        const span = this.abSize * 0.66;
        const scale = Math.min(span / ultTex.width, span / ultTex.height);
        w.ultSprite.scale.set(scale);
      } else {
        w.ultSprite.visible = false;
        w.ultIcon.visible = true;
        drawUltimateVectorIcon(
          w.ultIcon,
          def.ultimate,
          Math.round(this.abSize * 0.68),
        );
      }
    }
  }

  private refreshPlayerLoadoutIcons(
    w: PlayerHudWidgets,
    loadout: readonly WeaponId[],
    activeWeapon: WeaponId,
  ): void {
    const colors = resolveFighterColors(this.host.colorblindMode, w.side);
    const wepSize = this.wepSize;
    const iconSize = Math.round(wepSize * 0.72);

    for (let i = 0; i < LOADOUT_SLOT_COUNT; i++) {
      const id = loadout[i];
      const active = id === activeWeapon;
      const bg = w.slotBgs[i];
      bg.clear();
      if (active) {
        bg.roundRect(-2, -2, wepSize + 4, wepSize + 4, 7).fill({
          color: colors.primary,
          alpha: 0.24,
        });
      }
      bg.roundRect(0, 0, wepSize, wepSize, 6)
        .fill({ color: active ? 0x162235 : 0x090e18, alpha: 0.94 })
        .stroke({
          color: active ? colors.primary : 0x364359,
          width: active ? 2 : 1,
        });

      const tex = this.host.getWeaponTexture?.(id);
      const sprite = w.slotSprites[i];
      if (tex !== undefined && tex.width > 0 && tex.height > 0) {
        w.slotIcons[i].visible = false;
        sprite.visible = true;
        sprite.texture = tex;
        const maxSpan = wepSize * 0.92;
        const scale = Math.min(maxSpan / tex.width, (wepSize * 0.64) / tex.height);
        sprite.scale.set(scale);
        sprite.tint = active ? 0xffffff : 0xb0bec5;
        sprite.alpha = active ? 1 : 0.74;
      } else {
        sprite.visible = false;
        w.slotIcons[i].visible = true;
        drawWeaponVectorIcon(
          w.slotIcons[i],
          id,
          iconSize,
          active ? undefined : 0x78909c,
        );
      }
    }
  }

  private updateAbilitiesPerFrame(
    nowMs: number,
    w: PlayerHudWidgets,
    skillId: WeaponSkillId,
    skillCdSec: number,
    skillCdMaxSec: number,
    ultId: WeaponUltimateId,
    ultGauge: number,
  ): void {
    if (skillId !== w.lastSkillId) {
      w.lastSkillId = skillId;
      drawSkillVectorIcon(w.skillIcon, skillId, Math.round(this.abSize * 0.74));
    }

    const maxCd = Math.max(0.001, skillCdMaxSec);
    const cdRatio = skillCdSec > 0 ? clamp(skillCdSec / maxCd, 0, 1) : 0;
    if (cdRatio > 0) {
      w.skillCdFill.visible = true;
      w.skillCdFill.scale.y = cdRatio;
      const ceil = Math.ceil(skillCdSec);
      if (ceil !== w.lastSkillCdCeil) {
        w.lastSkillCdCeil = ceil;
        w.skillCdText.text = `${ceil}${STRINGS.SKILL_COOLDOWN_SUFFIX}`;
      }
      w.skillCdText.visible = true;
    } else {
      w.skillCdFill.visible = false;
      w.skillCdText.visible = false;
      w.lastSkillCdCeil = 0;
    }

    if (ultId !== w.lastUltId) {
      w.lastUltId = ultId;
      drawUltimateVectorIcon(w.ultIcon, ultId, Math.round(this.abSize * 0.68));
    }

    const gaugeClamped = clamp(ultGauge, 0, ULTIMATE_MAX);
    w.ultBarFill.scale.x = gaugeClamped / ULTIMATE_MAX;
    const pct = Math.round(gaugeClamped);
    if (pct !== w.lastUltPct) {
      w.lastUltPct = pct;
      w.ultPctText.text = `${pct}%`;
    }

    const ready = gaugeClamped >= ULTIMATE_MAX;
    if (ready) {
      w.ultGlowRing.visible = true;
      const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.008);
      w.ultGlowRing.alpha = 0.45 + 0.55 * pulse;
      w.ultGlowRing.scale.set(1 + 0.07 * pulse);
      if (!w.lastUltReady) {
        w.lastUltReady = true;
        w.ultPctText.style.fill = 0xffffff;
        this.host.playSfx('ultimate_ready', 400, 0.85);
      }
    } else {
      w.ultGlowRing.visible = false;
      if (w.lastUltReady) {
        w.lastUltReady = false;
        w.ultPctText.style.fill = 0xffd54f;
      }
    }
  }

  private updateDuelState(
    nowMs: number,
    state: CombatSceneRenderState,
  ): void {
    if (
      state.duelP1Wins !== this.lastP1Wins ||
      state.duelP2Wins !== this.lastP2Wins ||
      state.duelRound !== this.lastDuelRound
    ) {
      this.lastP1Wins = state.duelP1Wins;
      this.lastP2Wins = state.duelP2Wins;
      this.lastDuelRound = state.duelRound;
      this.scoreText.text = `${STRINGS.DUEL_P1}  ${state.duelP1Wins} ${STRINGS.DUEL_SCORE_SEPARATOR} ${state.duelP2Wins}  ${STRINGS.DUEL_P2}`;
      this.roundText.text = `${STRINGS.DUEL_ROUND_PREFIX}${Math.max(1, state.duelRound)}`;
    }

    const disconnected = state.onlineDisconnected === true;
    const badgeLabel =
      state.onlineOpponentLabel === STRINGS.ONLINE_BOT_BADGE
        ? STRINGS.ONLINE_BOT_BADGE
        : state.onlinePingMs !== undefined && state.onlinePingMs > 0
          ? `${Math.round(state.onlinePingMs)}${STRINGS.ONLINE_PING_SUFFIX}`
          : '';
    if (badgeLabel !== this.lastOnlineBadge) {
      this.lastOnlineBadge = badgeLabel;
      this.onlineStatusText.text = badgeLabel;
      this.onlineStatusText.visible = badgeLabel.length > 0;
      if (badgeLabel === STRINGS.ONLINE_BOT_BADGE) {
        this.onlineStatusText.style.fill = PALETTE.PLAYER_ACCENT;
      } else if ((state.onlinePingMs ?? 0) >= 150) {
        this.onlineStatusText.style.fill = PALETTE.DANGER;
      } else if ((state.onlinePingMs ?? 0) >= 80) {
        this.onlineStatusText.style.fill = PALETTE.PLAYER_ACCENT;
      } else {
        this.onlineStatusText.style.fill = PALETTE.PLAYER2_PRIMARY;
      }
    }

    const countdownTenths = Math.round(state.duelCountdownSec * 10);
    const fightAnnounce = state.duelFightAnnounceSec > 0 ? 1 : 0;
    if (
      state.duelPhase !== this.lastDuelPhase ||
      countdownTenths !== this.lastCountdownTenths ||
      state.duelMatchWinner !== this.lastMatchWinner ||
      state.duelRoundWinner !== this.lastRoundWinner ||
      fightAnnounce !== this.lastFightAnnounce ||
      disconnected !== this.lastOnlineDisconnected
    ) {
      this.lastDuelPhase = state.duelPhase;
      this.lastCountdownTenths = countdownTenths;
      this.lastMatchWinner = state.duelMatchWinner;
      this.lastRoundWinner = state.duelRoundWinner;
      this.lastFightAnnounce = fightAnnounce;
      this.lastOnlineDisconnected = disconnected;

      if (disconnected) {
        this.countdownText.visible = false;
        this.roundBannerText.visible = false;
        this.overlayGroup.visible = true;
        this.overlayTitle.style.fontSize = this.viewportWidth < 900 ? 30 : 42;
        this.overlayTitle.text = STRINGS.ONLINE_OPPONENT_LEFT;
        this.overlayTitle.style.fill = PALETTE.DANGER;
        this.overlaySubtitle.text = STRINGS.ONLINE_OPPONENT_LEFT_SUB;
        this.rematchButton.container.visible = false;
        this.loadoutButton.container.visible = false;
      } else if (state.duelPhase === 'countdown') {
        this.countdownText.visible = true;
        this.countdownText.text = String(
          Math.max(1, Math.ceil(state.duelCountdownSec)),
        );
        this.roundBannerText.visible = false;
        this.overlayGroup.visible = false;
        this.onboardingShown = false;
      } else if (
        state.duelPhase === 'fight' &&
        state.duelFightAnnounceSec > 0
      ) {
        if (!this.countdownText.visible || this.countdownText.text !== STRINGS.DUEL_COUNTDOWN_GO) {
          this.host.playSfx('round_start', 300, 0.9);
        }
        this.countdownText.visible = true;
        this.countdownText.text = STRINGS.DUEL_COUNTDOWN_GO;
        this.roundBannerText.visible = false;
        this.overlayGroup.visible = false;
      } else if (state.duelPhase === 'round_end') {
        this.countdownText.visible = false;
        this.roundBannerText.visible = true;
        this.roundBannerText.text =
          state.duelRoundWinner === 0
            ? STRINGS.DUEL_DRAW_ROUND
            : state.duelRoundWinner === 2
              ? `${STRINGS.DUEL_P2}${STRINGS.DUEL_WINS_ROUND}`
              : `${STRINGS.DUEL_P1}${STRINGS.DUEL_WINS_ROUND}`;
        this.roundBannerText.style.fill =
          state.duelRoundWinner === 2
            ? PALETTE.PLAYER2_PRIMARY
            : state.duelRoundWinner === 1
              ? PALETTE.PLAYER_PRIMARY
              : PALETTE.PLAYER_OUTLINE;
        this.overlayGroup.visible = false;
      } else if (state.duelPhase === 'match_over') {
        this.countdownText.visible = false;
        this.roundBannerText.visible = false;
        this.overlayGroup.visible = true;
        this.overlayTitle.style.fontSize = 64;
        const p1Wins = state.duelMatchWinner === 1;
        this.overlayTitle.text = `${p1Wins ? STRINGS.DUEL_P1 : STRINGS.DUEL_P2}${STRINGS.DUEL_WINS_MATCH}`;
        this.overlayTitle.style.fill = p1Wins
          ? PALETTE.PLAYER_PRIMARY
          : PALETTE.PLAYER2_PRIMARY;
        this.overlaySubtitle.text = STRINGS.DUEL_BEST_OF;
        this.rematchButton.container.visible = true;
        this.loadoutButton.container.visible =
          state.onlineOpponentLabel === undefined;
      } else {
        this.countdownText.visible = false;
        this.roundBannerText.visible = false;
        this.overlayGroup.visible = false;
      }
    }

    if (
      state.duelPhase === 'fight' &&
      state.duelFightAnnounceSec > 0 &&
      this.countdownText.text === STRINGS.DUEL_COUNTDOWN_GO
    ) {
      this.countdownText.visible = true;
    }

    if (
      state.duelPhase === 'fight' &&
      !this.onboardingShown &&
      this.viewportHeight > 520 &&
      (this.host.shouldShowControlHint?.() ?? true)
    ) {
      this.onboardingShown = true;
      this.onboardingHideAtMs = nowMs + 5000;
      this.controlsText.text = STRINGS.CONTROLS_HINT_PVP_SHORT;
      this.controlsText.alpha = 1;
      this.controlsText.visible = true;
    }
    if (this.onboardingShown && this.onboardingHideAtMs > 0) {
      const remMs = this.onboardingHideAtMs - nowMs;
      if (remMs <= 0) {
        this.onboardingHideAtMs = 0;
        this.controlsText.alpha = 0;
        this.controlsText.visible = false;
        this.host.onControlHintDismissed?.();
      } else if (remMs < 1200) {
        this.controlsText.alpha = remMs / 1200;
      }
    }
    if (state.duelPhase === 'match_over' && this.onboardingShown) {
      this.onboardingHideAtMs = 0;
      this.controlsText.visible = false;
    }
  }

  private updateGhostBar(
    w: PlayerHudWidgets,
    targetRatio: number,
    mirrored: boolean,
  ): void {
    if (w.ghostRatio > targetRatio) {
      w.ghostRatio = Math.max(targetRatio, w.ghostRatio - 0.012);
    } else {
      w.ghostRatio = targetRatio;
    }
    const diff = w.ghostRatio - targetRatio;
    const drawRatio = diff > 0.004 ? w.ghostRatio : 0;
    if (Math.abs(drawRatio - w.lastGhostDrawnRatio) < 0.002) {
      return;
    }
    w.lastGhostDrawnRatio = drawRatio;
    w.barGhost.clear();
    if (drawRatio <= 0) {
      return;
    }
    const width = this.barWidth * drawRatio;
    const x = mirrored ? -width : 0;
    w.barGhost.roundRect(x, 20, width, BAR_HEIGHT, 5).fill({
      color: 0xffab40,
      alpha: 0.72,
    });
  }

  private drawBar(
    g: Graphics,
    ratio: number,
    mirrored: boolean,
    color: number,
  ): void {
    const width = this.barWidth * ratio;
    g.clear();
    if (width <= 0) {
      return;
    }
    const x = mirrored ? -width : 0;
    const y = 20;
    g.roundRect(x, y, width, BAR_HEIGHT, 5).fill(color);
    g.roundRect(x, y + 1, width, BAR_HEIGHT * 0.38, 4).fill({
      color: 0xffffff,
      alpha: 0.28,
    });
    g.roundRect(x, y + BAR_HEIGHT * 0.7, width, BAR_HEIGHT * 0.28, 3).fill({
      color: 0x000000,
      alpha: 0.22,
    });
  }

  hideAudioPrompt(): void {
    this.audioPromptText.visible = false;
  }

  toggleAudioMute(): void {
    const controller = this.host.getAudioController();
    if (controller === null) {
      return;
    }
    const next = !controller.isMuted;
    controller.setMuted(next);
    this.updateMuteButtonIcon(next);
    this.host.playSfx('ui_click');
  }

  resetEffects(): void {
    this.overlayGroup.visible = false;
    this.countdownText.visible = false;
    this.roundBannerText.visible = false;
    this.onboardingHideAtMs = 0;
    this.controlsText.visible = false;
    this.refreshControlsHint();
    this.lastP1Wins = -1;
    this.lastP2Wins = -1;
    this.lastDuelRound = -1;
    this.lastDuelPhase = '';
    this.lastCountdownTenths = -1;
    this.lastRoundWinner = -1;
    this.lastMatchWinner = -1;
    this.lastFightAnnounce = -1;
    this.p1.lastWeapon = '';
    this.p2.lastWeapon = '';
    this.p1.lastHp = -1;
    this.p2.lastHp = -1;
    this.p1.lastSkillId = '';
    this.p2.lastSkillId = '';
    this.p1.lastUltId = '';
    this.p2.lastUltId = '';
    this.p1.lastUltPct = -1;
    this.p2.lastUltPct = -1;
  }

  private updateMuteButtonIcon(muted: boolean): void {
    this.lastDisplayedMuted = muted;
    drawUiVectorIcon(
      this.muteIcon,
      muted ? 'audio_off' : 'audio_on',
      16,
      muted ? 0xff8a65 : PALETTE.PLAYER_OUTLINE,
    );
  }
}
