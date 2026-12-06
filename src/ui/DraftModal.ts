import {
  Container,
  Graphics,
  NineSliceSprite,
  Rectangle,
  Text,
  TextStyle,
  type Texture,
} from 'pixi.js';
import {
  DRAFT_CARDS_OFFERED,
  MAX_CARD_STACKS,
  PALETTE,
} from '../config/constants';
import { STRINGS } from '../config/strings';
import { FONT_BODY } from './fonts';
import {
  UPGRADE_CARD_BY_ID,
  type UpgradeCardId,
  type UpgradeCategory,
} from '../gameplay/UpgradeSystem';

export interface DraftHitRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DraftModalOptions {
  onPick?: (slotIndex: number) => void;
  onReroll?: () => void;
}

interface CardCopyEntry {
  readonly title: string;
  readonly description: string;
}

const CARD_COPY: Readonly<Record<UpgradeCardId, CardCopyEntry>> = {
  giant_weapon: {
    title: STRINGS.UPGRADE_NAME_GIANT_WEAPON,
    description: STRINGS.UPGRADE_DESC_GIANT_WEAPON,
  },
  split_strike: {
    title: STRINGS.UPGRADE_NAME_SPLIT_STRIKE,
    description: STRINGS.UPGRADE_DESC_SPLIT_STRIKE,
  },
  crit_lifesteal: {
    title: STRINGS.UPGRADE_NAME_CRIT_LIFESTEAL,
    description: STRINGS.UPGRADE_DESC_CRIT_LIFESTEAL,
  },
  chain_lightning: {
    title: STRINGS.UPGRADE_NAME_CHAIN_LIGHTNING,
    description: STRINGS.UPGRADE_DESC_CHAIN_LIGHTNING,
  },
  crit_rate: {
    title: STRINGS.UPGRADE_NAME_CRIT_RATE,
    description: STRINGS.UPGRADE_DESC_CRIT_RATE,
  },
  explosive_kills: {
    title: STRINGS.UPGRADE_NAME_EXPLOSIVE_KILLS,
    description: STRINGS.UPGRADE_DESC_EXPLOSIVE_KILLS,
  },
  kinetic_shield: {
    title: STRINGS.UPGRADE_NAME_KINETIC_SHIELD,
    description: STRINGS.UPGRADE_DESC_KINETIC_SHIELD,
  },
  max_hp: {
    title: STRINGS.UPGRADE_NAME_MAX_HP,
    description: STRINGS.UPGRADE_DESC_MAX_HP,
  },
  hp_regen: {
    title: STRINGS.UPGRADE_NAME_HP_REGEN,
    description: STRINGS.UPGRADE_DESC_HP_REGEN,
  },
  damage_reduction: {
    title: STRINGS.UPGRADE_NAME_DAMAGE_REDUCTION,
    description: STRINGS.UPGRADE_DESC_DAMAGE_REDUCTION,
  },
  revive: {
    title: STRINGS.UPGRADE_NAME_REVIVE,
    description: STRINGS.UPGRADE_DESC_REVIVE,
  },
  low_gravity: {
    title: STRINGS.UPGRADE_NAME_LOW_GRAVITY,
    description: STRINGS.UPGRADE_DESC_LOW_GRAVITY,
  },
  extra_jump: {
    title: STRINGS.UPGRADE_NAME_EXTRA_JUMP,
    description: STRINGS.UPGRADE_DESC_EXTRA_JUMP,
  },
  cooldown_reduction: {
    title: STRINGS.UPGRADE_NAME_COOLDOWN_REDUCTION,
    description: STRINGS.UPGRADE_DESC_COOLDOWN_REDUCTION,
  },
  magnet: {
    title: STRINGS.UPGRADE_NAME_MAGNET,
    description: STRINGS.UPGRADE_DESC_MAGNET,
  },
  xp_gold_gain: {
    title: STRINGS.UPGRADE_NAME_XP_GOLD_GAIN,
    description: STRINGS.UPGRADE_DESC_XP_GOLD_GAIN,
  },
};

