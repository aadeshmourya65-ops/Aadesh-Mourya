import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import type { AddressInfo } from 'node:net';
import vercelHandler, { normalizeVercelApiRequestUrl } from '../api/index.ts';
import { resolveApiUrl } from '../src/utils/apiClient.ts';

test('resolveApiUrl strips accidental trailing /api from VITE_API_BASE_URL to prevent double /api/api 404s', () => {
  assert.equal(
    resolveApiUrl('/api/health', 'https://backend.example.run.app/api'),
    'https://backend.example.run.app/api/health'
  );
  assert.equal(
    resolveApiUrl('/api/maps/geocode', 'https://backend.example.run.app/api/'),
    'https://backend.example.run.app/api/maps/geocode'
  );
  assert.equal(resolveApiUrl('/api/health', '/api'), '/api/health');
});

test('normalizeVercelApiRequestUrl restores original /api/* path from Vercel rewrite query & headers', () => {
  assert.equal(normalizeVercelApiRequestUrl('/api/index?__opm_path=health'), '/api/health');
  assert.equal(normalizeVercelApiRequestUrl('/api/index.ts?__opm_path=health'), '/api/health');
  assert.equal(normalizeVercelApiRequestUrl('/api/index.cjs?__opm_path=health'), '/api/health');
  assert.equal(normalizeVercelApiRequestUrl('/api/index?__opm_path=api/health'), '/api/health');
  assert.equal(
    normalizeVercelApiRequestUrl('/api/index?__opm_path=india/pincode/243001&source=ui'),
    '/api/india/pincode/243001?source=ui'
  );
  assert.equal(normalizeVercelApiRequestUrl('/api/index.ts?__opm_path='), '/api');
  assert.equal(
    normalizeVercelApiRequestUrl('/api/index.ts?foo=1', {
      'x-vercel-original-path': '/api/fcm/public-config',
    }),
    '/api/fcm/public-config?foo=1'
  );
  assert.equal(normalizeVercelApiRequestUrl('/api/maps/geocode'), '/api/maps/geocode');
});

