import { describe, expect, it, vi } from 'vitest';
import { STRINGS } from '../src/config/strings';
import { LoadoutState } from '../src/gameplay/LoadoutState';
import { WeaponUnlocks } from '../src/gameplay/WeaponUnlocks';
import { HomeHubOverlay } from '../src/ui/HomeHubOverlay';
import { LoadoutScreen } from '../src/ui/LoadoutScreen';
import { TrainingToolbar } from '../src/ui/TrainingToolbar';
import { findAll, findByText, installFakeDom } from './domStub';

describe('Home hub: VS AI and Training entry points', () => {
  it('renders both new buttons and routes clicks plus number keys', () => {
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
      const vsAi = findByText(dom.container, `[1]  ${STRINGS.HOME_HUB_VS_AI}`);
      const training = findByText(
        dom.container,
        `[3]  ${STRINGS.HOME_HUB_TRAINING}`,
      );
      expect(vsAi).not.toBeNull();
      expect(training).not.toBeNull();
      vsAi!.click();
      expect(callbacks.onVsAi).toHaveBeenCalledTimes(1);
      training!.click();
      expect(callbacks.onTraining).toHaveBeenCalledTimes(1);

      dom.window.dispatch('keydown', { code: 'Digit1', repeat: false });
      dom.window.dispatch('keydown', { code: 'Digit3', repeat: false });
      expect(callbacks.onVsAi).toHaveBeenCalledTimes(2);
      expect(callbacks.onTraining).toHaveBeenCalledTimes(2);
    } finally {
      hub.destroy();
      dom.restore();
    }
  });
});

describe('VS AI loadout screen', () => {
  it('shows the AI column, difficulty pills and starts on P1 third pick', () => {
    const dom = installFakeDom();
    const onBothReady = vi.fn();
    const onBotDifficultyChange = vi.fn();
    const loadout = new LoadoutState();
    const unlocks = new WeaponUnlocks();
    const screen = new LoadoutScreen(
      dom.container as unknown as HTMLElement,
      loadout,
      unlocks,
      {
        onBothReady,
        onBack: vi.fn(),
        onRequestUnlock: vi.fn(),
        onBotDifficultyChange,
      },
    );
    try {
      screen.show('vs_ai', 0, 'hard');
      expect(screen.getBotDifficulty()).toBe('hard');
      const text = dom.container.text();
      expect(text).toContain(STRINGS.LOADOUT_AI_HEADER);
      expect(text).toContain(STRINGS.LOADOUT_AI_KEYCAPS);
      expect(text).toContain(STRINGS.LOADOUT_DIFFICULTY_NORMAL);

      const easy = findByText(
        dom.container,
        STRINGS.LOADOUT_DIFFICULTY_EASY,
      );
      expect(easy).not.toBeNull();
      easy!.click();
      expect(screen.getBotDifficulty()).toBe('easy');
      expect(onBotDifficultyChange).toHaveBeenCalledWith('easy');

      // P1 picks three weapons; the AI side is already ready.
      const p1Column = findAll(
        dom.container,
        (el) => el.getAttribute('data-player-column') === 'p1',
      )[0];
      const tiles = findAll(p1Column, (el) =>
        el.classList.contains('loadout-tile'),
      );
      expect(tiles.length).toBeGreaterThanOrEqual(3);
      for (let i = 0; i < 3; i++) {
        tiles[i].click();
      }
      expect(onBothReady).toHaveBeenCalledTimes(1);
    } finally {
      screen.hide();
      dom.restore();
    }
  });
});

describe('Training toolbar', () => {
  it('routes weapon/map/utility buttons, hotkeys and combo readout', () => {
    const dom = installFakeDom();
    const callbacks = {
      onWeapon: vi.fn(),
      onMap: vi.fn(),
      onFullUlt: vi.fn(),
      onDummyMode: vi.fn(),
      onReset: vi.fn(),
    };
    const toolbar = new TrainingToolbar(
      dom.container as unknown as HTMLElement,
      callbacks,
    );
    try {
      expect(toolbar.visible).toBe(false);
      toolbar.show();
      expect(toolbar.visible).toBe(true);
      expect(dom.container.text()).toContain(STRINGS.TRAINING_FULL_ULT);

      findByText(dom.container, STRINGS.TRAINING_FULL_ULT)!.click();
      expect(callbacks.onFullUlt).toHaveBeenCalledTimes(1);
      findByText(dom.container, STRINGS.TRAINING_RESET)!.click();
      expect(callbacks.onReset).toHaveBeenCalledTimes(1);

      const dummyBtn = findAll(
        dom.container,
        (el) => el.getAttribute('data-training-action') === 'dummy',
      )[0];
      expect(dummyBtn).toBeDefined();
      dummyBtn.click();
      expect(callbacks.onDummyMode).toHaveBeenCalledWith('evade');
      dummyBtn.click();
      expect(callbacks.onDummyMode).toHaveBeenCalledWith('spar');
      dummyBtn.click();
      expect(callbacks.onDummyMode).toHaveBeenCalledWith('stand');

      const weaponBtn = findAll(
        dom.container,
        (el) => el.getAttribute('data-training-weapon') === 'knight_sword',
      )[0];
      expect(weaponBtn).toBeDefined();
      weaponBtn.click();
      expect(callbacks.onWeapon).toHaveBeenCalledWith('knight_sword');

      const mapBtn = findAll(
        dom.container,
        (el) => el.getAttribute('data-training-map') === 'magma_foundry',
      )[0];
      expect(mapBtn).toBeDefined();
      mapBtn.click();
      expect(callbacks.onMap).toHaveBeenCalledWith('magma_foundry');

      dom.window.dispatch('keydown', { code: 'F6', repeat: false });
      dom.window.dispatch('keydown', { code: 'F7', repeat: false });
      dom.window.dispatch('keydown', { code: 'F8', repeat: false });
      expect(callbacks.onFullUlt).toHaveBeenCalledTimes(2);
      expect(callbacks.onReset).toHaveBeenCalledTimes(2);
      expect(callbacks.onDummyMode).toHaveBeenCalledTimes(4);

      toolbar.updateCombo(4, 57);
      expect(
        findAll(
          dom.container,
          (el) => el.getAttribute('data-training-combo') === 'true',
        )[0].text(),
      ).toContain('4');
      expect(
        findAll(
          dom.container,
          (el) => el.getAttribute('data-training-damage') === 'true',
        )[0].text(),
      ).toContain('57');

      toolbar.hide();
      expect(toolbar.visible).toBe(false);
    } finally {
      toolbar.destroy();
      dom.restore();
    }
  });
});
