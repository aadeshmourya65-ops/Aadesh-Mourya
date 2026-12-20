export interface SafeParsedJsonResponse<T> {
  data: T | null;
  rawText: string;
  isJson: boolean;
  parseError?: string;
}

export interface ApiJsonFetchResult<T> {
  res: Response;
  data: T;
  rawText: string;
  isJson: boolean;
}

function sanitizeBaseUrl(rawValue: unknown): string {
  const raw = String(rawValue ?? '')
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/api$/i, '');
  if (!raw || /^(?:my_|your_|replace_|todo)/i.test(raw)) return '';
  if (!/^https?:\/\//i.test(raw)) return '';
  return raw;
}

export function getApiBaseUrl(): string {
  const viteEnv =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env as Record<string, unknown>)
      : {};
  const base = sanitizeBaseUrl(viteEnv.VITE_API_BASE_URL);
  if (!base) return '';
  if (typeof window !== 'undefined' && window.location) {
    const pageHost = window.location.hostname.toLowerCase();
    const pageIsLocal = pageHost === 'localhost' || pageHost === '127.0.0.1';
    if (window.location.protocol === 'https:' && !pageIsLocal) {
      try {
        const parsed = new URL(base);
        const baseHost = parsed.hostname.toLowerCase();
        if (baseHost === 'localhost' || baseHost === '127.0.0.1' || baseHost === '0.0.0.0') {
          return '';
        }
      } catch {
        return '';
      }
    }
  }
  return base;
}

export function resolveApiUrl(path: string, baseUrlOverride?: string): string {
  const trimmed = String(path || '').trim();
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  const normalizedPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  const base =
    typeof baseUrlOverride === 'string' ? sanitizeBaseUrl(baseUrlOverride) : getApiBaseUrl();
  return base ? `${base}${normalizedPath}` : normalizedPath;
}

export async function parseJsonResponseSafely<T = Record<string, unknown>>(
  res: Response
): Promise<SafeParsedJsonResponse<T>> {
  const rawText = await res.text().catch(() => '');
  const contentType = (res.headers?.get?.('content-type') || '').toLowerCase();
  const stripped = rawText
    .replace(/^\uFEFF/, '')
    .replace(/^\)\]\}'\r?\n/, '')
    .trim();

  if (!stripped) {
    return {
      data: null,
      rawText,
      isJson: contentType.includes('application/json') || contentType.includes('+json'),
    };
  }

  const looksLikeJson =
    contentType.includes('application/json') ||
    contentType.includes('+json') ||
    stripped.startsWith('{') ||
    stripped.startsWith('[');

  if (!looksLikeJson) {
    return {
      data: null,
      rawText,
      isJson: false,
    };
  }

  try {
    const parsed = JSON.parse(stripped) as T;
    return {
      data: parsed,
      rawText,
      isJson: true,
    };
  } catch (err) {
    return {
      data: null,
      rawText,
      isJson: false,
      parseError: err instanceof Error ? err.message : 'Invalid JSON syntax',
    };
  }
}

function safeEndpointLabel(rawPath?: string): string {
  if (!rawPath) return '';
  const trimmed = String(rawPath).trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed, 'http://local.invalid');
    return parsed.pathname;
  } catch {
    return trimmed.split('?')[0];
  }
}

