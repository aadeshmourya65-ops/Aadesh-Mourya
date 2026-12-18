import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {
  buildEmptyFcmResult,
  buildOrderDeepLinkUrl,
  buildPushDedupKey,
  buildPushNotificationTag,
  classifyMulticastResult,
  isFcmPermissionOrCredentialError,
  isInvalidFcmTokenErrorCode,
  maskFcmToken,
  resolveRoleTokenTargets,
  shouldSuppressDuplicatePush,
  summarizeFcmTokensByRole,
  type ServerTokenTargetInput,
} from '../src/utils/fcmHelpers.ts';
import type { FcmTokenRecord } from '../src/types/opm.ts';

test('maskFcmToken redacts middle characters while preserving short/empty boundaries', () => {
  assert.equal(maskFcmToken(''), '');
  assert.equal(maskFcmToken('short-tok'), '***');
  const masked = maskFcmToken('fcmToken1234567890abcdefghijklmnopqr');
  assert.equal(masked.startsWith('fcmToken'), true);
  assert.equal(masked.endsWith('klmnopqr'), true);
  assert.ok(masked.includes('…'));
  assert.ok(!masked.includes('1234567890abcd'));
});

test('buildOrderDeepLinkUrl constructs clean order deep link query parameters', () => {
  assert.equal(buildOrderDeepLinkUrl({}), '/');
  const url = buildOrderDeepLinkUrl({
    orderId: 'ORD-1042',
    type: 'status_update',
    role: 'customer',
    baseUrl: 'https://opmmart.example/',
  });
  assert.equal(
    url,
    'https://opmmart.example/?open_order=ORD-1042&notif_type=status_update&target_role=customer'
  );
});

test('error classifiers distinguish stale tokens from IAM/credential failures', () => {
  assert.equal(isInvalidFcmTokenErrorCode('messaging/registration-token-not-registered'), true);
  assert.equal(isInvalidFcmTokenErrorCode('messaging/invalid-registration-token'), true);
  assert.equal(isInvalidFcmTokenErrorCode('messaging/internal-error'), false);

  assert.equal(isFcmPermissionOrCredentialError('PERMISSION_DENIED: Caller does not have permission'), true);
  assert.equal(isFcmPermissionOrCredentialError('messaging/third-party-auth-error'), true);
  assert.equal(isFcmPermissionOrCredentialError('messaging/mismatched-credential'), true);
  assert.equal(isFcmPermissionOrCredentialError('messaging/registration-token-not-registered'), false);
});

test('summarizeFcmTokensByRole deduplicates uid+token pairs and skips inactive tokens', () => {
  const sample: FcmTokenRecord[] = [
    {
      id: 'uid1_dev1',
      uid: 'uid1',
      role: 'customer',
      token: 'tok-customer-1',
      platform: 'android-pwa',
      active: true,
    },
    {
      id: 'uid1_dev1_dup',
      uid: 'uid1',
      role: 'customer',
      token: 'tok-customer-1',
      platform: 'android-pwa',
      active: true,
    },
    {
      id: 'uid2_dev1',
      uid: 'uid2',
      role: 'retailer',
      token: 'tok-retailer-1',
      platform: 'android-web',
      active: true,
    },
    {
      id: 'uid3_dev1',
      uid: 'uid3',
      role: 'distributor',
      token: 'tok-dist-inactive',
      platform: 'android-web',
      active: false,
    },
    {
      id: 'uid4_dev1',
      uid: 'uid4',
      role: 'admin',
      token: 'tok-admin-1',
      platform: 'web',
      active: true,
    },
  ];

  const counts = summarizeFcmTokensByRole(sample);
  assert.deepEqual(counts, {
    customer: 1,
    retailer: 1,
    distributor: 0,
    admin: 1,
  });
});

