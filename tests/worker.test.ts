import type {
  D1Database,
  D1DatabaseSession,
  D1ExecResult,
  D1PreparedStatement,
  D1Result,
  ExecutionContext,
  ScheduledController,
} from '@cloudflare/workers-types';
import { describe, expect, it } from 'vitest';
import worker, { type Env } from '../workers/telemetry-worker';

interface RecordedQuery {
  sql: string;
  bindings: unknown[];
}

interface StoredEventRow {
  session_id: string;
  build_ver: string;
  device: string;
  utm_source: string | null;
  event_name: string;
  props_json: string | null;
  created_at: string;
}

function makeD1Result<T>(results: T[], changes = 0): D1Result<T> {
  return {
    success: true,
    results,
    meta: {
      duration: 0.1,
      size_after: 0,
      rows_read: results.length,
      rows_written: changes,
      last_row_id: 0,
      changed_db: changes > 0,
      changes,
    },
  };
}

class MockD1PreparedStatement implements D1PreparedStatement {
  readonly sql: string;
  readonly boundValues: unknown[] = [];
  private readonly onExecute: (sql: string, bindings: unknown[]) => void;

  constructor(sql: string, onExecute: (sql: string, bindings: unknown[]) => void) {
    this.sql = sql;
    this.onExecute = onExecute;
  }

  bind(...values: unknown[]): D1PreparedStatement {
    this.boundValues.push(...values);
    return this;
  }

  async first<T = unknown>(colName: string): Promise<T | null>;
  async first<T = Record<string, unknown>>(): Promise<T | null>;
  async first<T>(_colName?: string): Promise<T | null> {
    this.onExecute(this.sql, this.boundValues);
    return null;
  }

  async run<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    this.onExecute(this.sql, this.boundValues);
    return makeD1Result<T>([], 1);
  }

  async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    this.onExecute(this.sql, this.boundValues);
    return makeD1Result<T>([], 0);
  }

  async raw<T = unknown[]>(options: {
    columnNames: true;
  }): Promise<[string[], ...T[]]>;
  async raw<T = unknown[]>(options?: { columnNames?: false }): Promise<T[]>;
  async raw<T = unknown[]>(options?: {
    columnNames?: boolean;
  }): Promise<T[] | [string[], ...T[]]> {
    this.onExecute(this.sql, this.boundValues);
    if (options?.columnNames === true) {
      return [[]];
    }
    return [];
  }
}

class MockD1Database implements D1Database {
  readonly prepared: RecordedQuery[] = [];
  readonly executed: RecordedQuery[] = [];
  readonly rows: StoredEventRow[] = [];

  prepare(query: string): D1PreparedStatement {
    const stmt = new MockD1PreparedStatement(query, (sql, bindings) => {
      this.recordExecution(sql, bindings);
    });
    this.prepared.push({ sql: query, bindings: stmt.boundValues });
    return stmt;
  }

  async batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]> {
    const results: D1Result<T>[] = [];
    for (const stmt of statements) {
      results.push(await stmt.run<T>());
    }
    return results;
  }

  async exec(query: string): Promise<D1ExecResult> {
    this.executed.push({ sql: query, bindings: [] });
    return { count: 1, duration: 0.1 };
  }

  withSession(): D1DatabaseSession {
    return {
      prepare: (q: string) => this.prepare(q),
      batch: <T = unknown>(stmts: D1PreparedStatement[]) => this.batch<T>(stmts),
      getBookmark: () => null,
    };
  }

  async dump(): Promise<ArrayBuffer> {
    return new ArrayBuffer(0);
  }

  private recordExecution(sql: string, bindings: unknown[]): void {
    this.executed.push({ sql, bindings: [...bindings] });
    if (sql.startsWith('INSERT INTO events')) {
      this.rows.push({
        session_id: String(bindings[0]),
        build_ver: String(bindings[1]),
        device: String(bindings[2]),
        utm_source: bindings[3] === null ? null : String(bindings[3]),
        event_name: String(bindings[4]),
        props_json: bindings[5] === null ? null : String(bindings[5]),
        created_at:
          bindings[6] === null ? new Date().toISOString() : String(bindings[6]),
      });
    }
  }
}

function createEnv(): { env: Env; db: MockD1Database } {
  const db = new MockD1Database();
  return { env: { DB: db }, db };
}

function createExecutionContext(): ExecutionContext {
  return {
    waitUntil: () => {},
    passThroughOnException: () => {},
    props: {},
  } as unknown as ExecutionContext;
}

