import React, { useEffect, useId, useRef, useState } from 'react';
import {
  ConfirmationResult,
  RecaptchaVerifier,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
} from 'firebase/auth';
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  Loader2,
  Phone,
  ShieldCheck,
  Store,
  User,
} from 'lucide-react';
import { getActiveLanguage, translateByKey, useLanguage } from '../i18n';
import {
  IS_PHONE_AUTH_TEST_MODE,
  auth,
  googleProvider,
} from '../lib/firebase';
import { UserRole } from '../types/opm';
import { ConstructionSkylineHero, OPM_LOGO_SRC } from './Illustrations';
import { LanguageQuickToggle } from './LanguageSelectorView';
import marketplaceHeroAvif from '../assets/images/marketplace_hero_banner.avif';
import marketplaceHeroWebp from '../assets/images/marketplace_hero_banner.webp';
import marketplaceHeroJpg from '../assets/images/marketplace_hero_banner_opt.jpg';

function toE164IndianPhone(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.startsWith('+')) {
    const digits = trimmed.replace(/\D/g, '');
    return digits.length >= 10 && digits.length <= 15 ? `+${digits}` : null;
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  if (digits.length >= 10 && digits.length <= 15) return `+${digits}`;
  return null;
}

function extractFirebaseErrorDetails(err: unknown): { code: string; message: string } {
  const tryParseFirestoreJson = (text: string): string => {
    const trimmed = text.trim();
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      try {
        const parsed = JSON.parse(trimmed) as { error?: string; operationType?: string; path?: string };
        if (parsed?.error) {
          return `${parsed.error}${parsed.path ? ` (${parsed.operationType || 'db'} ${parsed.path})` : ''}`;
        }
      } catch {
        // Not JSON
      }
    }
    return text;
  };

  if (err && typeof err === 'object') {
    const rec = err as { code?: unknown; message?: unknown };
    const rawMsg = tryParseFirestoreJson(typeof rec.message === 'string' ? rec.message : String(err));
    const propCode = typeof rec.code === 'string' ? rec.code.trim() : '';
    const codeMatch = rawMsg.match(/auth\/[a-z0-9-]+/i);
    const code = propCode || (codeMatch ? codeMatch[0] : 'auth/unknown');
    return { code, message: rawMsg };
  }
  const str = tryParseFirestoreJson(String(err ?? 'Unknown authentication error'));
  const codeMatch = str.match(/auth\/[a-z0-9-]+/i);
  return { code: codeMatch ? codeMatch[0] : 'auth/unknown', message: str };
}

function assertFirebaseAuthReady(): string {
  const projectId = auth?.app?.options?.projectId;
  const authDomain = auth?.app?.options?.authDomain;
  if (!auth || !projectId || !authDomain) {
    throw new Error(
      `[auth/not-configured] Firebase Auth is not initialized (projectId=${String(projectId)}).`
    );
  }
  return projectId;
}

export function formatFirebaseAuthError(err: unknown): string {
  const { code, message } = extractFirebaseErrorDetails(err);
  const projectId = auth?.app?.options?.projectId || 'unknown';
  const host = typeof window !== 'undefined' ? window.location.hostname : 'unknown';
  const isHi = getActiveLanguage() === 'hi';
  const lowerMsg = message.toLowerCase();

  if (lowerMsg.includes('already been rendered')) {
    return isHi
      ? `[${code}] सुरक्षा सत्यापन (reCAPTCHA) रीसेट हो रहा है। कृपया "OTP भेजें" पर दोबारा टैप करें।`
      : `[${code}] Security verification (reCAPTCHA) reset cleanly. Please tap "Send OTP" again.`;
  }
  if (lowerMsg.includes('sms unable to be sent until this region enabled')) {
    return isHi
      ? `[${code}] Firebase प्रोजेक्ट (${projectId}) में भारत (+91) SMS क्षेत्र सक्षम नहीं है। Firebase Console -> Authentication -> Settings -> SMS region policy में India (+91) चालू करें।`
      : `[${code}] SMS is not enabled for India (+91) on Firebase project (${projectId}). Enable India (+91) under Authentication -> Settings -> SMS region policy.`;
  }
  if (code === 'auth/operation-not-allowed') {
    return isHi
      ? `[${code}] Firebase Console (${projectId}) में Phone / Sign-in प्रदाता सक्षम नहीं है। Authentication -> Sign-in method में Phone चालू करें।`
      : `[${code}] Phone or selected Sign-in provider is not enabled in Firebase Console (${projectId}) -> Authentication -> Sign-in method.`;
  }
  if (code === 'auth/billing-not-enabled') {
    return isHi
      ? `[${code}] लाइव SMS OTP भेजने के लिए Firebase प्रोजेक्ट (${projectId}) पर Blaze बिलिंग सक्षम होना आवश्यक है।`
      : `[${code}] Live SMS OTP requires Firebase Blaze billing enabled on project (${projectId}).`;
  }
  if (code === 'auth/invalid-phone-number' || code === 'auth/missing-phone-number') {
    return `[${code}] ${translateByKey('auth.invalidPhone')}`;
  }
  if (code === 'auth/quota-exceeded') {
    return `[${code}] ${translateByKey('auth.errTooManyRequests')}`;
  }
  if (code === 'auth/invalid-app-credential' || code === 'auth/missing-app-credential') {
    return isHi
      ? `[${code}] ऐप सत्यापन विफल रहा। सुनिश्चित करें कि डोमेन "${host}" Firebase Authorized Domains में जुड़ा है और पुनः प्रयास करें।`
      : `[${code}] App credential verification failed. Verify domain "${host}" is listed in Firebase Authorized Domains (${projectId}) and retry.`;
  }
  if (code === 'auth/captcha-check-failed') {
    return isHi
      ? `[${code}] सुरक्षा जाँच (reCAPTCHA) समय समाप्त या विफल हुई। कृपया दोबारा "OTP भेजें" दबाएँ।`
      : `[${code}] Security challenge (reCAPTCHA) expired or failed. Please tap "Send OTP" again.`;
  }
  if (code === 'auth/network-request-failed') {
    return `[${code}] ${translateByKey('auth.errNetwork')}`;
  }
  if (code === 'auth/code-expired' || code === 'auth/session-expired') {
    return `[${code}] ${translateByKey('auth.errInvalidCode')}`;
  }
  if (code === 'auth/email-already-in-use') {
    return `[${code}] ${translateByKey('auth.errEmailInUse')}`;
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return `[${code}] ${translateByKey('auth.errInvalidCredential')}`;
  }
  if (code === 'auth/weak-password') {
    return `[${code}] ${translateByKey('auth.errWeakPassword')}`;
  }
  if (code === 'auth/unauthorized-domain') {
    const host =
      typeof window !== 'undefined' && window.location?.hostname
        ? window.location.hostname
        : 'current-domain';
    return `[${code}] ${translateByKey('auth.errUnauthorizedDomain')} (${host} → Firebase: ${projectId})`;
  }
  if (code === 'auth/too-many-requests') {
    return `[${code}] ${translateByKey('auth.errTooManyRequests')}`;
  }
  if (code === 'auth/invalid-verification-code') {
    return `[${code}] ${translateByKey('auth.errInvalidCode')}`;
  }
  if (code === 'auth/popup-closed-by-user') {
    return `[${code}] ${translateByKey('auth.errPopupClosed')}`;
  }
  if (code === 'auth/popup-blocked' || code === 'auth/cancelled-popup-request') {
    return `[${code}] ${translateByKey('auth.errPopupBlocked')}`;
  }
  return code === 'auth/unknown' ? message : `[${code}] ${message}`;
}

