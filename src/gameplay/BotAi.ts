import {
  ARENA_FLOOR_Y_M,
  ARENA_LEFT_WALL_X_M,
  ARENA_RIGHT_WALL_X_M,
  SPIKE_PIT_DEF,
  ULTIMATE_MAX,
} from '../config/constants';
import type { MapDefinition } from '../config/maps';
import { WEAPONS } from '../config/weapons';
import type { InputState } from '../core/InputManager';
import type { MapRuntimeState } from '../core/PhysicsWorldTypes';
import type { RagdollFighter } from '../core/RagdollFactory';

export type BotDifficulty = 'easy' | 'normal' | 'hard';

interface BotTuning {
  /** Seconds between positioning decisions. */
  decisionSec: number;
  /** Seconds between primary swings (melee / ranged). */
  swingSec: number;
  swingSecRanged: number;
  jumpCdSec: number;
  /** Below this gap the bot backs off for ranged weapons. */
  rangedKeepM: number;
  /** 0..1 chance to dash toward a distant rival when dash is ready. */
  dashChance: number;
  /** Try Parry Dash when the rival's swing is in contact range. */
  parry: boolean;
  /** Seek loose pickups within this radius (0 = never). */
  pickupSeekM: number;
  /** Use Ultimate as soon as it is charged and the rival is in range. */
  ultEager: boolean;
}

const TUNINGS: Readonly<Record<BotDifficulty, BotTuning>> = {
  easy: {
    decisionSec: 0.3,
    swingSec: 0.55,
    swingSecRanged: 0.95,
    jumpCdSec: 0.85,
    rangedKeepM: 4.4,
    dashChance: 0,
    parry: false,
    pickupSeekM: 0,
    ultEager: false,
  },
  normal: {
    decisionSec: 0.14,
    swingSec: 0.36,
    swingSecRanged: 0.68,
    jumpCdSec: 0.55,
    rangedKeepM: 3.4,
    dashChance: 0,
    parry: false,
    pickupSeekM: 2.6,
    ultEager: true,
  },
  hard: {
    decisionSec: 0.09,
    swingSec: 0.28,
    swingSecRanged: 0.52,
    jumpCdSec: 0.4,
    rangedKeepM: 3.0,
    dashChance: 0.5,
    parry: true,
    pickupSeekM: 4.6,
    ultEager: true,
  },
};

const PIT_LEFT_X = SPIKE_PIT_DEF.centerX - SPIKE_PIT_DEF.width * 0.5 - 0.85;
const PIT_RIGHT_X = SPIKE_PIT_DEF.centerX + SPIKE_PIT_DEF.width * 0.5 + 0.85;

