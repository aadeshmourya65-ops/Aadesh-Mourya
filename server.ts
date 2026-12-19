import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createApiApp } from './server/apiApp.ts';

export { createApiApp };

async function startServer() {
  const app = createApiApp();
  const publicDir = path.resolve(process.cwd(), 'public');
  if (fs.existsSync(publicDir)) {
    app.use(
      express.static(publicDir, {
        index: false,
        setHeaders: (res, filePath) => {
          if (/\.(?:webp|avif|png|jpg|jpeg|svg|woff2)$/i.test(filePath)) {
            res.setHeader('Cache-Control', 'public, max-age=604800');
          }
        },
      })
    );
  }

  const cliPortArg = (() => {
    const idx = process.argv.indexOf('--port');
    if (idx !== -1 && process.argv[idx + 1]) {
      const parsed = Number(process.argv[idx + 1]);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
    return null;
  })();
  const isProd = process.env.NODE_ENV === 'production' || process.argv.includes('--prod');
  const defaultAppPort = Number(process.env.DEFAULT_APP_PORT) || 3000;
  const envPort = Number(process.env.PORT);
  const nginxPort = Number(process.env.NGINX_PORT);
  const behindContainerNginx = Number.isFinite(nginxPort) && nginxPort > 0;
  const port =
    cliPortArg ||
    (!isProd
      ? defaultAppPort
      : behindContainerNginx
        ? defaultAppPort
        : Number.isFinite(envPort) && envPort > 0
          ? envPort
          : defaultAppPort);
  const isAssetOrModulePath = (reqPath: string): boolean => {
    const lower = reqPath.toLowerCase();
    if (
      lower.startsWith('/assets/') ||
      lower.startsWith('/src/') ||
      lower.startsWith('/node_modules/') ||
      lower.startsWith('/@')
    ) {
      return true;
    }
    return /\.(?:js|mjs|cjs|ts|tsx|jsx|css|map|json|png|jpg|jpeg|webp|avif|gif|svg|ico|woff|woff2|ttf|mp4|webm)$/i.test(
      lower
    );
  };

  if (!isProd) {
    type ViteDevServer = {
      middlewares: express.RequestHandler;
      transformRequest?: (url: string) => Promise<unknown>;
    };
    let viteInstance: ViteDevServer | null = null;
    let viteInitError: unknown = null;

    const viteReady: Promise<ViteDevServer | null> = import('vite')
      .then(({ createServer: createViteServer }) =>
        createViteServer({
          server: {
            middlewareMode: true,
            hmr: false,
            watch: null,
            allowedHosts: true,
          },
          appType: 'spa',
        })
      )
      .then((vite) => {
        viteInstance = vite as unknown as ViteDevServer;
        if (typeof viteInstance.transformRequest === 'function') {
          void viteInstance.transformRequest('/src/main.tsx').catch(() => undefined);
        }
        return viteInstance;
      })
      .catch((err) => {
        viteInitError = err;
        console.error('Vite initialization error:', err);
        return null;
      });

    app.use(async (req, res, next) => {
      if (req.path === '/api' || req.path.startsWith('/api/')) {
        next();
        return;
      }

      // In dev mode, neutralize any stale root Service Worker (/sw.js, /dev-sw.js, /registerSW.js)
      // from earlier builds instead of falling back to 200 text/html.
      if (req.path === '/sw.js' || req.path === '/dev-sw.js') {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.setHeader('Service-Worker-Allowed', '/');
        res.type('application/javascript').send(
          `self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (event) {
  event.waitUntil((async function () {
    try {
      var keys = await caches.keys();
      await Promise.all(keys.map(function (k) { return caches.delete(k); }));
    } catch (e) {}
    try { await self.registration.unregister(); } catch (e) {}
    try {
      var list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (var i = 0; i < list.length; i++) {
        if (list[i] && typeof list[i].navigate === 'function') {
          list[i].navigate(list[i].url);
        }
      }
    } catch (e) {}
  })());
});`
        );
        return;
      }

      if (req.path === '/registerSW.js') {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.type('application/javascript').send(
          `if ('serviceWorker' in navigator && navigator.serviceWorker.getRegistrations) {
  navigator.serviceWorker.getRegistrations().then(function (regs) {
    regs.forEach(function (r) {
      var script = (r.active && r.active.scriptURL) || (r.waiting && r.waiting.scriptURL) || (r.installing && r.installing.scriptURL) || '';
      if (script.indexOf('firebase-messaging-sw.js') === -1) {
        r.unregister();
      }
    });
  }).catch(function () {});
}`
        );
        return;
      }

      // Never return SPA HTML (200 text/html) for missing /assets/* files in dev mode
      if (req.path.startsWith('/assets/')) {
        const relAsset = req.path.replace(/^\/+/, '');
        const publicAssetPath = path.resolve(publicDir, relAsset);
        const insidePublic =
          publicAssetPath === publicDir || publicAssetPath.startsWith(`${publicDir}${path.sep}`);
        if (!insidePublic || !fs.existsSync(publicAssetPath)) {
          res.setHeader('Cache-Control', 'no-store');
          res.status(404).type('text/plain').send('Asset not found');
          return;
        }
      }

      const accept = String(req.headers.accept || '');
      if (
        accept.includes('text/html') ||
        req.path === '/' ||
        req.path === '/index.html' ||
        req.path.startsWith('/src/') ||
        req.path.startsWith('/node_modules/.vite/') ||
        req.path.startsWith('/@')
      ) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      }
      const vite = viteInstance ?? (await viteReady);
      if (!vite) {
        const distDir = path.resolve(process.cwd(), 'dist');
        if (isAssetOrModulePath(req.path)) {
          const candidate = path.resolve(distDir, req.path.replace(/^\/+/, ''));
          const insideDist = candidate === distDir || candidate.startsWith(`${distDir}${path.sep}`);
          if (insideDist && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
            res.sendFile(candidate);
            return;
          }
          res.status(404).type('text/plain').send('Module or asset not found');
          return;
        }
        const distIndex = path.resolve(distDir, 'index.html');
        if (fs.existsSync(distIndex)) {
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
          res.sendFile(distIndex);
          return;
        }
        res.status(500).send(
          `Preview server failed to initialize: ${
            viteInitError instanceof Error ? viteInitError.message : 'Unknown Vite error'
          }`
        );
        return;
      }
      vite.middlewares(req, res, next);
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distDir, {
        index: false,
        setHeaders: (res, filePath) => {
          if (
            filePath.endsWith(`${path.sep}index.html`) ||
            filePath.endsWith(`${path.sep}sw.js`) ||
            filePath.endsWith(`${path.sep}registerSW.js`) ||
            filePath.endsWith(`${path.sep}firebase-messaging-sw.js`)
          ) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=3600');
          }
        },
      })
    );
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        next();
        return;
      }
      if (req.path === '/api' || req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found', code: 'API_ROUTE_NOT_FOUND' });
        return;
      }
      if (isAssetOrModulePath(req.path)) {
        res.setHeader('Cache-Control', 'no-store');
        res.status(404).type('text/plain').send('Asset or script module not found');
        return;
      }
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`OPG Mart server listening on http://0.0.0.0:${port}`);
  });
}

function isMainServerEntry(): boolean {
  if (process.env.VERCEL === '1' || process.env.OPM_DISABLE_SERVER_LISTEN === '1') {
    return false;
  }
  const entryArg = process.argv[1];
  if (!entryArg) return false;
  try {
    const resolvedEntry = fs.realpathSync(path.resolve(entryArg));
    const resolvedSelf = fs.realpathSync(fileURLToPath(import.meta.url));
    return resolvedEntry === resolvedSelf;
  } catch {
    return path.basename(entryArg).startsWith('server.');
  }
}

if (isMainServerEntry()) {
  startServer().catch((err) => {
    console.error('Fatal server startup error:', err);
    process.exit(1);
  });
}
