import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  doc,
  type DocumentData,
  type DocumentReference,
  type DocumentSnapshot,
  Firestore,
  type FirestoreError,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  onSnapshot,
  type Query,
  type QuerySnapshot,
  type Unsubscribe,
  waitForPendingWrites,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { fetchApiJson } from '../utils/apiClient';

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIRESTORE_DATABASE_ID = firebaseConfig.firestoreDatabaseId;

export type PhoneAuthMode = 'test' | 'production';

export type FirebaseConnectionStatus = 'checking' | 'connected' | 'offline' | 'error';

export interface FirebaseConnectionState {
  status: FirebaseConnectionStatus;
  error: string | null;
  lastCheckedAt: number;
}

// Separate DEMO / TEST MODE vs Production SMS authentication via environment configuration:
// - 'test': Uses Firebase's official "Phone numbers for testing" feature
//   (appVerificationDisabledForTesting = true). Accepts ONLY test phone numbers configured
//   in Firebase Console without sending real SMS.
// - 'production': Enforces full live Invisible reCAPTCHA and carrier SMS OTP.
const viteEnv =
  typeof import.meta !== 'undefined' && import.meta.env
    ? import.meta.env
    : ({} as Record<string, string | boolean | undefined>);

const rawPhoneTestMode = String(viteEnv.VITE_FIREBASE_PHONE_TEST_MODE ?? '')
  .trim()
  .toLowerCase();

export const IS_PHONE_AUTH_TEST_MODE = rawPhoneTestMode === 'true';
export const PHONE_AUTH_MODE: PhoneAuthMode = IS_PHONE_AUTH_TEST_MODE ? 'test' : 'production';

export function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  timeoutMessage = 'Request timed out',
  timeoutCode = 'deadline-exceeded'
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = globalThis.setTimeout(() => {
      const err = new Error(timeoutMessage) as Error & { code?: string };
      if (timeoutCode) {
        err.code = timeoutCode;
      }
      reject(err);
    }, timeoutMs);
    promise.then(
      (val) => {
        globalThis.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        globalThis.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function hasUsableIndexedDb(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (!('indexedDB' in window) || !window.indexedDB) return false;
    // Detect restricted mobile in-app WebViews / partitioned iframes that block multi-tab locking
    return true;
  } catch {
    return false;
  }
}

function isEmbeddedOrRestrictedContext(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

const app = initializeApp(firebaseConfig);

function createOptimizedFirestore(): Firestore {
  const dbId = firebaseConfig.firestoreDatabaseId;
  const isEmbedded = isEmbeddedOrRestrictedContext();
  const transportSettings = isEmbedded
    ? { experimentalForceLongPolling: true }
    : { experimentalAutoDetectLongPolling: true };

  // Use memoryLocalCache() to avoid persistentLocalCache / multi-tab IndexedDB
  // watch-target sync collisions (Firestore 13.4.0 INTERNAL ASSERTION FAILED ca9 / b815).
  try {
    return initializeFirestore(
      app,
      {
        localCache: memoryLocalCache(),
        ...transportSettings,
      },
      dbId
    );
  } catch {
    return getFirestore(app, dbId);
  }
}

export const firebaseApp = app;
export const db = createOptimizedFirestore();
export const auth = getAuth(app);

try {
  if (auth?.settings) {
    auth.settings.appVerificationDisabledForTesting = IS_PHONE_AUTH_TEST_MODE;
  }
} catch (err) {
  console.warn('Unable to configure Firebase Auth test mode setting:', err);
}
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const ADMIN_EMAIL = 'aadeshmourya65@gmail.com';

// Initialize Firebase Performance Monitoring lazily after first paint (non-blocking)
type PerfTraceHandle = { stop: () => void; putMetric?: (name: string, val: number) => void };
let perfPromise: Promise<import('firebase/performance').FirebasePerformance | null> | null = null;

function ensureFirebasePerf() {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (!firebaseConfig?.measurementId || !hasUsableIndexedDb()) {
    return Promise.resolve(null);
  }
  if (!perfPromise) {
    perfPromise = import('firebase/performance')
      .then(({ getPerformance }) => getPerformance(app))
      .catch(() => null);
  }
  return perfPromise;
}

if (typeof window !== 'undefined' && firebaseConfig?.measurementId && hasUsableIndexedDb()) {
  const initIdle = () => {
    void ensureFirebasePerf();
  };
  const ric = (window as unknown as { requestIdleCallback?: (cb: () => void) => void })
    .requestIdleCallback;
  if (typeof ric === 'function') {
    ric(initIdle);
  } else {
    globalThis.setTimeout(initIdle, 1500);
  }
}

export function startPerfTrace(traceName: string): { stop: (metricValue?: number) => void } {
  const startTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
  let stopped = false;
  let remoteTrace: PerfTraceHandle | null = null;

  void ensureFirebasePerf().then(async (perf) => {
    if (!perf || stopped) return;
    try {
      const { trace } = await import('firebase/performance');
      const t = trace(perf, traceName);
      t.start();
      remoteTrace = t;
    } catch {
      // Ignore if Performance Monitoring is disabled/blocked by adblocker
    }
  });

  return {
    stop: (metricValue?: number) => {
      if (stopped) return;
      stopped = true;
      const elapsed = Math.round(
        (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startTime
      );
      if (typeof window !== 'undefined') {
        const w = window as Window & { __opmPerf?: Record<string, number> };
        w.__opmPerf = w.__opmPerf || {};
        w.__opmPerf[traceName] = metricValue ?? elapsed;
      }
      if (remoteTrace) {
        try {
          if (metricValue !== undefined && remoteTrace.putMetric) {
            remoteTrace.putMetric('items', metricValue);
          }
          remoteTrace.stop();
        } catch {
          // Ignore trace stop issues
        }
      }
    },
  };
}

let connectionState: FirebaseConnectionState = {
  status: typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'checking',
  error:
    typeof navigator !== 'undefined' && navigator.onLine === false
      ? 'No internet connection detected. Please check mobile data or Wi-Fi.'
      : null,
  lastCheckedAt: Date.now(),
};

const connectionListeners = new Set<(state: FirebaseConnectionState) => void>();

function setConnectionState(next: FirebaseConnectionState) {
  connectionState = next;
  connectionListeners.forEach((listener) => {
    try {
      listener(next);
    } catch {
      // Ignore listener callback error
    }
  });
}

export function getFirebaseConnectionState(): FirebaseConnectionState {
  return connectionState;
}

export function subscribeFirebaseConnectionState(
  listener: (state: FirebaseConnectionState) => void
): () => void {
  connectionListeners.add(listener);
  listener(connectionState);
  return () => {
    connectionListeners.delete(listener);
  };
}

export interface ServerHealthSnapshot {
  ok: boolean;
  stripeConfigured?: boolean;
  googleMapsConfigured?: boolean;
  geoapifyConfigured?: boolean;
  aiConfigured?: boolean;
}

let cachedHealthSnapshot: { data: ServerHealthSnapshot; expiresAt: number } | null = null;
let inFlightHealthRequest: Promise<ServerHealthSnapshot> | null = null;

export async function fetchServerHealthSnapshot(
  timeoutMs = 5000,
  forceRefresh = false
): Promise<ServerHealthSnapshot> {
  const now = Date.now();
  if (!forceRefresh && cachedHealthSnapshot && cachedHealthSnapshot.expiresAt > now) {
    return cachedHealthSnapshot.data;
  }
  if (inFlightHealthRequest) return inFlightHealthRequest;

  const req = (async (): Promise<ServerHealthSnapshot> => {
    try {
      const { res, data } = await fetchApiJson<ServerHealthSnapshot>('/api/health', {
        timeoutMs,
      });
      if (res.ok && data && typeof data === 'object') {
        const snap: ServerHealthSnapshot = {
          ok: Boolean(data.ok),
          stripeConfigured: Boolean(data.stripeConfigured),
          googleMapsConfigured: Boolean(data.googleMapsConfigured),
          geoapifyConfigured: Boolean(data.geoapifyConfigured),
          aiConfigured: Boolean(data.aiConfigured),
        };
        cachedHealthSnapshot = { data: snap, expiresAt: Date.now() + 60_000 };
        return snap;
      }
    } catch {
      // Backend API unreachable or static-only host; degrade gracefully to Firebase Web SDK features
    } finally {
      inFlightHealthRequest = null;
    }
    const fallback: ServerHealthSnapshot = {
      ok: false,
      stripeConfigured: false,
      googleMapsConfigured: false,
      geoapifyConfigured: false,
      aiConfigured: false,
    };
    cachedHealthSnapshot = { data: fallback, expiresAt: Date.now() + 15_000 };
    return fallback;
  })();

  inFlightHealthRequest = req;
  return req;
}

let inFlightVerifyConnection: Promise<FirebaseConnectionState> | null = null;
let inFlightWatchStreamRecovery: Promise<boolean> | null = null;
let lastWatchStreamRecoveryAt = 0;

let watchStreamRecoveryCount = 0;

/**
 * Coordinates WatchStream recovery cooldown when a listener hits a target-ID
 * collision (e.g. `Target ID already exists: 1002`).
 * Intentionally avoids calling disableNetwork(db)/enableNetwork(db) while
 * other onSnapshot listeners are active, because tearing down the shared
 * Listen stream mid-flight triggers Firestore 13.4.0's WatchChangeAggregator
 * internal assertion (ID: ca9 / b815, We: -1).
 * Individual colliding listeners unsubscribe and re-attach with staggered backoff.
 */
export async function recoverFirestoreWatchStream(force = false): Promise<boolean> {
  if (inFlightWatchStreamRecovery) {
    return inFlightWatchStreamRecovery;
  }
  const now = Date.now();
  if (!force && now - lastWatchStreamRecoveryAt < 3500) {
    return true;
  }

  watchStreamRecoveryCount += 1;
  let recovery: Promise<boolean> | null = null;
  recovery = (async (): Promise<boolean> => {
    try {
      // Short cooldown window lets the colliding target unsubscribe cleanly before re-attach
      await new Promise<void>((resolve) => globalThis.setTimeout(resolve, 200));
      lastWatchStreamRecoveryAt = Date.now();
      return true;
    } finally {
      if (inFlightWatchStreamRecovery === recovery) {
        inFlightWatchStreamRecovery = null;
      }
    }
  })();

  inFlightWatchStreamRecovery = recovery;
  return recovery;
}

export async function verifyFirebaseConnection(
  timeoutMs = 10000
): Promise<FirebaseConnectionState> {
  if (inFlightVerifyConnection) {
    return inFlightVerifyConnection;
  }

  const checkPromise = (async (): Promise<FirebaseConnectionState> => {
    if (!firebaseConfig?.apiKey || !firebaseConfig?.projectId || !auth?.app?.options?.projectId) {
      const errState: FirebaseConnectionState = {
        status: 'error',
        error: 'Firebase configuration missing. Please reload or contact support.',
        lastCheckedAt: Date.now(),
      };
      setConnectionState(errState);
      return errState;
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const offState: FirebaseConnectionState = {
        status: 'offline',
        error: 'Internet connection is offline. Please turn on mobile data or Wi-Fi and tap Retry.',
        lastCheckedAt: Date.now(),
      };
      setConnectionState(offState);
      return offState;
    }

    setConnectionState({
      status: 'checking',
      error: null,
      lastCheckedAt: Date.now(),
    });

    try {
      if (inFlightWatchStreamRecovery) {
        await inFlightWatchStreamRecovery;
      }

      if (typeof auth.authStateReady === 'function') {
        await withTimeout(auth.authStateReady(), 2500, 'Auth state check timed out.').catch(
          () => undefined
        );
      }

      const runProbeOnce = async (): Promise<void> => {
        if (auth.currentUser) {
          await withTimeout(
            getDocFromServer(doc(db, 'users', auth.currentUser.uid)),
            timeoutMs,
            'Firebase Firestore server connection timed out.',
            'deadline-exceeded'
          );
          return;
        }
        // Direct Firestore Web SDK reachability probe (no /api/health call).
        // permission-denied proves Firestore responded online and enforced rules.
        try {
          await withTimeout(
            getDocFromServer(doc(db, 'test', 'connection')),
            timeoutMs,
            'Firebase Firestore server connection timed out.',
            'deadline-exceeded'
          );
        } catch (probeErr) {
          const probeCode = extractFirestoreErrorCode(probeErr);
          const probeMsg = probeErr instanceof Error ? probeErr.message.toLowerCase() : '';
          if (
            probeCode === 'permission-denied' ||
            probeMsg.includes('missing or insufficient permissions')
          ) {
            // Reachable — Firestore actively enforced security rules for signed-out probe
            return;
          }
          throw probeErr;
        }
      };

      try {
        await runProbeOnce();
      } catch (firstErr) {
        const firstCode = extractFirestoreErrorCode(firstErr);
        const firstMsg = firstErr instanceof Error ? firstErr.message.toLowerCase() : '';
        const shouldRetry =
          !isInternalAssertionError(firstErr) &&
          (isTargetIdCollisionError(firstErr) ||
            firstCode === 'unavailable' ||
            firstCode === 'deadline-exceeded' ||
            firstMsg.includes('client is offline') ||
            firstMsg.includes('failed to get document'));
        if (!shouldRetry) {
          throw firstErr;
        }
        if (isTargetIdCollisionError(firstErr)) {
          await recoverFirestoreWatchStream(true);
        } else {
          await new Promise<void>((resolve) => globalThis.setTimeout(resolve, 650));
        }
        await runProbeOnce();
      }

      const okState: FirebaseConnectionState = {
        status: 'connected',
        error: null,
        lastCheckedAt: Date.now(),
      };
      setConnectionState(okState);
      return okState;
    } catch (error) {
      const rawCode = extractFirestoreErrorCode(error);
      const rawMsg = error instanceof Error ? error.message : String(error ?? '');
      const lower = rawMsg.toLowerCase();
      const internalAssertion = isInternalAssertionError(error);
      const targetCollision = isTargetIdCollisionError(error);
      const isOffline =
        !internalAssertion &&
        ((typeof navigator !== 'undefined' && navigator.onLine === false) ||
          rawCode === 'unavailable' ||
          rawCode === 'deadline-exceeded' ||
          lower.includes('client is offline') ||
          lower.includes('network') ||
          lower.includes('failed to fetch') ||
          lower.includes('aborted') ||
          lower.includes('timed out'));

      const failedState: FirebaseConnectionState = {
        status: isOffline ? 'offline' : 'error',
        error: internalAssertion
          ? 'Realtime database sync encountered an unexpected state. Please reload the page to reconnect safely.'
          : targetCollision
            ? 'Realtime Firestore sync stream is reconnecting. Please tap Retry.'
            : isOffline
              ? 'Unable to reach OPM MART / Firebase servers. Check your mobile internet and tap Retry.'
              : rawMsg || 'Unable to connect to Firebase.',
        lastCheckedAt: Date.now(),
      };
      if (isOffline) {
        console.error('Please check your Firebase configuration: client is offline.');
      }
      setConnectionState(failedState);
      return failedState;
    }
  })().finally(() => {
    if (inFlightVerifyConnection === checkPromise) {
      inFlightVerifyConnection = null;
    }
  });

  inFlightVerifyConnection = checkPromise;
  return checkPromise;
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    globalThis.setTimeout(() => {
      void verifyFirebaseConnection(10000);
    }, 150);
  });
  window.addEventListener('offline', () => {
    setConnectionState({
      status: 'offline',
      error: 'Internet connection lost. Reconnect mobile data or Wi-Fi.',
      lastCheckedAt: Date.now(),
    });
  });
  globalThis.setTimeout(() => {
    void verifyFirebaseConnection(10000);
  }, 1200);
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  errorCode?: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function extractFirestoreErrorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const directCode = String((error as { code?: unknown }).code || '').trim().toLowerCase();
    if (directCode) return directCode;
  }

  const raw = error instanceof Error ? error.message : String(error ?? '');
  let parsedError = raw;
  if (raw.trim().startsWith('{') && raw.trim().endsWith('}')) {
    try {
      const info = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
      if (info.errorCode) return String(info.errorCode).trim().toLowerCase();
      if (info.error) parsedError = info.error;
    } catch {
      // ignore JSON parse error
    }
  }

  const lower = parsedError.toLowerCase();
  if (lower.includes('permission-denied') || lower.includes('missing or insufficient permissions')) {
    return 'permission-denied';
  }
  if (lower.includes('unauthenticated') || lower.includes('user-token-expired') || lower.includes('not authenticated')) {
    return 'unauthenticated';
  }
  if (lower.includes('deadline-exceeded') || lower.includes('timed out') || lower.includes('timeout')) {
    return 'deadline-exceeded';
  }
  if (
    lower.includes('unavailable') ||
    lower.includes('client is offline') ||
    lower.includes('failed to get document') ||
    lower.includes('network') ||
    lower.includes('offline')
  ) {
    return 'unavailable';
  }
  if (lower.includes('failed-precondition') || lower.includes('requires an index')) {
    return 'failed-precondition';
  }
  if (lower.includes('resource-exhausted') || lower.includes('quota')) {
    return 'resource-exhausted';
  }
  if (lower.includes('already-exists')) {
    return 'already-exists';
  }
  if (lower.includes('not-found')) {
    return 'not-found';
  }
  if (lower.includes('aborted')) {
    return 'aborted';
  }
  return '';
}

