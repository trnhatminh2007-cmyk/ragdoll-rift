import { DUEL_ROUND_END_SEC, DUEL_WINS_NEEDED } from '../config/constants';

/** 0 = draw / nobody, 1 = P1, 2 = P2 */
export type DuelSide = 0 | 1 | 2;
export type DuelPhase = 'fight' | 'round_end' | 'match_over';

export interface DuelUpdate {
  /** A round just concluded this step (winner may be 0 for a draw). */
  roundEnded: boolean;
  roundWinner: DuelSide;
  /** The match just became decided (fired once, after the final round delay). */
  matchEnded: boolean;
  matchWinner: DuelSide;
  /** The next round is live and the arena must be reset onto the spawn marks. */
  nextRoundStarted: boolean;
}

/**
 * Week 6 Versus Best-of-3 state machine. Pure gameplay logic: no rendering,
 * no UI copy, no timers outside the fixed step (deterministic in tests).
 */
export class DuelManager {
  private readonly winsNeeded: number;
  private readonly roundEndSec: number;

  private _p1Wins = 0;
  private _p2Wins = 0;
  private _roundNumber = 1;
  private _phase: DuelPhase = 'fight';
  private _roundTimerSec = 0;
  private _roundWinner: DuelSide = 0;
  private _matchWinner: DuelSide = 0;

  constructor(
    winsNeeded: number = DUEL_WINS_NEEDED,
    roundEndSec: number = DUEL_ROUND_END_SEC,
  ) {
    this.winsNeeded = Math.max(1, Math.floor(winsNeeded));
    this.roundEndSec = Math.max(0, roundEndSec);
  }

  get p1Wins(): number {
    return this._p1Wins;
  }

  get p2Wins(): number {
    return this._p2Wins;
  }

  get roundNumber(): number {
    return this._roundNumber;
  }

  get phase(): DuelPhase {
    return this._phase;
  }

  get roundWinner(): DuelSide {
    return this._roundWinner;
  }

  get matchWinner(): DuelSide {
    return this._matchWinner;
  }

  get roundEndRemainingSec(): number {
    return this._roundTimerSec;
  }

  /**
   * Advance the duel. Returns null on a quiet step so the fixed-step hot path
   * allocates nothing until a round actually changes state.
   */
  update(dtSec: number, p1Alive: boolean, p2Alive: boolean): DuelUpdate | null {
    if (this._phase === 'match_over') {
      return null;
    }

    const safeDt = dtSec > 0 && Number.isFinite(dtSec) ? dtSec : 0;

    if (this._phase === 'round_end') {
      this._roundTimerSec = Math.max(0, this._roundTimerSec - safeDt);
      if (this._roundTimerSec > 0) {
        return null;
      }
      if (this._matchWinner !== 0) {
        this._phase = 'match_over';
        return {
          roundEnded: false,
          roundWinner: this._roundWinner,
          matchEnded: true,
          matchWinner: this._matchWinner,
          nextRoundStarted: false,
        };
      }
      this._phase = 'fight';
      this._roundNumber += 1;
      this._roundWinner = 0;
      return {
        roundEnded: false,
        roundWinner: 0,
        matchEnded: false,
        matchWinner: 0,
        nextRoundStarted: true,
      };
    }

    // Both alive: nothing to resolve. Both dead counts as a draw round.
    if (p1Alive && p2Alive) {
      return null;
    }

    let winner: DuelSide = 0;
    if (p1Alive && !p2Alive) {
      winner = 1;
    } else if (!p1Alive && p2Alive) {
      winner = 2;
    }

    if (winner === 1) {
      this._p1Wins += 1;
    } else if (winner === 2) {
      this._p2Wins += 1;
    }

    this._roundWinner = winner;
    this._phase = 'round_end';
    this._roundTimerSec = this.roundEndSec;

    if (winner === 1 && this._p1Wins >= this.winsNeeded) {
      this._matchWinner = 1;
    } else if (winner === 2 && this._p2Wins >= this.winsNeeded) {
      this._matchWinner = 2;
    }

    return {
      roundEnded: true,
      roundWinner: winner,
      matchEnded: false,
      matchWinner: this._matchWinner,
      nextRoundStarted: false,
    };
  }

  reset(): void {
    this._p1Wins = 0;
    this._p2Wins = 0;
    this._roundNumber = 1;
    this._phase = 'fight';
    this._roundTimerSec = 0;
    this._roundWinner = 0;
    this._matchWinner = 0;
  }
}
