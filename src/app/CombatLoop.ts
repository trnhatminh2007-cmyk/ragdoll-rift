import {
  POSITION_ITERATIONS,
  KO_SLOW_MO_DURATION_SEC,
  KO_SLOW_MO_SCALE,
  VELOCITY_ITERATIONS,
  type WeaponId,
} from '../config/constants';
import {
  createEmptyInputState,
  type InputManager,
  type InputState,
} from '../core/InputManager';
import { type PhysicsWorld, type PhysicsStepOutput } from '../core/PhysicsWorld';
import type { FixedTimestep } from '../core/FixedTimestep';
import type { RagdollFighter } from '../core/RagdollFactory';
import type { DuelManager } from '../gameplay/DuelManager';
import { WEAPONS } from '../config/weapons';
import type { WeaponSystem } from '../gameplay/WeaponSystem';
import type { ArenaScene, CombatSceneRenderState } from '../scenes/ArenaScene';
import type { AudioManager, SfxId } from '../audio/AudioManager';
import { WEAPON_SWING_SFX } from '../audio/AudioManager';
import {
  createCombatBuffers,
  drainStepOutput,
  hasBlastHazard,
  hasCritImpact,
  IMPACT_BUFFER_CAPACITY,
  HAZARD_BUFFER_CAPACITY,
  DAMAGE_BUFFER_CAPACITY,
  resetCombatBufferCounts,
  type CombatBuffers,
} from './CombatBuffers';
import type { OnlineClient } from '../net/OnlineClient';
import type { SnapshotInterpolator } from '../net/SnapshotInterpolator';
import type { OnlineBotAi } from '../net/OnlineBotAi';
import type { TrainingDummy } from '../gameplay/TrainingDummy';
import type { MapId } from '../config/maps';
import {
  createEmptyNetSnapshotState,
  FLAG_DEAD,
  FLAG_INVULN,
  FLAG_MEGA_BONK,
  FLAG_PARRY,
  FLAG_STUN,
  NET_POSE_FLOATS,
  NET_MAP_ORDER,
  type NetSnapshotState,
} from '../net/protocol';

export type OnlineLoopRole = 'none' | 'host' | 'guest' | 'bot';

export interface WobbleDebugState {
  fps: number;
  playerX: number;
  playerY: number;
  hitStopActive: boolean;
  fixedSteps: number;
  activeRagdolls: number;
  bodyCount: number;
  mode: PhysicsWorld['arenaMode'];
  playerHp: number;
  playerMaxHp: number;
  player2Hp?: number;
  player2MaxHp?: number;
  player1WeaponId: WeaponId;
  player2WeaponId: WeaponId;
  duelPhase: string;
  duelRound: number;
  duelP1Wins: number;
  duelP2Wins: number;
  slowMoActive: boolean;
  audioMuted: boolean;
  audioUnlocked: boolean;
  activeParticles: number;
  activeDamagePopups: number;
}

declare global {
  interface Window {
    __WOBBLE_STATE__?: WobbleDebugState;
  }
}

export interface CombatLoopDeps {
  physicsWorld: PhysicsWorld;
  duelManager: DuelManager;
  weaponSystem: WeaponSystem;
  arenaScene: ArenaScene;
  audioManager: AudioManager;
  fixedTimestep: FixedTimestep;
  inputManager: InputManager;
  combatRenderState: CombatSceneRenderState;
  /** Home hub / online placeholder is open: keep the arena alive but idle. */
  isAttractMode(): boolean;
  /** Settings or pause modal is open: freeze the simulation. */
  isFrozen(): boolean;
  isSandbox(): boolean;
  /** Training room: no duel clock, sandbag AI and combo telemetry. */
  isTraining(): boolean;
  /** Sandbag controller while `isTraining()` is true. */
  trainingDummy: TrainingDummy | null;
  /** Combo readout for the training toolbar (hits, total damage). */
  onComboUpdate(hits: number, damage: number): void;
  onRestartRequested(): void;
  onNextRoundStarted(round: number): void;
  onRoundEnded(round: number, winner: 0 | 1 | 2): void;
  onMatchEnded(winner: 0 | 1 | 2): void;
  onFpsSample(fps: number): void;
  onSettingsRequested(): void;
}

/**
 * Fixed-step (60 Hz) + render loop for PvP duels and the sandbox harness.
 * All gameplay systems are injected, so the loop has no construction knowledge.
 */
export class CombatLoop {
  private readonly deps: CombatLoopDeps;
  private readonly buffers: CombatBuffers;
  private readonly inputState = createEmptyInputState();
  private readonly p2InputState = createEmptyInputState();
  private readonly debugState: WobbleDebugState;

  private totalFixedSteps = 0;
  private smoothedFps = 60;
  private fpsFrameCount = 0;
  private fpsWindowStartMs = performance.now();
  private lastFrameMs = this.fpsWindowStartMs;
  private hitStopRenderedThisFrame = false;
  private frameHandle: number | null = null;