export function isInternalAssertionError(error: unknown): boolean {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  let parsedError = raw;
  if (raw.trim().startsWith('{') && raw.trim().endsWith('}')) {
    try {
      const info = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
      if (info.error) parsedError = info.error;
    } catch {
      // ignore JSON parse error
    }
  }
  const lower = `${raw} ${parsedError}`.toLowerCase();
  return (
    lower.includes('internal assertion failed') ||
    lower.includes('unexpected state (id: ca9)') ||
    lower.includes('unexpected state (id: b815)') ||
    (lower.includes('unexpected state') && (lower.includes('id: ca9') || lower.includes('id: b815')))
  );
}

export function isTargetIdCollisionError(error: unknown): boolean {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  let parsedError = raw;
  if (raw.trim().startsWith('{') && raw.trim().endsWith('}')) {
    try {
      const info = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
      if (info.error) parsedError = info.error;
    } catch {
      // ignore JSON parse error
    }
  }
  return `${raw} ${parsedError}`.toLowerCase().includes('target id already exists');
}

export function isTransientFirestoreError(error: unknown): boolean {
  // Never retry once the Firestore SDK instance hits an internal assertion (e.g. b815 / ca9)
  if (isInternalAssertionError(error)) {
    return false;
  }

  // Watch-stream target ID collisions (e.g. `Target ID already exists: 1002`)
  // report gRPC ALREADY_EXISTS from the Listen stream, NOT a document conflict,
  // and are always recoverable via WatchStream reset + retry.
  if (isTargetIdCollisionError(error)) {
    return true;
  }

  const code = extractFirestoreErrorCode(error);
  const raw = error instanceof Error ? error.message : String(error ?? '');
  const lower = `${code} ${raw}`.toLowerCase();

  // Never retry authorization, validation, or semantic precondition errors
  if (
    code === 'permission-denied' ||
    code === 'unauthenticated' ||
    code === 'invalid-argument' ||
    code === 'not-found' ||
    code === 'already-exists' ||
    code === 'failed-precondition' ||
    code === 'out-of-range' ||
    code === 'unimplemented' ||
    code === 'data-loss' ||
    lower.includes('missing or insufficient permissions') ||
    lower.includes('only the owner') ||
    lower.includes('only the registered owner')
  ) {
    return false;
  }

  return (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    code === 'aborted' ||
    code === 'resource-exhausted' ||
    code === 'internal' ||
    code === 'unknown' ||
    code === 'cancelled' ||
    lower.includes('client is offline') ||
    lower.includes('failed to get document') ||
    lower.includes('network') ||
    lower.includes('offline') ||
    lower.includes('timed out') ||
    lower.includes('timeout') ||
    lower.includes('econnreset') ||
    lower.includes('etimedout') ||
    lower.includes('fetch failed') ||
    lower.includes('transport')
  );
}

