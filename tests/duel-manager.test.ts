import { describe, expect, it } from 'vitest';
import {
  DUEL_COUNTDOWN_SEC,
  DUEL_ROUND_END_SEC,
  FIXED_DT_SEC,
} from '../src/config/constants';
import { DuelManager } from '../src/gameplay/DuelManager';

function tick(duel: DuelManager, steps: number, p1 = true, p2 = true) {
  let last: ReturnType<DuelManager['update']> = null;
  for (let i = 0; i < steps; i++) {
    const update = duel.update(FIXED_DT_SEC, p1, p2);
    if (update !== null) last = update;
  }
  return last;
}

describe('DuelManager: Best-of-3 with countdown', () => {
  it('starts in a 3 second countdown and goes live only after it', () => {
    const duel = new DuelManager(2, 1.0, 3);
    expect(duel.phase).toBe('countdown');
    expect(duel.countdownRemainingSec).toBeCloseTo(DUEL_COUNTDOWN_SEC, 6);

    const early = tick(duel, 60);
    expect(early).toBeNull();
    expect(duel.phase).toBe('countdown');

    const started = tick(duel, 130);
    expect(started?.roundStarted).toBe(true);
    expect(duel.phase).toBe('fight');
    expect(duel.fightAnnounceSec).toBeGreaterThan(0);
    expect(duel.roundNumber).toBe(1);
  });

  it('awards a round on knockout, waits, then starts the next countdown', () => {
    const duel = new DuelManager(2, 1.0, 3);
    tick(duel, 190);
    expect(duel.phase).toBe('fight');

    const round = duel.update(FIXED_DT_SEC, true, false);
    expect(round?.roundEnded).toBe(true);
    expect(round?.roundWinner).toBe(1);
    expect(duel.p1Wins).toBe(1);
    expect(duel.phase).toBe('round_end');

    const next = tick(duel, 70, true, true);
    expect(next?.nextRoundStarted).toBe(true);
    expect(duel.phase).toBe('countdown');
    expect(duel.roundNumber).toBe(2);
    expect(duel.countdownRemainingSec).toBeGreaterThan(
      DUEL_COUNTDOWN_SEC - 0.5,
    );
    expect(duel.countdownRemainingSec).toBeLessThanOrEqual(DUEL_COUNTDOWN_SEC);

    tick(duel, 190, true, true);
    expect(duel.phase).toBe('fight');
  });

  it('declares the match winner after two round wins', () => {
    const duel = new DuelManager(2, 0.4, 0);
    tick(duel, 1);
    duel.update(FIXED_DT_SEC, false, true);
    expect(duel.p2Wins).toBe(1);
    tick(duel, 30, true, true);
    tick(duel, 1, true, true);

    duel.update(FIXED_DT_SEC, false, true);
    expect(duel.p2Wins).toBe(2);
    expect(duel.matchWinner).toBe(2);

    const ended = tick(duel, 40, true, true);
    expect(ended?.matchEnded).toBe(true);
    expect(duel.phase).toBe('match_over');
  });

  it('treats a double knockout as a draw round with no score', () => {
    const duel = new DuelManager(2, 0.4, 0);
    tick(duel, 1);
    const draw = duel.update(FIXED_DT_SEC, false, false);
    expect(draw?.roundEnded).toBe(true);
    expect(draw?.roundWinner).toBe(0);
    expect(duel.p1Wins).toBe(0);
    expect(duel.p2Wins).toBe(0);

    tick(duel, 30);
    expect(duel.roundNumber).toBe(2);
    expect(duel.matchWinner).toBe(0);
  });

  it('needs exactly three rounds at worst and stops scoring after match over', () => {
    const duel = new DuelManager(2, 0.1, 0);
    tick(duel, 1);
    duel.update(FIXED_DT_SEC, true, false);
    tick(duel, 10, true, true);
    tick(duel, 1);
    duel.update(FIXED_DT_SEC, false, true);
    tick(duel, 10, true, true);
    tick(duel, 1);
    duel.update(FIXED_DT_SEC, true, false);
    expect(duel.p1Wins).toBe(2);
    expect(duel.matchWinner).toBe(1);
    tick(duel, 10);
    expect(duel.phase).toBe('match_over');
    expect(tick(duel, 60, false, false)).toBeNull();
    expect(duel.p1Wins).toBe(2);
  });

  it('reset() clears the scoreboard and restarts the countdown', () => {
    const duel = new DuelManager(2, 0.2, 1);
    tick(duel, 70);
    duel.update(FIXED_DT_SEC, true, false);
    duel.reset();
    expect(duel.p1Wins).toBe(0);
    expect(duel.p2Wins).toBe(0);
    expect(duel.roundNumber).toBe(1);
    expect(duel.phase).toBe('countdown');
    expect(duel.countdownRemainingSec).toBe(1);
    expect(duel.matchWinner).toBe(0);
  });

  it('exposes the configured round-end delay for the HUD', () => {
    const duel = new DuelManager(2, DUEL_ROUND_END_SEC, 0);
    tick(duel, 1);
    duel.update(FIXED_DT_SEC, true, false);
    expect(duel.roundEndRemainingSec).toBeCloseTo(DUEL_ROUND_END_SEC, 6);
  });
});
