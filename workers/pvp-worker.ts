/**
 * Ragdoll Rift Online PvP Relay Worker (Cloudflare Workers + Durable Objects).
 *
 * Uses the Durable Object WebSocket Hibernation API so rooms stay lightweight
 * and idle-free between packets:
 *  - MatchmakerQueue: FIFO quick-match queue assigning P1 (host) + P2 (guest)
 *  - MatchRoom: 2-player relay with 4-char room codes, binary packet relay,
 *    loadout/rematch handshake, per-socket rate limiting, and 30s idle cleanup.
 */

import type {
  DurableObject,
  DurableObjectNamespace,
  DurableObjectState,
  Request as CfRequest,
  Response as CfResponse,
  ResponseInit as CfResponseInit,
  WebSocket as CfWebSocket,
} from '@cloudflare/workers-types';

export interface PvpEnv {
  MATCHMAKER: DurableObjectNamespace;
  MATCH_ROOM: DurableObjectNamespace;
}

function createWsPair(): [CfWebSocket, CfWebSocket] {
  const Ctor = (
    globalThis as unknown as {
      WebSocketPair: new () => { 0: CfWebSocket; 1: CfWebSocket };
    }
  ).WebSocketPair;
  const pair = new Ctor();
  return [pair[0], pair[1]];
}

function wsUpgradeResponse(client: CfWebSocket): Response {
  const Ctor = Response as unknown as new (
    body: null,
    init: CfResponseInit,
  ) => CfResponse;
  return new Ctor(null, { status: 101, webSocket: client }) as unknown as Response;
}

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_CODE_LEN = 4;
const MAX_MSG_PER_SEC = 65;
const IDLE_CLEANUP_MS = 30_000;

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export function generateRoomCode(rng: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < ROOM_CODE_LEN; i++) {
    const idx = Math.floor(rng() * ROOM_CODE_ALPHABET.length);
    code += ROOM_CODE_ALPHABET[idx] ?? 'A';
  }
  return code;
}

export function normalizeRoomCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, ROOM_CODE_LEN);
}

export function isValidRoomCode(code: string): boolean {
  if (code.length !== ROOM_CODE_LEN) {
    return false;
  }
  for (let i = 0; i < ROOM_CODE_LEN; i++) {
    if (!ROOM_CODE_ALPHABET.includes(code[i])) {
      return false;
    }
  }
  return true;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...CORS_HEADERS,
    },
  });
}

function sendJson(ws: CfWebSocket, payload: unknown): void {
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // Ignore closed sockets.
  }
}

interface RoomSocketAttachment {
  slot: 0 | 1;
  weapons: string[] | null;
  ready: boolean;
  rematch: boolean;
}

interface RateBucket {
  windowStartMs: number;
  count: number;
}

export class MatchmakerQueue implements DurableObject {
  private readonly ctx: DurableObjectState;
  private readonly queue: CfWebSocket[] = [];

  constructor(ctx: DurableObjectState, _env: PvpEnv) {
    this.ctx = ctx;
  }

  async fetch(request: CfRequest): Promise<CfResponse> {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 }) as unknown as CfResponse;
    }
    const [client, server] = createWsPair();
    this.ctx.acceptWebSocket(server);
    this.enqueueSocket(server);
    return wsUpgradeResponse(client) as unknown as CfResponse;
  }

  private enqueueSocket(ws: CfWebSocket): void {
    this.pruneClosed();
    if (!this.queue.includes(ws)) {
      this.queue.push(ws);
    }
    sendJson(ws, { type: 'queued' });
    this.tryPair();
  }

  private pruneClosed(): void {
    for (let i = this.queue.length - 1; i >= 0; i--) {
      if (this.queue[i].readyState !== 1) {
        this.queue.splice(i, 1);
      }
    }
  }

  private tryPair(): void {
    this.pruneClosed();
    while (this.queue.length >= 2) {
      const host = this.queue.shift()!;
      const guest = this.queue.shift()!;
      const roomCode = generateRoomCode();
      sendJson(host, { type: 'matched', role: 'host', roomCode });
      sendJson(guest, { type: 'matched', role: 'guest', roomCode });
      try {
        host.close(1000, 'matched');
      } catch {
        // Ignore
      }
      try {
        guest.close(1000, 'matched');
      } catch {
        // Ignore
      }
    }
  }

  async webSocketMessage(ws: CfWebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== 'string') {
      return;
    }
    let parsed: { type?: string; t?: number } | null = null;
    try {
      parsed = JSON.parse(message) as { type?: string; t?: number };
    } catch {
      return;
    }
    if (parsed?.type === 'ping') {
      sendJson(ws, { type: 'pong', t: parsed.t ?? 0 });
    } else if (parsed?.type === 'leave_queue') {
      this.removeFromQueue(ws);
      try {
        ws.close(1000, 'left');
      } catch {
        // Ignore
      }
    }
  }

  async webSocketClose(ws: CfWebSocket): Promise<void> {
    this.removeFromQueue(ws);
  }

  async webSocketError(ws: CfWebSocket): Promise<void> {
    this.removeFromQueue(ws);
  }

  private removeFromQueue(ws: CfWebSocket): void {
    const idx = this.queue.indexOf(ws);
    if (idx >= 0) {
      this.queue.splice(idx, 1);
    }
  }
}

