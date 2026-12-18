import type { Messaging, MessagePayload } from 'firebase/messaging';
import firebaseConfig from '../../firebase-applet-config.json';
import { firebaseApp } from './firebase';
import { fetchApiJson } from '../utils/apiClient';
import {
  deactivateOrDeleteFcmTokenOnSignOut,
  syncDeviceTokenToServerRegistry,
  upsertFcmTokenRecord,
} from '../services/fcmFirestoreService';
import type {
  FcmClientDiagnostics,
  FcmPlatform,
  FcmTokenRecord,
  UserRole,
} from '../types/opm';

const DEVICE_ID_STORAGE_KEY = 'opm_fcm_device_id_v1';
const LAST_TOKEN_STORAGE_KEY_PREFIX = 'opm_fcm_last_token_v1_';

let cachedMessaging: Messaging | null = null;
let cachedSwRegistration: ServiceWorkerRegistration | null = null;
let cachedToken: string | null = null;
let runtimePublicVapidKey: string | null = null;
let runtimePublicVapidFetched = false;

function sanitizePublicVapidKey(rawValue: unknown): string {
  const raw = String(rawValue ?? '').trim();
  if (!raw || /^(?:my_|your_|replace_|todo)/i.test(raw)) return '';
  return raw;
}

export function getFcmVapidKey(): string {
  const viteEnv =
    typeof import.meta !== 'undefined' && import.meta.env
      ? import.meta.env
      : ({} as Record<string, string | boolean | undefined>);
  const buildTimeKey = sanitizePublicVapidKey(viteEnv.VITE_FIREBASE_VAPID_KEY);
  if (buildTimeKey) return buildTimeKey;
  return runtimePublicVapidKey || '';
}

export async function resolveFcmVapidKey(): Promise<string> {
  const existing = getFcmVapidKey();
  if (existing) return existing;
  if (runtimePublicVapidFetched || typeof fetch === 'undefined') {
    return runtimePublicVapidKey || '';
  }
  runtimePublicVapidFetched = true;
  try {
    const { res, data } = await fetchApiJson<{ vapidKey?: string }>('/api/fcm/public-config', {
      cache: 'no-store',
      timeoutMs: 6000,
    });
    if (!res.ok) return '';
    const resolved = sanitizePublicVapidKey(data?.vapidKey);
    if (resolved) {
      runtimePublicVapidKey = resolved;
    }
    return runtimePublicVapidKey || '';
  } catch {
    return '';
  }
}

export function detectDevicePushPlatform(): FcmPlatform {
  if (typeof navigator === 'undefined') return 'web';
  const ua = navigator.userAgent || '';
  const isStandalone =
    (typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches) ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  if (/android/i.test(ua)) {
    return isStandalone ? 'android-pwa' : 'android-web';
  }
  if (/iphone|ipad|ipod/i.test(ua)) {
    return 'ios-web';
  }
  return 'web';
}

export function getOrCreateDeviceInstallId(): string {
  if (typeof window === 'undefined') return 'server';
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_\-]{6,64}$/.test(existing)) {
      return existing;
    }
    const generated = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, generated);
    return generated;
  } catch {
    return 'dev_default';
  }
}

function getStoredSyncedToken(uid: string): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(`${LAST_TOKEN_STORAGE_KEY_PREFIX}${uid}`) || '';
  } catch {
    return '';
  }
}

