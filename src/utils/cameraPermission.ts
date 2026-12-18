export type CameraPermissionState =
  | 'unknown'
  | 'prompt'
  | 'granted'
  | 'denied'
  | 'permanently_denied'
  | 'insecure_context'
  | 'no_camera'
  | 'camera_in_use'
  | 'unsupported';

export interface CameraPermissionErrorClassification {
  state: CameraPermissionState;
  titleHi: string;
  titleEn: string;
  messageHi: string;
  messageEn: string;
  canRetry: boolean;
  needsAppSettings: boolean;
}

export function isAndroidDevice(userAgent?: string): boolean {
  const ua =
    userAgent !== undefined
      ? userAgent
      : typeof navigator !== 'undefined'
        ? navigator.userAgent || ''
        : '';
  return /android/i.test(ua);
}

export function isStandalonePwaApp(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches
    ) {
      return true;
    }
    return Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  } catch {
    return false;
  }
}

export function isCameraApiSupported(): boolean {
  if (typeof navigator === 'undefined') return false;
  return Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function');
}

export async function queryBrowserCameraPermission(): Promise<
  'granted' | 'denied' | 'prompt' | 'unsupported'
> {
  if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
    return 'unsupported';
  }
  try {
    const status = await navigator.permissions.query({
      name: 'camera' as PermissionName,
    });
    if (status?.state === 'granted' || status?.state === 'denied' || status?.state === 'prompt') {
      return status.state;
    }
    return 'unsupported';
  } catch {
    // Safari & some Android WebViews throw on permissions.query({ name: 'camera' })
    return 'unsupported';
  }
}

/**
 * Classifies getUserMedia / camera initialization errors across Android Chrome,
 * Desktop Chrome, iOS Safari, and embedded WebViews into clear actionable states.
 */
export function classifyCameraError(
  err: unknown,
  options?: {
    queriedPermission?: 'granted' | 'denied' | 'prompt' | 'unsupported';
    elapsedMs?: number;
    isSecureContext?: boolean;
    hasMediaDevices?: boolean;
  }
): CameraPermissionErrorClassification {
  const isSecure =
    options?.isSecureContext !== undefined
      ? options.isSecureContext
      : typeof window !== 'undefined'
        ? Boolean(window.isSecureContext)
        : true;
  const hasDevices =
    options?.hasMediaDevices !== undefined ? options.hasMediaDevices : isCameraApiSupported();

  if (!isSecure) {
    return {
      state: 'insecure_context',
      titleHi: 'सुरक्षित HTTPS कनेक्शन आवश्यक है',
      titleEn: 'HTTPS Connection Required',
      messageHi:
        'लाइव कैमरा केवल सुरक्षित HTTPS पर काम करता है। आप अभी भी नीचे गैलरी फ़ोटो अपलोड या बारकोड नंबर दर्ज कर सकते हैं।',
      messageEn:
        'Live camera requires a secure HTTPS connection. You can still upload a barcode photo or type the digits manually below.',
      canRetry: false,
      needsAppSettings: false,
    };
  }

  if (!hasDevices) {
    return {
      state: 'unsupported',
      titleHi: 'इस ब्राउज़र में लाइव कैमरा उपलब्ध नहीं है',
      titleEn: 'Live Camera Unavailable',
      messageHi:
        'इस ब्राउज़र/डिवाइस में लाइव कैमरा API समर्थित नहीं है। गैलरी से फ़ोटो चुनें, कैमरा फ़ोटो खींचें या बारकोड नंबर दर्ज करें।',
      messageEn:
        'Live camera streaming is unsupported in this browser/WebView. Upload from Gallery, snap a photo, or enter the barcode number manually.',
      canRetry: false,
      needsAppSettings: false,
    };
  }

  const errObj = err as { name?: string; message?: string } | null;
  const name = String(errObj?.name || '').trim();
  const message = String(errObj?.message || err || '').trim();
  const combined = `${name} ${message}`;

  if (
    /NotFoundError|DevicesNotFoundError|Requested device not found|no video input/i.test(
      combined
    )
  ) {
    return {
      state: 'no_camera',
      titleHi: 'कोई कैमरा नहीं मिला',
      titleEn: 'No Camera Detected',
      messageHi:
        'इस डिवाइस में कैमरा नहीं मिला या कैमरा बंद है। नीचे गैलरी फ़ोटो अपलोड या मैनुअल बारकोड नंबर का उपयोग करें।',
      messageEn:
        'No camera hardware was found on this device. Use Gallery photo upload or manual barcode entry below.',
      canRetry: true,
      needsAppSettings: false,
    };
  }

  if (
    /NotReadableError|TrackStartError|AbortError|Could not start video source|in use/i.test(
      combined
    )
  ) {
    return {
      state: 'camera_in_use',
      titleHi: 'कैमरा किसी अन्य ऐप में व्यस्त है',
      titleEn: 'Camera Busy in Another App',
      messageHi:
        'कैमरा अभी किसी दूसरे ऐप या टैब द्वारा उपयोग हो रहा है। उसे बंद करके "दोबारा कोशिश करें" दबाएँ।',
      messageEn:
        'The camera is currently in use by another app or tab. Close other camera apps and tap Retry.',
      canRetry: true,
      needsAppSettings: false,
    };
  }

  const isDeniedError =
    /NotAllowedError|PermissionDeniedError|Permission dismissed|Permission denied|SecurityError|denied/i.test(
      combined
    );

  if (isDeniedError) {
    const queriedDenied = options?.queriedPermission === 'denied';
    const instantRejection =
      typeof options?.elapsedMs === 'number' && options.elapsedMs < 350 && queriedDenied;
    const isPermanent = queriedDenied || instantRejection;

    if (isPermanent) {
      return {
        state: 'permanently_denied',
        titleHi: 'कैमरा अनुमति स्थायी रूप से ब्लॉक है',
        titleEn: 'Camera Permission Blocked / Permanently Denied',
        messageHi:
          'Chrome / Android ने कैमरा अनुमति ब्लॉक कर दी है। App / Site Settings खोलकर Camera अनुमति "Allow" करें या नीचे गैलरी फ़ोटो / नंबर का उपयोग करें।',
        messageEn:
          'Camera access is blocked in Chrome/Android settings. Open App / Site Settings to allow Camera permission, or use Gallery upload / manual entry below.',
        canRetry: true,
        needsAppSettings: true,
      };
    }

    return {
      state: 'denied',
      titleHi: 'कैमरा अनुमति अस्वीकार की गई',
      titleEn: 'Camera Permission Denied',
      messageHi:
        'लाइव बारकोड स्कैन करने के लिए कैमरा अनुमति आवश्यक है। नीचे "दोबारा अनुमति माँगें" दबाएँ या गैलरी फ़ोटो चुनें।',
      messageEn:
        'Camera permission is needed to scan live barcodes. Tap "Request Permission Again" or upload a barcode photo from Gallery.',
      canRetry: true,
      needsAppSettings: false,
    };
  }

  return {
    state: 'denied',
    titleHi: 'लाइव कैमरा शुरू नहीं हो सका',
    titleEn: 'Could Not Start Live Camera',
    messageHi:
      'कैमरा चालू करने में समस्या आई। आप दोबारा अनुमति माँग सकते हैं या गैलरी फ़ोटो व मैनुअल नंबर का उपयोग कर सकते हैं।',
    messageEn:
      'Could not initialize live camera. You can retry camera permission, upload a barcode photo from Gallery, or enter digits manually.',
    canRetry: true,
    needsAppSettings: options?.queriedPermission === 'denied',
  };
}