export type FirestoreSavePhase =
  | 'writing'
  | 'confirming'
  | 'retrying'
  | 'confirmed'
  | 'failed';

export interface FirestoreRetryOptions {
  operationKey?: string;
  maxRetries?: number;
  baseDelayMs?: number;
  timeoutMs?: number;
  confirmTimeoutMs?: number;
  confirmServerWrite?: boolean;
  requireAuth?: boolean;
  waitForPendingWritesFn?: () => Promise<void>;
  verifyServerWritten?: () => Promise<boolean>;
  onRetry?: (attempt: number, error: unknown, delayMs: number) => void;
  onStatusChange?: (status: FirestoreSavePhase, detail?: string) => void;
}

const inFlightFirestoreOps = new Map<string, Promise<unknown>>();

export function getFirestoreTimestampMicros(ts: unknown): number {
  if (!ts || typeof ts !== 'object') return 0;
  const rec = ts as { seconds?: number; nanoseconds?: number; toMillis?: () => number };
  if (typeof rec.seconds === 'number') {
    return rec.seconds * 1_000_000 + Math.floor((rec.nanoseconds ?? 0) / 1000);
  }
  if (typeof rec.toMillis === 'function') {
    return rec.toMillis() * 1000;
  }
  return 0;
}

export async function ensureFirestoreNetworkReady(requireAuth = false): Promise<void> {
  if (requireAuth && !auth.currentUser) {
    const authErr = new Error('User is not authenticated with Firebase.') as Error & { code?: string };
    authErr.code = 'unauthenticated';
    throw authErr;
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const offlineErr = new Error('Internet connection is offline (unavailable).') as Error & { code?: string };
    offlineErr.code = 'unavailable';
    throw offlineErr;
  }

  if (inFlightWatchStreamRecovery) {
    await inFlightWatchStreamRecovery;
  }
}

async function confirmWriteWithServer(options: {
  confirmTimeoutMs: number;
  waitForPendingWritesFn?: () => Promise<void>;
  verifyServerWritten?: () => Promise<boolean>;
}): Promise<void> {
  const { confirmTimeoutMs, waitForPendingWritesFn, verifyServerWritten } = options;

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const offErr = new Error(
      'Network disconnected before Firestore confirmed saving your changes (unavailable).'
    ) as Error & { code?: string };
    offErr.code = 'unavailable';
    throw offErr;
  }

  const confirmWrites = waitForPendingWritesFn ?? (() => waitForPendingWrites(db));

  if (!verifyServerWritten) {
    await withTimeout(
      confirmWrites(),
      confirmTimeoutMs,
      'Firestore server write confirmation timed out (deadline-exceeded).',
      'deadline-exceeded'
    );
    return;
  }

  // Race global waitForPendingWrites with targeted getDocFromServer polling so an unrelated
  // background write in persistentLocalCache cannot stall confirmation of the saved document.
  await new Promise<void>((resolve, reject) => {
    let settled = false;
    let pollTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
    const pollIntervalMs = Math.min(4500, Math.max(1200, Math.floor(confirmTimeoutMs / 4)));

    const cleanup = () => {
      if (pollTimer) {
        globalThis.clearTimeout(pollTimer);
        pollTimer = null;
      }
      globalThis.clearTimeout(deadlineTimer);
    };

    const finishResolve = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };

    const finishReject = (err: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const deadlineTimer = globalThis.setTimeout(async () => {
      if (settled) return;
      try {
        const verified = await verifyServerWritten();
        if (verified) {
          finishResolve();
          return;
        }
      } catch {
        // Ignore verification probe failure and surface timeout error
      }
      const timeoutErr = new Error(
        'Firestore server write confirmation timed out (deadline-exceeded).'
      ) as Error & { code?: string };
      timeoutErr.code = 'deadline-exceeded';
      finishReject(timeoutErr);
    }, confirmTimeoutMs);

    const schedulePoll = () => {
      if (settled) return;
      pollTimer = globalThis.setTimeout(async () => {
        if (settled) return;
        try {
          const verified = await verifyServerWritten();
          if (verified) {
            finishResolve();
            return;
          }
        } catch {
          // Keep waiting until waitForPendingWrites resolves or deadline expires
        }
        schedulePoll();
      }, pollIntervalMs);
    };
    schedulePoll();

    confirmWrites().then(
      () => finishResolve(),
      async (err) => {
        if (settled) return;
        try {
          const verified = await verifyServerWritten();
          if (verified) {
            finishResolve();
            return;
          }
        } catch {
          // Fall through and reject with original error
        }
        finishReject(err);
      }
    );
  });
}

export async function executeFirestoreWithRetry<T>(
  fn: () => Promise<T>,
  options: FirestoreRetryOptions = {}
): Promise<T> {
  const {
    operationKey,
    maxRetries = 3,
    baseDelayMs = 500,
    timeoutMs = 20000,
    confirmTimeoutMs,
    confirmServerWrite = false,
    requireAuth = false,
    waitForPendingWritesFn,
    verifyServerWritten,
    onRetry,
    onStatusChange,
  } = options;

  const effectiveConfirmTimeoutMs = confirmTimeoutMs ?? Math.max(timeoutMs, 24000);

  if (operationKey && inFlightFirestoreOps.has(operationKey)) {
    return inFlightFirestoreOps.get(operationKey) as Promise<T>;
  }

  const run = async (): Promise<T> => {
    await ensureFirestoreNetworkReady(requireAuth);

    let lastError: unknown;
    let writeQueuedLocally = false;
    let queuedResult!: T;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        if (attempt > 0) {
          await ensureFirestoreNetworkReady(requireAuth);
          // Before re-running write fn(), check if an earlier attempt actually committed on server
          if (verifyServerWritten) {
            const alreadyCommitted = await verifyServerWritten().catch(() => false);
            if (alreadyCommitted) {
              if (connectionState.status !== 'connected') {
                setConnectionState({
                  status: 'connected',
                  error: null,
                  lastCheckedAt: Date.now(),
                });
              }
              onStatusChange?.('confirmed');
              return queuedResult;
            }
          }
        }

        if (!writeQueuedLocally) {
          onStatusChange?.('writing');
          queuedResult = await withTimeout(
            fn(),
            timeoutMs,
            'Firestore operation timed out while waiting for server response (deadline-exceeded).',
            'deadline-exceeded'
          );
          writeQueuedLocally = true;
        }

        if (confirmServerWrite) {
          onStatusChange?.('confirming');
          await confirmWriteWithServer({
            confirmTimeoutMs: effectiveConfirmTimeoutMs,
            waitForPendingWritesFn,
            verifyServerWritten,
          });
        }

        if (connectionState.status !== 'connected') {
          setConnectionState({
            status: 'connected',
            error: null,
            lastCheckedAt: Date.now(),
          });
        }
        onStatusChange?.('confirmed');
        return queuedResult;
      } catch (err) {
        lastError = err;
        const canRetry = attempt < maxRetries && isTransientFirestoreError(err);
        if (!canRetry) {
          const code = extractFirestoreErrorCode(err);
          if (code === 'unavailable' || code === 'deadline-exceeded') {
            setConnectionState({
              status: 'offline',
              error: formatFirestorePermissionError(err),
              lastCheckedAt: Date.now(),
            });
          }
          onStatusChange?.('failed', formatFirestorePermissionError(err));
          throw err;
        }

        const jitter = Math.floor(Math.random() * 250);
        const delayMs = Math.min(8000, baseDelayMs * Math.pow(2, attempt) + jitter);
        onStatusChange?.('retrying', `Retry ${attempt + 1}/${maxRetries} in ${delayMs}ms`);
        onRetry?.(attempt + 1, err, delayMs);
        if (isTargetIdCollisionError(err)) {
          await recoverFirestoreWatchStream().catch(() => false);
        }
        await new Promise<void>((resolve) => globalThis.setTimeout(resolve, delayMs));
      }
    }

    onStatusChange?.('failed', formatFirestorePermissionError(lastError));
    throw lastError;
  };

  const trackedPromise = run().finally(() => {
    if (operationKey && inFlightFirestoreOps.get(operationKey) === trackedPromise) {
      inFlightFirestoreOps.delete(operationKey);
    }
  });

  if (operationKey) {
    inFlightFirestoreOps.set(operationKey, trackedPromise);
  }
  return trackedPromise;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const rawCode = extractFirestoreErrorCode(error);
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    ...(rawCode ? { errorCode: rawCode } : {}),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  const thrown = new Error(JSON.stringify(errInfo)) as Error & { code?: string };
  if (rawCode) {
    thrown.code = rawCode;
  }
  throw thrown;
}

export interface FormatFirestoreErrorOptions {
  localDataPreserved?: boolean;
}