const CATEGORY_ACCENT_COLOR: Readonly<Record<UpgradeCategory, number>> = {
  offense: 0xff7043,
  defense: 0x00e5ff,
  utility: 0xffd54f,
};

const CATEGORY_LABEL: Readonly<Record<UpgradeCategory, string>> = {
  offense: STRINGS.DRAFT_CATEGORY_OFFENSE,
  defense: STRINGS.DRAFT_CATEGORY_DEFENSE,
  utility: STRINGS.DRAFT_CATEGORY_UTILITY,
};

const ENTRANCE_DURATION_SEC = 0.24;
const CARD_FLY_OFFSET_PX = 42;
const HOVER_SCALE_TARGET = 1.04;
const FONT_FAMILY = FONT_BODY;

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

interface CardSlotVisual {
  readonly index: number;
  readonly container: Container;
  readonly bg: Graphics;
  cardNineSlice: NineSliceSprite | null;
  readonly hoverOutline: Graphics;
  readonly accentBar: Graphics;
  readonly categoryBadge: Graphics;
  readonly categoryIcon: Graphics;
  readonly categoryText: Text;
  readonly keyBadgeText: Text;
  readonly titleText: Text;
  readonly descText: Text;
  readonly stackText: Text;
  readonly stackDots: Graphics;
  category: UpgradeCategory;
  stackDotsCurrent: number;
  stackDotsNext: number;
  accentColor: number;
  baseCenterX: number;
  baseCenterY: number;
  currentScale: number;
}

export class DraftModal {
  readonly container = new Container();

  private readonly backdrop = new Graphics();
  private readonly titleText: Text;
  private readonly subtitleText: Text;
  private readonly cardSlots: CardSlotVisual[] = [];
  private readonly cardHitRects: DraftHitRect[] = [];
  private readonly rerollContainer = new Container();
  private readonly rerollBg = new Graphics();
  private rerollNineSlice: NineSliceSprite | null = null;
  private cardFrameTexture: Texture | null = null;
  private btnPrimaryTexture: Texture | null = null;
  private btnSecondaryTexture: Texture | null = null;
  private readonly rerollText: Text;
  private readonly rerollHitRect: DraftHitRect = {
    x: 0,
    y: 0,
    width: 200,
    height: 48,
  };

  private onPick: ((slotIndex: number) => void) | null;
  private onReroll: (() => void) | null;

