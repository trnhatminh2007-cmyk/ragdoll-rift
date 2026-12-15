import type { WeaponId } from '../config/weapons';
import { createEmptyInputState, type InputState } from '../core/InputManager';
import type {
  DamageEvent,
  HazardEvent,
  ImpactEvent,
  ProjectileState,
} from '../core/PhysicsWorldTypes';
import {
  createEmptyDecodedNetEvent,
  createEmptyNetSnapshotState,
  decodeInputPacket,
  decodeNetEventPacket,
  decodeSnapshotPacket,
  encodeAudioNetEvent,
  encodeDamageNetEvent,
  encodeHazardNetEvent,
  encodeImpactNetEvent,
  encodeInputPacket,
  encodeSnapshotPacket,
  EVENT_PACKET_BYTES,
  INPUT_PACKET_BYTES,
  NET_MAX_PROJECTILES,
  NET_POSE_FLOATS,
  PKT_EVENT,
  PKT_INPUT,
  PKT_SNAPSHOT,
  SNAPSHOT_MAX_BYTES,
  type ClientControlMsg,
  type DecodedNetEvent,
  type NetSnapshotState,
  type OnlineRole,
  type ServerControlMsg,
} from './protocol';

export type OnlineConnectionState =
  | 'idle'
  | 'queueing'
  | 'room_wait'
  | 'loadout'
  | 'playing'
  | 'disconnected';

export interface OnlineClientCallbacks {
  onStateChange?(state: OnlineConnectionState): void;
  onRoomCreated?(code: string): void;
  onMatched?(role: OnlineRole, roomCode: string): void;
  onOpponentLoadout?(
    weapons: readonly [WeaponId, WeaponId, WeaponId],
    ready: boolean,
  ): void;
  onMatchStart?(
    p1Weapons: readonly [WeaponId, WeaponId, WeaponId],
    p2Weapons: readonly [WeaponId, WeaponId, WeaponId],
  ): void;
  onOpponentRematch?(): void;
  onRematchStart?(): void;
  onOpponentLeft?(): void;
  onError?(code: string, message: string): void;
}

export interface OnlineClientOptions {
  baseWsUrl?: string;
  createSocket?: (url: string) => WebSocket;
}

const DEFAULT_PROD_WS_URL = 'wss://wobble-brawl-pvp.wobble-brawl.workers.dev';
const DEFAULT_DEV_WS_URL = 'ws://127.0.0.1:8787';
const MAX_QUEUED_EVENTS = 64;
const PING_INTERVAL_MS = 2000;

export function resolvePvpWsBaseUrl(): string {
  const envUrl = (
    import.meta as unknown as { env?: Record<string, string | undefined> }
  ).env?.VITE_PVP_WS_URL;
  if (typeof envUrl === 'string' && envUrl.trim().length > 0) {
    return envUrl.trim().replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]') {
      return DEFAULT_DEV_WS_URL;
    }
  }
  return DEFAULT_PROD_WS_URL;
}

function createProjectileScratchPool(): ProjectileState[] {
  const arr: ProjectileState[] = [];
  for (let i = 0; i < NET_MAX_PROJECTILES; i++) {
    arr.push({
      active: false,
      kind: 'grenade',
      owner: 0,
      ownerFighterId: 0,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radiusM: 0.34,
      damage: 0,
      impulse: 0,
      blastRadiusM: 0,
      gravityScale: 0,
      lifeSec: 0,
      maxLifeSec: 1,
      bouncesLeft: 0,
      boomerangSec: 0,
      hitsLeft: 1,
      slowSec: 0,
      healOwner: 0,
      pullRadiusM: 0,
      pullStrength: 0,
      hitCooldownSec: 0,
    });
  }
  return arr;
}

/**
 * WebSocket client for Ragdoll Rift Online PvP.
 * Handles matchmaking queue, 4-char private rooms, ping RTT measurement,
 * and zero-allocation binary input/snapshot/event transport.
 */
export class OnlineClient {
  private readonly baseWsUrl: string;
  private readonly createSocket: (url: string) => WebSocket;
  private callbacks: OnlineClientCallbacks = {};

  private ws: WebSocket | null = null;
  private _state: OnlineConnectionState = 'idle';
  private _role: OnlineRole | null = null;
  private _roomCode = '';
  private _rttMs = 0;
  private pingTimerHandle: number | null = null;
  private inputSeq = 0;
  private intentClose = false;

  // Preallocated send buffers (zero alloc in combat hot path).
  private readonly inputBuf = new ArrayBuffer(INPUT_PACKET_BYTES);
  private readonly inputView = new DataView(this.inputBuf);
  private readonly snapBuf = new ArrayBuffer(SNAPSHOT_MAX_BYTES);
  private readonly snapView = new DataView(this.snapBuf);
  private readonly eventBuf = new ArrayBuffer(EVENT_PACKET_BYTES);
  private readonly eventView = new DataView(this.eventBuf);