export function formatFirestorePermissionError(
  error: unknown,
  options?: FormatFirestoreErrorOptions
): string {
  const rawCode = extractFirestoreErrorCode(error);
  const raw = error instanceof Error ? error.message : String(error ?? '');
  let parsedError = raw;
  let op = '';
  let path = '';

  if (raw.trim().startsWith('{') && raw.trim().endsWith('}')) {
    try {
      const info = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
      if (info.error) parsedError = info.error;
      if (info.operationType) op = info.operationType;
      if (info.path) path = info.path;
    } catch {
      // Keep original string if JSON parse fails
    }
  }

  const hasLocalDraft = options?.localDataPreserved === true;
  if (isInternalAssertionError(error)) {
    return hasLocalDraft
      ? 'Realtime database sync encountered an unexpected state. Your form data is safe — please reload the page to reconnect safely.'
      : 'Realtime database sync encountered an unexpected state. Please reload the page to reconnect safely.';
  }

  const lower = `${rawCode} ${parsedError}`.toLowerCase();
  if (
    rawCode === 'permission-denied' ||
    lower.includes('permission-denied') ||
    lower.includes('missing or insufficient permissions')
  ) {
    const target = path ? ` (${op ? `${op} on ` : ''}${path})` : '';
    const detailSuffix =
      parsedError.toLowerCase().includes('only the owner') ||
      parsedError.toLowerCase().includes('only the registered owner')
        ? ` ${parsedError.replace(/^permission-denied:\s*/i, '')}`
        : '';
    return `Database permission denied${target}.${detailSuffix || ' Please verify you are signed in with the authorized shop/account owner and try again.'}`;
  }

  if (
    rawCode === 'unauthenticated' ||
    lower.includes('unauthenticated') ||
    lower.includes('user-token-expired') ||
    lower.includes('requires authentication') ||
    lower.includes('not authenticated')
  ) {
    return hasLocalDraft
      ? 'Your sign-in session expired or is not authenticated. Please sign in again and tap Retry — your form data is safe.'
      : 'Your sign-in session expired or is not authenticated. Please sign in again and tap Retry.';
  }

  if (
    rawCode === 'deadline-exceeded' ||
    lower.includes('deadline-exceeded') ||
    lower.includes('timed out') ||
    lower.includes('timeout')
  ) {
    return hasLocalDraft
      ? 'Request timed out while waiting for Firestore to confirm your save. Your form data is safe — please tap Retry.'
      : 'Request timed out while waiting for Firestore to confirm your save. Please check your internet connection and tap Retry.';
  }

  if (
    rawCode === 'unavailable' ||
    lower.includes('unavailable') ||
    lower.includes('network') ||
    lower.includes('offline') ||
    lower.includes('failed to get document')
  ) {
    return hasLocalDraft
      ? 'Network connection interrupted while reaching Firestore. Your form data is safe — please tap Retry.'
      : 'Network connection interrupted while reaching Firestore. Please check your internet connection and tap Retry.';
  }

  if (rawCode === 'failed-precondition' || lower.includes('failed-precondition')) {
    return hasLocalDraft
      ? 'Database operation requires an active setup/index precondition. Your form data is safe — please try again.'
      : 'Database operation requires an active setup/index precondition. Please try again.';
  }

  if (isTargetIdCollisionError(error)) {
    return hasLocalDraft
      ? 'Realtime Firestore sync stream is reconnecting. Your form data is safe — please tap Retry.'
      : 'Realtime Firestore sync stream is reconnecting. Please wait a moment and tap Retry.';
  }

  if (rawCode === 'resource-exhausted' || lower.includes('resource-exhausted')) {
    return hasLocalDraft
      ? 'Database traffic is temporarily busy. Please wait a few seconds and tap Retry — your form data is safe.'
      : 'Database traffic is temporarily busy. Please wait a few seconds and tap Retry.';
  }

  return parsedError || 'Unable to save changes to Firestore. Please try again.';
}

export const formatFirestoreError = formatFirestorePermissionError;

export interface ResilientSnapshotOptions {
  maxTargetRetries?: number;
  baseDelayMs?: number;
  onRecovered?: () => void;
  recoverStreamFn?: () => Promise<boolean>;
  subscribeFn?: (
    onNext: (snapshot: unknown) => void,
    onError: (err: unknown) => void
  ) => Unsubscribe;
}

let nextRecoverySlot = 0;

export function subscribeResilientSnapshot<
  AppModelType = DocumentData,
  DbModelType extends DocumentData = DocumentData,
>(
  target: Query<AppModelType, DbModelType>,
  onNext: (snapshot: QuerySnapshot<AppModelType, DbModelType>) => void,
  onError?: (error: FirestoreError) => void,
  options?: ResilientSnapshotOptions
): Unsubscribe;
export function subscribeResilientSnapshot<
  AppModelType = DocumentData,
  DbModelType extends DocumentData = DocumentData,
>(
  target: DocumentReference<AppModelType, DbModelType>,
  onNext: (snapshot: DocumentSnapshot<AppModelType, DbModelType>) => void,
  onError?: (error: FirestoreError) => void,
  options?: ResilientSnapshotOptions
): Unsubscribe;
export function subscribeResilientSnapshot(
  target: Query<DocumentData, DocumentData> | DocumentReference<DocumentData, DocumentData>,
  onNext: (snapshot: never) => void,
  onError?: (error: FirestoreError) => void,
  options?: ResilientSnapshotOptions
): Unsubscribe {
  const maxTargetRetries = options?.maxTargetRetries ?? 4;
  const baseDelayMs = options?.baseDelayMs ?? 450;
  const recoverFn = options?.recoverStreamFn ?? (() => recoverFirestoreWatchStream());

  let disposed = false;
  let retryCount = 0;
  let retryTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
  let currentUnsub: Unsubscribe = () => {};
  let errored = false;

  const attach = () => {
    if (disposed) return;
    if (!errored) {
      try {
        currentUnsub();
      } catch {
        // Ignore unsubscribe errors on already-closed watch streams
      }
    }
    errored = false;
    const handleNext = (snap: unknown) => {
      if (disposed) return;
      retryCount = 0;
      options?.onRecovered?.();
      onNext(snap as never);
    };
    const handleError = (err: unknown) => {
      if (disposed) return;
      errored = true;
      if (isInternalAssertionError(err)) {
        onError?.(err as FirestoreError);
        return;
      }
      if (isTargetIdCollisionError(err) && retryCount < maxTargetRetries) {
        retryCount += 1;
        // Stagger colliding listeners so 8-12 streams never re-attach on the same tick
        const slot = nextRecoverySlot++ % 8;
        const slotStaggerMs = slot * 140;
        const jitter = Math.floor(Math.random() * 180);
        const delayMs = Math.min(5500, baseDelayMs * Math.pow(2, retryCount - 1) + slotStaggerMs + jitter);
        console.warn(
          `[OPM Firestore Stream Recovery] Re-attaching listener (${retryCount}/${maxTargetRetries}, wave #${watchStreamRecoveryCount}, +${delayMs}ms) after target collision:`,
          err instanceof Error ? err.message : String(err)
        );
        void recoverFn().finally(() => {
          if (disposed) return;
          retryTimer = globalThis.setTimeout(() => {
            retryTimer = null;
            attach();
          }, delayMs);
        });
        return;
      }
      onError?.(err as FirestoreError);
    };

    if (options?.subscribeFn) {
      currentUnsub = options.subscribeFn(handleNext, handleError);
    } else if ('type' in target && target.type === 'document') {
      currentUnsub = onSnapshot(
        target as DocumentReference<DocumentData, DocumentData>,
        handleNext as (snap: DocumentSnapshot<DocumentData, DocumentData>) => void,
        handleError as (err: FirestoreError) => void
      );
    } else {
      currentUnsub = onSnapshot(
        target as Query<DocumentData, DocumentData>,
        handleNext as (snap: QuerySnapshot<DocumentData, DocumentData>) => void,
        handleError as (err: FirestoreError) => void
      );
    }
  };

  attach();

  return () => {
    disposed = true;
    if (retryTimer !== null) {
      globalThis.clearTimeout(retryTimer);
      retryTimer = null;
    }
    try {
      currentUnsub();
    } catch {
      // Ignore cleanup error on closed watch stream
    }
  };
}

export interface StorageUploadErrorInfo {
  stage: 'storage';
  code: string;
  message: string;
  bucket: string;
  path: string;
  authUid: string | null;
  emailVerified: boolean | null;
  isAnonymous: boolean | null;
  targetOwnerUid: string;
  roleContext: string;
  fileSize?: number;
  contentType?: string;
}

export function getConfiguredStorageBucket(): string {
  return String(firebaseConfig?.storageBucket || '')
    .replace(/^gs:\/\//i, '')
    .trim();
}

export function isCurrentUserBootstrappedAdmin(): boolean {
  const u = auth.currentUser;
  if (!u || u.isAnonymous) return false;
  return Boolean(u.emailVerified && u.email && u.email.toLowerCase() === ADMIN_EMAIL);
}

export function logStorageUploadError(
  info: StorageUploadErrorInfo,
  severity: 'error' | 'warn' = 'error'
): StorageUploadErrorInfo {
  if (severity === 'warn') {
    console.warn('[OPM Storage Fallback]', JSON.stringify(info));
  } else {
    console.error('[OPM Storage Upload Error]', JSON.stringify(info));
  }
  return info;
}

const STORAGE_UNAVAILABLE_TTL_MS = 30 * 60 * 1000;
const storageBucketUnavailableUntil = new Map<string, number>();
let warnedFallbackBuckets = new Set<string>();

function isBucketUnprovisionedCode(errCode: string, message: string): boolean {
  const lower = `${errCode} ${message}`.toLowerCase();
  return (
    errCode === 'storage/unknown' ||
    errCode === 'storage/bucket-not-found' ||
    errCode === 'storage/project-not-found' ||
    lower.includes('storage/unknown') ||
    lower.includes('bucket-not-found') ||
    lower.includes('project-not-found') ||
    lower.includes('404')
  );
}

function isStorageBucketKnownUnavailable(bucketName: string): boolean {
  const memExp = storageBucketUnavailableUntil.get(bucketName);
  if (memExp && memExp > Date.now()) return true;
  if (typeof window !== 'undefined') {
    try {
      const raw = window.sessionStorage.getItem(`opm_storage_unavail_${bucketName}`);
      if (raw) {
        const exp = Number(raw);
        if (Number.isFinite(exp) && exp > Date.now()) {
          storageBucketUnavailableUntil.set(bucketName, exp);
          return true;
        }
        window.sessionStorage.removeItem(`opm_storage_unavail_${bucketName}`);
      }
    } catch {
      // Ignore restricted sessionStorage
    }
  }
  return false;
}

function markStorageBucketUnavailable(bucketName: string): void {
  const exp = Date.now() + STORAGE_UNAVAILABLE_TTL_MS;
  storageBucketUnavailableUntil.set(bucketName, exp);
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(`opm_storage_unavail_${bucketName}`, String(exp));
    } catch {
      // Ignore restricted sessionStorage
    }
  }
}

function markStorageBucketConfirmed(bucketName: string): void {
  storageBucketUnavailableUntil.delete(bucketName);
  warnedFallbackBuckets.delete(bucketName);
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.removeItem(`opm_storage_unavail_${bucketName}`);
    } catch {
      // Ignore restricted sessionStorage
    }
  }
}

