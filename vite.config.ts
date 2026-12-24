import { mkdir, writeFile } from 'node:fs/promises';
import { type Plugin, defineConfig } from 'vite';

/** Dev server only: the menu's "Set as developer run" posts here, and it's saved into the source. */
function saveDeveloperRun(): Plugin {
  return {
    name: 'save-developer-run',
    apply: 'serve',
    configureServer(server) {
      const dir = new URL('./src/course/developer/', import.meta.url);
      server.middlewares.use('/__developer-run/', async (req, res) => {
        const id = (req.url ?? '').replace(/^\//, '');
        // Only from the game's own page: other sites can reach localhost too.
        if (req.method !== 'POST' || req.headers['sec-fetch-site'] !== 'same-origin' || !/^[a-z0-9-]+$/.test(id)) {
          res.statusCode = 403;
          res.end();
          return;
        }
        try {
          let body = '';
          for await (const chunk of req) {
            body += chunk;
            if (body.length > 5_000_000) throw new Error('too large');
          }
          const { seconds, splits, ghost } = JSON.parse(body);
          await mkdir(dir, { recursive: true });
          await writeFile(new URL(`${id}.json`, dir), `${JSON.stringify({ seconds, splits, ghost })}\n`);
          res.statusCode = 204;
        } catch {
          res.statusCode = 400;
        }
        res.end();
      });
    },
  };
}

// Relative asset paths, so the build works at any URL (GitHub Pages serves it under /gadget-get-there/).
export default defineConfig({
  base: './',
  plugins: [saveDeveloperRun()],
});