  // Preallocated receive state (zero alloc in combat hot path).
  readonly remoteInput: InputState = createEmptyInputState();
  private hasPendingInput = false;
  private remoteJumpLatch = false;
  private remoteSwingLatch = false;
  private remoteSkillLatch = false;
  private remoteUltimateLatch = false;
  private remoteWeaponCycleLatch: -1 | 0 | 1 = 0;

  readonly latestSnapshotState: NetSnapshotState = createEmptyNetSnapshotState();
  readonly latestSnapshotPose = new Float32Array(NET_POSE_FLOATS);
  readonly latestSnapshotProjectiles: ProjectileState[] =
    createProjectileScratchPool();
  private hasNewSnapshot = false;
  private lastSnapshotRecvMs = 0;

  private readonly eventPool: DecodedNetEvent[] = Array.from(
    { length: MAX_QUEUED_EVENTS },
    () => createEmptyDecodedNetEvent(),
  );
  private eventCount = 0;

  constructor(options: OnlineClientOptions = {}) {
    this.baseWsUrl = (options.baseWsUrl ?? resolvePvpWsBaseUrl()).replace(
      /\/+$/,
      '',
    );
    this.createSocket =
      options.createSocket ?? ((url: string) => new WebSocket(url));
  }

  get state(): OnlineConnectionState {
    return this._state;
  }

  get role(): OnlineRole | null {
    return this._role;
  }

  get roomCode(): string {
    return this._roomCode;
  }

  get rttMs(): number {
    return this._rttMs;
  }

  get lastSnapshotAtMs(): number {
    return this.lastSnapshotRecvMs;
  }

  setCallbacks(callbacks: OnlineClientCallbacks): void {
    this.callbacks = callbacks;
  }

  joinQueue(): void {
    this.resetSessionState('queueing');
    this.connectSocket(`${this.baseWsUrl}/ws/queue`, 'queue');
  }

  createRoom(): void {
    this.resetSessionState('room_wait');
    this.connectSocket(`${this.baseWsUrl}/ws/room/create`, 'room');
  }