function recordRecoveredStorageFailure(
  info: StorageUploadErrorInfo,
  errCode: string,
  message: string
): StorageUploadErrorInfo {
  const unprovisioned = isBucketUnprovisionedCode(errCode, message);
  if (unprovisioned) {
    markStorageBucketUnavailable(info.bucket);
  }
  if (unprovisioned || info.code === 'storage/upload-failed') {
    if (!warnedFallbackBuckets.has(info.bucket)) {
      warnedFallbackBuckets.add(info.bucket);
      return logStorageUploadError(info, 'warn');
    }
    return info;
  }
  return logStorageUploadError(info, 'warn');
}

export function formatStorageUploadError(error: unknown): string {
  const rawCode =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const rawMsg = error instanceof Error ? error.message : String(error ?? '');
  const lower = `${rawCode} ${rawMsg}`.toLowerCase();

  if (
    rawCode === 'storage/unauthorized' ||
    lower.includes('storage/unauthorized') ||
    lower.includes('does not have permission to access')
  ) {
    return `Storage permission denied (${rawCode || 'storage/unauthorized'}). Please check Firebase Storage Rules and verify you are signed in to your own account.`;
  }
  if (rawCode === 'storage/unauthenticated' || lower.includes('unauthenticated')) {
    return 'Authentication expired. Please sign in again to upload photos.';
  }
  if (
    rawCode === 'storage/bucket-not-found' ||
    rawCode === 'storage/project-not-found' ||
    rawCode === 'storage/unknown' ||
    lower.includes('bucket-not-found') ||
    lower.includes('storage/unknown')
  ) {
    return `Firebase Storage bucket "${getConfiguredStorageBucket() || 'default'}" not found or not enabled.`;
  }
  if (rawCode === 'storage/quota-exceeded') {
    return 'Firebase Storage quota exceeded. Please try again later.';
  }
  return formatFirestorePermissionError(error);
}

export async function getAuthHeader(): Promise<Record<string, string>> {
  if (!auth.currentUser && typeof auth.authStateReady === 'function') {
    await withTimeout(auth.authStateReady(), 3000, 'Auth state check timed out.').catch(
      () => undefined
    );
  }
  const user = auth.currentUser;
  if (!user) return {};
  const token = await user.getIdToken(false).catch(() => user.getIdToken(true));
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

let cachedWebpSupport: boolean | null = null;
function supportsCanvasWebp(): boolean {
  if (cachedWebpSupport !== null) return cachedWebpSupport;
  if (typeof document === 'undefined') {
    cachedWebpSupport = false;
    return false;
  }
  try {
    const c = document.createElement('canvas');
    c.width = 2;
    c.height = 2;
    cachedWebpSupport = c.toDataURL('image/webp').startsWith('data:image/webp');
  } catch {
    cachedWebpSupport = false;
  }
  return cachedWebpSupport;
}

async function decodeImageFromFileFast(file: File): Promise<{
  width: number;
  height: number;
  drawToCanvas: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        drawToCanvas: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        cleanup: () => {
          try {
            bitmap.close();
          } catch {
            // Ignore close failure
          }
        },
      };
    } catch {
      // Fallback to object URL / FileReader
    }
  }

  const objectUrl =
    typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
      ? URL.createObjectURL(file)
      : '';

  const imgSrc =
    objectUrl ||
    (await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () =>
        typeof reader.result === 'string'
          ? resolve(reader.result)
          : reject(new Error('Invalid image file'));
      reader.onerror = () => reject(new Error('Failed to read image file'));
      reader.readAsDataURL(file);
    }));

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Unable to decode image'));
    image.src = imgSrc;
  });

  return {
    width: img.width,
    height: img.height,
    drawToCanvas: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
    cleanup: () => {
      if (objectUrl) {
        try {
          URL.revokeObjectURL(objectUrl);
        } catch {
          // Ignore revoke failure
        }
      }
    },
  };
}

export async function compressImageForFirestore(
  file: File,
  maxDim = 420,
  quality = 0.68,
  maxBytes = 58000
): Promise<string> {
  const safeMaxBytes = Math.min(Math.max(maxBytes, 12000), 64000);
  const decoded = await decodeImageFromFileFast(file);
  const targetMime = supportsCanvasWebp() ? 'image/webp' : 'image/jpeg';

  try {
    let currentDim = maxDim;
    for (let pass = 0; pass < 4; pass++) {
      const scale = Math.min(1, currentDim / Math.max(decoded.width, decoded.height));
      const targetW = Math.max(1, Math.round(decoded.width * scale));
      const targetH = Math.max(1, Math.round(decoded.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) break;
      if (targetMime === 'image/jpeg') {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);
      }
      decoded.drawToCanvas(ctx, targetW, targetH);

      for (const q of [quality, 0.48, 0.34, 0.24]) {
        const compressed = canvas.toDataURL(targetMime, q);
        if (compressed.length <= safeMaxBytes) {
          return compressed;
        }
      }
      currentDim = Math.round(currentDim * 0.72);
    }

    // Last-resort tiny thumbnail guaranteed <= 60KB
    for (const [dim, q] of [
      [160, 0.38],
      [128, 0.24],
    ] as const) {
      const fallbackCanvas = document.createElement('canvas');
      fallbackCanvas.width = dim;
      fallbackCanvas.height = dim;
      const fallbackCtx = fallbackCanvas.getContext('2d');
      if (fallbackCtx) {
        if (targetMime === 'image/jpeg') {
          fallbackCtx.fillStyle = '#FFFFFF';
          fallbackCtx.fillRect(0, 0, dim, dim);
        }
        decoded.drawToCanvas(fallbackCtx, dim, dim);
        const out = fallbackCanvas.toDataURL(targetMime, q);
        if (out.length <= 64500) {
          return out;
        }
      }
    }
    throw new Error('Image is too large. Please select a smaller photo.');
  } finally {
    decoded.cleanup();
  }
}

const VALID_STORAGE_SEGMENT_RE = /^[a-zA-Z0-9_\-]{1,128}$/;

const sanitizeStorageUid = (uid: string): string =>
  uid.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128) || `id_${Date.now()}`;

function assertExactStorageOwnerUid(uid: string, contextLabel: string): string {
  const trimmed = uid.trim();
  if (!trimmed || !VALID_STORAGE_SEGMENT_RE.test(trimmed)) {
    throw new Error(`Invalid owner UID for ${contextLabel}. Please sign in again.`);
  }
  return trimmed;
}

export function buildUserProfilePhotoPath(userId: string, ext: 'jpg' | 'webp' | 'png' = 'jpg'): string {
  const safeUid = assertExactStorageOwnerUid(userId, 'user profile photo');
  return `users/${safeUid}/profile-photo.${ext}`;
}

export function buildRetailerMaterialPhotoPath(params: {
  shopId: string;
  ownerUid: string;
  materialId: string;
  index: number;
  nonce: string;
  ext: 'webp' | 'jpg' | 'png';
}): string {
  const safeShopId = sanitizeStorageUid(params.shopId);
  const safeOwnerUid = assertExactStorageOwnerUid(params.ownerUid, 'retailer product upload');
  const safeMatId = sanitizeStorageUid(params.materialId);
  const safeIdx = Math.max(1, Math.floor(params.index) + 1);
  return `shops/${safeShopId}/materials/${safeOwnerUid}/${safeMatId}/photo_${safeIdx}_${params.nonce}.${params.ext}`;
}

export function buildRetailerShopProfilePhotoPath(params: {
  shopId: string;
  ownerUid: string;
  kind: 'ownerPhoto' | 'shopPhoto';
  nonce: string;
  ext: 'webp' | 'jpg';
}): string {
  const safeShopId = sanitizeStorageUid(params.shopId);
  const safeOwnerUid = assertExactStorageOwnerUid(params.ownerUid, 'shop profile upload');
  return `shops/${safeShopId}/profile/${safeOwnerUid}/${params.kind}_${params.nonce}.${params.ext}`;
}

export function buildDistributorProductPhotoPath(params: {
  distributorId: string;
  ownerUid: string;
  productId: string;
  index: number;
  nonce: string;
  ext: 'webp' | 'jpg' | 'png';
}): string {
  const safeDistId = sanitizeStorageUid(params.distributorId);
  const safeOwnerUid = assertExactStorageOwnerUid(params.ownerUid, 'distributor product upload');
  const safeProdId = sanitizeStorageUid(params.productId);
  const safeIdx = Math.max(1, Math.floor(params.index) + 1);
  return `distributors/${safeDistId}/products/${safeOwnerUid}/${safeProdId}/photo_${safeIdx}_${params.nonce}.${params.ext}`;
}

export function buildDistributorProfilePhotoPath(params: {
  distributorId: string;
  ownerUid: string;
  nonce: string;
  ext: 'webp' | 'jpg';
}): string {
  const safeDistId = sanitizeStorageUid(params.distributorId);
  const safeOwnerUid = assertExactStorageOwnerUid(params.ownerUid, 'distributor profile upload');
  return `distributors/${safeDistId}/profile/${safeOwnerUid}/logo_${params.nonce}.${params.ext}`;
}

function getFirebaseStorageWithBucket(
  storageMod: typeof import('firebase/storage')
): import('firebase/storage').FirebaseStorage {
  const bucket = getConfiguredStorageBucket();
  return bucket ? storageMod.getStorage(app, `gs://${bucket}`) : storageMod.getStorage(app);
}

