import type { MapRuntimeState } from '../core/PhysicsWorldTypes';
import type { InputState } from '../core/InputManager';
import type { RagdollFighter } from '../core/RagdollFactory';
import { BotAi } from './BotAi';

export type TrainingDummyMode = 'stand' | 'evade' | 'spar';

const HEAL_DELAY_SEC = 1.5;
const EVADE_SWAP_SEC = 1.1;
const EVADE_JUMP_SEC = 1.3;
const REVIVE_BELOW_FLOOR_M = 1.4;

/**
 * Training sandbag controller. Stands still, strafes, or spars with the shared
 * duel bot. Heals to full 1.5 s after the last hit and raises a revive request
 * when knocked into a pit, lava or the void. Pure logic, zero allocation.
 */
export class TrainingDummy {
  mode: TrainingDummyMode = 'stand';
  private sinceHitSec = 0;
  private lastHp = 0;
  private evadeDir = 1;
  private evadeSwapSec = EVADE_SWAP_SEC;
  private jumpSec = EVADE_JUMP_SEC;
  private reviveRequested = false;
  private readonly ai = new BotAi('normal');

  setMode(mode: TrainingDummyMode): void {
    this.mode = mode;
    this.sinceHitSec = 0;
    this.evadeSwapSec = EVADE_SWAP_SEC;
    this.jumpSec = EVADE_JUMP_SEC;
  }

  reset(): void {
    this.sinceHitSec = 0;
    this.lastHp = 0;
    this.reviveRequested = false;
    this.ai.reset();
  }

  /** CombatLoop consumes this once and respawns both duelists. */
  takeReviveRequest(): boolean {
    const requested = this.reviveRequested;
    this.reviveRequested = false;
    return requested;
  }

  update(
    dtSec: number,
    dummy: RagdollFighter | null,
    target: RagdollFighter | null,
    mapState: MapRuntimeState,
    outInput: InputState,
  ): void {
    outInput.moveX = 0;
    outInput.jumpPressed = false;
    outInput.swingTriggered = false;
    outInput.skillTriggered = false;
    outInput.ultimateTriggered = false;
    outInput.dashTriggered = false;
    outInput.dashDir = 0;
    outInput.weaponCycle = 0;
    outInput.weaponSlotPressed = 0;
    outInput.autoAim = true;

    if (dummy === null) {
      return;
    }

    // Damage detection: a HP drop restarts the heal delay.
    if (dummy.hp < this.lastHp) {
      this.sinceHitSec = 0;
    } else {
      this.sinceHitSec += dtSec;
    }
    if (dummy.hp > this.lastHp) {
      this.sinceHitSec = 0;
    }
    this.lastHp = dummy.hp;

    const pos = dummy.bodies.torso.getPosition();
    const fellOut = pos.y < mapState.map.floorY - REVIVE_BELOW_FLOOR_M;
    if (dummy.dead || dummy.hp <= 0 || fellOut) {
      this.reviveRequested = true;
      this.lastHp = dummy.maxHp;
      this.sinceHitSec = 0;
      return;
    }

    // Auto-heal back to full after the beat-down window.
    if (this.sinceHitSec >= HEAL_DELAY_SEC && dummy.hp < dummy.maxHp) {
      dummy.hp = dummy.maxHp;
      this.lastHp = dummy.maxHp;
    }

    if (this.mode === 'stand') {
      return;
    }

    if (this.mode === 'spar') {
      this.ai.setMap(mapState.map);
      this.ai.update(dtSec, dummy, target, outInput, mapState);
      return;
    }

    // EVADE: strafe between safe columns and hop to practise aim/timing.
    this.evadeSwapSec -= dtSec;
    this.jumpSec -= dtSec;
    if (this.evadeSwapSec <= 0) {
      this.evadeSwapSec = EVADE_SWAP_SEC;
      this.evadeDir = this.evadeDir === 1 ? -1 : 1;
    }
    const map = mapState.map;
    if (pos.x <= map.leftWallX + 1.6 && this.evadeDir < 0) {
      this.evadeDir = 1;
    } else if (pos.x >= map.rightWallX - 1.6 && this.evadeDir > 0) {
      this.evadeDir = -1;
    }
    if (map.spikePit !== null) {
      const pit = map.spikePit;
      const pitLeft = pit.centerX - pit.width * 0.5;
      const pitRight = pit.centerX + pit.width * 0.5;
      if (pos.x > pitLeft - 0.6 && pos.x < pitRight + 0.6 && this.evadeDir < 0) {
        this.evadeDir = pos.x >= pit.centerX ? 1 : -1;
      }
    }
    outInput.moveX = this.evadeDir;
    if (this.jumpSec <= 0 && dummy.grounded) {
      outInput.jumpPressed = true;
      this.jumpSec = EVADE_JUMP_SEC;
    }
  }
}
