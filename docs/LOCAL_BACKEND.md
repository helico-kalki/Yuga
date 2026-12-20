# Yuga auf dem Raspberry Pi — lokales Backend

Yuga läuft mit einer Codebasis in zwei unabhängigen Umgebungen:

| | Cloudflare | Raspberry Pi |
|---|---|---|
| Plattform | Cloudflare Worker | Node 22 + Docker Compose |
| Datenbank | Bis zu 10 D1-Datenbanken (`DB_0` … `DB_9`) | Eine lokale SQLite-Datei |
| Zugriff | Cloudflare Access | Privates Tailscale-Netz (Tailscale Serve) |
| API für Mail/Stocks | Proxy zu `API_ORIGIN` | Eingebetteter Rust-Server `server-rs` |
| Kollaboration | Durable Object `CollabRoom` | WebSocket-Relay im Node-Server |

Beide Installationen sind vollständig getrennt. Es gibt keine Synchronisierung
zwischen Cloudflare und dem Raspberry Pi, keine gemeinsamen Sitzungen und keine
gegenseitigen API-Aufrufe. Konten sind auf beiden Plattformen deaktiviert:
`/api/auth/*` antwortet immer mit 404.

## Architektur

```
Browser (dist)
   |
   +-- /api/cloud/*   -> gemeinsamer CloudService
   |                      +-- D1CloudRepository      (APP_PLATFORM=cloudflare)
   |                      +-- SqliteCloudRepository  (APP_PLATFORM=local)
   +-- /api/collab/*  -> CollabRoom (DO) oder lokaler WebSocket-Relay
   +-- /api/mail/*    -> API_ORIGIN (Cloudflare) oder server-rs (lokal)
   +-- /api/stocks    -> API_ORIGIN (Cloudflare) oder server-rs (lokal)
   +-- alles andere   -> statische Dateien aus dist/
```

Gemeinsame Dateien:

- `backend/platform.js`: zentrale Auswahl über `APP_PLATFORM`
  (`cloudflare` oder `local`). Der Worker nutzt standardmäßig `cloudflare`,
  der lokale Node-Server standardmäßig `local`. Ein falscher Wert bricht mit
  einer klaren Fehlermeldung ab.
- `backend/http.js`: gleiche JSON-Antworten und Sicherheits-Header.
- `backend/cloud/service.js`: Geschäftslogik für Schlüsselprüfung, Limits,
  Chunking (250.000 Zeichen), Tombsstones und HTTP-Routen. Kennt weder D1 noch
  SQLite.
- `backend/cloud/d1Repository.js`: unveränderte D1-Shard-Logik (`DB_0` …
  `DB_9`, FNV-1a-Hash, Ausweichen bei 500 MB, Record-Umzug).
- `backend/local/sqliteRepository.js`: SQLite-Adapter ohne Sharding.
- `backend/local/migrate.js`: versionierte SQLite-Migrationen mit Backup.
- `backend/local/server.js`: statischer Server, Cloud-API, WebSocket-Relay,
  Proxy zu `server-rs`.
- `worker/index.js`: Cloudflare-Einstieg, nutzt dieselbe Service-Schicht.

### Cloudflare bleibt unverändert

- `wrangler.jsonc` mit den Bindings `DB_0` … `DB_9`, `COLLAB` und `ASSETS`
  bleibt bestehen.
- D1-Tabellen `records` und `chunks` werden weiterhin beim ersten Zugriff per
  `CREATE TABLE IF NOT EXISTS` erzeugt.
- Es gab keine D1-Migrationsdateien; `worker/schema.sql` bleibt als manuelle
  Referenz erhalten. Ein lokales Schema wird daraus nicht abgeleitet.
- `worker/index.js` exportiert weiterhin `CollabRoom` und verarbeitet
  `/api/cloud/*`, `/api/collab/*`, Proxy und Assets wie vorher.
- Konten waren im Worker bereits deaktiviert (404). Der ungenutzte
  Auth-Code wurde entfernt; am Verhalten ändert sich nichts.
- `npm run deploy` und `npm run d1:setup` funktionieren unverändert.

## Lokale Datenbank

Eine Datei: `data/yuga.sqlite` (im Container `/data/yuga.sqlite`).

Tabellen (Migration `migrations/sqlite/0001_initial.sql`):

- `records`: `key` (PK), `kind`, `updated_at`, `size`, `deleted`,
  `deleted_at`
- `chunks`: `key`, `idx`, `data`, PK `(key, idx)`,
  Foreign Key `key -> records(key) ON DELETE CASCADE`, `WITHOUT ROWID`
- Index `idx_records_clean_kind_updated` auf
  `records(deleted, kind, updated_at)`
- `schema_migrations`: `version` (PK), `applied_at`

