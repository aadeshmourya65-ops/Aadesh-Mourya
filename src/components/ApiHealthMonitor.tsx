import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Globe,
  Loader2,
  MinusCircle,
  RefreshCw,
  Server,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { doc, getDocFromServer } from 'firebase/firestore';
import { auth, db, getAuthHeader } from '../lib/firebase';
import { fetchApiJson, getApiBaseUrl } from '../utils/apiClient';
import type { FcmClientDiagnostics } from '../types/opm';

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
    | 'Public Catalog'
    | 'Client SDK';
  status: ApiHealthStatus;
  configured: boolean;
  latencyMs: number | null;
  httpStatus: number | null;
  errorDetails: string | null;
  lastSuccessfulCheck: string | null;
  requiredAction: string;
}

interface ServerApiHealthReport {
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

interface ApiHealthMonitorProps {
  isHi: boolean;
  firebaseProjectId: string;
  firestoreDatabaseId: string;
  fcmDiagnostics?: FcmClientDiagnostics | null;
}

const CLIENT_SUCCESS_CACHE_KEY = 'opm_api_health_client_success_v1';

function loadClientSuccessMap(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(CLIENT_SUCCESS_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, string>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveClientSuccess(id: string, iso: string): string {
  const map = loadClientSuccessMap();
  map[id] = iso;
  try {
    window.localStorage.setItem(CLIENT_SUCCESS_CACHE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota issues
  }
  return iso;
}

function getLastClientSuccess(id: string): string | null {
  return loadClientSuccessMap()[id] || null;
}

function formatCheckTime(iso: string | null): string {
  if (!iso) return 'Never';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    });
  } catch {
    return iso;
  }
}

export const ApiHealthMonitor: React.FC<ApiHealthMonitorProps> = ({
  isHi,
  firebaseProjectId,
  firestoreDatabaseId,
  fcmDiagnostics,
}) => {
  const [serverReport, setServerReport] = useState<ServerApiHealthReport | null>(null);
  const [clientChecks, setClientChecks] = useState<ApiHealthCheckItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | ApiHealthStatus>('all');
  const [lastRunAt, setLastRunAt] = useState<string | null>(null);

  const runClientProbes = useCallback(async (): Promise<ApiHealthCheckItem[]> => {
    const nowIso = new Date().toISOString();
    const results: ApiHealthCheckItem[] = [];

    // 0. Hybrid Backend API Probes (AWS Amplify WEB_COMPUTE / configured VITE_API_BASE_URL)
    {
      const t0 = performance.now();
      try {
        const { res, data } = await fetchApiJson<{ ok?: boolean; error?: string; sdkErrors?: string[] }>(
          '/api/health',
          { timeoutMs: 7000 }
        );
        const latencyMs = Math.round(performance.now() - t0);
        if (res.ok && data?.ok === true) {
          results.push({
            id: 'backend-health',
            name: 'Backend API Health (/api/health)',
            category: 'Core Backend',
            status: 'healthy',
            configured: true,
            latencyMs,
            httpStatus: res.status,
            errorDetails: null,
            lastSuccessfulCheck: saveClientSuccess('backend-health', nowIso),
            requiredAction: 'None — AWS Amplify / Express backend is live.',
          });
        } else {
          results.push({
            id: 'backend-health',
            name: 'Backend API Health (/api/health)',
            category: 'Core Backend',
            status: res.ok ? 'degraded' : 'error',
            configured: true,
            latencyMs,
            httpStatus: res.status,
            errorDetails:
              data?.error ||
              data?.sdkErrors?.join(' | ') ||
              `Backend health returned ok=${String(data?.ok)} (HTTP ${res.status}).`,
            lastSuccessfulCheck: getLastClientSuccess('backend-health'),
            requiredAction:
              res.status === 404
                ? 'Verify vercel.json rewrites and api/index.ts deployment on Vercel, or set VITE_API_BASE_URL.'
                : 'Inspect Vercel Serverless Function logs and SDK errors.',
          });
        }
      } catch (err) {
        results.push({
          id: 'backend-health',
          name: 'Backend API Health (/api/health)',
          category: 'Core Backend',
          status: 'error',
          configured: true,
          latencyMs: Math.round(performance.now() - t0),
          httpStatus: null,
          errorDetails: err instanceof Error ? err.message : 'Unable to reach /api/health',
          lastSuccessfulCheck: getLastClientSuccess('backend-health'),
          requiredAction:
            'Verify Vercel Serverless Functions (api/index.ts & vercel.json) are deployed, or set VITE_API_BASE_URL.',
        });
      }
    }

    {
      const t0 = performance.now();
      try {
        const { res, data } = await fetchApiJson<{ ok?: boolean; error?: string; vapidConfigured?: boolean }>(
          '/api/fcm/public-config',
          { timeoutMs: 7000 }
        );
        const latencyMs = Math.round(performance.now() - t0);
        if (res.ok && data?.ok === true) {
          results.push({
            id: 'backend-fcm-config',
            name: 'Backend FCM Config (/api/fcm/public-config)',
            category: 'Core Backend',
            status: data.vapidConfigured ? 'healthy' : 'degraded',
            configured: Boolean(data.vapidConfigured),
            latencyMs,
            httpStatus: res.status,
            errorDetails: data.vapidConfigured
              ? null
              : 'Endpoint responded, but VITE_FIREBASE_VAPID_KEY is missing on backend.',
            lastSuccessfulCheck: saveClientSuccess('backend-fcm-config', nowIso),
            requiredAction: data.vapidConfigured
              ? 'None — public push config endpoint is live.'
              : 'Set VITE_FIREBASE_VAPID_KEY in Vercel project environment variables.',
          });
        } else {
          results.push({
            id: 'backend-fcm-config',
            name: 'Backend FCM Config (/api/fcm/public-config)',
            category: 'Core Backend',
            status: 'error',
            configured: false,
            latencyMs,
            httpStatus: res.status,
            errorDetails: data?.error || `HTTP ${res.status}`,
            lastSuccessfulCheck: getLastClientSuccess('backend-fcm-config'),
            requiredAction: 'Ensure backend API route GET /api/fcm/public-config is deployed.',
          });
        }
      } catch (err) {
        results.push({
          id: 'backend-fcm-config',
          name: 'Backend FCM Config (/api/fcm/public-config)',
          category: 'Core Backend',
          status: 'error',
          configured: false,
          latencyMs: Math.round(performance.now() - t0),
          httpStatus: null,
          errorDetails: err instanceof Error ? err.message : 'Unable to reach /api/fcm/public-config',
          lastSuccessfulCheck: getLastClientSuccess('backend-fcm-config'),
          requiredAction: 'Deploy Vercel Serverless Function (api/index.ts) or configure VITE_API_BASE_URL.',
        });
      }
    }

    {
      const t0 = performance.now();
      try {
        const headers = await getAuthHeader();
        const { res, data } = await fetchApiJson<{ authorized?: boolean; error?: string }>(
          '/api/admin/verify',
          { headers, timeoutMs: 8000 }
        );
        const latencyMs = Math.round(performance.now() - t0);
        if (res.ok && data?.authorized === true) {
          results.push({
            id: 'backend-admin-verify',
            name: 'Backend Admin Verify (/api/admin/verify)',
            category: 'Core Backend',
            status: 'healthy',
            configured: true,
            latencyMs,
            httpStatus: res.status,
            errorDetails: null,
            lastSuccessfulCheck: saveClientSuccess('backend-admin-verify', nowIso),
            requiredAction: 'None — server verified Firebase Admin ID token.',
          });
        } else {
          results.push({
            id: 'backend-admin-verify',
            name: 'Backend Admin Verify (/api/admin/verify)',
            category: 'Core Backend',
            status: 'error',
            configured: true,
            latencyMs,
            httpStatus: res.status,
            errorDetails: data?.error || `HTTP ${res.status}`,
            lastSuccessfulCheck: getLastClientSuccess('backend-admin-verify'),
            requiredAction:
              res.status === 401 || res.status === 403
                ? 'Sign in with the verified Admin account.'
                : 'Check backend route GET /api/admin/verify and deployment.',
          });
        }
      } catch (err) {
        results.push({
          id: 'backend-admin-verify',
          name: 'Backend Admin Verify (/api/admin/verify)',
          category: 'Core Backend',
          status: 'error',
          configured: true,
          latencyMs: Math.round(performance.now() - t0),
          httpStatus: null,
          errorDetails: err instanceof Error ? err.message : 'Unable to reach /api/admin/verify',
          lastSuccessfulCheck: getLastClientSuccess('backend-admin-verify'),
          requiredAction: 'Deploy Vercel Serverless Function (api/index.ts) or configure VITE_API_BASE_URL.',
        });
      }
    }

    // 1. Direct Public HTTPS Probes (India Post PIN, OSM Nominatim, OSRM, Open Food Facts)
    const publicProbes: Array<{
      id: string;
      name: string;
      category: ApiHealthCheckItem['category'];
      url: string;
      validate: (data: unknown) => boolean;
      action: string;
    }> = [
      {
        id: 'direct-india-post',
        name: 'India Post PIN Code API (Direct HTTPS)',
        category: 'Maps & Routing',
        url: 'https://api.postalpincode.in/pincode/302001',
        validate: (d) => Array.isArray(d) && (d[0] as { Status?: string })?.Status === 'Success',
        action: 'None — PIN lookup runs directly from the browser.',
      },
      {
        id: 'direct-osm-nominatim',
        name: 'OpenStreetMap Nominatim Geocoding (Direct HTTPS)',
        category: 'Maps & Routing',
        url: 'https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=in&limit=1&q=Jaipur',
        validate: (d) => Array.isArray(d) && d.length > 0,
        action: 'None — geocoding and autocomplete run directly from the browser.',
      },
      {
        id: 'direct-osrm',
        name: 'OSRM Road Routing (Direct HTTPS)',
        category: 'Maps & Routing',
        url: 'https://router.project-osrm.org/route/v1/driving/75.7873,26.9124;75.8235,26.9220?overview=false',
        validate: (d) => (d as { code?: string })?.code === 'Ok',
        action: 'None — road distances and routes run directly from the browser.',
      },
      {
        id: 'direct-openfoodfacts',
        name: 'Open Food Facts Barcode API (Direct HTTPS)',
        category: 'Public Catalog',
        url: 'https://world.openfoodfacts.org/api/v2/product/8901058851281.json?fields=product_name',
        validate: (d) => typeof d === 'object' && d !== null,
        action: 'None — barcode lookup runs directly from the browser.',
      },
    ];

    const publicResults = await Promise.all(
      publicProbes.map(async (probe): Promise<ApiHealthCheckItem> => {
        const t0 = performance.now();
        const ctrl = new AbortController();
        const timer = window.setTimeout(() => ctrl.abort(), 7000);
        try {
          const res = await fetch(probe.url, {
            signal: ctrl.signal,
            headers: { Accept: 'application/json' },
          });
          const latencyMs = Math.round(performance.now() - t0);
          let parsed: unknown = null;
          try {
            parsed = await res.json();
          } catch {
            parsed = null;
          }
          const ok = res.ok && probe.validate(parsed);
          return {
            id: probe.id,
            name: probe.name,
            category: probe.category,
            status: ok ? 'healthy' : 'degraded',
            configured: true,
            latencyMs,
            httpStatus: res.status,
            errorDetails: ok ? null : `HTTP ${res.status} — unexpected response.`,
            lastSuccessfulCheck: ok ? saveClientSuccess(probe.id, nowIso) : getLastClientSuccess(probe.id),
            requiredAction: ok ? probe.action : 'Temporary upstream delay; fallback logic stays active.',
          };
        } catch (err) {
          return {
            id: probe.id,
            name: probe.name,
            category: probe.category,
            status: 'error',
            configured: true,
            latencyMs: Math.round(performance.now() - t0),
            httpStatus: null,
            errorDetails: err instanceof Error ? err.message : 'Request failed or timed out.',
            lastSuccessfulCheck: getLastClientSuccess(probe.id),
            requiredAction: 'Check browser network access to this public HTTPS endpoint.',
          };
        } finally {
          window.clearTimeout(timer);
        }
      })
    );
    results.push(...publicResults);

    // 2. Firebase Client Auth
    {
      const t0 = performance.now();
      const user = auth.currentUser;
      if (!user) {
        results.push({
          id: 'client-firebase-auth',
          name: 'Firebase Client Auth Session',
          category: 'Client SDK',
          status: 'error',
          configured: true,
          latencyMs: 0,
          httpStatus: null,
          errorDetails: 'No active signed-in Firebase user session.',
          lastSuccessfulCheck: getLastClientSuccess('client-firebase-auth'),
          requiredAction: 'Sign in with the verified Admin account.',
        });
      } else {
        try {
          await user.getIdToken(false);
          results.push({
            id: 'client-firebase-auth',
            name: 'Firebase Client Auth Session',
            category: 'Client SDK',
            status: 'healthy',
            configured: true,
            latencyMs: Math.round(performance.now() - t0),
            httpStatus: 200,
            errorDetails: null,
            lastSuccessfulCheck: saveClientSuccess('client-firebase-auth', nowIso),
            requiredAction: 'None — ID token is valid and active.',
          });
        } catch (err) {
          results.push({
            id: 'client-firebase-auth',
            name: 'Firebase Client Auth Session',
            category: 'Client SDK',
            status: 'error',
            configured: true,
            latencyMs: Math.round(performance.now() - t0),
            httpStatus: null,
            errorDetails: err instanceof Error ? err.message : 'Token refresh failed.',
            lastSuccessfulCheck: getLastClientSuccess('client-firebase-auth'),
            requiredAction: 'Sign out and sign in again to refresh Firebase Auth credentials.',
          });
        }
      }
    }

    // 3. Cloud Firestore live server read
    {
      const t0 = performance.now();
      const user = auth.currentUser;
      if (!user) {
        results.push({
          id: 'client-firestore',
          name: 'Cloud Firestore Database (Live Read)',
          category: 'Client SDK',
          status: 'error',
          configured: true,
          latencyMs: null,
          httpStatus: null,
          errorDetails: 'Sign in required to probe authenticated Firestore access.',
          lastSuccessfulCheck: getLastClientSuccess('client-firestore'),
          requiredAction: 'Sign in as Admin to verify live Firestore connectivity.',
        });
      } else {
        try {
          await getDocFromServer(doc(db, 'users', user.uid));
          results.push({
            id: 'client-firestore',
            name: 'Cloud Firestore Database (Live Read)',
            category: 'Client SDK',
            status: 'healthy',
            configured: true,
            latencyMs: Math.round(performance.now() - t0),
            httpStatus: 200,
            errorDetails: null,
            lastSuccessfulCheck: saveClientSuccess('client-firestore', nowIso),
            requiredAction: `None — connected to ${firebaseProjectId} / ${firestoreDatabaseId}.`,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          results.push({
            id: 'client-firestore',
            name: 'Cloud Firestore Database (Live Read)',
            category: 'Client SDK',
            status: 'error',
            configured: true,
            latencyMs: Math.round(performance.now() - t0),
            httpStatus: null,
            errorDetails: msg,
            lastSuccessfulCheck: getLastClientSuccess('client-firestore'),
            requiredAction: msg.toLowerCase().includes('permission')
              ? 'Check firestore.rules deployment and signed-in account permissions.'
              : 'Verify network connectivity and Firebase project configuration.',
          });
        }
      }
    }

    // 4. Browser FCM Web Push Readiness
    {
      const supported = Boolean(fcmDiagnostics?.isSupported && fcmDiagnostics?.isSecureContext);
      const vapidOk = Boolean(fcmDiagnostics?.vapidConfigured);
      const perm = fcmDiagnostics?.permission || (typeof Notification !== 'undefined' ? Notification.permission : 'default');
      const swOk = Boolean(fcmDiagnostics?.serviceWorkerRegistered);

      let status: ApiHealthStatus = 'healthy';
      let errorDetails: string | null = null;
      let requiredAction = 'None — browser push alerts are ready.';

      if (!supported) {
        status = 'degraded';
        errorDetails = 'Push notifications require HTTPS and a supported browser.';
        requiredAction = 'Open OPM MART in Chrome/Edge over HTTPS (or installed Android PWA).';
      } else if (!vapidOk) {
        status = 'not_configured';
        errorDetails = 'VITE_FIREBASE_VAPID_KEY is not configured.';
        requiredAction = 'Set VITE_FIREBASE_VAPID_KEY in environment variables to enable browser push tokens.';
      } else if (perm === 'denied') {
        status = 'degraded';
        errorDetails = 'Browser notification permission is blocked by user.';
        requiredAction = 'Allow Notifications for this site in browser settings.';
      } else if (perm !== 'granted' || !swOk) {
        status = 'degraded';
        errorDetails = `Permission: ${perm}, Service Worker: ${swOk ? 'registered' : 'not registered'}.`;
        requiredAction = 'Tap "Enable & Sync My Admin Push" in Alerts & Security tab.';
      }

      results.push({
        id: 'client-fcm-webpush',
        name: 'Browser FCM Web Push & Service Worker',
        category: 'Client SDK',
        status,
        configured: vapidOk,
        latencyMs: 0,
        httpStatus: null,
        errorDetails,
        lastSuccessfulCheck:
          status === 'healthy'
            ? saveClientSuccess('client-fcm-webpush', nowIso)
            : getLastClientSuccess('client-fcm-webpush'),
        requiredAction,
      });
    }

    // 5. Explicitly report server-only secret integrations as disabled in direct Firebase mode
    results.push(
      {
        id: 'backend-stripe',
        name: 'Stripe Online Checkout (Disabled — Requires Secret Key)',
        category: 'Payments',
        status: 'not_configured',
        configured: false,
        latencyMs: null,
        httpStatus: null,
        errorDetails: 'Direct frontend-only mode does not call /api/payments or expose secret keys. Pay on Delivery works via Firestore.',
        lastSuccessfulCheck: null,
        requiredAction: 'Use Cash on Delivery, or connect a separate backend server for Stripe.',
      },
      {
        id: 'backend-gemini-ai',
        name: 'AI Photo Scan & BG Removal (Disabled — Requires Secret Key)',
        category: 'AI & Media',
        status: 'not_configured',
        configured: false,
        latencyMs: null,
        httpStatus: null,
        errorDetails: 'Direct frontend-only mode does not call /api/ai or expose secret keys. Barcode lookup & manual entry work directly.',
        lastSuccessfulCheck: null,
        requiredAction: 'Use Barcode Lookup (Open Food Facts) or upload product photos directly.',
      }
    );

    return results;
  }, [fcmDiagnostics, firebaseProjectId, firestoreDatabaseId]);

  const runAllChecks = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const clientPromise = runClientProbes();
      const serverPromise = (async () => {
        const headers = await getAuthHeader();
        const { res, data } = await fetchApiJson<ServerApiHealthReport & { error?: string }>(
          '/api/admin/api-health',
          { headers, timeoutMs: 20_000 }
        );
        if (!res.ok) {
          throw new Error(data?.error || `Server API health check failed (HTTP ${res.status})`);
        }
        return data;
      })();

      const [clientSettled, serverSettled] = await Promise.allSettled([
        clientPromise,
        serverPromise,
      ]);

      if (clientSettled.status === 'fulfilled') {
        const hasServerReport = serverSettled.status === 'fulfilled';
        // Avoid duplicating Stripe/Gemini placeholder rows once live server diagnostics succeed
        const filteredClient = hasServerReport
          ? clientSettled.value.filter(
              (c) => c.id !== 'backend-stripe' && c.id !== 'backend-gemini-ai'
            )
          : clientSettled.value;
        setClientChecks(filteredClient);
      }
      if (serverSettled.status === 'fulfilled') {
        setServerReport(serverSettled.value);
      } else {
        setServerReport(null);
        setLoadError(
          serverSettled.reason instanceof Error
            ? serverSettled.reason.message
            : 'Unable to reach /api/admin/api-health.'
        );
      }
      setLastRunAt(new Date().toISOString());
    } finally {
      setLoading(false);
    }
  }, [runClientProbes]);