test('classifyMulticastResult preserves exact per-device delivery outcome without faking success', () => {
  const targets: ServerTokenTargetInput[] = [
    {
      uid: 'u_cust',
      role: 'customer',
      userName: 'Rohan',
      platform: 'android-pwa',
      token: 'abcdef1234567890_customer_token_xyz',
    },
    {
      uid: 'u_ret',
      role: 'retailer',
      userName: 'Sharma Traders',
      platform: 'android-web',
      token: 'abcdef1234567890_retailer_token_xyz',
    },
    {
      uid: 'u_dist',
      role: 'distributor',
      userName: 'Agarwal Cement',
      platform: 'web',
      token: 'abcdef1234567890_dist_token_xyz',
    },
  ];

  const result = classifyMulticastResult(targets, [
    { success: true, messageId: 'projects/opg-marts/messages/1001' },
    {
      success: false,
      error: {
        code: 'messaging/registration-token-not-registered',
        message: 'Requested entity was not found.',
      },
    },
    {
      success: false,
      error: {
        code: 'messaging/third-party-auth-error',
        message: 'Caller does not have permission to access Cloud Messaging API.',
      },
    },
  ]);

  assert.equal(result.attempted, 3);
  assert.equal(result.successCount, 1);
  assert.equal(result.failureCount, 2);
  assert.ok(result.iamOrCredentialError?.includes('Caller does not have permission'));
  assert.equal(result.results[0].success, true);
  assert.equal(result.results[0].messageId, 'projects/opg-marts/messages/1001');
  assert.equal(result.results[1].shouldRemoveToken, true);
  assert.equal(result.results[2].shouldRemoveToken, false);

  const empty = buildEmptyFcmResult('No active tokens');
  assert.equal(empty.attempted, 0);
  assert.equal(empty.iamOrCredentialError, 'No active tokens');
});

test('deduplication prevents duplicate pushes for same order while permitting distinct status transitions', () => {
  assert.equal(buildPushNotificationTag('WO-901', 'new_order'), 'opm-order-WO-901-new_order');
  assert.equal(buildPushNotificationTag(undefined, 'test_push'), 'opm-mart-test_push');

  const cache = new Map<string, number>();
  const t0 = 1_700_000_000_000;
  const newOrderKey = buildPushDedupKey({
    recipientUid: 'dist_uid_1',
    orderId: 'WO-901',
    type: 'new_order',
    title: 'New Wholesale Order WO-901',
  });
  assert.equal(shouldSuppressDuplicatePush(cache, newOrderKey, 'new_order', t0), false);
  cache.set(newOrderKey, t0);
  // Same order new_order push 2 minutes later MUST be suppressed
  assert.equal(shouldSuppressDuplicatePush(cache, newOrderKey, 'new_order', t0 + 120_000), true);

  // Different status transitions on same order MUST NOT suppress each other
  const acceptedKey = buildPushDedupKey({
    recipientUid: 'ret_uid_1',
    orderId: 'WO-901',
    type: 'status_update',
    title: 'Wholesale Order WO-901: Accepted',
  });
  const dispatchedKey = buildPushDedupKey({
    recipientUid: 'ret_uid_1',
    orderId: 'WO-901',
    type: 'status_update',
    title: 'Wholesale Order WO-901: Dispatched',
  });
  assert.equal(shouldSuppressDuplicatePush(cache, acceptedKey, 'status_update', t0), false);
  cache.set(acceptedKey, t0);
  assert.equal(shouldSuppressDuplicatePush(cache, acceptedKey, 'status_update', t0 + 5_000), true);
  assert.equal(shouldSuppressDuplicatePush(cache, dispatchedKey, 'status_update', t0 + 5_000), false);
});

test('resolveRoleTokenTargets resolves admin broadcasts across admin tokens and deduplicates duplicate tokens', () => {
  const entries: ServerTokenTargetInput[] = [
    { uid: 'cust_1', role: 'customer', platform: 'android-web', token: 'tok_c1_abcdef1234567890' },
    { uid: 'ret_1', role: 'retailer', platform: 'android-pwa', token: 'tok_r1_abcdef1234567890' },
    { uid: 'adm_1', role: 'admin', platform: 'web', token: 'tok_a1_abcdef1234567890' },
    { uid: 'adm_2', role: 'admin', platform: 'android-pwa', token: 'tok_a2_abcdef1234567890' },
    { uid: 'adm_2_dup', role: 'admin', platform: 'android-pwa', token: 'tok_a2_abcdef1234567890' },
  ];

  const adminTargets = resolveRoleTokenTargets(entries, {
    recipientUid: 'admin',
    recipientRole: 'admin',
  });
  assert.equal(adminTargets.length, 2);
  assert.deepEqual(
    adminTargets.map((t) => t.token),
    ['tok_a1_abcdef1234567890', 'tok_a2_abcdef1234567890']
  );

  const retailerTargets = resolveRoleTokenTargets(entries, {
    recipientUid: 'ret_1',
    recipientRole: 'retailer',
  });
  assert.equal(retailerTargets.length, 1);
  assert.equal(retailerTargets[0].uid, 'ret_1');

  const dashboardDeepLink = buildOrderDeepLinkUrl({
    type: 'complaint',
    role: 'admin',
  });
  assert.equal(dashboardDeepLink, '/?notif_type=complaint&target_role=admin');
});

