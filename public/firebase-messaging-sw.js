/* eslint-disable no-undef */
/* OPM MART Background, Closed-App & Lock-Screen Push Notification Service Worker */

const FIREBASE_COMPAT_VERSION = '11.10.0';
const SW_CFG_CACHE = 'opm-fcm-sw-config-v1';
const SW_CFG_REQUEST_URL = '/__opm_fcm_sw_cfg.json';

function parseFirebaseConfigFromLocation() {
  try {
    const url = new URL(self.location.href);
    const raw = url.searchParams.get('cfg');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.apiKey && parsed.projectId && parsed.messagingSenderId && parsed.appId) {
      return parsed;
    }
  } catch (_err) {
    // Ignore malformed query config
  }
  return null;
}

async function persistSwConfig(cfg) {
  if (!cfg || typeof caches === 'undefined') return;
  try {
    const cache = await caches.open(SW_CFG_CACHE);
    await cache.put(
      SW_CFG_REQUEST_URL,
      new Response(JSON.stringify(cfg), {
        headers: { 'Content-Type': 'application/json' },
      })
    );
  } catch (_err) {
    // Ignore CacheStorage restriction
  }
}

async function loadPersistedSwConfig() {
  if (typeof caches === 'undefined') return null;
  try {
    const cache = await caches.open(SW_CFG_CACHE);
    const res = await cache.match(SW_CFG_REQUEST_URL);
    if (!res) return null;
    const parsed = await res.json();
    if (parsed && parsed.apiKey && parsed.projectId && parsed.messagingSenderId && parsed.appId) {
      return parsed;
    }
  } catch (_err) {
    // Ignore CacheStorage read error
  }
  return null;
}

const recentSwPushKeys = new Map();

function isDuplicateSwNotification(orderId, notifType, title, body) {
  const cleanOrder = String(orderId || '');
  const cleanType = String(notifType || 'status_update');
  const cleanTitle = String(title || '');
  const bodyKey = cleanOrder ? '' : ':' + String(body || '').slice(0, 60);
  const key =
    cleanType === 'new_order' && cleanOrder
      ? cleanOrder + ':new_order'
      : cleanOrder + ':' + cleanType + ':' + cleanTitle + bodyKey;
  const now = Date.now();
  const prev = recentSwPushKeys.get(key);
  const ttl = cleanType === 'new_order' && cleanOrder ? 24 * 60 * 60 * 1000 : 25000;
  if (typeof prev === 'number' && now - prev < ttl) {
    return true;
  }
  recentSwPushKeys.set(key, now);
  if (recentSwPushKeys.size > 300) {
    recentSwPushKeys.clear();
    recentSwPushKeys.set(key, now);
  }
  return false;
}

function sanitizeSafeTargetUrl(explicitUrl, fallbackPath) {
  if (!explicitUrl || typeof explicitUrl !== 'string') return fallbackPath;
  const trimmed = explicitUrl.trim();
  if (!trimmed) return fallbackPath;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed, self.location.origin);
    if (parsed.origin === self.location.origin) {
      return parsed.pathname + parsed.search + parsed.hash;
    }
  } catch (_err) {
    // Reject malformed URLs
  }
  return fallbackPath;
}

function buildDeepLinkUrl(orderId, notifType, targetRole, explicitUrl) {
  const params = new URLSearchParams();
  if (orderId) params.set('open_order', orderId);
  if (notifType) params.set('notif_type', notifType);
  if (targetRole) params.set('target_role', targetRole);
  const qs = params.toString();
  const fallbackPath = '/' + (qs ? '?' + qs : '');
  return sanitizeSafeTargetUrl(explicitUrl, fallbackPath);
}

function buildSwNotificationTag(orderId, notifType) {
  return orderId ? 'opm-order-' + orderId + '-' + notifType : 'opm-mart-' + notifType;
}

function showOpmSwNotification(payloadData, fallbackNotif) {
  const data = payloadData || {};
  const notif = fallbackNotif || {};
  const title = String(data.title || notif.title || 'OPM MART Alert');
  const body = String(data.body || notif.body || 'Tap to view order details in OPM MART.');
  const orderId = String(data.orderId || '');
  const notifType = String(data.type || 'status_update');
  const targetRole = String(data.role || '');

  if (isDuplicateSwNotification(orderId, notifType, title, body)) {
    return Promise.resolve();
  }

  const targetUrl = buildDeepLinkUrl(orderId, notifType, targetRole, data.url);
  const tag = String(data.tag || buildSwNotificationTag(orderId, notifType));

  return self.registration.showNotification(title, {
    body: body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: tag,
    renotify: true,
    requireInteraction: true,
    silent: false,
    timestamp: Date.now(),
    vibrate: [240, 100, 240, 100, 320],
    actions: [
      {
        action: 'open',
        title: orderId ? 'View Order' : 'Open Dashboard',
      },
    ],
    data: {
      orderId: orderId,
      shopId: String(data.shopId || ''),
      type: notifType,
      role: targetRole,
      url: targetUrl,
      opmManaged: true,
    },
  });
}