  private onlineRole: OnlineLoopRole = 'none';
  private onlineClient: OnlineClient | null = null;
  private interpolator: SnapshotInterpolator | null = null;
  private botAi: OnlineBotAi | null = null;
  private botLabel: string | null = null;
  private comboHits = 0;
  private comboDamage = 0;
  private comboTimerSec = 0;
  private onlineDisconnected = false;
  private hostSnapTick = 0;
  private hostSendStride = 0;
  private guestSendStride = 0;
  private guestLastMoveX = 0;
  private guestLastAimRad = 0;
  private readonly hostPoseScratch = new Float32Array(NET_POSE_FLOATS);
  private readonly guestPoseScratch = new Float32Array(NET_POSE_FLOATS);
  private readonly hostSnapState: NetSnapshotState = createEmptyNetSnapshotState();
  private readonly guestSendInput = createEmptyInputState();
  private lastGuestMatchEnded = false;

  constructor(deps: CombatLoopDeps) {
    this.deps = deps;
    this.buffers = createCombatBuffers();
    const world = deps.physicsWorld;
    this.debugState = {
      fps: 60,
      playerX: world.player.bodies.torso.getPosition().x,
      playerY: world.player.bodies.torso.getPosition().y,
      hitStopActive: false,
      fixedSteps: 0,
      activeRagdolls: world.allFighters.length,
      bodyCount: world.getBodySnapshotCount(),
      mode: world.arenaMode,
      playerHp: world.player.hp,
      playerMaxHp: world.player.maxHp,
      player1WeaponId: world.player.weaponId,
      player2WeaponId: world.player2?.weaponId ?? world.player.weaponId,
      duelPhase: deps.duelManager.phase,
      duelRound: deps.duelManager.roundNumber,
      duelP1Wins: deps.duelManager.p1Wins,
      duelP2Wins: deps.duelManager.p2Wins,
      slowMoActive: false,
      audioMuted: deps.audioManager.isMuted,
      audioUnlocked: deps.audioManager.isUnlocked,
      activeParticles: 0,
      activeDamagePopups: 0,
    };
    window.__WOBBLE_STATE__ = this.debugState;
  }

  get debug(): WobbleDebugState {
    return this.debugState;
  }

  setOnlineMode(
    role: OnlineLoopRole,
    client: OnlineClient | null = null,
    interpolator: SnapshotInterpolator | null = null,
    botAi: OnlineBotAi | null = null,
  ): void {
    this.onlineRole = role;
    this.onlineClient = client;
    this.interpolator = interpolator;
    this.botAi = botAi;
    this.onlineDisconnected = false;
    this.hostSnapTick = 0;
    this.hostSendStride = 0;
    this.guestSendStride = 0;
    this.guestLastMoveX = 0;
    this.guestLastAimRad = 0;
    this.lastGuestMatchEnded = false;
    this.deps.inputManager.setManualMouseAimEnabled(role !== 'none');
    this.interpolator?.reset();
    this.botAi?.reset();
  }

  setOnlineDisconnected(disconnected: boolean): void {
    this.onlineDisconnected = disconnected;
  }

  /** P2 badge text for VS AI, e.g. `AI (NORMAL)`; null restores the default. */
  setBotLabel(label: string | null): void {
    this.botLabel = label;
  }

  /** Training enables manual mouse aim without joining the online loop. */
  setTrainingAimEnabled(enabled: boolean): void {
    this.deps.inputManager.setManualMouseAimEnabled(enabled);
  }

  get activeOnlineRole(): OnlineLoopRole {
    return this.onlineRole;
  }

  start(): void {
    this.renderFrame();
    if (this.frameHandle === null) {
      this.frameHandle = requestAnimationFrame(this.frameLoop);
    }
  }

  stop(): void {
    if (this.frameHandle !== null) {
      cancelAnimationFrame(this.frameHandle);
      this.frameHandle = null;
    }
  }

  /** Drops queued inputs after a modal / round transition. */
  drainInputs(): void {
    const manager = this.deps.inputManager;
    manager.pollInput(this.inputState);
    manager.consumeResetPressed();
    manager.consumeSettingsPressed();
    this.inputState.moveX = 0;
    this.inputState.jumpPressed = false;
    this.inputState.resetPressed = false;
    this.inputState.swingTriggered = false;
    this.inputState.skillTriggered = false;
    this.inputState.ultimateTriggered = false;
    this.inputState.dashTriggered = false;
    this.inputState.dashDir = 0;
    this.inputState.aimActive = false;
    this.inputState.weaponSlotPressed = 0;
    this.inputState.weaponCycle = 0;
    manager.pollSecondPlayerInput(this.p2InputState);
    this.p2InputState.moveX = 0;
    this.p2InputState.jumpPressed = false;
    this.p2InputState.swingTriggered = false;
    this.p2InputState.skillTriggered = false;
    this.p2InputState.ultimateTriggered = false;
    this.p2InputState.dashTriggered = false;
    this.p2InputState.dashDir = 0;
    this.p2InputState.weaponCycle = 0;
  }

  /** Clears everything that survives a restart (particles, VFX, popups). */
  resetForRestart(): void {
    resetCombatBufferCounts(this.buffers);
    this.hitStopRenderedThisFrame = false;
    this.hostSnapTick = 0;
    this.hostSendStride = 0;
    this.guestSendStride = 0;
    this.lastGuestMatchEnded = false;
    this.interpolator?.reset();
    this.botAi?.reset();
    this.onlineClient?.clearCombatQueues();
    this.comboHits = 0;
    this.comboDamage = 0;
    this.comboTimerSec = 0;
    this.deps.onComboUpdate(0, 0);
    this.deps.arenaScene.resetEffects();
  }

