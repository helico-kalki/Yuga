import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The mail and stock bridges now live in the Rust server (`server-rs/`).
// In dev, Vite proxies `/api/*` to it. Start it with `npm run server`.
const API_TARGET = 'http://127.0.0.1:8788';

export default defineConfig({
  plugins: [react()],
  build: { target: 'es2020' },
  server: {
    // Bind all interfaces so the Android emulator (10.0.2.2) and phones on
    // the same network can reach the dev server.
    host: true,
    proxy: { '/api': API_TARGET },
    // Temporary browser profiles and test artefacts live inside the project
    // during local checks; watching them crashes the dev server (EBUSY).
    watch: { ignored: ['**/.tmp-*', '**/dist/**', '**/server-rs/**'] },
  },
  preview: {
    proxy: { '/api': API_TARGET },
  },
});
