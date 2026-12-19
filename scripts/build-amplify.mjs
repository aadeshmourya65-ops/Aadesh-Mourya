import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(rootDir, 'dist');
const apiBundleSrc = path.join(rootDir, 'api', '_app.cjs');
const firebaseCfgSrc = path.join(rootDir, 'firebase-applet-config.json');

const amplifyRoot = path.join(rootDir, '.amplify-hosting');
const staticOut = path.join(amplifyRoot, 'static');
const computeOut = path.join(amplifyRoot, 'compute', 'default');

if (!fs.existsSync(distDir)) {
  throw new Error('dist/ not found. Run "vite build" before build-amplify.mjs.');
}
if (!fs.existsSync(apiBundleSrc)) {
  throw new Error('api/_app.cjs not found. Run "node scripts/build-vercel-api.mjs" first.');
}

fs.rmSync(amplifyRoot, { recursive: true, force: true });
fs.mkdirSync(staticOut, { recursive: true });
fs.mkdirSync(computeOut, { recursive: true });

// 1. Copy compiled Vite SPA assets to .amplify-hosting/static
fs.cpSync(distDir, staticOut, { recursive: true, force: true });

// 2. Copy pre-bundled Express API app (CommonJS) and Firebase config into compute/default
fs.copyFileSync(apiBundleSrc, path.join(computeOut, '_app.cjs'));
if (fs.existsSync(firebaseCfgSrc)) {
  fs.copyFileSync(firebaseCfgSrc, path.join(computeOut, 'firebase-applet-config.json'));
}
// Copy static index.html inside compute/default only for non-API SPA fallback routes
const indexHtmlSrc = path.join(distDir, 'index.html');
if (fs.existsSync(indexHtmlSrc)) {
  fs.copyFileSync(indexHtmlSrc, path.join(computeOut, 'index.html'));
}

// 3. Emit lightweight CommonJS package.json so Node runs server.js cleanly without ESM conflicts
fs.writeFileSync(
  path.join(computeOut, 'package.json'),
  JSON.stringify(
    {
      name: 'opm-mart-amplify-compute',
      private: true,
      type: 'commonjs',
      main: 'server.js',
    },
    null,
    2
  ),
  'utf-8'
);

// 4. Write compute entrypoint server.js serving all /api/* routes via createApiApp()
//    and returning real JSON 404 for unknown /api/* paths (never SPA HTML).
const serverEntrySource = `'use strict';
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const { createApiApp } = require('./_app.cjs');
const app = createApiApp();

const indexHtmlPath = path.join(__dirname, 'index.html');
const cachedIndexHtml = fs.existsSync(indexHtmlPath)
  ? fs.readFileSync(indexHtmlPath, 'utf8')
  : null;

// Serve SPA index.html only for non-API GET navigation requests when Amplify falls back to compute
app.use((req, res) => {
  const reqPath = String(req.path || req.url || '/').split('?')[0];
  if (reqPath === '/api' || reqPath.startsWith('/api/')) {
    res.status(404).json({
      error: 'API route not found: ' + (req.method || 'GET') + ' ' + reqPath,
      code: 'API_ROUTE_NOT_FOUND',
    });
    return;
  }
  const lower = reqPath.toLowerCase();
  const isStaticAsset = /\\.(?:js|mjs|cjs|ts|tsx|jsx|css|map|json|png|jpg|jpeg|webp|avif|gif|svg|ico|woff|woff2|ttf|mp4|webm)$/i.test(lower);
  if (isStaticAsset) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(404).type('text/plain').send('Asset not found');
    return;
  }
  if (req.method === 'GET' && cachedIndexHtml) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.status(200).type('text/html; charset=utf-8').send(cachedIndexHtml);
    return;
  }
  res.status(404).type('text/plain').send('Not Found');
});

const port = Number(process.env.PORT) || 3000;
const server = http.createServer(app);

if (require.main === module) {
  server.listen(port, '0.0.0.0', () => {
    console.log('OPM MART Amplify compute server listening on port ' + port);
  });
}

module.exports = { app, server };
`;
fs.writeFileSync(path.join(computeOut, 'server.js'), serverEntrySource, 'utf-8');

