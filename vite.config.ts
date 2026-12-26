import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { type Plugin, defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/**
 * The lifelike maps' big files stay out of index.html, so the menu opens at once and only the chosen map
 * and fighters are read. A page opened from disk may not read other files, but it may run scripts and show
 * pictures: menu pictures are copied as they are, and everything else becomes a script that holds the
 * bytes as text (src/rooftop/files.ts reads it). The game still opens offline, from the folder.
 */
function bigFiles(): Plugin {
  return {
    name: 'instinct-big-files',
    apply: 'build',
    enforce: 'pre',
    load(id) {
      const file = id.split('?')[0];
      const kind = file.match(/\/src\/assets\/(rooftop|neon|fantasy|menu)\/[^/]+\.(webp|glb|bin)$/)?.[1];
      if (!kind) return null;
      const bytes = readFileSync(file);
      const name = `data/${kind}-${basename(file).replace(/\.\w+$/, '')}-${createHash('sha256').update(bytes).digest('hex').slice(0, 8)}`;
      const fileName = kind === 'menu' ? `${name}.webp` : `${name}.js`;
      this.emitFile({ type: 'asset', fileName, source: kind === 'menu' ? bytes : `__instinct[${JSON.stringify(fileName)}]="${bytes.toString('base64')}"` });
      return { code: `export default ${JSON.stringify(fileName)}`, moduleType: 'js' };
    },
  };
}

export default defineConfig({
  plugins: [bigFiles(), viteSingleFile()],
  server: { port: 5199, strictPort: true, fs: {
    deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/references/**'],
  } },
  build: { target: 'es2022', assetsInlineLimit: 64 * 1024 * 1024 },
  assetsInclude: ['**/*.glb'],
});
