import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DRAFT_CARDS_OFFERED,
  DRAFT_TRIGGER_WAVES,
  MAX_REROLLS_PER_DRAFT,
} from '../src/config/constants';
import { UpgradeSystem, type UpgradeModifiers } from '../src/gameplay/UpgradeSystem';
import { WaveManager } from '../src/gameplay/WaveManager';
import type {
  BossInfoSnapshot,
  PositionSnapshot,
  WaveWorldPort,
} from '../src/gameplay/WaveTypes';
import { DraftModal, type DraftHitRect } from '../src/ui/DraftModal';

class MockWaveWorld implements WaveWorldPort {
  living = 0;
  playerDead = false;
  playerPos: PositionSnapshot = { x: 6, y: 2.6 };
  playerHpFraction = 1;

  spawnCalls = 0;
  barrelRespawns = 0;
  appliedModifiers: Array<Readonly<UpgradeModifiers>> = [];
  pickedCardCalls: Array<{ cardId: string; stackCount: number }> = [];

  spawnEnemy(): boolean {
    this.living += 1;
    this.spawnCalls += 1;
    return true;
  }

  getActiveEnemyCount(): number {
    return this.living;
  }

  getLivingEnemyCount(): number {
    return this.living;
  }

  isPlayerDead(): boolean {
    return this.playerDead;
  }

  getPlayerPosition(out: PositionSnapshot): boolean {
    out.x = this.playerPos.x;
    out.y = this.playerPos.y;
    return true;
  }

  getActiveBossInfo(_out: BossInfoSnapshot): boolean {
    return false;
  }

  healPlayerFraction(_fraction: number): number {
    return 0;
  }

  getPlayerHpFraction(): number {
    return this.playerHpFraction;
  }

  setStressImmortal(_enabled: boolean): void {
    // No-op for MockWaveWorld.
  }

  respawnBarrels(): void {
    this.barrelRespawns += 1;
  }

  triggerShockwave(): number {
    return 0;
  }

  applyUpgradeModifiers(modifiers: Readonly<UpgradeModifiers>): void {
    this.appliedModifiers.push(modifiers);
  }

  onUpgradeCardPicked(cardId: string, newStackCount: number): void {
    this.pickedCardCalls.push({ cardId, stackCount: newStackCount });
  }
}

interface FakeWindow {
  addEventListener: (type: string, listener: (event: unknown) => void) => void;
  removeEventListener: (type: string, listener: (event: unknown) => void) => void;
}

interface FakeKeyEvent {
  code: string;
  repeat: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  preventDefault: () => void;
}

function installFakeWindow(): {
  windowRef: FakeWindow;
  listeners: Map<string, (event: unknown) => void>;
} {
  const listeners = new Map<string, (event: unknown) => void>();
  const windowRef: FakeWindow = {
    addEventListener: (type, listener) => {
      listeners.set(type, listener);
    },
    removeEventListener: (type, listener) => {
      if (listeners.get(type) === listener) {
        listeners.delete(type);
      }
    },
  };
  (globalThis as unknown as { window?: FakeWindow }).window = windowRef;
  return { windowRef, listeners };
}

function removeFakeWindow(): void {
  delete (globalThis as unknown as { window?: FakeWindow }).window;
}

function makeKeyEvent(code: string): FakeKeyEvent {
  return {
    code,
    repeat: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    preventDefault: vi.fn(),
  };
}

function assertRectInsideViewport(rect: DraftHitRect, width: number, height: number): void {
  expect(Number.isFinite(rect.x)).toBe(true);
  expect(Number.isFinite(rect.y)).toBe(true);
  expect(rect.x).toBeGreaterThanOrEqual(0);
  expect(rect.y).toBeGreaterThanOrEqual(0);
  expect(rect.x + rect.width).toBeLessThanOrEqual(width);
  expect(rect.y + rect.height).toBeLessThanOrEqual(height);
  expect(rect.width).toBeGreaterThanOrEqual(48);
  expect(rect.height).toBeGreaterThanOrEqual(48);
}

function drainWaveToDraftOrEnd(wm: WaveManager, world: MockWaveWorld): void {
  for (let tick = 0; tick < 80; tick++) {
    wm.update(0.6, world);
    world.living = 0;
    if (wm.queuedCount === 0) {
      wm.update(0.016, world);
    }
    if (wm.runState !== 'playing') {
      return;
    }
  }
}