function setStoredSyncedToken(uid: string, token: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${LAST_TOKEN_STORAGE_KEY_PREFIX}${uid}`, token);
  } catch {
    // Ignore storage quota issues
  }
}

export async function isFcmEnvironmentSupported(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (!('Notification' in window) || !('serviceWorker' in navigator)) return false;
  try {
    const { isSupported } = await import('firebase/messaging');
    return await isSupported();
  } catch {
    return false;
  }
}

export async function registerFcmServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  if (!window.isSecureContext) return null;

  try {
    const publicSwConfig = {
      apiKey: firebaseConfig.apiKey,
      authDomain: firebaseConfig.authDomain,
      projectId: firebaseConfig.projectId,
      storageBucket: firebaseConfig.storageBucket,
      messagingSenderId: firebaseConfig.messagingSenderId,
      appId: firebaseConfig.appId,
    };
    const swUrl = `/firebase-messaging-sw.js?cfg=${encodeURIComponent(
      JSON.stringify(publicSwConfig)
    )}`;
    const registration = await navigator.serviceWorker.register(swUrl, {
      scope: '/firebase-cloud-messaging-push-scope',
    });
    cachedSwRegistration = registration;

    // Wait briefly so active worker is ready without blocking boot indefinitely
    await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<void>((resolve) => window.setTimeout(resolve, 3500)),
    ]);

    const swTarget = registration.active || registration.waiting || registration.installing;
    if (swTarget && typeof swTarget.postMessage === 'function') {
      swTarget.postMessage({ type: 'OPM_SET_FCM_CONFIG', config: publicSwConfig });
    }

    return registration;
  } catch (err) {
    console.warn('[OPM FCM] Service worker registration failed:', err);
    return null;
  }
}

async function ensureMessagingInstance(): Promise<Messaging | null> {
  if (cachedMessaging) return cachedMessaging;
  const supported = await isFcmEnvironmentSupported();
  if (!supported) return null;
  try {
    const { getMessaging } = await import('firebase/messaging');
    cachedMessaging = getMessaging(firebaseApp);
    return cachedMessaging;
  } catch (err) {
    console.warn('[OPM FCM] getMessaging initialization failed:', err);
    return null;
  }
}

export interface FcmTokenSyncResult {
  ok: boolean;
  token: string | null;
  tokenRefreshed?: boolean;
  record: FcmTokenRecord | null;
  permission: NotificationPermission | 'unsupported';
  reason:
    | null
    | 'unsupported_environment'
    | 'insecure_context'
    | 'permission_denied'
    | 'permission_default'
    | 'missing_vapid_key'
    | 'sw_failed'
    | 'token_failed'
    | 'firestore_failed';
  message: string;
}

export async function initializeAndSyncFcmToken(params: {
  uid: string;
  role: UserRole;
  userName?: string;
  email?: string;
  requestPermissionIfDefault?: boolean;
  forceRotate?: boolean;
}): Promise<FcmTokenSyncResult> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return {
      ok: false,
      token: null,
      record: null,
      permission: 'unsupported',
      reason: 'unsupported_environment',
      message: 'This browser does not support Web/Android Push Notifications.',
    };
  }

  if (!window.isSecureContext) {
    return {
      ok: false,
      token: null,
      record: null,
      permission: Notification.permission,
      reason: 'insecure_context',
      message: 'Push Notifications require HTTPS secure context.',
    };
  }

  const supported = await isFcmEnvironmentSupported();
  if (!supported) {
    return {
      ok: false,
      token: null,
      record: null,
      permission: Notification.permission,
      reason: 'unsupported_environment',
      message:
        'Firebase Messaging API is not supported in this WebView/browser context. Open OPM MART in Chrome / Install as App.',
    };
  }

  let permission: NotificationPermission = Notification.permission;
  if (permission === 'default' && params.requestPermissionIfDefault) {
    try {
      permission = await Notification.requestPermission();
    } catch {
      permission = Notification.permission;
    }
  }

  if (permission === 'denied') {
    return {
      ok: false,
      token: null,
      record: null,
      permission,
      reason: 'permission_denied',
      message:
        'Notification permission is blocked in browser/Android site settings. Allow Notifications for OPM MART and retry.',
    };
  }

  if (permission === 'default') {
    return {
      ok: false,
      token: null,
      record: null,
      permission,
      reason: 'permission_default',
      message: 'Tap "Enable Push Alerts" to grant Android/Browser notification permission.',
    };
  }

  // Permission is granted -> always ensure Service Worker is registered for background & click handling
  const swReg = await registerFcmServiceWorker();
  if (!swReg) {
    return {
      ok: false,
      token: null,
      record: null,
      permission,
      reason: 'sw_failed',
      message: 'Failed to register /firebase-messaging-sw.js background service worker.',
    };
  }

  const vapidKey = await resolveFcmVapidKey();
  if (!vapidKey) {
    return {
      ok: false,
      token: null,
      record: null,
      permission,
      reason: 'missing_vapid_key',
      message:
        'VITE_FIREBASE_VAPID_KEY is missing. Add the Firebase Web Push Certificate key pair in environment settings to generate real FCM tokens.',
    };
  }

  const messaging = await ensureMessagingInstance();
  if (!messaging) {
    return {
      ok: false,
      token: null,
      record: null,
      permission,
      reason: 'unsupported_environment',
      message: 'Unable to initialize Firebase Cloud Messaging SDK.',
    };
  }

  let token = '';
  try {
    const { deleteToken, getToken } = await import('firebase/messaging');
    if (params.forceRotate) {
      await deleteToken(messaging).catch(() => undefined);
    }
    token = await getToken(messaging, {
      vapidKey,
      serviceWorkerRegistration: swReg,
    });
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      token: null,
      record: null,
      permission,
      reason: 'token_failed',
      message: `FCM getToken() failed: ${errMsg}`,
    };
  }

  if (!token || token.length < 20) {
    return {
      ok: false,
      token: null,
      record: null,
      permission,
      reason: 'token_failed',
      message: 'Firebase Messaging returned an empty FCM registration token.',
    };
  }

  const previousStoredToken = getStoredSyncedToken(params.uid);
  const tokenRefreshed = Boolean(previousStoredToken && previousStoredToken !== token);
  cachedToken = token;
  const deviceId = getOrCreateDeviceInstallId();
  const platform = detectDevicePushPlatform();

  try {
    const record = await upsertFcmTokenRecord({
      uid: params.uid,
      deviceId,
      role: params.role,
      token,
      platform,
      userName: params.userName,
      email: params.email,
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
    });
    setStoredSyncedToken(params.uid, token);
    void syncDeviceTokenToServerRegistry(record);
    return {
      ok: true,
      token,
      tokenRefreshed,
      record,
      permission,
      reason: null,
      message: tokenRefreshed
        ? 'Rotated FCM token refreshed and updated in Firestore.'
        : 'Real FCM device token registered and saved in Firestore.',
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      token,
      tokenRefreshed,
      record: null,
      permission,
      reason: 'firestore_failed',
      message: `FCM token generated, but Firestore save failed: ${errMsg}`,
    };
  }
}

export async function refreshFcmTokenIfPermitted(params: {
  uid: string;
  role: UserRole;
  userName?: string;
  email?: string;
  forceRotate?: boolean;
}): Promise<FcmTokenSyncResult | null> {
  if (typeof window === 'undefined' || !('Notification' in window)) return null;
  if (Notification.permission !== 'granted') return null;
  return initializeAndSyncFcmToken({
    uid: params.uid,
    role: params.role,
    userName: params.userName,
    email: params.email,
    requestPermissionIfDefault: false,
    forceRotate: params.forceRotate,
  });
}

export async function subscribeForegroundFcmMessages(
  onPayload: (payload: MessagePayload) => void
): Promise<() => void> {
  const messaging = await ensureMessagingInstance();
  if (!messaging) return () => {};
  try {
    const { onMessage } = await import('firebase/messaging');
    return onMessage(messaging, (payload) => {
      onPayload(payload);
    });
  } catch {
    return () => {};
  }
}

export async function cleanupFcmTokenOnLogout(uid: string): Promise<void> {
  const prevToken = cachedToken;
  cachedToken = null;
  const deviceId = getOrCreateDeviceInstallId();

  await Promise.race([
    (async () => {
      await deactivateOrDeleteFcmTokenOnSignOut({
        uid,
        deviceId,
        token: prevToken,
      });
      if (cachedMessaging) {
        try {
          const { deleteToken } = await import('firebase/messaging');
          await deleteToken(cachedMessaging);
        } catch {
          // Ignore deleteToken failure when offline or unsubscribed
        }
      }
    })(),
    new Promise<void>((resolve) => {
      if (typeof window !== 'undefined') window.setTimeout(resolve, 1800);
      else resolve();
    }),
  ]);
}

export async function getFcmClientDiagnostics(): Promise<FcmClientDiagnostics> {
  const platform = detectDevicePushPlatform();
  const deviceId = getOrCreateDeviceInstallId();
  const isSecureContext = typeof window !== 'undefined' ? Boolean(window.isSecureContext) : false;
  const serviceWorkerSupported = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
  const permission: NotificationPermission | 'unsupported' =
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported';
  const vapidConfigured = Boolean(await resolveFcmVapidKey());
  const isSupported = await isFcmEnvironmentSupported();

  let serviceWorkerRegistered = Boolean(cachedSwRegistration);
  let serviceWorkerState = cachedSwRegistration?.active?.state || 'not-registered';

  if (serviceWorkerSupported) {
    try {
      const regs = await navigator.serviceWorker.getRegistrations();
      const fcmReg = regs.find((r) =>
        Boolean(
          r.active?.scriptURL.includes('firebase-messaging-sw.js') ||
            r.installing?.scriptURL.includes('firebase-messaging-sw.js') ||
            r.waiting?.scriptURL.includes('firebase-messaging-sw.js')
        )
      );
      if (fcmReg) {
        cachedSwRegistration = fcmReg;
        serviceWorkerRegistered = true;
        serviceWorkerState =
          fcmReg.active?.state ||
          fcmReg.waiting?.state ||
          fcmReg.installing?.state ||
          'registered';
      }
    } catch {
      // Ignore SW query failure
    }
  }

  let blockingReason: FcmClientDiagnostics['blockingReason'] = null;
  let blockingMessage: string | null = null;

  if (!isSecureContext) {
    blockingReason = 'insecure_context';
    blockingMessage = 'HTTPS required for Service Workers & FCM Push.';
  } else if (!isSupported) {
    blockingReason = 'unsupported_environment';
    blockingMessage = 'Browser/WebView does not support PushManager + Firebase Messaging.';
  } else if (permission === 'denied') {
    blockingReason = 'permission_denied';
    blockingMessage = 'Browser notification permission is denied.';
  } else if (!vapidConfigured) {
    blockingReason = 'missing_vapid_key';
    blockingMessage =
      'VITE_FIREBASE_VAPID_KEY missing. Configure Web Push Certificate key from Firebase Console.';
  } else if (permission === 'default') {
    blockingReason = 'permission_default';
    blockingMessage = 'Notification permission has not been granted yet.';
  } else if (!serviceWorkerRegistered) {
    blockingReason = 'sw_failed';
    blockingMessage = 'Background Service Worker /firebase-messaging-sw.js is not active yet.';
  }

  return {
    isSupported,
    isSecureContext,
    permission,
    vapidConfigured,
    serviceWorkerSupported,
    serviceWorkerRegistered,
    serviceWorkerState,
    fcmInitialized: Boolean(cachedMessaging),
    currentToken: cachedToken,
    deviceId,
    platform,
    blockingReason,
    blockingMessage,
  };
}