export function extractNonJsonErrorMessage(
  status: number,
  rawText: string,
  requestedPath?: string
): string {
  const trimmed = String(rawText || '').trim();
  const lower = trimmed.toLowerCase();
  const endpointLabel = safeEndpointLabel(requestedPath);
  const endpointSuffix = endpointLabel ? ` (${endpointLabel})` : '';

  if (
    lower.includes('__cookie_check') ||
    lower.includes('user_auth_verification') ||
    lower.includes('accounts.google.com')
  ) {
    return 'Session verification expired. Please reload the page to reconnect to OPM MART.';
  }

  if (status === 413 || lower.includes('payload too large') || lower.includes('entity too large')) {
    return `Uploaded photos exceeded server limit (413)${endpointSuffix}. Please try fewer or smaller photos.`;
  }

  if (status === 429 || lower.includes('too many requests')) {
    return `Server is receiving too many requests (429)${endpointSuffix}. Please wait a moment and try again.`;
  }

  if (status === 404 || lower.includes('cannot get ') || lower.includes('cannot post ')) {
    if (trimmed === 'Not Found' && endpointLabel) {
      return `API endpoint not hosted on this origin (404): ${endpointLabel}. Ensure the Node/Express backend is deployed or VITE_API_BASE_URL is configured.`;
    }
    return `Requested API endpoint was not found (404)${endpointSuffix}. Please refresh and try again.`;
  }

  if (status === 502 || status === 503 || status === 504) {
    return `OPM MART backend service is temporarily unavailable (${status})${endpointSuffix}. Please try again.`;
  }

  if (lower.startsWith('<!doctype') || lower.startsWith('<html') || /<[a-z][\s\S]*>/i.test(trimmed)) {
    return status >= 400
      ? `Server returned an unexpected HTML error (${status})${endpointSuffix}. Please reload and try again.`
      : `Backend API returned HTML instead of JSON${endpointSuffix}. Ensure the Express API server is running (not a static SPA fallback) or configure VITE_API_BASE_URL.`;
  }

  if (trimmed.length > 0 && trimmed.length <= 180) {
    return status >= 400 ? `${trimmed} (HTTP ${status})${endpointSuffix}` : trimmed;
  }

  return status >= 400
    ? `Request failed (${status})${endpointSuffix}. Please try again.`
    : `Server returned an unexpected non-JSON response${endpointSuffix}. Please try again.`;
}

export async function fetchApiJson<T = Record<string, unknown>>(
  path: string,
  init: RequestInit & { timeoutMs?: number; retries?: number } = {}
): Promise<ApiJsonFetchResult<T>> {
  const { timeoutMs, retries, signal: externalSignal, ...restInit } = init;
  const method = String(restInit.method || 'GET').toUpperCase();
  const isIdempotent = method === 'GET' || method === 'HEAD';
  const maxRetries =
    typeof retries === 'number' && Number.isFinite(retries) && retries >= 0
      ? Math.min(2, Math.floor(retries))
      : isIdempotent
        ? 1
        : 0;
  const resolvedUrl = resolveApiUrl(path);

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    let timedOut = false;

    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }

    const timer =
      typeof timeoutMs === 'number' && timeoutMs > 0
        ? globalThis.setTimeout(() => {
            timedOut = true;
            controller.abort();
          }, timeoutMs)
        : null;

    try {
      const res = await fetch(resolvedUrl, {
        cache: 'no-store',
        ...restInit,
        signal: controller.signal,
      });

      const isTransientGatewayStatus = res.status === 502 || res.status === 503 || res.status === 504;
      if (isTransientGatewayStatus && attempt < maxRetries && !externalSignal?.aborted) {
        await new Promise((resolve) => globalThis.setTimeout(resolve, 350 * (attempt + 1)));
        continue;
      }

      const parsed = await parseJsonResponseSafely<T>(res);

      if (!parsed.isJson) {
        throw new Error(extractNonJsonErrorMessage(res.status, parsed.rawText, resolvedUrl));
      }

      return {
        res,
        data: (parsed.data ?? {}) as T,
        rawText: parsed.rawText,
        isJson: true,
      };
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        if (externalSignal?.aborted && !timedOut) {
          throw err;
        }
        lastError = new Error('Network request timed out. Please check your connection and try again.');
        if (attempt < maxRetries && !externalSignal?.aborted) {
          await new Promise((resolve) => globalThis.setTimeout(resolve, 350 * (attempt + 1)));
          continue;
        }
        throw lastError;
      }
      const isNetworkTypeError = err instanceof TypeError;
      if (isNetworkTypeError && attempt < maxRetries && !externalSignal?.aborted) {
        lastError = err;
        await new Promise((resolve) => globalThis.setTimeout(resolve, 350 * (attempt + 1)));
        continue;
      }
      throw err;
    } finally {
      if (timer !== null) {
        globalThis.clearTimeout(timer);
      }
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Network request failed.');
}