async function ensureFreshStorageAuthUser(
  targetOwnerUid: string,
  roleContext: string
): Promise<{
  uid: string;
  emailVerified: boolean;
  isAnonymous: boolean;
  isAdmin: boolean;
}> {
  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.isAnonymous) {
    const authErr = new Error('Please sign in again before uploading images.');
    logStorageUploadError({
      stage: 'storage',
      code: 'auth/unauthenticated',
      message: authErr.message,
      bucket: getConfiguredStorageBucket() || '(unset)',
      path: '(pre-upload)',
      authUid: currentUser?.uid ?? null,
      emailVerified: currentUser?.emailVerified ?? null,
      isAnonymous: currentUser?.isAnonymous ?? null,
      targetOwnerUid,
      roleContext,
    });
    throw authErr;
  }

  try {
    await currentUser.getIdToken(false);
  } catch (tokenErr) {
    logStorageUploadError({
      stage: 'storage',
      code: 'auth/token-refresh-failed',
      message: tokenErr instanceof Error ? tokenErr.message : String(tokenErr),
      bucket: getConfiguredStorageBucket() || '(unset)',
      path: '(token-refresh)',
      authUid: currentUser.uid,
      emailVerified: currentUser.emailVerified,
      isAnonymous: currentUser.isAnonymous,
      targetOwnerUid,
      roleContext,
    });
  }

  const isAdmin = isCurrentUserBootstrappedAdmin();
  if (currentUser.uid !== targetOwnerUid && !isAdmin) {
    const mismatchErr = new Error(
      `Account UID mismatch during upload (${currentUser.uid} != ${targetOwnerUid}). Please sign in to the owner account.`
    );
    logStorageUploadError({
      stage: 'storage',
      code: 'storage/owner-uid-mismatch',
      message: mismatchErr.message,
      bucket: getConfiguredStorageBucket() || '(unset)',
      path: '(pre-upload-owner-check)',
      authUid: currentUser.uid,
      emailVerified: currentUser.emailVerified,
      isAnonymous: currentUser.isAnonymous,
      targetOwnerUid,
      roleContext,
    });
    throw mismatchErr;
  }

  return {
    uid: currentUser.uid,
    emailVerified: Boolean(currentUser.emailVerified),
    isAnonymous: Boolean(currentUser.isAnonymous),
    isAdmin,
  };
}

export async function saveCustomerProfilePhotoToStorage(
  uid: string,
  blob: Blob,
  fallbackDataUrl: string
): Promise<{ photoUrl: string; source: 'storage' | 'firestore' }> {
  const safeTargetUid = assertExactStorageOwnerUid(uid, 'profile photo');
  const authState = await ensureFreshStorageAuthUser(safeTargetUid, 'user-profile');
  const bucketName = getConfiguredStorageBucket() || '(default)';
  const objectPath = buildUserProfilePhotoPath(safeTargetUid, 'jpg');

  if (isStorageBucketKnownUnavailable(bucketName) && fallbackDataUrl && fallbackDataUrl.length <= 64500) {
    return {
      photoUrl: fallbackDataUrl,
      source: 'firestore',
    };
  }

  try {
    const storageMod = await import('firebase/storage');
    const storage = getFirebaseStorageWithBucket(storageMod);
    const photoRef = storageMod.ref(storage, objectPath);

    const uploadPromise = storageMod
      .uploadBytes(photoRef, blob, {
        contentType: 'image/jpeg',
        cacheControl: 'public,max-age=31536000',
      })
      .then(() => storageMod.getDownloadURL(photoRef));

    const timeoutPromise = new Promise<never>((_, reject) => {
      window.setTimeout(() => reject(new Error('Storage upload timed out')), 12000);
    });

    const downloadUrl = await Promise.race([uploadPromise, timeoutPromise]);
    markStorageBucketConfirmed(bucketName);
    const separator = downloadUrl.includes('?') ? '&' : '?';
    return {
      photoUrl: `${downloadUrl}${separator}t=${Date.now()}`,
      source: 'storage',
    };
  } catch (err) {
    const errCode = (err as { code?: string } | null)?.code || 'storage/upload-failed';
    const errMsg = err instanceof Error ? err.message : String(err);
    const info: StorageUploadErrorInfo = {
      stage: 'storage',
      code: errCode,
      message: errMsg,
      bucket: bucketName,
      path: objectPath,
      authUid: authState.uid,
      emailVerified: authState.emailVerified,
      isAnonymous: authState.isAnonymous,
      targetOwnerUid: safeTargetUid,
      roleContext: 'user-profile',
      fileSize: blob.size,
      contentType: blob.type || 'image/jpeg',
    };
    if (fallbackDataUrl && fallbackDataUrl.length <= 64500) {
      recordRecoveredStorageFailure(info, errCode, errMsg);
      return {
        photoUrl: fallbackDataUrl,
        source: 'firestore',
      };
    }
    logStorageUploadError(info, 'error');
    throw new Error(formatStorageUploadError(err));
  }
}

export async function deleteCustomerProfilePhotoFromStorage(uid: string): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || (currentUser.uid !== uid && !isCurrentUserBootstrappedAdmin())) return;
  try {
    const storageMod = await import('firebase/storage');
    const storage = getFirebaseStorageWithBucket(storageMod);
    const objectPath = buildUserProfilePhotoPath(uid, 'jpg');
    const photoRef = storageMod.ref(storage, objectPath);
    await Promise.race([
      storageMod.deleteObject(photoRef),
      new Promise<void>((resolve) => {
        window.setTimeout(resolve, 6000);
      }),
    ]);
  } catch {
    // Ignore missing object or Storage not enabled; Firestore photoUrl will still be cleared.
  }
}

async function renderImageFileToOptimizedBlob(
  file: File,
  maxDim = 1080,
  quality = 0.8
): Promise<{ blob: Blob; contentType: 'image/webp' | 'image/jpeg'; ext: 'webp' | 'jpg' }> {
  const decoded = await decodeImageFromFileFast(file);
  const useWebp = supportsCanvasWebp();
  const contentType: 'image/webp' | 'image/jpeg' = useWebp ? 'image/webp' : 'image/jpeg';
  const ext: 'webp' | 'jpg' = useWebp ? 'webp' : 'jpg';

  try {
    const scale = Math.min(1, maxDim / Math.max(decoded.width, decoded.height));
    const targetW = Math.max(1, Math.round(decoded.width * scale));
    const targetH = Math.max(1, Math.round(decoded.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Unable to prepare image for upload.');
    }
    if (!useWebp) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, targetW, targetH);
    }
    decoded.drawToCanvas(ctx, targetW, targetH);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => {
          if (b) resolve(b);
          else reject(new Error('Unable to encode image for upload.'));
        },
        contentType,
        quality
      );
    });
    return { blob, contentType, ext };
  } finally {
    decoded.cleanup();
  }
}

export interface ProductPhotoUploadInput {
  file?: File;
  existingUrl?: string;
}

function sanitizePreservedProductUrl(rawUrl?: string): string {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('data:image/')) {
    if (trimmed.length > 64500 || !trimmed.includes(';base64,')) return '';
    return trimmed;
  }
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return trimmed.slice(0, 2048);
  }
  return '';
}

function getOriginalImageExtension(file: File): 'jpg' | 'png' | 'webp' {
  const mime = (file.type || '').toLowerCase();
  if (mime.includes('png')) return 'png';
  if (mime.includes('webp')) return 'webp';
  const name = (file.name || '').toLowerCase();
  if (name.endsWith('.png')) return 'png';
  if (name.endsWith('.webp')) return 'webp';
  return 'jpg';
}