test('public/firebase-messaging-sw.js compiles cleanly, supports lock-screen safety net, prevents open redirects, and supports token rotation', () => {
  const swPath = path.resolve(process.cwd(), 'public/firebase-messaging-sw.js');
  const swCode = fs.readFileSync(swPath, 'utf-8');
  assert.doesNotThrow(() => new vm.Script(swCode, { filename: 'firebase-messaging-sw.js' }));

  const clickIdx = swCode.indexOf("self.addEventListener('notificationclick'");
  const importIdx = swCode.indexOf('importScripts(');
  assert.ok(clickIdx > 0 && importIdx > clickIdx, 'notificationclick must be registered before importScripts');
  assert.ok(swCode.includes('onBackgroundMessage'), 'SW must define onBackgroundMessage handler');
  assert.ok(swCode.includes('pushsubscriptionchange'), 'SW must listen for pushsubscriptionchange');
  assert.ok(swCode.includes('OPM_FCM_TOKEN_REFRESH'), 'SW must broadcast token refresh events');
  assert.ok(swCode.includes('OPM_SET_FCM_CONFIG'), 'SW must accept persisted Firebase config messages');
  assert.ok(swCode.includes('OPM_NOTIFICATION_CLICK'), 'SW must broadcast click deep-link events');
  assert.ok(swCode.includes('requireInteraction: true'), 'SW notification must remain visible on lock screen');
  assert.ok(swCode.includes('getNotifications('), 'SW must verify active OS notifications for locked-screen safety net');
  assert.ok(swCode.includes('sanitizeSafeTargetUrl'), 'SW must sanitize click redirect URLs');
});

test('functions/index.js covers all 4 roles and frontend FCM code contains zero Admin SDK or private key secrets', () => {
  const fnPath = path.resolve(process.cwd(), 'functions/index.js');
  const fnCode = fs.readFileSync(fnPath, 'utf-8');
  assert.doesNotThrow(() => new vm.Script(fnCode, { filename: 'functions/index.js' }));
  assert.ok(fnCode.includes('ai-studio-opmmart-0b17adb6-6fdf-4a57-b79e-0fa825003dd8'));
  assert.ok(fnCode.includes("priority: 'high'"), 'Cloud Functions must set Android high priority for locked-screen wake');
  assert.ok(fnCode.includes('onOrderCreatedPush') && fnCode.includes('onOrderUpdatedPush'));
  assert.ok(fnCode.includes('onWholesaleOrderCreatedPush') && fnCode.includes('onWholesaleOrderUpdatedPush'));
  assert.ok(fnCode.includes('onShopWrittenPush') && fnCode.includes('onDistributorWrittenPush'));
  assert.ok(fnCode.includes('onRetailerSubscriptionWrittenPush') && fnCode.includes('onComplaintUpdatedPush'));

  const clientFcmCode = fs.readFileSync(path.resolve(process.cwd(), 'src/lib/fcm.ts'), 'utf-8');
  const clientServiceCode = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/fcmFirestoreService.ts'),
    'utf-8'
  );
  const swCode = fs.readFileSync(path.resolve(process.cwd(), 'public/firebase-messaging-sw.js'), 'utf-8');
  assert.ok(clientFcmCode.includes('VITE_FIREBASE_VAPID_KEY'));
  assert.ok(clientFcmCode.includes('forceRotate'));
  assert.ok(!clientFcmCode.includes('firebase-admin'));
  assert.ok(!clientServiceCode.includes('firebase-admin'));
  assert.ok(!swCode.includes('firebase-admin'));
  assert.ok(!clientFcmCode.includes('PRIVATE KEY'));
  assert.ok(!swCode.includes('PRIVATE KEY'));
});