afterEach(() => {
  removeFakeWindow();
});

describe('Week 5 Draft Modal UI (M3)', () => {
  it('opens the draft after Waves 2/4/6/8, pauses spawns/supplies while drafting, and resumes after a pick', () => {
    const upgradeSystem = new UpgradeSystem({ rng: () => 0 });
    const world = new MockWaveWorld();
    const wm = new WaveManager({
      upgradeSystem,
      enableRoguelite: true,
      supplyIntervalRangeSec: [2.0, 2.0],
      rng: () => 0,
    });

    const draftedWaves: number[] = [];

    for (let wave = 1; wave <= 10; wave++) {
      expect(wm.currentWave).toBe(wave);
      expect(wm.runState).toBe('playing');

      drainWaveToDraftOrEnd(wm, world);

      if (wave === 10) {
        expect(wm.runState).toBe('victory');
        break;
      }

      expect(wm.runState).toBe('wave_clear');
      wm.update(1.6, world);

      if (DRAFT_TRIGGER_WAVES.includes(wave)) {
        draftedWaves.push(wave);
        expect(wm.runState).toBe('drafting');
        expect(upgradeSystem.isDraftOpen()).toBe(true);
        expect(upgradeSystem.getOfferedCards()).toHaveLength(DRAFT_CARDS_OFFERED);

        // While drafting, update() must not spawn, drop supplies, or advance the wave.
        const spawnCallsBefore = world.spawnCalls;
        const waveBefore = wm.currentWave;
        const queuedBefore = wm.queuedCount;
        wm.update(5.0, world);
        expect(wm.runState).toBe('drafting');
        expect(wm.currentWave).toBe(waveBefore);
        expect(wm.queuedCount).toBe(queuedBefore);
        expect(world.spawnCalls).toBe(spawnCallsBefore);
        expect(wm.supplyEventCount).toBe(0);

        const picked = wm.confirmDraftPick(0, world);
        expect(picked).not.toBeNull();
        expect(wm.runState).toBe('playing');
        expect(wm.currentWave).toBe(wave + 1);
        expect(world.appliedModifiers).toHaveLength(draftedWaves.length);
        expect(world.pickedCardCalls).toHaveLength(draftedWaves.length);

        if (draftedWaves.length === 1) {
          // rng = 0 always offers giant_weapon in slot 0 -> 1 stack = +45% weapon scale.
          expect(picked).toBe('giant_weapon');
          expect(world.appliedModifiers[0].weaponScaleMult).toBeCloseTo(1.45, 6);
        }
      } else {
        expect(wm.runState).toBe('playing');
        expect(wm.currentWave).toBe(wave + 1);
      }
    }

    expect(draftedWaves).toEqual([...DRAFT_TRIGGER_WAVES]);
  });

  it('caps reroll at MAX_REROLLS_PER_DRAFT = 1 and re-shows fresh cards without touching picks', () => {
    const upgradeSystem = new UpgradeSystem({ rng: () => 0 });
    const initialOffer = [...upgradeSystem.openDraft()];
    expect(initialOffer).toHaveLength(DRAFT_CARDS_OFFERED);

    const onReroll = vi.fn(() => {
      upgradeSystem.requestReroll(() => undefined);
    });
    const onPick = vi.fn();
    const modal = new DraftModal({ onPick, onReroll });

    modal.show(initialOffer, (id) => upgradeSystem.getStackCount(id), upgradeSystem.getRerollsRemaining());
    expect(upgradeSystem.getRerollsRemaining()).toBe(MAX_REROLLS_PER_DRAFT);
    expect(modal.triggerReroll()).toBe(true);
    expect(onReroll).toHaveBeenCalledTimes(1);
    expect(upgradeSystem.getRerollsRemaining()).toBe(0);

    const rerolledOffer = [...upgradeSystem.getOfferedCards()];
    expect(rerolledOffer).toHaveLength(DRAFT_CARDS_OFFERED);
    for (const cardId of rerolledOffer) {
      expect(initialOffer).not.toContain(cardId);
    }

    // main.ts re-shows the modal after a granted reroll with the remaining count.
    modal.show(rerolledOffer, (id) => upgradeSystem.getStackCount(id), upgradeSystem.getRerollsRemaining());
    expect(modal.triggerReroll()).toBe(false);
    expect(onReroll).toHaveBeenCalledTimes(1);

    expect(modal.triggerPick(1)).toBe(true);
    expect(onPick).toHaveBeenCalledWith(1);
    expect(upgradeSystem.pickCard(1)).toBe(rerolledOffer[1]);

    modal.destroy();
  });

  it('rejects invalid picks while hidden or out of range, and blocks HUD hit-tests whenever visible', () => {
    const onPick = vi.fn();
    const modal = new DraftModal({ onPick });
    const offer = new UpgradeSystem({ rng: () => 0 }).openDraft();

    expect(modal.visible).toBe(false);
    expect(modal.hitTest(10, 10)).toBe(false);
    expect(modal.triggerPick(0)).toBe(false);

    modal.show(offer, () => 0, 1);
    expect(modal.visible).toBe(true);
    expect(modal.hitTest(0, 0)).toBe(true);
    expect(modal.hitTest(1279, 719)).toBe(true);

    expect(modal.triggerPick(-1)).toBe(false);
    expect(modal.triggerPick(DRAFT_CARDS_OFFERED)).toBe(false);
    expect(modal.triggerPick(0.5)).toBe(false);
    expect(onPick).not.toHaveBeenCalled();

    expect(modal.triggerPick(2)).toBe(true);
    expect(onPick).toHaveBeenCalledWith(2);

    modal.hide();
    expect(modal.visible).toBe(false);
    expect(modal.hitTest(640, 360)).toBe(false);
    expect(modal.triggerPick(0)).toBe(false);
    expect(modal.triggerReroll()).toBe(false);

    modal.destroy();
    expect(modal.triggerPick(0)).toBe(false);
  });

  it('handles keyboard 1/2/3, arrow navigation, Enter, and preventDefault only while visible', () => {
    const { listeners } = installFakeWindow();
    const onPick = vi.fn();
    const modal = new DraftModal({ onPick });
    const offer = new UpgradeSystem({ rng: () => 0 }).openDraft();

    modal.show(offer, () => 0, 1);
    const handleKeyDown = listeners.get('keydown');
    expect(handleKeyDown).toBeTypeOf('function');
    const dispatch = (event: FakeKeyEvent): void => handleKeyDown?.(event);

    const digit2 = makeKeyEvent('Digit2');
    dispatch(digit2);
    expect(onPick).toHaveBeenCalledWith(1);
    expect(digit2.preventDefault).toHaveBeenCalledTimes(1);

    // Arrow navigation focuses the first cardinal slot, Enter confirms it.
    const arrowRight = makeKeyEvent('ArrowRight');
    dispatch(arrowRight);
    expect(arrowRight.preventDefault).toHaveBeenCalledTimes(1);
    const enter = makeKeyEvent('Enter');
    dispatch(enter);
    expect(onPick).toHaveBeenCalledWith(0);
    expect(enter.preventDefault).toHaveBeenCalledTimes(1);

    // Out-of-range digit does nothing beyond this draft's 3 cards.
    modal.show(offer.slice(0, 2), () => 0, 1);
    const digit3 = makeKeyEvent('Digit3');
    dispatch(digit3);
    expect(digit3.preventDefault).not.toHaveBeenCalled();
    expect(onPick).toHaveBeenCalledTimes(2);

    // Hidden modal ignores keyboard input entirely.
    modal.hide();
    const hiddenDigit1 = makeKeyEvent('Digit1');
    dispatch(hiddenDigit1);
    expect(hiddenDigit1.preventDefault).not.toHaveBeenCalled();
    expect(onPick).toHaveBeenCalledTimes(2);

    // Modified key combos are ignored.
    modal.show(offer, () => 0, 1);
    const ctrlDigit1 = { ...makeKeyEvent('Digit1'), ctrlKey: true };
    dispatch(ctrlDigit1);
    expect(ctrlDigit1.preventDefault).not.toHaveBeenCalled();
    expect(onPick).toHaveBeenCalledTimes(2);

    modal.destroy();
    expect(listeners.has('keydown')).toBe(false);
  });

  it('accepts top-row and numpad 3 when three cards are offered', () => {
    const { listeners } = installFakeWindow();
    const onPick = vi.fn();
    const modal = new DraftModal({ onPick });
    const offer = new UpgradeSystem({ rng: () => 0 }).openDraft();
    modal.show(offer, () => 0, 1);

    const handleKeyDown = listeners.get('keydown');
    expect(handleKeyDown).toBeTypeOf('function');

    const digit3 = makeKeyEvent('Digit3');
    handleKeyDown?.(digit3);
    expect(onPick).toHaveBeenCalledWith(2);
    expect(digit3.preventDefault).toHaveBeenCalledTimes(1);

    const numpad3 = makeKeyEvent('Numpad3');
    handleKeyDown?.(numpad3);
    expect(onPick).toHaveBeenCalledTimes(2);
    expect(numpad3.preventDefault).toHaveBeenCalledTimes(1);

    modal.destroy();
  });

  it('lays out three non-overlapping card targets plus a 48px reroll target at 1280x720', () => {
    const modal = new DraftModal();
    const offer = new UpgradeSystem({ rng: () => 0 }).openDraft();
    modal.show(offer, () => 0, 1);
    modal.layout(1280, 720);

    const rects = modal.getCardHitRects();
    const reroll = modal.getRerollHitRect();
    expect(rects).toHaveLength(3);

    for (const rect of rects) {
      assertRectInsideViewport(rect, 1280, 720);
      expect(rect.width).toBeGreaterThanOrEqual(240);
      expect(rect.width).toBeLessThanOrEqual(270);
      expect(rect.height).toBeGreaterThanOrEqual(240);
      expect(rect.height).toBeLessThanOrEqual(300);
    }

    // Equal cards in a centered row with a 20px horizontal gap and no overlap.
    expect(rects[1].x - rects[0].x).toBeCloseTo(rects[0].width + 20, 6);
    expect(rects[2].x - rects[1].x).toBeCloseTo(rects[1].width + 20, 6);
    expect(rects[0].y).toBeCloseTo(rects[1].y, 6);
    expect(rects[1].y).toBeCloseTo(rects[2].y, 6);
    expect(rects[0].x + rects[2].x + rects[2].width).toBeCloseTo(1280, 6);

    assertRectInsideViewport(reroll, 1280, 720);
    expect(reroll.width).toBeCloseTo(220, 6);
    expect(reroll.height).toBeCloseTo(48, 6);
    expect(reroll.x + reroll.width * 0.5).toBeCloseTo(640, 6);
    // Touch spacing between the card row and the reroll button is at least 12px.
    expect(reroll.y - (rects[0].y + rects[0].height)).toBeGreaterThanOrEqual(12);

    modal.destroy();
  });

  it('stacks card targets vertically with >= 12px touch spacing at 390x844 mobile', () => {
    const modal = new DraftModal();
    const offer = new UpgradeSystem({ rng: () => 0 }).openDraft();
    modal.show(offer, () => 0, 1);
    modal.layout(390, 844);

    const rects = modal.getCardHitRects();
    const reroll = modal.getRerollHitRect();
    expect(rects).toHaveLength(3);

    for (const rect of rects) {
      assertRectInsideViewport(rect, 390, 844);
      expect(rect.x).toBeCloseTo(16, 6);
      expect(rect.width).toBeCloseTo(358, 6);
      expect(rect.height).toBeGreaterThanOrEqual(108);
      expect(rect.height).toBeLessThanOrEqual(148);
    }

    expect(rects[1].y - rects[0].y).toBeCloseTo(rects[0].height + 12, 6);
    expect(rects[2].y - rects[1].y).toBeCloseTo(rects[1].height + 12, 6);

    assertRectInsideViewport(reroll, 390, 844);
    expect(reroll.width).toBeCloseTo(240, 6);
    expect(reroll.height).toBeCloseTo(48, 6);
    expect(reroll.x + reroll.width * 0.5).toBeCloseTo(195, 6);
    expect(reroll.y - (rects[2].y + rects[2].height)).toBeGreaterThanOrEqual(12);

    modal.destroy();
  });
});