export async function uploadProductPhotosToStorage(params: {
  shopId: string;
  ownerUid: string;
  materialId: string;
  items: ProductPhotoUploadInput[];
  preserveOriginal?: boolean;
  onProgress?: (completed: number, total: number) => void;
}): Promise<{
  photoUrls: string[];
  coverPhotoUrl?: string;
  storageUploadsSucceeded: number;
  storageErrors: StorageUploadErrorInfo[];
}> {
  const targetOwnerUid = assertExactStorageOwnerUid(params.ownerUid, 'product photo upload');
  const authState = await ensureFreshStorageAuthUser(targetOwnerUid, 'retailer-product');

  const boundedItems = params.items.slice(0, 12);
  if (boundedItems.length === 0) {
    return {
      photoUrls: [],
      coverPhotoUrl: undefined,
      storageUploadsSucceeded: 0,
      storageErrors: [],
    };
  }

  const bucketName = getConfiguredStorageBucket() || '(default)';
  let storageUnavailable = isStorageBucketKnownUnavailable(bucketName);
  const storageMod = storageUnavailable
    ? null
    : await import('firebase/storage').catch((impErr) => {
        logStorageUploadError(
          {
            stage: 'storage',
            code: 'storage/sdk-load-failed',
            message: impErr instanceof Error ? impErr.message : String(impErr),
            bucket: bucketName,
            path: '(sdk-import)',
            authUid: authState.uid,
            emailVerified: authState.emailVerified,
            isAnonymous: authState.isAnonymous,
            targetOwnerUid,
            roleContext: 'retailer-product',
          },
          'warn'
        );
        return null;
      });
  const storage = storageMod ? getFirebaseStorageWithBucket(storageMod) : null;
  const nonceBase = Date.now().toString(36);
  const keepExactOriginal = Boolean(params.preserveOriginal);

  // Adaptive per-photo byte budget so 1..12 fallback data URLs stay well inside 600 KB (<= 1 MiB Firestore doc cap)
  const fallbackDim = boundedItems.length > 8 ? 280 : boundedItems.length > 5 ? 320 : 400;
  const fallbackQuality = boundedItems.length > 8 ? 0.46 : boundedItems.length > 5 ? 0.52 : 0.62;
  const fallbackBudgetBytes = Math.min(
    54000,
    Math.max(16000, Math.floor(600000 / Math.max(1, boundedItems.length)))
  );

  const resolvedUrls: string[] = new Array(boundedItems.length).fill('');
  const storageErrors: StorageUploadErrorInfo[] = [];
  let storageUploadsSucceeded = 0;
  let completedCount = 0;
  params.onProgress?.(0, boundedItems.length);

  // Generate compact WebP listing thumbnail for cover photo #1 only when not strictly preserving original
  const firstCoverFile = !keepExactOriginal ? boundedItems[0]?.file : undefined;
  const listingThumbPromise: Promise<string | undefined> = firstCoverFile
    ? compressImageForFirestore(firstCoverFile, 360, 0.64, 30000).catch(() => undefined)
    : Promise.resolve(undefined);

  const uploadSingle = async (item: ProductPhotoUploadInput, index: number) => {
    try {
      if (!item.file) {
        const preserved = sanitizePreservedProductUrl(item.existingUrl);
        if (preserved) {
          resolvedUrls[index] = preserved;
        }
        return;
      }

      let uploadedUrl = '';
      if (storageMod && storage && !storageUnavailable) {
        let objectPath = `shops/${sanitizeStorageUid(params.shopId)}/materials/${targetOwnerUid}/${sanitizeStorageUid(params.materialId)}/photo_${index + 1}_${nonceBase}.jpg`;
        try {
          let blobToUpload: Blob;
          let contentType: string;
          let ext: 'webp' | 'jpg' | 'png';

          if (
            keepExactOriginal &&
            item.file.size > 0 &&
            item.file.size <= 5 * 1024 * 1024 &&
            (!item.file.type || item.file.type.startsWith('image/'))
          ) {
            blobToUpload = item.file;
            contentType =
              item.file.type && item.file.type.startsWith('image/')
                ? item.file.type
                : 'image/jpeg';
            ext = getOriginalImageExtension(item.file);
          } else {
            const optimized = await renderImageFileToOptimizedBlob(
              item.file,
              keepExactOriginal ? 1920 : 1080,
              keepExactOriginal ? 0.92 : 0.8
            );
            blobToUpload = optimized.blob;
            contentType = optimized.contentType;
            ext = optimized.ext;
          }

          objectPath = buildRetailerMaterialPhotoPath({
            shopId: params.shopId,
            ownerUid: targetOwnerUid,
            materialId: params.materialId,
            index,
            nonce: nonceBase,
            ext,
          });
          const photoRef = storageMod.ref(storage, objectPath);
          const uploadTask = storageMod
            .uploadBytes(photoRef, blobToUpload, {
              contentType,
              cacheControl: 'public,max-age=31536000,immutable',
            })
            .then(() => storageMod.getDownloadURL(photoRef));
          const timeoutTask = new Promise<never>((_, reject) => {
            window.setTimeout(() => reject(new Error('Storage upload timed out')), 12000);
          });
          uploadedUrl = await Promise.race([uploadTask, timeoutTask]);
          markStorageBucketConfirmed(bucketName);
          storageUploadsSucceeded += 1;
        } catch (err) {
          const errCode = (err as { code?: string } | null)?.code || 'storage/upload-failed';
          const errMsg = err instanceof Error ? err.message : String(err);
          if (
            isBucketUnprovisionedCode(errCode, errMsg) ||
            errCode === 'storage/unauthorized' ||
            errCode === 'storage/unauthenticated'
          ) {
            storageUnavailable = true;
          }
          storageErrors.push(
            recordRecoveredStorageFailure(
              {
                stage: 'storage',
                code: errCode,
                message: errMsg,
                bucket: bucketName,
                path: objectPath,
                authUid: authState.uid,
                emailVerified: authState.emailVerified,
                isAnonymous: authState.isAnonymous,
                targetOwnerUid,
                roleContext: 'retailer-product',
                fileSize: item.file.size,
                contentType: item.file.type || 'image/*',
              },
              errCode,
              errMsg
            )
          );
        }
      }

      if (uploadedUrl) {
        resolvedUrls[index] = uploadedUrl.slice(0, 2048);
        return;
      }

      // Preserve existing URL if valid, or generate bounded compact thumbnail so photos 2..12 are never dropped
      const preserved = sanitizePreservedProductUrl(item.existingUrl);
      if (preserved) {
        resolvedUrls[index] = preserved;
        return;
      }

      try {
        const compactThumb = await compressImageForFirestore(
          item.file,
          fallbackDim,
          fallbackQuality,
          fallbackBudgetBytes
        );
        if (compactThumb.length <= 64500) {
          resolvedUrls[index] = compactThumb;
        }
      } catch (thumbErr) {
        console.error(
          `[OPM Image Fallback Error] Compact thumbnail generation failed for product photo #${index + 1}:`,
          thumbErr
        );
      }
    } finally {
      completedCount += 1;
      params.onProgress?.(completedCount, boundedItems.length);
    }
  };

  // Probe/upload first file-backed item sequentially when Storage isn't yet confirmed so an unprovisioned bucket fails once instead of 3x in parallel
  const firstFileIdx = boundedItems.findIndex((it) => Boolean(it.file));
  let processedFirstFile = false;
  if (firstFileIdx !== -1 && !storageUnavailable) {
    await uploadSingle(boundedItems[firstFileIdx], firstFileIdx);
    processedFirstFile = true;
    if (storageUploadsSucceeded === 0) {
      storageUnavailable = true;
    }
  }

  const remainingEntries = boundedItems
    .map((item, idx) => ({ item, idx }))
    .filter(({ idx }) => !(processedFirstFile && idx === firstFileIdx));

  // Upload remaining items in bounded batches of 3 while preserving exact index order
  for (let i = 0; i < remainingEntries.length; i += 3) {
    const slice = remainingEntries.slice(i, i + 3);
    await Promise.all(slice.map(({ item, idx }) => uploadSingle(item, idx)));
  }

  const finalPhotoUrls = resolvedUrls.filter((u) => Boolean(u)).slice(0, 12);
  if (finalPhotoUrls.length === 0 && boundedItems.some((it) => Boolean(it.file)) && storageErrors.length > 0) {
    const firstErr = storageErrors[0];
    logStorageUploadError(firstErr, 'error');
    throw new Error(
      `Storage upload failed (${firstErr.code} at ${firstErr.path}): ${firstErr.message}`
    );
  }

  const fastCoverThumb = await listingThumbPromise;

  // When preserveOriginal is enabled and cover is stored cleanly, keep exact original cover URL first
  let coverPhotoUrl: string | undefined =
    keepExactOriginal && finalPhotoUrls[0]
      ? finalPhotoUrls[0]
      : fastCoverThumb && fastCoverThumb.length <= 64500
        ? fastCoverThumb
        : finalPhotoUrls[0];
  if (coverPhotoUrl && coverPhotoUrl.length > 64500) {
    coverPhotoUrl = finalPhotoUrls[0]?.slice(0, 64500);
  }

  return {
    photoUrls: finalPhotoUrls,
    coverPhotoUrl,
    storageUploadsSucceeded,
    storageErrors,
  };
}

export async function uploadDistributorProductPhotoToStorage(params: {
  distributorId: string;
  ownerUid: string;
  productId: string;
  file: File;
}): Promise<{
  photoUrl: string;
  source: 'storage' | 'firestore';
  storageError?: StorageUploadErrorInfo;
}> {
  const targetOwnerUid = assertExactStorageOwnerUid(params.ownerUid, 'distributor product upload');
  const authState = await ensureFreshStorageAuthUser(targetOwnerUid, 'distributor-product');
  const bucketName = getConfiguredStorageBucket() || '(default)';
  const nonce = Date.now().toString(36);
  let objectPath = `distributors/${sanitizeStorageUid(params.distributorId)}/products/${targetOwnerUid}/${sanitizeStorageUid(params.productId)}/photo_1_${nonce}.webp`;
  let recordedErr: StorageUploadErrorInfo | undefined;

  if (!isStorageBucketKnownUnavailable(bucketName)) {
    try {
      const storageMod = await import('firebase/storage');
      const storage = getFirebaseStorageWithBucket(storageMod);
      const { blob, contentType, ext } = await renderImageFileToOptimizedBlob(params.file, 1080, 0.8);
      objectPath = buildDistributorProductPhotoPath({
        distributorId: params.distributorId,
        ownerUid: targetOwnerUid,
        productId: params.productId,
        index: 0,
        nonce,
        ext,
      });
      const photoRef = storageMod.ref(storage, objectPath);
      const uploadTask = storageMod
        .uploadBytes(photoRef, blob, {
          contentType,
          cacheControl: 'public,max-age=31536000,immutable',
        })
        .then(() => storageMod.getDownloadURL(photoRef));
      const timeoutTask = new Promise<never>((_, reject) => {
        window.setTimeout(() => reject(new Error('Storage upload timed out')), 9000);
      });
      const downloadUrl = await Promise.race([uploadTask, timeoutTask]);
      markStorageBucketConfirmed(bucketName);
      return {
        photoUrl: downloadUrl.slice(0, 2048),
        source: 'storage',
      };
    } catch (err) {
      const errCode = (err as { code?: string } | null)?.code || 'storage/upload-failed';
      const errMsg = err instanceof Error ? err.message : String(err);
      recordedErr = recordRecoveredStorageFailure(
        {
          stage: 'storage',
          code: errCode,
          message: errMsg,
          bucket: bucketName,
          path: objectPath,
          authUid: authState.uid,
          emailVerified: authState.emailVerified,
          isAnonymous: authState.isAnonymous,
          targetOwnerUid,
          roleContext: 'distributor-product',
          fileSize: params.file.size,
          contentType: params.file.type || 'image/*',
        },
        errCode,
        errMsg
      );
    }
  }

  try {
    const compact = await compressImageForFirestore(params.file, 420, 0.68, 58000);
    return {
      photoUrl: compact,
      source: 'firestore',
      storageError: recordedErr,
    };
  } catch (fallbackErr) {
    console.error('[OPM Image Fallback Error] Distributor product compression failed:', fallbackErr);
    if (recordedErr) {
      logStorageUploadError(recordedErr, 'error');
      throw new Error(
        `Storage upload failed (${recordedErr.code} at ${recordedErr.path}): ${recordedErr.message}`
      );
    }
    throw new Error('Image compression failed. Please choose a smaller photo.');
  }
}