// 5. Write official AWS Amplify deploy-manifest.json
const deployManifest = {
  version: 1,
  framework: {
    name: 'express',
    version: '4.21.2',
  },
  routes: [
    {
      path: '/api',
      target: {
        kind: 'Compute',
        src: 'default',
      },
    },
    {
      path: '/api/*',
      target: {
        kind: 'Compute',
        src: 'default',
      },
    },
    {
      path: '/*.*',
      target: {
        kind: 'Static',
        cacheControl: 'public, max-age=3600',
      },
      fallback: {
        kind: 'Compute',
        src: 'default',
      },
    },
    {
      path: '/*',
      target: {
        kind: 'Static',
        cacheControl: 'no-store',
      },
      fallback: {
        kind: 'Compute',
        src: 'default',
      },
    },
  ],
  computeResources: [
    {
      name: 'default',
      runtime: 'nodejs20.x',
      entrypoint: 'server.js',
    },
  ],
};
fs.writeFileSync(
  path.join(amplifyRoot, 'deploy-manifest.json'),
  JSON.stringify(deployManifest, null, 2),
  'utf-8'
);

// 6. Isolated post-build smoke test of the Amplify compute bundle
const smokeScript = `
const http = require('node:http');
const { app } = require(${JSON.stringify(path.join(computeOut, 'server.js'))});
const server = http.createServer(app);
server.listen(0, '127.0.0.1', async () => {
  const port = server.address().port;
  const base = 'http://127.0.0.1:' + port;
  try {
    const h = await fetch(base + '/api/health');
    if (h.status !== 200) throw new Error('/api/health returned ' + h.status);
    const f = await fetch(base + '/api/fcm/public-config');
    if (f.status !== 200) throw new Error('/api/fcm/public-config returned ' + f.status);
    const av = await fetch(base + '/api/admin/verify');
    if (av.status !== 401) throw new Error('/api/admin/verify expected 401, got ' + av.status);
    const ah = await fetch(base + '/api/admin/api-health');
    if (ah.status !== 401) throw new Error('/api/admin/api-health expected 401, got ' + ah.status);
    const nf = await fetch(base + '/api/does-not-exist');
    if (nf.status !== 404) throw new Error('/api/does-not-exist expected 404, got ' + nf.status);
    const nfJson = await nf.json();
    if (nfJson.code !== 'API_ROUTE_NOT_FOUND') throw new Error('Expected JSON API_ROUTE_NOT_FOUND');
    const spa = await fetch(base + '/');
    if (spa.status !== 200 || !(spa.headers.get('content-type') || '').includes('text/html')) {
      throw new Error('SPA / expected 200 text/html, got ' + spa.status);
    }
    const cors = await fetch(base + '/api/health', {
      method: 'OPTIONS',
      headers: { Origin: 'https://opg-mart.amplify.app' },
    });
    if (cors.status !== 204 || cors.headers.get('access-control-allow-origin') !== 'https://opg-mart.amplify.app') {
      throw new Error('Amplify CORS preflight failed: ' + cors.status);
    }
    console.log('[build-amplify] smoke test passed (health=200, fcm=200, admin=401, badApi=404 JSON, cors=amplify.app)');
    server.close(() => process.exit(0));
  } catch (err) {
    console.error('[build-amplify] smoke test failed:', err);
    server.close(() => process.exit(1));
  }
});
`;
execFileSync(process.execPath, ['-e', smokeScript], {
  cwd: computeOut,
  env: {
    PATH: process.env.PATH || '',
    NODE_ENV: 'production',
  },
  stdio: 'inherit',
});
