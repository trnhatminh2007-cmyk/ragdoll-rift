import { Container } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_KEY_BINDINGS,
  DEFAULT_SETTINGS,
  P1_KEY_ACTIONS,
  type GameSettings,
} from '../src/config/settings';
import { STRINGS } from '../src/config/strings';
import { WEAPON_SLOT_ORDER, WEAPONS, type WeaponId } from '../src/config/weapons';
import { LoadoutState } from '../src/gameplay/LoadoutState';
import { WeaponUnlocks } from '../src/gameplay/WeaponUnlocks';
import { ArmoryModal } from '../src/ui/ArmoryModal';
import { CombatHud, type CombatHudHost } from '../src/ui/CombatHud';
import { HomeHubOverlay } from '../src/ui/HomeHubOverlay';
import {
  createSkillIconSvg,
  createUiIconSvg,
  createUltimateIconSvg,
  createWeaponIconSvg,
  formatKeyCodeLabel,
  type UiIconKind,
} from '../src/ui/icons';
import { LoadoutScreen } from '../src/ui/LoadoutScreen';
import { SettingsModal } from '../src/ui/SettingsModal';
import { getWeaponStatBars, getWeaponTrait } from '../src/ui/weaponLabels';
import {
  findAll,
  findByClass,
  findByText,
  installFakeDom,
  type FakeElement,
} from './domStub';

