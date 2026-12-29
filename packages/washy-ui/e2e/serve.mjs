import { spawnSync } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, extname, resolve, sep } from 'node:path';

const port = 18745;
const origin = `http://127.0.0.1:${port}`;
const root = resolve('.expo/qa-web');
const require = createRequire(import.meta.url);
const expo = resolve(dirname(require.resolve('expo/package.json')), 'bin/cli');

const result = spawnSync(process.execPath, [expo, 'export', '--platform', 'web', '--output-dir', root], {
  stdio: 'inherit',
  env: {
    ...process.env,
    EXPO_NO_DOTENV: '1',
  },
});
if (result.status !== 0) process.exit(result.status ?? 1);

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

createServer(async (request, response) => {
  const pathname = new URL(request.url ?? '/', origin).pathname;
  const candidate = resolve(root, `.${pathname}`);
  const isInside = candidate === root || candidate.startsWith(root + sep);
  const asset = isInside && (await stat(candidate).catch(() => null))?.isFile();
  const file = asset ? candidate : resolve(root, 'index.html');
  response.setHeader('Content-Type', mime[extname(file).toLowerCase()] ?? 'application/octet-stream');
  createReadStream(file).pipe(response);
}).listen(port, '127.0.0.1');
