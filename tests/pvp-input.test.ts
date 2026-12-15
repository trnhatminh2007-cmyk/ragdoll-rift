import { describe, expect, it } from 'vitest';
import {
  FIXED_DT_SEC,
  POSITION_ITERATIONS,
  VELOCITY_ITERATIONS,
} from '../src/config/constants';
import { createEmptyInputState, InputManager } from '../src/core/InputManager';
import { DEFAULT_KEY_BINDINGS } from '../src/config/settings';
import { PhysicsWorld } from '../src/core/PhysicsWorld';

interface FakeWindowHarness {
  dispatch(type: string, event: Record<string, unknown>): void;
  restore(): void;
}

function installFakeWindow(): FakeWindowHarness {
  const listeners = new Map<string, Set<(e: unknown) => void>>();
  const originalWindow = globalThis.window;
  (globalThis as unknown as { window: unknown }).window = {
    innerWidth: 1280,
    innerHeight: 720,
    addEventListener: (type: string, fn: (e: unknown) => void) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)?.add(fn);
    },
    removeEventListener: (type: string, fn: (e: unknown) => void) => {
      listeners.get(type)?.delete(fn);
    },
  };
  return {
    dispatch: (type: string, event: Record<string, unknown>) => {
      const normalized = { preventDefault: () => {}, ...event };
      for (const fn of listeners.get(type) ?? []) fn(normalized);
    },
    restore: () => {
      (globalThis as unknown as { window: unknown }).window = originalWindow;
    },
  };
}

function pollBoth(manager: InputManager) {
  const p1 = createEmptyInputState();
  const p2 = createEmptyInputState();
  manager.pollInput(p1);
  manager.pollSecondPlayerInput(p2);
  return { p1, p2 };
}

