import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig({
  plugins: [viteSingleFile()],
  server: { port: 5222, strictPort: true, fs: {
    deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/references/**'],
  } },
  preview: { port: 4222, strictPort: true },
  // Inline every asset (the 3D models too), so the build stays one file that opens offline.
  build: { target: 'es2022', assetsInlineLimit: 64 * 1024 * 1024 },
  assetsInclude: ['**/*.glb'],
});
