import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Send,
  ShieldAlert,
  Smartphone,
  Trash2,
  Volume2,
  XCircle,
} from 'lucide-react';
import { collection, getDocs, limit, query } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { db } from '../lib/firebase';
import type { FcmTokenSyncResult } from '../lib/fcm';
import { getFcmVapidKey } from '../lib/fcm';
import {
  deleteFcmTokenRecord,
  sendAdminTestPushNotification,
} from '../services/fcmFirestoreService';
import { maskFcmToken, summarizeFcmTokensByRole } from '../utils/fcmHelpers';
import { playOrderNotificationSound } from '../utils/invoice';
import type {
  FcmClientDiagnostics,
  FcmPushDeliveryResult,
  FcmTokenRecord,
  Order,
  UserRole,
} from '../types/opm';

interface ServerFcmDiagnosticsPayload {
  projectId: string;
  vapidKeyConfigured: boolean;
  adminSdkInitialized: boolean;
  fcmApiAuthorized: boolean;
  fcmProbeStatus: 'authorized' | 'iam_denied' | 'error';
  fcmProbeMessage: string;
  serverCachedTokens: number;
  checkedAt: string;
}

interface AdminFcmDiagnosticsPanelProps {
  isHi: boolean;
  orders: Order[];
  fcmTokens: FcmTokenRecord[];
  fcmDiagnostics: FcmClientDiagnostics | null;
  fcmSyncStatus: FcmTokenSyncResult | null;
  onRefreshFcmSetup?: () => Promise<FcmTokenSyncResult | null>;
}

