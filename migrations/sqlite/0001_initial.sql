-- Local Raspberry Pi schema (SQLite).
-- One database stores the same cloud sync records as the D1 shards, but
-- without sharding. Chunks point to their record so deletes stay consistent.
CREATE TABLE IF NOT EXISTS records (
  key TEXT PRIMARY KEY,
  kind TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL,
  size INTEGER NOT NULL DEFAULT 0,
  deleted INTEGER NOT NULL DEFAULT 0,
  deleted_at INTEGER
);

CREATE TABLE IF NOT EXISTS chunks (
  key TEXT NOT NULL,
  idx INTEGER NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (key, idx),
  FOREIGN KEY (key) REFERENCES records(key) ON DELETE CASCADE
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_records_clean_kind_updated
  ON records(deleted, kind, updated_at);
