# Yuga setup guide

Yuga runs on two independent platforms:

- **Cloudflare:** Worker, static assets, up to 10 D1 databases and a Durable Object for collaboration.
- **Raspberry Pi / local:** Node 22 server, one SQLite file and Docker Compose, reachable through Tailscale Serve.

The two installations do not sync data with each other. Accounts are disabled on both platforms: `/api/auth/*` always returns 404.

## Requirements

- Node.js 22.19 or newer and npm.
- Rust stable, only if you build or run `server-rs` for mail and stocks.
- For Cloudflare: a Cloudflare account and `npx wrangler login`.
- For the Raspberry Pi: Raspberry Pi OS 64-bit (ARM64), Docker Engine with the Compose plugin, and Tailscale.

## 1. Cloudflare setup

The existing Worker configuration stays unchanged: bindings `DB_0` to `DB_9`, `COLLAB` and `ASSETS` are in `wrangler.jsonc`.

### Install and build

```sh
npm ci
npx wrangler login
npm run build
```

### D1 databases

`wrangler.jsonc` already lists the databases `yuga-cloud-0` to `yuga-cloud-9` with their IDs. Keep these bindings unchanged for the existing deployment.

For a fresh Cloudflare account or a new database set:

```sh
npm run d1:setup
```

The script creates the 10 databases and writes their IDs into `wrangler.jsonc`. Running it again is safe; existing databases are reused. It needs a logged-in Wrangler account.

The Worker creates the tables `records` and `chunks` on each database at first access. There is no D1 migration file to apply. `worker/schema.sql` is optional for manual inspection or setup.

### Worker variables and secrets

Set `API_ORIGIN` to the public HTTPS URL of a running `server-rs` instance. The Worker proxies mail and stock requests to this URL. Without `API_ORIGIN`, these routes return 503 and Mail shows "not connected".

```sh
npx wrangler secret put API_ORIGIN
# Enter: https://api.example.com
```

`APP_PLATFORM` defaults to `cloudflare` in the Worker. You can set `APP_PLATFORM=cloudflare` explicitly as a Worker variable, but it is not required. Never set it to `local` on Cloudflare.

Do not store secrets in `wrangler.jsonc` or in git.

### Deploy

```sh
npm run deploy
```

`npm run deploy` builds the frontend and runs `wrangler deploy`. The Worker serves `./dist` through the `ASSETS` binding. The first deploy applies the existing Durable Object migration `collab-v1`.

Cloudflare Workers Builds can use the same commands:

- Build command: `npm run build`
- Deploy command: `npx wrangler deploy`

### Cloudflare Access

Yuga has no login of its own. Protect the whole site with Cloudflare Access:

1. Open Cloudflare Zero Trust → Access → Applications.
2. Add a self-hosted application for the Yuga hostname.
3. Add a policy that allows only your email address or your team.
4. Test in a private browser window: without an Access session, the site must be blocked.

`/api/cloud/*`, `/api/collab/*` and other `/api/*` routes expect Access in front of them.

### Local Worker test

```sh
npx wrangler dev
```

Wrangler runs the Worker with local simulated D1 databases and a local Durable Object. It does not change remote D1 data.

## 2. Local backend setup (without Docker)

Use this on a computer or directly on the Raspberry Pi. Node 22.19 or newer is required because the local backend uses the built-in `node:sqlite` module.

```sh
npm ci
npm run build
```

Start the local server:

```sh
APP_PLATFORM=local DATABASE_PATH=./data/yuga.sqlite PORT=4173 npm run local
```

On Windows Git Bash, the same inline commands work. If `APP_PLATFORM` is omitted, the Node server defaults to `local`.

Mail and stock routes need the Rust API server. Start it in a second terminal:

```sh
npm run server
```

The local server proxies `/api/mail/*` and `/api/stocks` to `http://127.0.0.1:8788` by default. Cloud sync and static files work without the Rust server.

The local server:

- serves `dist/` on `http://127.0.0.1:4173`
- applies SQLite migrations automatically
- creates `./data/yuga.sqlite` and `./data/backups/`
- answers `/api/auth/*` with 404
- binds only to loopback by default

Create a manual backup:

```sh
npm run local:backup
```

## 3. Docker setup

Docker Compose is the recommended way to run Yuga on the Raspberry Pi.

```sh
cp .env.example .env
docker compose up -d --build
docker compose ps
docker compose logs -f yuga
```

The container is named `yuga-local`. It starts again after a reboot because of `restart: unless-stopped`.

Check the health:

```sh
curl http://127.0.0.1:4173/api/cloud/status
```

Expected result contains `"configured":true`.

### What the container runs

- Node 22 local server on port 4173.
- Rust `server-rs` for mail and stocks on `127.0.0.1:8788` inside the container.

Only port 4173 is published, and only on `127.0.0.1`. The SQLite database has no network port.

### Data and backups

The host directory `./data` is mounted as `/data`:

- `data/yuga.sqlite` plus WAL files
- `data/backups/`

`./data` and `.env` are ignored by git. The entrypoint fixes ownership of `/data` for the `node` user at startup.

Manual backup while the container runs:

```sh
docker compose exec yuga node backend/local/backup.js
```

### Environment variables

