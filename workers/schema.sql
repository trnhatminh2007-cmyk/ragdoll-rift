-- workers/schema.sql
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  build_ver TEXT NOT NULL,
  device TEXT NOT NULL,
  utm_source TEXT,
  event_name TEXT NOT NULL,
  props_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_events_session ON events(session_id);
CREATE INDEX IF NOT EXISTS idx_events_name_created ON events(event_name, created_at);
CREATE INDEX IF NOT EXISTS idx_events_utm ON events(utm_source);

-- Daily rollup view (for Cron job)
CREATE VIEW IF NOT EXISTS daily_funnel AS
SELECT
  date(created_at) AS day,
  event_name,
  utm_source,
  COUNT(*) AS count
FROM events
GROUP BY day, event_name, utm_source;
