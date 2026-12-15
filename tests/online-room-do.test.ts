import type {
  DurableObjectState,
  Request as CfRequest,
  WebSocket as CfWebSocket,
} from '@cloudflare/workers-types';
import { afterEach, describe, expect, it } from 'vitest';
import workerDefault, {
  generateRoomCode,
  isValidRoomCode,
  MatchmakerQueue,
  MatchRoom,
  normalizeRoomCode,
} from '../workers/pvp-worker';

class MockWebSocket {
  readyState = 1;
  accepted = false;
  attachment: unknown = null;
  readonly sent: (string | ArrayBuffer)[] = [];
  closedWith: { code?: number; reason?: string } | null = null;
  peer: MockWebSocket | null = null;

  accept(): void {
    this.accepted = true;
  }

  send(data: string | ArrayBuffer): void {
    this.sent.push(data);
  }

  close(code?: number, reason?: string): void {
    this.readyState = 3;
    this.closedWith = { code, reason };
  }

  serializeAttachment(val: unknown): void {
    this.attachment = val;
  }

  deserializeAttachment(): unknown {
    return this.attachment;
  }
}

class MockDurableObjectState {
  readonly sockets: MockWebSocket[] = [];
  alarmAt: number | null = null;
  deletedAll = false;

  readonly storage = {
    setAlarm: async (ms: number) => {
      this.alarmAt = ms;
    },
    deleteAll: async () => {
      this.deletedAll = true;
    },
  };

  acceptWebSocket(ws: MockWebSocket): void {
    ws.accepted = true;
    this.sockets.push(ws);
  }

  getWebSockets(): MockWebSocket[] {
    return this.sockets;
  }
}

function installMockWebSocketPair(): void {
  (globalThis as unknown as { WebSocketPair?: unknown }).WebSocketPair = class {
    0: MockWebSocket;
    1: MockWebSocket;
    constructor() {
      const client = new MockWebSocket();
      const server = new MockWebSocket();
      client.peer = server;
      server.peer = client;
      this[0] = client;
      this[1] = server;
    }
  };
  const origResponse = globalThis.Response;
  (globalThis as unknown as { Response: unknown }).Response = class extends origResponse {
    readonly webSocket?: unknown;
    constructor(body?: BodyInit | null, init?: ResponseInit & { webSocket?: unknown }) {
      const status = init?.status === 101 ? 200 : init?.status;
      super(body, { ...init, status });
      this.webSocket = init?.webSocket;
    }
  };
}

const origResponse = globalThis.Response;
afterEach(() => {
  (globalThis as unknown as { Response: unknown }).Response = origResponse;
  delete (globalThis as unknown as { WebSocketPair?: unknown }).WebSocketPair;
});

function makeWsRequest(url: string): CfRequest {
  return new Request(url, { headers: { Upgrade: 'websocket' } }) as unknown as CfRequest;
}

