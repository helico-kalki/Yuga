# yuga-server (Rust)

Local server for Yuga. It replaces the old Vite plugins (`server/mailBridge.mjs`,
`server/stockBridge.mjs`) and the `vite preview` static host.

- `GET  /api/mail/status`
- `POST /api/mail/config` · `POST /api/mail/disconnect`
- `GET  /api/mail/folders` · `/api/mail/messages` · `/api/mail/message`
- `POST /api/mail/action` · `POST /api/mail/send`
- `GET  /api/stocks?symbol=…&range=…`
- everything else: static files from `--static <dir>` with an SPA fallback

The JSON shapes and status codes match the old bridge, so the frontend does not
change.

## Build

Rust stable. On Windows, the default GNU toolchain also needs a MinGW
`dlltool`/`gcc` for `windows-sys` import libraries (for example
`winget install BrechtSanders.WinLibs.POSIX.UCRT`, then add its `mingw64\bin`
to `PATH`).

```
cargo build --release --manifest-path server-rs/Cargo.toml
```

## Run

```
# API only (Vite proxies /api here in dev)
npm run server

# API + built site (run `npm run build` first)
npm start
```

Options: `--host 127.0.0.1`, `--port 8788`, `--static dist`.

Mail credentials live only in the server process and are lost on restart.
