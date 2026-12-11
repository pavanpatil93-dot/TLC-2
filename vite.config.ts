import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ command }) => ({
  plugins: [react(), tailwindcss()],
  define:
    command === 'build'
      ? {
          'import.meta.env.DEV': false,
          'import.meta.env.PROD': true,
          'import.meta.env.MODE': JSON.stringify('production'),
        }
      : undefined,
  server: {
    host: '0.0.0.0',
    port: 3000,
  },
  preview: {
    host: '0.0.0.0',
    port: 3000,
  },
}));
