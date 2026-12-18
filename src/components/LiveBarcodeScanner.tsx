import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Barcode,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Flashlight,
  Image as ImageIcon,
  Keyboard,
  Loader2,
  PenLine,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  Sparkles,
  StopCircle,
  Tag,
} from 'lucide-react';
import { useLanguage } from '../i18n';
import type { BarcodeCatalogLookupResult } from '../utils/aiProductScan';
import {
  ALL_SUPPORTED_BARCODE_FORMATS,
  mapSymbologyToSupportedFormat,
  NATIVE_BARCODE_DETECTOR_FORMATS,
  type UniversalBarcodeFormat,
  validateAndClassifyUniversalBarcode,
  ZXING_BARCODE_FORMAT_KEYS,
} from '../utils/barcodeFormats';
import {
  classifyCameraError,
  isAndroidDevice,
  isCameraApiSupported,
  isStandalonePwaApp,
  queryBrowserCameraPermission,
  requestCameraMediaStreamWithFallback,
  tryOpenNativeAppSettings,
  type CameraPermissionState,
} from '../utils/cameraPermission';

interface NativeBarcodeDetector {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string; format?: string }>>;
}

interface NativeBarcodeDetectorCtor {
  new (options?: { formats?: string[] }): NativeBarcodeDetector;
  getSupportedFormats?: () => Promise<string[]>;
}

const FORMAT_TO_NATIVE_MAP: Record<UniversalBarcodeFormat, string[]> = {
  'EAN-8': ['ean_8'],
  'EAN-13': ['ean_13'],
  'UPC-A': ['upc_a'],
  'UPC-E': ['upc_e'],
  'Code-128': ['code_128'],
  'Code-39': ['code_39'],
  'Code-93': ['code_93'],
  ITF: ['itf'],
  'ITF-14': ['itf'],
  Codabar: ['codabar'],
  'QR Code': ['qr_code'],
  'Data Matrix': ['data_matrix'],
  PDF417: ['pdf417'],
  Aztec: ['aztec'],
};

const FORMAT_TO_ZXING_MAP: Record<UniversalBarcodeFormat, string> = {
  'EAN-8': 'EAN_8',
  'EAN-13': 'EAN_13',
  'UPC-A': 'UPC_A',
  'UPC-E': 'UPC_E',
  'Code-128': 'CODE_128',
  'Code-39': 'CODE_39',
  'Code-93': 'CODE_93',
  ITF: 'ITF',
  'ITF-14': 'ITF',
  Codabar: 'CODABAR',
  'QR Code': 'QR_CODE',
  'Data Matrix': 'DATA_MATRIX',
  PDF417: 'PDF_417',
  Aztec: 'AZTEC',
};

export interface LiveBarcodeScannerProps {
  barcodeValue: string;
  onBarcodeChange: (val: string) => void;
  onLookupBarcode: (code: string, detectedFormat?: UniversalBarcodeFormat) => Promise<void> | void;
  lookingUp: boolean;
  lookupResult: BarcodeCatalogLookupResult | null;
  lookupError: string;
  onFallbackToPhoto?: (barcode: string) => void;
  onFallbackToManual?: (barcode: string) => void;
  autoStartCamera?: boolean;
  detectedFormat?: string;
  duplicateMatchSlot?: React.ReactNode;
  customSkuSlot?: React.ReactNode;
  linkToProductSlot?: React.ReactNode;
  titleHi?: string;
  titleEn?: string;
  subtitleHi?: string;
  subtitleEn?: string;
  lookupBtnHi?: string;
  lookupBtnEn?: string;
}