  private viewportWidth = 1280;
  private viewportHeight = 720;
  private activeCardCount = 0;
  private rerollsRemaining = 0;
  private entranceElapsedSec = 0;
  private hoveredSlot = -1;
  private focusedSlot = -1;
  private rerollHovered = false;
  private rerollBaseCenterX = 640;
  private rerollBaseCenterY = 580;
  private rerollWidthPx = 220;
  private rerollHeightPx = 48;
  private destroyed = false;

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    if (!this.container.visible || this.destroyed) {
      return;
    }
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) {
      return;
    }

    if (e.code === 'Digit1' || e.code === 'Numpad1') {
      if (this.triggerPick(0)) {
        e.preventDefault();
      }
      return;
    }
    if (e.code === 'Digit2' || e.code === 'Numpad2') {
      if (this.triggerPick(1)) {
        e.preventDefault();
      }
      return;
    }
    if (e.code === 'Digit3' || e.code === 'Numpad3') {
      if (this.triggerPick(2)) {
        e.preventDefault();
      }
      return;
    }

    if (
      (e.code === 'ArrowRight' || e.code === 'ArrowDown') &&
      this.activeCardCount > 0
    ) {
      e.preventDefault();
      this.focusedSlot =
        this.focusedSlot < 0
          ? 0
          : (this.focusedSlot + 1) % this.activeCardCount;
      return;
    }

    if (
      (e.code === 'ArrowLeft' || e.code === 'ArrowUp') &&
      this.activeCardCount > 0
    ) {
      e.preventDefault();
      this.focusedSlot =
        this.focusedSlot < 0
          ? this.activeCardCount - 1
          : (this.focusedSlot - 1 + this.activeCardCount) %
            this.activeCardCount;
      return;
    }

    if (e.code === 'Enter' && this.focusedSlot >= 0) {
      if (this.triggerPick(this.focusedSlot)) {
        e.preventDefault();
      }
    }
  };

  constructor(options: DraftModalOptions = {}) {
    this.onPick = options.onPick ?? null;
    this.onReroll = options.onReroll ?? null;

    this.container.visible = false;
    this.container.eventMode = 'static';

    this.backdrop.eventMode = 'static';
    this.container.addChild(this.backdrop);

    this.titleText = new Text({
      text: STRINGS.DRAFT_TITLE,
      style: new TextStyle({
        fontFamily: FONT_FAMILY,
        fontSize: 28,
        fontWeight: '900',
        fill: PALETTE.PLAYER_ACCENT,
        stroke: { color: 0x0b0f17, width: 4 },
      }),
    });
    this.titleText.anchor.set(0.5, 0.5);

    this.subtitleText = new Text({
      text: STRINGS.DRAFT_SUBTITLE,
      style: new TextStyle({
        fontFamily: FONT_FAMILY,
        fontSize: 14,
        fontWeight: '600',
        fill: 0xcfd8dc,
      }),
    });
    this.subtitleText.anchor.set(0.5, 0.5);

    this.container.addChild(this.titleText);
    this.container.addChild(this.subtitleText);

    for (let i = 0; i < DRAFT_CARDS_OFFERED; i++) {
      const slot = this.createCardSlot(i);
      this.cardSlots.push(slot);
      this.cardHitRects.push({ x: 0, y: 0, width: 0, height: 0 });
      this.container.addChild(slot.container);
    }

    this.rerollContainer.eventMode = 'static';
    this.rerollContainer.cursor = 'pointer';
    this.rerollText = new Text({
      text: STRINGS.DRAFT_REROLL_BUTTON,
      style: new TextStyle({
        fontFamily: FONT_FAMILY,
        fontSize: 15,
        fontWeight: '800',
        fill: PALETTE.PLAYER_OUTLINE,
      }),
    });
    this.rerollText.anchor.set(0.5, 0.5);

    this.rerollContainer.on('pointerover', () => {
      this.rerollHovered = true;
    });
    this.rerollContainer.on('pointerout', () => {
      this.rerollHovered = false;
    });
    this.rerollContainer.on('pointerdown', () => {
      this.triggerReroll();
    });

    this.rerollContainer.addChild(this.rerollBg);
    this.rerollContainer.addChild(this.rerollText);
    this.container.addChild(this.rerollContainer);

    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    }

    this.layout(this.viewportWidth, this.viewportHeight);
  }

  get visible(): boolean {
    return this.container.visible;
  }

  isVisible(): boolean {
    return this.container.visible;
  }

  setCallbacks(
    onPick: (slotIndex: number) => void,
    onReroll: () => void,
  ): void {
    this.onPick = onPick;
    this.onReroll = onReroll;
  }

  setUiTextures(textures: {
    cardFrame?: Texture | null;
    btnPrimary?: Texture | null;
    btnSecondary?: Texture | null;
  }): void {
    this.cardFrameTexture = textures.cardFrame ?? null;
    this.btnPrimaryTexture = textures.btnPrimary ?? null;
    this.btnSecondaryTexture = textures.btnSecondary ?? null;

    if (this.cardFrameTexture !== null) {
      for (let i = 0; i < this.cardSlots.length; i++) {
        const slot = this.cardSlots[i];
        if (slot.cardNineSlice === null) {
          const ns = new NineSliceSprite({
            texture: this.cardFrameTexture,
            leftWidth: 40,
            topHeight: 40,
            rightWidth: 40,
            bottomHeight: 40,
          });
          ns.anchor.set(0.5, 0.5);
          slot.cardNineSlice = ns;
          slot.container.addChildAt(ns, 0);
        } else {
          slot.cardNineSlice.texture = this.cardFrameTexture;
        }
      }
    }

    const btnTex = this.btnSecondaryTexture ?? this.btnPrimaryTexture;
    if (btnTex !== null && this.rerollNineSlice === null) {
      const ns = new NineSliceSprite({
        texture: btnTex,
        leftWidth: 24,
        topHeight: 24,
        rightWidth: 24,
        bottomHeight: 24,
      });
      ns.anchor.set(0.5, 0.5);
      this.rerollNineSlice = ns;
      this.rerollContainer.addChildAt(ns, 0);
    }

    this.layout(this.viewportWidth, this.viewportHeight);
  }

  show(
    offeredCards: readonly UpgradeCardId[],
    getStackCount: (id: UpgradeCardId) => number,
    rerollsRemaining: number,
  ): void {
    this.activeCardCount = Math.min(DRAFT_CARDS_OFFERED, offeredCards.length);
    this.rerollsRemaining = Math.max(0, Math.trunc(rerollsRemaining));
    this.entranceElapsedSec = 0;
    this.hoveredSlot = -1;
    this.focusedSlot = -1;
    this.rerollHovered = false;

    for (let i = 0; i < DRAFT_CARDS_OFFERED; i++) {
      const slot = this.cardSlots[i];
      if (i < this.activeCardCount) {
        const cardId = offeredCards[i];
        const def = UPGRADE_CARD_BY_ID[cardId];
        const copy = CARD_COPY[cardId];
        const curStacks = clamp(getStackCount(cardId), 0, MAX_CARD_STACKS);
        const nextStacks = Math.min(MAX_CARD_STACKS, curStacks + 1);
        const accentColor = CATEGORY_ACCENT_COLOR[def.category];

        slot.accentColor = accentColor;
        slot.category = def.category;
        slot.stackDotsCurrent = curStacks;
        slot.stackDotsNext = nextStacks;
        slot.categoryText.text = CATEGORY_LABEL[def.category];
        slot.keyBadgeText.text = `[${i + 1}]`;
        slot.titleText.text = copy.title;
        slot.descText.text = copy.description;
        slot.stackText.text = `${STRINGS.DRAFT_STACK_PREFIX}${curStacks}/${MAX_CARD_STACKS} -> ${nextStacks}/${MAX_CARD_STACKS}`;
        slot.currentScale = 1;
        slot.container.visible = true;
      } else {
        slot.container.visible = false;
      }
    }

    this.refreshRerollVisual();
    this.container.visible = true;
    this.layout(this.viewportWidth, this.viewportHeight);
    this.applyAnimationFrame();
  }

  hide(): void {
    this.container.visible = false;
    this.hoveredSlot = -1;
    this.focusedSlot = -1;
    this.rerollHovered = false;
  }

  triggerPick(slotIndex: number): boolean {
    if (
      !this.container.visible ||
      this.destroyed ||
      !Number.isInteger(slotIndex) ||
      slotIndex < 0 ||
      slotIndex >= this.activeCardCount
    ) {
      return false;
    }
    this.onPick?.(slotIndex);
    return true;
  }

  triggerReroll(): boolean {
    if (
      !this.container.visible ||
      this.destroyed ||
      this.rerollsRemaining <= 0
    ) {
      return false;
    }
    this.onReroll?.();
    return true;
  }

  update(dtSec: number): void {
    if (!this.container.visible || this.destroyed) {
      return;
    }
    const safeDt = Number.isFinite(dtSec) && dtSec > 0 ? Math.min(dtSec, 0.05) : 0;
    if (this.entranceElapsedSec < ENTRANCE_DURATION_SEC) {
      this.entranceElapsedSec = Math.min(
        ENTRANCE_DURATION_SEC,
        this.entranceElapsedSec + safeDt,
      );
    }

    const lerpRate = safeDt > 0 ? 1 - Math.exp(-16 * safeDt) : 1;
    for (let i = 0; i < this.activeCardCount; i++) {
      const slot = this.cardSlots[i];
      const isHighlighted = this.hoveredSlot === i || this.focusedSlot === i;
      const targetScale = isHighlighted ? HOVER_SCALE_TARGET : 1;
      slot.currentScale += (targetScale - slot.currentScale) * lerpRate;
      slot.hoverOutline.visible = isHighlighted;
      slot.container.scale.set(slot.currentScale);
    }

    const rerollActive = this.rerollsRemaining > 0;
    const rerollScale = rerollActive && this.rerollHovered ? 1.04 : 1;
    this.rerollContainer.scale.set(rerollScale);

    this.applyAnimationFrame();
  }

  layout(viewportWidth: number, viewportHeight: number): void {
    this.viewportWidth = Math.max(1, viewportWidth);
    this.viewportHeight = Math.max(1, viewportHeight);

    this.backdrop
      .clear()
      .rect(0, 0, this.viewportWidth, this.viewportHeight)
      .fill({ color: 0x090d14, alpha: 0.92 });
    this.backdrop.hitArea = new Rectangle(
      0,
      0,
      this.viewportWidth,
      this.viewportHeight,
    );

    const isDesktop = this.viewportWidth >= 720;

    if (isDesktop) {
      const gapX = 20;
      const maxFitW = Math.floor((this.viewportWidth - 48 - gapX * 2) / 3);
      const cardW = maxFitW >= 240 ? clamp(maxFitW, 240, 270) : Math.max(200, maxFitW);
      const cardH = clamp(this.viewportHeight - 240, 240, 300);

      const headerH = 56;
      const headerGap = 18;
      const rerollGap = 20;
      const rerollW = 220;
      const rerollH = 48;
      this.rerollWidthPx = rerollW;
      this.rerollHeightPx = rerollH;

      const totalH = headerH + headerGap + cardH + rerollGap + rerollH;
      const topY = Math.max(16, (this.viewportHeight - totalH) * 0.5);

      this.titleText.style.fontSize = 28;
      this.subtitleText.style.fontSize = 14;
      this.titleText.position.set(this.viewportWidth * 0.5, topY + 16);
      this.subtitleText.position.set(this.viewportWidth * 0.5, topY + 44);

      const count = this.activeCardCount > 0 ? this.activeCardCount : DRAFT_CARDS_OFFERED;
      const rowW = count * cardW + (count - 1) * gapX;
      const startX = (this.viewportWidth - rowW) * 0.5;
      const cardsTopY = topY + headerH + headerGap;

      for (let i = 0; i < DRAFT_CARDS_OFFERED; i++) {
        const x = startX + i * (cardW + gapX);
        const y = cardsTopY;
        const slot = this.cardSlots[i];
        slot.baseCenterX = x + cardW * 0.5;
        slot.baseCenterY = y + cardH * 0.5;
        this.redrawCardSlot(slot, cardW, cardH, false);

        const hit = this.cardHitRects[i];
        hit.x = x;
        hit.y = y;
        hit.width = cardW;
        hit.height = cardH;
      }

      this.rerollBaseCenterX = this.viewportWidth * 0.5;
      this.rerollBaseCenterY = cardsTopY + cardH + rerollGap + rerollH * 0.5;
    } else {
      const cardW = Math.min(358, Math.max(220, this.viewportWidth - 32));
      const gapY = 12;
      const headerH = 48;
      const headerGap = 12;
      const rerollGap = 14;
      const rerollW = Math.max(180, Math.min(240, cardW));
      const rerollH = 48;
      this.rerollWidthPx = rerollW;
      this.rerollHeightPx = rerollH;

      const availCardsH =
        this.viewportHeight - headerH - headerGap - rerollGap - rerollH - 36 - gapY * 2;
      const cardH = clamp(Math.floor(availCardsH / 3), 108, 148);

      const count = this.activeCardCount > 0 ? this.activeCardCount : DRAFT_CARDS_OFFERED;
      const cardsBlockH = count * cardH + (count - 1) * gapY;
      const totalH = headerH + headerGap + cardsBlockH + rerollGap + rerollH;
      const topY = Math.max(14, (this.viewportHeight - totalH) * 0.5);

      this.titleText.style.fontSize = 21;
      this.subtitleText.style.fontSize = 12;
      this.titleText.position.set(this.viewportWidth * 0.5, topY + 14);
      this.subtitleText.position.set(this.viewportWidth * 0.5, topY + 38);

      const startX = (this.viewportWidth - cardW) * 0.5;
      const cardsTopY = topY + headerH + headerGap;

      for (let i = 0; i < DRAFT_CARDS_OFFERED; i++) {
        const x = startX;
        const y = cardsTopY + i * (cardH + gapY);
        const slot = this.cardSlots[i];
        slot.baseCenterX = x + cardW * 0.5;
        slot.baseCenterY = y + cardH * 0.5;
        this.redrawCardSlot(slot, cardW, cardH, true);

        const hit = this.cardHitRects[i];
        hit.x = x;
        hit.y = y;
        hit.width = cardW;
        hit.height = cardH;
      }

      this.rerollBaseCenterX = this.viewportWidth * 0.5;
      this.rerollBaseCenterY =
        cardsTopY + cardsBlockH + rerollGap + rerollH * 0.5;
    }

    this.rerollContainer.position.set(
      this.rerollBaseCenterX,
      this.rerollBaseCenterY,
    );
    this.rerollHitRect.x = this.rerollBaseCenterX - this.rerollWidthPx * 0.5;
    this.rerollHitRect.y = this.rerollBaseCenterY - this.rerollHeightPx * 0.5;
    this.rerollHitRect.width = this.rerollWidthPx;
    this.rerollHitRect.height = this.rerollHeightPx;
    this.refreshRerollVisual();
    this.applyAnimationFrame();
  }

  hitTest(_clientX: number, _clientY: number): boolean {
    return this.container.visible && !this.destroyed;
  }

  getCardHitRects(): readonly DraftHitRect[] {
    return this.cardHitRects;
  }

  getRerollHitRect(): Readonly<DraftHitRect> {
    return this.rerollHitRect;
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.handleKeyDown);
    }
    this.container.destroy({ children: true });
  }

  private createCardSlot(index: number): CardSlotVisual {
    const container = new Container();
    container.eventMode = 'static';
    container.cursor = 'pointer';

    const bg = new Graphics();
    const hoverOutline = new Graphics();
    hoverOutline.visible = false;
    const accentBar = new Graphics();
    const categoryBadge = new Graphics();
    const categoryIcon = new Graphics();
    const stackDots = new Graphics();

    const categoryText = new Text({
      text: STRINGS.DRAFT_CATEGORY_OFFENSE,
      style: new TextStyle({
        fontFamily: FONT_FAMILY,
        fontSize: 11,
        fontWeight: '800',
        fill: PALETTE.ARENA_BG,
      }),
    });
    categoryText.anchor.set(0.5, 0.5);

    const keyBadgeText = new Text({
      text: `[${index + 1}]`,
      style: new TextStyle({
        fontFamily: FONT_FAMILY,
        fontSize: 13,
        fontWeight: '800',
        fill: PALETTE.PLAYER_ACCENT,
      }),
    });
    keyBadgeText.anchor.set(1, 0.5);

    const titleText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: FONT_FAMILY,
        fontSize: 18,
        fontWeight: '800',
        fill: PALETTE.PLAYER_OUTLINE,
        wordWrap: true,
        wordWrapWidth: 210,
      }),
    });
    titleText.anchor.set(0, 0);

    const descText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: FONT_FAMILY,
        fontSize: 13,
        fontWeight: '500',
        fill: 0xcfd8dc,
        lineHeight: 19,
        wordWrap: true,
        wordWrapWidth: 210,
      }),
    });
    descText.anchor.set(0, 0);

    const stackText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: FONT_FAMILY,
        fontSize: 13,
        fontWeight: '700',
        fill: PALETTE.PLAYER_ACCENT,
      }),
    });
    stackText.anchor.set(0, 1);

    container.on('pointerover', () => {
      this.hoveredSlot = index;
    });
    container.on('pointerout', () => {
      if (this.hoveredSlot === index) {
        this.hoveredSlot = -1;
      }
    });
    container.on('pointerdown', () => {
      this.triggerPick(index);
    });

    container.addChild(bg);
    container.addChild(accentBar);
    container.addChild(categoryBadge);
    container.addChild(categoryIcon);
    container.addChild(categoryText);
    container.addChild(keyBadgeText);
    container.addChild(titleText);
    container.addChild(descText);
    container.addChild(stackText);
    container.addChild(stackDots);
    container.addChild(hoverOutline);

    return {
      index,
      container,
      bg,
      cardNineSlice: null,
      hoverOutline,
      accentBar,
      categoryBadge,
      categoryIcon,
      categoryText,
      keyBadgeText,
      titleText,
      descText,
      stackText,
      stackDots,
      category: 'offense',
      stackDotsCurrent: 0,
      stackDotsNext: 0,
      accentColor: CATEGORY_ACCENT_COLOR.offense,
      baseCenterX: 0,
      baseCenterY: 0,
      currentScale: 1,
    };
  }

  private redrawCardSlot(
    slot: CardSlotVisual,
    cardW: number,
    cardH: number,
    compact: boolean,
  ): void {
    const halfW = cardW * 0.5;
    const halfH = cardH * 0.5;
    const accent = slot.accentColor;

    if (slot.cardNineSlice !== null) {
      slot.cardNineSlice.visible = true;
      slot.cardNineSlice.width = cardW;
      slot.cardNineSlice.height = cardH;
      slot.bg.clear();
    } else {
      slot.bg
        .clear()
        .roundRect(-halfW, -halfH, cardW, cardH, 12)
        .fill({ color: 0x18202d, alpha: 0.96 })
        .stroke({ color: accent, width: 2.5 });
    }

    slot.hoverOutline
      .clear()
      .roundRect(-halfW - 2, -halfH - 2, cardW + 4, cardH + 4, 14)
      .stroke({ color: PALETTE.PLAYER_OUTLINE, width: 2.5, alpha: 0.95 });

    slot.accentBar
      .clear()
      .roundRect(-halfW, -halfH, cardW, compact ? 6 : 8, 4)
      .fill(accent);

    const pad = compact ? 14 : 18;
    const badgeW = compact ? 74 : 84;
    const badgeH = 22;
    const badgeX = -halfW + pad;
    const badgeY = -halfH + (compact ? 14 : 18);

    slot.categoryBadge
      .clear()
      .roundRect(badgeX, badgeY, badgeW, badgeH, 6)
      .fill(accent);

    const iconX = badgeX + 11;
    const iconY = badgeY + badgeH * 0.5;
    slot.categoryIcon.clear();
    if (slot.category === 'defense') {
      slot.categoryIcon
        .moveTo(iconX, iconY - 6)
        .lineTo(iconX + 5, iconY - 3)
        .lineTo(iconX + 4, iconY + 3)
        .lineTo(iconX, iconY + 6)
        .lineTo(iconX - 4, iconY + 3)
        .lineTo(iconX - 5, iconY - 3)
        .closePath()
        .fill(PALETTE.ARENA_BG);
    } else if (slot.category === 'utility') {
      slot.categoryIcon
        .circle(iconX, iconY, 5)
        .stroke({ color: PALETTE.ARENA_BG, width: 1.8 })
        .circle(iconX, iconY, 1.6)
        .fill(PALETTE.ARENA_BG);
    } else {
      slot.categoryIcon
        .moveTo(iconX - 4, iconY - 5)
        .lineTo(iconX + 4, iconY + 5)
        .moveTo(iconX + 4, iconY - 5)
        .lineTo(iconX - 4, iconY + 5)
        .stroke({ color: PALETTE.ARENA_BG, width: 1.9 });
    }

    slot.categoryText.position.set(
      badgeX + badgeW * 0.5 + 7,
      badgeY + badgeH * 0.5,
    );
    slot.keyBadgeText.position.set(halfW - pad, badgeY + badgeH * 0.5);

    const textW = Math.max(120, cardW - pad * 2);
    slot.titleText.style.fontSize = compact ? 16 : 19;
    slot.titleText.style.wordWrapWidth = textW;
    slot.titleText.position.set(-halfW + pad, badgeY + badgeH + (compact ? 8 : 14));

    slot.descText.style.fontSize = compact ? 12 : 14;
    slot.descText.style.lineHeight = compact ? 16 : 20;
    slot.descText.style.wordWrapWidth = textW;
    slot.descText.position.set(
      -halfW + pad,
      badgeY + badgeH + (compact ? 30 : 54),
    );

    slot.stackText.style.fontSize = compact ? 12 : 13;
    slot.stackText.style.fill = accent;
    slot.stackText.position.set(-halfW + pad, halfH - (compact ? 10 : 16));

    // Three pips: filled = stacks owned, half-lit = the stack this pick adds.
    const dotR = compact ? 3.2 : 3.8;
    const dotGap = compact ? 9 : 11;
    const dotsStartX = halfW - pad - dotGap * (MAX_CARD_STACKS - 1);
    const dotY = halfH - (compact ? 10 : 16) - dotR;
    slot.stackDots.clear();
    for (let i = 0; i < MAX_CARD_STACKS; i++) {
      const filled = i < slot.stackDotsCurrent;
      const pending =
        i === slot.stackDotsCurrent &&
        slot.stackDotsCurrent < MAX_CARD_STACKS;
      slot.stackDots
        .circle(dotsStartX + i * dotGap, dotY, dotR)
        .fill({ color: accent, alpha: filled ? 1 : pending ? 0.45 : 0.12 })
        .stroke({ color: accent, width: 1.2, alpha: filled ? 1 : 0.55 });
    }

    slot.container.hitArea = new Rectangle(-halfW, -halfH, cardW, cardH);
  }

  private refreshRerollVisual(): void {
    const canReroll = this.rerollsRemaining > 0;
    const w = this.rerollWidthPx;
    const h = this.rerollHeightPx;
    const halfW = w * 0.5;
    const halfH = h * 0.5;

    const btnTex = canReroll
      ? (this.btnPrimaryTexture ?? this.btnSecondaryTexture)
      : this.btnSecondaryTexture;
    if (this.rerollNineSlice !== null && btnTex !== null) {
      this.rerollNineSlice.texture = btnTex;
      this.rerollNineSlice.width = w;
      this.rerollNineSlice.height = h;
      this.rerollNineSlice.visible = true;
      this.rerollBg.clear();
    } else {
      if (this.rerollNineSlice !== null) {
        this.rerollNineSlice.visible = false;
      }
      this.rerollBg
        .clear()
        .roundRect(-halfW, -halfH, w, h, 8)
        .fill(canReroll ? 0x1e2c40 : 0x141922)
        .stroke({
          color: canReroll ? PALETTE.PLAYER_PRIMARY : PALETTE.ARENA_BORDER,
          width: 2,
        });
    }

    this.rerollText.text = canReroll
      ? STRINGS.DRAFT_REROLL_BUTTON
      : STRINGS.DRAFT_REROLL_USED;
    const usingPrimaryBtn =
      canReroll &&
      this.rerollNineSlice !== null &&
      this.btnPrimaryTexture !== null;
    this.rerollText.style.fill = usingPrimaryBtn
      ? 0x0f141e
      : canReroll
        ? PALETTE.PLAYER_OUTLINE
        : 0x78909c;

    this.rerollContainer.alpha = canReroll ? 1 : 0.52;
    this.rerollContainer.cursor = canReroll ? 'pointer' : 'default';
    this.rerollContainer.hitArea = new Rectangle(-halfW, -halfH, w, h);
  }

  private applyAnimationFrame(): void {
    const staggerSec = 0.03;
    const slotAnimSec = ENTRANCE_DURATION_SEC - staggerSec * 2; // 0.18s

    for (let i = 0; i < this.activeCardCount; i++) {
      const slot = this.cardSlots[i];
      const localT = clamp(
        (this.entranceElapsedSec - i * staggerSec) / slotAnimSec,
        0,
        1,
      );
      const eased = 1 - Math.pow(1 - localT, 3);
      slot.container.position.set(
        slot.baseCenterX,
        slot.baseCenterY + CARD_FLY_OFFSET_PX * (1 - eased),
      );
      slot.container.alpha = eased;
    }

    const modalT = clamp(this.entranceElapsedSec / ENTRANCE_DURATION_SEC, 0, 1);
    const modalEase = 1 - Math.pow(1 - modalT, 3);
    this.rerollContainer.position.set(
      this.rerollBaseCenterX,
      this.rerollBaseCenterY + 18 * (1 - modalEase),
    );
    this.rerollContainer.alpha =
      (this.rerollsRemaining > 0 ? 1 : 0.52) * modalEase;
  }
}