Copy `.env.example` to `.env` and set at least:

| Variable | Recommended local value | Meaning |
|---|---|---|
| `APP_PLATFORM` | `local` | Selects the SQLite backend |
| `PORT` | `4173` | HTTP port on the host loopback interface |
| `LOCAL_MAX_BYTES` | `10000000000` | Soft storage limit shown in cloud sync status |

`DATABASE_PATH=/data/yuga.sqlite`, `BACKUP_DIR=/data/backups`, `DIST_DIR=/app/dist` and `API_ORIGIN=http://127.0.0.1:8788` are set by `docker-compose.yml` for the container.

Do not put secrets in git. For the local backend, no secret is required for basic operation. Mail credentials are entered in the app and stay in the memory of the Rust process.

## 4. Raspberry Pi setup

These steps assume Raspberry Pi OS 64-bit (ARM64).

### Install Docker

```sh
sudo apt update
sudo apt install -y docker.io docker-compose-plugin
sudo usermod -aG docker "$USER"
newgrp docker
docker --version
docker compose version
```

### Install the app

```sh
cd /opt # or your preferred directory
git clone https://github.com/helico-kalki/Yuga.git Yuga
cd Yuga
cp .env.example .env
docker compose up -d --build
curl http://127.0.0.1:4173/api/cloud/status
```

The first build compiles the frontend and the Rust API for the Pi's ARM64 architecture. Later starts reuse the built image.

### Update

Back up first, then update:

```sh
cd /path/to/Yuga
docker compose exec yuga node backend/local/backup.js
git pull
docker compose up -d --build
docker compose ps
curl http://127.0.0.1:4173/api/cloud/status
```

The SQLite data in `./data` stays in place. Pending SQLite migrations run at startup, and a backup is created automatically before they run.

### Restore a backup

```sh
docker compose down
rm -f data/yuga.sqlite-wal data/yuga.sqlite-shm
cp data/backups/<backup-file>.sqlite data/yuga.sqlite
docker compose up -d
```

### Direct start without Docker

On ARM64 with Node 22.19 or newer:

```sh
git clone https://github.com/helico-kalki/Yuga.git Yuga
cd Yuga
npm ci
npm run build
APP_PLATFORM=local DATABASE_PATH=./data/yuga.sqlite npm run local
```

Build `server-rs` separately for mail and stocks if needed:

```sh
npm run server:build
npm run server
```

## 5. Tailscale setup

Install Tailscale on the Raspberry Pi and sign in:

```sh
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up
tailscale status
```

Yuga listens only on `127.0.0.1:4173`. Publish it privately to your tailnet with Tailscale Serve on port 4173:

```sh
sudo tailscale serve --bg --https=4173 4173
tailscale serve status
```

`--https=4173` is the Tailscale port, so the URL ends in `:4173`. The second `4173` is the Yuga port on the Pi. If you changed `PORT` in `.env`, use that port in both places.

If an older Serve rule on port 443 is still active, remove it first:

```sh
sudo tailscale serve reset
sudo tailscale serve --bg --https=4173 4173
```

Open the HTTPS URL shown by `tailscale serve status`, for example:

```text
https://<pi-name>.<tailnet>.ts.net:4173
```

Rules:

- Use **Tailscale Serve**, not `tailscale funnel`. Serve keeps access inside your tailnet.
- `tailscale funnel` makes the site public. Do not use it.
- Do not publish port 4173 or any database port on the router.
- Keep Docker bound to `127.0.0.1:4173`. Tailscale Serve is the only remote path.
- Run `sudo tailscale serve reset` to remove the Serve configuration.

If Tailscale Serve does not load Yuga:

1. `curl http://127.0.0.1:4173/api/cloud/status` on the Pi must work.
2. `tailscale serve status` must show `https://<pi-name>.<tailnet>.ts.net:4173` with the proxy to `http://127.0.0.1:4173`.
3. Check that the client device is connected to the same tailnet.
4. Check `docker compose logs -f yuga`.

## 6. Cloudflare updates

```sh
npm ci
npm run build
npm run deploy
```

Keep `wrangler.jsonc` and the D1 bindings unchanged unless you intentionally add a database. D1 data stays in Cloudflare. Use Cloudflare's D1 backup or Time Travel tools before risky changes.

## 7. Local backend updates

With Docker:

```sh
git pull
docker compose up -d --build
docker compose ps
curl http://127.0.0.1:4173/api/cloud/status
```

Without Docker:

```sh
git pull
npm ci
npm run build
APP_PLATFORM=local npm run local
```

Migrations are versioned in `migrations/sqlite/`. The migration runner applies only pending files, runs each file in a transaction and writes a backup before pending migrations on an existing database.

## 8. Security checklist

- Keep `APP_PLATFORM` on Cloudflare set to `cloudflare` and on the Pi set to `local`.
- Keep accounts disabled unless you implement login on both platforms.
- Protect Cloudflare with Access.
- Use Tailscale Serve, never Funnel, on the Pi.
- Never commit `.env`, `data/`, database files or secrets.
- Keep `./data` outside `dist/` and away from public web roots.
- Restrict permissions on `data/` and `data/backups/`; backups contain all workspace data.
- Do not expose SQLite to the network. SQLite is a file in `./data`.
