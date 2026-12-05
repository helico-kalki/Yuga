import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: { target: 'es2020' },
  server: {
    // Temporary browser profiles and test artefacts live inside the project
    // during local checks; watching them crashes the dev server (EBUSY).
    watch: { ignored: ['**/.tmp-*', '**/dist/**'] },
  },
});
