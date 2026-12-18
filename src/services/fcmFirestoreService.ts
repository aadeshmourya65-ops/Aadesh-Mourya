import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  auth,
  db,
  executeFirestoreWithRetry,
  formatFirestorePermissionError,
  getAuthHeader,
  handleFirestoreError,
  OperationType,
  subscribeResilientSnapshot,
} from '../lib/firebase';
import { fetchApiJson, resolveApiUrl } from '../utils/apiClient';
import type {
  FcmPlatform,
  FcmPushDeliveryResult,
  FcmTokenRecord,
  UserRole,
} from '../types/opm';

const cleanString = (val: unknown, maxLen: number): string =>
  String(val ?? '').trim().slice(0, maxLen);

const cleanId = (val: string): string => {
  const sanitized = String(val || '').replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  return sanitized || `id_${Date.now()}`;
};

export function buildFcmTokenDocId(uid: string, deviceId: string): string {
  return cleanId(`${cleanId(uid)}_${cleanId(deviceId)}`);
}

export async function upsertFcmTokenRecord(params: {
  uid: string;
  deviceId: string;
  role: UserRole;
  token: string;
  platform: FcmPlatform;
  userName?: string;
  email?: string;
  userAgent?: string;
}): Promise<FcmTokenRecord> {
  const safeUid = cleanId(params.uid);
  const docId = buildFcmTokenDocId(safeUid, params.deviceId);
  const path = `fcmTokens/${docId}`;
  const docRef = doc(db, 'fcmTokens', docId);
  const cleanToken = cleanString(params.token, 512);
  const safeUserName = cleanString(params.userName || '', 100);
  const safeEmail = cleanString(params.email || '', 120);
  const safeUserAgent = cleanString(params.userAgent || '', 240);

  try {
    await executeFirestoreWithRetry(
      async () => {
        const existing = await getDoc(docRef);
        if (!existing.exists()) {
          const payload: Record<string, unknown> = {
            id: docId,
            uid: safeUid,
            role: params.role,
            token: cleanToken,
            platform: params.platform,
            active: true,
            lastRefreshedAt: serverTimestamp(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (safeUserName) payload.userName = safeUserName;
          if (safeEmail) payload.email = safeEmail;
          if (safeUserAgent) payload.userAgent = safeUserAgent;
          await setDoc(docRef, payload);
        } else {
          const existingData = existing.data();
          const updatePayload: Record<string, unknown> = {
            role: params.role,
            token: cleanToken,
            platform: params.platform,
            active: true,
            lastRefreshedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (!existingData?.createdAt) {
            updatePayload.createdAt = serverTimestamp();
          }
          if (safeUserName) updatePayload.userName = safeUserName;
          if (safeEmail) updatePayload.email = safeEmail;
          if (safeUserAgent) updatePayload.userAgent = safeUserAgent;
          await updateDoc(docRef, updatePayload);
        }
      },
      {
        operationKey: `upsertFcmToken:${docId}`,
        requireAuth: true,
        confirmServerWrite: true,
        maxRetries: 3,
        timeoutMs: 14000,
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }

  return {
    id: docId,
    uid: safeUid,
    role: params.role,
    userName: safeUserName || undefined,
    email: safeEmail || undefined,
    token: cleanToken,
    platform: params.platform,
    userAgent: safeUserAgent || undefined,
    active: true,
    lastRefreshedLabel: 'Just now',
    updatedAtMs: Date.now(),
  };
}

export async function syncDeviceTokenToServerRegistry(record: FcmTokenRecord): Promise<void> {
  if (!auth.currentUser) return;
  try {
    const headers = await getAuthHeader();
    if (!headers.Authorization) return;
    await fetch(resolveApiUrl('/api/fcm/register-device'), {
      method: 'POST',
      headers,
      body: JSON.stringify({
        id: record.id,
        role: record.role,
        token: record.token,
        platform: record.platform,
        userName: record.userName || '',
      }),
    });
  } catch {
    // Non-blocking backend cache sync; Firestore holds authoritative token record
  }
}

export async function getMyFcmTokens(uid: string): Promise<FcmTokenRecord[]> {
  const safeUid = cleanId(uid);
  const path = 'fcmTokens';
  try {
    const q = query(collection(db, path), where('uid', '==', safeUid), limit(20));
    const snap = await executeFirestoreWithRetry(
      () => getDocs(q),
      {
        operationKey: `getMyFcmTokens:${safeUid}`,
        maxRetries: 3,
        timeoutMs: 12000,
      }
    );
    return snap.docs.map((d) => mapFcmDoc(d.id, d.data()));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export function subscribeToAllFcmTokensAdmin(
  onTokens: (tokens: FcmTokenRecord[]) => void,
  onError?: (errMsg: string) => void
): Unsubscribe {
  const path = 'fcmTokens';
  const q = query(collection(db, path), limit(250));
  return subscribeResilientSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapFcmDoc(d.id, d.data()))
        .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
      onError?.('');
      onTokens(list);
    },
    (err) => {
      const msg = formatFirestorePermissionError(err);
      if (onError) onError(msg);
      else console.error('FCM admin listener error:', err);
    }
  );
}

export async function deleteFcmTokenRecord(docId: string): Promise<void> {
  const safeDocId = cleanId(docId);
  const path = `fcmTokens/${safeDocId}`;
  try {
    await executeFirestoreWithRetry(
      () => deleteDoc(doc(db, 'fcmTokens', safeDocId)),
      {
        operationKey: `deleteFcmToken:${safeDocId}`,
        requireAuth: true,
        confirmServerWrite: true,
        maxRetries: 3,
        timeoutMs: 12000,
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function deactivateOrDeleteFcmTokenOnSignOut(params: {
  uid: string;
  deviceId: string;
  token?: string | null;
}): Promise<void> {
  const safeUid = cleanId(params.uid);
  const docId = buildFcmTokenDocId(safeUid, params.deviceId);

  const tasks: Promise<unknown>[] = [];

  if (auth.currentUser) {
    tasks.push(
      getAuthHeader()
        .then((headers) => {
          if (!headers.Authorization) return;
          return fetch(resolveApiUrl('/api/fcm/unregister-device'), {
            method: 'POST',
            headers,
            body: JSON.stringify({
              id: docId,
              token: params.token || undefined,
            }),
          });
        })
        .catch(() => undefined)
    );
  }

  tasks.push(deleteDoc(doc(db, 'fcmTokens', docId)).catch(() => undefined));

  await Promise.allSettled(tasks);
}

function mapFcmDoc(docId: string, data: Record<string, unknown>): FcmTokenRecord {
  const ts = (data.lastRefreshedAt || data.updatedAt) as
    | { toDate?: () => Date; toMillis?: () => number }
    | undefined;
  const ms = ts?.toMillis ? ts.toMillis() : 0;
  const roleVal = String(data.role || 'customer');
  const role: UserRole =
    roleVal === 'retailer' || roleVal === 'distributor' || roleVal === 'admin'
      ? roleVal
      : 'customer';
  const platVal = String(data.platform || 'web');
  const platform: FcmPlatform =
    platVal === 'android-pwa' || platVal === 'android-web' || platVal === 'ios-web'
      ? platVal
      : 'web';

  return {
    id: cleanId(String(data.id || docId)),
    uid: cleanId(String(data.uid || '')),
    role,
    userName: data.userName ? String(data.userName) : undefined,
    email: data.email ? String(data.email) : undefined,
    token: String(data.token || ''),
    platform,
    userAgent: data.userAgent ? String(data.userAgent) : undefined,
    active: Boolean(data.active),
    lastRefreshedLabel: ts?.toDate
      ? ts.toDate().toLocaleString('en-IN', {
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        })
      : 'Recently',
    updatedAtMs: ms,
  };
}

export async function dispatchOrderPushNotification(params: {
  recipientUid: string;
  recipientRole: UserRole;
  title: string;
  body: string;
  orderId?: string;
  shopId?: string;
  targetUrl?: string;
  type: 'new_order' | 'status_update' | 'payment' | 'kyc' | 'complaint' | 'registration' | 'subscription' | 'test_push';
}): Promise<FcmPushDeliveryResult | null> {
  const isAdminBroadcast = params.recipientUid === 'admin' || params.recipientRole === 'admin';
  if (!auth.currentUser || (!params.recipientUid && !isAdminBroadcast)) return null;
  try {
    const headers = await getAuthHeader();
    if (!headers.Authorization) return null;
    const { res, data } = await fetchApiJson<FcmPushDeliveryResult>('/api/notifications/send-push', {
      method: 'POST',
      headers,
      timeoutMs: 12000,
      body: JSON.stringify({
        recipientUid: params.recipientUid ? cleanId(params.recipientUid) : 'admin',
        recipientRole: params.recipientRole,
        title: cleanString(params.title, 120),
        body: cleanString(params.body, 300),
        orderId: params.orderId ? cleanId(params.orderId) : undefined,
        shopId: params.shopId ? cleanId(params.shopId) : undefined,
        targetUrl: params.targetUrl ? cleanString(params.targetUrl, 240) : undefined,
        type: params.type,
      }),
    });
    if (!res.ok) return null;
    return data;
  } catch {
    return null;
  }
}

export async function sendAdminTestPushNotification(params: {
  targetRole: UserRole | 'all';
  tokens: Array<{
    id?: string;
    uid: string;
    role: UserRole;
    userName?: string;
    token: string;
    platform: FcmPlatform;
  }>;
  title: string;
  body: string;
  orderId?: string;
  createInAppNotifications?: boolean;
}): Promise<FcmPushDeliveryResult> {
  const headers = await getAuthHeader();
  if (!headers.Authorization) {
    throw new Error('Admin authentication token missing. Please sign in again.');
  }

  const { res, data: payload } = await fetchApiJson<FcmPushDeliveryResult & { error?: string }>(
    '/api/admin/notifications/test-push',
    {
      method: 'POST',
      headers,
      timeoutMs: 15000,
      body: JSON.stringify({
        targetRole: params.targetRole,
        tokens: params.tokens.slice(0, 100),
        title: cleanString(params.title, 120),
        body: cleanString(params.body, 300),
        orderId: params.orderId ? cleanId(params.orderId) : undefined,
      }),
    }
  );
  if (!res.ok && !Array.isArray(payload?.results)) {
    throw new Error(payload?.error || `Push server returned HTTP ${res.status}`);
  }

  // Only create in-app notification logs if requested AND at least one delivery succeeded (never fake push delivery)
  if (params.createInAppNotifications && payload.successCount > 0 && auth.currentUser) {
    const uniqueUids = Array.from(
      new Set(
        payload.results
          .filter((r) => r.success)
          .map((r) => r.uid)
          .filter(Boolean)
      )
    );
    await Promise.all(
      uniqueUids.map(async (recipientUid) => {
        const notifId = cleanId(`notif_test_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
        await setDoc(doc(db, 'notifications', notifId), {
          id: notifId,
          recipientUid: cleanId(recipientUid),
          senderUid: cleanId(auth.currentUser!.uid),
          orderId: cleanId(params.orderId || `TEST-${Date.now()}`),
          shopId: 'platform',
          title: cleanString(params.title, 118),
          body: cleanString(params.body, 295),
          type: 'test_push',
          read: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).catch(() => undefined);
      })
    );
  }

  return payload;
}