  /**
   * QA/playtest hook: advance the fixed simulation synchronously, then render
   * one frame. Used by automated browser tests when the tab is backgrounded and
   * rAF is throttled. Not called by normal gameplay.
   */
  debugAdvance(seconds: number): void {
    const steps = Math.max(0, Math.floor(seconds * 60));
    resetCombatBufferCounts(this.buffers);
    for (let i = 0; i < steps; i++) {
      this.onFixedStep(1 / 60);
    }
    this.renderFrame();
    this.updateDebugState();
  }

  private readonly frameLoop = (nowMs: number): void => {
    if (this.lastFrameMs <= 0) {
      this.lastFrameMs = nowMs;
      this.fpsWindowStartMs = nowMs;
      this.fpsFrameCount = 0;
      this.frameHandle = requestAnimationFrame(this.frameLoop);
      return;
    }

    const rawDeltaMs = nowMs - this.lastFrameMs;
    this.lastFrameMs = nowMs;

    this.fpsFrameCount += 1;
    const fpsWindowElapsedMs = nowMs - this.fpsWindowStartMs;
    if (fpsWindowElapsedMs >= 250) {
      const instantFps = (this.fpsFrameCount * 1000) / fpsWindowElapsedMs;
      this.smoothedFps = this.smoothedFps * 0.4 + instantFps * 0.6;
      this.deps.onFpsSample(this.smoothedFps);
      this.fpsWindowStartMs = nowMs;
      this.fpsFrameCount = 0;
    }

    resetCombatBufferCounts(this.buffers);
    this.hitStopRenderedThisFrame = false;

    const deps = this.deps;
    if (deps.isFrozen()) {
      this.drainInputs();
      deps.fixedTimestep.reset();
    } else if (deps.isAttractMode()) {
      // Attract mode: the arena behind the hub stays alive but both duelists
      // are pinned to idle input and the duel clock does not advance.
      this.drainInputs();
      deps.fixedTimestep.advance(
        rawDeltaMs,
        this.onAttractStep,
        this.onHitStopRender,
      );
    } else {
      if (deps.inputManager.consumeResetPressed()) {
        if (this.onlineRole === 'none' || this.onlineRole === 'bot') {
          this.performRestart();
        }
      }
      if (deps.inputManager.consumeSettingsPressed()) {
        deps.onSettingsRequested();
        this.drainInputs();
        deps.fixedTimestep.reset();
      } else {
        deps.fixedTimestep.advance(
          rawDeltaMs,
          this.onFixedStep,
          this.onHitStopRender,
        );
      }
    }

    if (!this.hitStopRenderedThisFrame) {
      this.renderFrame();
    }

    this.updateDebugState();
    this.frameHandle = requestAnimationFrame(this.frameLoop);
  };

  private readonly onAttractStep = (dtSec: number): number => {
    const deps = this.deps;
    deps.physicsWorld.applyInput(this.inputState);
    deps.physicsWorld.applySecondPlayerInput(this.p2InputState);
    const stepOut = deps.physicsWorld.step(
      dtSec,
      VELOCITY_ITERATIONS,
      POSITION_ITERATIONS,
    );
    drainStepOutput(this.buffers, stepOut);
    return 0;
  };

  private readonly onHitStopRender = (clampedDeltaMs: number): void => {
    this.hitStopRenderedThisFrame = true;
    this.deps.arenaScene.renderHitStopEffects(clampedDeltaMs);
  };

