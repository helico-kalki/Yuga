#!/bin/sh
set -eu

DATA_DIR="${DATA_DIR:-/data}"
DB_PATH="${DATABASE_PATH:-$DATA_DIR/yuga.sqlite}"
BACKUP_PATH="${BACKUP_DIR:-$DATA_DIR/backups}"

mkdir -p "$DATA_DIR" "$BACKUP_PATH" "$(dirname "$DB_PATH")"
chown -R node:node "$DATA_DIR" "$BACKUP_PATH" "$(dirname "$DB_PATH")" 2>/dev/null || true

if [ "$#" -gt 0 ]; then
  exec gosu node "$@"
fi

# The Rust API listens only inside the container. The Node server is the one
# public HTTP entry on port 4173.
exec gosu node /bin/sh -c '
  /usr/local/bin/yuga-server --host 127.0.0.1 --port 8788 &
  exec node /app/backend/local/server.js
'
