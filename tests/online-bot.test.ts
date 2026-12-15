import { describe, expect, it } from 'vitest';
import { SPIKE_PIT_DEF, ULTIMATE_MAX } from '../src/config/constants';
import { createEmptyInputState } from '../src/core/InputManager';
import { PhysicsWorld } from '../src/core/PhysicsWorld';
import { OnlineBotAi } from '../src/net/OnlineBotAi';

describe('OnlineBotAi', () => {
  it('moves toward distant opponent, jumps over center pit, and uses skill/ultimate', () => {
    const world = new PhysicsWorld({ mode: 'duel' });
    const botAi = new OnlineBotAi();
    const input = createEmptyInputState();

    // P1 is at x=4, P2 (bot) is at x=26 -> bot should move left (-1).
    botAi.update(1 / 60, world.player2, world.player, input);
    expect(input.moveX).toBe(-1);

    // Place bot right near the right edge of the center spike pit while moving left.
    const p2 = world.player2!;
    p2.bodies.torso.setTransform(
      world._scratchVecA.set(SPIKE_PIT_DEF.centerX + 2.0, 2.2),
      0,
    );
    p2.grounded = true;
    botAi.reset();
    botAi.update(0.3, p2, world.player, input);
    expect(input.jumpPressed).toBe(true);

    // Place P1 in close range with bot Ultimate at 100% -> triggers Ultimate.
    world.player.bodies.torso.setTransform(
      world._scratchVecA.set(16.0, 2.6),
      0,
    );
    p2.bodies.torso.setTransform(
      world._scratchVecA.set(18.0, 2.6),
      0,
    );
    p2.ultimateGauge = ULTIMATE_MAX;
    botAi.update(1 / 60, p2, world.player, input);
    expect(input.ultimateTriggered).toBe(true);

    // Lower ultimate gauge, skill off cooldown -> triggers Normal Skill.
    p2.ultimateGauge = 20;
    p2.skillCooldownSec = 0;
    botAi.update(1 / 60, p2, world.player, input);
    expect(input.skillTriggered).toBe(true);

    // Put skill on cooldown -> triggers primary swing after swing cooldown elapses.
    p2.skillCooldownSec = 4;
    botAi.update(0.4, p2, world.player, input);
    expect(input.swingTriggered).toBe(true);

    // Dead bot stops issuing inputs.
    p2.dead = true;
    botAi.update(1 / 60, p2, world.player, input);
    expect(input.moveX).toBe(0);
    expect(input.swingTriggered).toBe(false);
  });
});