export class MatchRoom implements DurableObject {
  private readonly ctx: DurableObjectState;
  private readonly rateBuckets = new WeakMap<CfWebSocket, RateBucket>();
  private roomCode = '';

  constructor(ctx: DurableObjectState, _env: PvpEnv) {
    this.ctx = ctx;
  }

  async fetch(request: CfRequest): Promise<CfResponse> {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 }) as unknown as CfResponse;
    }
    const url = new URL(request.url);
    const codeParam = normalizeRoomCode(url.searchParams.get('code') ?? '');
    if (codeParam.length === ROOM_CODE_LEN) {
      this.roomCode = codeParam;
    }

    const active = this.getActiveSockets();
    if (active.length >= 2) {
      const [client, server] = createWsPair();
      server.accept();
      sendJson(server, {
        type: 'error',
        code: 'ROOM_FULL',
        message: 'Room is already full.',
      });
      server.close(1008, 'room_full');
      return wsUpgradeResponse(client) as unknown as CfResponse;
    }

    const roleParam = url.searchParams.get('role');
    let slot0Taken = false;
    let slot1Taken = false;
    for (const ws of active) {
      const att = this.readAttachment(ws);
      if (att.slot === 0) slot0Taken = true;
      if (att.slot === 1) slot1Taken = true;
    }

    let slot: 0 | 1;
    if (roleParam === 'guest' && !slot1Taken) {
      slot = 1;
    } else if (roleParam === 'host' && !slot0Taken) {
      slot = 0;
    } else {
      slot = slot0Taken ? 1 : 0;
    }

    const [client, server] = createWsPair();
    this.ctx.acceptWebSocket(server);
    this.writeAttachment(server, {
      slot,
      weapons: null,
      ready: false,
      rematch: false,
    });

    await this.ctx.storage.setAlarm(Date.now() + IDLE_CLEANUP_MS);

    const isCreate = url.searchParams.get('create') === '1';
    if (isCreate && slot === 0 && this.roomCode.length === ROOM_CODE_LEN) {
      sendJson(server, { type: 'room_created', code: this.roomCode });
    }

    const after = this.getActiveSockets();
    if (after.length === 2) {
      for (const ws of after) {
        const att = this.readAttachment(ws);
        sendJson(ws, {
          type: 'matched',
          role: att.slot === 0 ? 'host' : 'guest',
          roomCode: this.roomCode,
        });
      }
    }

    return wsUpgradeResponse(client) as unknown as CfResponse;
  }

  private getActiveSockets(): CfWebSocket[] {
    return this.ctx.getWebSockets().filter((ws) => ws.readyState === 1);
  }

  private readAttachment(ws: CfWebSocket): RoomSocketAttachment {
    const raw = ws.deserializeAttachment() as RoomSocketAttachment | null;
    if (raw !== null && (raw.slot === 0 || raw.slot === 1)) {
      return raw;
    }
    return { slot: 0, weapons: null, ready: false, rematch: false };
  }

  private writeAttachment(ws: CfWebSocket, att: RoomSocketAttachment): void {
    ws.serializeAttachment(att);
  }

  private findPeer(sender: CfWebSocket): CfWebSocket | null {
    for (const ws of this.getActiveSockets()) {
      if (ws !== sender) {
        return ws;
      }
    }
    return null;
  }

  private allowMessage(ws: CfWebSocket, nowMs: number): boolean {
    let bucket = this.rateBuckets.get(ws);
    if (bucket === undefined || nowMs - bucket.windowStartMs >= 1000) {
      bucket = { windowStartMs: nowMs, count: 1 };
      this.rateBuckets.set(ws, bucket);
      return true;
    }
    bucket.count += 1;
    return bucket.count <= MAX_MSG_PER_SEC;
  }

  async webSocketMessage(ws: CfWebSocket, message: string | ArrayBuffer): Promise<void> {
    const nowMs = Date.now();
    if (!this.allowMessage(ws, nowMs)) {
      return;
    }
    await this.ctx.storage.setAlarm(nowMs + IDLE_CLEANUP_MS);

    if (typeof message !== 'string') {
      const peer = this.findPeer(ws);
      if (peer !== null) {
        try {
          peer.send(message);
        } catch {
          // Ignore closed peer.
        }
      }
      return;
    }

    let parsed: {
      type?: string;
      t?: number;
      weapons?: unknown;
    } | null = null;
    try {
      parsed = JSON.parse(message) as {
        type?: string;
        t?: number;
        weapons?: unknown;
      };
    } catch {
      return;
    }
    if (parsed === null || typeof parsed.type !== 'string') {
      return;
    }

    if (parsed.type === 'ping') {
      sendJson(ws, { type: 'pong', t: parsed.t ?? 0 });
      return;
    }

    if (parsed.type === 'loadout_ready' && Array.isArray(parsed.weapons)) {
      const weapons = parsed.weapons
        .filter((w): w is string => typeof w === 'string')
        .slice(0, 3);
      if (weapons.length !== 3) {
        return;
      }
      const att = this.readAttachment(ws);
      att.weapons = weapons;
      att.ready = true;
      att.rematch = false;
      this.writeAttachment(ws, att);

      const peer = this.findPeer(ws);
      if (peer !== null) {
        sendJson(peer, {
          type: 'opponent_loadout',
          weapons,
          ready: true,
        });
        const peerAtt = this.readAttachment(peer);
        if (peerAtt.ready && peerAtt.weapons !== null) {
          const hostAtt = att.slot === 0 ? att : peerAtt;
          const guestAtt = att.slot === 1 ? att : peerAtt;
          const matchStart = {
            type: 'match_start',
            p1Weapons: hostAtt.weapons,
            p2Weapons: guestAtt.weapons,
          };
          sendJson(ws, matchStart);
          sendJson(peer, matchStart);
        }
      }
      return;
    }

    if (parsed.type === 'rematch') {
      const att = this.readAttachment(ws);
      att.rematch = true;
      this.writeAttachment(ws, att);
      const peer = this.findPeer(ws);
      if (peer !== null) {
        const peerAtt = this.readAttachment(peer);
        if (peerAtt.rematch) {
          att.rematch = false;
          peerAtt.rematch = false;
          this.writeAttachment(ws, att);
          this.writeAttachment(peer, peerAtt);
          sendJson(ws, { type: 'rematch_start' });
          sendJson(peer, { type: 'rematch_start' });
        } else {
          sendJson(peer, { type: 'opponent_rematch' });
        }
      }
    }
  }

  async webSocketClose(ws: CfWebSocket): Promise<void> {
    const peer = this.findPeer(ws);
    if (peer !== null) {
      sendJson(peer, { type: 'opponent_left' });
    }
    if (this.getActiveSockets().length === 0) {
      await this.ctx.storage.deleteAll();
    }
  }

  async webSocketError(ws: CfWebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }

  async alarm(): Promise<void> {
    const sockets = this.getActiveSockets();
    if (sockets.length === 0) {
      await this.ctx.storage.deleteAll();
      return;
    }
    for (const ws of sockets) {
      try {
        ws.close(1001, 'idle_timeout');
      } catch {
        // Ignore
      }
    }
    await this.ctx.storage.deleteAll();
  }
}

