'use strict';

let cachedApp = null;

function sanitizeUrlForLog(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || '/api'), 'http://localhost');
    const redactedParams = [];
    for (const [k] of parsed.searchParams.entries()) {
      if (/^(?:token|key|apiKey|secret|auth|password|code|session_id)$/i.test(k)) {
        redactedParams.push([k, '[REDACTED]']);
      }
    }
    for (const [k, v] of redactedParams) {
      parsed.searchParams.set(k, v);
    }
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return String(rawUrl || '/api').split('?')[0];
  }
}

function logSafeServerlessError(stage, req, err) {
  const errObj = err && typeof err === 'object' ? err : null;
  const rawMessage = err instanceof Error ? err.message : String(err || 'Unknown serverless error');
  const safeMessage = rawMessage
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
    .replace(/([?&](?:apiKey|key|token|secret)=)[^&\s]+/gi, '$1[REDACTED]')
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, 'AIza[REDACTED]')
    .replace(/sk_(?:live|test)_[0-9A-Za-z]{16,}/g, 'sk_[REDACTED]')
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[PRIVATE_KEY_REDACTED]');

  const rawId = req && req.headers ? req.headers['x-vercel-id'] : undefined;
  const vercelId = Array.isArray(rawId) ? rawId[0] : rawId;

  console.error(
    JSON.stringify({
      level: 'error',
      event: 'opm_vercel_serverless_error',
      stage,
      nodeVersion: process.version,
      region: process.env.VERCEL_REGION || undefined,
      vercelId: typeof vercelId === 'string' ? vercelId.slice(0, 128) : undefined,
      method: req && req.method ? String(req.method) : 'UNKNOWN',
      path: req ? sanitizeUrlForLog(req.url) : '/api',
      errName: errObj && typeof errObj.name === 'string' ? errObj.name : undefined,
      code: errObj && typeof errObj.code === 'string' ? errObj.code : undefined,
      status:
        errObj && typeof errObj.statusCode === 'number'
          ? errObj.statusCode
          : errObj && typeof errObj.status === 'number'
            ? errObj.status
            : 500,
      message: safeMessage,
    })
  );
}

function getApiApp(req) {
  if (cachedApp) return cachedApp;
  const fs = require('node:fs');
  const path = require('node:path');
  const candidates = [
    './_app.cjs',
    path.resolve(process.cwd(), 'api', '_app.cjs'),
    path.resolve(process.cwd(), '_app.cjs'),
  ];
  let apiModule;
  let lastError;
  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    if (i > 0 && !fs.existsSync(candidate)) continue;
    try {
      apiModule = require(candidate);
      break;
    } catch (err) {
      lastError = err;
    }
  }
  if (!apiModule) {
    const loadErr = lastError instanceof Error ? lastError : new Error('Unable to load api/_app.cjs');
    logSafeServerlessError('load-app-bundle', req, loadErr);
    throw loadErr;
  }
  const createApiApp =
    apiModule.createApiApp || (apiModule.default && apiModule.default.createApiApp);
  if (typeof createApiApp !== 'function') {
    const exportErr = new Error('createApiApp export missing from api/_app.cjs');
    logSafeServerlessError('load-app-bundle', req, exportErr);
    throw exportErr;
  }
  try {
    const instance = createApiApp();
    cachedApp = instance;
    return cachedApp;
  } catch (err) {
    logSafeServerlessError('create-api-app', req, err);
    throw err;
  }
}

function isInternalEntryPathname(pathname) {
  return (
    pathname === '/api/index' ||
    pathname === '/api/index.cjs' ||
    pathname === '/api/index.ts' ||
    pathname === '/api/_handler' ||
    pathname === '/api/_handler.cjs'
  );
}

function collapseDuplicateApiPrefix(rawPath) {
  const collapsed = String(rawPath || '').replace(/\/{2,}/g, '/');
  if (collapsed === '/api/api' || collapsed.startsWith('/api/api/')) {
    return collapsed.replace(/^\/api\/api(?=\/|$)/, '/api');
  }
  return collapsed;
}