  private readonly onFixedStep = (dtSec: number): number => {
    const deps = this.deps;
    const { physicsWorld, duelManager } = deps;

    if (this.onlineRole === 'guest') {
      return this.onGuestFixedStep(dtSec);
    }

    const sandbox = deps.isSandbox();
    const training = deps.isTraining();
    const fighting = sandbox || training || duelManager.phase === 'fight';

    const manager = deps.inputManager;
    manager.pollInput(this.inputState);
    if (training) {
      const dummyCtrl = deps.trainingDummy;
      if (dummyCtrl !== null) {
        if (fighting) {
          dummyCtrl.update(
            dtSec,
            physicsWorld.player2,
            physicsWorld.player,
            physicsWorld._mapState,
            this.p2InputState,
          );
        } else {
          this.clearActionInput(this.p2InputState);
        }
        // A sandbag knocked into a pit / lava respawns without ending the round.
        if (dummyCtrl.takeReviveRequest()) {
          physicsWorld.resetPlayersForDuel();
        }
      } else {
        this.clearActionInput(this.p2InputState);
      }
    } else if (this.onlineRole === 'host' && this.onlineClient !== null) {
      this.onlineClient.consumeRemoteInput(this.p2InputState);
    } else if (this.onlineRole === 'bot' && this.botAi !== null) {
      if (fighting) {
        this.botAi.update(dtSec, physicsWorld.player2, physicsWorld.player, this.p2InputState);
      } else {
        this.clearActionInput(this.p2InputState);
      }
    } else {
      manager.pollSecondPlayerInput(this.p2InputState);
    }

    if (fighting) {
      this.applyWeaponCycle(0, this.inputState);
      if (!sandbox) {
        this.applyWeaponCycle(1, this.p2InputState);
      }
    } else {
      this.clearActionInput(this.inputState);
      this.clearActionInput(this.p2InputState);
    }

    physicsWorld.applyInput(this.inputState);
    physicsWorld.applySecondPlayerInput(this.p2InputState);
    const stepOut = physicsWorld.step(
      dtSec,
      VELOCITY_ITERATIONS,
      POSITION_ITERATIONS,
    );

    if (!sandbox && !training) {
      const p1 = physicsWorld.player;
      const p2 = physicsWorld.player2;
      const duelUpdate = duelManager.update(
        dtSec,
        !p1.dead && p1.hp > 0,
        p2 !== null && !p2.dead && p2.hp > 0,
      );
      if (duelUpdate !== null) {
        if (duelUpdate.roundEnded) {
          deps.onRoundEnded(duelManager.roundNumber, duelUpdate.roundWinner);
        }
        if (duelUpdate.nextRoundStarted) {
          physicsWorld.resetPlayersForDuel();
          deps.onNextRoundStarted(duelManager.roundNumber);
        }
        if (duelUpdate.matchEnded) {
          deps.onMatchEnded(duelUpdate.matchWinner);
        }
      }
    }

    drainStepOutput(this.buffers, stepOut);
    this.handleStepAudio(stepOut);
    if (training) {
      this.updateTrainingCombo(dtSec, stepOut);
    }

    if (this.onlineRole === 'host' && this.onlineClient !== null) {
      this.broadcastHostStep(stepOut);
    }

    this.totalFixedSteps += 1;
    return stepOut.hitStopTriggeredMs;
  };

  /** Training combo counter: hits on the sandbag decay after 2.5 s idle. */
  private updateTrainingCombo(
    dtSec: number,
    stepOut: PhysicsStepOutput,
  ): void {
    const p2 = this.deps.physicsWorld.player2;
    let landed = 0;
    let damage = 0;
    const count = stepOut.damageEventCount;
    for (let i = 0; i < count; i++) {
      const ev = stepOut.damageEvents[i];
      if (
        p2 !== null &&
        ev.targetFighterId === p2.fighterId &&
        ev.amount > 0
      ) {
        landed += 1;
        damage += ev.amount;
      }
    }
    if (landed > 0) {
      this.comboHits += landed;
      this.comboDamage += damage;
      this.comboTimerSec = 2.5;
    } else if (this.comboTimerSec > 0) {
      this.comboTimerSec -= dtSec;
      if (this.comboTimerSec <= 0) {
        this.comboHits = 0;
        this.comboDamage = 0;
      }
    }
    this.deps.onComboUpdate(this.comboHits, this.comboDamage);
  }

  private clearActionInput(input: InputState): void {
    input.moveX = 0;
    input.jumpPressed = false;
    input.swingTriggered = false;
    input.skillTriggered = false;
    input.ultimateTriggered = false;
    input.weaponCycle = 0;
    input.weaponSlotPressed = 0;
  }

  private packFighterFlags(f: RagdollFighter | null): number {
    if (f === null) return 0;
    let flags = 0;
    if (f.dead) flags |= FLAG_DEAD;
    if (f.parryTimerSec > 0) flags |= FLAG_PARRY;
    if (f.stunTimerSec > 0) flags |= FLAG_STUN;
    if (f.megaBonkTimerSec > 0) flags |= FLAG_MEGA_BONK;
    if (f.invulnTimerSec > 0) flags |= FLAG_INVULN;
    return flags;
  }

