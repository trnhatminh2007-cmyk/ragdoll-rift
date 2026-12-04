import type {
  D1Database,
  D1PreparedStatement,
  ExecutionContext,
  ScheduledController,
} from '@cloudflare/workers-types';

export interface Env {
  DB: D1Database;
}

export interface TelemetryEventPayload {
  session_id: string;
  build_ver: string;
  device: string;
  utm_source?: string | null;
  event_name: string;
  props_json?: string | Record<string, unknown> | null;
  created_at?: string;
}

const MAX_BATCH_SIZE = 50;
const MAX_PROPS_JSON_LENGTH = 4096;

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const INSERT_EVENT_SQL =
  "INSERT INTO events (session_id, build_ver, device, utm_source, event_name, props_json, created_at) VALUES (?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')))";

const CLEANUP_SQL =
  "DELETE FROM events WHERE created_at < datetime('now', '-30 days')";

const DAILY_ROLLUP_SQL =
  "SELECT * FROM daily_funnel WHERE day = date('now', '-1 day')";

function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...CORS_HEADERS,
    },
  });
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

interface ValidatedEvent {
  session_id: string;
  build_ver: string;
  device: string;
  utm_source: string | null;
  event_name: string;
  props_json: string | null;
  created_at: string | null;
}

function validateEvent(
  raw: unknown
): { ok: true; value: ValidatedEvent } | { ok: false; error: string } {
  if (!isPlainObject(raw)) {
    return { ok: false, error: 'Each event must be a JSON object.' };
  }

  const {
    session_id,
    build_ver,
    device,
    utm_source,
    event_name,
    props_json,
    created_at,
  } = raw;

  if (!isNonEmptyString(session_id)) {
    return { ok: false, error: 'Missing or invalid session_id.' };
  }
  if (!isNonEmptyString(build_ver)) {
    return { ok: false, error: 'Missing or invalid build_ver.' };
  }
  if (!isNonEmptyString(device)) {
    return { ok: false, error: 'Missing or invalid device.' };
  }
  if (!isNonEmptyString(event_name)) {
    return { ok: false, error: 'Missing or invalid event_name.' };
  }

  let normalizedUtm: string | null = null;
  if (utm_source !== undefined && utm_source !== null) {
    if (typeof utm_source !== 'string') {
      return { ok: false, error: 'utm_source must be a string or null.' };
    }
    normalizedUtm = utm_source;
  }

  let normalizedProps: string | null = null;
  if (props_json !== undefined && props_json !== null) {
    if (typeof props_json === 'string') {
      if (props_json.length > MAX_PROPS_JSON_LENGTH) {
        return {
          ok: false,
          error: `props_json exceeds ${MAX_PROPS_JSON_LENGTH} characters.`,
        };
      }
      normalizedProps = props_json;
    } else if (isPlainObject(props_json)) {
      const serialized = JSON.stringify(props_json);
      if (serialized.length > MAX_PROPS_JSON_LENGTH) {
        return {
          ok: false,
          error: `Serialized props_json exceeds ${MAX_PROPS_JSON_LENGTH} characters.`,
        };
      }
      normalizedProps = serialized;
    } else {
      return {
        ok: false,
        error: 'props_json must be a JSON object, string, or null.',
      };
    }
  }

  let normalizedCreatedAt: string | null = null;
  if (created_at !== undefined && created_at !== null) {
    if (!isNonEmptyString(created_at)) {
      return { ok: false, error: 'created_at must be a non-empty string.' };
    }
    normalizedCreatedAt = created_at;
  }

  return {
    ok: true,
    value: {
      session_id: session_id.trim(),
      build_ver: build_ver.trim(),
      device: device.trim(),
      utm_source: normalizedUtm,
      event_name: event_name.trim(),
      props_json: normalizedProps,
      created_at: normalizedCreatedAt,
    },
  };
}

const worker = {
  async fetch(
    request: Request,
    env: Env,
    _ctx?: ExecutionContext
  ): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: CORS_HEADERS,
      });
    }

    const url = new URL(request.url);

    if (request.method === 'GET' && url.pathname === '/health') {
      return jsonResponse({ ok: true }, 200);
    }

    if (request.method === 'POST' && url.pathname === '/v1/events') {
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return jsonResponse({ ok: false, error: 'Invalid JSON payload.' }, 400);
      }

      let rawEvents: unknown[];
      if (isPlainObject(body) && 'events' in body) {
        if (!Array.isArray(body.events)) {
          return jsonResponse(
            { ok: false, error: 'Field "events" must be an array.' },
            400
          );
        }
        rawEvents = body.events;
      } else if (isPlainObject(body)) {
        rawEvents = [body];
      } else {
        return jsonResponse(
          { ok: false, error: 'Request body must be an object or { events: [...] }.' },
          400
        );
      }

      if (rawEvents.length === 0 || rawEvents.length > MAX_BATCH_SIZE) {
        return jsonResponse(
          {
            ok: false,
            error: `Batch size must be between 1 and ${MAX_BATCH_SIZE}.`,
          },
          400
        );
      }

      const statements: D1PreparedStatement[] = [];
      for (const rawItem of rawEvents) {
        const result = validateEvent(rawItem);
        if (!result.ok) {
          return jsonResponse({ ok: false, error: result.error }, 400);
        }
        const ev = result.value;
        statements.push(
          env.DB.prepare(INSERT_EVENT_SQL).bind(
            ev.session_id,
            ev.build_ver,
            ev.device,
            ev.utm_source,
            ev.event_name,
            ev.props_json,
            ev.created_at
          )
        );
      }

      try {
        await env.DB.batch(statements);
      } catch {
        return jsonResponse({ ok: false, error: 'Database write failed.' }, 500);
      }

      return jsonResponse({ ok: true, accepted: statements.length }, 200);
    }

    return jsonResponse({ ok: false, error: 'Not Found' }, 404);
  },

  async scheduled(
    _controller: ScheduledController,
    env: Env,
    _ctx?: ExecutionContext
  ): Promise<void> {
    await env.DB.prepare(CLEANUP_SQL).run();
    await env.DB.prepare(DAILY_ROLLUP_SQL).all();
  },
};

export default worker;