export default {
  async fetch(request: CfRequest, env: PvpEnv): Promise<CfResponse> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS }) as unknown as CfResponse;
    }

    const url = new URL(request.url);
    if (url.pathname === '/health') {
      return jsonResponse({ ok: true, service: 'wobble-brawl-pvp' }) as unknown as CfResponse;
    }

    if (url.pathname === '/ws/queue') {
      const id = env.MATCHMAKER.idFromName('global');
      const stub = env.MATCHMAKER.get(id);
      return stub.fetch(request);
    }

    if (url.pathname === '/ws/room/create') {
      const code = generateRoomCode();
      const id = env.MATCH_ROOM.idFromName(code);
      const stub = env.MATCH_ROOM.get(id);
      const nextUrl = new URL(request.url);
      nextUrl.searchParams.set('code', code);
      nextUrl.searchParams.set('create', '1');
      return stub.fetch(new Request(nextUrl.toString(), request as unknown as RequestInit) as unknown as CfRequest);
    }

    if (url.pathname.startsWith('/ws/room/')) {
      const rawCode = url.pathname.slice('/ws/room/'.length);
      const code = normalizeRoomCode(rawCode);
      if (!isValidRoomCode(code)) {
        return jsonResponse(
          { error: 'INVALID_ROOM_CODE', message: 'Room code must be 4 valid characters.' },
          400,
        ) as unknown as CfResponse;
      }
      const id = env.MATCH_ROOM.idFromName(code);
      const stub = env.MATCH_ROOM.get(id);
      const nextUrl = new URL(request.url);
      nextUrl.searchParams.set('code', code);
      return stub.fetch(new Request(nextUrl.toString(), request as unknown as RequestInit) as unknown as CfRequest);
    }

    return jsonResponse({ error: 'Not found' }, 404) as unknown as CfResponse;
  },
};
