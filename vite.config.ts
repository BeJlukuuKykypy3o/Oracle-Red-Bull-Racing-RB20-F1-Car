import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: '/Oracle-Red-Bull-Racing-RB20-F1-Car/',
  server: {
    port: 3000,
    host: '0.0.0.0',
  },
});
