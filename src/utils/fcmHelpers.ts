import type {
  FcmPlatform,
  FcmPushDeliveryResult,
  FcmTokenRecord,
  FcmTokenSendAttempt,
  UserRole,
} from '../types/opm.ts';

export function maskFcmToken(token: string): string {
  const clean = String(token || '').trim();
  if (clean.length <= 16) return clean ? '***' : '';
  return `${clean.slice(0, 8)}…${clean.slice(-8)}`;
}

export function buildOrderDeepLinkUrl(params: {
  orderId?: string;
  type?: string;
  role?: string;
  baseUrl?: string;
}): string {
  const base = params.baseUrl ? params.baseUrl.replace(/\/+$/, '') : '';
  const query = new URLSearchParams();
  if (params.orderId) query.set('open_order', params.orderId);
  if (params.type) query.set('notif_type', params.type);
  if (params.role) query.set('target_role', params.role);
  const qs = query.toString();
  return `${base}/${qs ? `?${qs}` : ''}`;
}

export function buildPushNotificationTag(orderId?: string, type?: string): string {
  const cleanOrder = String(orderId || '').trim().replace(/[^a-zA-Z0-9_\-]/g, '_');
  const cleanType = String(type || 'push').trim().replace(/[^a-zA-Z0-9_\-]/g, '_');
  if (!cleanOrder) return `opm-mart-${cleanType}`;
  return `opm-order-${cleanOrder}-${cleanType}`;
}

export function buildPushDedupKey(params: {
  recipientUid: string;
  orderId?: string;
  type: string;
  title: string;
}): string {
  const cleanOrder = String(params.orderId || '').trim();
  const cleanType = String(params.type || 'status_update').trim();
  if (cleanType === 'new_order' && cleanOrder) {
    return `${params.recipientUid}:${cleanOrder}:new_order`;
  }
  return `${params.recipientUid}:${cleanOrder}:${cleanType}:${String(params.title || '').trim()}`;
}

export function shouldSuppressDuplicatePush(
  cache: Map<string, number>,
  key: string,
  type: string,
  nowMs = Date.now()
): boolean {
  if (!key) return false;
  const prevMs = cache.get(key);
  if (typeof prevMs === 'number') {
    const ttlMs = type === 'new_order' ? 24 * 60 * 60 * 1000 : 30 * 1000;
    if (nowMs - prevMs < ttlMs) {
      return true;
    }
  }
  if (cache.size > 2000) {
    for (const [k, ts] of cache.entries()) {
      if (nowMs - ts > 60 * 60 * 1000) {
        cache.delete(k);
      }
    }
  }
  return false;
}

export function isInvalidFcmTokenErrorCode(code?: string): boolean {
  const c = String(code || '').toLowerCase();
  return (
    c.includes('registration-token-not-registered') ||
    c.includes('invalid-registration-token') ||
    c === 'messaging/invalid-argument'
  );
}

export function isFcmPermissionOrCredentialError(codeOrMsg?: string): boolean {
  const s = String(codeOrMsg || '').toLowerCase();
  return (
    s.includes('permission_denied') ||
    s.includes('permission-denied') ||
    s.includes('third-party-auth-error') ||
    s.includes('authentication-error') ||
    s.includes('unauthenticated') ||
    s.includes('caller does not have permission') ||
    s.includes('mismatched-credential') ||
    s.includes('sender-id-mismatch') ||
    s.includes('cloud messaging api')
  );
}

export function summarizeFcmTokensByRole(
  tokens: FcmTokenRecord[]
): Record<UserRole, number> {
  const counts: Record<UserRole, number> = {
    customer: 0,
    retailer: 0,
    distributor: 0,
    admin: 0,
  };
  const seenTokens = new Set<string>();
  for (const item of tokens) {
    if (!item || !item.active || !item.token) continue;
    const dedupKey = `${item.uid}:${item.token}`;
    if (seenTokens.has(dedupKey)) continue;
    seenTokens.add(dedupKey);
    counts[item.role] = (counts[item.role] || 0) + 1;
  }
  return counts;
}

export interface ServerTokenTargetInput {
  uid: string;
  role: UserRole;
  userName?: string;
  platform: FcmPlatform;
  token: string;
}

export function buildEmptyFcmResult(iamOrCredentialError?: string): FcmPushDeliveryResult {
  return {
    attempted: 0,
    successCount: 0,
    failureCount: 0,
    iamOrCredentialError,
    results: [],
    checkedAt: new Date().toISOString(),
  };
}

export function classifyMulticastResult(
  targets: ServerTokenTargetInput[],
  responses: Array<{ success: boolean; messageId?: string; error?: { code?: string; message?: string } }>
): FcmPushDeliveryResult {
  const results: FcmTokenSendAttempt[] = [];
  let successCount = 0;
  let failureCount = 0;
  let detectedIamErr = '';

  for (let i = 0; i < targets.length; i++) {
    const target = targets[i];
    const resp = responses[i];
    if (resp?.success) {
      successCount += 1;
      results.push({
        uid: target.uid,
        role: target.role,
        userName: target.userName,
        platform: target.platform,
        tokenPreview: maskFcmToken(target.token),
        success: true,
        messageId: resp.messageId,
      });
    } else {
      failureCount += 1;
      const errCode = resp?.error?.code || 'messaging/unknown';
      const errMsg = resp?.error?.message || 'Unknown FCM delivery error';
      if (
        !detectedIamErr &&
        (isFcmPermissionOrCredentialError(errCode) || isFcmPermissionOrCredentialError(errMsg))
      ) {
        detectedIamErr = `${errCode}: ${errMsg}`;
      }
      results.push({
        uid: target.uid,
        role: target.role,
        userName: target.userName,
        platform: target.platform,
        tokenPreview: maskFcmToken(target.token),
        success: false,
        errorCode: errCode,
        errorMessage: errMsg,
        shouldRemoveToken: isInvalidFcmTokenErrorCode(errCode),
      });
    }
  }

  return {
    attempted: targets.length,
    successCount,
    failureCount,
    iamOrCredentialError: detectedIamErr || undefined,
    results,
    checkedAt: new Date().toISOString(),
  };
}

export function resolveRoleTokenTargets(
  allEntries: ServerTokenTargetInput[],
  params: {
    recipientUid?: string;
    recipientRole?: UserRole;
  }
): ServerTokenTargetInput[] {
  const dedupByToken = new Map<string, ServerTokenTargetInput>();
  const isAdminTarget =
    params.recipientUid === 'admin' || params.recipientRole === 'admin';

  for (const entry of allEntries) {
    if (!entry?.token) continue;
    const matches = isAdminTarget
      ? entry.role === 'admin' || (Boolean(params.recipientUid) && entry.uid === params.recipientUid)
      : Boolean(params.recipientUid) && entry.uid === params.recipientUid;
    if (matches && !dedupByToken.has(entry.token)) {
      dedupByToken.set(entry.token, entry);
    }
  }

  return Array.from(dedupByToken.values());
}

