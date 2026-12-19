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
    console.error('[OPM Vercel Entrypoint Error]', {
      method: req?.method || 'UNKNOWN',
      url: String(req?.url || '/api').split('?')[0],
      message: err instanceof Error ? err.message : String(err || 'Unknown entrypoint error'),
    });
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