Einstellungen pro Verbindung: `journal_mode=WAL`, `foreign_keys=ON`,
`synchronous=NORMAL`, `busy_timeout=5000`.

Begründung der Aufteilung:

- Die vorhandenen Daten sind Cloud-Sync-Records mit den Schlüsseln
  `file/<id>`, `folders`, `pref/<key>` und `settings`. Sie passen in eine
  SQLite-Datenbank; lokal gibt es keinen 500-MB-Zwang pro Datenbank.
- Die zehn D1-Datenbanken waren nur wegen des Cloudflare-D1-Limits nötig. Die
  lokale Installation kopiert dieses Sharding nicht.
- Logs oder Statistikdatenbanken gibt es in Yuga nicht. Deshalb entsteht keine
  zusätzliche Datenbank dafür.
- Schreibvorgänge laufen in `BEGIN IMMEDIATE`; Record und alle Chunks werden
  gemeinsam geschrieben oder gemeinsam zurückgerollt. Löschen entfernt die
  Chunks und setzt einen Tombstone, damit andere Geräte die Löschung sehen.

Die Cloud-Sync-Oberfläche zeigt lokal `1` Datenbank mit dem Limit aus
`LOCAL_MAX_BYTES` (Standard 10 GB). Das ist eine weiche Obergrenze; sie kann
über `.env` geändert werden.

## Lokale Installation mit Docker Compose

Voraussetzungen auf dem Raspberry Pi:

- Raspberry Pi OS 64 Bit (ARM64)
- Docker Engine und Docker Compose Plugin
- Tailscale auf dem Pi installiert und angemeldet

Schritte:

```sh
cp .env.example .env
docker compose up -d --build
curl http://127.0.0.1:4173/api/cloud/status
```

Der Container heißt `yuga-local` und startet nach einem Neustart automatisch
(`restart: unless-stopped`). Der Healthcheck ruft alle 30 Sekunden
`/api/cloud/status` auf.

Tailscale Serve veröffentlichen:

```sh
sudo tailscale serve --bg --https=4173 4173
tailscale serve status
```

Danach ist Yuga unter `https://<pi-name>.<tailnet>.ts.net:4173` erreichbar.
Alte Regeln auf Port 443 entfernt `sudo tailscale serve reset`.
Der Port ist nur an `127.0.0.1` gebunden. Tailscale Serve macht ihn nur im
eigenen Tailnet erreichbar. **Kein `tailscale funnel` verwenden** — Funnel
würde die App öffentlich machen.

### Datenverzeichnis

`./data` wird als `/data` in den Container eingebunden:

- `data/yuga.sqlite` (plus `-wal` und `-shm`)
- `data/backups/` für automatische Backups vor Migrationen

Das Verzeichnis liegt außerhalb des Containers und außerhalb von `dist/`.
Es ist in `.gitignore` eingetragen und wird nicht über HTTP ausgeliefert.
Das Entrypoint-Skript setzt vor dem Start die Dateirechte auf den
Container-Benutzer `node` (UID 1000).

### Environment-Variablen

| Variable | Standard | Bedeutung |
|---|---|---|
| `APP_PLATFORM` | Worker: `cloudflare`; Node: `local` | Wählt das Backend |
| `HOST` | lokal `127.0.0.1`; Container `0.0.0.0` | Bind-Adresse im Container |
| `PORT` | `4173` | HTTP-Port |
| `DATABASE_PATH` | lokal `./data/yuga.sqlite`; Container `/data/yuga.sqlite` | SQLite-Datei |
| `BACKUP_DIR` | `<Datenordner>/backups` | Backup-Ordner |
| `DIST_DIR` | `./dist`; Container `/app/dist` | Gebaute Website |
| `MIGRATIONS_DIR` | `./migrations/sqlite` | SQL-Migrationen |
| `API_ORIGIN` | lokal `http://127.0.0.1:8788` | Ziel für Mail/Stocks |
| `LOCAL_MAX_BYTES` | `10000000000` | Weiches Nutzungslimit in Byte |
| `API_ORIGIN` (Cloudflare) | keine | Öffentliche URL des Rust-Servers |

Secrets stehen nicht im Repository. `.env` wird nicht eingecheckt. Für den
lokalen Betrieb sind keine Secrets nötig; Mail-Zugangsdaten werden wie bisher
im Speicher des Rust-Servers gehalten.

### Lokal ohne Docker starten

Voraussetzungen: Node.js ≥ 22.19 und Rust für `server-rs`.

```sh
npm ci
npm run build
npm run server          # Rust-API auf 8788 (Mail/Stocks)
# zweites Terminal:
APP_PLATFORM=local DATABASE_PATH=./data/yuga.sqlite npm run local
```

Auf Windows (Git Bash) funktioniert `APP_PLATFORM=local ...` ebenfalls. Ohne
`APP_PLATFORM` nutzt der Node-Server `local`.