export const LiveBarcodeScanner: React.FC<LiveBarcodeScannerProps> = ({
  barcodeValue,
  onBarcodeChange,
  onLookupBarcode,
  lookingUp,
  lookupResult,
  lookupError,
  onFallbackToPhoto,
  onFallbackToManual,
  autoStartCamera = true,
  detectedFormat,
  duplicateMatchSlot,
  customSkuSlot,
  linkToProductSlot,
  titleHi,
  titleEn,
  subtitleHi,
  subtitleEn,
  lookupBtnHi,
  lookupBtnEn,
}) => {
  const { language } = useLanguage();
  const isHi = language === 'hi';

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [permissionState, setPermissionState] = useState<CameraPermissionState>('unknown');
  const [cameraErrorTitle, setCameraErrorTitle] = useState('');
  const [cameraError, setCameraError] = useState('');
  const [unsupportedWarning, setUnsupportedWarning] = useState('');
  const [showSettingsGuide, setShowSettingsGuide] = useState(false);
  const [copiedKey, setCopiedKey] = useState<'url' | 'chrome' | null>(null);
  const [scanHint, setScanHint] = useState('');
  const [activeDetectedFormat, setActiveDetectedFormat] = useState<string>(detectedFormat || '');
  const [formatFilter, setFormatFilter] = useState<'ALL' | UniversalBarcodeFormat>('ALL');
  const [decodingImage, setDecodingImage] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const zxingControlsRef = useRef<{ stop: () => void } | null>(null);
  const lastDetectedRef = useRef<string>('');
  const unmountedRef = useRef(false);
  const autoStartAttemptedRef = useRef(false);
  const startingLockRef = useRef(false);

  const isAndroid = isAndroidDevice();
  const isStandalone = isStandalonePwaApp();

  useEffect(() => {
    if (detectedFormat) {
      setActiveDetectedFormat(detectedFormat);
    }
  }, [detectedFormat]);

  const stopCamera = useCallback(() => {
    startingLockRef.current = false;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (zxingControlsRef.current) {
      try {
        zxingControlsRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      zxingControlsRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track stop failure
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setCameraStarting(false);
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  const buildZxingHints = useCallback(
    async (filter: 'ALL' | UniversalBarcodeFormat, tryHarder = false) => {
      const { BarcodeFormat, DecodeHintType } = await import('@zxing/library');
      const enumRecord = BarcodeFormat as unknown as Record<string, number>;
      const keys =
        filter === 'ALL'
          ? [...ZXING_BARCODE_FORMAT_KEYS]
          : [FORMAT_TO_ZXING_MAP[filter]];
      const allowedFormats = keys
        .map((k) => enumRecord[k])
        .filter((val): val is number => typeof val === 'number');

      const hints = new Map();
      hints.set(DecodeHintType.POSSIBLE_FORMATS, allowedFormats);
      if (tryHarder) {
        hints.set(DecodeHintType.TRY_HARDER, true);
      }
      return hints;
    },
    []
  );

  const handleBarcodeHit = useCallback(
    async (
      rawCode: string,
      rawSymbology?: string | number,
      source: 'live-camera' | 'photo' | 'manual' = 'live-camera'
    ): Promise<'accepted' | 'ignored-frame' | 'rejected-unsupported'> => {
      const cleaned = String(rawCode || '').trim();
      if (!cleaned) return 'ignored-frame';

      // Strict Unsupported Format Guard (#10): never silently misidentify an unsupported symbology
      if (rawSymbology !== undefined && rawSymbology !== null && rawSymbology !== '') {
        const mappedSym = mapSymbologyToSupportedFormat(rawSymbology, cleaned);
        if (!mappedSym.supported) {
          setUnsupportedWarning(
            isHi
              ? `असमर्थित फ़ॉर्मेट (${mappedSym.rawLabel}) अस्वीकार किया गया — केवल 14 समर्थित फ़ॉर्मेट ही स्वीकार होते हैं।`
              : `Unsupported symbology (${mappedSym.rawLabel}) rejected to prevent silent misidentification.`
          );
          return 'rejected-unsupported';
        }
        if (formatFilter !== 'ALL' && mappedSym.format !== formatFilter) {
          if (source === 'live-camera') return 'ignored-frame';
        }
      }

      const validation = validateAndClassifyUniversalBarcode(cleaned, {
        declaredSymbology: rawSymbology,
      });

      if (!validation.supported) {
        setUnsupportedWarning(
          isHi
            ? validation.errorHi || 'असमर्थित बारकोड फ़ॉर्मेट अस्वीकार किया गया।'
            : validation.errorEn || 'Unsupported barcode format rejected.'
        );
        return 'rejected-unsupported';
      }

      if (!validation.valid) {
        // Ignore transient GS1 check-digit read glitches during live camera video frames
        if (source === 'live-camera') {
          return 'ignored-frame';
        }
        // On photo upload, block invalid check digit rather than misreading damaged barcode
        if (source === 'photo') {
          setUnsupportedWarning(
            isHi
              ? validation.errorHi || 'फ़ोटो में बारकोड मानक जाँच विफल रही।'
              : validation.errorEn || 'Decoded photo barcode failed format/check-digit verification.'
          );
          return 'rejected-unsupported';
        }
      }

      const resolvedCode = validation.code || cleaned;
      if (source === 'live-camera' && resolvedCode === lastDetectedRef.current) {
        return 'ignored-frame';
      }

      lastDetectedRef.current = resolvedCode;
      setUnsupportedWarning('');
      const resolvedFormat = validation.format;
      if (resolvedFormat) {
        setActiveDetectedFormat(resolvedFormat);
      }

      onBarcodeChange(resolvedCode);
      setScanHint(
        isHi
          ? `स्कैन सफल${resolvedFormat ? ` (${resolvedFormat})` : ''}: ${resolvedCode}`
          : `Detected${resolvedFormat ? ` (${resolvedFormat})` : ''}: ${resolvedCode}`
      );
      if (source === 'live-camera') {
        stopCamera();
      }

      if (source === 'manual' && !validation.valid && validation.checkDigitValid === false) {
        setUnsupportedWarning(
          isHi
            ? validation.errorHi || 'चेक डिजिट चेतावनी — कृपया अंक सत्यापित करें।'
            : validation.errorEn || 'Check digit warning — please verify digits.'
        );
      }

      try {
        await onLookupBarcode(resolvedCode, resolvedFormat);
      } catch {
        // Keep scanner state safe if parent lookup throws
      }
      return 'accepted';
    },
    [formatFilter, isHi, onBarcodeChange, onLookupBarcode, stopCamera]
  );

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()?.[0];
    if (!track) return;
    try {
      const next = !torchOn;
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const applyClassificationUi = useCallback(
    (classified: ReturnType<typeof classifyCameraError>) => {
      setPermissionState(classified.state);
      setCameraErrorTitle(isHi ? classified.titleHi : classified.titleEn);
      setCameraError(isHi ? classified.messageHi : classified.messageEn);
      if (classified.needsAppSettings) {
        setShowSettingsGuide(true);
      }
    },
    [isHi]
  );

  const startLiveCamera = useCallback(async () => {
    if (startingLockRef.current || unmountedRef.current) return;
    setCameraError('');
    setCameraErrorTitle('');
    setUnsupportedWarning('');
    setScanHint('');
    lastDetectedRef.current = '';

    const isSecure = typeof window !== 'undefined' ? Boolean(window.isSecureContext) : true;
    const hasDevices = isCameraApiSupported();
    if (!isSecure || !hasDevices) {
      applyClassificationUi(
        classifyCameraError(null, {
          isSecureContext: isSecure,
          hasMediaDevices: hasDevices,
        })
      );
      return;
    }

    startingLockRef.current = true;
    setCameraStarting(true);

    const requestStartMs = Date.now();
    let queriedBefore: 'granted' | 'denied' | 'prompt' | 'unsupported' = 'unsupported';

    try {
      const stream = await requestCameraMediaStreamWithFallback();

      if (unmountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        startingLockRef.current = false;
        return;
      }

      setPermissionState('granted');
      setShowSettingsGuide(false);
      streamRef.current = stream;

      const videoEl = videoRef.current;
      if (!videoEl) {
        stopCamera();
        return;
      }

      videoEl.setAttribute('playsinline', 'true');
      videoEl.setAttribute('muted', 'true');
      videoEl.muted = true;
      videoEl.autoplay = true;
      videoEl.srcObject = stream;
      await videoEl.play().catch(() => {});

      const track = stream.getVideoTracks()?.[0];
      try {
        const caps = track?.getCapabilities?.() as { torch?: boolean } | undefined;
        setTorchSupported(Boolean(caps?.torch));
      } catch {
        setTorchSupported(false);
      }

      setCameraActive(true);
      setCameraStarting(false);
      startingLockRef.current = false;

      const DetectorCtor = (
        window as unknown as { BarcodeDetector?: NativeBarcodeDetectorCtor }
      ).BarcodeDetector;

      const desiredNativeFormats =
        formatFilter === 'ALL'
          ? [...NATIVE_BARCODE_DETECTOR_FORMATS]
          : FORMAT_TO_NATIVE_MAP[formatFilter];

      let activeNativeFormats: string[] = [];
      let canUseNative = Boolean(DetectorCtor);
      if (canUseNative && DetectorCtor?.getSupportedFormats) {
        try {
          const fmts = await DetectorCtor.getSupportedFormats();
          activeNativeFormats = desiredNativeFormats.filter((f) => fmts.includes(f));
          // Require full 1D+2D coverage when in ALL mode, otherwise let ZXing handle all 14 cleanly
          canUseNative =
            formatFilter === 'ALL'
              ? activeNativeFormats.includes('ean_13') &&
                activeNativeFormats.includes('code_128') &&
                activeNativeFormats.includes('qr_code')
              : activeNativeFormats.length > 0;
        } catch {
          canUseNative = false;
        }
      } else {
        canUseNative = false;
      }

      if (canUseNative && DetectorCtor && activeNativeFormats.length > 0) {
        const detector = new DetectorCtor({ formats: activeNativeFormats });
        let lastFrameMs = 0;

        const scanTick = async (now: number) => {
          if (!streamRef.current || !videoRef.current || unmountedRef.current) return;
          if (now - lastFrameMs >= 150 && videoRef.current.readyState >= 2) {
            lastFrameMs = now;
            try {
              const hits = await detector.detect(videoRef.current);
              for (const hit of hits) {
                if (hit.rawValue && hit.rawValue.trim().length >= 3) {
                  const status = await handleBarcodeHit(hit.rawValue, hit.format, 'live-camera');
                  if (status === 'accepted') return;
                }
              }
            } catch {
              // Continue scanning frames cleanly
            }
          }
          rafRef.current = requestAnimationFrame(scanTick);
        };
        rafRef.current = requestAnimationFrame(scanTick);
        return;
      }

      // Cross-browser engine using @zxing/browser directly on already-granted MediaStream
      const [{ BrowserMultiFormatReader }, hints] = await Promise.all([
        import('@zxing/browser'),
        buildZxingHints(formatFilter, false),
      ]);

      if (unmountedRef.current || !streamRef.current || !videoRef.current) {
        return;
      }

      const reader = new BrowserMultiFormatReader(hints, {
        delayBetweenScanAttempts: 140,
        delayBetweenScanSuccess: 450,
      });

      const controls = await reader.decodeFromStream(stream, videoRef.current, (result) => {
        if (result) {
          const text = result.getText()?.trim();
          const rawFmt = result.getBarcodeFormat?.();
          if (text && text.length >= 3) {
            void handleBarcodeHit(text, rawFmt, 'live-camera');
          }
        }
      });

      if (unmountedRef.current) {
        controls.stop();
        return;
      }
      zxingControlsRef.current = controls;
    } catch (err) {
      const elapsedMs = Date.now() - requestStartMs;
      stopCamera();
      queriedBefore = await queryBrowserCameraPermission();
      const classified = classifyCameraError(err, {
        queriedPermission: queriedBefore,
        elapsedMs,
        isSecureContext: isSecure,
        hasMediaDevices: hasDevices,
      });
      if (!unmountedRef.current) {
        applyClassificationUi(classified);
      }
    }
  }, [applyClassificationUi, buildZxingHints, formatFilter, handleBarcodeHit, stopCamera]);

  const syncPermissionState = useCallback(async () => {
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setPermissionState('insecure_context');
      return 'insecure_context' as CameraPermissionState;
    }
    if (!isCameraApiSupported()) {
      setPermissionState('unsupported');
      return 'unsupported' as CameraPermissionState;
    }
    const q = await queryBrowserCameraPermission();
    if (unmountedRef.current) return 'unknown' as CameraPermissionState;
    if (q === 'granted') {
      setPermissionState('granted');
      setShowSettingsGuide(false);
      setCameraError((prev) => (prev ? '' : prev));
      setCameraErrorTitle('');
      return 'granted' as CameraPermissionState;
    }
    if (q === 'denied') {
      applyClassificationUi(
        classifyCameraError(new Error('NotAllowedError: Permission denied'), {
          queriedPermission: 'denied',
          elapsedMs: 10,
        })
      );
      return 'permanently_denied' as CameraPermissionState;
    }
    if (q === 'prompt') {
      setPermissionState('prompt');
      return 'prompt' as CameraPermissionState;
    }
    return 'unknown' as CameraPermissionState;
  }, [applyClassificationUi]);

  useEffect(() => {
    unmountedRef.current = false;
    let permStatus: PermissionStatus | null = null;

    void (async () => {
      const resolved = await syncPermissionState();
      if (unmountedRef.current) return;

      if (
        autoStartCamera &&
        !autoStartAttemptedRef.current &&
        (resolved === 'prompt' || resolved === 'granted' || resolved === 'unknown')
      ) {
        autoStartAttemptedRef.current = true;
        void startLiveCamera();
      }

      if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
        try {
          permStatus = await navigator.permissions.query({ name: 'camera' as PermissionName });
          if (permStatus && !unmountedRef.current) {
            permStatus.onchange = () => {
              void syncPermissionState();
            };
          }
        } catch {
          // Ignore unsupported PermissionStatus listener on Safari/older WebViews
        }
      }
    })();

    const handleReturnToApp = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void syncPermissionState();
      }
    };
    window.addEventListener('focus', handleReturnToApp);
    document.addEventListener('visibilitychange', handleReturnToApp);

    return () => {
      unmountedRef.current = true;
      if (permStatus) {
        permStatus.onchange = null;
      }
      window.removeEventListener('focus', handleReturnToApp);
      document.removeEventListener('visibilitychange', handleReturnToApp);
      stopCamera();
    };
  }, [autoStartCamera, startLiveCamera, stopCamera, syncPermissionState]);

  const handleOpenAppSettings = () => {
    const handledNatively = tryOpenNativeAppSettings();
    if (!handledNatively) {
      setShowSettingsGuide(true);
    }
  };

  const handleCopyText = async (key: 'url' | 'chrome', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        if (!unmountedRef.current) setCopiedKey(null);
      }, 2200);
    } catch {
      // Clipboard API unavailable
    }
  };

  const decodeCanvasFallback = async (file: File) => {
    const imgUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Image load failed'));
        el.src = imgUrl;
      });
      const maxDim = 1400;
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round((img.naturalWidth || 800) * scale));
      canvas.height = Math.max(1, Math.round((img.naturalHeight || 600) * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      const [{ BrowserMultiFormatReader }, hints] = await Promise.all([
        import('@zxing/browser'),
        buildZxingHints(formatFilter, true),
      ]);
      const reader = new BrowserMultiFormatReader(hints);

      try {
        const res = reader.decodeFromCanvas(canvas);
        const text = res?.getText()?.trim();
        if (text && text.length >= 3) {
          return { text, format: res.getBarcodeFormat?.() };
        }
      } catch {
        // Retry with inverted luminance for dark-background QR / Data Matrix / Aztec codes
      }

      try {
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const pixels = imageData.data;
        for (let i = 0; i < pixels.length; i += 4) {
          pixels[i] = 255 - pixels[i];
          pixels[i + 1] = 255 - pixels[i + 1];
          pixels[i + 2] = 255 - pixels[i + 2];
        }
        ctx.putImageData(imageData, 0, 0);
        const invRes = reader.decodeFromCanvas(canvas);
        const invText = invRes?.getText()?.trim();
        if (invText && invText.length >= 3) {
          return { text: invText, format: invRes.getBarcodeFormat?.() };
        }
      } catch {
        // Inverted pass also found nothing
      }

      return null;
    } finally {
      URL.revokeObjectURL(imgUrl);
    }
  };

  const handleDecodeFromImageFile = async (file: File) => {
    setCameraError('');
    setCameraErrorTitle('');
    setUnsupportedWarning('');
    setScanHint('');
    setDecodingImage(true);
    const objectUrl = URL.createObjectURL(file);
    try {
      const DetectorCtor = (
        window as unknown as { BarcodeDetector?: NativeBarcodeDetectorCtor }
      ).BarcodeDetector;

      if (DetectorCtor) {
        try {
          const bmp = await createImageBitmap(file);
          const supportedNative = DetectorCtor.getSupportedFormats
            ? await DetectorCtor.getSupportedFormats()
            : [...NATIVE_BARCODE_DETECTOR_FORMATS];
          const requestedNative = (
            formatFilter === 'ALL'
              ? [...NATIVE_BARCODE_DETECTOR_FORMATS]
              : FORMAT_TO_NATIVE_MAP[formatFilter]
          ).filter((f) => supportedNative.includes(f));

          if (requestedNative.length > 0) {
            const detector = new DetectorCtor({ formats: requestedNative });
            const hits = await detector.detect(bmp);
            bmp.close?.();
            const hit = hits.find((h) => h.rawValue && h.rawValue.trim().length >= 3);
            if (hit?.rawValue) {
              const status = await handleBarcodeHit(hit.rawValue, hit.format, 'photo');
              if (status === 'accepted' || status === 'rejected-unsupported') return;
            }
          } else {
            bmp.close?.();
          }
        } catch {
          // Fall through to ZXing
        }
      }

      try {
        const [{ BrowserMultiFormatReader }, hints] = await Promise.all([
          import('@zxing/browser'),
          buildZxingHints(formatFilter, true),
        ]);
        const reader = new BrowserMultiFormatReader(hints);
        const result = await reader.decodeFromImageUrl(objectUrl);
        const text = result.getText()?.trim();
        if (text && text.length >= 3) {
          const status = await handleBarcodeHit(text, result.getBarcodeFormat?.(), 'photo');
          if (status === 'accepted' || status === 'rejected-unsupported') return;
        }
      } catch {
        // Fall through to downscaled & inverted canvas decode
      }

      const canvasHit = await decodeCanvasFallback(file).catch(() => null);
      if (canvasHit) {
        const status = await handleBarcodeHit(canvasHit.text, canvasHit.format, 'photo');
        if (status === 'accepted' || status === 'rejected-unsupported') return;
      }

      setCameraError(
        isHi
          ? 'फ़ोटो में समर्थित बारकोड या QR कोड नहीं मिला। कृपया साफ़ नज़दीकी फ़ोटो चुनें या नीचे कोड लिखें।'
          : 'No supported barcode or QR code was found in that image. Try a clearer photo or enter the code below.'
      );
    } catch {
      setCameraError(
        isHi
          ? 'फ़ोटो से बारकोड पढ़ा नहीं जा सका। कृपया बारकोड / SKU नंबर नीचे टाइप करें।'
          : 'Could not read a barcode from that photo. Please type the barcode or SKU manually.'
      );
    } finally {
      URL.revokeObjectURL(objectUrl);
      if (!unmountedRef.current) setDecodingImage(false);
    }
  };

  const handleManualLookup = () => {
    const raw = barcodeValue.trim();
    if (raw.length < 3) return;
    const explicitFmt = formatFilter === 'ALL' ? undefined : formatFilter;
    const validation = validateAndClassifyUniversalBarcode(raw, {
      strictManualFormat: explicitFmt,
    });
    if (!validation.supported) {
      setUnsupportedWarning(
        isHi
          ? validation.errorHi || 'यह बारकोड फ़ॉर्मेट समर्थित नहीं है।'
          : validation.errorEn || 'This barcode format is not supported.'
      );
      return;
    }
    void handleBarcodeHit(
      validation.code || raw,
      explicitFmt || validation.format,
      'manual'
    );
  };

  const isDenied = permissionState === 'denied';
  const isPermanentlyDenied = permissionState === 'permanently_denied';
  const isHardwareOrInsecureIssue =
    permissionState === 'insecure_context' ||
    permissionState === 'unsupported' ||
    permissionState === 'no_camera' ||
    permissionState === 'camera_in_use';

  return (
    <div className="rounded-2xl border border-[#CFE2FF] bg-[#EAF3FF]/40 p-3.5 sm:p-4 space-y-3">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <div className="text-xs font-extrabold text-[#1565C0] flex items-center gap-1.5">
            <Barcode className="w-4 h-4 shrink-0" />
            <span>
              {isHi
                ? titleHi || 'यूनिवर्सल बारकोड व QR स्कैनर (सभी 14 फ़ॉर्मेट)'
                : titleEn || 'Universal Barcode & QR Scanner (All 14 Formats)'}
            </span>
          </div>
          <p className="text-[11px] text-slate-600">
            {isHi
              ? subtitleHi ||
                'EAN-8/13, UPC-A/E, Code-128/39/93, ITF/ITF-14, Codabar, QR, Data Matrix, PDF417 व Aztec समर्थित हैं।'
              : subtitleEn ||
                'Auto-detects EAN-8/13, UPC-A/E, Code-128/39/93, ITF/ITF-14, Codabar, QR, Data Matrix, PDF417 & Aztec.'}
          </p>
        </div>

        {/* Live Permission Pill */}
        <span
          className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold border ${
            permissionState === 'granted' || cameraActive
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : isPermanentlyDenied || isDenied
                ? 'bg-rose-50 text-rose-800 border-rose-200'
                : 'bg-white text-slate-700 border-slate-200'
          }`}
        >
          {cameraActive || permissionState === 'granted'
            ? isHi
              ? 'कैमरा अनुमति सक्रिय ✓'
              : 'Camera Ready ✓'
            : isPermanentlyDenied
              ? isHi
                ? 'कैमरा ब्लॉक (Settings)'
                : 'Camera Blocked'
              : isDenied
                ? isHi
                  ? 'अनुमति अस्वीकृत'
                  : 'Permission Denied'
                : isHi
                  ? 'कैमरा अनुमति तैयार'
                  : 'Camera Permission Ready'}
        </span>
      </div>

      {/* 14-Format Auto-Detection Strip & Optional Strict Format Lock */}
      <div className="bg-white/90 border border-[#CFE2FF] rounded-xl p-2.5 space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
          <span className="font-extrabold text-slate-700">
            {isHi
              ? 'समर्थित फ़ॉर्मेट (ऑटो पहचान · गलत फ़ॉर्मेट ब्लॉक):'
              : 'Supported Formats (Auto-Detect · Unsupported Guard Active):'}
          </span>
          <select
            aria-label={isHi ? 'स्कैनर फ़ॉर्मेट फ़िल्टर' : 'Scanner format filter'}
            value={formatFilter}
            onChange={(e) => {
              const next = e.target.value as 'ALL' | UniversalBarcodeFormat;
              setFormatFilter(next);
              setUnsupportedWarning('');
              if (cameraActive) {
                stopCamera();
              }
            }}
            className="px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 text-[10px] font-bold text-[#1565C0] outline-none cursor-pointer"
          >
            <option value="ALL">
              {isHi ? 'सभी 14 फ़ॉर्मेट (Auto)' : 'All 14 Formats (Auto)'}
            </option>
            {ALL_SUPPORTED_BARCODE_FORMATS.map((fmt) => (
              <option key={fmt} value={fmt}>
                {fmt}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap gap-1">
          {ALL_SUPPORTED_BARCODE_FORMATS.map((fmt) => {
            const isActiveFmt = activeDetectedFormat === fmt || formatFilter === fmt;
            return (
              <span
                key={fmt}
                className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${
                  isActiveFmt
                    ? 'bg-[#1565C0] text-white border-[#1565C0]'
                    : 'bg-slate-50 text-slate-600 border-slate-200'
                }`}
              >
                {fmt}
              </span>
            );
          })}
        </div>
      </div>

      {/* Live Video Scanner Viewport */}
      <div className="relative rounded-2xl overflow-hidden bg-slate-950 border border-slate-800">
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          className={`w-full h-56 sm:h-64 object-cover ${cameraActive ? 'block' : 'hidden'}`}
        />

        {cameraActive ? (
          <>
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
              <div className="w-64 sm:w-72 h-32 rounded-xl border-2 border-emerald-400/90 shadow-[0_0_0_9999px_rgba(2,6,23,0.42)] relative">
                <div className="absolute inset-x-2 top-1/2 h-0.5 bg-rose-500/90 shadow-[0_0_8px_#f43f5e]" />
                <span className="absolute -bottom-6 inset-x-0 text-center text-[10px] font-bold text-white">
                  {isHi
                    ? '1D बारकोड या 2D QR / Data Matrix को बॉक्स में रखें'
                    : 'Align 1D barcode or 2D QR / Data Matrix inside box'}
                </span>
              </div>
            </div>

            <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
              {torchSupported && (
                <button
                  type="button"
                  onClick={() => void toggleTorch()}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                    torchOn ? 'bg-amber-400 text-slate-950' : 'bg-slate-900/80 text-white'
                  }`}
                >
                  <Flashlight className="w-3.5 h-3.5" />
                  <span>{torchOn ? (isHi ? 'फ्लैश चालू' : 'Flash On') : isHi ? 'फ्लैश' : 'Flash'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={stopCamera}
                className="px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <StopCircle className="w-3.5 h-3.5" />
                <span>{isHi ? 'बंद करें' : 'Stop'}</span>
              </button>
            </div>
          </>
        ) : (
          <div className="p-4 sm:p-5 flex flex-col items-center justify-center text-center gap-3 bg-gradient-to-b from-slate-900 to-slate-950 text-white">
            <div className="w-12 h-12 rounded-2xl bg-[#1565C0]/30 border border-blue-400/30 flex items-center justify-center text-blue-300">
              <Barcode className="w-6 h-6" />
            </div>
            <div className="space-y-1 max-w-md">
              <div className="text-xs font-extrabold">
                {isHi
                  ? 'कैमरा, गैलरी फ़ोटो या मैनुअल नंबर/SKU से स्कैन करें'
                  : 'Scan Barcode / QR via Live Camera, Gallery Photo, or Number/SKU'}
              </div>
              <p className="text-[11px] text-slate-300">
                {isHi
                  ? 'EAN-8, EAN-13, UPC-A/E, Code-128/39/93, ITF-14, Codabar, QR, Data Matrix, PDF417 व Aztec समर्थित।'
                  : 'Supports 1D & 2D formats across Android Chrome, PWA, and Desktop.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 w-full">
              {!isPermanentlyDenied && (
                <button
                  type="button"
                  disabled={cameraStarting || lookingUp || decodingImage}
                  onClick={() => void startLiveCamera()}
                  className="min-h-[42px] px-4 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {cameraStarting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : isDenied || isHardwareOrInsecureIssue ? (
                    <RefreshCw className="w-4 h-4" />
                  ) : (
                    <Camera className="w-4 h-4" />
                  )}
                  <span>
                    {cameraStarting
                      ? isHi
                        ? 'कैमरा अनुमति माँग रहे हैं...'
                        : 'Requesting Camera...'
                      : isDenied
                        ? isHi
                          ? 'दोबारा कैमरा अनुमति माँगें'
                          : 'Request Camera Permission Again'
                        : isHi
                          ? 'लाइव कैमरा चालू करें'
                          : 'Start Live Camera'}
                  </span>
                </button>
              )}

              {isPermanentlyDenied && (
                <>
                  <button
                    type="button"
                    onClick={handleOpenAppSettings}
                    className="min-h-[42px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Settings className="w-4 h-4" />
                    <span>{isHi ? 'App / Browser Settings खोलें' : 'Open App Settings'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={cameraStarting || lookingUp}
                    onClick={() => void startLiveCamera()}
                    className="min-h-[42px] px-3.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>{isHi ? 'फिर से जाँचें' : 'Retry Camera'}</span>
                  </button>
                </>
              )}

              {/* Gallery Upload (always available, zero camera permission needed) */}
              <label className="min-h-[42px] px-3.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer">
                {decodingImage ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ImageIcon className="w-4 h-4" />
                )}
                <span>
                  {decodingImage
                    ? isHi
                      ? 'स्कैन हो रहा है...'
                      : 'Reading Photo...'
                    : isHi
                      ? 'गैलरी से फ़ोटो चुनें'
                      : 'Gallery Photo Upload'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={decodingImage || lookingUp}
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleDecodeFromImageFile(f);
                    e.currentTarget.value = '';
                  }}
                />
              </label>

              {/* Android Native Camera Intent Fallback */}
              <label className="min-h-[42px] px-3.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer">
                <Camera className="w-4 h-4" />
                <span>{isHi ? 'कैमरे से फ़ोटो लें' : 'Snap Barcode Photo'}</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  disabled={decodingImage || lookingUp}
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleDecodeFromImageFile(f);
                    e.currentTarget.value = '';
                  }}
                />
              </label>
            </div>
          </div>
        )}
      </div>

      {/* Explicit Unsupported Format Guard Warning */}
      {unsupportedWarning && (
        <div
          role="alert"
          className="rounded-2xl p-3 bg-rose-50 border border-rose-300 text-rose-900 text-xs font-bold flex items-start gap-2"
        >
          <ShieldAlert className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">{unsupportedWarning}</div>
        </div>
      )}

      {/* Camera Permission Denied / Permanently Denied Recovery Panel */}
      {(cameraError || isPermanentlyDenied || isDenied) && !cameraActive && (
        <div
          className={`rounded-2xl p-3.5 border space-y-2.5 ${
            isPermanentlyDenied
              ? 'bg-amber-50 border-amber-300 text-amber-950'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-start gap-2">
            {isPermanentlyDenied ? (
              <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1 flex-1 min-w-0">
              <div className="text-xs font-extrabold">
                {cameraErrorTitle ||
                  (isPermanentlyDenied
                    ? isHi
                      ? 'कैमरा अनुमति स्थायी रूप से ब्लॉक है'
                      : 'Camera Permission Permanently Denied'
                    : isHi
                      ? 'कैमरा अनुमति अस्वीकृत'
                      : 'Camera Permission Denied')}
              </div>
              <p className="text-[11px] leading-relaxed">
                {cameraError ||
                  (isHi
                    ? 'आप नीचे दोबारा अनुमति माँग सकते हैं, गैलरी फ़ोटो अपलोड कर सकते हैं, या बारकोड/SKU नंबर दर्ज कर सकते हैं।'
                    : 'You can retry permission, upload a barcode photo from Gallery, or enter barcode/SKU manually below.')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isPermanentlyDenied &&
              permissionState !== 'insecure_context' &&
              permissionState !== 'unsupported' && (
                <button
                  type="button"
                  disabled={cameraStarting}
                  onClick={() => void startLiveCamera()}
                  className="min-h-[36px] px-3 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{isHi ? 'दोबारा अनुमति माँगें' : 'Request Permission Again'}</span>
                </button>
              )}

            <button
              type="button"
              onClick={handleOpenAppSettings}
              className="min-h-[36px] px-3 rounded-xl bg-white hover:bg-amber-100 border border-amber-300 text-amber-950 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>{isHi ? 'App Settings मार्गदर्शिका खोलें' : 'Open App Settings Guide'}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                void syncPermissionState().then((st) => {
                  if (st === 'granted' || st === 'prompt') void startLiveCamera();
                })
              }
              className="min-h-[36px] px-3 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{isHi ? 'सेटिंग्स के बाद रिफ्रेश करें' : 'Refresh Permission'}</span>
            </button>
          </div>

          {showSettingsGuide && (
            <div className="rounded-xl bg-white border border-amber-200 p-3 space-y-2 text-[11px] text-slate-700">
              <div className="font-extrabold text-slate-900 flex items-center gap-1.5">
                <Settings className="w-3.5 h-3.5 text-[#1565C0]" />
                <span>
                  {isAndroid
                    ? isHi
                      ? 'Android Chrome / App Settings में Camera चालू करने के चरण:'
                      : 'How to Enable Camera in Android Chrome / App Settings:'
                    : isHi
                      ? 'Chrome Browser Settings में Camera चालू करने के चरण:'
                      : 'How to Enable Camera in Chrome Site Settings:'}
                </span>
              </div>
              <ol className="list-decimal pl-4 space-y-1 leading-relaxed">
                <li>
                  {isStandalone
                    ? isHi
                      ? 'फ़ोन की Settings → Apps → OPM MART → Permissions → Camera खोलकर "Allow while using the app" चुनें।'
                      : 'Open Phone Settings → Apps → OPM MART → Permissions → Camera → select "Allow while using the app".'
                    : isAndroid
                      ? isHi
                        ? 'Chrome के एड्रेस बार में बाईं ओर 🔒 (Lock / Tune) आइकन दबाएँ → Permissions → Camera → "Allow" चुनें।'
                        : 'Tap the 🔒 (Lock / Site Settings) icon in Chrome address bar → Permissions → Camera → set to "Allow".'
                      : isHi
                        ? 'ब्राउज़र एड्रेस बार में 🔒 आइकन पर क्लिक करें → Camera → Allow चुनें और पेज रीलोड करें।'
                        : 'Click the 🔒 icon next to the address bar → Camera → select Allow, then click Retry Camera.'}
                </li>
                {isAndroid && (
                  <li>
                    {isHi
                      ? 'यदि Chrome में भी ब्लॉक दिखे: Phone Settings → Apps → Chrome → Permissions → Camera → Allow करें।'
                      : 'If still blocked at OS level: Phone Settings → Apps → Chrome → Permissions → Camera → Allow.'}
                  </li>
                )}
                <li>
                  {isHi
                    ? 'अधिकांश मोबाइल पर बिना Live Permission के भी ऊपर "गैलरी से फ़ोटो चुनें" या "कैमरे से फ़ोटो लें" और नीचे मैनुअल नंबर हमेशा काम करता है।'
                    : 'Gallery Photo Upload, Snap Barcode Photo, and Manual Entry below always work without live camera permissions.'}
                </li>
              </ol>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {typeof window !== 'undefined' && (
                  <button
                    type="button"
                    onClick={() => void handleCopyText('url', window.location.origin)}
                    className="px-2.5 py-1.5 rounded-lg bg-[#EAF3FF] hover:bg-[#DCEBFF] text-[#1565C0] font-bold text-[10px] flex items-center gap-1 cursor-pointer"
                  >
                    {copiedKey === 'url' ? (
                      <Check className="w-3 h-3" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>
                      {copiedKey === 'url'
                        ? isHi
                          ? 'लिंक कॉपी हुआ ✓'
                          : 'Copied Site URL ✓'
                        : isHi
                          ? 'Site URL कॉपी करें'
                          : 'Copy Site URL'}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleCopyText('chrome', 'chrome://settings/content/camera')}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-[10px] flex items-center gap-1 cursor-pointer"
                >
                  {copiedKey === 'chrome' ? (
                    <Check className="w-3 h-3" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  <span>
                    {copiedKey === 'chrome'
                      ? isHi
                        ? 'कॉपी हुआ ✓'
                        : 'Copied ✓'
                      : 'chrome://settings/content/camera'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Manual Barcode / SKU Input + Lookup Trigger */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Keyboard className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            inputMode="text"
            value={barcodeValue}
            onChange={(e) => {
              setUnsupportedWarning('');
              onBarcodeChange(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (barcodeValue.trim().length >= 3) {
                  handleManualLookup();
                }
              }
            }}
            placeholder={
              isHi
                ? 'बारकोड, SKU या QR कोड दर्ज करें (जैसे 8901058851234 या OPM-SKU)'
                : 'Enter barcode, SKU, or QR payload (e.g. 8901058851234 or OPM-SKU)'
            }
            className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-bold text-slate-900 outline-none focus:border-[#1565C0] tabular-nums"
          />
        </div>
        <button
          type="button"
          disabled={lookingUp || barcodeValue.trim().length < 3}
          onClick={handleManualLookup}
          className="min-h-[42px] px-4 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
        >
          {lookingUp ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Search className="w-4 h-4" />
          )}
          <span>
            {lookingUp
              ? isHi
                ? 'खोज रहे हैं...'
                : 'Searching...'
              : isHi
                ? lookupBtnHi || 'प्रोडक्ट / SKU खोजें'
                : lookupBtnEn || 'Lookup Barcode / SKU'}
          </span>
        </button>
      </div>

      {scanHint && !cameraError && (
        <div className="text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2">
          <span>{scanHint}</span>
          {activeDetectedFormat && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-emerald-300 text-[10px] font-extrabold text-emerald-900">
              <Tag className="w-3 h-3" />
              <span>{activeDetectedFormat}</span>
            </span>
          )}
        </div>
      )}

      {lookupError && (
        <div className="text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
          {lookupError}
        </div>
      )}

      {duplicateMatchSlot}

      {/* Found vs Not-Found Result Card */}
      {lookupResult && !lookingUp && (
        <div
          className={`rounded-2xl p-3.5 border space-y-2.5 ${
            lookupResult.found
              ? 'bg-emerald-50/80 border-emerald-300 text-emerald-950'
              : 'bg-amber-50 border-amber-300 text-amber-950'
          }`}
        >
          {lookupResult.found && lookupResult.product ? (
            <div className="flex items-start gap-3">
              {lookupResult.product.imageUrl && (
                <img
                  src={lookupResult.product.imageUrl}
                  alt={lookupResult.product.productName}
                  referrerPolicy="no-referrer"
                  className="w-14 h-14 rounded-xl object-contain bg-white border border-emerald-200 shrink-0"
                />
              )}
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5 text-xs font-extrabold text-emerald-900">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span className="truncate">{lookupResult.product.productName}</span>
                  {lookupResult.format && (
                    <span className="px-1.5 py-0.5 rounded bg-white border border-emerald-200 text-[10px] font-bold text-emerald-800">
                      {lookupResult.format}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-emerald-900/90">
                  {[
                    lookupResult.product.brand,
                    lookupResult.product.category,
                    lookupResult.product.weight || lookupResult.product.quantity,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                <p className="text-[10px] font-semibold text-emerald-800">
                  {lookupResult.message}
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-start gap-2 text-xs font-bold">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <div>
                    {isHi
                      ? `बारकोड ${lookupResult.barcode} (${lookupResult.format}) डेटाबेस में नहीं मिला`
                      : `Product not found for ${lookupResult.format} (${lookupResult.barcode})`}
                  </div>
                  <p className="text-[11px] font-medium text-amber-900 mt-0.5">
                    {isHi
                      ? onFallbackToPhoto || onFallbackToManual
                        ? 'यह बारकोड फॉर्म में सुरक्षित कर लिया गया है। अब फ़ोटो खींचकर AI से जानकारी भरें, हाथ से एंट्री करें, या किसी मौजूदा प्रोडक्ट से लिंक करें।'
                        : 'यह बारकोड नंबर सुरक्षित है। आप दूसरा नाम लिखकर या मैनुअल खोज कर सकते हैं।'
                      : onFallbackToPhoto || onFallbackToManual
                        ? 'This barcode is saved in the form. Use Photo + AI Auto Fill, Manual Entry, or link it to an existing Firebase product below.'
                        : 'You can refine the search manually or try another barcode photo.'}
                  </p>
                </div>
              </div>

              {(onFallbackToPhoto || onFallbackToManual) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {onFallbackToPhoto && (
                    <button
                      type="button"
                      onClick={() => onFallbackToPhoto(lookupResult.barcode)}
                      className="min-h-[42px] px-3 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>
                        {isHi ? 'PHOTO + AI Auto Fill चुनें' : 'Switch to PHOTO + AI Auto Fill'}
                      </span>
                    </button>
                  )}
                  {onFallbackToManual && (
                    <button
                      type="button"
                      onClick={() => onFallbackToManual(lookupResult.barcode)}
                      className="min-h-[42px] px-3 rounded-xl bg-white hover:bg-amber-100 border border-amber-300 text-amber-950 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <PenLine className="w-4 h-4" />
                      <span>{isHi ? 'MANUAL एंट्री से भरें' : 'Switch to MANUAL Entry'}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {linkToProductSlot}
      {customSkuSlot}
    </div>
  );
};
