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
  CheckCircle2,
  Globe,
  Loader2,
  Phone,
  Store,
  User,
} from 'lucide-react';
import { translateByKey, useLanguage } from '../i18n';
import {
  IS_PHONE_AUTH_TEST_MODE,
  auth,
  googleProvider,
} from '../lib/firebase';
import { UserRole } from '../types/opm';
import { ConstructionSkylineHero, OPM_LOGO_SRC } from './Illustrations';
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
  const lowerMsg = message.toLowerCase();

  if (lowerMsg.includes('already been rendered')) {
    return `[${code}] reCAPTCHA widget was reset for ${projectId}. Tap Send OTP once more to continue.`;
  }
  if (lowerMsg.includes('sms unable to be sent until this region enabled')) {
    if (IS_PHONE_AUTH_TEST_MODE) {
      return `[${code}] DEMO / TEST MODE is active on project "${projectId}": no real SMS is sent. Only test phone numbers configured in Firebase Console (Authentication -> Sign-in method -> Phone -> Phone numbers for testing) are supported. (${message})`;
    }
    return `[${code}] Firebase blocked SMS OTP for this region on project "${projectId}": "${message}". Enable India (+91) under Authentication -> Settings -> SMS Region Policy.`;
  }
  if (code === 'auth/operation-not-allowed') {
    if (IS_PHONE_AUTH_TEST_MODE) {
      return `[${code}] DEMO / TEST MODE is active on "${projectId}": use only a test phone number configured in Firebase Console (Phone numbers for testing). (${message})`;
    }
    return `[${code}] Firebase rejected operation on project "${projectId}": ${message}`;
  }
  if (code === 'auth/invalid-phone-number' || code === 'auth/missing-phone-number') {
    return `[${code}] Invalid mobile number. Enter a valid 10-digit Indian number (e.g. 9876543210) or full +91 format.`;
  }
  if (code === 'auth/quota-exceeded') {
    return `[${code}] Daily SMS quota exceeded on project "${projectId}". Please try again later.`;
  }
  if (code === 'auth/invalid-app-credential' || code === 'auth/missing-app-credential') {
    if (IS_PHONE_AUTH_TEST_MODE) {
      return `[${code}] DEMO / TEST MODE only accepts test phone numbers added in Firebase Console (Phone numbers for testing). Real numbers cannot bypass reCAPTCHA in Test Mode. (${message})`;
    }
    return `[${code}] reCAPTCHA / App verification failed for "${projectId}". Verify Authorized Domains and retry. (${message})`;
  }
  if (code === 'auth/captcha-check-failed') {
    if (IS_PHONE_AUTH_TEST_MODE) {
      return `[${code}] DEMO / TEST MODE blocks real SMS numbers. Enter a test phone number configured in Firebase Console (Phone numbers for testing).`;
    }
    return `[${code}] reCAPTCHA verification failed. Tap Send OTP again.`;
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
    return `[${code}] Hostname "${typeof window !== 'undefined' ? window.location.hostname : ''}" is not authorized on "${projectId}".`;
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
    return `[${code}] ${translateByKey('auth.errPopupClosed')}`;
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
  accentColor = 'indigo',
}) => {
  const { t } = useLanguage();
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
    // RecaptchaVerifier.clear() leaves child nodes behind for size:'invisible' widgets;
    // wiping the wrapper guarantees grecaptcha never encounters a recycled host element.
    if (recaptchaWrapperRef.current) {
      recaptchaWrapperRef.current.replaceChildren();
    }
  };

  const getOrCreateRecaptchaVerifier = (): RecaptchaVerifier => {
    // Enforce explicit separation between Firebase official Test Mode and Production SMS Mode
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
      throw new Error('reCAPTCHA container is not mounted yet. Please try again.');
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
          setErrorMsg('reCAPTCHA session expired. Tap Send OTP again to continue.');
        }
      },
      'error-callback': () => {
        clearRecaptchaVerifier();
        if (mountedRef.current) {
          setErrorMsg('reCAPTCHA check failed. Please tap Send OTP again.');
        }
      },
    });

    verifierRef.current = verifier;
    return verifier;
  };

  // Cleanup any active RecaptchaVerifier when the authentication widget unmounts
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
        // Dispose previous consumed verifier before resending OTP
        clearRecaptchaVerifier();
      }
      const verifier = getOrCreateRecaptchaVerifier();
      const result = await signInWithPhoneNumber(auth, e164, verifier);
      if (!mountedRef.current) return;
      confirmationRef.current = result;
      setOtpSent(true);
      setVerified(false);
    } catch (err) {
      // Clear any failed/stale verifier so the next click gets a fresh clean host node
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
      setErrorMsg('Please request an OTP first.');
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
      ? 'bg-[#005CE6] hover:bg-[#004EC4]'
      : 'bg-[#2800B8] hover:bg-[#1E008C]';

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
              DEMO / TEST MODE
            </span>
          )}
        </div>
        {IS_PHONE_AUTH_TEST_MODE && (
          <p className="mt-0.5 text-[10px] font-medium text-amber-800">
            Firebase Console test numbers only
          </p>
        )}
        <div className="mt-1 flex items-center gap-1.5">
          <div className="flex-1 flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-white focus-within:border-[#2800B8]">
            <Phone className="w-4 h-4 text-[#2800B8] shrink-0" />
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
        <div className="p-3 rounded-xl bg-white border border-indigo-200 space-y-2">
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
              className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 text-sm font-bold tracking-widest tabular-nums outline-none focus:border-[#2800B8]"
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
  const { t } = useLanguage();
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
        setMsg('Verification link sent to your email. Click the link, then tap "I Verified · Refresh".');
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
          setMsg('Email not verified yet. Open the Firebase verification email in your inbox/spam, then tap "I Verified · Refresh".');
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
        setMsg('Still awaiting verification. Check your inbox/spam folder and click the Firebase verification link.');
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
                mode === m ? 'bg-[#2800B8] text-white' : 'text-slate-600'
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
          className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold outline-none focus:border-[#2800B8] disabled:opacity-60"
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
          className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold outline-none focus:border-[#2800B8] disabled:opacity-60"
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
            {busy ? 'Checking...' : 'I Verified · Refresh'}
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
                setMsg('Verification link re-sent to your inbox.');
              } catch (err) {
                setIsError(true);
                setMsg(formatFirebaseAuthError(err));
              } finally {
                setBusy(false);
              }
            }}
            className="w-full py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold cursor-pointer disabled:opacity-60"
          >
            Resend Email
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
  currentAuthEmail?: string | null;
  currentAuthPhone?: string | null;
  currentAuthVerified?: boolean;
  onAuthenticatedRole: (role: UserRole, verifiedPhone?: string) => Promise<void> | void;
  onSignOutSession?: () => Promise<void> | void;
  onGoCustomerRegister: () => void;
  onGoRetailerRegister: () => void;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  currentAuthEmail,
  currentAuthPhone,
  currentAuthVerified = false,
  onAuthenticatedRole,
  onSignOutSession,
  onGoCustomerRegister,
  onGoRetailerRegister,
}) => {
  const { t, languageInfo, openLanguageSelector } = useLanguage();
  const [activePortal, setActivePortal] = useState<'select' | 'customer' | 'retailer'>('select');
  const [logoImgFailed, setLogoImgFailed] = useState(false);
  const [bannerImgFailed, setBannerImgFailed] = useState(false);

  const [custPhone, setCustPhone] = useState('');
  const [retPhone, setRetPhone] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  const openPortal = (nextPortal: 'select' | 'customer' | 'retailer') => {
    setAuthError('');
    setActivePortal(nextPortal);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  const runRoleAuth = async (targetRole: 'customer' | 'retailer', verifiedPhone?: string) => {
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

  const handleGoogleSignIn = async (targetRole: 'customer' | 'retailer') => {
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
      <div className="min-h-[100dvh] bg-gradient-to-b from-indigo-50/70 via-white to-white flex flex-col">
        <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-indigo-100 px-3 sm:px-6 h-14 flex items-center justify-between gap-2">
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
            <span className="font-display font-extrabold text-sm sm:text-base text-[#0B3EC6] truncate">
              {t('brand.prefix')}
            </span>
            <span className="font-display font-extrabold text-sm sm:text-base text-[#F97316]">
              {t('brand.suffix')}
            </span>
          </div>

          <button
            type="button"
            onClick={openLanguageSelector}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-[#2800B8] text-xs font-bold shadow-xs cursor-pointer shrink-0"
            aria-label={t('lang.changeLanguage')}
          >
            <Globe className="w-3.5 h-3.5" />
            <span className="max-w-[78px] truncate">{languageInfo.nativeName}</span>
          </button>
        </header>

        <main className="flex-1 w-full max-w-md mx-auto px-4 py-4 sm:py-6 flex flex-col justify-center">
          <div className="flex items-center gap-3 mb-3.5">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#2D00DF] to-[#4300FF] text-white flex items-center justify-center shadow-md shadow-indigo-600/20 shrink-0">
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
                  className="w-full min-h-[42px] py-2 px-3 rounded-xl bg-[#2D00DF] hover:bg-[#2400B8] text-white font-bold text-xs cursor-pointer disabled:opacity-60"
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

            <div className="p-4 rounded-3xl bg-indigo-50/90 border border-indigo-200 space-y-3 shadow-sm">
              <RealPhoneOtpWidget
                phone={custPhone}
                onChangePhone={setCustPhone}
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
                  className="min-h-[44px] py-2 px-3 rounded-xl bg-white border border-indigo-200 text-slate-800 hover:bg-indigo-100 font-bold text-xs cursor-pointer disabled:opacity-60"
                >
                  {authLoading ? t('auth.signingIn') : t('auth.googleBtn')}
                </button>
                <button
                  type="button"
                  onClick={onGoCustomerRegister}
                  className="min-h-[44px] py-2 px-3 rounded-xl bg-[#2D00DF] hover:bg-[#2400B8] text-white font-bold text-xs cursor-pointer"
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
      <div className="min-h-[100dvh] bg-gradient-to-b from-blue-50/70 via-white to-white flex flex-col">
        <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-blue-100 px-3 sm:px-6 h-14 flex items-center justify-between gap-2">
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
            <span className="font-display font-extrabold text-sm sm:text-base text-[#0B3EC6] truncate">
              {t('brand.prefix')}
            </span>
            <span className="font-display font-extrabold text-sm sm:text-base text-[#F97316]">
              {t('brand.suffix')}
            </span>
          </div>

          <button
            type="button"
            onClick={openLanguageSelector}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-blue-50 hover:bg-blue-100 border border-blue-200 text-[#005CE6] text-xs font-bold shadow-xs cursor-pointer shrink-0"
            aria-label={t('lang.changeLanguage')}
          >
            <Globe className="w-3.5 h-3.5" />
            <span className="max-w-[78px] truncate">{languageInfo.nativeName}</span>
          </button>
        </header>

        <main className="flex-1 w-full max-w-md mx-auto px-4 py-4 sm:py-6 flex flex-col justify-center">
          <div className="flex items-center gap-3 mb-3.5">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#0066FF] to-[#0088FF] text-white flex items-center justify-center shadow-md shadow-blue-500/20 shrink-0">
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
                  className="w-full min-h-[42px] py-2 px-3 rounded-xl bg-[#0066FF] hover:bg-[#0052D6] text-white font-bold text-xs cursor-pointer disabled:opacity-60"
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

            <div className="p-4 rounded-3xl bg-blue-50/90 border border-blue-200 space-y-3 shadow-sm">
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
                  className="min-h-[44px] py-2 px-3 rounded-xl bg-white border border-blue-200 text-slate-800 hover:bg-blue-100 font-bold text-xs cursor-pointer disabled:opacity-60"
                >
                  {authLoading ? t('auth.signingIn') : t('auth.googleBtn')}
                </button>
                <button
                  type="button"
                  onClick={onGoRetailerRegister}
                  className="min-h-[44px] py-2 px-3 rounded-xl bg-[#0066FF] hover:bg-[#0052D6] text-white font-bold text-xs cursor-pointer"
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

  // Main Login Selection Page (Shows ONLY Customer Login & Retailer Login primary buttons — no inline login forms)
  return (
    <div className="min-h-[100dvh] bg-white flex flex-col justify-between relative">
      {/* Top Language Switcher Pill */}
      <div className="w-full max-w-3xl mx-auto px-4 sm:px-6 pt-3 sm:pt-4 flex justify-end">
        <button
          type="button"
          onClick={openLanguageSelector}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-[#2800B8] text-xs font-bold shadow-xs cursor-pointer"
          aria-label={t('lang.changeLanguage')}
        >
          <Globe className="w-3.5 h-3.5" />
          <span>{languageInfo.nativeName}</span>
        </button>
      </div>

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-2 sm:py-6 flex flex-col items-center justify-center">
        {/* 1. OPG Marts Logo */}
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
              G
            </div>
          )}
        </div>

        {/* 2. OPG Marts Wordmark */}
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
            className="w-full min-h-[54px] sm:min-h-[58px] rounded-full bg-gradient-to-r from-[#2D00DF] via-[#3700F0] to-[#4300FF] hover:from-[#2400B8] hover:to-[#3500D1] text-white font-display font-bold text-base sm:text-lg flex items-center justify-center gap-3 shadow-lg shadow-indigo-600/25 active:scale-[0.98] transition-all cursor-pointer"
          >
            <User className="w-5 h-5 stroke-[2.2]" />
            <span className="whitespace-nowrap">{t('welcome.customerLogin')}</span>
          </button>

          {/* Retailer Login Button -> Opens Full-Screen Retailer Login Page */}
          <button
            type="button"
            onClick={() => openPortal('retailer')}
            className="w-full min-h-[54px] sm:min-h-[58px] rounded-full bg-gradient-to-r from-[#0066FF] via-[#0075FF] to-[#0088FF] hover:from-[#0052D6] hover:to-[#0070E0] text-white font-display font-bold text-base sm:text-lg flex items-center justify-center gap-3 shadow-lg shadow-blue-500/25 active:scale-[0.98] transition-all cursor-pointer"
          >
            <Store className="w-5 h-5 stroke-[2.2]" />
            <span className="whitespace-nowrap">{t('welcome.retailerLogin')}</span>
          </button>
        </div>
      </main>
    </div>
  );
};