  private broadcastHostStep(stepOut: PhysicsStepOutput): void {
    const client = this.onlineClient;
    if (client === null) return;
    const { physicsWorld, duelManager } = this.deps;

    for (let i = 0; i < stepOut.impactCount; i++) {
      client.sendImpactEvent(stepOut.impacts[i], stepOut.hitStopTriggeredMs);
    }
    for (let i = 0; i < stepOut.hazardEventCount; i++) {
      client.sendHazardEvent(stepOut.hazardEvents[i]);
    }
    for (let i = 0; i < stepOut.damageEventCount; i++) {
      client.sendDamageEvent(stepOut.damageEvents[i]);
    }
    if (stepOut.swingTriggeredThisStep) {
      client.sendAudioCue(
        WEAPON_SWING_SFX[stepOut.swingWeaponId] ?? 'swing_knight_sword',
      );
    }
    if (stepOut.projectileFiredThisStep) {
      client.sendAudioCue('projectile_shot');
    }
    if (stepOut.ultimateFiredThisStep) {
      client.sendAudioCue('ultimate');
    }
    if (stepOut.skillFiredThisStep) {
      client.sendAudioCue(
        stepOut.skillWeaponId === 'frying_pan' ? 'skill_bonk' : 'skill_generic',
      );
    }
    if (stepOut.knockdownThisStep) {
      client.sendAudioCue('ko');
    }

    this.hostSendStride += 1;
    if (this.hostSendStride < 2) {
      return;
    }
    this.hostSendStride = 0;
    this.hostSnapTick = (this.hostSnapTick + 1) & 0xffff;

    const p1 = physicsWorld.player;
    const p2 = physicsWorld.player2;
    const snap = this.hostSnapState;
    snap.tick = this.hostSnapTick;
    snap.duelPhase = duelManager.phase;
    snap.round = duelManager.roundNumber;
    snap.p1Wins = duelManager.p1Wins;
    snap.p2Wins = duelManager.p2Wins;
    snap.roundWinner = duelManager.roundWinner;
    snap.matchWinner = duelManager.matchWinner;
    snap.countdownSec = duelManager.countdownRemainingSec;
    snap.fightAnnounceSec = duelManager.fightAnnounceSec;
    snap.p1Hp = p1.hp;
    snap.p1MaxHp = p1.maxHp;
    snap.p2Hp = p2?.hp ?? 0;
    snap.p2MaxHp = p2?.maxHp ?? 100;
    snap.p1UltimateGauge = p1.ultimateGauge;
    snap.p2UltimateGauge = p2?.ultimateGauge ?? 0;
    snap.p1SkillCooldownSec = p1.skillCooldownSec;
    snap.p2SkillCooldownSec = p2?.skillCooldownSec ?? 0;
    snap.p1SkillCooldownMaxSec = p1.weaponSkillCooldownSec;
    snap.p2SkillCooldownMaxSec = p2?.weaponSkillCooldownSec ?? 5;
    snap.p1WeaponId = p1.weaponId;
    snap.p2WeaponId = p2?.weaponId ?? 'knight_sword';
    snap.p1Flags = this.packFighterFlags(p1);
    snap.p2Flags = this.packFighterFlags(p2);
    snap.p1ActiveUltimate = p1.activeUltimate;
    snap.p2ActiveUltimate = p2?.activeUltimate ?? null;
    snap.barrelMask = physicsWorld.getBarrelAliveMask();
    snap.projectileCount = 0;
    snap.activeMapIdx = NET_MAP_ORDER.indexOf(physicsWorld.activeMap.id);

    physicsWorld.writeNetPose(this.hostPoseScratch);
    client.sendSnapshot(snap, this.hostPoseScratch, physicsWorld.activeProjectiles);
  }

  private onGuestFixedStep(dtSec: number): number {
    const deps = this.deps;
    const client = this.onlineClient;
    const interp = this.interpolator;
    const manager = deps.inputManager;
    manager.pollInput(this.inputState);

    if (client !== null) {
      const snap = client.latestSnapshotState;
      const guestMap = NET_MAP_ORDER[snap.activeMapIdx];
      if (
        guestMap !== undefined &&
        guestMap !== deps.arenaScene.activeMapId
      ) {
        deps.arenaScene.setActiveMapById(guestMap as MapId);
      }
      const fighting = snap.duelPhase === 'fight';
      if (fighting) {
        const p2Torso = deps.physicsWorld.player2?.bodies.torso;
        let aimAngle = this.guestLastAimRad;
        if (p2Torso !== undefined) {
          const p2Pos = p2Torso.getPosition();
          aimAngle = Math.atan2(
            this.inputState.pointerWorldY - (p2Pos.y + 0.3),
            this.inputState.pointerWorldX - p2Pos.x,
          );
        }
        this.guestSendInput.autoAim = false;
        this.guestSendInput.aimActive = true;
        this.guestSendInput.aimAngleRad = aimAngle;
        this.guestSendInput.moveX = this.inputState.moveX;
        if (this.inputState.jumpPressed) this.guestSendInput.jumpPressed = true;
        if (this.inputState.swingTriggered) this.guestSendInput.swingTriggered = true;
        if (this.inputState.skillTriggered) this.guestSendInput.skillTriggered = true;
        if (this.inputState.ultimateTriggered) this.guestSendInput.ultimateTriggered = true;
        if (this.inputState.weaponCycle !== 0) {
          this.guestSendInput.weaponCycle = this.inputState.weaponCycle;
        }
        const aimDelta = Math.abs(aimAngle - this.guestLastAimRad);
        const hasTrigger =
          this.guestSendInput.jumpPressed ||
          this.guestSendInput.swingTriggered ||
          this.guestSendInput.skillTriggered ||
          this.guestSendInput.ultimateTriggered ||
          this.guestSendInput.weaponCycle !== 0 ||
          this.guestSendInput.moveX !== this.guestLastMoveX ||
          aimDelta >= 0.04;
        this.guestSendStride += 1;
        if (hasTrigger || this.guestSendStride >= 2) {
          this.guestSendStride = 0;
          this.guestLastMoveX = this.guestSendInput.moveX;
          this.guestLastAimRad = aimAngle;
          client.sendInput(this.guestSendInput);
          this.clearActionInput(this.guestSendInput);
        }
      } else {
        this.clearActionInput(this.inputState);
        this.clearActionInput(this.guestSendInput);
      }

      const nowMs = performance.now();
      if (client.consumeNewSnapshot() && interp !== null) {
        interp.push(nowMs, client.latestSnapshotPose);
        deps.physicsWorld.applyBarrelAliveMask(snap.barrelMask);
        deps.physicsWorld.syncGuestFighterMeta(
          0,
          snap.p1Hp,
          snap.p1MaxHp,
          snap.p1UltimateGauge,
          snap.p1SkillCooldownSec,
          snap.p1SkillCooldownMaxSec,
          snap.p1WeaponId,
          snap.p1Flags,
          snap.p1ActiveUltimate,
        );
        deps.physicsWorld.syncGuestFighterMeta(
          1,
          snap.p2Hp,
          snap.p2MaxHp,
          snap.p2UltimateGauge,
          snap.p2SkillCooldownSec,
          snap.p2SkillCooldownMaxSec,
          snap.p2WeaponId,
          snap.p2Flags,
          snap.p2ActiveUltimate,
        );

        if (snap.duelPhase === 'match_over' && !this.lastGuestMatchEnded) {
          this.lastGuestMatchEnded = true;
          deps.onMatchEnded(snap.matchWinner);
        } else if (snap.duelPhase !== 'match_over') {
          this.lastGuestMatchEnded = false;
        }
      }

      if (interp !== null && interp.sample(nowMs, this.guestPoseScratch)) {
        deps.physicsWorld.applyNetPose(this.guestPoseScratch, dtSec);
      }

      const hitStop = this.drainGuestNetEvents(client);
      this.totalFixedSteps += 1;
      return hitStop;
    }

    this.totalFixedSteps += 1;
    return 0;
  }

