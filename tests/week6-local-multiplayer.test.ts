import { describe, expect, it } from 'vitest';
import {
  AIM_ASSIST_MAX_RAD,
  FIXED_DT_SEC,
  PLAYER_MAX_HP,
  PLAYER_SPAWN_X_M,
  PLAYER2_COOP_SPAWN_X_M,
  PLAYER2_VERSUS_SPAWN_X_M,
  POSITION_ITERATIONS,
  VELOCITY_ITERATIONS,
} from '../src/config/constants';
import { createEmptyInputState, InputManager } from '../src/core/InputManager';
import { applyAimAssist, PhysicsWorld } from '../src/core/PhysicsWorld';
import { DuelManager } from '../src/gameplay/DuelManager';
import {
  getAvailablePlayModes,
  parsePlayModeParam,
} from '../src/ui/ModeSelect';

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
      if (!listeners.has(type)) {
        listeners.set(type, new Set());
      }
      listeners.get(type)?.add(fn);
    },
    removeEventListener: (type: string, fn: (e: unknown) => void) => {
      listeners.get(type)?.delete(fn);
    },
  };
  return {
    dispatch: (type: string, event: Record<string, unknown>) => {
      const normalized = { preventDefault: () => {}, ...event };
      for (const fn of listeners.get(type) ?? []) {
        fn(normalized);
      }
    },
    restore: () => {
      (globalThis as unknown as { window: unknown }).window = originalWindow;
    },
  };
}

describe('Week 6 local multiplayer: InputManager P1/P2 split', () => {
  it('routes Arrow keys and Enter to P2 only while 2P mode is enabled', () => {
    const harness = installFakeWindow();
    const inputManager = new InputManager();
    const p1 = createEmptyInputState();
    const p2 = createEmptyInputState();

    try {
      inputManager.setTwoPlayerEnabled(true);

      harness.dispatch('keydown', { code: 'ArrowRight', repeat: false });
      harness.dispatch('keydown', { code: 'ArrowUp', repeat: false });
      harness.dispatch('keydown', { code: 'Enter', repeat: false });

      inputManager.pollInput(p1);
      inputManager.pollSecondPlayerInput(p2);

      expect(p2.moveX).toBe(1);
      expect(p2.jumpPressed).toBe(true);
      expect(p2.swingTriggered).toBe(true);
      expect(p2.autoAim).toBe(true);
      // Arrows must not leak into P1 once 2P is on.
      expect(p1.moveX).toBe(0);
      expect(p1.jumpPressed).toBe(false);
      expect(p1.swingTriggered).toBe(false);

      // One-shot P2 actions are consumed.
      const p2SecondPoll = createEmptyInputState();
      inputManager.pollSecondPlayerInput(p2SecondPoll);
      expect(p2SecondPoll.jumpPressed).toBe(false);
      expect(p2SecondPoll.swingTriggered).toBe(false);

      harness.dispatch('keyup', { code: 'ArrowRight' });
      harness.dispatch('keydown', { code: 'KeyA', repeat: false });

      const p1AfterMove = createEmptyInputState();
      const p2AfterMove = createEmptyInputState();
      inputManager.pollInput(p1AfterMove);
      inputManager.pollSecondPlayerInput(p2AfterMove);
      expect(p1AfterMove.moveX).toBe(-1);
      expect(p2AfterMove.moveX).toBe(0);
    } finally {
      inputManager.destroy();
      harness.restore();
    }
  });

  it('keeps Arrow keys on P1 when 2P mode is off', () => {
    const harness = installFakeWindow();
    const inputManager = new InputManager();
    const p1 = createEmptyInputState();

    try {
      inputManager.setTwoPlayerEnabled(false);
      harness.dispatch('keydown', { code: 'ArrowLeft', repeat: false });
      inputManager.pollInput(p1);
      expect(p1.moveX).toBe(-1);
    } finally {
      inputManager.destroy();
      harness.restore();
    }
  });

  it('auto-aims both duelists in PvP and lets Tab hand the mouse to P1', () => {
    const harness = installFakeWindow();
    const inputManager = new InputManager();

    try {
      inputManager.setTwoPlayerEnabled(true, true);
      harness.dispatch('pointermove', {
        pointerId: 1,
        pointerType: 'mouse',
        clientX: 300,
        clientY: 200,
      });
      harness.dispatch('pointerdown', {
        pointerId: 1,
        pointerType: 'mouse',
        clientX: 300,
        clientY: 200,
        button: 0,
      });

      const p1Before = createEmptyInputState();
      const p2Before = createEmptyInputState();
      inputManager.pollInput(p1Before);
      inputManager.pollSecondPlayerInput(p2Before);
      expect(p1Before.autoAim).toBe(true);
      expect(p1Before.aimActive).toBe(false);
      expect(p2Before.autoAim).toBe(true);
      expect(p2Before.aimActive).toBe(false);

      harness.dispatch('keydown', { code: 'Tab', repeat: false });

      const p1 = createEmptyInputState();
      const p2 = createEmptyInputState();
      inputManager.pollInput(p1);
      inputManager.pollSecondPlayerInput(p2);
      expect(p1.autoAim).toBe(false);
      expect(p1.aimActive).toBe(true);
      expect(p2.autoAim).toBe(true);
      expect(p2.aimActive).toBe(false);

      // Tab again returns both fighters to auto-aim.
      harness.dispatch('keydown', { code: 'Tab', repeat: false });
      const p1Back = createEmptyInputState();
      const p2Back = createEmptyInputState();
      inputManager.pollInput(p1Back);
      inputManager.pollSecondPlayerInput(p2Back);
      expect(p1Back.autoAim).toBe(true);
      expect(p1Back.aimActive).toBe(false);
      expect(p2Back.autoAim).toBe(true);
    } finally {
      inputManager.destroy();
      harness.restore();
    }
  });
});