/**
 * Attempts to open native Android/Capacitor app settings if running inside a hybrid WebView.
 * Returns true if a native settings bridge handled it; false in standard Chrome/PWA browsers
 * so the UI displays the interactive Chrome/Android App Settings recovery sheet.
 */
export function tryOpenNativeAppSettings(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const w = window as unknown as {
      Android?: { openAppSettings?: () => void };
      AndroidBridge?: { openAppSettings?: () => void };
      Capacitor?: {
        Plugins?: {
          NativeSettings?: { openAndroid?: (opts: { option: string }) => Promise<void> };
        };
      };
    };
    if (typeof w.Android?.openAppSettings === 'function') {
      w.Android.openAppSettings();
      return true;
    }
    if (typeof w.AndroidBridge?.openAppSettings === 'function') {
      w.AndroidBridge.openAppSettings();
      return true;
    }
    if (w.Capacitor?.Plugins?.NativeSettings?.openAndroid) {
      void w.Capacitor.Plugins.NativeSettings.openAndroid({ option: 'application_details' }).catch(
        () => undefined
      );
      return true;
    }
  } catch {
    // Standard Chrome/mobile browser: fall back to in-app Settings recovery instructions
  }
  return false;
}

/**
 * Requests a live rear-camera MediaStream with multi-tier constraint fallbacks
 * so Android devices with non-standard resolutions or single cameras never fail with OverconstrainedError.
 * MUST be invoked directly inside the user click call stack before async dynamic imports.
 */
export async function requestCameraMediaStreamWithFallback(): Promise<MediaStream> {
  if (!isCameraApiSupported()) {
    throw new Error('NotSupportedError: navigator.mediaDevices.getUserMedia is unavailable');
  }

  const constraintTiers: MediaStreamConstraints[] = [
    {
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    },
    {
      video: {
        facingMode: 'environment',
      },
      audio: false,
    },
    {
      video: true,
      audio: false,
    },
  ];

  let lastError: unknown = null;
  for (let i = 0; i < constraintTiers.length; i++) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraintTiers[i]);
    } catch (err) {
      lastError = err;
      const errName = String((err as { name?: string } | null)?.name || '');
      const errMsg = String((err as { message?: string } | null)?.message || '');
      // Do NOT keep retrying tiers on permission denial or hardware missing
      if (
        /NotAllowedError|PermissionDeniedError|Permission denied|Permission dismissed|NotFoundError|NotReadableError/i.test(
          `${errName} ${errMsg}`
        )
      ) {
        throw err;
      }
      // Continue only for OverconstrainedError / constraint mismatch on earlier tiers
    }
  }

  throw lastError || new Error('Unable to acquire camera stream');
}