  private drainGuestNetEvents(client: OnlineClient): number {
    let hitStopMs = 0;
    const count = client.queuedEventCount;
    for (let i = 0; i < count; i++) {
      const ev = client.getQueuedEvent(i);
      if (ev.kind === 'impact') {
        if (this.buffers.impactCount < IMPACT_BUFFER_CAPACITY) {
          const dst = this.buffers.impacts[this.buffers.impactCount];
          dst.worldX = ev.worldX;
          dst.worldY = ev.worldY;
          dst.intensity = (Number(ev.hazardId) || 50) / 50;
          dst.targetFighterId = ev.targetFighterId;
          dst.damage = ev.value;
          dst.isCrit = ev.isCrit;
          dst.relSpeed = ev.relSpeed;
          dst.killedTarget = ev.killedTarget;
          this.buffers.impactCount += 1;
        }
        hitStopMs = Math.max(hitStopMs, ev.hitStopMs);
        this.deps.audioManager.playSfx('hit', ev.isCrit ? { rate: 0.78, volumeScale: 1.2 } : undefined);
      } else if (ev.kind === 'hazard') {
        if (this.buffers.hazardCount < HAZARD_BUFFER_CAPACITY) {
          const dst = this.buffers.hazards[this.buffers.hazardCount];
          dst.kind = ev.hazardKind;
          dst.worldX = ev.worldX;
          dst.worldY = ev.worldY;
          dst.intensity = ev.value;
          dst.fighterId = ev.targetFighterId;
          dst.hazardId = ev.hazardId;
          dst.dirX = ev.dirX;
          this.buffers.hazardCount += 1;
        }
      } else if (ev.kind === 'damage') {
        if (this.buffers.damageCount < DAMAGE_BUFFER_CAPACITY) {
          const dst = this.buffers.damages[this.buffers.damageCount];
          dst.worldX = ev.worldX;
          dst.worldY = ev.worldY;
          dst.amount = ev.value;
          dst.isCrit = ev.isCrit;
          dst.isPlayerTarget = ev.isPlayerTarget;
          dst.targetFighterId = ev.targetFighterId;
          this.buffers.damageCount += 1;
        }
      } else if (ev.kind === 'audio') {
        if (ev.audioCue === 'ko') {
          this.deps.audioManager.playSfx('death');
          this.deps.fixedTimestep.triggerSlowMo(KO_SLOW_MO_DURATION_SEC, KO_SLOW_MO_SCALE);
        } else if (ev.audioCue === 'skill_bonk') {
          this.deps.audioManager.playSfx('swing_frying_pan', { rate: 1.55, volumeScale: 1.35 });
          this.deps.audioManager.playSfx('hit', { rate: 1.4 });
        } else if (ev.audioCue === 'skill_generic') {
          this.deps.audioManager.playSfx('swing_knight_sword', { rate: 0.72, volumeScale: 1.1 });
        } else if (ev.audioCue === 'ultimate') {
          this.deps.audioManager.playSfx('swing_knight_sword', { rate: 0.5, volumeScale: 1.35 });
        } else if (ev.audioCue === 'projectile_shot') {
          this.deps.audioManager.playSfx('swing_grenade_launcher', { rate: 0.9 });
        } else {
          this.deps.audioManager.playSfx(ev.audioCue as SfxId);
        }
      }
    }
    client.clearQueuedEvents();
    return hitStopMs;
  }

  private applyWeaponCycle(slot: 0 | 1, input: InputState): void {
    const deps = this.deps;
    let nextDef = null;
    if (input.weaponCycle !== 0) {
      nextDef = deps.weaponSystem.cycle(slot, input.weaponCycle);
      input.weaponCycle = 0;
    } else if (input.weaponSlotPressed >= 1 && input.weaponSlotPressed <= 3) {
      nextDef = deps.weaponSystem.setActiveIndex(slot, input.weaponSlotPressed - 1);
      input.weaponSlotPressed = 0;
    }
    if (nextDef === null) {
      return;
    }
    deps.physicsWorld.equipWeapon(slot, nextDef);
    deps.arenaScene.applyWeaponHudImmediate(slot, nextDef.id);
    deps.audioManager.playSfx('ui_click');
  }

