import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export type VercelApiHandler = (req: IncomingMessage, res: ServerResponse) => Promise<void>;

type NormalizeUrlFn = (
  rawUrl: string | undefined,
  headers?: Record<string, string | string[] | undefined>
) => string;

type CommonJsEntryModule =
  | (VercelApiHandler & {
      default?: VercelApiHandler;
      normalizeVercelApiRequestUrl?: NormalizeUrlFn;
    })
  | {
      default?: VercelApiHandler;
      normalizeVercelApiRequestUrl?: NormalizeUrlFn;
    };

declare const require: NodeRequire | undefined;

let cachedCjsEntry: CommonJsEntryModule | null = null;

function getSafeRequire(): NodeRequire {
  // Check import.meta.url FIRST: in esbuild ESM bundles (Vercel Node ESM with `"type": "module"`),
  // esbuild rewrites bare `require` to a `__require` shim function that throws
  // `Dynamic require of "./_handler.cjs" is not supported`. `createRequire(import.meta.url)`
  // returns a genuine NodeRequire without touching the `__require` shim.
  const metaUrl =
    typeof import.meta !== 'undefined' &&
    typeof import.meta.url === 'string' &&
    import.meta.url.length > 0
      ? import.meta.url
      : '';
  if (metaUrl) {
    return createRequire(metaUrl);
  }
  // When Vercel compiles api/index.ts to CJS, `import.meta.url` is empty/undefined
  // and native `require` is available directly.
  if (typeof require === 'function') {
    return require;
  }
  return createRequire(pathToFileURL(path.resolve(process.cwd(), 'api', 'index.ts')).href);
}

function loadCjsEntry(): CommonJsEntryModule {
  if (cachedCjsEntry) return cachedCjsEntry;
  const safeRequire = getSafeRequire();

  const candidatePaths = [
    './_handler.cjs',
    path.resolve(process.cwd(), 'api', '_handler.cjs'),
    path.resolve(process.cwd(), '_handler.cjs'),
  ];

  let lastError: unknown;
  for (let i = 0; i < candidatePaths.length; i++) {
    const candidate = candidatePaths[i];
    if (i > 0 && !fs.existsSync(candidate)) continue;
    try {
      const loaded = safeRequire(candidate) as CommonJsEntryModule;
      cachedCjsEntry = loaded;
      return loaded;
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Unable to load CommonJS API handler from api/_handler.cjs');
}

export function normalizeVercelApiRequestUrl(
  rawUrl: string | undefined,
  headers?: Record<string, string | string[] | undefined>
): string {
  const entry = loadCjsEntry();
  if (typeof entry.normalizeVercelApiRequestUrl === 'function') {
    return entry.normalizeVercelApiRequestUrl(rawUrl, headers);
  }
  return rawUrl || '/api';
}

function redactEntryErrorMessage(raw: string): string {
  return raw
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
    .replace(/([?&](?:apiKey|key|token|secret)=)[^&\s]+/gi, '$1[REDACTED]')
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, 'AIza[REDACTED]')
    .replace(/sk_(?:live|test)_[0-9A-Za-z]{16,}/g, 'sk_[REDACTED]')
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[PRIVATE_KEY_REDACTED]');
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    const entry = loadCjsEntry();
    const targetHandler: VercelApiHandler | null =
      typeof entry === 'function'
        ? entry
        : typeof entry?.default === 'function'
          ? entry.default
          : null;

    if (!targetHandler) {
      throw new Error('CommonJS API handler export missing from api/_handler.cjs');
    }

    await targetHandler(req, res);
  } catch (err) {
    const errObj = err && typeof err === 'object' ? (err as { name?: unknown; code?: unknown }) : null;
    const rawId = req?.headers?.['x-vercel-id'];
    const vercelId = Array.isArray(rawId) ? rawId[0] : rawId;
    console.error(
      JSON.stringify({
        level: 'error',
        event: 'opm_vercel_entrypoint_error',
        nodeVersion: process.version,
        region: process.env.VERCEL_REGION || undefined,
        vercelId: typeof vercelId === 'string' ? vercelId.slice(0, 128) : undefined,
        method: req?.method || 'UNKNOWN',
        url: String(req?.url || '/api').split('?')[0],
        errName: typeof errObj?.name === 'string' ? errObj.name : undefined,
        errCode: typeof errObj?.code === 'string' ? errObj.code : undefined,
        message: redactEntryErrorMessage(
          err instanceof Error ? err.message : String(err || 'Unknown entrypoint error')
        ),
      })
    );
    if (res && !res.writableEnded && !res.destroyed) {
      if (!res.headersSent) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(
          JSON.stringify({
            error: 'Temporary backend service error. Please retry in a moment.',
            code: 'SERVERLESS_ENTRYPOINT_ERROR',
          })
        );
      } else {
        try {
          res.end();
        } catch {
          // Ignore close error on ended response
        }
      }
    }
  }
}
