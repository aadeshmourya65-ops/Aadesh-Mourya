import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { getBarcodeProviderStatus } from '../server/barcodeLookupService.ts';
import { runLiveApiHealthChecks } from '../server/apiHealthService.ts';
import { extractNonJsonErrorMessage } from '../src/utils/apiClient.ts';

test('api/_handler.cjs serves health, public FCM config, auth guards, Amplify CORS, and JSON 404 without leaking secrets', async () => {
  const prevVercel = process.env.VERCEL;
  const prevNodeEnv = process.env.NODE_ENV;
  process.env.VERCEL = '1';
  process.env.NODE_ENV = 'production';

  try {
    const require = createRequire(import.meta.url);
    const handler = require(path.resolve(process.cwd(), 'api/_handler.cjs')) as (
      req: http.IncomingMessage,
      res: http.ServerResponse
    ) => Promise<void>;
    assert.equal(typeof handler, 'function');

    const server = http.createServer((req, res) => {
      void handler(req, res);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const base = `http://127.0.0.1:${port}`;

    try {
      const healthRes = await fetch(`${base}/api/health`);
      assert.equal(healthRes.status, 200);
      const healthText = await healthRes.text();
      const healthJson = JSON.parse(healthText) as {
        ok?: boolean;
        stripeConfigured?: boolean;
        googleMapsConfigured?: boolean;
        geoapifyConfigured?: boolean;
        aiConfigured?: boolean;
        vapidConfigured?: boolean;
        sdkErrors?: string[];
      };
      assert.equal(healthJson.ok, true);
      assert.equal(typeof healthJson.stripeConfigured, 'boolean');
      assert.equal(typeof healthJson.googleMapsConfigured, 'boolean');
      assert.equal(typeof healthJson.geoapifyConfigured, 'boolean');
      assert.equal(typeof healthJson.aiConfigured, 'boolean');
      assert.equal(typeof healthJson.vapidConfigured, 'boolean');
      assert.ok(
        healthJson.sdkErrors === undefined || Array.isArray(healthJson.sdkErrors),
        'sdkErrors must be omitted when healthy or an array when present'
      );
      assert.doesNotMatch(healthText, /AIza[0-9A-Za-z\-_]{20,}/);
      assert.doesNotMatch(healthText, /sk_(?:live|test)_[0-9A-Za-z]+/);

      const fcmRes = await fetch(`${base}/api/fcm/public-config`);
      assert.equal(fcmRes.status, 200);
      const fcmJson = (await fcmRes.json()) as { ok?: boolean; projectId?: string };
      assert.equal(fcmJson.ok, true);
      assert.equal(fcmJson.projectId, 'opg-marts');

      for (const guardedPath of [
        '/api/admin/verify',
        '/api/admin/api-health',
        '/api/payments/verify-session/bad-id',
      ]) {
        const res = await fetch(`${base}${guardedPath}`);
        assert.equal(res.status, 401, `Expected 401 for ${guardedPath}, got ${res.status}`);
        const json = (await res.json()) as { error?: string };
        assert.match(json.error || '', /Authorization/i);
      }

      const corsRes = await fetch(`${base}/api/health`, {
        method: 'OPTIONS',
        headers: { Origin: 'https://opg-mart.amplify.app' },
      });
      assert.equal(corsRes.status, 204);
      assert.equal(corsRes.headers.get('access-control-allow-origin'), 'https://opg-mart.amplify.app');

      const missingRes = await fetch(`${base}/api/does-not-exist`);
      assert.equal(missingRes.status, 404);
      const missingJson = (await missingRes.json()) as { code?: string };
      assert.equal(missingJson.code, 'API_ROUTE_NOT_FOUND');

      const msg = extractNonJsonErrorMessage(404, 'Not Found', 'https://opg-mart.amplify.app/api/health');
      assert.match(msg, /\/api\/health/);
      assert.match(msg, /VITE_API_BASE_URL/);
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      );
    }
  } finally {
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
  }
});

test('getBarcodeProviderStatus exposes expected cooldown status shape', () => {
  const status = getBarcodeProviderStatus();
  assert.equal(typeof status.upcItemDbRateLimited, 'boolean');
  assert.equal(typeof status.upcItemDbCooldownUntilMs, 'number');
});

test('runLiveApiHealthChecks reports honest statuses and redacts sensitive secrets in error details', async () => {
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input);
    if (url.includes('api.upcitemdb.com')) {
      return new Response(JSON.stringify({ code: 'EXCEED_LIMIT' }), { status: 429 });
    }
    return new Response(JSON.stringify({ status: 'ok' }), { status: 200 });
  }) as typeof fetch;

  try {
    const report = await runLiveApiHealthChecks({
      projectId: 'opg-marts',
      databaseId: 'ai-studio-opmmart-0b17adb6-6fdf-4a57-b79e-0fa825003dd8',
      vapidConfigured: false,
      googleMapsApiKey: '',
      googleMapsCircuitOpenUntil: 0,
      geoapifyApiKey: '',
      geminiClient: null,
      geminiInitError: 'Bad key AIzaSyAbCdEfGhIjKlMnOpQrStUvWxYz1234567890 with Bearer secretTokenValue',
      stripeClient: null,
      stripeInitError: null,
      adminAuthReady: false,
      adminAuthError: 'Failed with sk_live_1234567890abcdef and ?key=MY_SECRET_KEY',
      adminMessaging: null,
      adminMessagingError: 'Messaging init failed',
      serverCachedFcmTokens: 0,
    });

    assert.equal(report.overallStatus, 'error');
    assert.equal(report.summary.total, report.checks.length);
    assert.equal(report.summary.total, 13);

    const byId = new Map(report.checks.map((c) => [c.id, c]));

    assert.equal(byId.get('backend-api')?.status, 'healthy');
    assert.ok(byId.get('backend-api')?.lastSuccessfulCheck);

    assert.equal(byId.get('firebase-admin-auth')?.status, 'error');
    const authErr = byId.get('firebase-admin-auth')?.errorDetails || '';
    assert.doesNotMatch(authErr, /sk_live_1234567890abcdef/);
    assert.doesNotMatch(authErr, /MY_SECRET_KEY/);
    assert.match(authErr, /REDACTED/);

    assert.equal(byId.get('firebase-fcm')?.status, 'error');

    assert.equal(byId.get('gemini-ai')?.status, 'error');
    const gemErr = byId.get('gemini-ai')?.errorDetails || '';
    assert.doesNotMatch(gemErr, /AIzaSyAbCdEfGhIjKlMnOpQrStUvWxYz1234567890/);
    assert.doesNotMatch(gemErr, /secretTokenValue/);
    assert.match(gemErr, /REDACTED/);

    assert.equal(byId.get('google-maps')?.status, 'not_configured');
    assert.equal(byId.get('geoapify')?.status, 'not_configured');
    assert.equal(byId.get('stripe')?.status, 'not_configured');

    assert.equal(byId.get('upcitemdb')?.status, 'degraded');
    assert.equal(byId.get('upcitemdb')?.httpStatus, 429);

    assert.equal(byId.get('osm-nominatim')?.status, 'healthy');
    assert.equal(byId.get('osrm-routing')?.status, 'healthy');
    assert.equal(byId.get('india-post')?.status, 'healthy');
    assert.equal(byId.get('open-food-facts')?.status, 'healthy');
  } finally {
    globalThis.fetch = origFetch;
  }
});