function serializeFakeSvg(el: FakeElement): string {
  const attrs = Array.from(el.attributes.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join(' ');
  const children = el.children.map(serializeFakeSvg).join('');
  return `<${el.tagName} ${attrs}>${children}</${el.tagName}>`;
}

describe('Icon-first SVG library (src/ui/icons.ts)', () => {
  it('builds 12 distinct weapon SVG icons', () => {
    const dom = installFakeDom();
    try {
      const shapes = new Set<string>();
      for (const id of WEAPON_SLOT_ORDER) {
        const svg = createWeaponIconSvg(id, 48) as unknown as FakeElement;
        expect(svg.tagName).toBe('SVG');
        expect(svg.getAttribute('data-weapon-icon')).toBe(id);
        expect(svg.children.length).toBeGreaterThan(0);
        const geomKey = svg.children.map(serializeFakeSvg).join('|');
        shapes.add(geomKey);
      }
      expect(shapes.size).toBe(12);
    } finally {
      dom.restore();
    }
  });

  it('builds 12 distinct Normal Skill and 12 distinct Ultimate SVG icons', () => {
    const dom = installFakeDom();
    try {
      const skillShapes = new Set<string>();
      const ultShapes = new Set<string>();
      for (const id of WEAPON_SLOT_ORDER) {
        const def = WEAPONS[id];
        const skillSvg = createSkillIconSvg(def.skill, 24) as unknown as FakeElement;
        expect(skillSvg.tagName).toBe('SVG');
        expect(skillSvg.getAttribute('data-skill-icon')).toBe(def.skill);
        expect(skillSvg.children.length).toBeGreaterThan(0);
        skillShapes.add(skillSvg.children.map(serializeFakeSvg).join('|'));

        const ultSvg = createUltimateIconSvg(def.ultimate, 24) as unknown as FakeElement;
        expect(ultSvg.tagName).toBe('SVG');
        expect(ultSvg.getAttribute('data-ultimate-icon')).toBe(def.ultimate);
        expect(ultSvg.children.length).toBeGreaterThan(0);
        ultShapes.add(ultSvg.children.map(serializeFakeSvg).join('|'));
      }
      expect(skillShapes.size).toBe(12);
      expect(ultShapes.size).toBe(12);
    } finally {
      dom.restore();
    }
  });

  it('builds all UI stat/action SVG icons and formats RShift cleanly', () => {
    const dom = installFakeDom();
    try {
      const kinds: UiIconKind[] = [
        'damage',
        'speed',
        'knockback',
        'range',
        'cooldown',
        'lock',
        'play_ad',
        'check',
        'audio_on',
        'audio_off',
        'pause',
        'local_2p',
        'online',
        'armory',
        'settings',
      ];
      for (const kind of kinds) {
        const svg = createUiIconSvg(kind, 16) as unknown as FakeElement;
        expect(svg.tagName).toBe('SVG');
        expect(svg.getAttribute('data-ui-icon')).toBe(kind);
        expect(svg.children.length).toBeGreaterThan(0);
      }
      expect(formatKeyCodeLabel('ShiftRight')).toBe('RShift');
      expect(formatKeyCodeLabel('ShiftLeft')).toBe('LShift');
      expect(formatKeyCodeLabel('KeyH')).toBe('H');
      expect(formatKeyCodeLabel('Slash')).toBe('/');
      expect(formatKeyCodeLabel('Comma')).toBe(',');
      expect(formatKeyCodeLabel('Period')).toBe('.');
      expect(formatKeyCodeLabel('ArrowUp')).toBe('Up');
      expect(formatKeyCodeLabel('Numpad1')).toBe('Num1');
      expect(formatKeyCodeLabel('Numpad6')).toBe('Num6');
      expect(formatKeyCodeLabel('Numpad0')).toBe('Num0');
      expect(formatKeyCodeLabel('NumpadEnter')).toBe('NumEnt');
      expect(formatKeyCodeLabel('NumpadDecimal')).toBe('Num.');
      expect(formatKeyCodeLabel('NumpadAdd')).toBe('Num+');
      expect(formatKeyCodeLabel('NumpadSubtract')).toBe('Num-');
      expect(formatKeyCodeLabel('NumpadMultiply')).toBe('Num*');
      expect(formatKeyCodeLabel('NumpadDivide')).toBe('Num/');
    } finally {
      dom.restore();
    }
  });
});

describe('Icon-first ArmoryModal & weaponLabels', () => {
  it('renders 12 cards with SVG weapon icon, 3 stat bars, 2 skill/ult pills + tooltips, and UNLOCK buttons', () => {
    const dom = installFakeDom();
    const unlocks = new WeaponUnlocks();
    const onRequestUnlock = vi.fn();
    const onClose = vi.fn();
    const modal = new ArmoryModal(
      dom.container as unknown as HTMLElement,
      unlocks,
      { onRequestUnlock, onClose },
    );
    try {
      modal.show();
      const cards = findAll(
        dom.container,
        (el) => el.getAttribute('data-weapon-card') !== null,
      );
      expect(cards).toHaveLength(12);

      for (const id of WEAPON_SLOT_ORDER) {
        const bars = getWeaponStatBars(id);
        expect(bars.damagePct).toBeGreaterThanOrEqual(0);
        expect(bars.damagePct).toBeLessThanOrEqual(100);
        expect(bars.speedPct).toBeGreaterThanOrEqual(0);
        expect(bars.speedPct).toBeLessThanOrEqual(100);
        expect(bars.knockbackPct).toBeGreaterThanOrEqual(0);
        expect(bars.knockbackPct).toBeLessThanOrEqual(100);

        const card = cards.find((c) => c.getAttribute('data-weapon-card') === id)!;
        expect(card).toBeDefined();
        const weaponSvg = findAll(
          card,
          (el) => el.getAttribute('data-weapon-icon') === id,
        );
        expect(weaponSvg).toHaveLength(1);
        expect(weaponSvg[0].getAttribute('width')).toBe('60');

        const statRows = findAll(card, (el) => el.classList.contains('armory-stat'));
        expect(statRows).toHaveLength(3);
        const cardText = card.text();
        expect(cardText).toContain(STRINGS.ARMORY_DAMAGE);
        expect(cardText).toContain(STRINGS.ARMORY_SPEED);
        expect(cardText).toContain(STRINGS.ARMORY_KNOCKBACK);

        const pills = findAll(card, (el) => el.classList.contains('armory-pill'));
        expect(pills).toHaveLength(2);
        expect(
          findAll(card, (el) => el.getAttribute('data-skill-icon') === WEAPONS[id].skill),
        ).toHaveLength(1);
        expect(
          findAll(
            card,
            (el) => el.getAttribute('data-ultimate-icon') === WEAPONS[id].ultimate,
          ),
        ).toHaveLength(1);
        for (const pill of pills) {
          const tooltip = findByClass(pill, 'armory-pill__tooltip');
          expect(tooltip).not.toBeNull();
          expect(tooltip!.text().length).toBeGreaterThan(0);
          expect((pill as unknown as { title?: string }).title?.length ?? 0).toBeGreaterThan(0);
        }

        const unlockButtons = findAll(
          card,
          (el) =>
            el.tagName === 'BUTTON' && el.text().includes(STRINGS.ARMORY_UNLOCK),
        );
        if (WEAPONS[id].unlock === 'ad') {
          expect(unlockButtons).toHaveLength(1);
          expect(
            findAll(
              unlockButtons[0],
              (el) => el.getAttribute('data-ui-icon') === 'play_ad',
            ),
          ).toHaveLength(1);
        } else {
          expect(unlockButtons).toHaveLength(0);
        }
      }

      // Clicking a locked weapon's UNLOCK button triggers onRequestUnlock
      const panCard = cards.find(
        (c) => c.getAttribute('data-weapon-card') === 'frying_pan',
      )!;
      const unlockBtn = findByText(panCard, STRINGS.ARMORY_UNLOCK)!;
      unlockBtn.click();
      expect(onRequestUnlock).toHaveBeenCalledWith('frying_pan');
    } finally {
      modal.hide();
      dom.restore();
    }
  });
});

describe('Icon-first LoadoutScreen (3-Weapon Select)', () => {
  it('renders 1/2/3 slots and 12 icon tiles per player with zero prose trait paragraphs', () => {
    const dom = installFakeDom();
    const unlocks = new WeaponUnlocks();
    const loadout = new LoadoutState();
    const onBothReady = vi.fn();
    const screen = new LoadoutScreen(
      dom.container as unknown as HTMLElement,
      loadout,
      unlocks,
      {
        onBothReady,
        onBack: vi.fn(),
        onRequestUnlock: vi.fn(),
      },
    );
    try {
      screen.show();
      const p1Col = findAll(
        dom.container,
        (el) => el.getAttribute('data-player-column') === 'p1',
      )[0];
      const p2Col = findAll(
        dom.container,
        (el) => el.getAttribute('data-player-column') === 'p2',
      )[0];
      expect(p1Col).toBeDefined();
      expect(p2Col).toBeDefined();

      for (const col of [p1Col, p2Col]) {
        const slots = findAll(col, (el) => el.classList.contains('loadout-slot'));
        expect(slots).toHaveLength(3);
        const tiles = findAll(col, (el) => el.classList.contains('loadout-tile'));
        expect(tiles).toHaveLength(12);

        for (const tile of tiles) {
          const weaponId = tile.getAttribute('data-weapon-tile') as WeaponId;
          expect(
            findAll(tile, (el) => el.getAttribute('data-weapon-icon') === weaponId),
          ).toHaveLength(1);
          // Zero multi-line prose trait paragraphs in tiles
          expect(tile.text()).not.toContain(getWeaponTrait(weaponId));
          expect(tile.text()).not.toContain('SKILL:');
        }
      }

      // Auto-pick starters fills all 3 slots with icons and displays READY check icon
      screen.autoPickStarters();
      const p1ColAfter = findAll(
        dom.container,
        (el) => el.getAttribute('data-player-column') === 'p1',
      )[0];
      const filledSlots = findAll(
        p1ColAfter,
        (el) =>
          el.classList.contains('loadout-slot') &&
          findAll(el, (c) => c.getAttribute('data-weapon-icon') !== null).length === 1,
      );
      expect(filledSlots).toHaveLength(3);
      expect(
        findAll(p1ColAfter, (el) => el.getAttribute('data-ui-icon') === 'check'),
      ).toHaveLength(1);
      expect(p1ColAfter.text()).toContain(STRINGS.LOADOUT_READY);
    } finally {
      screen.hide();
      dom.restore();
    }
  });
});

describe('HomeHubOverlay (Main Lobby)', () => {
  it('renders centered primary VS AI CTA with SVG icons, keycap guides, and Escape closes Online placeholder', () => {
    const dom = installFakeDom();
    const callbacks = {
      onLocal: vi.fn(),
      onVsAi: vi.fn(),
      onTraining: vi.fn(),
      onOnline: vi.fn(),
      onArmory: vi.fn(),
      onSettings: vi.fn(),
    };
    const hub = new HomeHubOverlay(
      dom.container as unknown as HTMLElement,
      callbacks,
      { touchOnly: false },
    );
    try {
      hub.show();
      const center = findAll(
        dom.container,
        (el) => el.getAttribute('data-hub-center') === 'true',
      )[0];
      expect(center).toBeDefined();
      const buttons = findAll(center, (el) => el.tagName === 'BUTTON');
      expect(buttons[0].text()).toContain(STRINGS.HOME_HUB_VS_AI);
      expect(findByText(center, STRINGS.HOME_HUB_VS_AI)).not.toBeNull();
      expect(findByText(center, STRINGS.HOME_HUB_LOCAL)).not.toBeNull();
      expect(findByText(center, STRINGS.HOME_HUB_TRAINING)).not.toBeNull();
      expect(findByText(center, STRINGS.HOME_HUB_ONLINE)).not.toBeNull();
      expect(findByText(center, STRINGS.HOME_HUB_ARMORY)).not.toBeNull();
      expect(findByText(center, STRINGS.HOME_HUB_SETTINGS)).not.toBeNull();
      for (const icon of ['bot', 'local_2p', 'training', 'online', 'armory', 'settings'] as const) {
        expect(
          findAll(center, (el) => el.getAttribute('data-ui-icon') === icon),
        ).toHaveLength(1);
      }

      const p1Keys = findAll(
        dom.container,
        (el) => el.getAttribute('data-hub-keys') === 'p1',
      )[0];
      const p2Keys = findAll(
        dom.container,
        (el) => el.getAttribute('data-hub-keys') === 'p2',
      )[0];
      expect(p1Keys).toBeDefined();
      expect(p2Keys).toBeDefined();
      expect(p1Keys.text()).toContain('H');
      expect(p2Keys.text()).toContain('Num1');
      expect(p2Keys.text()).toContain('Num3');

      // setKeyBindings updates displayed keycaps
      hub.setKeyBindings({
        ...DEFAULT_KEY_BINDINGS,
        p1Ultimate: 'KeyY',
        p2Ultimate: 'Numpad0',
      });
      const p1KeysAfter = findAll(
        dom.container,
        (el) => el.getAttribute('data-hub-keys') === 'p1',
      )[0];
      const p2KeysAfter = findAll(
        dom.container,
        (el) => el.getAttribute('data-hub-keys') === 'p2',
      )[0];
      expect(p1KeysAfter.text()).toContain('Y');
      expect(p2KeysAfter.text()).toContain('Num0');

      // Escape closes showOnlinePlaceholder
      hub.showOnlinePlaceholder();
      expect(
        findAll(
          dom.container,
          (el) => el.getAttribute('data-online-placeholder') === 'true',
        ),
      ).toHaveLength(1);
      dom.window.dispatch('keydown', { code: 'Escape', repeat: false });
      expect(
        findAll(
          dom.container,
          (el) => el.getAttribute('data-online-placeholder') === 'true',
        ),
      ).toHaveLength(0);
      expect(hub.visible).toBe(true);
    } finally {
      hub.destroy();
      dom.restore();
    }
  });
});

describe('SettingsModal keybind labels & validation', () => {
  it('displays the Numpad P2 labels and rejects reserved keys and cross-player conflicts', () => {
    const dom = installFakeDom();
    const onSettingsChanged = vi.fn<(s: GameSettings) => void>();
    const onClose = vi.fn();
    const modal = new SettingsModal(dom.container as unknown as HTMLElement, {
      onSettingsChanged,
      onClose,
      isDesktop: true,
    });
    try {
      modal.show(DEFAULT_SETTINGS);

      // Numpad label must appear for P2 Ultimate
      const num3Btn = findByText(dom.container, 'Num3');
      expect(num3Btn).not.toBeNull();

      // Click P1 Ultimate ('H') button to rebind
      const hBtn = findByText(dom.container, 'H');
      expect(hBtn).not.toBeNull();
      hBtn!.click();

      // Reserved keys (Space, KeyM) must be rejected
      dom.window.dispatch('keydown', { code: 'Space', repeat: false });
      expect(dom.container.text()).toContain(STRINGS.SETTINGS_KEY_RESERVED);
      expect(onSettingsChanged).not.toHaveBeenCalled();

      dom.window.dispatch('keydown', { code: 'KeyM', repeat: false });
      expect(dom.container.text()).toContain(STRINGS.SETTINGS_KEY_RESERVED);
      expect(onSettingsChanged).not.toHaveBeenCalled();

      // Cross-player conflict (Numpad3 already bound to p2Ultimate) must be rejected
      dom.window.dispatch('keydown', { code: 'Numpad3', repeat: false });
      expect(dom.container.text()).toContain(STRINGS.SETTINGS_KEY_CONFLICT);
      expect(onSettingsChanged).not.toHaveBeenCalled();

      // Valid free key (KeyT) commits the rebind
      dom.window.dispatch('keydown', { code: 'KeyT', repeat: false });
      expect(onSettingsChanged).toHaveBeenCalledTimes(1);
      const updated = onSettingsChanged.mock.calls[0][0];
      expect(updated.keyBindings.p1Ultimate).toBe('KeyT');
    } finally {
      modal.hide();
      dom.restore();
    }
  });

  it('toggles the P2 Numpad / Compact preset without touching P1', () => {
    const dom = installFakeDom();
    const onSettingsChanged = vi.fn<(s: GameSettings) => void>();
    const modal = new SettingsModal(dom.container as unknown as HTMLElement, {
      onSettingsChanged,
      onClose: vi.fn(),
      isDesktop: true,
    });
    try {
      modal.show(DEFAULT_SETTINGS);
      const toCompact = findByText(
        dom.container,
        STRINGS.SETTINGS_P2_PRESET_LAPTOP,
      );
      expect(toCompact).not.toBeNull();
      toCompact!.click();

      expect(onSettingsChanged).toHaveBeenCalledTimes(1);
      const laptop = onSettingsChanged.mock.calls[0][0];
      expect(laptop.keyBindings.p2Attack).toBe('Enter');
      expect(laptop.keyBindings.p2Skill).toBe('Slash');
      expect(laptop.keyBindings.p2Ultimate).toBe('ShiftRight');
      for (const action of P1_KEY_ACTIONS) {
        expect(laptop.keyBindings[action]).toBe(DEFAULT_KEY_BINDINGS[action]);
      }

      // The button now offers the way back to the Numpad preset.
      const backToNumpad = findByText(
        dom.container,
        STRINGS.SETTINGS_P2_PRESET_NUMPAD,
      );
      expect(backToNumpad).not.toBeNull();
      backToNumpad!.click();

      expect(onSettingsChanged).toHaveBeenCalledTimes(2);
      const numpad = onSettingsChanged.mock.calls[1][0];
      expect(numpad.keyBindings.p2Attack).toBe('Numpad1');
      expect(numpad.keyBindings.p2WeaponNext).toBe('Numpad6');
      for (const action of P1_KEY_ACTIONS) {
        expect(numpad.keyBindings[action]).toBe(DEFAULT_KEY_BINDINGS[action]);
      }
    } finally {
      modal.hide();
      dom.restore();
    }
  });
});

describe('CombatHud layout, keycaps & hitTestLocal sanity', () => {
  function installCanvasMeasureStub(): () => void {
    const prevDoc = (globalThis as { document?: Document }).document;
    const prevCtx2d = (globalThis as { CanvasRenderingContext2D?: unknown })
      .CanvasRenderingContext2D;
    const fakeCtx = {
      font: '',
      measureText: (text: string) => ({
        width: text.length * 8,
        actualBoundingBoxAscent: 10,
        actualBoundingBoxDescent: 3,
      }),
      fillRect: () => {},
      clearRect: () => {},
      beginPath: () => {},
      closePath: () => {},
      fillText: () => {},
      strokeText: () => {},
      save: () => {},
      restore: () => {},
      scale: () => {},
      translate: () => {},
    };
    const fakeCanvas = () => ({
      width: 1,
      height: 1,
      style: {},
      getContext: () => fakeCtx,
    });
    (globalThis as unknown as { document: unknown }).document = {
      createElement: (tag: string) =>
        tag === 'canvas' ? fakeCanvas() : { style: {} },
    };
    (globalThis as unknown as { CanvasRenderingContext2D: unknown }).CanvasRenderingContext2D =
      function CanvasRenderingContext2D() {};
    return () => {
      (globalThis as unknown as { document?: Document }).document = prevDoc;
      (globalThis as unknown as { CanvasRenderingContext2D?: unknown }).CanvasRenderingContext2D =
        prevCtx2d;
    };
  }

  function createMockHost(): CombatHudHost {
    return {
      uiLayer: new Container(),
      showDebugHud: false,
      colorblindMode: 'default',
      getAudioController: () => null,
      isAudioUnlocked: () => true,
      onFirstGesture: () => {},
      playSfx: () => {},
    };
  }

  it('lays out top-center Audio/Pause hit targets cleanly without overlapping P1/P2 bars at 1280x720 and 844x390', () => {
    const restoreCanvas = installCanvasMeasureStub();
    try {
      const host = createMockHost();
      const hud = new CombatHud(host);
      hud.build();

      for (const [vw, vh] of [
        [1280, 720],
        [844, 390],
      ] as const) {
        hud.layout(vw, vh);
        const compact = vw < 1000;
        const pad = 16;
        const barWidth = Math.max(150, Math.min(320, vw * 0.28));
        const p1Right = pad + barWidth;
        const p2Left = vw - pad - barWidth;
        const scoreHalfW = compact ? 66 : 84;
        const btnGap = compact ? 8 : 14;
        const btnW = 34;
        const btnH = 30;
        const muteX = vw * 0.5 - scoreHalfW - btnGap - btnW;
        const pauseX = vw * 0.5 + scoreHalfW + btnGap;
        const btnY = pad + 3;

        // Zero overlap between P1 HUD, center buttons, and P2 HUD
        expect(muteX).toBeGreaterThan(p1Right);
        expect(pauseX + btnW).toBeLessThan(p2Left);

        // Hit-test accepts centers of Audio & Pause buttons and rejects P1/P2 HP bar areas
        expect(hud.hitTestLocal(muteX + btnW * 0.5, btnY + btnH * 0.5)).toBe(true);
        expect(hud.hitTestLocal(pauseX + btnW * 0.5, btnY + btnH * 0.5)).toBe(true);
        expect(hud.hitTestLocal(pad + 40, pad + 20)).toBe(false);
        expect(hud.hitTestLocal(vw - pad - 40, pad + 20)).toBe(false);
      }

      // setKeyBindings updates keycaps cleanly without throwing
      hud.setKeyBindings({
        ...DEFAULT_KEY_BINDINGS,
        p1Ultimate: 'KeyY',
        p2Ultimate: 'Numpad0',
      });
    } finally {
      restoreCanvas();
    }
  });
});
