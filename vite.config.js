import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

// Dev only: lets automated test runs save canvas captures into .shots/ (loopback requests only).
function shots() {
  return {
    name: 'hatchling-shots',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__shot', (req, res) => {
        const ip = req.socket.remoteAddress || '';
        if (req.method !== 'POST' || !/^(127\.0\.0\.1|::1|::ffff:127\.0\.0\.1)$/.test(ip)) {
          res.statusCode = 403;
          res.end();
          return;
        }
        const raw = new URL(req.url, 'http://x').searchParams.get('name') || 'shot';
        const name = raw.replace(/[^\w-]/g, '').slice(0, 60) || 'shot';
        const chunks = [];
        let size = 0;
        req.on('data', (c) => { size += c.length; if (size < 8e6) chunks.push(c); });
        req.on('end', () => {
          const dir = path.resolve('.shots');
          fs.mkdirSync(dir, { recursive: true });
          const file = path.join(dir, name + '.jpg');
          fs.writeFileSync(file, Buffer.concat(chunks));
          res.end(file);
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [shots()],
  server: { port: 5173, host: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
});