describe('Cloudflare PvP Worker & Durable Objects', () => {
  it('generates and validates 4-character unambiguous room codes', () => {
    for (let i = 0; i < 20; i++) {
      const code = generateRoomCode();
      expect(code).toHaveLength(4);
      expect(isValidRoomCode(code)).toBe(true);
      expect(code).not.toMatch(/[01OI]/);
    }
    expect(normalizeRoomCode(' ab2c ')).toBe('AB2C');
    expect(isValidRoomCode('AB0C')).toBe(false);
    expect(isValidRoomCode('AB')).toBe(false);
  });

  it('MatchmakerQueue pairs two sockets FIFO with host and guest roles', async () => {
    installMockWebSocketPair();
    const state = new MockDurableObjectState();
    const queue = new MatchmakerQueue(
      state as unknown as DurableObjectState,
      {} as never,
    );

    await queue.fetch(makeWsRequest('https://pvp.test/ws/queue'));
    expect(state.sockets).toHaveLength(1);
    const p1Msg0 = JSON.parse(state.sockets[0].sent[0] as string);
    expect(p1Msg0.type).toBe('queued');

    await queue.fetch(makeWsRequest('https://pvp.test/ws/queue'));
    expect(state.sockets).toHaveLength(2);
    const p1Matched = JSON.parse(state.sockets[0].sent[1] as string);
    const p2Matched = JSON.parse(state.sockets[1].sent[1] as string);
    expect(p1Matched.type).toBe('matched');
    expect(p1Matched.role).toBe('host');
    expect(p2Matched.type).toBe('matched');
    expect(p2Matched.role).toBe('guest');
    expect(p1Matched.roomCode).toBe(p2Matched.roomCode);
    expect(isValidRoomCode(p1Matched.roomCode)).toBe(true);
  });

  it('MatchRoom handles room create/join, full rejection, binary relay, loadout, rematch & disconnect', async () => {
    installMockWebSocketPair();
    const state = new MockDurableObjectState();
    const room = new MatchRoom(
      state as unknown as DurableObjectState,
      {} as never,
    );

    // 1. Create room -> 1st player gets room_created
    await room.fetch(makeWsRequest('https://pvp.test/ws/room/create?code=ABCD&create=1'));
    expect(state.sockets).toHaveLength(1);
    const s1 = state.sockets[0];
    expect(JSON.parse(s1.sent[0] as string)).toEqual({
      type: 'room_created',
      code: 'ABCD',
    });

    // 2. Join room -> both receive matched
    await room.fetch(makeWsRequest('https://pvp.test/ws/room/ABCD?code=ABCD'));
    expect(state.sockets).toHaveLength(2);
    const s2 = state.sockets[1];
    expect(JSON.parse(s1.sent[1] as string)).toEqual({
      type: 'matched',
      role: 'host',
      roomCode: 'ABCD',
    });
    expect(JSON.parse(s2.sent[0] as string)).toEqual({
      type: 'matched',
      role: 'guest',
      roomCode: 'ABCD',
    });

    // 3. 3rd player rejected with ROOM_FULL
    const res3 = await room.fetch(makeWsRequest('https://pvp.test/ws/room/ABCD?code=ABCD'));
    const ws3 = (res3 as unknown as { webSocket: MockWebSocket }).webSocket.peer!;
    expect(JSON.parse(ws3.sent[0] as string).code).toBe('ROOM_FULL');
    expect(ws3.closedWith?.code).toBe(1008);

    // 4. Binary relay
    const pkt = new Uint8Array([1, 2, 3, 4]).buffer;
    await room.webSocketMessage(s2 as unknown as CfWebSocket, pkt);
    expect(s1.sent[s1.sent.length - 1]).toBe(pkt);

    // 5. Loadout handshake -> match_start
    await room.webSocketMessage(
      s1 as unknown as CfWebSocket,
      JSON.stringify({
        type: 'loadout_ready',
        weapons: ['knight_sword', 'war_hammer', 'long_spear'],
      }),
    );
    expect(JSON.parse(s2.sent[s2.sent.length - 1] as string).type).toBe(
      'opponent_loadout',
    );
    await room.webSocketMessage(
      s2 as unknown as CfWebSocket,
      JSON.stringify({
        type: 'loadout_ready',
        weapons: ['frying_pan', 'laser_sword', 'grenade_launcher'],
      }),
    );
    const start1 = JSON.parse(s1.sent[s1.sent.length - 1] as string);
    const start2 = JSON.parse(s2.sent[s2.sent.length - 1] as string);
    expect(start1.type).toBe('match_start');
    expect(start1.p1Weapons).toEqual(['knight_sword', 'war_hammer', 'long_spear']);
    expect(start1.p2Weapons).toEqual(['frying_pan', 'laser_sword', 'grenade_launcher']);
    expect(start2).toEqual(start1);

    // 6. Rematch handshake
    await room.webSocketMessage(s1 as unknown as CfWebSocket, JSON.stringify({ type: 'rematch' }));
    expect(JSON.parse(s2.sent[s2.sent.length - 1] as string).type).toBe('opponent_rematch');
    await room.webSocketMessage(s2 as unknown as CfWebSocket, JSON.stringify({ type: 'rematch' }));
    expect(JSON.parse(s1.sent[s1.sent.length - 1] as string).type).toBe('rematch_start');
    expect(JSON.parse(s2.sent[s2.sent.length - 1] as string).type).toBe('rematch_start');

    // 7. Rate limit drops packets above 65 msg/s
    const sentBeforeBurst = s1.sent.length;
    for (let i = 0; i < 80; i++) {
      await room.webSocketMessage(s2 as unknown as CfWebSocket, pkt);
    }
    expect(s1.sent.length - sentBeforeBurst).toBeLessThanOrEqual(65);

    // 8. Disconnect notifies peer + storage cleanup when empty
    s2.readyState = 3;
    await room.webSocketClose(s2 as unknown as CfWebSocket);
    expect(JSON.parse(s1.sent[s1.sent.length - 1] as string).type).toBe('opponent_left');
    s1.readyState = 3;
    await room.webSocketClose(s1 as unknown as CfWebSocket);
    expect(state.deletedAll).toBe(true);
  });

  it('serves /health with CORS and rejects invalid room codes', async () => {
    const health = await workerDefault.fetch(
      new Request('https://pvp.test/health') as unknown as CfRequest,
      {} as never,
    );
    expect(health.status).toBe(200);
    expect(health.headers.get('Access-Control-Allow-Origin')).toBe('*');

    const badRoom = await workerDefault.fetch(
      new Request('https://pvp.test/ws/room/00') as unknown as CfRequest,
      {} as never,
    );
    expect(badRoom.status).toBe(400);
  });
});
