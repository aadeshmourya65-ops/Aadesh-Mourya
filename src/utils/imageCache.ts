// Lightweight in-memory + Browser Cache Storage image cache & preloader
// Prevents redundant image downloads across views, modals, and reloads.

const IMAGE_CACHE_NAME = 'opm-img-cache-v1';
const MAX_MEMORY_ENTRIES = 500;

const readyUrls = new Set<string>();
const resolvedSrcMap = new Map<string, string>();
const inFlightLoads = new Map<string, Promise<string>>();
const corsBlockedHosts = new Set<string>();

function enforceMemoryBound() {
  while (readyUrls.size > MAX_MEMORY_ENTRIES) {
    const oldest = readyUrls.values().next().value;
    if (!oldest) break;
    readyUrls.delete(oldest);
  }
  while (resolvedSrcMap.size > MAX_MEMORY_ENTRIES) {
    const oldestKey = resolvedSrcMap.keys().next().value;
    if (!oldestKey) break;
    const val = resolvedSrcMap.get(oldestKey);
    resolvedSrcMap.delete(oldestKey);
    if (val && val.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(val);
      } catch {
        // Ignore revoke error
      }
    }
  }
}

export function isDataOrBlobUrl(url?: string): boolean {
  if (!url) return false;
  return url.startsWith('data:') || url.startsWith('blob:');
}

export function isRemoteHttpUrl(url?: string): boolean {
  if (!url) return false;
  return url.startsWith('https://') || url.startsWith('http://');
}

function canAttemptCacheApiFetch(url: string): boolean {
  if (typeof window === 'undefined' || !('caches' in window)) return false;
  if (url.startsWith('/')) return true;
  if (!url.startsWith('https://')) return false;
  try {
    const parsed = new URL(url, window.location.origin);
    if (corsBlockedHosts.has(parsed.host)) return false;
    return (
      parsed.origin === window.location.origin ||
      parsed.host === 'firebasestorage.googleapis.com' ||
      parsed.host.endsWith('.firebasestorage.app') ||
      parsed.host === 'storage.googleapis.com'
    );
  } catch {
    return false;
  }
}

export function markImageReady(url: string): void {
  if (!url) return;
  readyUrls.delete(url);
  readyUrls.add(url);
  enforceMemoryBound();
}

export function isImageReady(url?: string): boolean {
  if (!url) return false;
  if (isDataOrBlobUrl(url)) return true;
  return readyUrls.has(url) || resolvedSrcMap.has(url);
}

export function getSynchronouslyCachedSrc(url?: string): string {
  if (!url) return '';
  return resolvedSrcMap.get(url) || url;
}

export async function resolveCachedImageSrc(url: string): Promise<string> {
  const clean = (url || '').trim();
  if (!clean) return '';
  if (isDataOrBlobUrl(clean)) {
    markImageReady(clean);
    return clean;
  }

  const mem = resolvedSrcMap.get(clean);
  if (mem) {
    markImageReady(clean);
    return mem;
  }

  const existing = inFlightLoads.get(clean);
  if (existing) return existing;

  const task = (async (): Promise<string> => {
    if (canAttemptCacheApiFetch(clean)) {
      try {
        const cache = await window.caches.open(IMAGE_CACHE_NAME);
        let cachedRes = await cache.match(clean);
        if (!cachedRes) {
          const networkRes = await fetch(clean, { mode: 'cors', credentials: 'omit' });
          if (networkRes.ok && networkRes.type !== 'opaque') {
            await cache.put(clean, networkRes.clone()).catch(() => undefined);
            cachedRes = networkRes;
          }
        }
        if (cachedRes) {
          const blob = await cachedRes.blob();
          if (blob && blob.size > 0) {
            const objectUrl = URL.createObjectURL(blob);
            resolvedSrcMap.set(clean, objectUrl);
            markImageReady(clean);
            markImageReady(objectUrl);
            return objectUrl;
          }
        }
      } catch {
        try {
          const parsed = new URL(clean, window.location.origin);
          if (parsed.origin !== window.location.origin) {
            corsBlockedHosts.add(parsed.host);
          }
        } catch {
          // Ignore URL parse issues
        }
      }
    }

    // Fallback to native browser image cache decode
    await new Promise<void>((resolve) => {
      if (typeof Image === 'undefined') {
        resolve();
        return;
      }
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.decoding = 'async';
      img.onload = () => {
        markImageReady(clean);
        resolve();
      };
      img.onerror = () => resolve();
      img.src = clean;
    });
    return clean;
  })().finally(() => {
    inFlightLoads.delete(clean);
  });

  inFlightLoads.set(clean, task);
  return task;
}

export async function preloadImageUrls(urls: string[], maxConcurrent = 3): Promise<void> {
  const unique = Array.from(new Set(urls.map((u) => (u || '').trim()).filter(Boolean)));
  if (unique.length === 0) return;

  for (let i = 0; i < unique.length; i += maxConcurrent) {
    const batch = unique.slice(i, i + maxConcurrent);
    await Promise.all(batch.map((u) => resolveCachedImageSrc(u).catch(() => u)));
  }
}

export function clearImageRuntimeCache(): void {
  readyUrls.clear();
  for (const val of resolvedSrcMap.values()) {
    if (val.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(val);
      } catch {
        // Ignore
      }
    }
  }
  resolvedSrcMap.clear();
  inFlightLoads.clear();
}
