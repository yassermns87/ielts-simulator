import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { contentApi, contentAssets } from './vite-content-plugin.ts';

export default defineConfig({
  plugins: [react(), tailwindcss(), contentApi(), contentAssets()],
  server: {
    port: 5173,
    // Never watch the raw PDF/MP3 material: it is only read by the import script.
    watch: { ignored: ['**/sources/**'] },
    // AI grading runs in a separate Node process that holds the API key (server/index.ts).
    proxy: { '/api': `http://127.0.0.1:${process.env.GRADER_PORT || 8787}` },
  },
  preview: {
    proxy: { '/api': `http://127.0.0.1:${process.env.GRADER_PORT || 8787}` },
  },
});
