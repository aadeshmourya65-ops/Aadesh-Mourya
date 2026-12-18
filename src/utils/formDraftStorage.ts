const DRAFT_PREFIX = 'opm_form_draft_v1:';
const STABLE_ID_PREFIX = 'opm_stable_id_v1:';
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_DRAFT_CHARS = 120_000;

interface StoredDraftEnvelope<T> {
  updatedAt: number;
  expiresAt: number;
  data: T;
}

const memoryDraftStore = new Map<string, string>();

function getStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore storage access errors in private/restricted WebViews
  }
  return null;
}

function readRaw(fullKey: string): string | null {
  const storage = getStorage();
  if (storage) {
    try {
      const val = storage.getItem(fullKey);
      if (val !== null) return val;
    } catch {
      // Fall back to memory store
    }
  }
  return memoryDraftStore.get(fullKey) ?? null;
}

function writeRaw(fullKey: string, value: string): boolean {
  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(fullKey, value);
      const readBack = storage.getItem(fullKey);
      if (readBack !== value) {
        memoryDraftStore.set(fullKey, value);
        return false;
      }
      memoryDraftStore.set(fullKey, value);
      return true;
    } catch {
      // Quota exceeded or restricted storage: keep in active session memory, but report not persisted on disk
      memoryDraftStore.set(fullKey, value);
      return false;
    }
  }
  memoryDraftStore.set(fullKey, value);
  return true;
}

function removeRaw(fullKey: string): void {
  memoryDraftStore.delete(fullKey);
  const storage = getStorage();
  if (storage) {
    try {
      storage.removeItem(fullKey);
    } catch {
      // Ignore removal error
    }
  }
}

function stripLargeInlineData<T>(value: T): T {
  if (typeof value === 'string') {
    if (value.startsWith('data:image/') && value.length > 24_000) {
      return '' as unknown as T;
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripLargeInlineData(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        out[k] = stripLargeInlineData(v);
      }
    }
    return out as T;
  }
  return value;
}

export function saveFormDraft<T>(
  draftKey: string,
  data: T,
  ttlMs: number = DEFAULT_TTL_MS
): boolean {
  if (!draftKey) return false;
  try {
    const sanitized = stripLargeInlineData(data);
    const now = Date.now();
    const envelope: StoredDraftEnvelope<T> = {
      updatedAt: now,
      expiresAt: now + ttlMs,
      data: sanitized,
    };
    const serialized = JSON.stringify(envelope);
    if (serialized.length > MAX_DRAFT_CHARS) {
      return false;
    }
    return writeRaw(`${DRAFT_PREFIX}${draftKey}`, serialized);
  } catch {
    return false;
  }
}

export function loadFormDraft<T>(draftKey: string): T | null {
  if (!draftKey) return null;
  try {
    const raw = readRaw(`${DRAFT_PREFIX}${draftKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredDraftEnvelope<T>;
    if (!parsed || typeof parsed !== 'object' || !('data' in parsed)) {
      removeRaw(`${DRAFT_PREFIX}${draftKey}`);
      return null;
    }
    if (typeof parsed.expiresAt === 'number' && parsed.expiresAt < Date.now()) {
      removeRaw(`${DRAFT_PREFIX}${draftKey}`);
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

export function hasPersistedFormDraft(draftKey: string): boolean {
  if (!draftKey) return false;
  const fullKey = `${DRAFT_PREFIX}${draftKey}`;
  const storage = getStorage();
  if (storage) {
    try {
      const raw = storage.getItem(fullKey);
      if (!raw) return false;
      const parsed = JSON.parse(raw) as StoredDraftEnvelope<unknown>;
      if (!parsed || typeof parsed !== 'object' || !('data' in parsed)) return false;
      if (typeof parsed.expiresAt === 'number' && parsed.expiresAt < Date.now()) return false;
      return true;
    } catch {
      return false;
    }
  }
  return loadFormDraft(draftKey) !== null;
}

export function clearFormDraft(draftKey: string): void {
  if (!draftKey) return;
  removeRaw(`${DRAFT_PREFIX}${draftKey}`);
}

export function getOrCreateStableDraftId(scopeKey: string, factory: () => string): string {
  if (!scopeKey) return factory();
  const fullKey = `${STABLE_ID_PREFIX}${scopeKey}`;
  const existing = readRaw(fullKey);
  if (existing && existing.trim().length > 0) {
    return existing.trim();
  }
  const created = factory();
  writeRaw(fullKey, created);
  return created;
}

export function clearStableDraftId(scopeKey: string): void {
  if (!scopeKey) return;
  removeRaw(`${STABLE_ID_PREFIX}${scopeKey}`);
}