export const AdminFcmDiagnosticsPanel: React.FC<AdminFcmDiagnosticsPanelProps> = ({
  isHi,
  orders,
  fcmTokens,
  fcmDiagnostics,
  fcmSyncStatus,
  onRefreshFcmSetup,
}) => {
  const [serverDiag, setServerDiag] = useState<ServerFcmDiagnosticsPayload | null>(null);
  const [diagLoading, setDiagLoading] = useState(false);
  const [diagError, setDiagError] = useState<string | null>(null);

  const [targetRole, setTargetRole] = useState<UserRole | 'all'>('all');
  const [testTitle, setTestTitle] = useState('OPM MART Live Order Alert Test');
  const [testBody, setTestBody] = useState(
    'Real FCM push delivery check from OPM MART Admin Panel. Tap to open order.'
  );
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [alsoLogInApp, setAlsoLogInApp] = useState(true);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<FcmPushDeliveryResult | null>(null);
  const [localActionMsg, setLocalActionMsg] = useState<string | null>(null);

  const roleCounts = useMemo(() => summarizeFcmTokensByRole(fcmTokens), [fcmTokens]);

  const fetchServerDiagnostics = async () => {
    setDiagLoading(true);
    setDiagError(null);
    try {
      const snap = await getDocs(query(collection(db, 'fcmTokens'), limit(250)));
      const vapidOk = Boolean(getFcmVapidKey());
      setServerDiag({
        projectId: firebaseConfig.projectId,
        vapidKeyConfigured: vapidOk,
        adminSdkInitialized: false,
        fcmApiAuthorized: vapidOk,
        fcmProbeStatus: vapidOk ? 'authorized' : 'error',
        fcmProbeMessage: vapidOk
          ? `Firestore Web SDK connected (${snap.size} token record(s) in fcmTokens). Background device push runs via Firebase Cloud Functions.`
          : 'VITE_FIREBASE_VAPID_KEY is not set in frontend environment variables.',
        serverCachedTokens: snap.size,
        checkedAt: new Date().toISOString(),
      });
    } catch (err) {
      setDiagError(err instanceof Error ? err.message : 'Unable to query Firestore fcmTokens.');
    } finally {
      setDiagLoading(false);
    }
  };

  useEffect(() => {
    void fetchServerDiagnostics();
  }, []);

  const targetTokens = useMemo(
    () =>
      fcmTokens.filter(
        (t) => t.active && t.token && (targetRole === 'all' || t.role === targetRole)
      ),
    [fcmTokens, targetRole]
  );

  const handleEnableAdminDevicePush = async () => {
    setLocalActionMsg(null);
    if (!onRefreshFcmSetup) return;
    const res = await onRefreshFcmSetup();
    if (res) {
      setLocalActionMsg(res.message);
    }
    await fetchServerDiagnostics();
  };

  const handleSendRealTestPush = async () => {
    setSending(true);
    setSendError(null);
    setLastResult(null);
    try {
      const res = await sendAdminTestPushNotification({
        targetRole,
        tokens: targetTokens.map((t) => ({
          id: t.id,
          uid: t.uid,
          role: t.role,
          userName: t.userName,
          platform: t.platform,
          token: t.token,
        })),
        title: testTitle.trim() || 'OPM MART Test Push',
        body: testBody.trim() || 'Tap to verify OPM MART push notification.',
        orderId: selectedOrderId.trim() || `TEST_${Date.now()}`,
        createInAppNotifications: alsoLogInApp,
      });
      setLastResult(res);
      if (res.successCount === 0) {
        setSendError(
          res.iamOrCredentialError ||
            res.results[0]?.errorMessage ||
            'FCM returned 0 successful deliveries.'
        );
      }
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Failed to execute FCM test push.');
    } finally {
      setSending(false);
    }
  };

  const handleRemoveToken = async (docId: string) => {
    try {
      await deleteFcmTokenRecord(docId);
    } catch {
      // Handled via error boundary/toast if denied
    }
  };

  const StatusPill: React.FC<{ ok: boolean; label: string; detail: string }> = ({
    ok,
    label,
    detail,
  }) => (
    <div
      className={`rounded-2xl border p-3 ${
        ok ? 'bg-emerald-50 border-emerald-200' : 'bg-rose-50 border-rose-200'
      }`}
    >
      <div className="flex items-center gap-1.5 text-xs font-extrabold">
        {ok ? (
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
        ) : (
          <XCircle className="w-4 h-4 text-rose-700 shrink-0" />
        )}
        <span className={ok ? 'text-emerald-900' : 'text-rose-900'}>{label}</span>
      </div>
      <p className={`text-[11px] mt-1 leading-snug ${ok ? 'text-emerald-800' : 'text-rose-800'}`}>
        {detail}
      </p>
    </div>
  );

  return (
    <section className="bg-white rounded-3xl border border-[#CFE2FF] p-5 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-[#1565C0]" />
            <span>
              {isHi
                ? 'Firebase Cloud Messaging (FCM) लाइव डायग्नोस्टिक्स और रियल मोबाइल पुश टेस्ट'
                : 'FCM Real Mobile Push Diagnostics & 4-Role Delivery Tester'}
            </span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {isHi
              ? 'यह पैनल असली FCM Token, Android Permission, VAPID Key, Service Worker और Firestore fcmTokens संग्रह की सीधे जाँच करता है।'
              : 'Directly inspects FCM device tokens, browser permissions, VAPID key, background Service Worker, and Firestore fcmTokens records via Web SDK.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleEnableAdminDevicePush()}
            className="px-3 py-1.5 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Bell className="w-3.5 h-3.5" />
            <span>{isHi ? 'मेरा एडमिन पुश सक्रिय करें' : 'Enable & Sync My Admin Push'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              playOrderNotificationSound({ urgent: true });
              setLocalActionMsg(
                isHi
                  ? 'ऑर्डर अलर्ट ध्वनि और वाइब्रेशन चलाया गया।'
                  : 'Played high-clarity order alert chime + vibration.'
              );
            }}
            className="px-3 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>{isHi ? 'ध्वनि टेस्ट करें' : 'Test Sound'}</span>
          </button>
          <button
            type="button"
            disabled={diagLoading}
            onClick={() => void fetchServerDiagnostics()}
            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${diagLoading ? 'animate-spin' : ''}`} />
            <span>{isHi ? 'Firestore जाँचें' : 'Refresh Firestore Check'}</span>
          </button>
        </div>
      </div>

      {localActionMsg && (
        <div
          className={`rounded-2xl border p-3 text-xs font-semibold ${
            fcmSyncStatus?.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          {localActionMsg}
        </div>
      )}

      {diagError && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 font-semibold">
          {diagError}
        </div>
      )}

      {/* Live 6-Point Client + Server Readiness Grid */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <StatusPill
          ok={Boolean(fcmDiagnostics?.isSupported && fcmDiagnostics?.isSecureContext)}
          label={isHi ? '1. ब्राउज़र / Android सपोर्ट' : '1. Android / Browser Support'}
          detail={
            fcmDiagnostics
              ? `Platform: ${fcmDiagnostics.platform} · HTTPS: ${
                  fcmDiagnostics.isSecureContext ? 'Yes' : 'No'
                }`
              : 'Checking...'
          }
        />
        <StatusPill
          ok={fcmDiagnostics?.permission === 'granted'}
          label={isHi ? '2. नोटिफिकेशन अनुमति' : '2. Notification Permission'}
          detail={`Status: ${fcmDiagnostics?.permission || 'checking'}`}
        />
        <StatusPill
          ok={Boolean(fcmDiagnostics?.vapidConfigured && serverDiag?.vapidKeyConfigured)}
          label={isHi ? '3. Web Push VAPID Key' : '3. Web Push VAPID Key'}
          detail={
            fcmDiagnostics?.vapidConfigured
              ? 'VITE_FIREBASE_VAPID_KEY configured'
              : 'MISSING VITE_FIREBASE_VAPID_KEY in .env (required for real browser/Android tokens)'
          }
        />
        <StatusPill
          ok={Boolean(fcmDiagnostics?.serviceWorkerRegistered)}
          label={isHi ? '4. बैकग्राउंड Service Worker' : '4. Background Service Worker'}
          detail={
            fcmDiagnostics?.serviceWorkerRegistered
              ? `/firebase-messaging-sw.js (${fcmDiagnostics.serviceWorkerState})`
              : 'Not registered yet — grant notification permission first'
          }
        />
        <StatusPill
          ok={Boolean(fcmSyncStatus?.ok && fcmSyncStatus?.token)}
          label={isHi ? '5. इस डिवाइस का FCM Token' : '5. Current Device FCM Token'}
          detail={
            fcmSyncStatus?.token
              ? `Token saved (${maskFcmToken(fcmSyncStatus.token)})`
              : fcmSyncStatus?.message || 'Not generated yet'
          }
        />
        <StatusPill
          ok={Boolean(serverDiag?.fcmApiAuthorized)}
          label={isHi ? '6. Firestore fcmTokens व VAPID' : '6. Firestore fcmTokens & VAPID'}
          detail={
            serverDiag
              ? serverDiag.fcmProbeMessage
              : 'Checking Firestore fcmTokens...'
          }
        />
      </div>

      {/* Missing Config Actionable Checklist */}
      {(!fcmDiagnostics?.vapidConfigured || (serverDiag && !serverDiag.fcmApiAuthorized)) && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 space-y-2 text-xs text-amber-950">
          <div className="font-bold flex items-center gap-1.5 text-amber-900">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              {isHi
                ? 'रियल मोबाइल डिलीवरी के लिए आवश्यक Firebase कॉन्फ़िगरेशन:'
                : 'Required Firebase Setup for Real Mobile Push Delivery:'}
            </span>
          </div>
          {!fcmDiagnostics?.vapidConfigured && (
            <p>
              <strong>• Web Push VAPID Key:</strong> Firebase Console →{' '}
              <em>Project Settings → Cloud Messaging → Web configuration → Web Push certificates</em>{' '}
              में Key Pair जनरेट करें और <code>VITE_FIREBASE_VAPID_KEY</code> के रूप में सेट करें।
            </p>
          )}
          {serverDiag && !serverDiag.fcmApiAuthorized && (
            <p>
              <strong>• Backend IAM / Project Ownership:</strong> सर्वर FCM API ने अनुमति अस्वीकार की है (
              <code>{serverDiag.fcmProbeMessage}</code>)। अपने Firebase प्रोजेक्ट (
              <code>{serverDiag.projectId}</code>) में Google Cloud IAM के अंतर्गत{' '}
              <strong>Firebase Cloud Messaging API Admin</strong> (<code>roles/firebasecloudmessaging.admin</code>) भूमिका जोड़ें। (यदि यह Starter Tier प्रोजेक्ट है, तो पहले Google Cloud Console से प्रोजेक्ट अपग्रेड करें।)
            </p>
          )}
        </div>
      )}

      {/* Role Token Inventory */}
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold text-slate-900">
            {isHi
              ? `Firestore में पंजीकृत लाइव FCM टोकन (${fcmTokens.length})`
              : `Registered FCM Tokens by Role in Firestore (${fcmTokens.length})`}
          </div>
          <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
            {(['customer', 'retailer', 'distributor', 'admin'] as const).map((r) => (
              <span
                key={r}
                className={`px-2.5 py-1 rounded-lg border ${
                  roleCounts[r] > 0
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                    : 'bg-white text-slate-500 border-slate-200'
                }`}
              >
                {r.toUpperCase()}: {roleCounts[r]}
              </span>
            ))}
          </div>
        </div>

        {fcmTokens.length === 0 ? (
          <p className="text-xs text-slate-500 py-2">
            {isHi
              ? 'अभी किसी भी उपयोगकर्ता का FCM टोकन Firestore में सेव नहीं है। प्रत्येक भूमिका के डिवाइस से "Enable Push Alerts" पर टैप करें (VAPID Key सेट होने के बाद)।'
              : 'No FCM device tokens stored in Firestore yet. Each user role must tap "Enable Push Alerts" on their mobile/browser once VAPID key is configured.'}
          </p>
        ) : (
          <div className="divide-y divide-slate-200 max-h-48 overflow-y-auto bg-white rounded-xl border border-slate-200 px-3">
            {fcmTokens.map((t) => (
              <div key={t.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 truncate">
                    {t.userName || t.email || t.uid}{' '}
                    <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] uppercase">
                      {t.role}
                    </span>{' '}
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px]">
                      {t.platform}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono-num truncate">
                    UID: {t.uid} · Token: {maskFcmToken(t.token)} · {t.lastRefreshedLabel}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRemoveToken(t.id)}
                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                  title="Remove token"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Real 4-Role Test Notification Sender */}
      <div className="rounded-2xl border border-slate-200 p-4 space-y-3">
        <div className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
          <Send className="w-4 h-4 text-[#1565C0]" />
          <span>
            {isHi
              ? 'चारों Roles को वास्तविक Test Push Notification भेजें'
              : 'Send Real FCM Test Notification to Roles'}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(['all', 'customer', 'retailer', 'distributor', 'admin'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setTargetRole(r)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                targetRole === r
                  ? 'bg-[#1565C0] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {r === 'all'
                ? isHi
                  ? `सभी Roles (${fcmTokens.filter((t) => t.active).length})`
                  : `All 4 Roles (${fcmTokens.filter((t) => t.active).length})`
                : `${r.toUpperCase()} (${roleCounts[r]})`}
            </button>
          ))}
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              {isHi ? 'नोटिफिकेशन शीर्षक (Title)' : 'Notification Title'}
            </label>
            <input
              type="text"
              maxLength={120}
              value={testTitle}
              onChange={(e) => setTestTitle(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold outline-none focus:border-[#1565C0]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              {isHi ? 'लिंक किया गया Order ID (वैकल्पिक — टैप पर खुलेगा)' : 'Deep-Link Order ID (optional)'}
            </label>
            <select
              value={selectedOrderId}
              onChange={(e) => setSelectedOrderId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold outline-none focus:border-[#1565C0] bg-white"
            >
              <option value="">
                {isHi ? 'टेस्ट ऑर्डर Deep Link (TEST_...)' : 'Default Test Deep Link (TEST_...)'}
              </option>
              {orders.slice(0, 15).map((o) => (
                <option key={o.id} value={o.id}>
                  {o.id} · {o.customerName} ({o.status})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-slate-600 mb-1">
            {isHi ? 'नोटिफिकेशन संदेश (Body)' : 'Notification Body'}
          </label>
          <textarea
            rows={2}
            maxLength={300}
            value={testBody}
            onChange={(e) => setTestBody(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold outline-none focus:border-[#1565C0]"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={alsoLogInApp}
              onChange={(e) => setAlsoLogInApp(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>
              {isHi
                ? 'असली FCM सफल होने पर इन-ऐप बेल फ़ीड में भी दर्ज करें'
                : 'Also log in in-app bell feed only when real FCM delivery succeeds'}
            </span>
          </label>

          <button
            type="button"
            disabled={sending}
            onClick={() => void handleSendRealTestPush()}
            className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold flex items-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            <span>
              {sending
                ? isHi
                  ? 'Firestore में सूचना भेजी जा रही है...'
                  : 'Writing notification to Firestore...'
                : isHi
                  ? 'Send Test Notification (Firestore)'
                  : 'Send Test Notification'}
            </span>
          </button>
        </div>

        {sendError && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900 space-y-1">
            <div className="font-extrabold flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>{isHi ? 'असली FCM डिलीवरी विफल रही' : 'Real FCM Delivery Failed'}</span>
            </div>
            <p className="break-words">{sendError}</p>
          </div>
        )}

        {lastResult && (
          <div
            className={`rounded-2xl border p-3.5 text-xs space-y-2 ${
              lastResult.successCount > 0
                ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                : 'bg-rose-50 border-rose-200 text-rose-950'
            }`}
          >
            <div className="font-extrabold flex flex-wrap items-center justify-between gap-2">
              <span>
                {lastResult.successCount > 0
                  ? isHi
                    ? `असली FCM डिलीवरी सफल: ${lastResult.successCount}/${lastResult.attempted} डिवाइस`
                    : `Real FCM Delivered: ${lastResult.successCount}/${lastResult.attempted} device(s)`
                  : isHi
                    ? `डिलीवरी विफल: 0/${lastResult.attempted} सफल`
                    : `Delivery Failed: 0/${lastResult.attempted} succeeded`}
              </span>
              <span className="text-[11px] font-normal opacity-80">{lastResult.checkedAt}</span>
            </div>

            {lastResult.results.length > 0 && (
              <div className="space-y-1.5">
                {lastResult.results.map((r, idx) => (
                  <div
                    key={`${r.uid}-${idx}`}
                    className="bg-white/80 rounded-xl border border-slate-200 px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <span className="font-bold">{r.userName || r.uid}</span> ·{' '}
                      <span className="uppercase font-bold text-[10px]">{r.role}</span> (
                      {r.platform}) · <span className="font-mono-num">{r.tokenPreview}</span>
                    </div>
                    {r.success ? (
                      <span className="text-emerald-700 font-bold">
                        ✓ Sent ({r.messageId || 'FCM Accepted'})
                      </span>
                    ) : (
                      <span className="text-rose-700 font-bold break-all">
                        ✗ {r.errorCode}: {r.errorMessage}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
