import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/events': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
      },
      '/__dev': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
      },
    },
  },
});
