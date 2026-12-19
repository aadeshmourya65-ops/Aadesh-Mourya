import fs from 'node:fs';
import type Stripe from 'stripe';
import type { GoogleGenAI } from '@google/genai';
import type { Messaging } from 'firebase-admin/messaging';
import { isFcmPermissionOrCredentialError } from '../src/utils/fcmHelpers.ts';
import { getBgRemovalProviderStatus } from './imageEnhancementService.ts';
import { getBarcodeProviderStatus } from './barcodeLookupService.ts';

export type ApiHealthStatus = 'healthy' | 'degraded' | 'error' | 'not_configured';

export interface ApiHealthCheckItem {
  id: string;
  name: string;
  category:
    | 'Core Backend'
    | 'Firebase'
    | 'AI & Media'
    | 'Maps & Routing'
    | 'Payments'
    | 'Public Catalog';
  status: ApiHealthStatus;
  configured: boolean;
  latencyMs: number | null;
  httpStatus: number | null;
  errorDetails: string | null;
  lastSuccessfulCheck: string | null;
  requiredAction: string;
}

export interface ApiHealthReport {
  overallStatus: 'healthy' | 'degraded' | 'error';
  checkedAt: string;
  summary: {
    total: number;
    healthy: number;
    degraded: number;
    error: number;
    notConfigured: number;
  };
  environment: {
    runtime: string;
    isVercel: boolean;
    projectId: string;
    databaseId: string;
  };
  checks: ApiHealthCheckItem[];
}

const HISTORY_DISK_PATH = '/tmp/opm_api_health_history_v1.json';
const lastSuccessById = new Map<string, string>();
let historyHydrated = false;

function hydrateHistory() {
  if (historyHydrated) return;
  historyHydrated = true;
  try {
    if (!fs.existsSync(HISTORY_DISK_PATH)) return;
    const raw = JSON.parse(fs.readFileSync(HISTORY_DISK_PATH, 'utf-8')) as Record<string, string>;
    if (raw && typeof raw === 'object') {
      for (const [k, v] of Object.entries(raw)) {
        if (k && typeof v === 'string') {
          lastSuccessById.set(k, v);
        }
      }
    }
  } catch {
    // Ignore corrupt temp history cache
  }
}

function persistHistory() {
  try {
    const obj: Record<string, string> = {};
    for (const [k, v] of lastSuccessById.entries()) {
      obj[k] = v;
    }
    fs.writeFileSync(HISTORY_DISK_PATH, JSON.stringify(obj), 'utf-8');
  } catch {
    // Ignore ephemeral /tmp write errors
  }
}

function recordOutcome(id: string, status: ApiHealthStatus, nowIso: string): string | null {
  hydrateHistory();
  if (status === 'healthy') {
    lastSuccessById.set(id, nowIso);
    persistHistory();
    return nowIso;
  }
  return lastSuccessById.get(id) ?? null;
}

function sanitizeErrorText(raw: unknown): string {
  const text = raw instanceof Error ? raw.message : String(raw || 'Unknown error');
  return text
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
    .replace(/([?&](?:apiKey|key|token|secret)=)[^&\s]+/gi, '$1[REDACTED]')
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED_KEY]')
    .replace(/sk_(?:live|test)_[0-9A-Za-z]+/g, '[REDACTED_STRIPE_KEY]')
    .slice(0, 260);
}

async function withProbeTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

export interface RunApiHealthChecksInput {
  projectId: string;
  databaseId: string;
  vapidConfigured: boolean;
  googleMapsApiKey: string;
  googleMapsCircuitOpenUntil: number;
  geoapifyApiKey: string;
  geminiClient: GoogleGenAI | null;
  geminiInitError: string | null;
  stripeClient: Stripe | null;
  stripeInitError: string | null;
  adminAuthReady: boolean;
  adminAuthError: string | null;
  adminMessaging: Messaging | null;
  adminMessagingError: string | null;
  serverCachedFcmTokens: number;
}

