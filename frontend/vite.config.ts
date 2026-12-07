import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Yerel geliştirmede oyun sunucusu da aynı porttan: telefonun tek porta erişmesi yeter
    proxy: { '/ws': { target: 'ws://localhost:8787', ws: true, rewrite: () => '/' } },
  },
});