  joinRoom(rawCode: string, roleHint?: OnlineRole): void {
    const code = rawCode
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 4);
    if (code.length !== 4) {
      this.callbacks.onError?.('INVALID_ROOM_CODE', 'Enter a 4-character room code.');
      return;
    }
    this.resetSessionState('room_wait');
    this._roomCode = code;
    const suffix = roleHint ? `?role=${roleHint}` : '';
    this.connectSocket(`${this.baseWsUrl}/ws/room/${code}${suffix}`, 'room');
  }

  sendLoadoutReady(weapons: readonly [WeaponId, WeaponId, WeaponId]): void {
    this.sendControl({
      type: 'loadout_ready',
      weapons: [weapons[0], weapons[1], weapons[2]],
    });
  }

  sendRematch(): void {
    this.sendControl({ type: 'rematch' });
  }

  markPlaying(): void {
    this.setState('playing');
  }

  markLoadout(): void {
    this.setState('loadout');
  }

  sendInput(input: Readonly<InputState>): void {
    if (this.ws === null || this.ws.readyState !== 1) {
      return;
    }
    this.inputSeq = (this.inputSeq + 1) & 0xff;
    encodeInputPacket(this.inputSeq, input, this.inputView);
    try {
      this.ws.send(this.inputBuf);
    } catch {
      // Ignore send on closing socket.
    }
  }

  sendSnapshot(
    state: Readonly<NetSnapshotState>,
    pose42: Readonly<Float32Array>,
    projectiles: readonly ProjectileState[],
  ): void {
    if (this.ws === null || this.ws.readyState !== 1) {
      return;
    }
    const bytes = encodeSnapshotPacket(state, pose42, projectiles, this.snapView);
    try {
      this.ws.send(new Uint8Array(this.snapBuf, 0, bytes));
    } catch {
      // Ignore send on closing socket.
    }
  }

  sendImpactEvent(ev: Readonly<ImpactEvent>, hitStopMs: number): void {
    if (this.ws === null || this.ws.readyState !== 1) return;
    encodeImpactNetEvent(ev, hitStopMs, this.eventView);
    this.sendRawEventBuf();
  }

  sendHazardEvent(ev: Readonly<HazardEvent>): void {
    if (this.ws === null || this.ws.readyState !== 1) return;
    encodeHazardNetEvent(ev, this.eventView);
    this.sendRawEventBuf();
  }

  sendDamageEvent(ev: Readonly<DamageEvent>): void {
    if (this.ws === null || this.ws.readyState !== 1) return;
    encodeDamageNetEvent(ev, this.eventView);
    this.sendRawEventBuf();
  }

  sendAudioCue(cue: string): void {
    if (this.ws === null || this.ws.readyState !== 1) return;
    encodeAudioNetEvent(cue, this.eventView);
    this.sendRawEventBuf();
  }

  private sendRawEventBuf(): void {
    try {
      this.ws?.send(this.eventBuf);
    } catch {
      // Ignore send on closing socket.
    }
  }

  /**
   * Drains latest remote P2 input into `out` (zero-alloc).
   * Preserves one-shot button latches between 30Hz network packets and 60Hz steps.
   */
  consumeRemoteInput(out: InputState): void {
    out.moveX = this.remoteInput.moveX;
    out.autoAim = this.remoteInput.autoAim;
    out.aimActive = this.remoteInput.aimActive;
    out.aimAngleRad = this.remoteInput.aimAngleRad;
    if (this.hasPendingInput) {
      out.jumpPressed = this.remoteJumpLatch;
      out.swingTriggered = this.remoteSwingLatch;
      out.skillTriggered = this.remoteSkillLatch;
      out.ultimateTriggered = this.remoteUltimateLatch;
      out.weaponCycle = this.remoteWeaponCycleLatch;
      this.remoteJumpLatch = false;
      this.remoteSwingLatch = false;
      this.remoteSkillLatch = false;
      this.remoteUltimateLatch = false;
      this.remoteWeaponCycleLatch = 0;
      this.hasPendingInput = false;
    } else {
      out.jumpPressed = false;
      out.swingTriggered = false;
      out.skillTriggered = false;
      out.ultimateTriggered = false;
      out.weaponCycle = 0;
    }
  }

  consumeNewSnapshot(): boolean {
    if (!this.hasNewSnapshot) {
      return false;
    }
    this.hasNewSnapshot = false;
    return true;
  }

  get queuedEventCount(): number {
    return this.eventCount;
  }

  getQueuedEvent(index: number): DecodedNetEvent {
    return this.eventPool[index];
  }

  clearQueuedEvents(): void {
    this.eventCount = 0;
  }

  clearCombatQueues(): void {
    this.hasPendingInput = false;
    this.remoteJumpLatch = false;
    this.remoteSwingLatch = false;
    this.remoteSkillLatch = false;
    this.remoteUltimateLatch = false;
    this.remoteWeaponCycleLatch = 0;
    this.remoteInput.moveX = 0;
    this.remoteInput.autoAim = true;
    this.remoteInput.aimActive = false;
    this.remoteInput.aimAngleRad = 0;
    this.hasNewSnapshot = false;
    this.eventCount = 0;
  }

  disconnect(): void {
    this.stopPingTimer();
    this.intentClose = true;
    if (this.ws !== null) {
      try {
        if (this._state === 'queueing') {
          this.sendControl({ type: 'leave_queue' });
        }
        this.ws.close(1000, 'client_disconnect');
      } catch {
        // Ignore
      }
      this.ws = null;
    }
    this._role = null;
    this._roomCode = '';
    this._rttMs = 0;
    this.clearCombatQueues();
    this.setState('idle');
  }

  private resetSessionState(nextState: OnlineConnectionState): void {
    this.disconnect();
    this.intentClose = false;
    this.setState(nextState);
  }

  private setState(next: OnlineConnectionState): void {
    if (this._state === next) {
      return;
    }
    this._state = next;
    this.callbacks.onStateChange?.(next);
  }

  private sendControl(msg: ClientControlMsg): void {
    if (this.ws === null || this.ws.readyState !== 1) {
      return;
    }
    try {
      this.ws.send(JSON.stringify(msg));
    } catch {
      // Ignore
    }
  }

  private connectSocket(url: string, kind: 'queue' | 'room'): void {
    let socket: WebSocket;
    try {
      socket = this.createSocket(url);
    } catch {
      this.setState('disconnected');
      this.callbacks.onError?.('CONNECTION_FAILED', 'Cannot connect to PvP server.');
      return;
    }

    socket.binaryType = 'arraybuffer';
    this.ws = socket;

    socket.onopen = () => {
      if (this.ws !== socket) return;
      this.startPingTimer();
      this.sendControl({ type: 'ping', t: Date.now() });
    };

    socket.onmessage = (event: MessageEvent) => {
      if (this.ws !== socket) return;
      if (typeof event.data === 'string') {
        this.handleControlMessage(event.data, kind);
      } else if (event.data instanceof ArrayBuffer) {
        this.handleBinaryMessage(event.data);
      }
    };

    socket.onerror = () => {
      if (this.ws !== socket) return;
      if (this._state !== 'idle' && !this.intentClose) {
        this.callbacks.onError?.('CONNECTION_ERROR', 'Connection to PvP server failed.');
      }
    };

    socket.onclose = () => {
      if (this.ws !== socket) return;
      this.stopPingTimer();
      this.ws = null;
      if (!this.intentClose && this._state !== 'idle') {
        const wasInMatch = this._state === 'playing' || this._state === 'loadout';
        this.setState('disconnected');
        if (wasInMatch) {
          this.callbacks.onOpponentLeft?.();
        }
      }
    };
  }

  private handleControlMessage(raw: string, kind: 'queue' | 'room'): void {
    let msg: ServerControlMsg;
    try {
      msg = JSON.parse(raw) as ServerControlMsg;
    } catch {
      return;
    }
    switch (msg.type) {
      case 'queued':
        this.setState('queueing');
        break;
      case 'room_created':
        this._roomCode = msg.code;
        this.setState('room_wait');
        this.callbacks.onRoomCreated?.(msg.code);
        break;
      case 'matched':
        if (kind === 'queue') {
          this.intentClose = true;
          try {
            this.ws?.close(1000, 'paired');
          } catch {
            // Ignore
          }
          this.ws = null;
          this.intentClose = false;
          this._role = msg.role;
          this._roomCode = msg.roomCode;
          this.setState('room_wait');
          this.connectSocket(
            `${this.baseWsUrl}/ws/room/${msg.roomCode}?role=${msg.role}`,
            'room',
          );
        } else {
          this._role = msg.role;
          this._roomCode = msg.roomCode;
          this.setState('loadout');
          this.callbacks.onMatched?.(msg.role, msg.roomCode);
        }
        break;
      case 'opponent_loadout':
        this.callbacks.onOpponentLoadout?.(msg.weapons, msg.ready);
        break;
      case 'match_start':
        this.setState('playing');
        this.callbacks.onMatchStart?.(msg.p1Weapons, msg.p2Weapons);
        break;
      case 'opponent_rematch':
        this.callbacks.onOpponentRematch?.();
        break;
      case 'rematch_start':
        this.setState('playing');
        this.callbacks.onRematchStart?.();
        break;
      case 'opponent_left':
        this.callbacks.onOpponentLeft?.();
        break;
      case 'pong':
        this._rttMs = Math.max(1, Math.round(Date.now() - msg.t));
        break;
      case 'error':
        this.callbacks.onError?.(msg.code, msg.message);
        break;
    }
  }

  private handleBinaryMessage(buffer: ArrayBuffer): void {
    if (buffer.byteLength < 1) {
      return;
    }
    const view = new DataView(buffer);
    const pktType = view.getUint8(0);
    if (pktType === PKT_INPUT) {
      const seq = decodeInputPacket(view, this.remoteInput);
      if (seq >= 0) {
        this.hasPendingInput = true;
        if (this.remoteInput.jumpPressed) this.remoteJumpLatch = true;
        if (this.remoteInput.swingTriggered) this.remoteSwingLatch = true;
        if (this.remoteInput.skillTriggered) this.remoteSkillLatch = true;
        if (this.remoteInput.ultimateTriggered) this.remoteUltimateLatch = true;
        if (this.remoteInput.weaponCycle !== 0) {
          this.remoteWeaponCycleLatch = this.remoteInput.weaponCycle;
        }
      }
      return;
    }
    if (pktType === PKT_SNAPSHOT) {
      if (
        decodeSnapshotPacket(
          view,
          this.latestSnapshotState,
          this.latestSnapshotPose,
          this.latestSnapshotProjectiles,
        )
      ) {
        this.hasNewSnapshot = true;
        this.lastSnapshotRecvMs =
          typeof performance !== 'undefined' ? performance.now() : Date.now();
      }
      return;
    }
    if (pktType === PKT_EVENT) {
      if (this.eventCount < MAX_QUEUED_EVENTS) {
        const slot = this.eventPool[this.eventCount];
        if (decodeNetEventPacket(view, slot)) {
          this.eventCount += 1;
        }
      }
    }
  }

  private startPingTimer(): void {
    this.stopPingTimer();
    if (typeof window === 'undefined') {
      return;
    }
    this.pingTimerHandle = window.setInterval(() => {
      this.sendControl({ type: 'ping', t: Date.now() });
    }, PING_INTERVAL_MS);
  }

  private stopPingTimer(): void {
    if (this.pingTimerHandle !== null && typeof window !== 'undefined') {
      window.clearInterval(this.pingTimerHandle);
      this.pingTimerHandle = null;
    }
  }
}
