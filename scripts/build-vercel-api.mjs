import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const apiDir = path.join(rootDir, 'api');
if (!fs.existsSync(apiDir)) {
  fs.mkdirSync(apiDir, { recursive: true });
}

const conflictingApiEntries = fs
  .readdirSync(apiDir)
  .filter((name) => name !== 'index.ts' && !name.startsWith('_') && /\.(?:ts|js|cjs|mjs)$/i.test(name));
if (conflictingApiEntries.length > 0) {
  throw new Error(
    `[build-vercel-api] Conflicting Vercel function files detected in api/: ${conflictingApiEntries.join(', ')}. Delete them so only api/index.ts is exposed as the Vercel serverless route.`
  );
}

await build({
  entryPoints: [path.join(rootDir, 'server/apiApp.ts')],
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  outfile: path.join(apiDir, '_app.cjs'),
  external: ['vite', 'sharp', '@imgly/background-removal-node'],
  logLevel: 'info',
});

// Post-build smoke test: verify api/_handler.cjs loads and responds cleanly in an isolated
// cwd with VERCEL=1 and NODE_ENV=production so broken bundles never ship silently.
const smokeScript = `
const path = require('node:path');
const { EventEmitter } = require('node:events');
const handler = require(path.resolve(${JSON.stringify(path.join(apiDir, '_handler.cjs'))}));
if (typeof handler !== 'function') throw new Error('api/_handler.cjs must export a function');
function invoke(urlPath, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = new EventEmitter();
    req.method = method;
    req.url = urlPath;
    req.headers = { host: 'smoke-test.vercel.app' };
    req.socket = { remoteAddress: '127.0.0.1' };
    const hdrs = {};
    const chunks = [];
    const res = new EventEmitter();
    res.statusCode = 200;
    res.headersSent = false;
    res.setHeader = (k, v) => { hdrs[String(k).toLowerCase()] = v; };
    res.getHeader = (k) => hdrs[String(k).toLowerCase()];
    res.removeHeader = (k) => { delete hdrs[String(k).toLowerCase()]; };
    res.write = (c) => { if (c) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)); return true; };
    res.end = (c) => {
      if (c) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
      res.headersSent = true;
      res.writableEnded = true;
      resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') });
    };
    const timer = setTimeout(() => reject(new Error('Smoke test timed out for ' + urlPath)), 5000);
    Promise.resolve(handler(req, res))
      .then(() => {})
      .catch((err) => { clearTimeout(timer); reject(err); });
    const origEnd = res.end;
    res.end = (c) => { clearTimeout(timer); origEnd(c); };
  });
}
(async () => {
  const h = await invoke('/api/health');
  if (h.status !== 200) throw new Error('/api/health returned ' + h.status + ': ' + h.body);
  const hr = await invoke('/api/index?__opm_path=health');
  if (hr.status !== 200) throw new Error('/api/index?__opm_path=health returned ' + hr.status + ': ' + hr.body);
  const f = await invoke('/api/fcm/public-config');
  if (f.status !== 200) throw new Error('/api/fcm/public-config returned ' + f.status + ': ' + f.body);
  const a = await invoke('/api/admin/verify');
  if (a.status !== 401) throw new Error('/api/admin/verify expected 401, got ' + a.status);
  const r = await invoke('/api/routing/road-distances', 'POST');
  if (r.status !== 401) throw new Error('/api/routing/road-distances expected 401, got ' + r.status);
  const ah = await invoke('/api/admin/api-health');
  if (ah.status !== 401) throw new Error('/api/admin/api-health expected 401, got ' + ah.status);
  const nf = await invoke('/api/does-not-exist');
  if (nf.status !== 404) throw new Error('/api/does-not-exist expected 404, got ' + nf.status);
  console.log('[build-vercel-api] smoke test passed (health=200, rewrite=200, fcm=200, admin=401, routing=401, badApi=404)');
  process.exit(0);
})().catch((err) => { console.error(err); process.exit(1); });
`;

execFileSync(process.execPath, ['-e', smokeScript], {
  cwd: '/tmp',
  env: {
    PATH: process.env.PATH || '',
    VERCEL: '1',
    NODE_ENV: 'production',
  },
  stdio: 'inherit',
});