  useEffect(() => {
    void runAllChecks();
  }, [runAllChecks]);

  const allChecks = useMemo(
    () => [...clientChecks, ...(serverReport?.checks || [])],
    [clientChecks, serverReport]
  );

  const summary = useMemo(
    () => ({
      total: allChecks.length,
      healthy: allChecks.filter((c) => c.status === 'healthy').length,
      degraded: allChecks.filter((c) => c.status === 'degraded').length,
      error: allChecks.filter((c) => c.status === 'error').length,
      notConfigured: allChecks.filter((c) => c.status === 'not_configured').length,
    }),
    [allChecks]
  );

  const filteredChecks = useMemo(
    () => (statusFilter === 'all' ? allChecks : allChecks.filter((c) => c.status === statusFilter)),
    [allChecks, statusFilter]
  );

  const renderStatusBadge = (status: ApiHealthStatus) => {
    switch (status) {
      case 'healthy':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold whitespace-nowrap">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>{isHi ? 'स्वस्थ (Connected)' : 'Connected'}</span>
          </span>
        );
      case 'degraded':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold whitespace-nowrap">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>{isHi ? 'आंशिक (Degraded)' : 'Degraded'}</span>
          </span>
        );
      case 'error':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-50 border border-rose-200 text-rose-800 text-[11px] font-bold whitespace-nowrap">
            <XCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{isHi ? 'त्रुटि (Error)' : 'Error'}</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold whitespace-nowrap">
            <MinusCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{isHi ? 'सेट नहीं (Not Configured)' : 'Not Configured'}</span>
          </span>
        );
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <section className="bg-white rounded-3xl border border-[#CFE2FF] p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="font-display font-bold text-base sm:text-lg text-slate-900 flex items-center gap-2">
              <Activity className="w-5 h-5 text-[#1565C0]" />
              <span>
                {isHi
                  ? 'लाइव API स्वास्थ्य निगरानी प्रणाली (API Health Monitor)'
                  : 'Live API Health Monitoring System'}
              </span>
            </h2>
            <p className="text-xs text-slate-600 max-w-2xl">
              {isHi
                ? 'हर बैकएंड, Firebase, AI, मैप्स, पेमेंट और पब्लिक API की वास्तविक लाइव जाँच करता है — कोई नकली Success नहीं।'
                : 'Runs live, bounded diagnostic probes across every backend, Firebase, AI, Maps, Payments, and Public API integration. Zero fake success responses.'}
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-slate-500 font-mono-num">
              <span className="inline-flex items-center gap-1">
                <Server className="w-3.5 h-3.5" />
                {serverReport?.environment.runtime
                  ? `Hybrid: Firebase Web SDK + ${serverReport.environment.runtime}`
                  : 'Hybrid: Firebase Web SDK + Backend API'}
                {serverReport?.environment.isVercel ? ' (Vercel)' : ''}
              </span>
              <span className="inline-flex items-center gap-1">
                <Globe className="w-3.5 h-3.5" />
                {getApiBaseUrl() || `${firebaseProjectId} / ${firestoreDatabaseId}`}
              </span>
              {lastRunAt && (
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  {isHi ? 'अंतिम जाँच:' : 'Last Check:'} {formatCheckTime(lastRunAt)}
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => void runAllChecks()}
            className="px-4 py-2.5 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <RefreshCw className="w-4 h-4" />
            )}
            <span>
              {loading
                ? isHi
                  ? 'लाइव जाँच चल रही है...'
                  : 'Running Live Checks...'
                : isHi
                  ? 'अभी लाइव जाँच चलाएँ'
                  : 'Run Live Check Now'}
            </span>
          </button>
        </div>

        {loadError && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900 flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">
                {isHi ? 'बैकएंड हेल्थ एंडपॉइंट त्रुटि' : 'Backend Health Endpoint Error'}
              </div>
              <p className="mt-0.5 break-words">{loadError}</p>
            </div>
          </div>
        )}

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`rounded-2xl border p-3 text-left cursor-pointer transition-colors ${
              statusFilter === 'all'
                ? 'bg-[#EAF3FF] border-[#1565C0]'
                : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <div className="text-[11px] font-bold text-slate-600">
              {isHi ? 'कुल APIs' : 'Total APIs'}
            </div>
            <div className="text-xl font-extrabold text-slate-900 tabular-nums mt-0.5">
              {summary.total}
            </div>
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('healthy')}
            className={`rounded-2xl border p-3 text-left cursor-pointer transition-colors ${
              statusFilter === 'healthy'
                ? 'bg-emerald-100 border-emerald-500'
                : 'bg-emerald-50/70 border-emerald-200 hover:bg-emerald-100/70'
            }`}
          >
            <div className="text-[11px] font-bold text-emerald-800">
              {isHi ? 'स्वस्थ' : 'Connected'}
            </div>
            <div className="text-xl font-extrabold text-emerald-900 tabular-nums mt-0.5">
              {summary.healthy}
            </div>
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('degraded')}
            className={`rounded-2xl border p-3 text-left cursor-pointer transition-colors ${
              statusFilter === 'degraded'
                ? 'bg-amber-100 border-amber-500'
                : 'bg-amber-50/70 border-amber-200 hover:bg-amber-100/70'
            }`}
          >
            <div className="text-[11px] font-bold text-amber-800">
              {isHi ? 'आंशिक' : 'Degraded'}
            </div>
            <div className="text-xl font-extrabold text-amber-900 tabular-nums mt-0.5">
              {summary.degraded}
            </div>
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('error')}
            className={`rounded-2xl border p-3 text-left cursor-pointer transition-colors ${
              statusFilter === 'error'
                ? 'bg-rose-100 border-rose-500'
                : 'bg-rose-50/70 border-rose-200 hover:bg-rose-100/70'
            }`}
          >
            <div className="text-[11px] font-bold text-rose-800">
              {isHi ? 'त्रुटि' : 'Error'}
            </div>
            <div className="text-xl font-extrabold text-rose-900 tabular-nums mt-0.5">
              {summary.error}
            </div>
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('not_configured')}
            className={`rounded-2xl border p-3 text-left cursor-pointer transition-colors col-span-2 sm:col-span-1 ${
              statusFilter === 'not_configured'
                ? 'bg-slate-200 border-slate-500'
                : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <div className="text-[11px] font-bold text-slate-600">
              {isHi ? 'सेट नहीं' : 'Not Configured'}
            </div>
            <div className="text-xl font-extrabold text-slate-800 tabular-nums mt-0.5">
              {summary.notConfigured}
            </div>
          </button>
        </div>
      </section>

      {/* Monitoring Table */}
      <section className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
        {loading && allChecks.length === 0 ? (
          <div className="p-10 text-center space-y-2 text-xs text-slate-500">
            <Loader2 className="w-6 h-6 animate-spin text-[#1565C0] mx-auto" />
            <p>{isHi ? 'सभी APIs की लाइव जाँच हो रही है…' : 'Probing all API integrations live…'}</p>
          </div>
        ) : filteredChecks.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            {isHi
              ? 'इस फ़िल्टर में कोई API रिकॉर्ड नहीं है।'
              : 'No APIs match the selected status filter.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[820px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wide text-slate-600">
                  <th className="py-3 px-4">{isHi ? 'API का नाम' : 'API Name'}</th>
                  <th className="py-3 px-4">{isHi ? 'कनेक्शन स्थिति' : 'Connection Status'}</th>
                  <th className="py-3 px-4">{isHi ? 'त्रुटि विवरण' : 'Error Details'}</th>
                  <th className="py-3 px-4">
                    {isHi ? 'अंतिम सफल जाँच' : 'Last Successful Check'}
                  </th>
                  <th className="py-3 px-4">{isHi ? 'आवश्यक कार्रवाई' : 'Required Action'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredChecks.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70 align-top">
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900">{item.name}</div>
                      <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2 mt-0.5">
                        <span>{item.category}</span>
                        {item.latencyMs !== null && (
                          <span className="font-mono-num text-slate-600">
                            {item.latencyMs}ms
                          </span>
                        )}
                        {item.httpStatus !== null && (
                          <span className="font-mono-num text-slate-600">
                            HTTP {item.httpStatus}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4">{renderStatusBadge(item.status)}</td>
                    <td className="py-3 px-4 max-w-[260px]">
                      {item.errorDetails ? (
                        <span
                          className={`break-words ${
                            item.status === 'error'
                              ? 'text-rose-700 font-medium'
                              : item.status === 'degraded'
                                ? 'text-amber-800'
                                : 'text-slate-600'
                          }`}
                        >
                          {item.errorDetails}
                        </span>
                      ) : (
                        <span className="text-emerald-700">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono-num text-[11px] text-slate-700 whitespace-nowrap">
                      {formatCheckTime(item.lastSuccessfulCheck)}
                    </td>
                    <td className="py-3 px-4 max-w-[260px] text-slate-700 leading-relaxed">
                      {item.requiredAction}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