describe('Week 6 local multiplayer: mode availability', () => {
  it('hides both local 2P modes on touch-only devices', () => {
    expect(getAvailablePlayModes(true)).toEqual(['1p']);
    expect(getAvailablePlayModes(false)).toEqual(['1p', 'versus', 'coop']);
  });

  it('reads the ?play= override used by tests and deep links', () => {
    expect(parsePlayModeParam('?play=1p')).toBe('1p');
    expect(parsePlayModeParam('play=versus')).toBe('versus');
    expect(parsePlayModeParam('?play=coop')).toBe('coop');
    expect(parsePlayModeParam('?play=CO-OP')).toBe('coop');
    expect(parsePlayModeParam('?play=unknown')).toBeNull();
    expect(parsePlayModeParam('')).toBeNull();
  });
});

function stepIdle(
  physics: PhysicsWorld,
  steps: number,
  p2MoveX: number,
): void {
  const p1Input = createEmptyInputState();
  const p2Input = createEmptyInputState();
  p2Input.moveX = p2MoveX;
  p2Input.autoAim = true;
  for (let i = 0; i < steps; i++) {
    physics.applyInput(p1Input);
    physics.applySecondPlayerInput(p2Input);
    physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
  }
}

describe('Week 6 local multiplayer: PhysicsWorld', () => {
  it('spawns P2 on the versus mark and keeps it out of the sandbox dummy list', () => {
    const physics = new PhysicsWorld({
      mode: 'combat',
      localMultiplayer: 'versus',
    });
    expect(physics.players).toHaveLength(2);
    expect(physics.player2).not.toBeNull();
    expect(physics.dummies).toHaveLength(0);
    const p2X = physics.player2?.bodies.torso.getPosition().x ?? 0;
    expect(p2X).toBeCloseTo(PLAYER2_VERSUS_SPAWN_X_M, 1);
    expect(physics.player.bodies.torso.getPosition().x).toBeCloseTo(
      PLAYER_SPAWN_X_M,
      1,
    );
  });

  it('uses the closer co-op spawn and drives P2 with its own input buffer', () => {
    const coop = new PhysicsWorld({
      mode: 'combat',
      localMultiplayer: 'coop',
    });
    expect(coop.player2).not.toBeNull();
    expect(coop.player2?.bodies.torso.getPosition().x ?? 0).toBeCloseTo(
      PLAYER2_COOP_SPAWN_X_M,
      1,
    );

    // Versus spawns far enough apart that a second of P2 walking cannot shove
    // P1, so this isolates the per-player input buffers.
    const physics = new PhysicsWorld({
      mode: 'combat',
      localMultiplayer: 'versus',
    });
    const p2 = physics.player2;
    expect(p2).not.toBeNull();
    if (p2 === null) {
      return;
    }
    const p1StartX = physics.player.bodies.torso.getPosition().x;
    const p2StartX = p2.bodies.torso.getPosition().x;

    stepIdle(physics, 60, -1);

    const p2EndX = p2.bodies.torso.getPosition().x;
    const p1EndX = physics.player.bodies.torso.getPosition().x;
    expect(p2EndX).toBeLessThan(p2StartX - 1.0);
    // P1 input stays idle: it must not inherit P2's movement.
    expect(p1EndX).toBeGreaterThan(p1StartX - 0.35);
  });

  it('lets the duelists damage each other only through the player damage route', () => {
    const physics = new PhysicsWorld({
      mode: 'combat',
      localMultiplayer: 'versus',
    });
    const p2 = physics.player2;
    expect(p2).not.toBeNull();
    if (p2 === null) {
      return;
    }
    p2.invulnTimerSec = 0;
    physics.damagePlayerById(p2.fighterId, 10, 0, 0);
    expect(p2.hp).toBe(PLAYER_MAX_HP - 10);
    expect(physics.player.hp).toBe(PLAYER_MAX_HP);
  });

  it('detects a team wipe only when every local player is down', () => {
    const physics = new PhysicsWorld({ mode: 'combat', localMultiplayer: 'coop' });
    const p2 = physics.player2;
    expect(p2).not.toBeNull();
    if (p2 === null) {
      return;
    }
    physics.damagePlayerById(physics.player.fighterId, 999, 0, 0);
    expect(physics.player.dead).toBe(true);
    expect(physics.isAnyPlayerDead()).toBe(true);
    expect(physics.isPlayerDead()).toBe(false);

    physics.damagePlayerById(p2.fighterId, 999, 0, 0);
    expect(physics.isPlayerDead()).toBe(true);
  });

  it('revives downed co-op teammates at a fraction of max HP', () => {
    const physics = new PhysicsWorld({ mode: 'combat', localMultiplayer: 'coop' });
    const p2 = physics.player2;
    expect(p2).not.toBeNull();
    if (p2 === null) {
      return;
    }
    physics.damagePlayerById(p2.fighterId, 999, 0, 0);
    expect(p2.dead).toBe(true);

    physics.reviveDownedPlayers(0.5);
    expect(p2.dead).toBe(false);
    expect(p2.hp).toBe(Math.round(PLAYER_MAX_HP * 0.5));
    expect(p2.invulnTimerSec).toBeGreaterThan(0);
  });

  it('opens a swing contact window so a blade already inside a mob still lands', () => {
    const physics = new PhysicsWorld({ mode: 'combat', dummyCount: 0 });
    const swing = createEmptyInputState();
    swing.swingTriggered = true;
    physics.applyInput(swing);
    physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
    expect(physics.player.swingContactTimerSec).toBeGreaterThan(0);

    const idle = createEmptyInputState();
    for (let i = 0; i < 40; i++) {
      physics.applyInput(idle);
      physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
    }
    expect(physics.player.swingContactTimerSec).toBe(0);
  });

  it('snaps touch drag-aim onto a target inside the 12 degree assist cone', () => {
    const target = Math.PI / 2;
    const inside = target - AIM_ASSIST_MAX_RAD * 0.5;
    expect(applyAimAssist(inside, target, AIM_ASSIST_MAX_RAD)).toBeCloseTo(
      target,
      6,
    );

    const outside = target - AIM_ASSIST_MAX_RAD * 2;
    expect(applyAimAssist(outside, target, AIM_ASSIST_MAX_RAD)).toBeCloseTo(
      outside,
      6,
    );

    // The cone must work across the -pi/pi seam.
    const seamTarget = Math.PI - 0.05;
    const seamAim = -Math.PI + 0.02;
    expect(applyAimAssist(seamAim, seamTarget, AIM_ASSIST_MAX_RAD)).toBeCloseTo(
      seamTarget,
      6,
    );
  });

  it('deals damage when a swing starts with the blade already resting on an enemy', () => {
    const physics = new PhysicsWorld({ mode: 'combat', dummyCount: 0 });
    const playerPos = physics.player.bodies.torso.getPosition();
    const enemy = physics.spawnEnemyFighter(
      'mummy',
      playerPos.x + 0.95,
      playerPos.y - 0.2,
    );
    expect(enemy).not.toBeNull();
    if (enemy === null) {
      return;
    }
    enemy.attackCooldownSec = 10;

    const idle = createEmptyInputState();
    // Let the sword settle onto the enemy so no fresh begin-contact fires.
    for (let i = 0; i < 10; i++) {
      physics.applyInput(idle);
      physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
    }
    const hpBefore = enemy.hp;

    const swing = createEmptyInputState();
    swing.swingTriggered = true;
    physics.applyInput(swing);
    for (let i = 0; i < 12; i++) {
      if (i > 0) {
        physics.applyInput(idle);
      }
      physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
    }

    expect(enemy.hp).toBeLessThan(hpBefore);
  });

  it('resets both duelists to full HP and their own spawn marks', () => {
    const physics = new PhysicsWorld({
      mode: 'combat',
      localMultiplayer: 'versus',
    });
    const p2 = physics.player2;
    expect(p2).not.toBeNull();
    if (p2 === null) {
      return;
    }
    stepIdle(physics, 40, 1);
    physics.damagePlayerById(physics.player.fighterId, 30, 0, 0);

    physics.resetPlayersForDuel();

    expect(physics.player.hp).toBe(PLAYER_MAX_HP);
    expect(p2.hp).toBe(PLAYER_MAX_HP);
    expect(physics.player.dead).toBe(false);
    expect(p2.dead).toBe(false);
    expect(physics.player.bodies.torso.getPosition().x).toBeCloseTo(
      PLAYER_SPAWN_X_M,
      1,
    );
    expect(p2.bodies.torso.getPosition().x).toBeCloseTo(
      PLAYER2_VERSUS_SPAWN_X_M,
      1,
    );
  });
});

