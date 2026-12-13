import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// @ts-expect-error plain ESM server module, not part of the browser build
import { mailBridge } from './server/mailBridge.mjs';
// @ts-expect-error plain ESM server module, not part of the browser build
import { stockBridge } from './server/stockBridge.mjs';

export default defineConfig({
  plugins: [react(), mailBridge(), stockBridge()],
  build: { target: 'es2020' },
  server: {
    // Temporary browser profiles and test artefacts live inside the project
    // during local checks; watching them crashes the dev server (EBUSY).
    watch: { ignored: ['**/.tmp-*', '**/dist/**'] },
  },
});
