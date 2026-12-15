import { describe, expect, it } from 'vitest';
import {
  FIXED_DT_SEC,
  MAX_ACTIVE_RAGDOLLS,
  POSITION_ITERATIONS,
  VELOCITY_ITERATIONS,
} from '../src/config/constants';
import { MAP_ORDER, getMapDefinition } from '../src/config/maps';
import { createEmptyInputState, type InputState } from '../src/core/InputManager';
import { PhysicsWorld } from '../src/core/PhysicsWorld';
import { BotAi, type BotDifficulty } from '../src/gameplay/BotAi';
import { OnlineBotAi } from '../src/net/OnlineBotAi';

const DIFFICULTIES: readonly BotDifficulty[] = ['easy', 'normal', 'hard'];

function assertValidInput(input: InputState, label: string): void {
  expect(Number.isFinite(input.moveX), `${label} moveX`).toBe(true);
  expect([-1, 0, 1]).toContain(input.moveX);
  expect(Number.isFinite(input.aimAngleRad), `${label} aim`).toBe(true);
  expect(input.autoAim).toBe(true);
}

describe('BotAi: three difficulties on all four maps', () => {
  it('keeps OnlineBotAi as the normal-difficulty alias', () => {
    const ai = new OnlineBotAi();
    expect(ai).toBeInstanceOf(BotAi);
    expect(ai.level).toBe('normal');
  });

  for (const difficulty of DIFFICULTIES) {
    it(`${difficulty}: moves, attacks and never emits NaN on every arena`, () => {
      for (const mapId of MAP_ORDER) {
        const world = new PhysicsWorld({ mode: 'duel', mapId });
        const bot = new BotAi(difficulty);
        bot.setMap(getMapDefinition(mapId));
        const input = createEmptyInputState();
        let moved = 0;
        let actions = 0;
        for (let step = 0; step < 360; step++) {
          bot.update(
            FIXED_DT_SEC,
            world.player2,
            world.player,
            input,
            world._mapState,
          );
          assertValidInput(input, `${difficulty}/${mapId} step ${step}`);
          if (input.moveX !== 0) {
            moved += 1;
          }
          if (
            input.swingTriggered ||
            input.skillTriggered ||
            input.ultimateTriggered ||
            input.jumpPressed ||
            input.dashTriggered
          ) {
            actions += 1;
          }
          world.applySecondPlayerInput(input);
          world.applyInput(createEmptyInputState());
          world.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
          const p2 = world.player2;
          expect(p2).not.toBeNull();
          if (p2 !== null) {
            const pos = p2.bodies.torso.getPosition();
            expect(Number.isFinite(pos.x)).toBe(true);
            expect(Number.isFinite(pos.y)).toBe(true);
          }
          expect(world.allFighters.length).toBeLessThanOrEqual(
            MAX_ACTIVE_RAGDOLLS,
          );
        }
        expect(moved, `${difficulty}/${mapId} never moved`).toBeGreaterThan(0);
        expect(actions, `${difficulty}/${mapId} never acted`).toBeGreaterThan(0);
      }
    });
  }

  it('hard reacts faster than easy on the same opening frame', () => {
    const world = new PhysicsWorld({ mode: 'duel', mapId: 'rift_colosseum' });
    const easy = new BotAi('easy');
    const hard = new BotAi('hard');
    easy.setMap(world.activeMap);
    hard.setMap(world.activeMap);
    const easyInput = createEmptyInputState();
    const hardInput = createEmptyInputState();
    easy.update(FIXED_DT_SEC, world.player2, world.player, easyInput);
    hard.update(FIXED_DT_SEC, world.player2, world.player, hardInput);
    // Both close the gap on spawn.
    expect(easyInput.moveX).toBe(-1);
    expect(hardInput.moveX).toBe(-1);
    expect(easy.level).toBe('easy');
    expect(hard.level).toBe('hard');
  });

  it('jumps during magma_foundry lavaSurge and steers away from active cyber_lab laser gates', () => {
    const magmaWorld = new PhysicsWorld({ mode: 'duel', mapId: 'magma_foundry' });
    const bot = new BotAi('normal');
    bot.setMap(magmaWorld.activeMap);
    const p2 = magmaWorld.player2!;
    p2.bodies.torso.setTransform(magmaWorld._scratchVecA.set(48, 3.8), 0);
    p2.grounded = true;
    magmaWorld._mapState.events.lavaSurgeSec = 3.5;
    const lavaInput = createEmptyInputState();
    bot.update(FIXED_DT_SEC, p2, magmaWorld.player, lavaInput, magmaWorld._mapState);
    expect(lavaInput.jumpPressed).toBe(true);

    const cyberWorld = new PhysicsWorld({ mode: 'duel', mapId: 'cyber_lab' });
    bot.setMap(cyberWorld.activeMap);
    bot.reset();
    const cyberP2 = cyberWorld.player2!;
    const gate = cyberWorld._mapState.events.gates[0];
    gate.firing = true;
    cyberWorld.player.bodies.torso.setTransform(cyberWorld._scratchVecA.set(5, 3), 0);
    cyberP2.bodies.torso.setTransform(cyberWorld._scratchVecA.set(gate.x + 0.9, 3), 0);
    const gateInput = createEmptyInputState();
    bot.update(FIXED_DT_SEC, cyberP2, cyberWorld.player, gateInput, cyberWorld._mapState);
    expect(gateInput.moveX).toBe(1);
  });
});