test('Vercel TypeScript serverless handler (api/index.ts) returns a Promise and serves all /api/* routes cleanly without FUNCTION_INVOCATION_FAILED', async () => {
  const handler = vercelHandler;
  const returnedPromises: Array<Promise<void>> = [];
  const server = http.createServer((req, res) => {
    const p = handler(req, res);
    assert.ok(p && typeof p.then === 'function', 'Vercel handler must return a Promise');
    returnedPromises.push(p);
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. Direct & rewritten /api/health
    for (const p of [
      '/api',
      '/api/health',
      '/api/index.ts?__opm_path=health',
      '/api/index.cjs?__opm_path=health',
      '/api/api/health',
    ]) {
      const res = await fetch(`${base}${p}`);
      assert.equal(res.status, 200, `Expected 200 for ${p}, got ${res.status}`);
      const json = (await res.json()) as { ok?: boolean };
      assert.equal(json.ok, true);
    }

    // 2. Public FCM config via Vercel rewrite
    const fcmRes = await fetch(`${base}/api/index.ts?__opm_path=fcm/public-config`);
    assert.equal(fcmRes.status, 200);
    const fcmJson = (await fcmRes.json()) as { ok?: boolean; projectId?: string };
    assert.equal(fcmJson.ok, true);
    assert.equal(fcmJson.projectId, 'opg-marts');

    // 3. CORS preflight for *.vercel.app origin
    const corsRes = await fetch(`${base}/api/health`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://opm-mart-preview.vercel.app' },
    });
    assert.equal(corsRes.status, 204);
    assert.equal(
      corsRes.headers.get('access-control-allow-origin'),
      'https://opm-mart-preview.vercel.app'
    );

    // 4. Protected endpoints must hit auth middleware (401 JSON) via rewrite, NEVER 500 or 404
    const protectedEndpoints: Array<[string, string]> = [
      ['GET', '/api/index.ts?__opm_path=india/pincode/243001'],
      ['GET', '/api/index.ts?__opm_path=ai/photoshoot-status'],
      ['GET', '/api/index.ts?__opm_path=admin/verify'],
      ['POST', '/api/index.ts?__opm_path=maps/geocode'],
      ['POST', '/api/index.ts?__opm_path=ai/scan-product'],
      ['POST', '/api/index.ts?__opm_path=ai/remove-background-enhance'],
      ['POST', '/api/index.ts?__opm_path=products/barcode-lookup'],
      ['POST', '/api/index.ts?__opm_path=orders/quote'],
      ['POST', '/api/index.ts?__opm_path=routing/road-distances'],
      ['POST', '/api/index.ts?__opm_path=notifications/send-push'],
    ];

    for (const [method, urlPath] of protectedEndpoints) {
      const res = await fetch(`${base}${urlPath}`, {
        method,
        headers: method === 'POST' ? { 'Content-Type': 'application/json' } : {},
        body: method === 'POST' ? '{}' : undefined,
      });
      assert.equal(res.status, 401, `Expected 401 auth guard for ${method} ${urlPath}, got ${res.status}`);
      const payload = (await res.json()) as { error?: string };
      assert.match(payload.error || '', /Authorization/i);
    }

    // 5. Invalid JSON body must return clean 400 INVALID_JSON instead of 500
    const badJsonRes = await fetch(`${base}/api/index.ts?__opm_path=orders/quote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"badJson": ',
    });
    assert.equal(badJsonRes.status, 400);
    const badJsonPayload = (await badJsonRes.json()) as { code?: string };
    assert.equal(badJsonPayload.code, 'INVALID_JSON');

    // 6. Truly unknown /api/* path must return structured JSON 404 (not HTML)
    const missingRes = await fetch(`${base}/api/index.ts?__opm_path=nonexistent/endpoint`);
    assert.equal(missingRes.status, 404);
    const missingJson = (await missingRes.json()) as { code?: string };
    assert.equal(missingJson.code, 'API_ROUTE_NOT_FOUND');

    await Promise.all(returnedPromises);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
});

test('server handles Vercel pre-parsed req.body objects and VERCEL=1 gzip bypass without stream-not-readable errors', async () => {
  const prevVercel = process.env.VERCEL;
  process.env.VERCEL = '1';
  try {
    const { createApiApp } = await import('../server/apiApp.ts');
    const app = createApiApp();
    const server = http.createServer((req, res) => {
      // Simulate Vercel runtime pre-parsing req.body before Express runs
      if (req.method === 'POST') {
        (req as http.IncomingMessage & { body?: unknown }).body = { ping: true };
      }
      app(req, res);
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const base = `http://127.0.0.1:${port}`;
    try {
      const healthRes = await fetch(`${base}/api/health`, {
        headers: { 'Accept-Encoding': 'br, gzip' },
      });
      assert.equal(healthRes.status, 200);
      assert.equal(healthRes.headers.get('content-encoding'), null);

      const postRes = await fetch(`${base}/api/orders/quote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ping: true }),
      });
      assert.equal(postRes.status, 401);
      const postJson = (await postRes.json()) as { error?: string };
      assert.match(postJson.error || '', /Authorization/i);
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      );
    }
  } finally {
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
  }
});

test('vercel.json, server/apiApp.ts, and vite.config.ts prevent ESM CJS crashes and Vite tracing in serverless', () => {
  const vercelRaw = fs.readFileSync(path.resolve(process.cwd(), 'vercel.json'), 'utf-8');
  const vercelCfg = JSON.parse(vercelRaw) as {
    buildCommand?: string;
    rewrites?: Array<{ source: string; destination: string }>;
    functions?: Record<string, { excludeFiles?: string; includeFiles?: string }>;
  };

  assert.ok(fs.existsSync(path.resolve(process.cwd(), 'api/index.ts')), 'api/index.ts must exist');
  assert.ok(fs.existsSync(path.resolve(process.cwd(), 'api/_handler.cjs')), 'api/_handler.cjs helper must exist');
  assert.equal(
    fs.existsSync(path.resolve(process.cwd(), 'api/index.cjs')),
    false,
    'api/index.cjs must not exist alongside api/index.ts to avoid duplicate Vercel functions'
  );
  assert.ok(fs.existsSync(path.resolve(process.cwd(), 'api/_app.cjs')), 'api/_app.cjs bundle must exist');

  const apiEntries = fs
    .readdirSync(path.resolve(process.cwd(), 'api'))
    .filter((name) => !name.startsWith('_') && /\.(?:ts|js|cjs|mjs)$/i.test(name));
  assert.deepEqual(apiEntries, ['index.ts'], 'Only index.ts should be exposed as a Vercel function in api/');

  assert.match(vercelCfg.buildCommand || '', /build-vercel-api/);
  assert.ok(Array.isArray(vercelCfg.rewrites));
  assert.ok(
    vercelCfg.rewrites.some(
      (r) => r.source === '/api' && r.destination === '/api/index?__opm_path='
    ),
    'vercel.json must rewrite /api to extensionless /api/index?__opm_path='
  );
  assert.ok(
    vercelCfg.rewrites.some(
      (r) => r.source === '/api/(.*)' && r.destination === '/api/index?__opm_path=$1'
    ),
    'vercel.json must rewrite /api/(.*) to extensionless /api/index?__opm_path=$1'
  );
  assert.ok(
    vercelCfg.rewrites.every((r) => !r.destination.includes('/api/index.ts')),
    'vercel.json rewrite destinations must not include .ts extension'
  );
  assert.ok(
    vercelCfg.rewrites.some(
      (r) => r.source === '/((?!api(?:/|$)).*)' && r.destination === '/index.html'
    ),
    'vercel.json SPA rewrite must exclude both /api and /api/*'
  );
  assert.equal(
    vercelCfg.functions?.['api/index.cjs'],
    undefined,
    'vercel.json functions must not contain unused api/index.cjs pattern'
  );
  const fnCfg = vercelCfg.functions?.['api/index.ts'];
  assert.ok(fnCfg, 'vercel.json functions must configure api/index.ts');
  assert.match(fnCfg.includeFiles || '', /api\/_handler\.cjs/);
  assert.match(fnCfg.includeFiles || '', /api\/_app\.cjs/);
  assert.match(fnCfg.includeFiles || '', /firebase-applet-config\.json/);
  assert.match(fnCfg.excludeFiles || '', /@imgly/);
  assert.match(fnCfg.excludeFiles || '', /vite/);

  const apiAppSource = fs.readFileSync(path.resolve(process.cwd(), 'server/apiApp.ts'), 'utf-8');
  assert.doesNotMatch(apiAppSource, /import\(['"]vite['"]\)/);
  assert.doesNotMatch(apiAppSource, /import\.meta\.url/);

  const viteSource = fs.readFileSync(path.resolve(process.cwd(), 'vite.config.ts'), 'utf-8');
  assert.match(viteSource, /NetworkOnly/);
  assert.match(viteSource, /startsWith\('\/api\/'\)/);
});

test('Vercel @vercel/node getter-only req.body/req.query/req.cookies do not crash GET or POST routes with HTTP 500', async () => {
  const prevVercel = process.env.VERCEL;
  process.env.VERCEL = '1';
  try {
    const handler = vercelHandler;
    const invokeVercelMock = async (opts: {
      method: string;
      url: string;
      configurable?: boolean;
      bodyValue?: unknown;
      bodyThrows?: Error;
    }): Promise<{ status: number; bodyText: string; parsed: Record<string, unknown> }> => {
      const req = new http.IncomingMessage(null as never);
      req.method = opts.method;
      req.url = opts.url;
      req.headers = {
        host: 'opmmart.vercel.app',
        ...(opts.method === 'POST' ? { 'content-type': 'application/json' } : {}),
      };
      Object.defineProperty(req, 'body', {
        enumerable: true,
        configurable: opts.configurable ?? true,
        get() {
          if (opts.bodyThrows) throw opts.bodyThrows;
          return opts.bodyValue;
        },
      });
      Object.defineProperty(req, 'query', {
        enumerable: true,
        configurable: false,
        get() {
          return { __opm_path: 'health' };
        },
      });
      Object.defineProperty(req, 'cookies', {
        enumerable: true,
        configurable: false,
        get() {
          return {};
        },
      });
      req.push(null);

      const res = new http.ServerResponse(req) as http.ServerResponse & {
        status?: (code: number) => http.ServerResponse;
        json?: (obj: unknown) => http.ServerResponse;
        send?: (val: unknown) => http.ServerResponse;
      };
      let out = '';
      const origWrite = res.write.bind(res);
      res.write = ((chunk: unknown, enc?: unknown, cb?: unknown) => {
        if (chunk) out += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
        return origWrite(chunk as never, enc as never, cb as never);
      }) as typeof res.write;
      res.end = ((chunk?: unknown, _enc?: unknown, cb?: () => void) => {
        if (chunk) out += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
        Object.defineProperty(res, 'writableEnded', { value: true, configurable: true });
        res.emit('finish');
        if (typeof chunk === 'function') (chunk as () => void)();
        else if (typeof cb === 'function') cb();
        return res;
      }) as typeof res.end;
      res.status = (code: number) => {
        res.statusCode = code;
        return res;
      };
      res.json = (obj: unknown) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify(obj));
        return res;
      };
      res.send = (val: unknown) => {
        res.end(typeof val === 'string' ? val : JSON.stringify(val));
        return res;
      };

      await handler(req, res);
      return {
        status: res.statusCode,
        bodyText: out,
        parsed: out ? (JSON.parse(out) as Record<string, unknown>) : {},
      };
    };

    const getHealth = await invokeVercelMock({
      method: 'GET',
      url: '/api/index.ts?__opm_path=health',
      configurable: false,
      bodyValue: undefined,
    });
    assert.equal(getHealth.status, 200);
    assert.equal(getHealth.parsed.ok, true);

    const getAdminVerify = await invokeVercelMock({
      method: 'GET',
      url: '/api/index.ts?__opm_path=admin/verify',
      configurable: false,
      bodyValue: undefined,
    });
    assert.equal(getAdminVerify.status, 401);
    assert.match(String(getAdminVerify.parsed.error || ''), /Authorization/i);

    const getFcm = await invokeVercelMock({
      method: 'GET',
      url: '/api/index.ts?__opm_path=fcm/public-config',
      configurable: false,
      bodyValue: undefined,
    });
    assert.equal(getFcm.status, 200);
    assert.equal(getFcm.parsed.ok, true);

    const postStringBody = await invokeVercelMock({
      method: 'POST',
      url: '/api/index.ts?__opm_path=orders/quote',
      configurable: true,
      bodyValue: '{"items":[]}',
    });
    assert.equal(postStringBody.status, 401);

    const postBadGetter = await invokeVercelMock({
      method: 'POST',
      url: '/api/index.ts?__opm_path=orders/quote',
      configurable: true,
      bodyThrows: new Error('Invalid JSON'),
    });
    assert.equal(postBadGetter.status, 400);
    assert.equal(postBadGetter.parsed.code, 'INVALID_JSON');
  } finally {
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
  }
});

test('api/index.ts compiles and executes cleanly when bundled as CJS (empty import.meta.url) by Vercel', async () => {
  const esbuild = await import('esbuild');
  const buildResult = await esbuild.build({
    entryPoints: [path.resolve(process.cwd(), 'api/index.ts')],
    bundle: false,
    platform: 'node',
    target: 'node20',
    format: 'cjs',
    write: false,
  });
  const compiledCode = buildResult.outputFiles[0].text;
  assert.doesNotMatch(compiledCode, /createRequire\(import_meta\.url\)\s*;/m);

  const cjsOutPath = path.resolve(process.cwd(), 'api/.tmp_vercel_cjs_check.cjs');
  fs.writeFileSync(cjsOutPath, compiledCode, 'utf-8');
  try {
    const { createRequire } = await import('node:module');
    const cjsRequire = createRequire(import.meta.url);
    const loaded = cjsRequire(cjsOutPath) as {
      default?: (req: http.IncomingMessage, res: http.ServerResponse) => Promise<void>;
    };
    assert.equal(typeof loaded.default, 'function');

    const server = http.createServer((req, res) => {
      void loaded.default?.(req, res);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    try {
      const healthRes = await fetch(`http://127.0.0.1:${port}/api/index.ts?__opm_path=health`);
      assert.equal(healthRes.status, 200);
      const healthJson = (await healthRes.json()) as { ok?: boolean };
      assert.equal(healthJson.ok, true);

      const adminRes = await fetch(`http://127.0.0.1:${port}/api/index.ts?__opm_path=admin/verify`);
      assert.equal(adminRes.status, 401);
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      );
    }
  } finally {
    if (fs.existsSync(cjsOutPath)) fs.unlinkSync(cjsOutPath);
  }
});

test('api/index.ts compiles and executes cleanly when bundled as ESM (esbuild __require shim) by Vercel', async () => {
  const esbuild = await import('esbuild');
  const { pathToFileURL } = await import('node:url');
  const buildResult = await esbuild.build({
    entryPoints: [path.resolve(process.cwd(), 'api/index.ts')],
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'esm',
    write: false,
  });
  const compiledEsm = buildResult.outputFiles[0].text;

  const esmOutPath = path.resolve(process.cwd(), 'api/.tmp_vercel_esm_check.mjs');
  fs.writeFileSync(esmOutPath, compiledEsm, 'utf-8');
  try {
    const loaded = (await import(`${pathToFileURL(esmOutPath).href}?v=${Date.now()}`)) as {
      default?: (req: http.IncomingMessage, res: http.ServerResponse) => Promise<void>;
    };
    assert.equal(typeof loaded.default, 'function');

    const server = http.createServer((req, res) => {
      void loaded.default?.(req, res);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    try {
      const healthRes = await fetch(`http://127.0.0.1:${port}/api/index.ts?__opm_path=health`);
      assert.equal(healthRes.status, 200);
      const healthJson = (await healthRes.json()) as { ok?: boolean };
      assert.equal(healthJson.ok, true);

      const fcmRes = await fetch(`http://127.0.0.1:${port}/api/index.ts?__opm_path=fcm/public-config`);
      assert.equal(fcmRes.status, 200);
      const fcmJson = (await fcmRes.json()) as { ok?: boolean; projectId?: string };
      assert.equal(fcmJson.ok, true);
      assert.equal(fcmJson.projectId, 'opg-marts');

      const adminRes = await fetch(`http://127.0.0.1:${port}/api/index.ts?__opm_path=admin/verify`);
      assert.equal(adminRes.status, 401);
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      );
    }
  } finally {
    if (fs.existsSync(esmOutPath)) fs.unlinkSync(esmOutPath);
  }
});