describe('Week 6 local multiplayer: DuelManager Best of 3', () => {
  it('awards a round on a knockout and starts the next round after the delay', () => {
    const duel = new DuelManager(2, 1.0);
    expect(duel.phase).toBe('fight');
    expect(duel.update(FIXED_DT_SEC, true, true)).toBeNull();

    const round = duel.update(FIXED_DT_SEC, true, false);
    expect(round).not.toBeNull();
    expect(round?.roundEnded).toBe(true);
    expect(round?.roundWinner).toBe(1);
    expect(duel.p1Wins).toBe(1);
    expect(duel.phase).toBe('round_end');

    let next: ReturnType<DuelManager['update']> = null;
    for (let i = 0; i < 70 && next === null; i++) {
      next = duel.update(FIXED_DT_SEC, true, true);
    }
    expect(next?.nextRoundStarted).toBe(true);
    expect(duel.phase).toBe('fight');
    expect(duel.roundNumber).toBe(2);
  });

  it('declares P2 the match winner after two round wins', () => {
    const duel = new DuelManager(2, 0.5);
    duel.update(FIXED_DT_SEC, false, true);
    for (let i = 0; i < 40; i++) {
      duel.update(FIXED_DT_SEC, true, true);
    }
    expect(duel.phase).toBe('fight');
    expect(duel.p2Wins).toBe(1);

    duel.update(FIXED_DT_SEC, false, true);
    expect(duel.p2Wins).toBe(2);
    expect(duel.matchWinner).toBe(2);

    let matchEnded = false;
    for (let i = 0; i < 40; i++) {
      const update = duel.update(FIXED_DT_SEC, true, true);
      if (update?.matchEnded === true) {
        matchEnded = true;
        break;
      }
    }
    expect(matchEnded).toBe(true);
    expect(duel.phase).toBe('match_over');
  });

  it('treats a double knockout as a draw with no score and a replay', () => {
    const duel = new DuelManager(2, 0.4);
    const draw = duel.update(FIXED_DT_SEC, false, false);
    expect(draw?.roundEnded).toBe(true);
    expect(draw?.roundWinner).toBe(0);
    expect(duel.p1Wins).toBe(0);
    expect(duel.p2Wins).toBe(0);

    for (let i = 0; i < 30; i++) {
      duel.update(FIXED_DT_SEC, true, true);
    }
    expect(duel.roundNumber).toBe(2);
    expect(duel.matchWinner).toBe(0);
  });

  it('reset() clears score for a fresh R restart', () => {
    const duel = new DuelManager(2, 0.2);
    duel.update(FIXED_DT_SEC, true, false);
    duel.reset();
    expect(duel.p1Wins).toBe(0);
    expect(duel.p2Wins).toBe(0);
    expect(duel.roundNumber).toBe(1);
    expect(duel.phase).toBe('fight');
    expect(duel.matchWinner).toBe(0);
  });
});