describe('InputManager: one keyboard, two symmetrical schemes', () => {
  it('maps P1 to A/D, W, F, G, H and Q/E with no mouse needed', () => {
    const harness = installFakeWindow();
    const manager = new InputManager();
    try {
      manager.setTwoPlayerEnabled(true);
      harness.dispatch('keydown', { code: 'KeyA', repeat: false });
      let out = pollBoth(manager);
      expect(out.p1.moveX).toBe(-1);
      expect(out.p1.autoAim).toBe(true);
      harness.dispatch('keyup', { code: 'KeyA' });

      harness.dispatch('keydown', { code: 'KeyD', repeat: false });
      harness.dispatch('keydown', { code: 'KeyW', repeat: false });
      harness.dispatch('keydown', { code: 'KeyF', repeat: false });
      harness.dispatch('keydown', { code: 'KeyG', repeat: false });
      harness.dispatch('keydown', { code: 'KeyH', repeat: false });
      harness.dispatch('keydown', { code: 'KeyQ', repeat: false });
      out = pollBoth(manager);
      expect(out.p1.moveX).toBe(1);
      expect(out.p1.jumpPressed).toBe(true);
      expect(out.p1.swingTriggered).toBe(true);
      expect(out.p1.skillTriggered).toBe(true);
      expect(out.p1.ultimateTriggered).toBe(true);
      expect(out.p1.weaponCycle).toBe(-1);
      expect(out.p2.ultimateTriggered).toBe(false);

      out = pollBoth(manager);
      expect(out.p1.jumpPressed).toBe(false);
      expect(out.p1.swingTriggered).toBe(false);
      expect(out.p1.skillTriggered).toBe(false);
      expect(out.p1.ultimateTriggered).toBe(false);
      expect(out.p1.weaponCycle).toBe(0);
    } finally {
      manager.destroy();
      harness.restore();
    }
  });

  it('maps P2 to the arrow cluster + numeric keypad without leaking into P1', () => {
    const harness = installFakeWindow();
    const manager = new InputManager();
    try {
      manager.setTwoPlayerEnabled(true);
      harness.dispatch('keydown', { code: 'ArrowLeft', repeat: false });
      harness.dispatch('keydown', { code: 'ArrowUp', repeat: false });
      harness.dispatch('keydown', { code: 'Numpad1', repeat: false });
      harness.dispatch('keydown', { code: 'Numpad2', repeat: false });
      harness.dispatch('keydown', { code: 'Numpad3', repeat: false });
      harness.dispatch('keydown', { code: 'Numpad6', repeat: false });

      let out = pollBoth(manager);
      expect(out.p2.moveX).toBe(-1);
      expect(out.p2.jumpPressed).toBe(true);
      expect(out.p2.swingTriggered).toBe(true);
      expect(out.p2.skillTriggered).toBe(true);
      expect(out.p2.ultimateTriggered).toBe(true);
      expect(out.p2.weaponCycle).toBe(1);
      expect(out.p2.autoAim).toBe(true);

      expect(out.p1.moveX).toBe(0);
      expect(out.p1.jumpPressed).toBe(false);
      expect(out.p1.swingTriggered).toBe(false);
      expect(out.p1.skillTriggered).toBe(false);
      expect(out.p1.ultimateTriggered).toBe(false);
      expect(out.p1.weaponCycle).toBe(0);

      out = pollBoth(manager);
      expect(out.p2.ultimateTriggered).toBe(false);
    } finally {
      manager.destroy();
      harness.restore();
    }
  });

  it('reads Numpad codes regardless of NumLock and prevents the browser default', () => {
    const harness = installFakeWindow();
    const manager = new InputManager();
    try {
      manager.setTwoPlayerEnabled(true);
      const prevented: string[] = [];
      const press = (code: string): void => {
        harness.dispatch('keydown', {
          code,
          repeat: false,
          preventDefault: () => prevented.push(code),
        });
      };
      // NumLock-off reports the same physical keys, only e.key changes; the
      // manager only ever looks at e.code.
      press('Numpad1');
      press('Numpad2');
      press('Numpad3');
      press('Numpad4');
      press('Numpad6');

      const out = pollBoth(manager);
      expect(out.p2.swingTriggered).toBe(true);
      expect(out.p2.skillTriggered).toBe(true);
      expect(out.p2.ultimateTriggered).toBe(true);
      // Numpad6 is pressed last, so it wins the single-frame weapon cycle.
      expect(out.p2.weaponCycle).toBe(1);
      expect(prevented).toEqual([
        'Numpad1',
        'Numpad2',
        'Numpad3',
        'Numpad4',
        'Numpad6',
      ]);
    } finally {
      manager.destroy();
      harness.restore();
    }
  });

  it('accepts NumpadEnter as a P2 attack alias on the default Numpad layout', () => {
    const harness = installFakeWindow();
    const manager = new InputManager();
    try {
      manager.setTwoPlayerEnabled(true);
      harness.dispatch('keydown', { code: 'NumpadEnter', repeat: false });
      let out = pollBoth(manager);
      expect(out.p2.swingTriggered).toBe(true);
      expect(out.p1.swingTriggered).toBe(false);

      out = pollBoth(manager);
      expect(out.p2.swingTriggered).toBe(false);
      expect(out.p1.swingTriggered).toBe(false);

      // Main Enter is free again on the Numpad preset, so it must not attack.
      harness.dispatch('keydown', { code: 'Enter', repeat: false });
      out = pollBoth(manager);
      expect(out.p2.swingTriggered).toBe(false);
      expect(out.p1.swingTriggered).toBe(false);
    } finally {
      manager.destroy();
      harness.restore();
    }
  });

  it('never double-fires when NumpadEnter is remapped to a P2 action', () => {
    const harness = installFakeWindow();
    const manager = new InputManager();
    try {
      manager.setTwoPlayerEnabled(true);
      manager.setKeyBindings({
        ...DEFAULT_KEY_BINDINGS,
        p2Skill: 'NumpadEnter',
      });
      harness.dispatch('keydown', { code: 'NumpadEnter', repeat: false });
      const out = pollBoth(manager);
      expect(out.p2.skillTriggered).toBe(true);
      expect(out.p2.swingTriggered).toBe(false);
      expect(out.p1.swingTriggered).toBe(false);
    } finally {
      manager.destroy();
      harness.restore();
    }
  });

  it('accepts Space as P1 attack and keeps ShiftLeft ignored while Numpad3 triggers P2 ultimate', () => {
    const harness = installFakeWindow();
    const manager = new InputManager();
    try {
      manager.setTwoPlayerEnabled(true);
      harness.dispatch('keydown', { code: 'Space', repeat: false });
      harness.dispatch('keydown', { code: 'ShiftLeft', repeat: false });
      harness.dispatch('keydown', { code: 'Numpad3', repeat: false });
      const out = pollBoth(manager);
      expect(out.p1.swingTriggered).toBe(true);
      expect(out.p1.skillTriggered).toBe(false);
      expect(out.p1.ultimateTriggered).toBe(false);
      expect(out.p2.skillTriggered).toBe(false);
      expect(out.p2.ultimateTriggered).toBe(true);
      expect(out.p2.swingTriggered).toBe(false);
    } finally {
      manager.destroy();
      harness.restore();
    }
  });

  it('keeps both fighters isolated across movement, skills, and ultimates', () => {
    const harness = installFakeWindow();
    const manager = new InputManager();
    try {
      manager.setTwoPlayerEnabled(true);
      harness.dispatch('keydown', { code: 'KeyW', repeat: false });
      harness.dispatch('keydown', { code: 'KeyH', repeat: false });
      let out = pollBoth(manager);
      expect(out.p1.jumpPressed).toBe(true);
      expect(out.p1.ultimateTriggered).toBe(true);
      expect(out.p2.jumpPressed).toBe(false);
      expect(out.p2.ultimateTriggered).toBe(false);

      harness.dispatch('keydown', { code: 'ArrowRight', repeat: false });
      harness.dispatch('keydown', { code: 'Numpad3', repeat: false });
      out = pollBoth(manager);
      expect(out.p1.moveX).toBe(0);
      expect(out.p1.ultimateTriggered).toBe(false);
      expect(out.p2.moveX).toBe(1);
      expect(out.p2.ultimateTriggered).toBe(true);
    } finally {
      manager.destroy();
      harness.restore();
    }
  });

  it('applies remapped P1 and P2 keys live and exposes active bindings', () => {
    const harness = installFakeWindow();
    const manager = new InputManager();
    try {
      manager.setTwoPlayerEnabled(true);
      const customBindings = {
        p1MoveLeft: 'KeyJ',
        p1MoveRight: 'KeyL',
        p1Jump: 'KeyI',
        p1Attack: 'KeyK',
        p1Skill: 'KeyU',
        p1Ultimate: 'KeyY',
        p1WeaponPrev: 'KeyZ',
        p1WeaponNext: 'KeyX',
        p2MoveLeft: 'ArrowLeft',
        p2MoveRight: 'ArrowRight',
        p2Jump: 'ArrowUp',
        p2Attack: 'Enter',
        p2Skill: 'Slash',
        p2Ultimate: 'Numpad0',
        p2WeaponPrev: 'Comma',
        p2WeaponNext: 'Period',
      };
      manager.setKeyBindings(customBindings);
      expect(manager.getKeyBindings()).toEqual(customBindings);

      harness.dispatch('keydown', { code: 'KeyJ', repeat: false });
      harness.dispatch('keydown', { code: 'KeyK', repeat: false });
      harness.dispatch('keydown', { code: 'KeyU', repeat: false });
      harness.dispatch('keydown', { code: 'KeyY', repeat: false });
      harness.dispatch('keydown', { code: 'Numpad0', repeat: false });
      const out = pollBoth(manager);
      expect(out.p1.moveX).toBe(-1);
      expect(out.p1.swingTriggered).toBe(true);
      expect(out.p1.skillTriggered).toBe(true);
      expect(out.p1.ultimateTriggered).toBe(true);
      expect(out.p2.ultimateTriggered).toBe(true);
    } finally {
      manager.destroy();
      harness.restore();
    }
  });

  it('falls back to Arrow keys for P1 in the solo sandbox harness', () => {
    const harness = installFakeWindow();
    const manager = new InputManager();
    try {
      manager.setTwoPlayerEnabled(false);
      harness.dispatch('keydown', { code: 'ArrowRight', repeat: false });
      harness.dispatch('keydown', { code: 'ArrowUp', repeat: false });
      const out = pollBoth(manager);
      expect(out.p1.moveX).toBe(1);
      expect(out.p1.jumpPressed).toBe(true);
    } finally {
      manager.destroy();
      harness.restore();
    }
  });

  it('does not shadow a P1 action remapped to ArrowUp with solo ArrowUp jump fallback', () => {
    const harness = installFakeWindow();
    const manager = new InputManager();
    try {
      manager.setTwoPlayerEnabled(false);
      manager.setKeyBindings({
        ...manager.getKeyBindings(),
        p1Skill: 'ArrowUp',
        p2Jump: 'KeyI',
      });
      harness.dispatch('keydown', { code: 'ArrowUp', repeat: false });
      const out = pollBoth(manager);
      expect(out.p1.skillTriggered).toBe(true);
      expect(out.p1.jumpPressed).toBe(false);
    } finally {
      manager.destroy();
      harness.restore();
    }
  });

  it('queues and clears touch ultimate triggers', () => {
    const manager = new InputManager();
    try {
      manager.queueTouchUltimate();
      let out = pollBoth(manager);
      expect(out.p1.ultimateTriggered).toBe(true);
      expect(out.p2.ultimateTriggered).toBe(false);
      out = pollBoth(manager);
      expect(out.p1.ultimateTriggered).toBe(false);
    } finally {
      manager.destroy();
    }
  });

  it('uses wobbly auto-aim in Local 2P and manual mouse aim in Online mode', () => {
    const harness = installFakeWindow();
    const manager = new InputManager();
    const world = new PhysicsWorld({ mode: 'duel' });
    try {
      // Local 2P keeps autoAim=true even when pointer moves.
      manager.setTwoPlayerEnabled(true);
      manager.setManualMouseAimEnabled(false);
      let polled = pollBoth(manager);
      expect(polled.p1.autoAim).toBe(true);

      // Step in Local 2P auto-aim: aim varies organically within moderate bounds around rival.
      const samples: number[] = [];
      for (let i = 0; i < 60; i++) {
        world.applyInput(polled.p1);
        world.applySecondPlayerInput(polled.p2);
        world.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
        if (i % 10 === 0) {
          samples.push(world.player.worldAimAngleRad);
        }
      }
      expect(world.player.manualAimActive).toBe(false);
      const minAim = Math.min(...samples);
      const maxAim = Math.max(...samples);
      expect(maxAim - minAim).toBeGreaterThan(0.05);
      expect(Math.max(Math.abs(minAim), Math.abs(maxAim))).toBeLessThanOrEqual(0.35);

      // Online mode enables manual mouse aim (autoAim=false) and left-click swing.
      manager.setManualMouseAimEnabled(true);
      harness.dispatch('pointerdown', {
        pointerType: 'mouse',
        pointerId: 1,
        button: 0,
        clientX: 10,
        clientY: 10,
      });
      polled = pollBoth(manager);
      expect(polled.p1.autoAim).toBe(false);
      expect(polled.p1.swingTriggered).toBe(true);

      // Aiming straight up/left behind P1 tracks manual direction instead of locking onto P2.
      polled.p1.pointerWorldX = world.player.bodies.torso.getPosition().x - 5;
      polled.p1.pointerWorldY = world.player.bodies.torso.getPosition().y + 5;
      world.applyInput(polled.p1);
      world.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      expect(world.player.manualAimActive).toBe(true);
      expect(Math.cos(world.player.worldAimAngleRad)).toBeLessThan(-0.4);
      expect(Math.sin(world.player.worldAimAngleRad)).toBeGreaterThan(0.4);

      // Remote Guest packet explicit aimAngleRad overrides pointer coords.
      polled.p2.autoAim = false;
      polled.p2.aimActive = true;
      polled.p2.aimAngleRad = -Math.PI * 0.5;
      world.applySecondPlayerInput(polled.p2);
      world.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      expect(world.player2!.manualAimActive).toBe(true);
      expect(world.player2!.worldAimAngleRad).toBeCloseTo(-Math.PI * 0.5, 3);
    } finally {
      manager.destroy();
      harness.restore();
    }
  });
});
