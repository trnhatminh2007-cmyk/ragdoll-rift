import {
  DUEL_COUNTDOWN_SEC,
  DUEL_ROUND_END_SEC,
  DUEL_WINS_NEEDED,
} from '../config/constants';

/** 0 = draw / nobody, 1 = P1, 2 = P2 */
export type DuelSide = 0 | 1 | 2;
export type DuelPhase = 'countdown' | 'fight' | 'round_end' | 'match_over';

export interface DuelUpdate {
  /** The countdown finished and the round is now live. */
  roundStarted: boolean;
  /** A round just concluded this step (winner may be 0 for a draw). */
  roundEnded: boolean;
  roundWinner: DuelSide;
  /** The next round countdown began; the arena must reset onto the marks. */
  nextRoundStarted: boolean;
  /** The match just became decided (fired once). */
  matchEnded: boolean;
  matchWinner: DuelSide;
}

const FIGHT_ANNOUNCE_SEC = 0.7;

/**
 * Best-of-3 duel state machine: countdown -> fight -> round_end -> ...
 *
 * Pure gameplay logic: no rendering, no UI copy, no wall-clock timers, so it is
 * deterministic in tests and easy to mirror on the Phase 2 host.
 */
export class DuelManager {
  private readonly winsNeeded: number;
  private readonly roundEndSec: number;
  private readonly countdownSec: number;

  private _p1Wins = 0;
  private _p2Wins = 0;
  private _roundNumber = 1;
  private _phase: DuelPhase = 'countdown';
  private _countdownRemainingSec: number;
  private _roundTimerSec = 0;
  private _fightAnnounceSec = 0;
  private _roundWinner: DuelSide = 0;
  private _matchWinner: DuelSide = 0;

  constructor(
    winsNeeded: number = DUEL_WINS_NEEDED,
    roundEndSec: number = DUEL_ROUND_END_SEC,
    countdownSec: number = DUEL_COUNTDOWN_SEC,
  ) {
    this.winsNeeded = Math.max(1, Math.floor(winsNeeded));
    this.roundEndSec = Math.max(0, roundEndSec);
    this.countdownSec = Math.max(0, countdownSec);
    this._countdownRemainingSec = this.countdownSec;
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

  get countdownRemainingSec(): number {
    return this._countdownRemainingSec;
  }

  /** True for a short beat after the countdown, so the HUD can flash FIGHT! */
  get fightAnnounceSec(): number {
    return this._fightAnnounceSec;
  }

  /**
   * Advance the duel. Returns null on a quiet step so the fixed-step hot path
   * allocates nothing until a phase actually changes.
   */
  update(dtSec: number, p1Alive: boolean, p2Alive: boolean): DuelUpdate | null {
    if (this._phase === 'match_over') {
      return null;
    }

    const safeDt = dtSec > 0 && Number.isFinite(dtSec) ? dtSec : 0;

    if (this._phase === 'countdown') {
      this._countdownRemainingSec = Math.max(
        0,
        this._countdownRemainingSec - safeDt,
      );
      if (this._countdownRemainingSec > 0) {
        return null;
      }
      this._phase = 'fight';
      this._fightAnnounceSec = FIGHT_ANNOUNCE_SEC;
      return {
        roundStarted: true,
        roundEnded: false,
        roundWinner: 0,
        nextRoundStarted: false,
        matchEnded: false,
        matchWinner: 0,
      };
    }

    if (this._phase === 'round_end') {
      this._roundTimerSec = Math.max(0, this._roundTimerSec - safeDt);
      if (this._roundTimerSec > 0) {
        return null;
      }
      if (this._matchWinner !== 0) {
        this._phase = 'match_over';
        return {
          roundStarted: false,
          roundEnded: false,
          roundWinner: this._roundWinner,
          nextRoundStarted: false,
          matchEnded: true,
          matchWinner: this._matchWinner,
        };
      }
      this._phase = 'countdown';
      this._roundNumber += 1;
      this._roundWinner = 0;
      this._countdownRemainingSec = this.countdownSec;
      return {
        roundStarted: false,
        roundEnded: false,
        roundWinner: 0,
        nextRoundStarted: true,
        matchEnded: false,
        matchWinner: 0,
      };
    }

    if (this._fightAnnounceSec > 0) {
      this._fightAnnounceSec = Math.max(0, this._fightAnnounceSec - safeDt);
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
      roundStarted: false,
      roundEnded: true,
      roundWinner: winner,
      nextRoundStarted: false,
      matchEnded: false,
      matchWinner: this._matchWinner,
    };
  }

  reset(): void {
    this._p1Wins = 0;
    this._p2Wins = 0;
    this._roundNumber = 1;
    this._phase = 'countdown';
    this._countdownRemainingSec = this.countdownSec;
    this._roundTimerSec = 0;
    this._fightAnnounceSec = 0;
    this._roundWinner = 0;
    this._matchWinner = 0;
  }
}