function hasPlatformUnder(
  map: MapDefinition,
  probeX: number,
  botY: number,
): boolean {
  for (let i = 0; i < map.platforms.length; i++) {
    const p = map.platforms[i];
    if (p.kind !== 'static' && p.kind !== 'crumble') {
      continue;
    }
    if (
      Math.abs(probeX - p.centerX) <= p.width * 0.5 &&
      p.centerY + p.height * 0.5 <= botY + 0.5
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Zero-allocation duel bot. Three difficulties share one code path; only the
 * tuning table and the optional hard-only move set differ. Pure logic: no DOM,
 * no Pixi, no audio, so it can drive Online fallback, VS AI and Training SPAR.
 */
export class BotAi {
  private tuning: BotTuning = TUNINGS.normal;
  private difficulty: BotDifficulty = 'normal';
  private map: MapDefinition | null = null;
  private swingCooldownSec = 0;
  private jumpCooldownSec = 0;
  private decisionTimerSec = 0;
  private strafeDir = 0;
  private stuckSec = 0;
  private lastX = 0;

  constructor(difficulty: BotDifficulty = 'normal') {
    this.difficulty = difficulty;
    this.tuning = TUNINGS[difficulty];
  }

  get level(): BotDifficulty {
    return this.difficulty;
  }

  setDifficulty(difficulty: BotDifficulty): void {
    this.difficulty = difficulty;
    this.tuning = TUNINGS[difficulty];
    this.reset();
  }

  setMap(map: MapDefinition): void {
    this.map = map;
  }

  reset(): void {
    this.swingCooldownSec = this.tuning.swingSec;
    this.jumpCooldownSec = 0;
    this.decisionTimerSec = 0;
    this.strafeDir = 0;
    this.stuckSec = 0;
    this.lastX = 0;
  }

  update(
    dtSec: number,
    bot: RagdollFighter | null,
    target: RagdollFighter | null,
    outInput: InputState,
    mapState?: MapRuntimeState,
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

    if (bot === null || target === null || bot.dead || target.dead) {
      return;
    }

    const tune = this.tuning;
    this.swingCooldownSec = Math.max(0, this.swingCooldownSec - dtSec);
    this.jumpCooldownSec = Math.max(0, this.jumpCooldownSec - dtSec);
    this.decisionTimerSec = Math.max(0, this.decisionTimerSec - dtSec);

    const botPos = bot.bodies.torso.getPosition();
    const targetPos = target.bodies.torso.getPosition();
    const dx = targetPos.x - botPos.x;
    const absDx = Math.abs(dx);
    const dy = targetPos.y - botPos.y;
    const def = WEAPONS[bot.weaponId];
    const desiredRange = def.ranged
      ? Math.max(tune.rangedKeepM, 2.6)
      : Math.max(1.35, def.reachM + 0.35);
    const map = this.map;

    // 0. Stuck detection: if the bot barely moved while far away, hop free.
    if (Math.abs(botPos.x - this.lastX) < 0.04) {
      this.stuckSec += dtSec;
    } else {
      this.stuckSec = 0;
    }
    this.lastX = botPos.x;

    // 1. Pickups (normal/hard) outrank pure spacing when nearby.
    let pickupDir = 0;
    if (tune.pickupSeekM > 0 && mapState !== undefined) {
      let bestDist = tune.pickupSeekM;
      for (let i = 0; i < mapState.pickups.length; i++) {
        const p = mapState.pickups[i];
        if (!p.active) {
          continue;
        }
        const d = Math.abs(p.x - botPos.x);
        if (d < bestDist) {
          bestDist = d;
          pickupDir = p.x >= botPos.x ? 1 : -1;
        }
      }
    }

    // 2. Horizontal positioning + hazard awareness.
    if (this.decisionTimerSec <= 0) {
      this.decisionTimerSec = tune.decisionSec;
      if (pickupDir !== 0) {
        this.strafeDir = pickupDir;
      } else if (absDx > desiredRange) {
        this.strafeDir = dx >= 0 ? 1 : -1;
      } else if (def.ranged && absDx < desiredRange - 0.8) {
        this.strafeDir = dx >= 0 ? -1 : 1;
      } else if (absDx < 1.0) {
        this.strafeDir = dx >= 0 ? -1 : 1;
      } else {
        this.strafeDir = dx >= 0 ? 1 : -1;
      }
    }

    const leftWall = map !== null ? map.leftWallX : ARENA_LEFT_WALL_X_M;
    const rightWall = map !== null ? map.rightWallX : ARENA_RIGHT_WALL_X_M;
    if (botPos.x <= leftWall + 1.4 && this.strafeDir < 0) {
      this.strafeDir = 1;
    } else if (botPos.x >= rightWall - 1.4 && this.strafeDir > 0) {
      this.strafeDir = -1;
    }

    // Steer away from firing laser gates ahead.
    if (mapState !== undefined && this.strafeDir !== 0) {
      const gates = mapState.events.gates;
      for (let i = 0; i < gates.length; i++) {
        const g = gates[i];
        if (!g.firing) {
          continue;
        }
        const gateDx = g.x - botPos.x;
        if (
          gateDx * this.strafeDir > 0 &&
          Math.abs(gateDx) <= 1.5 &&
          botPos.y >= g.yBottom - 0.4 &&
          botPos.y <= g.yTop + 0.4
        ) {
          this.strafeDir = -this.strafeDir;
          break;
        }
      }
    }

    outInput.moveX = this.strafeDir;

    // 3. Jumps: cross the hazard band, climb to the rival, evade lava surge, or unstick.
    const pit = map !== null ? map.spikePit : null;
    const bandLeft =
      pit !== null ? pit.centerX - pit.width * 0.5 - 0.85 : PIT_LEFT_X;
    const bandRight =
      pit !== null ? pit.centerX + pit.width * 0.5 + 0.85 : PIT_RIGHT_X;
    const floorY = map !== null ? map.floorY : ARENA_FLOOR_Y_M;
    const nearHazard =
      botPos.x >= bandLeft &&
      botPos.x <= bandRight &&
      botPos.y <= floorY + 2.4;
    const crossingHazard =
      (botPos.x < (bandLeft + bandRight) * 0.5 &&
        this.strafeDir > 0 &&
        botPos.x > bandLeft - 0.6) ||
      (botPos.x > (bandLeft + bandRight) * 0.5 &&
        this.strafeDir < 0 &&
        botPos.x < bandRight + 0.6);
    const lowGround =
      (map !== null && (map.voidBottom || map.lavaBottom)) &&
      botPos.y <= floorY + 1.6;
    const lavaSurgeUrgent =
      mapState !== undefined &&
      mapState.events.lavaSurgeSec > 0 &&
      botPos.y <= floorY + 3.4;
    const gapAhead =
      map !== null &&
      (map.voidBottom || map.lavaBottom) &&
      this.strafeDir !== 0 &&
      !hasPlatformUnder(map, botPos.x + this.strafeDir * 1.25, botPos.y);
    if (
      this.jumpCooldownSec <= 0 &&
      bot.grounded &&
      (nearHazard ||
        crossingHazard ||
        lowGround ||
        lavaSurgeUrgent ||
        gapAhead ||
        dy > 1.7 ||
        this.stuckSec > 1.1)
    ) {
      outInput.jumpPressed = true;
      this.jumpCooldownSec = tune.jumpCdSec;
      this.stuckSec = 0;
    }

    // 4. Hard-only: dash or parry when the moment is right.
    if (tune.dashChance > 0 && bot.dashCooldownSec <= 0 && absDx > 5) {
      outInput.dashTriggered = true;
      outInput.dashDir = dx >= 0 ? 1 : -1;
    }
    if (
      tune.parry &&
      bot.weaponId === 'knight_sword' &&
      bot.skillCooldownSec <= 0 &&
      absDx <= 2.6 &&
      Math.abs(dy) <= 1.6 &&
      target.swingContactTimerSec > 0
    ) {
      outInput.skillTriggered = true;
      this.swingCooldownSec = 0.3;
      return;
    }

    // 5. Ultimate when charged. Easy only fires at point-blank.
    const ultRange =
      def.ranged ||
      def.ultimate === 'hyper_beam' ||
      def.ultimate === 'rift_impaler'
        ? 14.0
        : tune.ultEager
          ? 4.5
          : 2.4;
    if (
      bot.ultimateGauge >= ULTIMATE_MAX &&
      absDx <= ultRange &&
      Math.abs(dy) <= 3.5
    ) {
      outInput.ultimateTriggered = true;
      return;
    }

    // 6. Normal Skill in range.
    const skillRange =
      def.ranged || def.skill === 'plasma_wave' || def.skill === 'piercing_lunge'
        ? 10.5
        : tune.ultEager
          ? 3.4
          : 2.6;
    if (
      bot.skillCooldownSec <= 0 &&
      absDx <= skillRange &&
      Math.abs(dy) <= 3.0
    ) {
      outInput.skillTriggered = true;
      this.swingCooldownSec = 0.25;
      return;
    }

    // 7. Primary attack within weapon reach.
    if (this.swingCooldownSec <= 0 && absDx <= desiredRange + 0.55) {
      outInput.swingTriggered = true;
      this.swingCooldownSec = def.ranged
        ? tune.swingSecRanged
        : tune.swingSec;
    }
  }
}
