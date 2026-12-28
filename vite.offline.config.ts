import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
      'firebase/auth': path.resolve(__dirname, 'src/offline/firebaseAuthStub.ts'),
      './firebase': path.resolve(__dirname, 'src/offline/firebaseStub.ts'),
      '../utils/firebase': path.resolve(__dirname, 'src/offline/firebaseStub.ts'),
      './utils/firebase': path.resolve(__dirname, 'src/offline/firebaseStub.ts'),
      './cloudLedger': path.resolve(__dirname, 'src/offline/cloudLedgerStub.ts'),
      '../utils/cloudLedger': path.resolve(__dirname, 'src/offline/cloudLedgerStub.ts'),
      './utils/cloudLedger': path.resolve(__dirname, 'src/offline/cloudLedgerStub.ts'),
    },
  },
  build: {
    outDir: 'offline-dist/raw',
    emptyOutDir: true,
    sourcemap: false,
    cssCodeSplit: false,
    assetsInlineLimit: 100_000_000,
    rollupOptions: {
      input: path.resolve(__dirname, 'offline.html'),
      output: {
        inlineDynamicImports: true,
        entryFileNames: 'bundle.js',
        assetFileNames: '[name][extname]',
      },
    },
  },
});