## Migrationen

Lokale Migrationen liegen in `migrations/sqlite/` und heißen
`NNNN_beschreibung.sql` (zum Beispiel `0002_add_table.sql`).

Ablauf beim Start:

1. Tabelle `schema_migrations` anlegen, falls sie fehlt.
2. Dateien sortiert lesen und bereits angewendete Versionen überspringen.
3. Wenn bereits Migrationen angewendet wurden und neue anstehen, zuerst ein
   Backup per `VACUUM INTO` nach `BACKUP_DIR` schreiben.
4. Jede neue Migration in einer eigenen Transaktion anwenden und in
   `schema_migrations` eintragen.

Wiederholte Starts sind sicher. Schlägt eine Migration fehl, wird sie
zurückgerollt und der Start bricht mit einer Fehlermeldung ab. Nach einer
Korrektur startet der Container neu und wendet die ausstehende Migration an.

Eine Migration muss idempotent formulierte Befehle wie `CREATE TABLE IF NOT
EXISTS` oder `CREATE INDEX IF NOT EXISTS` enthalten. `ALTER TABLE`-Befehle in
SQLite sollten vorher getestet werden. Vor potenziell destruktiven Änderungen
das automatische Backup prüfen oder vorher manuell sichern.

D1-Migrationen bleiben unberührt. Es gibt dort weiterhin keine
Migrationsdateien; das Schema wird vom Worker erzeugt.

## Backup und Wiederherstellung

Automatisch: Vor jeder ausstehenden Migration entsteht
`data/backups/yuga-<Zeitstempel>.sqlite`.

Manuell (Container läuft):

```sh
docker compose exec yuga node backend/local/backup.js
```

Das schreibt `data/backups/yuga-manual-<Zeitstempel>.sqlite`. Lokal heißt der
Befehl `npm run local:backup`.

Beim Stoppen:

```sh
docker compose stop
cp data/yuga.sqlite data/backups/manual-$(date +%s).sqlite
rm -f data/yuga.sqlite-wal data/yuga.sqlite-shm
docker compose start
```

Beim Kopieren im laufenden Betrieb immer `VACUUM INTO` oder die
SQLite-Sicherung nutzen, nicht nur die Hauptdatei kopieren. Die WAL-Datei kann
noch Daten enthalten.

Wiederherstellung:

```sh
docker compose down
rm -f data/yuga.sqlite-wal data/yuga.sqlite-shm
cp data/backups/<backup>.sqlite data/yuga.sqlite
docker compose up -d
```

Backups enthalten alle Workspace-Daten. Sie liegen außerhalb von `dist/` und
sollten nur für berechtigte Benutzer lesbar sein.

## Updates

```sh
cd /pfad/zu/Yuga
git pull
docker compose up -d --build
```

Die Daten in `./data` bleiben erhalten. Ausstehende SQLite-Migrationen laufen
beim Start automatisch; vorher wird ein Backup geschrieben. Cloudflare wird
weiterhin über `npm run deploy` oder Cloudflare Workers Builds aktualisiert.

## Unterschiede zwischen Cloudflare und Raspberry Pi

- **Datenbank:** D1 mit bis zu 10 Shards und 500 MB pro Shard gegenüber einer
  SQLite-Datei mit einem konfigurierbaren Limit.
- **Schlüssel:** Beide speichern dieselben Record-Schlüssel und dasselbe
  JSON-Format. Die Daten selbst werden nicht zwischen den Installationen
  übertragen.
- **Kollaboration:** Durable Object auf Cloudflare, WebSocket-Relay im
  Node-Server lokal. Beide leiten Nachrichten nur weiter und speichern nichts.
- **Mail/Stocks:** Auf Cloudflare proxyt der Worker an `API_ORIGIN`; lokal
  startet der Container `server-rs` intern auf `127.0.0.1:8788`.
- **Zugang:** Cloudflare Access (Worker) gegenüber Tailscale Serve
  (Raspberry Pi). Beide haben keine eigene Anmeldung; Konten bleiben
  deaktiviert.
- **Backups:** D1 sichert Cloudflare; lokal gibt es automatische Backups vor
  Migrationen und manuelle Backups über `data/backups/`.

## Tests

```sh
npm test
npx tsc --noEmit
npm run build
npx wrangler deploy --dry-run
```

`npm test` prüft SQLite-Migrationen, Idempotenz, Backup vor Migration,
Record-CRUD, Chunking, Tombsstones, Validierung, statische Auslieferung,
Tailscale-taugliche lokale Bindung, deaktivierte Auth-Routen, Proxy und
WebSocket-Kollaboration. Der Worker wird separat mit `wrangler deploy
--dry-run` gebündelt und kann mit `npx wrangler dev` lokal gegen D1 getestet
werden.