describe('Telemetry Worker (Cloudflare Worker + D1)', () => {
  it('responds 204 with CORS headers on OPTIONS /v1/events', async () => {
    const { env } = createEnv();
    const req = new Request('https://telemetry.example.com/v1/events', {
      method: 'OPTIONS',
    });

    const res = await worker.fetch(req, env, createExecutionContext());

    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(res.headers.get('Access-Control-Allow-Methods')).toContain('POST');
    expect(res.headers.get('Access-Control-Allow-Headers')).toContain('Content-Type');
  });

  it('responds 200 { ok: true } on GET /health', async () => {
    const { env } = createEnv();
    const req = new Request('https://telemetry.example.com/health', {
      method: 'GET',
    });

    const res = await worker.fetch(req, env, createExecutionContext());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it('accepts a single valid event on POST /v1/events and binds INSERT INTO events', async () => {
    const { env, db } = createEnv();
    const req = new Request('https://telemetry.example.com/v1/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        session_id: 'sess-001',
        build_ver: '0.1.0-w1',
        device: 'desktop',
        utm_source: 'reddit_webgames',
        event_name: 'session_start',
        props_json: { viewport: '1280x720', lang: 'en' },
      }),
    });

    const res = await worker.fetch(req, env, createExecutionContext());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, accepted: 1 });

    expect(db.rows).toHaveLength(1);
    expect(db.rows[0]).toMatchObject({
      session_id: 'sess-001',
      build_ver: '0.1.0-w1',
      device: 'desktop',
      utm_source: 'reddit_webgames',
      event_name: 'session_start',
      props_json: JSON.stringify({ viewport: '1280x720', lang: 'en' }),
    });
    expect(db.executed[0].sql).toContain('INSERT INTO events');
  });

  it('accepts a batch of valid events ({ events: [...] }) on POST /v1/events', async () => {
    const { env, db } = createEnv();
    const req = new Request('https://telemetry.example.com/v1/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        events: [
          {
            session_id: 'sess-002',
            build_ver: '0.1.0-w1',
            device: 'mobile',
            event_name: 'session_start',
          },
          {
            session_id: 'sess-002',
            build_ver: '0.1.0-w1',
            device: 'mobile',
            event_name: 'first_input_latency',
            props_json: JSON.stringify({ ms_since_ready: 420 }),
          },
        ],
      }),
    });

    const res = await worker.fetch(req, env, createExecutionContext());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, accepted: 2 });
    expect(db.rows).toHaveLength(2);
    expect(db.rows[1].event_name).toBe('first_input_latency');
    expect(db.rows[1].props_json).toBe('{"ms_since_ready":420}');
  });

  it('returns 400 on invalid JSON, missing required fields, >50 batch, and >4096-char props_json (object & string)', async () => {
    const { env } = createEnv();

    // 1. Invalid JSON
    const badJsonRes = await worker.fetch(
      new Request('https://telemetry.example.com/v1/events', {
        method: 'POST',
        body: '{not-valid-json',
      }),
      env,
      createExecutionContext(),
    );
    expect(badJsonRes.status).toBe(400);

    // 2. Missing required fields
    const missingFieldRes = await worker.fetch(
      new Request('https://telemetry.example.com/v1/events', {
        method: 'POST',
        body: JSON.stringify({
          session_id: 'sess-003',
          build_ver: '0.1.0',
          device: 'desktop',
          // event_name missing
        }),
      }),
      env,
      createExecutionContext(),
    );
    expect(missingFieldRes.status).toBe(400);

    // 3. Batch > 50 events
    const oversizedBatch = Array.from({ length: 51 }, (_, i) => ({
      session_id: `sess-${i}`,
      build_ver: '0.1.0',
      device: 'desktop',
      event_name: 'session_start',
    }));
    const batchRes = await worker.fetch(
      new Request('https://telemetry.example.com/v1/events', {
        method: 'POST',
        body: JSON.stringify({ events: oversizedBatch }),
      }),
      env,
      createExecutionContext(),
    );
    expect(batchRes.status).toBe(400);

    // 4a. >4096-char props_json as object
    const largeObjRes = await worker.fetch(
      new Request('https://telemetry.example.com/v1/events', {
        method: 'POST',
        body: JSON.stringify({
          session_id: 'sess-004',
          build_ver: '0.1.0',
          device: 'desktop',
          event_name: 'session_start',
          props_json: { blob: 'x'.repeat(4096) },
        }),
      }),
      env,
      createExecutionContext(),
    );
    expect(largeObjRes.status).toBe(400);

    // 4b. >4096-char props_json as pre-serialized string
    const largeStrRes = await worker.fetch(
      new Request('https://telemetry.example.com/v1/events', {
        method: 'POST',
        body: JSON.stringify({
          session_id: 'sess-005',
          build_ver: '0.1.0',
          device: 'desktop',
          event_name: 'session_start',
          props_json: 'y'.repeat(4097),
        }),
      }),
      env,
      createExecutionContext(),
    );
    expect(largeStrRes.status).toBe(400);
  });

  it('returns 404 for unknown routes', async () => {
    const { env } = createEnv();
    const res = await worker.fetch(
      new Request('https://telemetry.example.com/unknown', { method: 'GET' }),
      env,
      createExecutionContext(),
    );
    expect(res.status).toBe(404);
  });

  it('executes 30-day retention DELETE and daily_funnel rollup query in scheduled()', async () => {
    const { env, db } = createEnv();
    const controller: ScheduledController = {
      scheduledTime: Date.now(),
      cron: '0 0 * * *',
      noRetry: () => {},
    };

    await worker.scheduled(controller, env, createExecutionContext());

    expect(db.executed).toHaveLength(2);
    expect(db.executed[0].sql).toMatch(/DELETE FROM events WHERE created_at < datetime\('now', '-30 days'\)/i);
    expect(db.executed[1].sql).toMatch(/SELECT \* FROM daily_funnel/i);
  });
});