export async function runLiveApiHealthChecks(input: RunApiHealthChecksInput): Promise<ApiHealthReport> {
  hydrateHistory();
  const checkedAt = new Date().toISOString();

  const probeBackendCore = async (): Promise<ApiHealthCheckItem> => {
    const status: ApiHealthStatus = 'healthy';
    return {
      id: 'backend-api',
      name: 'Backend API Server (Express / Serverless)',
      category: 'Core Backend',
      status,
      configured: true,
      latencyMs: 0,
      httpStatus: 200,
      errorDetails: null,
      lastSuccessfulCheck: recordOutcome('backend-api', status, checkedAt),
      requiredAction: 'None — API handler is responding normally.',
    };
  };

  const probeFirebaseAuth = async (): Promise<ApiHealthCheckItem> => {
    const status: ApiHealthStatus = input.adminAuthReady ? 'healthy' : 'error';
    const errorDetails = input.adminAuthReady
      ? null
      : sanitizeErrorText(input.adminAuthError || 'Firebase Admin Auth failed to initialize.');
    return {
      id: 'firebase-admin-auth',
      name: 'Firebase Admin Auth (Token Verification)',
      category: 'Firebase',
      status,
      configured: true,
      latencyMs: 0,
      httpStatus: input.adminAuthReady ? 200 : 503,
      errorDetails,
      lastSuccessfulCheck: recordOutcome('firebase-admin-auth', status, checkedAt),
      requiredAction: input.adminAuthReady
        ? 'None — ID token verification is active (this request passed it).'
        : 'Verify firebase-applet-config.json projectId and firebase-admin runtime dependencies.',
    };
  };

  const probeFcmAdmin = async (): Promise<ApiHealthCheckItem> => {
    if (!input.adminMessaging) {
      const status: ApiHealthStatus = 'error';
      return {
        id: 'firebase-fcm',
        name: 'Firebase Cloud Messaging (FCM Admin & VAPID)',
        category: 'Firebase',
        status,
        configured: input.vapidConfigured,
        latencyMs: null,
        httpStatus: 503,
        errorDetails: sanitizeErrorText(
          input.adminMessagingError || 'Firebase Admin Messaging failed to initialize.'
        ),
        lastSuccessfulCheck: recordOutcome('firebase-fcm', status, checkedAt),
        requiredAction: 'Check Firebase Admin SDK initialization and Vercel/server logs.',
      };
    }

    const t0 = Date.now();
    try {
      await withProbeTimeout(
        input.adminMessaging.send(
          {
            token: 'opm_health_probe_invalid_token_0000',
            data: { opm_probe: '1' },
          },
          true
        ),
        6000,
        'FCM probe'
      );
      const latencyMs = Date.now() - t0;
      const status: ApiHealthStatus = input.vapidConfigured ? 'healthy' : 'degraded';
      return {
        id: 'firebase-fcm',
        name: 'Firebase Cloud Messaging (FCM Admin & VAPID)',
        category: 'Firebase',
        status,
        configured: input.vapidConfigured,
        latencyMs,
        httpStatus: 200,
        errorDetails: input.vapidConfigured
          ? null
          : 'FCM Admin API responded, but VITE_FIREBASE_VAPID_KEY is missing for browser push tokens.',
        lastSuccessfulCheck: recordOutcome('firebase-fcm', status, checkedAt),
        requiredAction: input.vapidConfigured
          ? 'None — FCM v1 push delivery & VAPID key are ready.'
          : 'Generate a Web Push certificate in Firebase Console and set VITE_FIREBASE_VAPID_KEY.',
      };
    } catch (err) {
      const latencyMs = Date.now() - t0;
      const code = String((err as { code?: string } | null)?.code || '');
      const msg = sanitizeErrorText(err);
      const reachedValidation =
        code === 'messaging/invalid-argument' ||
        code === 'messaging/registration-token-not-registered' ||
        msg.toLowerCase().includes('not a valid fcm registration token') ||
        msg.toLowerCase().includes('requested entity was not found');

      if (reachedValidation) {
        const status: ApiHealthStatus = input.vapidConfigured ? 'healthy' : 'degraded';
        return {
          id: 'firebase-fcm',
          name: 'Firebase Cloud Messaging (FCM Admin & VAPID)',
          category: 'Firebase',
          status,
          configured: input.vapidConfigured,
          latencyMs,
          httpStatus: 200,
          errorDetails: input.vapidConfigured
            ? null
            : 'FCM IAM authorized, but VITE_FIREBASE_VAPID_KEY is not set.',
          lastSuccessfulCheck: recordOutcome('firebase-fcm', status, checkedAt),
          requiredAction: input.vapidConfigured
            ? `None — FCM Admin v1 verified (${input.serverCachedFcmTokens} server-cached token(s)).`
            : 'Add VITE_FIREBASE_VAPID_KEY in environment variables to register mobile/browser push tokens.',
        };
      }

      const isIam = isFcmPermissionOrCredentialError(code) || isFcmPermissionOrCredentialError(msg);
      const status: ApiHealthStatus = isIam ? 'degraded' : 'error';
      return {
        id: 'firebase-fcm',
        name: 'Firebase Cloud Messaging (FCM Admin & VAPID)',
        category: 'Firebase',
        status,
        configured: input.vapidConfigured,
        latencyMs,
        httpStatus: isIam ? 403 : 502,
        errorDetails: `${code ? `${code}: ` : ''}${msg}`,
        lastSuccessfulCheck: recordOutcome('firebase-fcm', status, checkedAt),
        requiredAction: isIam
          ? `Server service account lacks FCM send permission on ${input.projectId}. Grant roles/firebasecloudmessaging.admin (upgrade from Starter Tier first if needed).`
          : 'Check server outbound network connectivity and Firebase Cloud Messaging API status.',
      };
    }
  };

  const probeGemini = async (): Promise<ApiHealthCheckItem> => {
    if (input.geminiInitError) {
      return {
        id: 'gemini-ai',
        name: 'Gemini Vision AI (gemini-4-hydrogen)',
        category: 'AI & Media',
        status: 'error',
        configured: true,
        latencyMs: null,
        httpStatus: 500,
        errorDetails: sanitizeErrorText(input.geminiInitError),
        lastSuccessfulCheck: recordOutcome('gemini-ai', 'error', checkedAt),
        requiredAction: 'Check GEMINI_API_KEY format and @google/genai SDK compatibility.',
      };
    }
    if (!input.geminiClient) {
      return {
        id: 'gemini-ai',
        name: 'Gemini Vision AI (gemini-4-hydrogen)',
        category: 'AI & Media',
        status: 'not_configured',
        configured: false,
        latencyMs: null,
        httpStatus: null,
        errorDetails: 'GEMINI_API_KEY is not set in this server environment.',
        lastSuccessfulCheck: recordOutcome('gemini-ai', 'not_configured', checkedAt),
        requiredAction:
          'Add GEMINI_API_KEY in server environment variables / Secrets to enable AI product scanning.',
      };
    }
    const t0 = Date.now();
    try {
      await withProbeTimeout(
        input.geminiClient.models.get({ model: 'gemini-4-hydrogen' }),
        6000,
        'Gemini models.get'
      );
      const latencyMs = Date.now() - t0;
      return {
        id: 'gemini-ai',
        name: 'Gemini Vision AI (gemini-4-hydrogen)',
        category: 'AI & Media',
        status: 'healthy',
        configured: true,
        latencyMs,
        httpStatus: 200,
        errorDetails: null,
        lastSuccessfulCheck: recordOutcome('gemini-ai', 'healthy', checkedAt),
        requiredAction: 'None — Gemini API key & model gemini-4-hydrogen are reachable.',
      };
    } catch (err) {
      const latencyMs = Date.now() - t0;
      const errObj = err as { status?: number; code?: string | number } | null;
      const rawStatus = typeof errObj?.status === 'number' ? errObj.status : null;
      const msg = sanitizeErrorText(err);
      const lower = msg.toLowerCase();
      const status: ApiHealthStatus =
        rawStatus === 404 || lower.includes('not found') || lower.includes('api_key_invalid') || rawStatus === 400 || rawStatus === 403
          ? 'error'
          : 'degraded';
      return {
        id: 'gemini-ai',
        name: 'Gemini Vision AI (gemini-4-hydrogen)',
        category: 'AI & Media',
        status,
        configured: true,
        latencyMs,
        httpStatus: rawStatus,
        errorDetails: msg,
        lastSuccessfulCheck: recordOutcome('gemini-ai', status, checkedAt),
        requiredAction:
          rawStatus === 403 || rawStatus === 400 || lower.includes('api_key_invalid')
            ? 'Check or regenerate GEMINI_API_KEY in Secrets / server environment variables.'
            : rawStatus === 429
              ? 'Gemini quota limit hit — wait or attach a billing-enabled API key.'
              : rawStatus === 404
                ? 'Verify model name gemini-4-hydrogen is enabled for this API key.'
                : 'Retry probe; check outbound HTTPS access to generativelanguage.googleapis.com.',
      };
    }
  };

  const probeGoogleMaps = async (): Promise<ApiHealthCheckItem> => {
    if (!input.googleMapsApiKey) {
      return {
        id: 'google-maps',
        name: 'Google Maps Platform (Geocoding, Places, Routes)',
        category: 'Maps & Routing',
        status: 'not_configured',
        configured: false,
        latencyMs: null,
        httpStatus: null,
        errorDetails: 'GOOGLE_MAPS_API_KEY is not set; using Geoapify / OSM fallbacks.',
        lastSuccessfulCheck: recordOutcome('google-maps', 'not_configured', checkedAt),
        requiredAction:
          'Optional: set GOOGLE_MAPS_API_KEY (Geocoding, Places New, Routes enabled) for Google precision.',
      };
    }
    const circuitOpen = Date.now() < input.googleMapsCircuitOpenUntil;
    const t0 = Date.now();
    try {
      const url = 'https://geocode.googleapis.com/v4/geocode/address/New%20Delhi%2C%20India?regionCode=IN&languageCode=en';
      const r = await fetch(url, {
        headers: {
          Accept: 'application/json',
          'X-Goog-Api-Key': input.googleMapsApiKey,
        },
        signal: AbortSignal.timeout(5000),
      });
      const latencyMs = Date.now() - t0;
      if (r.ok) {
        const status: ApiHealthStatus = circuitOpen ? 'degraded' : 'healthy';
        return {
          id: 'google-maps',
          name: 'Google Maps Platform (Geocoding, Places, Routes)',
          category: 'Maps & Routing',
          status,
          configured: true,
          latencyMs,
          httpStatus: r.status,
          errorDetails: circuitOpen
            ? 'Previous 401/403/429 tripped the 5-minute circuit breaker; live probe just succeeded.'
            : null,
          lastSuccessfulCheck: recordOutcome('google-maps', status, checkedAt),
          requiredAction: circuitOpen
            ? 'Circuit breaker will reset automatically shortly.'
            : 'None — Google Maps Geocoding v4 is responding.',
        };
      }
      const errBody = await r.text().catch(() => '');
      return {
        id: 'google-maps',
        name: 'Google Maps Platform (Geocoding, Places, Routes)',
        category: 'Maps & Routing',
        status: 'error',
        configured: true,
        latencyMs,
        httpStatus: r.status,
        errorDetails: `HTTP ${r.status}: ${sanitizeErrorText(errBody).slice(0, 180)}`,
        lastSuccessfulCheck: recordOutcome('google-maps', 'error', checkedAt),
        requiredAction:
          r.status === 401 || r.status === 403
            ? 'Enable Geocoding API, Places API (New), and Routes API & check key restrictions/billing.'
            : r.status === 429
              ? 'Google Maps quota exceeded — review billing/quotas in Google Cloud Console.'
              : 'Verify GOOGLE_MAPS_API_KEY configuration and network connectivity.',
      };
    } catch (err) {
      return {
        id: 'google-maps',
        name: 'Google Maps Platform (Geocoding, Places, Routes)',
        category: 'Maps & Routing',
        status: 'error',
        configured: true,
        latencyMs: Date.now() - t0,
        httpStatus: null,
        errorDetails: sanitizeErrorText(err),
        lastSuccessfulCheck: recordOutcome('google-maps', 'error', checkedAt),
        requiredAction: 'Check outbound network access to geocode.googleapis.com.',
      };
    }
  };

  const probeGeoapify = async (): Promise<ApiHealthCheckItem> => {
    if (!input.geoapifyApiKey) {
      return {
        id: 'geoapify',
        name: 'Geoapify Maps, Tiles & Geocoding API',
        category: 'Maps & Routing',
        status: 'not_configured',
        configured: false,
        latencyMs: null,
        httpStatus: null,
        errorDetails: 'GEOAPIFY_API_KEY is not set; using OSM Nominatim / OSRM fallbacks.',
        lastSuccessfulCheck: recordOutcome('geoapify', 'not_configured', checkedAt),
        requiredAction:
          'Optional: set GEOAPIFY_API_KEY in server environment variables (required on Vercel for Geoapify tiles/routing).',
      };
    }
    const t0 = Date.now();
    try {
      const r = await fetch(
        `https://api.geoapify.com/v1/geocode/search?text=New%20Delhi&filter=countrycode:in&limit=1&apiKey=${encodeURIComponent(input.geoapifyApiKey)}`,
        { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(5000) }
      );
      const latencyMs = Date.now() - t0;
      if (r.ok) {
        return {
          id: 'geoapify',
          name: 'Geoapify Maps, Tiles & Geocoding API',
          category: 'Maps & Routing',
          status: 'healthy',
          configured: true,
          latencyMs,
          httpStatus: r.status,
          errorDetails: null,
          lastSuccessfulCheck: recordOutcome('geoapify', 'healthy', checkedAt),
          requiredAction: 'None — Geoapify API is healthy.',
        };
      }
      return {
        id: 'geoapify',
        name: 'Geoapify Maps, Tiles & Geocoding API',
        category: 'Maps & Routing',
        status: 'error',
        configured: true,
        latencyMs,
        httpStatus: r.status,
        errorDetails: `Geoapify returned HTTP ${r.status}`,
        lastSuccessfulCheck: recordOutcome('geoapify', 'error', checkedAt),
        requiredAction:
          r.status === 401 || r.status === 403
            ? 'Verify GEOAPIFY_API_KEY is active and valid in Geoapify dashboard.'
            : r.status === 429
              ? 'Geoapify daily credit limit reached — check plan quota.'
              : 'Retry shortly or inspect Geoapify service status.',
      };
    } catch (err) {
      return {
        id: 'geoapify',
        name: 'Geoapify Maps, Tiles & Geocoding API',
        category: 'Maps & Routing',
        status: 'error',
        configured: true,
        latencyMs: Date.now() - t0,
        httpStatus: null,
        errorDetails: sanitizeErrorText(err),
        lastSuccessfulCheck: recordOutcome('geoapify', 'error', checkedAt),
        requiredAction: 'Check outbound network access to api.geoapify.com.',
      };
    }
  };

  const probeStripe = async (): Promise<ApiHealthCheckItem> => {
    if (input.stripeInitError) {
      return {
        id: 'stripe',
        name: 'Stripe Online Payments',
        category: 'Payments',
        status: 'error',
        configured: true,
        latencyMs: null,
        httpStatus: 500,
        errorDetails: sanitizeErrorText(input.stripeInitError),
        lastSuccessfulCheck: recordOutcome('stripe', 'error', checkedAt),
        requiredAction: 'Verify STRIPE_SECRET_KEY format (sk_test_... or sk_live_...).',
      };
    }
    if (!input.stripeClient) {
      return {
        id: 'stripe',
        name: 'Stripe Online Payments',
        category: 'Payments',
        status: 'not_configured',
        configured: false,
        latencyMs: null,
        httpStatus: null,
        errorDetails: 'STRIPE_SECRET_KEY is not set. Online payments return 503; Pay on Delivery works.',
        lastSuccessfulCheck: recordOutcome('stripe', 'not_configured', checkedAt),
        requiredAction:
          'Set STRIPE_SECRET_KEY in server environment variables / Vercel to enable online checkout.',
      };
    }
    const t0 = Date.now();
    try {
      await withProbeTimeout(input.stripeClient.balance.retrieve(), 5500, 'Stripe balance.retrieve');
      return {
        id: 'stripe',
        name: 'Stripe Online Payments',
        category: 'Payments',
        status: 'healthy',
        configured: true,
        latencyMs: Date.now() - t0,
        httpStatus: 200,
        errorDetails: null,
        lastSuccessfulCheck: recordOutcome('stripe', 'healthy', checkedAt),
        requiredAction: 'None — Stripe API credentials verified.',
      };
    } catch (err) {
      const errObj = err as { statusCode?: number; code?: string } | null;
      const httpStatus = typeof errObj?.statusCode === 'number' ? errObj.statusCode : null;
      return {
        id: 'stripe',
        name: 'Stripe Online Payments',
        category: 'Payments',
        status: 'error',
        configured: true,
        latencyMs: Date.now() - t0,
        httpStatus,
        errorDetails: sanitizeErrorText(err),
        lastSuccessfulCheck: recordOutcome('stripe', 'error', checkedAt),
        requiredAction: 'Verify STRIPE_SECRET_KEY is active, not revoked, and matches the intended mode (test/live).',
      };
    }
  };

  const probePublicHttp = async (opts: {
    id: string;
    name: string;
    category: ApiHealthCheckItem['category'];
    url: string;
    headers?: Record<string, string>;
    requiredActionOnFail: string;
    degradeOn429?: boolean;
  }): Promise<ApiHealthCheckItem> => {
    const t0 = Date.now();
    try {
      const r = await fetch(opts.url, {
        headers: opts.headers,
        signal: AbortSignal.timeout(5000),
      });
      const latencyMs = Date.now() - t0;
      if (r.ok) {
        return {
          id: opts.id,
          name: opts.name,
          category: opts.category,
          status: 'healthy',
          configured: true,
          latencyMs,
          httpStatus: r.status,
          errorDetails: null,
          lastSuccessfulCheck: recordOutcome(opts.id, 'healthy', checkedAt),
          requiredAction: 'None — public endpoint is reachable.',
        };
      }
      const status: ApiHealthStatus = opts.degradeOn429 && r.status === 429 ? 'degraded' : 'error';
      return {
        id: opts.id,
        name: opts.name,
        category: opts.category,
        status,
        configured: true,
        latencyMs,
        httpStatus: r.status,
        errorDetails: `HTTP ${r.status}${r.status === 429 ? ' (Rate limit exceeded)' : ''}`,
        lastSuccessfulCheck: recordOutcome(opts.id, status, checkedAt),
        requiredAction: opts.requiredActionOnFail,
      };
    } catch (err) {
      return {
        id: opts.id,
        name: opts.name,
        category: opts.category,
        status: 'error',
        configured: true,
        latencyMs: Date.now() - t0,
        httpStatus: null,
        errorDetails: sanitizeErrorText(err),
        lastSuccessfulCheck: recordOutcome(opts.id, 'error', checkedAt),
        requiredAction: opts.requiredActionOnFail,
      };
    }
  };

  const probeBgRemoval = async (): Promise<ApiHealthCheckItem> => {
    const status = getBgRemovalProviderStatus();
    const hasExternal = status.removeBgConfigured || status.clipdropConfigured;
    const isLocalReady = status.neuralLocalReady;
    const health: ApiHealthStatus = hasExternal || isLocalReady ? 'healthy' : 'degraded';
    return {
      id: 'bg-removal',
      name: 'Background Removal & Studio Enhancement',
      category: 'AI & Media',
      status: health,
      configured: true,
      latencyMs: 0,
      httpStatus: 200,
      errorDetails:
        !hasExternal && !isLocalReady
          ? 'No external bg-removal key (REMOVE_BG_API_KEY / CLIPDROP_API_KEY) and local neural engine disabled on serverless.'
          : null,
      lastSuccessfulCheck: recordOutcome('bg-removal', health, checkedAt),
      requiredAction: hasExternal
        ? `Active provider: ${status.activeProvider}.`
        : isLocalReady
          ? 'None — built-in local Neural + Sharp engine active (₹0/photo).'
          : 'Optional: set REMOVE_BG_API_KEY or CLIPDROP_API_KEY for full background cutout on Vercel.',
    };
  };

  const barcodeState = getBarcodeProviderStatus();
  const probeUpcItemDb = async (): Promise<ApiHealthCheckItem> => {
    if (barcodeState.upcItemDbRateLimited) {
      const waitMin = Math.max(1, Math.ceil((barcodeState.upcItemDbCooldownUntilMs - Date.now()) / 60000));
      return {
        id: 'upcitemdb',
        name: 'UPCitemdb Barcode Catalog (Trial Fallback)',
        category: 'Public Catalog',
        status: 'degraded',
        configured: true,
        latencyMs: null,
        httpStatus: 429,
        errorDetails: `Rate limited (HTTP 429) — cooldown active for ~${waitMin} min. Open Food Facts remains active.`,
        lastSuccessfulCheck: recordOutcome('upcitemdb', 'degraded', checkedAt),
        requiredAction:
          'No urgent action needed — Open Food Facts handles Indian/global barcodes; UPCitemdb auto-resumes after cooldown.',
      };
    }
    return probePublicHttp({
      id: 'upcitemdb',
      name: 'UPCitemdb Barcode Catalog (Trial Fallback)',
      category: 'Public Catalog',
      url: 'https://api.upcitemdb.com/prod/trial/lookup?upc=012993441012',
      degradeOn429: true,
      requiredActionOnFail:
        'Public trial API is rate-limited (HTTP 429). Open Food Facts remains primary; upgrade UPCitemdb only if needed.',
    });
  };

  const checks = await Promise.all([
    probeBackendCore(),
    probeFirebaseAuth(),
    probeFcmAdmin(),
    probeGemini(),
    probeGoogleMaps(),
    probeGeoapify(),
    probeStripe(),
    probeBgRemoval(),
    probePublicHttp({
      id: 'osm-nominatim',
      name: 'OpenStreetMap Nominatim Geocoding',
      category: 'Maps & Routing',
      url: 'https://nominatim.openstreetmap.org/status?format=json',
      headers: { 'User-Agent': 'OPGMart-HealthMonitor/1.0' },
      degradeOn429: true,
      requiredActionOnFail: 'Public OSM endpoint unreachable or rate-limited; configure Geoapify or Google Maps.',
    }),
    probePublicHttp({
      id: 'osrm-routing',
      name: 'OSRM Public Road Routing',
      category: 'Maps & Routing',
      url: 'https://router.project-osrm.org/route/v1/driving/77.209,28.6139;77.229,28.6239?overview=false',
      degradeOn429: true,
      requiredActionOnFail: 'Public OSRM routing unreachable; configure Geoapify or Google Routes API.',
    }),
    probePublicHttp({
      id: 'india-post',
      name: 'India Post PIN Code API',
      category: 'Public Catalog',
      url: 'https://api.postalpincode.in/pincode/110001',
      requiredActionOnFail: 'India Post public API unreachable; built-in regional PIN directory still covers fallback areas.',
    }),
    probePublicHttp({
      id: 'open-food-facts',
      name: 'Open Food Facts Barcode Catalog',
      category: 'Public Catalog',
      url: 'https://world.openfoodfacts.org/api/v2/product/8901058000290.json?fields=product_name',
      headers: { 'User-Agent': 'OPM-MART-Catalog/1.0 (+https://opmmart.local)' },
      requiredActionOnFail: 'Open Food Facts unreachable; manual/AI photo product entry remains available.',
    }),
    probeUpcItemDb(),
  ]);

  const summary = {
    total: checks.length,
    healthy: checks.filter((c) => c.status === 'healthy').length,
    degraded: checks.filter((c) => c.status === 'degraded').length,
    error: checks.filter((c) => c.status === 'error').length,
    notConfigured: checks.filter((c) => c.status === 'not_configured').length,
  };

  const overallStatus: ApiHealthReport['overallStatus'] =
    summary.error > 0 ? 'error' : summary.degraded > 0 ? 'degraded' : 'healthy';

  return {
    overallStatus,
    checkedAt,
    summary,
    environment: {
      runtime: `Node ${process.version}`,
      isVercel: process.env.VERCEL === '1',
      projectId: input.projectId,
      databaseId: input.databaseId,
    },
    checks,
  };
}