  private handleStepAudio(stepOut: PhysicsStepOutput): void {
    const deps = this.deps;
    for (let i = 0; i < this.buffers.hazardCount; i++) {
      if (this.buffers.hazards[i].kind === 'parry') {
        deps.fixedTimestep.triggerSlowMo(0.15, 0.35);
        break;
      }
    }
    const blast = hasBlastHazard(this.buffers);
    const crit = blast || hasCritImpact(this.buffers);

    if (stepOut.swingTriggeredThisStep) {
      deps.audioManager.playSfx(
        WEAPON_SWING_SFX[stepOut.swingWeaponId] ?? 'swing_knight_sword',
      );
    }
    if (stepOut.projectileFiredThisStep) {
      deps.audioManager.playSfx('swing_grenade_launcher', { rate: 0.9 });
    }
    if (stepOut.ultimateFiredThisStep) {
      deps.audioManager.playSfx(
        WEAPON_SWING_SFX[stepOut.ultimateWeaponId] ?? 'swing_knight_sword',
        { rate: 0.5, volumeScale: 1.35 },
      );
    }
    if (stepOut.skillFiredThisStep) {
      if (stepOut.skillWeaponId === 'frying_pan') {
        deps.audioManager.playSfx('swing_frying_pan', {
          rate: 1.55,
          volumeScale: 1.35,
        });
        deps.audioManager.playSfx('hit', { rate: 1.4 });
      } else {
        deps.audioManager.playSfx(
          WEAPON_SWING_SFX[stepOut.skillWeaponId] ?? 'swing_knight_sword',
          { rate: 0.72, volumeScale: 1.1 },
        );
      }
    }
    if (this.buffers.impactCount > 0 || blast) {
      let maxDamage = 0;
      for (let i = 0; i < this.buffers.impactCount; i++) {
        maxDamage = Math.max(maxDamage, this.buffers.impacts[i].damage);
      }
      const options =
        crit || maxDamage >= 25
          ? { rate: 0.78, volumeScale: 1.2 }
          : maxDamage > 0 && maxDamage < 8
            ? { rate: 1.24, volumeScale: 0.78 }
            : { rate: 1.0, volumeScale: 1.0 };
      deps.audioManager.playSfx('hit', options);
    }
    if (stepOut.knockdownThisStep) {
      deps.audioManager.playSfx('death');
      deps.fixedTimestep.triggerSlowMo(KO_SLOW_MO_DURATION_SEC, KO_SLOW_MO_SCALE);
    }
  }

  private performRestart(): void {
    this.resetForRestart();
    this.deps.onRestartRequested();
    this.deps.fixedTimestep.reset();
  }

  private renderFrame(): void {
    const deps = this.deps;
    this.syncCombatRenderState();
    deps.arenaScene.render(
      deps.physicsWorld,
      this.inputState,
      this.buffers.impacts,
      this.buffers.impactCount,
      this.smoothedFps,
      deps.combatRenderState,
    );
  }

