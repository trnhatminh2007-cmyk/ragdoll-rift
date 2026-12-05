import { describe, expect, it } from 'vitest';
import { createEmptyInputState, InputManager } from '../src/core/InputManager';

describe('Week 7 fixed touch buttons', () => {
  it('queues jump for the next poll', () => {
    const input = new InputManager();
    const state = createEmptyInputState();

    input.queueTouchJump();
    input.pollInput(state);
    expect(state.jumpPressed).toBe(true);

    input.pollInput(state);
    expect(state.jumpPressed).toBe(false);
    input.destroy();
  });

  it('queues a swing that auto-aims for exactly one poll', () => {
    const input = new InputManager();
    const state = createEmptyInputState();

    input.queueTouchSwing();
    input.pollInput(state);
    expect(state.swingTriggered).toBe(true);
    expect(state.autoAim).toBe(true);

    input.pollInput(state);
    expect(state.swingTriggered).toBe(false);
    expect(state.autoAim).toBe(false);
    input.destroy();
  });
});