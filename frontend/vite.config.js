import path from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// The project uses one .env at the repo root. Only VITE_* variables are
// exposed to the browser bundle, so backend secrets never reach the client.
const envDir = path.resolve(__dirname, '..');

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, envDir, '');
  const backendUrl = env.DEV_BACKEND_URL || `http://localhost:${env.PORT || 5000}`;

  return {
    envDir,
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: { '@': path.resolve(__dirname, 'src') },
    },
    server: {
      port: 5173,
      // Same-origin /api in development avoids CORS friction in the browser.
      proxy: { '/api': { target: backendUrl, changeOrigin: true } },
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.js'],
      css: false,
    },
    build: {
      outDir: 'dist', // Capacitor webDir
      sourcemap: false,
      rollupOptions: {
        output: {
          // Long-lived vendor chunks cache well in browsers and the WebView.
          manualChunks: {
            react: ['react', 'react-dom', 'react-router-dom'],
            capacitor: ['@capacitor/core', '@capacitor/app', '@capacitor/browser', '@capacitor/network', '@capacitor/preferences'],
            ui: ['lucide-react', 'axios', 'clsx', 'tailwind-merge', 'class-variance-authority'],
          },
        },
      },
    },
  };
});