  private syncCombatRenderState(): void {
    const deps = this.deps;
    const state = deps.combatRenderState;
    const physicsWorld = deps.physicsWorld;
    const duelManager = deps.duelManager;

    if (this.onlineRole === 'guest' && this.onlineClient !== null) {
      const snap = this.onlineClient.latestSnapshotState;
      const p1Def = WEAPONS[snap.p1WeaponId];
      const p2Def = WEAPONS[snap.p2WeaponId];
      state.player1Hp = snap.p1Hp;
      state.player1MaxHp = snap.p1MaxHp;
      state.player2Hp = snap.p2Hp;
      state.player2MaxHp = snap.p2MaxHp;
      state.player1WeaponId = snap.p1WeaponId;
      state.player2WeaponId = snap.p2WeaponId;
      state.player1Loadout = deps.weaponSystem.getLoadout(0);
      state.player2Loadout = deps.weaponSystem.getLoadout(1);
      state.player1UltimateId = p1Def.ultimate;
      state.player2UltimateId = p2Def.ultimate;
      state.player1UltimateGauge = snap.p1UltimateGauge;
      state.player2UltimateGauge = snap.p2UltimateGauge;
      state.player1SkillId = p1Def.skill;
      state.player2SkillId = p2Def.skill;
      state.player1SkillCooldownSec = snap.p1SkillCooldownSec;
      state.player2SkillCooldownSec = snap.p2SkillCooldownSec;
      state.player1SkillCooldownMaxSec = snap.p1SkillCooldownMaxSec;
      state.player2SkillCooldownMaxSec = snap.p2SkillCooldownMaxSec;
      state.duelRound = snap.round;
      state.duelP1Wins = snap.p1Wins;
      state.duelP2Wins = snap.p2Wins;
      state.duelPhase = snap.duelPhase;
      state.duelCountdownSec = snap.countdownSec;
      state.duelFightAnnounceSec = snap.fightAnnounceSec;
      state.duelRoundWinner = snap.roundWinner;
      state.duelMatchWinner = snap.matchWinner;
      state.hazardEvents = this.buffers.hazards;
      state.hazardEventCount = this.buffers.hazardCount;
      state.damageEvents = this.buffers.damages;
      state.damageEventCount = this.buffers.damageCount;
      state.activeProjectiles = this.onlineClient.latestSnapshotProjectiles;
      state.slowMoActive = deps.fixedTimestep.isSlowMoActive;
      state.onlinePingMs = this.onlineClient.rttMs;
      state.onlineOpponentLabel = null;
      state.onlineDisconnected = this.onlineDisconnected;
      return;
    }

    state.player1Hp = physicsWorld.player.hp;
    state.player1MaxHp = physicsWorld.player.maxHp;
    state.player2Hp = physicsWorld.player2?.hp ?? 0;
    state.player2MaxHp = physicsWorld.player2?.maxHp ?? 1;
    state.player1WeaponId = physicsWorld.player.weaponId;
    state.player2WeaponId = physicsWorld.player2?.weaponId ?? physicsWorld.player.weaponId;
    state.player1Loadout = deps.weaponSystem.getLoadout(0);
    state.player2Loadout = deps.weaponSystem.getLoadout(1);
    state.player1UltimateId = deps.weaponSystem.getActiveWeapon(0).ultimate;
    state.player2UltimateId = deps.weaponSystem.getActiveWeapon(1).ultimate;
    state.player1UltimateGauge = physicsWorld.player.ultimateGauge;
    state.player2UltimateGauge = physicsWorld.player2?.ultimateGauge ?? 0;
    state.player1SkillId = physicsWorld.player.weaponSkillId;
    state.player2SkillId =
      physicsWorld.player2?.weaponSkillId ?? physicsWorld.player.weaponSkillId;
    state.player1SkillCooldownSec = physicsWorld.player.skillCooldownSec;
    state.player2SkillCooldownSec =
      physicsWorld.player2?.skillCooldownSec ?? 0;
    state.player1SkillCooldownMaxSec =
      Math.max(0.001, physicsWorld.player.weaponSkillCooldownSec);
    state.player2SkillCooldownMaxSec = Math.max(
      0.001,
      physicsWorld.player2?.weaponSkillCooldownSec ??
        physicsWorld.player.weaponSkillCooldownSec,
    );
    state.duelRound = duelManager.roundNumber;
    state.duelP1Wins = duelManager.p1Wins;
    state.duelP2Wins = duelManager.p2Wins;
    state.duelPhase = duelManager.phase;
    state.duelCountdownSec = duelManager.countdownRemainingSec;
    state.duelFightAnnounceSec = duelManager.fightAnnounceSec;
    state.duelRoundWinner = duelManager.roundWinner;
    state.duelMatchWinner = duelManager.matchWinner;
    state.hazardEvents = this.buffers.hazards;
    state.hazardEventCount = this.buffers.hazardCount;
    state.damageEvents = this.buffers.damages;
    state.damageEventCount = this.buffers.damageCount;
    state.activeProjectiles = physicsWorld.activeProjectiles;
    state.slowMoActive = deps.fixedTimestep.isSlowMoActive;
    state.onlinePingMs =
      this.onlineRole === 'host' && this.onlineClient !== null
        ? this.onlineClient.rttMs
        : undefined;
    state.onlineOpponentLabel =
      this.botLabel ?? (this.onlineRole === 'bot' ? 'BOT' : null);
    state.onlineDisconnected = this.onlineDisconnected;
  }

  private updateDebugState(): void {
    const deps = this.deps;
    const world = deps.physicsWorld;
    const debug = this.debugState;
    const playerTorsoPos = world.player.bodies.torso.getPosition();

    debug.fps = Math.round(this.smoothedFps * 10) / 10;
    debug.playerX = playerTorsoPos.x;
    debug.playerY = playerTorsoPos.y;
    debug.hitStopActive = deps.fixedTimestep.hitStopRemainingMs > 0;
    debug.fixedSteps = this.totalFixedSteps;
    debug.activeRagdolls = world.allFighters.length;
    debug.bodyCount = world.getBodySnapshotCount();
    debug.mode = world.arenaMode;
    debug.playerHp = world.player.hp;
    debug.playerMaxHp = world.player.maxHp;
    const p2 = world.player2;
    if (p2 !== null) {
      debug.player2Hp = p2.hp;
      debug.player2MaxHp = p2.maxHp;
    }
    debug.player1WeaponId = world.player.weaponId;
    debug.player2WeaponId = p2?.weaponId ?? world.player.weaponId;
    debug.duelPhase = deps.duelManager.phase;
    debug.duelRound = deps.duelManager.roundNumber;
    debug.duelP1Wins = deps.duelManager.p1Wins;
    debug.duelP2Wins = deps.duelManager.p2Wins;
    debug.slowMoActive = deps.fixedTimestep.isSlowMoActive;
    debug.audioMuted = deps.audioManager.isMuted;
    debug.audioUnlocked = deps.audioManager.isUnlocked;
    debug.activeParticles = deps.arenaScene.activeParticleCount;
    debug.activeDamagePopups = deps.arenaScene.activeDamagePopupCount;
  }
}
