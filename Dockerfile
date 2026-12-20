# syntax=docker/dockerfile:1
# Multi-arch image for Raspberry Pi OS ARM64 (also builds on amd64).
# Stage 1 builds the React/Vite frontend.
FROM node:22-bookworm-slim AS web-build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html tsconfig.json vite.config.ts ./
COPY public ./public
COPY src ./src
COPY scripts ./scripts
RUN npm run build

# Stage 2 builds the Rust mail/stock API (server-rs) for the same arch.
FROM rust:1-bookworm AS api-build
WORKDIR /src
RUN apt-get update \
  && apt-get install -y --no-install-recommends libssl-dev pkg-config \
  && rm -rf /var/lib/apt/lists/*
COPY server-rs/Cargo.toml server-rs/Cargo.lock ./server-rs/
COPY server-rs/src ./server-rs/src
RUN cargo build --release --manifest-path server-rs/Cargo.toml

# Stage 3 is the small runtime: Node local backend + Rust API binary.
FROM node:22-bookworm-slim AS runtime
WORKDIR /app
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates gosu libssl3 \
  && rm -rf /var/lib/apt/lists/*

COPY --from=web-build /app/dist ./dist
COPY --from=web-build /app/node_modules/ws ./node_modules/ws
COPY --from=api-build /src/server-rs/target/release/yuga-server /usr/local/bin/yuga-server
COPY package.json ./
COPY backend ./backend
COPY migrations ./migrations
COPY docker/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh \
  && mkdir -p /data \
  && chown -R node:node /data /app

ENV NODE_ENV=production \
  APP_PLATFORM=local \
  HOST=0.0.0.0 \
  PORT=4173 \
  DATABASE_PATH=/data/yuga.sqlite \
  BACKUP_DIR=/data/backups \
  DIST_DIR=/app/dist \
  API_ORIGIN=http://127.0.0.1:8788

EXPOSE 4173
VOLUME ["/data"]
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