// Register notificationclick BEFORE firebase-messaging-compat importScripts so single deep-link handler owns clicks cleanly
self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  if (typeof event.stopImmediatePropagation === 'function') {
    event.stopImmediatePropagation();
  }

  const rawData = event.notification.data || {};
  const fcmInner = (rawData.FCM_MSG && rawData.FCM_MSG.data) || {};
  const merged = Object.assign({}, fcmInner, rawData);

  const orderId = String(merged.orderId || '');
  const notifType = String(merged.type || 'status_update');
  const targetRole = String(merged.role || '');
  const targetUrl = buildDeepLinkUrl(orderId, notifType, targetRole, merged.url);

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(function (clientList) {
        for (let i = 0; i < clientList.length; i++) {
          const client = clientList[i];
          if (client && client.url && client.url.indexOf(self.location.origin) === 0 && 'focus' in client) {
            return client
              .focus()
              .then(function (focusedClient) {
                const receiver = focusedClient || client;
                if (receiver && 'postMessage' in receiver) {
                  receiver.postMessage({
                    type: 'OPM_NOTIFICATION_CLICK',
                    orderId: orderId,
                    notifType: notifType,
                    role: targetRole,
                    url: targetUrl,
                  });
                }
                return receiver;
              })
              .catch(function () {
                if (self.clients.openWindow) {
                  return self.clients.openWindow(targetUrl);
                }
                return undefined;
              });
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});

const firebaseSwConfig = parseFirebaseConfigFromLocation();
if (firebaseSwConfig) {
  void persistSwConfig(firebaseSwConfig);
}

let swMessaging = null;
let swMessagingReady = false;

function initializeCompatMessaging(cfg) {
  if (!cfg || swMessagingReady) return false;
  try {
    if (typeof firebase === 'undefined') {
      importScripts(
        'https://www.gstatic.com/firebasejs/' + FIREBASE_COMPAT_VERSION + '/firebase-app-compat.js',
        'https://www.gstatic.com/firebasejs/' + FIREBASE_COMPAT_VERSION + '/firebase-messaging-compat.js'
      );
    }
    if (typeof firebase !== 'undefined') {
      if (!firebase.apps || firebase.apps.length === 0) {
        firebase.initializeApp(cfg);
      }
      swMessaging = firebase.messaging();
      swMessaging.onBackgroundMessage(function (payload) {
        const data = (payload && payload.data) || {};
        const notif = (payload && payload.notification) || {};
        // Avoid duplicate banner when FCM SDK already renders top-level notification payload
        if (notif.title || notif.body) {
          return Promise.resolve();
        }
        return showOpmSwNotification(data, notif);
      });
      swMessagingReady = true;
      return true;
    }
  } catch (err) {
    console.warn('[OPM FCM SW] Compat messaging init warning:', err);
  }
  return false;
}

if (firebaseSwConfig) {
  initializeCompatMessaging(firebaseSwConfig);
}

// Receive public Firebase config from app client so SW cache always stays warm
self.addEventListener('message', function (event) {
  const payload = event && event.data;
  if (
    payload &&
    payload.type === 'OPM_SET_FCM_CONFIG' &&
    payload.config &&
    payload.config.apiKey &&
    payload.config.projectId &&
    payload.config.messagingSenderId &&
    payload.config.appId
  ) {
    event.waitUntil(
      persistSwConfig(payload.config).then(function () {
        initializeCompatMessaging(payload.config);
      })
    );
  }
});

// Background + Lock-Screen Safety Net:
// On Android Chrome lock screen or frozen visible tabs, firebase-messaging-compat can skip onBackgroundMessage
// if visibilityState stayed 'visible' right before screen lock. We inspect visible+focused clients and active tags
// so locked-screen pushes ALWAYS display without creating foreground duplicates.
self.addEventListener('push', function (event) {
  if (!event.data) return;

  let rawPayload = {};
  try {
    rawPayload = event.data.json();
  } catch (_e) {
    const txt = event.data.text ? event.data.text() : '';
    rawPayload = { data: { title: 'OPM MART Alert', body: txt || 'New update received' } };
  }

  const data = rawPayload.data || {};
  const notif = rawPayload.notification || {};
  const orderId = String(data.orderId || '');
  const notifType = String(data.type || 'status_update');
  const tag = String(data.tag || buildSwNotificationTag(orderId, notifType));

  event.waitUntil(
    (async function () {
      if (!swMessagingReady) {
        const cachedCfg = firebaseSwConfig || (await loadPersistedSwConfig());
        if (cachedCfg) {
          initializeCompatMessaging(cachedCfg);
        }
        if (!swMessagingReady) {
          return showOpmSwNotification(data, notif);
        }
      }

      // When compat messaging IS ready, let onBackgroundMessage / foreground onMessage run first,
      // then verify lock-screen / background delivery actually produced a visible OS notification.
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const hasInteractiveVisibleClient = clients.some(function (c) {
        return c && c.visibilityState === 'visible' && c.focused === true;
      });
      if (hasInteractiveVisibleClient) {
        return;
      }

      await new Promise(function (resolve) {
        setTimeout(resolve, 280);
      });

      try {
        const activeNotifs = await self.registration.getNotifications({ tag: tag });
        if (activeNotifs && activeNotifs.length > 0) {
          return;
        }
      } catch (_err) {
        // Fallback to showing notification below if getNotifications is unavailable
      }

      return showOpmSwNotification(data, notif);
    })()
  );
});

self.addEventListener('pushsubscriptionchange', function (event) {
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clientList) {
      for (let i = 0; i < clientList.length; i++) {
        if (clientList[i] && 'postMessage' in clientList[i]) {
          clientList[i].postMessage({ type: 'OPM_FCM_TOKEN_REFRESH', forceRotate: true });
        }
      }
    })
  );
});

self.addEventListener('install', function (event) {
  if (firebaseSwConfig) {
    event.waitUntil(persistSwConfig(firebaseSwConfig));
  }
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(self.clients.claim());
});
