-- Schema of every D1 cloud sync shard (yuga-cloud-0 ... yuga-cloud-9).
-- The Worker creates these tables on first use. This file is for manual
-- setup with `npx wrangler d1 execute yuga-cloud-N --remote --file worker/schema.sql`.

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
  PRIMARY KEY (key, idx)
);