export async function uploadDistributorProductPhotosToStorage(params: {
  distributorId: string;
  ownerUid: string;
  productId: string;
  items: ProductPhotoUploadInput[];
  preserveOriginal?: boolean;
  onProgress?: (completed: number, total: number) => void;
}): Promise<{
  photoUrls: string[];
  coverPhotoUrl?: string;
  storageUploadsSucceeded: number;
  storageErrors: StorageUploadErrorInfo[];
}> {
  const targetOwnerUid = assertExactStorageOwnerUid(
    params.ownerUid,
    'distributor multi-photo upload'
  );
  const authState = await ensureFreshStorageAuthUser(targetOwnerUid, 'distributor-product');

  const boundedItems = params.items.slice(0, 12);
  if (boundedItems.length === 0) {
    return {
      photoUrls: [],
      coverPhotoUrl: undefined,
      storageUploadsSucceeded: 0,
      storageErrors: [],
    };
  }

  const bucketName = getConfiguredStorageBucket() || '(default)';
  let storageUnavailable = isStorageBucketKnownUnavailable(bucketName);
  const storageMod = storageUnavailable
    ? null
    : await import('firebase/storage').catch((impErr) => {
        logStorageUploadError(
          {
            stage: 'storage',
            code: 'storage/sdk-load-failed',
            message: impErr instanceof Error ? impErr.message : String(impErr),
            bucket: bucketName,
            path: '(sdk-import)',
            authUid: authState.uid,
            emailVerified: authState.emailVerified,
            isAnonymous: authState.isAnonymous,
            targetOwnerUid,
            roleContext: 'distributor-product',
          },
          'warn'
        );
        return null;
      });
  const storage = storageMod ? getFirebaseStorageWithBucket(storageMod) : null;
  const nonceBase = Date.now().toString(36);
  const keepExactOriginal = Boolean(params.preserveOriginal);

  const fallbackDim = boundedItems.length > 8 ? 280 : boundedItems.length > 5 ? 320 : 400;
  const fallbackQuality = boundedItems.length > 8 ? 0.46 : boundedItems.length > 5 ? 0.52 : 0.62;
  const fallbackBudgetBytes = Math.min(
    54000,
    Math.max(16000, Math.floor(600000 / Math.max(1, boundedItems.length)))
  );

  const resolvedUrls: string[] = new Array(boundedItems.length).fill('');
  const storageErrors: StorageUploadErrorInfo[] = [];
  let storageUploadsSucceeded = 0;
  let completedCount = 0;
  params.onProgress?.(0, boundedItems.length);

  const uploadSingle = async (item: ProductPhotoUploadInput, index: number) => {
    try {
      if (!item.file) {
        const preserved = sanitizePreservedProductUrl(item.existingUrl);
        if (preserved) {
          resolvedUrls[index] = preserved;
        }
        return;
      }

      let uploadedUrl = '';
      if (storageMod && storage && !storageUnavailable) {
        let objectPath = `distributors/${sanitizeStorageUid(params.distributorId)}/products/${targetOwnerUid}/${sanitizeStorageUid(params.productId)}/photo_${index + 1}_${nonceBase}.jpg`;
        try {
          let blobToUpload: Blob;
          let contentType: string;
          let ext: 'webp' | 'jpg' | 'png';

          if (
            keepExactOriginal &&
            item.file.size > 0 &&
            item.file.size <= 5 * 1024 * 1024 &&
            (!item.file.type || item.file.type.startsWith('image/'))
          ) {
            blobToUpload = item.file;
            contentType =
              item.file.type && item.file.type.startsWith('image/')
                ? item.file.type
                : 'image/jpeg';
            ext = getOriginalImageExtension(item.file);
          } else {
            const optimized = await renderImageFileToOptimizedBlob(
              item.file,
              keepExactOriginal ? 1920 : 1080,
              keepExactOriginal ? 0.92 : 0.8
            );
            blobToUpload = optimized.blob;
            contentType = optimized.contentType;
            ext = optimized.ext;
          }

          objectPath = buildDistributorProductPhotoPath({
            distributorId: params.distributorId,
            ownerUid: targetOwnerUid,
            productId: params.productId,
            index,
            nonce: nonceBase,
            ext,
          });
          const photoRef = storageMod.ref(storage, objectPath);
          const uploadTask = storageMod
            .uploadBytes(photoRef, blobToUpload, {
              contentType,
              cacheControl: 'public,max-age=31536000,immutable',
            })
            .then(() => storageMod.getDownloadURL(photoRef));
          const timeoutTask = new Promise<never>((_, reject) => {
            window.setTimeout(() => reject(new Error('Storage upload timed out')), 12000);
          });
          uploadedUrl = await Promise.race([uploadTask, timeoutTask]);
          markStorageBucketConfirmed(bucketName);
          storageUploadsSucceeded += 1;
        } catch (err) {
          const errCode = (err as { code?: string } | null)?.code || 'storage/upload-failed';
          const errMsg = err instanceof Error ? err.message : String(err);
          if (
            isBucketUnprovisionedCode(errCode, errMsg) ||
            errCode === 'storage/unauthorized' ||
            errCode === 'storage/unauthenticated'
          ) {
            storageUnavailable = true;
          }
          storageErrors.push(
            recordRecoveredStorageFailure(
              {
                stage: 'storage',
                code: errCode,
                message: errMsg,
                bucket: bucketName,
                path: objectPath,
                authUid: authState.uid,
                emailVerified: authState.emailVerified,
                isAnonymous: authState.isAnonymous,
                targetOwnerUid,
                roleContext: 'distributor-product',
                fileSize: item.file.size,
                contentType: item.file.type || 'image/*',
              },
              errCode,
              errMsg
            )
          );
        }
      }

      if (uploadedUrl) {
        resolvedUrls[index] = uploadedUrl.slice(0, 2048);
        return;
      }

      const preserved = sanitizePreservedProductUrl(item.existingUrl);
      if (preserved) {
        resolvedUrls[index] = preserved;
        return;
      }

      try {
        const compactThumb = await compressImageForFirestore(
          item.file,
          fallbackDim,
          fallbackQuality,
          fallbackBudgetBytes
        );
        if (compactThumb.length <= 64500) {
          resolvedUrls[index] = compactThumb;
        }
      } catch (thumbErr) {
        console.error(
          `[OPM Image Fallback Error] Compact thumbnail generation failed for distributor product photo #${index + 1}:`,
          thumbErr
        );
      }
    } finally {
      completedCount += 1;
      params.onProgress?.(completedCount, boundedItems.length);
    }
  };

  const firstFileIdx = boundedItems.findIndex((it) => Boolean(it.file));
  let processedFirstFile = false;
  if (firstFileIdx !== -1 && !storageUnavailable) {
    await uploadSingle(boundedItems[firstFileIdx], firstFileIdx);
    processedFirstFile = true;
    if (storageUploadsSucceeded === 0) {
      storageUnavailable = true;
    }
  }

  const remainingEntries = boundedItems
    .map((item, idx) => ({ item, idx }))
    .filter(({ idx }) => !(processedFirstFile && idx === firstFileIdx));

  for (let i = 0; i < remainingEntries.length; i += 3) {
    const slice = remainingEntries.slice(i, i + 3);
    await Promise.all(slice.map(({ item, idx }) => uploadSingle(item, idx)));
  }

  const finalPhotoUrls = resolvedUrls.filter((u) => Boolean(u)).slice(0, 12);
  if (finalPhotoUrls.length === 0 && boundedItems.some((it) => Boolean(it.file)) && storageErrors.length > 0) {
    const firstErr = storageErrors[0];
    logStorageUploadError(firstErr, 'error');
    throw new Error(
      `Storage upload failed (${firstErr.code} at ${firstErr.path}): ${firstErr.message}`
    );
  }

  return {
    photoUrls: finalPhotoUrls,
    coverPhotoUrl: finalPhotoUrls[0],
    storageUploadsSucceeded,
    storageErrors,
  };
}

export async function uploadEntityProfilePhotoToStorage(params: {
  entityType: 'shop' | 'distributor';
  entityId: string;
  ownerUid: string;
  kind?: 'ownerPhoto' | 'shopPhoto' | 'logo';
  blob: Blob;
  fallbackDataUrl: string;
}): Promise<{ photoUrl: string; source: 'storage' | 'firestore' }> {
  const targetOwnerUid = assertExactStorageOwnerUid(
    params.ownerUid,
    `${params.entityType} profile upload`
  );
  const roleContext = `${params.entityType}-profile`;
  const authState = await ensureFreshStorageAuthUser(targetOwnerUid, roleContext);
  const bucketName = getConfiguredStorageBucket() || '(default)';
  const nonce = Date.now().toString(36);
  const objectPath =
    params.entityType === 'shop'
      ? buildRetailerShopProfilePhotoPath({
          shopId: params.entityId,
          ownerUid: targetOwnerUid,
          kind: params.kind === 'ownerPhoto' ? 'ownerPhoto' : 'shopPhoto',
          nonce,
          ext: 'jpg',
        })
      : buildDistributorProfilePhotoPath({
          distributorId: params.entityId,
          ownerUid: targetOwnerUid,
          nonce,
          ext: 'jpg',
        });

  if (isStorageBucketKnownUnavailable(bucketName) && params.fallbackDataUrl && params.fallbackDataUrl.length <= 64500) {
    return {
      photoUrl: params.fallbackDataUrl,
      source: 'firestore',
    };
  }

  try {
    const storageMod = await import('firebase/storage');
    const storage = getFirebaseStorageWithBucket(storageMod);
    const photoRef = storageMod.ref(storage, objectPath);
    const uploadTask = storageMod
      .uploadBytes(photoRef, params.blob, {
        contentType: params.blob.type || 'image/jpeg',
        cacheControl: 'public,max-age=31536000',
      })
      .then(() => storageMod.getDownloadURL(photoRef));
    const timeoutTask = new Promise<never>((_, reject) => {
      window.setTimeout(() => reject(new Error('Storage upload timed out')), 10000);
    });
    const downloadUrl = await Promise.race([uploadTask, timeoutTask]);
    markStorageBucketConfirmed(bucketName);
    const separator = downloadUrl.includes('?') ? '&' : '?';
    return {
      photoUrl: `${downloadUrl}${separator}t=${Date.now()}`,
      source: 'storage',
    };
  } catch (err) {
    const errCode = (err as { code?: string } | null)?.code || 'storage/upload-failed';
    const errMsg = err instanceof Error ? err.message : String(err);
    const info: StorageUploadErrorInfo = {
      stage: 'storage',
      code: errCode,
      message: errMsg,
      bucket: bucketName,
      path: objectPath,
      authUid: authState.uid,
      emailVerified: authState.emailVerified,
      isAnonymous: authState.isAnonymous,
      targetOwnerUid,
      roleContext,
      fileSize: params.blob.size,
      contentType: params.blob.type || 'image/jpeg',
    };
    if (params.fallbackDataUrl && params.fallbackDataUrl.length <= 64500) {
      recordRecoveredStorageFailure(info, errCode, errMsg);
      return {
        photoUrl: params.fallbackDataUrl,
        source: 'firestore',
      };
    }
    logStorageUploadError(info, 'error');
    throw new Error(formatStorageUploadError(err));
  }
}