interface RealPhoneOtpWidgetProps {
  phone: string;
  onChangePhone: (val: string) => void;
  onVerified: (verifiedPhone: string) => Promise<void> | void;
  verifiedLabel?: string;
  accentColor?: 'indigo' | 'blue';
}

export const RealPhoneOtpWidget: React.FC<RealPhoneOtpWidgetProps> = ({
  phone,
  onChangePhone,
  onVerified,
  verifiedLabel,
  accentColor = 'blue',
}) => {
  const { language, t } = useLanguage();
  const isHi = language === 'hi';
  const reactId = useId().replace(/[^a-zA-Z0-9]/g, '');
  const recaptchaBaseId = `recaptcha-container-${reactId}`;

  const recaptchaWrapperRef = useRef<HTMLDivElement | null>(null);
  const verifierRef = useRef<RecaptchaVerifier | null>(null);
  const confirmationRef = useRef<ConfirmationResult | null>(null);
  const slotCounterRef = useRef(0);
  const sendLockRef = useRef(false);
  const verifyLockRef = useRef(false);
  const mountedRef = useRef(true);

  const [otpSent, setOtpSent] = useState(false);
  const [otpInput, setOtpInput] = useState('');
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verified, setVerified] = useState(Boolean(verifiedLabel));
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (verifiedLabel) {
      setVerified(true);
    }
  }, [verifiedLabel]);

  const clearRecaptchaVerifier = () => {
    if (verifierRef.current) {
      try {
        verifierRef.current.clear();
      } catch {
        // Ignore if verifier was already cleared or destroyed
      }
      verifierRef.current = null;
    }
    if (recaptchaWrapperRef.current) {
      recaptchaWrapperRef.current.replaceChildren();
    }
  };

  const getOrCreateRecaptchaVerifier = (): RecaptchaVerifier => {
    try {
      if (auth?.settings) {
        auth.settings.appVerificationDisabledForTesting = IS_PHONE_AUTH_TEST_MODE;
      }
    } catch {
      // Ignore if Auth settings are read-only in this runtime
    }

    if (verifierRef.current) {
      return verifierRef.current;
    }
    const wrapper = recaptchaWrapperRef.current;
    if (!wrapper) {
      throw new Error(t('auth.errGeneric'));
    }

    wrapper.replaceChildren();
    const hostElement = document.createElement('div');
    slotCounterRef.current += 1;
    hostElement.id = `${recaptchaBaseId}-slot-${slotCounterRef.current}`;
    wrapper.appendChild(hostElement);

    const verifier = new RecaptchaVerifier(auth, hostElement, {
      size: 'invisible',
      'expired-callback': () => {
        clearRecaptchaVerifier();
        if (mountedRef.current) {
          setErrorMsg(t('auth.errGeneric'));
        }
      },
      'error-callback': () => {
        clearRecaptchaVerifier();
        if (mountedRef.current) {
          setErrorMsg(t('auth.errGeneric'));
        }
      },
    });

    verifierRef.current = verifier;
    return verifier;
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearRecaptchaVerifier();
    };
  }, []);

  const handleSendOtp = async () => {
    if (sendLockRef.current || sending) return;

    const e164 = toE164IndianPhone(phone);
    if (!e164) {
      setErrorMsg(t('auth.invalidPhone'));
      return;
    }

    sendLockRef.current = true;
    setErrorMsg('');
    setSending(true);
    try {
      assertFirebaseAuthReady();
      if (otpSent) {
        clearRecaptchaVerifier();
      }
      const verifier = getOrCreateRecaptchaVerifier();
      const result = await signInWithPhoneNumber(auth, e164, verifier);
      if (!mountedRef.current) return;
      confirmationRef.current = result;
      setOtpSent(true);
      setVerified(false);
    } catch (err) {
      clearRecaptchaVerifier();
      if (mountedRef.current) {
        setErrorMsg(formatFirebaseAuthError(err));
      }
    } finally {
      sendLockRef.current = false;
      if (mountedRef.current) {
        setSending(false);
      }
    }
  };

  const handleVerifyOtp = async () => {
    if (verifyLockRef.current || verifying) return;
    if (!confirmationRef.current) {
      setErrorMsg(t('auth.pleaseVerifyFirst'));
      return;
    }
    if (otpInput.trim().length < 6) {
      setErrorMsg(t('auth.invalidOtp'));
      return;
    }

    verifyLockRef.current = true;
    setErrorMsg('');
    setVerifying(true);
    try {
      const cred = await confirmationRef.current.confirm(otpInput.trim());
      await cred.user.getIdToken(true);
      const confirmedPhone = cred.user.phoneNumber || toE164IndianPhone(phone) || phone;
      if (mountedRef.current) {
        setVerified(true);
      }
      await onVerified(confirmedPhone);
    } catch (err) {
      if (mountedRef.current) {
        setErrorMsg(formatFirebaseAuthError(err));
      }
    } finally {
      verifyLockRef.current = false;
      if (mountedRef.current) {
        setVerifying(false);
      }
    }
  };

  const btnBg =
    accentColor === 'blue'
      ? 'bg-[#1565C0] hover:bg-[#0D47A1]'
      : 'bg-[#1565C0] hover:bg-[#0D47A1]';

  return (
    <div className="space-y-2">
      <div ref={recaptchaWrapperRef} id={recaptchaBaseId} aria-hidden="true" />
      <label className="block">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="text-[11px] font-bold text-slate-700">
            {t('auth.mobileLabel')} *
          </span>
          {IS_PHONE_AUTH_TEST_MODE && (
            <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-extrabold uppercase tracking-wide">
              {isHi ? 'फ़ोन ओटीपी परीक्षण मोड' : 'PHONE AUTH TEST MODE'}
            </span>
          )}
        </div>
        {IS_PHONE_AUTH_TEST_MODE && (
          <p className="mt-0.5 text-[10px] font-medium text-amber-800">
            {isHi ? 'केवल परीक्षण मोबाइल नंबर समर्थित हैं' : 'Test phone numbers only'}
          </p>
        )}
        <div className="mt-1 flex items-center gap-1.5">
          <div className="flex-1 flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-white focus-within:border-[#1565C0]">
            <Phone className="w-4 h-4 text-[#1565C0] shrink-0" />
            <input
              type="tel"
              maxLength={16}
              disabled={sending}
              placeholder={t('auth.mobilePlaceholder')}
              value={phone}
              onChange={(e) => {
                onChangePhone(e.target.value);
                setOtpSent(false);
                setVerified(false);
                setOtpInput('');
                setErrorMsg('');
              }}
              className="w-full bg-transparent text-xs sm:text-sm font-semibold text-slate-900 outline-none tabular-nums disabled:opacity-60"
            />
          </div>
          <button
            type="button"
            disabled={sending}
            onClick={() => void handleSendOtp()}
            className={`px-3.5 py-2.5 rounded-xl text-white text-xs font-bold shrink-0 cursor-pointer disabled:opacity-60 flex items-center gap-1 ${
              verified ? 'bg-emerald-600' : btnBg
            }`}
          >
            {sending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{sending ? t('auth.sendingOtp') : verified ? t('common.verified') : otpSent ? t('auth.resendOtp') : t('auth.sendOtp')}</span>
          </button>
        </div>
      </label>

      {otpSent && !verified && (
        <div className="p-3 rounded-xl bg-white border border-[#CFE2FF] space-y-2">
          <p className="text-[11px] font-bold text-emerald-700">
            {t('auth.otpSentToast', { phone: toE164IndianPhone(phone) || phone })}
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              placeholder={t('auth.otpPlaceholder')}
              value={otpInput}
              onChange={(e) => {
                setOtpInput(e.target.value);
                setErrorMsg('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleVerifyOtp();
                }
              }}
              className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 text-sm font-bold tracking-widest tabular-nums outline-none focus:border-[#1565C0]"
            />
            <button
              type="button"
              disabled={verifying}
              onClick={() => void handleVerifyOtp()}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shrink-0 cursor-pointer disabled:opacity-60 flex items-center gap-1"
            >
              {verifying && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{verifying ? t('auth.verifyingOtp') : t('auth.verifyOtp')}</span>
            </button>
          </div>
        </div>
      )}

      {verified && (
        <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{t('common.verified')} ({verifiedLabel || phone})</span>
        </div>
      )}

      {errorMsg && (
        <p className="text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-3 py-2 rounded-xl leading-relaxed">
          {errorMsg}
        </p>
      )}
    </div>
  );
};

interface EmailPasswordWidgetProps {
  onSuccess: (email: string) => Promise<void> | void;
  defaultEmail?: string;
}

export const EmailPasswordWidget: React.FC<EmailPasswordWidgetProps> = ({ onSuccess, defaultEmail = '' }) => {
  const { language, t } = useLanguage();
  const isHi = language === 'hi';
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState(defaultEmail);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [pendingVerify, setPendingVerify] = useState(false);
  const [msg, setMsg] = useState('');
  const [isError, setIsError] = useState(false);

  const handleSubmit = async () => {
    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@') || password.length < 6) {
      setIsError(true);
      setMsg(t('auth.errWeakPassword'));
      return;
    }
    setMsg('');
    setIsError(false);
    setBusy(true);
    try {
      assertFirebaseAuthReady();
      if (mode === 'signup') {
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        try {
          await sendEmailVerification(cred.user);
        } catch {
          // Account created even if verification email rate-limit triggers
        }
        setPendingVerify(true);
        setIsError(false);
        setMsg(
          isHi
            ? 'आपके ईमेल पर सत्यापन लिंक भेजा गया है। लिंक पर क्लिक करें, फिर "मैंने सत्यापित किया · ताज़ा करें" दबाएँ।'
            : 'Verification link sent to your email. Click the link, then tap "I Verified · Refresh".'
        );
      } else {
        const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
        if (!cred.user.emailVerified) {
          try {
            await sendEmailVerification(cred.user);
          } catch {
            // Avoid failing when verification email was recently sent
          }
          setPendingVerify(true);
          setIsError(false);
          setMsg(
            isHi
              ? 'ईमेल अभी सत्यापित नहीं है। कृपया इनबॉक्स या स्पैम में सत्यापन लिंक खोलें, फिर "मैंने सत्यापित किया · ताज़ा करें" दबाएँ।'
              : 'Email not verified yet. Open the verification email in your inbox or spam folder, then tap "I Verified · Refresh".'
          );
          return;
        }
        await cred.user.getIdToken(true);
        await onSuccess(cred.user.email || cleanEmail);
      }
    } catch (err) {
      setIsError(true);
      setMsg(formatFirebaseAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRefreshVerification = async () => {
    if (!auth.currentUser) return;
    setBusy(true);
    setMsg('');
    setIsError(false);
    try {
      await auth.currentUser.reload();
      if (auth.currentUser.emailVerified) {
        await auth.currentUser.getIdToken(true);
        setPendingVerify(false);
        await onSuccess(auth.currentUser.email || email.trim());
      } else {
        setIsError(false);
        setMsg(
          isHi
            ? 'सत्यापन अभी बाकी है। कृपया इनबॉक्स या स्पैम फ़ोल्डर में लिंक खोलकर पुष्टि करें।'
            : 'Still awaiting verification. Check your inbox or spam folder and click the verification link.'
        );
      }
    } catch (err) {
      setIsError(true);
      setMsg(formatFirebaseAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2 pt-2 border-t border-slate-200/70">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-bold text-slate-700">{t('auth.emailTab')}</span>
        <div className="flex gap-1 bg-white rounded-lg p-0.5 border border-slate-200">
          {(['signin', 'signup'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setMode(m);
                setPendingVerify(false);
                setMsg('');
                setIsError(false);
              }}
              className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer ${
                mode === m ? 'bg-[#1565C0] text-white' : 'text-slate-600'
              }`}
            >
              {m === 'signin' ? t('auth.signIn') : t('auth.createAccount')}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        <input
          type="email"
          placeholder={t('auth.emailPlaceholder')}
          value={email}
          disabled={busy}
          onChange={(e) => setEmail(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void handleSubmit();
            }
          }}
          className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold outline-none focus:border-[#1565C0] disabled:opacity-60"
        />
        <input
          type="password"
          placeholder={t('auth.passwordPlaceholder')}
          value={password}
          disabled={busy}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void handleSubmit();
            }
          }}
          className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold outline-none focus:border-[#1565C0] disabled:opacity-60"
        />
      </div>

      {!pendingVerify ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleSubmit()}
          className="w-full py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
        >
          {busy ? t('auth.signingIn') : mode === 'signin' ? t('auth.signIn') : t('auth.createAccount')}
        </button>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleRefreshVerification()}
            className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
          >
            {busy ? t('auth.checkingConnection') : isHi ? 'सत्यापित हो गया · ताज़ा करें' : 'I Verified · Refresh'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              if (!auth.currentUser) return;
              setBusy(true);
              try {
                await sendEmailVerification(auth.currentUser);
                setIsError(false);
                setMsg(
                  isHi
                    ? 'आपके इनबॉक्स में सत्यापन लिंक पुनः भेज दिया गया है।'
                    : 'Verification link re-sent to your inbox.'
                );
              } catch (err) {
                setIsError(true);
                setMsg(formatFirebaseAuthError(err));
              } finally {
                setBusy(false);
              }
            }}
            className="w-full py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold cursor-pointer disabled:opacity-60"
          >
            {isHi ? 'ईमेल पुनः भेजें' : 'Resend Email'}
          </button>
        </div>
      )}

      {msg && (
        <p
          className={`text-[11px] font-semibold px-2.5 py-1.5 rounded-xl border ${
            isError
              ? 'text-rose-700 bg-rose-50 border-rose-200'
              : 'text-amber-900 bg-amber-50 border-amber-200'
          }`}
        >
          {msg}
        </p>
      )}
    </div>
  );
};

interface WelcomeScreenProps {
  adminEmail?: string;
  currentAuthEmail?: string | null;
  currentAuthPhone?: string | null;
  currentAuthVerified?: boolean;
  hasPendingSharedLink?: boolean;
  connectionIssue?: string | null;
  connectionChecking?: boolean;
  onRetryConnection?: () => void;
  onAuthenticatedRole: (role: UserRole, verifiedPhone?: string) => Promise<void> | void;
  onSignOutSession?: () => Promise<void> | void;
  onGoCustomerRegister: () => void;
  onGoRetailerRegister: () => void;
  onGoDistributorRegister?: () => void;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  adminEmail = 'aadeshmourya65@gmail.com',
  currentAuthEmail,
  currentAuthPhone,
  currentAuthVerified = false,
  hasPendingSharedLink = false,
  connectionIssue = null,
  connectionChecking = false,
  onRetryConnection,
  onAuthenticatedRole,
  onSignOutSession,
  onGoCustomerRegister,
  onGoRetailerRegister,
  onGoDistributorRegister,
}) => {
  const { language, openLanguageSelector, t } = useLanguage();
  const isHi = language === 'hi';
  const [activePortal, setActivePortal] = useState<'select' | 'customer' | 'retailer' | 'distributor' | 'admin'>('select');
  const [logoImgFailed, setLogoImgFailed] = useState(false);
  const [bannerImgFailed, setBannerImgFailed] = useState(false);

  const [custPhone, setCustPhone] = useState('');
  const [retPhone, setRetPhone] = useState('');
  const [distPhone, setDistPhone] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  const openPortal = (nextPortal: 'select' | 'customer' | 'retailer' | 'distributor' | 'admin') => {
    setAuthError('');
    setActivePortal(nextPortal);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  const runRoleAuth = async (targetRole: 'customer' | 'retailer' | 'distributor' | 'admin', verifiedPhone?: string) => {
    setAuthError('');
    setAuthLoading(true);
    try {
      await onAuthenticatedRole(targetRole, verifiedPhone);
    } catch (err) {
      const msg = formatFirebaseAuthError(err);
      setAuthError(msg);
      throw err;
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGoogleSignIn = async (targetRole: 'customer' | 'retailer' | 'distributor' | 'admin') => {
    setAuthError('');
    setAuthLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
      await onAuthenticatedRole(targetRole);
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const hasVerifiedActiveSession = Boolean(
    currentAuthVerified && (currentAuthEmail || currentAuthPhone)
  );

  // Full-Screen Customer Login Page (Retailer Login form is completely hidden)
  if (activePortal === 'customer') {
    return (
      <div className="min-h-[100dvh] bg-gradient-to-b from-[#EAF3FF]/80 via-white to-white flex flex-col">
        <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-[#CFE2FF] px-3 sm:px-6 h-14 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => openPortal('select')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer transition-colors"
            aria-label={t('common.back')}
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t('common.back')}</span>
          </button>

          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-display font-extrabold text-sm sm:text-base text-[#1565C0] truncate">
              {t('brand.prefix')}
            </span>
            <span className="font-display font-extrabold text-sm sm:text-base text-[#F97316]">
              {t('brand.suffix')}
            </span>
          </div>

          <LanguageQuickToggle onOpenModal={openLanguageSelector} />
        </header>

        <main className="flex-1 w-full max-w-md mx-auto px-4 py-4 sm:py-6 flex flex-col justify-center">
          <div className="flex items-center gap-3 mb-3.5">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#1565C0] to-[#1E88E5] text-white flex items-center justify-center shadow-md shadow-[#1565C0]/20 shrink-0">
              <User className="w-5 h-5 stroke-[2.2]" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display font-extrabold text-xl sm:text-2xl text-slate-900 leading-tight">
                {t('welcome.customerLogin')}
              </h1>
              <p className="text-xs text-slate-600 font-medium leading-snug mt-0.5">
                {t('welcome.loginPromptCustomer')}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {hasVerifiedActiveSession && (
              <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-emerald-900 truncate">
                    {t('welcome.alreadySignedIn', { name: currentAuthEmail || currentAuthPhone || '' })}
                  </span>
                  {onSignOutSession && (
                    <button
                      type="button"
                      onClick={() => void onSignOutSession()}
                      className="text-[11px] font-bold text-rose-700 hover:underline shrink-0 cursor-pointer"
                    >
                      {t('welcome.switchAccount')}
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => void runRoleAuth('customer', currentAuthPhone || undefined)}
                  className="w-full min-h-[42px] py-2 px-3 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-xs cursor-pointer disabled:opacity-60"
                >
                  {t('welcome.continueDashboard')} ({t('nav.customer')})
                </button>
              </div>
            )}

            {authError && (
              <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                {authError}
              </div>
            )}

            <div className="p-4 rounded-3xl bg-[#EAF3FF]/90 border border-[#CFE2FF] space-y-3 shadow-sm">
              <RealPhoneOtpWidget
                phone={custPhone}
                onChangePhone={setCustPhone}
                accentColor="blue"
                onVerified={(verifiedPhone) => runRoleAuth('customer', verifiedPhone)}
              />

              <EmailPasswordWidget
                onSuccess={() => runRoleAuth('customer')}
              />

              <div className="grid grid-cols-2 gap-2 pt-0.5">
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => void handleGoogleSignIn('customer')}
                  className="min-h-[44px] py-2 px-3 rounded-xl bg-white border border-[#CFE2FF] text-slate-800 hover:bg-[#DCEBFF] font-bold text-xs cursor-pointer disabled:opacity-60"
                >
                  {authLoading ? t('auth.signingIn') : t('auth.googleBtn')}
                </button>
                <button
                  type="button"
                  onClick={onGoCustomerRegister}
                  className="min-h-[44px] py-2 px-3 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-xs cursor-pointer"
                >
                  {t('nav.customerRegister')}
                </button>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // Full-Screen Retailer Login Page (Customer Login form is completely hidden)
  if (activePortal === 'retailer') {
    return (
      <div className="min-h-[100dvh] bg-gradient-to-b from-[#EAF3FF]/80 via-white to-white flex flex-col">
        <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-[#CFE2FF] px-3 sm:px-6 h-14 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => openPortal('select')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer transition-colors"
            aria-label={t('common.back')}
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t('common.back')}</span>
          </button>

          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-display font-extrabold text-sm sm:text-base text-[#1565C0] truncate">
              {t('brand.prefix')}
            </span>
            <span className="font-display font-extrabold text-sm sm:text-base text-[#F97316]">
              {t('brand.suffix')}
            </span>
          </div>

          <LanguageQuickToggle onOpenModal={openLanguageSelector} />
        </header>

        <main className="flex-1 w-full max-w-md mx-auto px-4 py-4 sm:py-6 flex flex-col justify-center">
          <div className="flex items-center gap-3 mb-3.5">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#1565C0] to-[#1E88E5] text-white flex items-center justify-center shadow-md shadow-[#1565C0]/20 shrink-0">
              <Store className="w-5 h-5 stroke-[2.2]" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display font-extrabold text-xl sm:text-2xl text-slate-900 leading-tight">
                {t('welcome.retailerLogin')}
              </h1>
              <p className="text-xs text-slate-600 font-medium leading-snug mt-0.5">
                {t('welcome.loginPromptRetailer')}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {hasVerifiedActiveSession && (
              <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-emerald-900 truncate">
                    {t('welcome.alreadySignedIn', { name: currentAuthEmail || currentAuthPhone || '' })}
                  </span>
                  {onSignOutSession && (
                    <button
                      type="button"
                      onClick={() => void onSignOutSession()}
                      className="text-[11px] font-bold text-rose-700 hover:underline shrink-0 cursor-pointer"
                    >
                      {t('welcome.switchAccount')}
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => void runRoleAuth('retailer', currentAuthPhone || undefined)}
                  className="w-full min-h-[42px] py-2 px-3 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-xs cursor-pointer disabled:opacity-60"
                >
                  {t('welcome.continueDashboard')} ({t('nav.retailer')})
                </button>
              </div>
            )}

            {authError && (
              <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                {authError}
              </div>
            )}

            <div className="p-4 rounded-3xl bg-[#EAF3FF]/90 border border-[#CFE2FF] space-y-3 shadow-sm">
              <RealPhoneOtpWidget
                phone={retPhone}
                onChangePhone={setRetPhone}
                accentColor="blue"
                onVerified={(verifiedPhone) => runRoleAuth('retailer', verifiedPhone)}
              />

              <EmailPasswordWidget
                onSuccess={() => runRoleAuth('retailer')}
              />

              <div className="grid grid-cols-2 gap-2 pt-0.5">
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => void handleGoogleSignIn('retailer')}
                  className="min-h-[44px] py-2 px-3 rounded-xl bg-white border border-[#CFE2FF] text-slate-800 hover:bg-[#DCEBFF] font-bold text-xs cursor-pointer disabled:opacity-60"
                >
                  {authLoading ? t('auth.signingIn') : t('auth.googleBtn')}
                </button>
                <button
                  type="button"
                  onClick={onGoRetailerRegister}
                  className="min-h-[44px] py-2 px-3 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-xs cursor-pointer"
                >
                  {t('nav.retailerRegister')}
                </button>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // Full-Screen Distributor Login Page (Wholesale District Supplier Portal)
  if (activePortal === 'distributor') {
    return (
      <div className="min-h-[100dvh] bg-gradient-to-b from-[#EAF3FF]/80 via-white to-white flex flex-col">
        <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-[#CFE2FF] px-3 sm:px-6 h-14 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => openPortal('select')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer transition-colors"
            aria-label={t('common.back')}
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t('common.back')}</span>
          </button>

          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-display font-extrabold text-sm sm:text-base text-[#1565C0] truncate">
              {t('brand.prefix')}
            </span>
            <span className="font-display font-extrabold text-sm sm:text-base text-[#F97316]">
              {t('brand.suffix')}
            </span>
          </div>

          <LanguageQuickToggle onOpenModal={openLanguageSelector} />
        </header>

        <main className="flex-1 w-full max-w-md mx-auto px-4 py-4 sm:py-6 flex flex-col justify-center">
          <div className="flex items-center gap-3 mb-3.5">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#1565C0] to-[#0D47A1] text-white flex items-center justify-center shadow-md shadow-[#1565C0]/20 shrink-0">
              <Building2 className="w-5 h-5 stroke-[2.2]" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display font-extrabold text-xl sm:text-2xl text-slate-900 leading-tight">
                {t('welcome.distributorLogin')}
              </h1>
              <p className="text-xs text-slate-600 font-medium leading-snug mt-0.5">
                {t('welcome.loginPromptDistributor')}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {hasVerifiedActiveSession && (
              <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-emerald-900 truncate">
                    {t('welcome.alreadySignedIn', { name: currentAuthEmail || currentAuthPhone || '' })}
                  </span>
                  {onSignOutSession && (
                    <button
                      type="button"
                      onClick={() => void onSignOutSession()}
                      className="text-[11px] font-bold text-rose-700 hover:underline shrink-0 cursor-pointer"
                    >
                      {t('welcome.switchAccount')}
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => void runRoleAuth('distributor', currentAuthPhone || undefined)}
                  className="w-full min-h-[42px] py-2 px-3 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-xs cursor-pointer disabled:opacity-60"
                >
                  {t('welcome.continueDashboard')} ({t('nav.distributor')})
                </button>
              </div>
            )}

            {authError && (
              <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                {authError}
              </div>
            )}

            <div className="p-4 rounded-3xl bg-[#EAF3FF]/90 border border-[#CFE2FF] space-y-3 shadow-sm">
              <RealPhoneOtpWidget
                phone={distPhone}
                onChangePhone={setDistPhone}
                accentColor="blue"
                onVerified={(verifiedPhone) => runRoleAuth('distributor', verifiedPhone)}
              />

              <EmailPasswordWidget
                onSuccess={() => runRoleAuth('distributor')}
              />

              <div className="grid grid-cols-2 gap-2 pt-0.5">
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => void handleGoogleSignIn('distributor')}
                  className="min-h-[44px] py-2 px-3 rounded-xl bg-white border border-[#CFE2FF] text-slate-800 hover:bg-[#DCEBFF] font-bold text-xs cursor-pointer disabled:opacity-60"
                >
                  {authLoading ? t('auth.signingIn') : t('auth.googleBtn')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (onGoDistributorRegister) onGoDistributorRegister();
                  }}
                  className="min-h-[44px] py-2 px-3 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-xs cursor-pointer"
                >
                  {t('nav.distributorRegister')}
                </button>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  if (activePortal === 'admin') {
    const isAdminSessionReady = Boolean(
      currentAuthVerified &&
        currentAuthEmail &&
        currentAuthEmail.toLowerCase() === adminEmail.toLowerCase()
    );
    return (
      <div className="min-h-[100dvh] bg-gradient-to-b from-slate-100 via-white to-white flex flex-col">
        <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200 px-3 sm:px-6 h-14 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => openPortal('select')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer transition-colors"
            aria-label={t('common.back')}
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t('common.back')}</span>
          </button>

          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-display font-extrabold text-sm sm:text-base text-[#1565C0] truncate">
              {t('brand.prefix')}
            </span>
            <span className="font-display font-extrabold text-sm sm:text-base text-[#F97316]">
              {t('brand.suffix')}
            </span>
          </div>

          <LanguageQuickToggle onOpenModal={openLanguageSelector} />
        </header>

        <main className="flex-1 w-full max-w-md mx-auto px-4 py-4 sm:py-6 flex flex-col justify-center">
          <div className="flex items-center gap-3 mb-3.5">
            <div className="w-11 h-11 rounded-2xl bg-slate-900 text-white flex items-center justify-center shadow-md shrink-0">
              <ShieldCheck className="w-5 h-5 stroke-[2.2]" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display font-extrabold text-xl sm:text-2xl text-slate-900 leading-tight">
                {t('nav.adminConsole')}
              </h1>
              <p className="text-xs text-slate-600 font-medium leading-snug mt-0.5">
                {isHi ? `प्रशासक खाता: ${adminEmail}` : `Verified Admin: ${adminEmail}`}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {isAdminSessionReady && (
              <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-emerald-900 truncate">
                    {isHi ? `सत्यापित प्रशासक: ${currentAuthEmail}` : `Verified Admin: ${currentAuthEmail}`}
                  </span>
                  {onSignOutSession && (
                    <button
                      type="button"
                      onClick={() => void onSignOutSession()}
                      className="text-[11px] font-bold text-rose-700 hover:underline shrink-0 cursor-pointer"
                    >
                      {t('welcome.switchAccount')}
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => void runRoleAuth('admin')}
                  className="w-full min-h-[42px] py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs cursor-pointer disabled:opacity-60"
                >
                  {isHi ? 'प्रशासक डैशबोर्ड खोलें' : 'Open Central Admin Dashboard'}
                </button>
              </div>
            )}

            {currentAuthEmail && currentAuthEmail.toLowerCase() !== adminEmail.toLowerCase() && (
              <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between gap-2">
                <span>
                  {isHi
                    ? `वर्तमान लॉगिन ${currentAuthEmail} है। प्रशासक के लिए ${adminEmail} आवश्यक है।`
                    : `Signed in as ${currentAuthEmail}. Admin requires ${adminEmail}.`}
                </span>
                {onSignOutSession && (
                  <button
                    type="button"
                    onClick={() => void onSignOutSession()}
                    className="text-[11px] font-bold text-rose-700 hover:underline shrink-0 cursor-pointer"
                  >
                    {t('nav.switchBtn')}
                  </button>
                )}
              </div>
            )}

            {authError && (
              <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                {authError}
              </div>
            )}

            <div className="p-4 rounded-3xl bg-slate-50 border border-slate-200 space-y-3 shadow-sm">
              <button
                type="button"
                disabled={authLoading}
                onClick={() => void handleGoogleSignIn('admin')}
                className="w-full min-h-[46px] py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {authLoading
                    ? t('auth.signingIn')
                    : isHi
                      ? `गूगल द्वारा प्रशासक लॉगिन (${adminEmail})`
                      : `Google Sign-In as Admin (${adminEmail})`}
                </span>
              </button>

              <EmailPasswordWidget
                defaultEmail={adminEmail}
                onSuccess={() => runRoleAuth('admin')}
              />
            </div>
          </div>
        </main>
      </div>
    );
  }

  // Main Login Selection Page
  return (
    <div className="min-h-[100dvh] bg-white flex flex-col justify-between relative pt-4 sm:pt-6">
      <div className="w-full max-w-3xl mx-auto px-4 sm:px-6 flex justify-end">
        <LanguageQuickToggle onOpenModal={openLanguageSelector} />
      </div>
      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-2 sm:py-4 flex flex-col items-center justify-center">
        {/* 1. OPM MART Logo */}
        <div className="flex justify-center">
          {!logoImgFailed ? (
            <img
              src={OPM_LOGO_SRC}
              alt={t('brand.fullName')}
              width={176}
              height={112}
              decoding="async"
              fetchPriority="high"
              referrerPolicy="no-referrer"
              onError={() => setLogoImgFailed(true)}
              className="w-28 h-18 sm:w-40 sm:h-24 object-contain select-none"
            />
          ) : (
            <div className="w-20 h-16 sm:w-24 sm:h-20 rounded-2xl bg-gradient-to-br from-[#0B3EC6] to-[#F97316] text-white font-display font-extrabold text-2xl sm:text-3xl flex items-center justify-center shadow-md">
              M
            </div>
          )}
        </div>

        {/* 2. OPM MART Wordmark */}
        <h1 className="mt-1 font-display font-extrabold tracking-tight leading-none text-3xl sm:text-5xl flex items-baseline select-none">
          <span className="text-[#0B3EC6]">{t('brand.prefix')}</span>
          <span className="text-[#F97316] ml-1.5">{t('brand.suffix')}</span>
        </h1>

        {/* 3. Build • Buy • Grow */}
        <p className="mt-1 text-xs sm:text-base font-bold tracking-wide text-[#0F1E5A] select-none">
          {t('brand.tagline')}
        </p>

        {/* 4. All India Real-Time Marketplace with side accent rays */}
        <div className="mt-2 sm:mt-3.5 flex items-center justify-center gap-2 sm:gap-4 max-w-full">
          <svg
            width="40"
            height="28"
            viewBox="0 0 40 28"
            fill="none"
            aria-hidden="true"
            className="w-7 h-5 sm:w-10 sm:h-7 shrink-0"
          >
            <path d="M38 22C28 11 16 5 5 2" stroke="#F97316" strokeWidth="4" strokeLinecap="round" />
            <path d="M36 25C24 17 13 13 2 11" stroke="#0B63F6" strokeWidth="4" strokeLinecap="round" />
            <path d="M34 27C23 23 13 21 4 21" stroke="#FBBF24" strokeWidth="3.5" strokeLinecap="round" />
          </svg>

          <h2 className="font-display font-extrabold text-lg sm:text-3xl md:text-[32px] text-[#0F1E5A] tracking-tight text-center leading-tight">
            {t('brand.taglineFull')}
          </h2>

          <svg
            width="40"
            height="28"
            viewBox="0 0 40 28"
            fill="none"
            aria-hidden="true"
            className="w-7 h-5 sm:w-10 sm:h-7 shrink-0 -scale-x-100"
          >
            <path d="M38 22C28 11 16 5 5 2" stroke="#F97316" strokeWidth="4" strokeLinecap="round" />
            <path d="M36 25C24 17 13 13 2 11" stroke="#0B63F6" strokeWidth="4" strokeLinecap="round" />
            <path d="M34 27C23 23 13 21 4 21" stroke="#FBBF24" strokeWidth="3.5" strokeLinecap="round" />
          </svg>
        </div>

        {/* 5. Shopping Marketplace Centerpiece Illustration (AVIF + WebP + Opt JPG) */}
        <div className="mt-3 sm:mt-4 w-full max-w-sm sm:max-w-xl rounded-3xl overflow-hidden shadow-lg shadow-blue-950/10 border border-sky-100 bg-sky-50">
          {!bannerImgFailed ? (
            <picture>
              <source srcSet={marketplaceHeroAvif} type="image/avif" />
              <source srcSet={marketplaceHeroWebp} type="image/webp" />
              <img
                src={marketplaceHeroJpg}
                alt={t('welcome.heroAlt')}
                width={900}
                height={502}
                decoding="async"
                fetchPriority="high"
                referrerPolicy="no-referrer"
                onError={() => setBannerImgFailed(true)}
                className="w-full aspect-[16/9] max-h-[185px] sm:max-h-[270px] object-cover block"
              />
            </picture>
          ) : (
            <div className="w-full aspect-[16/9] max-h-[185px] sm:max-h-[270px]">
              <ConstructionSkylineHero />
            </div>
          )}
        </div>

        {/* 6 & 7. Only Two Large Login Selection Buttons (No stacked login forms on selection page) */}
        <div className="mt-4 sm:mt-6 w-full max-w-md space-y-3 pb-2">
          {hasPendingSharedLink && (
            <div className="px-3.5 py-2.5 rounded-2xl bg-indigo-50 border border-indigo-200 text-xs text-[#1E3A8A] font-semibold">
              {isHi
                ? 'आपको OPM MART पर एक दुकान / उत्पाद लिंक मिला है। इसे देखने के लिए साइन इन करें — लॉगिन के बाद यह अपने आप खुल जाएगा।'
                : 'You opened a shared OPM MART shop/product link. Sign in below and it will open automatically.'}
            </div>
          )}
          {connectionIssue && (
            <div className="px-3.5 py-2.5 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold text-rose-800">{t('auth.connectionIssue')}</p>
                <p className="text-[11px] text-rose-700 leading-snug">{connectionIssue}</p>
              </div>
              {onRetryConnection && (
                <button
                  type="button"
                  disabled={connectionChecking}
                  onClick={onRetryConnection}
                  className="px-3 py-1.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold shrink-0 cursor-pointer disabled:opacity-60"
                >
                  {connectionChecking ? t('auth.checkingConnection') : t('common.retry')}
                </button>
              )}
            </div>
          )}

          {hasVerifiedActiveSession && (
            <div className="px-3.5 py-2.5 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-emerald-900 truncate">
                {t('welcome.alreadySignedIn', { name: currentAuthEmail || currentAuthPhone || '' })}
              </span>
              {onSignOutSession && (
                <button
                  type="button"
                  onClick={() => void onSignOutSession()}
                  className="text-[11px] font-bold text-rose-700 hover:underline shrink-0 cursor-pointer"
                >
                  {t('welcome.switchAccount')}
                </button>
              )}
            </div>
          )}

          {/* Customer Login Button -> Opens Full-Screen Customer Login Page */}
          <button
            type="button"
            onClick={() => openPortal('customer')}
            className="w-full min-h-[54px] sm:min-h-[58px] rounded-full bg-gradient-to-r from-[#0D47A1] via-[#1565C0] to-[#1E88E5] hover:from-[#0B3C8A] hover:to-[#1565C0] text-white font-display font-bold text-base sm:text-lg flex items-center justify-center gap-3 shadow-lg shadow-[#1565C0]/25 active:scale-[0.98] transition-all cursor-pointer"
          >
            <User className="w-5 h-5 stroke-[2.2]" />
            <span className="whitespace-nowrap">{t('welcome.customerLogin')}</span>
          </button>

          {/* Retailer Login Button -> Opens Full-Screen Retailer Login Page */}
          <button
            type="button"
            onClick={() => openPortal('retailer')}
            className="w-full min-h-[54px] sm:min-h-[58px] rounded-full bg-gradient-to-r from-[#1565C0] via-[#1976D2] to-[#1E88E5] hover:from-[#0D47A1] hover:to-[#1565C0] text-white font-display font-bold text-base sm:text-lg flex items-center justify-center gap-3 shadow-lg shadow-[#1565C0]/25 active:scale-[0.98] transition-all cursor-pointer"
          >
            <Store className="w-5 h-5 stroke-[2.2]" />
            <span className="whitespace-nowrap">{t('welcome.retailerLogin')}</span>
          </button>

          {/* Distributor Login Button -> Opens Full-Screen Distributor Login Page */}
          <button
            type="button"
            onClick={() => openPortal('distributor')}
            className="w-full min-h-[50px] sm:min-h-[54px] rounded-full bg-gradient-to-r from-[#0D47A1] via-[#1565C0] to-[#1976D2] hover:from-[#0B3C8A] hover:to-[#0D47A1] text-white font-display font-bold text-sm sm:text-base flex items-center justify-center gap-2.5 shadow-md shadow-[#1565C0]/20 active:scale-[0.98] transition-all cursor-pointer"
          >
            <Building2 className="w-5 h-5 stroke-[2.2]" />
            <span className="whitespace-nowrap">{t('welcome.distributorLogin')}</span>
          </button>

          <div className="pt-1 flex justify-center">
            <button
              type="button"
              onClick={() => openPortal('admin')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer transition-colors"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-slate-600" />
              <span>{t('welcome.adminConsoleBtn')}</span>
            </button>
          </div>
        </div>
      </main>
    </div>
  );
};