function normalizeVercelApiRequestUrl(rawUrl, headers) {
  const input = rawUrl || '/api';
  let parsed;
  try {
    parsed = new URL(input, 'http://localhost');
  } catch (_err) {
    return '/api';
  }

  if (parsed.searchParams.has('__opm_path')) {
    const targetSegment = String(parsed.searchParams.get('__opm_path') || '')
      .replace(/\/{2,}/g, '/')
      .replace(/^\/+/, '')
      .replace(/^(?:api\/+)+/, '')
      .replace(/^api$/, '');
    parsed.searchParams.delete('__opm_path');
    const qs = parsed.searchParams.toString();
    const basePath = targetSegment ? `/api/${targetSegment}` : '/api';
    return qs ? `${basePath}?${qs}` : basePath;
  }

  const headerOriginalPathRaw =
    (headers &&
      (headers['x-vercel-original-path'] ||
        headers['x-invoke-path'] ||
        headers['x-forwarded-uri'] ||
        headers['x-original-url'])) ||
    '';
  const headerOriginalPathValue = Array.isArray(headerOriginalPathRaw)
    ? headerOriginalPathRaw[0]
    : headerOriginalPathRaw;
  const headerOriginalPath =
    typeof headerOriginalPathValue === 'string'
      ? collapseDuplicateApiPrefix(headerOriginalPathValue.split('?')[0])
      : '';

  const pathname = collapseDuplicateApiPrefix(parsed.pathname || '/');
  if (isInternalEntryPathname(pathname)) {
    const qs = parsed.searchParams.toString();
    if (
      headerOriginalPath &&
      (headerOriginalPath === '/api' || headerOriginalPath.startsWith('/api/')) &&
      !isInternalEntryPathname(headerOriginalPath)
    ) {
      return qs ? `${headerOriginalPath}?${qs}` : headerOriginalPath;
    }
    return qs ? `/api?${qs}` : '/api';
  }

  if (!pathname.startsWith('/api')) {
    const qs = parsed.searchParams.toString();
    const normalized =
      pathname === '/' ? '/api' : `/api${pathname.startsWith('/') ? '' : '/'}${pathname}`;
    return qs ? `${normalized}?${qs}` : normalized;
  }

  return `${pathname}${parsed.search}`;
}

function sendFallbackJsonError(res, err, fallbackCode) {
  try {
    if (!res || res.writableEnded || res.destroyed) return;
    if (!res.headersSent) {
      const statusCandidate =
        err && typeof err === 'object'
          ? Number(err.statusCode || err.status || 500)
          : 500;
      const status =
        Number.isInteger(statusCandidate) && statusCandidate >= 400 && statusCandidate < 600
          ? statusCandidate
          : 500;
      res.statusCode = status;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          error:
            status >= 500
              ? 'Temporary backend service error. Please retry in a moment.'
              : err instanceof Error
                ? err.message
                : 'Request could not be processed.',
          code: fallbackCode || 'SERVERLESS_INVOCATION_ERROR',
        })
      );
      return;
    }
    res.end();
  } catch {
    // Ignore close error when response stream is already terminating
  }
}

function setRequestUrlSafely(req, nextUrl) {
  try {
    req.url = nextUrl;
  } catch {
    const desc = Object.getOwnPropertyDescriptor(req, 'url');
    if (desc && desc.configurable) {
      Object.defineProperty(req, 'url', {
        value: nextUrl,
        writable: true,
        enumerable: desc.enumerable ?? true,
        configurable: true,
      });
    }
  }
  try {
    if (req.query && typeof req.query === 'object' && '__opm_path' in req.query) {
      delete req.query.__opm_path;
    }
  } catch {
    // Ignore immutable req.query descriptors
  }
}

function handler(req, res) {
  return new Promise((resolve) => {
    let settled = false;
    const cleanup = () => {
      if (res && typeof res.removeListener === 'function') {
        res.removeListener('finish', onComplete);
        res.removeListener('close', onComplete);
        res.removeListener('error', onResError);
      }
    };
    const onComplete = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };
    const onResError = (err) => {
      logSafeServerlessError('response-stream', req, err);
      onComplete();
    };

    if (res && typeof res.once === 'function') {
      res.once('finish', onComplete);
      res.once('close', onComplete);
      res.once('error', onResError);
    }

    try {
      setRequestUrlSafely(req, normalizeVercelApiRequestUrl(req.url, req.headers));
      const app = getApiApp(req);
      app(req, res, (expressErr) => {
        if (expressErr) {
          logSafeServerlessError('express-final', req, expressErr);
          sendFallbackJsonError(res, expressErr, 'SERVERLESS_EXPRESS_ERROR');
          onComplete();
          return;
        }
        if (res && !res.writableEnded && !res.headersSent) {
          res.statusCode = 404;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(
            JSON.stringify({
              error: `API route not found: ${req.method || 'GET'} ${req.url || '/api'}`,
              code: 'API_ROUTE_NOT_FOUND',
            })
          );
        }
        onComplete();
      });

      if (res && res.writableEnded) {
        onComplete();
      }
    } catch (err) {
      logSafeServerlessError('handler-catch', req, err);
      sendFallbackJsonError(res, err, 'SERVERLESS_INVOCATION_ERROR');
      onComplete();
    }
  });
}

module.exports = handler;
module.exports.default = handler;
module.exports.normalizeVercelApiRequestUrl = normalizeVercelApiRequestUrl;
