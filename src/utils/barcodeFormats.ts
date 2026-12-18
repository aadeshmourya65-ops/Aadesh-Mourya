export type UniversalBarcodeFormat =
  | 'EAN-8'
  | 'EAN-13'
  | 'UPC-A'
  | 'UPC-E'
  | 'Code-128'
  | 'Code-39'
  | 'Code-93'
  | 'ITF'
  | 'ITF-14'
  | 'Codabar'
  | 'QR Code'
  | 'Data Matrix'
  | 'PDF417'
  | 'Aztec';

export const ALL_SUPPORTED_BARCODE_FORMATS: readonly UniversalBarcodeFormat[] = [
  'EAN-8',
  'EAN-13',
  'UPC-A',
  'UPC-E',
  'Code-128',
  'Code-39',
  'Code-93',
  'ITF',
  'ITF-14',
  'Codabar',
  'QR Code',
  'Data Matrix',
  'PDF417',
  'Aztec',
] as const;

export const NATIVE_BARCODE_DETECTOR_FORMATS = [
  'ean_8',
  'ean_13',
  'upc_a',
  'upc_e',
  'code_128',
  'code_39',
  'code_93',
  'itf',
  'codabar',
  'qr_code',
  'data_matrix',
  'pdf417',
  'aztec',
] as const;

export const ZXING_BARCODE_FORMAT_KEYS = [
  'EAN_8',
  'EAN_13',
  'UPC_A',
  'UPC_E',
  'CODE_128',
  'CODE_39',
  'CODE_93',
  'ITF',
  'CODABAR',
  'QR_CODE',
  'DATA_MATRIX',
  'PDF_417',
  'AZTEC',
] as const;

export interface ParsedBarcodePayload {
  rawValue: string;
  lookupCode: string;
  sku?: string;
  productId?: string;
  shopId?: string;
  productName?: string;
  gs1Gtin?: string;
  isStructuredPayload: boolean;
}

export interface UniversalBarcodeValidationResult {
  supported: boolean;
  valid: boolean;
  format?: UniversalBarcodeFormat;
  rawFormat?: string;
  code: string;
  normalizedCode: string;
  checkDigitValid?: boolean;
  payload: ParsedBarcodePayload;
  errorHi?: string;
  errorEn?: string;
}

/**
 * Normalizes any barcode or SKU for case-insensitive exact matching without spaces.
 */
export function normalizeBarcodeOrSku(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/\s+/g, '')
    .toUpperCase()
    .slice(0, 64);
}

/**
 * Standard GS1 Modulo-10 Check Digit check for EAN-8, UPC-A (12), EAN-13, and ITF-14 / GTIN-14.
 */
export function verifyGs1CheckDigit(digits: string): boolean {
  if (!/^\d{8}$|^\d{12}$|^\d{13}$|^\d{14}$/.test(digits)) return false;
  const nums = digits.split('').map((ch) => Number(ch));
  const check = nums[nums.length - 1];
  const bodyReversed = nums.slice(0, -1).reverse();
  let sum = 0;
  for (let i = 0; i < bodyReversed.length; i++) {
    sum += bodyReversed[i] * (i % 2 === 0 ? 3 : 1);
  }
  const expected = (10 - (sum % 10)) % 10;
  return expected === check;
}

/**
 * Expands 8-digit UPC-E (0/1 + 6 digits + check digit) into 12-digit UPC-A and verifies check digit.
 */
export function expandUpcEToUpcA(upceRaw: string): string | null {
  const digits = String(upceRaw || '').trim();
  if (!/^[01]\d{7}$/.test(digits)) return null;
  const sys = digits[0];
  const d1 = digits[1];
  const d2 = digits[2];
  const d3 = digits[3];
  const d4 = digits[4];
  const d5 = digits[5];
  const d6 = digits[6];
  const check = digits[7];

  let body = '';
  if (d6 === '0' || d6 === '1' || d6 === '2') {
    body = `${sys}${d1}${d2}${d6}0000${d3}${d4}${d5}`;
  } else if (d6 === '3') {
    body = `${sys}${d1}${d2}${d3}00000${d4}${d5}`;
  } else if (d6 === '4') {
    body = `${sys}${d1}${d2}${d3}${d4}00000${d5}`;
  } else {
    body = `${sys}${d1}${d2}${d3}${d4}${d5}0000${d6}`;
  }

  const candidateUpcA = `${body}${check}`;
  return verifyGs1CheckDigit(candidateUpcA) ? candidateUpcA : null;
}

/**
 * Strictly maps a raw symbology string from Native BarcodeDetector, ZXing BarcodeFormat,
 * or client metadata into one of the 14 allowed formats.
 * Anything unrecognized (e.g. RSS_14, MAXICODE, UPC_EAN_EXTENSION, MICRO_QR_CODE, unknown)
 * is explicitly rejected so unsupported formats are NEVER silently misidentified.
 */
export function mapSymbologyToSupportedFormat(
  rawSymbology: string | number | undefined | null,
  codeValue?: string
): {
  supported: boolean;
  format?: UniversalBarcodeFormat;
  rawLabel: string;
} {
  if (rawSymbology === undefined || rawSymbology === null || rawSymbology === '') {
    return { supported: false, rawLabel: 'unknown' };
  }

  // Handle numeric ZXing BarcodeFormat enum indices cleanly if passed as number
  const zxingNumericMap: Record<number, UniversalBarcodeFormat> = {
    0: 'Aztec',
    1: 'Codabar',
    2: 'Code-39',
    3: 'Code-93',
    4: 'Code-128',
    5: 'Data Matrix',
    6: 'EAN-8',
    7: 'EAN-13',
    8: 'ITF',
    10: 'PDF417',
    11: 'QR Code',
    14: 'UPC-A',
    15: 'UPC-E',
  };

  if (typeof rawSymbology === 'number' || /^\d+$/.test(String(rawSymbology).trim())) {
    const idx = Number(rawSymbology);
    const mapped = zxingNumericMap[idx];
    if (!mapped) {
      return { supported: false, rawLabel: `ZXing#${idx}` };
    }
    if (mapped === 'ITF' && codeValue && /^\d{14}$/.test(codeValue.trim())) {
      return { supported: true, format: 'ITF-14', rawLabel: String(rawSymbology) };
    }
    return { supported: true, format: mapped, rawLabel: String(rawSymbology) };
  }

  const normalized = String(rawSymbology)
    .trim()
    .toLowerCase()
    .replace(/[\s\-]+/g, '_');

  const trimmedVal = String(codeValue || '').trim();

  switch (normalized) {
    case 'ean_8':
    case 'ean8':
      return { supported: true, format: 'EAN-8', rawLabel: String(rawSymbology) };
    case 'ean_13':
    case 'ean13':
      return { supported: true, format: 'EAN-13', rawLabel: String(rawSymbology) };
    case 'upc_a':
    case 'upca':
      return { supported: true, format: 'UPC-A', rawLabel: String(rawSymbology) };
    case 'upc_e':
    case 'upce':
      return { supported: true, format: 'UPC-E', rawLabel: String(rawSymbology) };
    case 'code_128':
    case 'code128':
    case 'code_128_/_sku':
    case 'custom_sku':
      return { supported: true, format: 'Code-128', rawLabel: String(rawSymbology) };
    case 'code_39':
    case 'code39':
      return { supported: true, format: 'Code-39', rawLabel: String(rawSymbology) };
    case 'code_93':
    case 'code93':
      return { supported: true, format: 'Code-93', rawLabel: String(rawSymbology) };
    case 'itf':
      return {
        supported: true,
        format: /^\d{14}$/.test(trimmedVal) ? 'ITF-14' : 'ITF',
        rawLabel: String(rawSymbology),
      };
    case 'itf_14':
    case 'itf14':
    case 'gtin_14':
      return { supported: true, format: 'ITF-14', rawLabel: String(rawSymbology) };
    case 'codabar':
      return { supported: true, format: 'Codabar', rawLabel: String(rawSymbology) };
    case 'qr_code':
    case 'qrcode':
    case 'qr':
      return { supported: true, format: 'QR Code', rawLabel: String(rawSymbology) };
    case 'data_matrix':
    case 'datamatrix':
      return { supported: true, format: 'Data Matrix', rawLabel: String(rawSymbology) };
    case 'pdf_417':
    case 'pdf417':
      return { supported: true, format: 'PDF417', rawLabel: String(rawSymbology) };
    case 'aztec':
      return { supported: true, format: 'Aztec', rawLabel: String(rawSymbology) };
    default:
      return { supported: false, rawLabel: String(rawSymbology) };
  }
}

/**
 * Extracts structured product identifiers from 2D codes (QR Code, Data Matrix, PDF417, Aztec)
 * such as GS1 Digital Links, GS1 (01) GTINs, JSON payloads, or OPM MART SKU links.
 */
export function extractStructuredBarcodePayload(rawValue: string): ParsedBarcodePayload {
  const trimmed = String(rawValue || '').trim();
  const base: ParsedBarcodePayload = {
    rawValue: trimmed,
    lookupCode: trimmed.slice(0, 64),
    isStructuredPayload: false,
  };
  if (!trimmed) return base;

  // 1. JSON QR / Data Matrix payload
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const obj = JSON.parse(trimmed) as Record<string, unknown>;
      const bc = typeof obj.barcode === 'string' ? obj.barcode.trim() : '';
      const sku = typeof obj.sku === 'string' ? obj.sku.trim() : '';
      const pid =
        typeof obj.productId === 'string'
          ? obj.productId.trim()
          : typeof obj.id === 'string'
            ? obj.id.trim()
            : '';
      const shopId = typeof obj.shopId === 'string' ? obj.shopId.trim() : '';
      const productName =
        typeof obj.name === 'string'
          ? obj.name.trim()
          : typeof obj.productName === 'string'
            ? obj.productName.trim()
            : '';
      const resolved = bc || sku || pid;
      if (resolved) {
        return {
          rawValue: trimmed,
          lookupCode: resolved.slice(0, 64),
          sku: sku ? sku.slice(0, 64) : undefined,
          productId: pid ? pid.slice(0, 128) : undefined,
          shopId: shopId ? shopId.slice(0, 128) : undefined,
          productName: productName ? productName.slice(0, 120) : undefined,
          isStructuredPayload: true,
        };
      }
    } catch {
      // Not valid JSON
    }
  }

  // 2. GS1 AI (01)14-digit GTIN in Data Matrix / QR / Code-128
  const gs1AiMatch = trimmed.match(/(?:\(01\)|\x1d?01)(\d{14})/);
  if (gs1AiMatch && gs1AiMatch[1]) {
    const gtin14 = gs1AiMatch[1];
    const gtin13 = gtin14.startsWith('0') ? gtin14.slice(1) : gtin14;
    return {
      rawValue: trimmed,
      lookupCode: gtin13,
      gs1Gtin: gtin14,
      isStructuredPayload: true,
    };
  }

  // 3. URL / OPM QR / GS1 Digital Link (?barcode=..., ?sku=..., /01/0890...)
  if (/^[a-zA-Z][a-zA-Z0-9+\-.]*:\/\//.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const qBarcode = (
        parsed.searchParams.get('barcode') ||
        parsed.searchParams.get('ean') ||
        parsed.searchParams.get('gtin') ||
        ''
      ).trim();
      const qSku = (parsed.searchParams.get('sku') || '').trim();
      const qPid = (
        parsed.searchParams.get('productId') ||
        parsed.searchParams.get('pid') ||
        ''
      ).trim();
      const qShop = (parsed.searchParams.get('shopId') || '').trim();
      const gs1Path = parsed.pathname.match(/\/01\/(\d{8,14})/);
      const gs1Digits = gs1Path?.[1]
        ? gs1Path[1].length === 14 && gs1Path[1].startsWith('0')
          ? gs1Path[1].slice(1)
          : gs1Path[1]
        : '';

      const lookupCode = (qBarcode || gs1Digits || qSku || qPid).slice(0, 64);
      if (lookupCode) {
        return {
          rawValue: trimmed,
          lookupCode,
          sku: qSku ? qSku.slice(0, 64) : undefined,
          productId: qPid ? qPid.slice(0, 128) : undefined,
          shopId: qShop ? qShop.slice(0, 128) : undefined,
          gs1Gtin: gs1Path?.[1],
          isStructuredPayload: true,
        };
      }
    } catch {
      // Ignore malformed URL
    }
  }

  // 4. Key-value multi-line QR (e.g. BARCODE:8901058851238\nSKU:OPM-12)
  const kvBarcode = trimmed.match(/(?:BARCODE|EAN|UPC)\s*[:=]\s*([A-Za-z0-9\-_.]+)/i)?.[1];
  const kvSku = trimmed.match(/SKU\s*[:=]\s*([A-Za-z0-9\-_.]+)/i)?.[1];
  if (kvBarcode || kvSku) {
    return {
      rawValue: trimmed,
      lookupCode: (kvBarcode || kvSku || '').slice(0, 64),
      sku: kvSku ? kvSku.slice(0, 64) : undefined,
      isStructuredPayload: true,
    };
  }

  return base;
}

/**
 * Validates and classifies a scanned OR manually entered barcode/SKU across all 14 formats.
 * Rejects unsupported symbologies and invalid GS1 check digits rather than silently misidentifying them.
 */
export function validateAndClassifyUniversalBarcode(
  rawInput: string,
  options?: {
    declaredSymbology?: string | number | null;
    strictManualFormat?: UniversalBarcodeFormat;
  }
): UniversalBarcodeValidationResult {
  const rawTrimmed = String(rawInput || '').trim();
  const declared = options?.strictManualFormat
    ? { supported: true, format: options.strictManualFormat, rawLabel: options.strictManualFormat }
    : options?.declaredSymbology !== undefined && options?.declaredSymbology !== null
      ? mapSymbologyToSupportedFormat(options.declaredSymbology, rawTrimmed)
      : null;

  // Reject explicitly declared unsupported format (Requirement #10)
  if (declared && !declared.supported) {
    return {
      supported: false,
      valid: false,
      rawFormat: declared.rawLabel,
      code: rawTrimmed.slice(0, 64),
      normalizedCode: normalizeBarcodeOrSku(rawTrimmed),
      payload: extractStructuredBarcodePayload(rawTrimmed),
      errorHi: `असमर्थित बारकोड फ़ॉर्मेट (${declared.rawLabel})। केवल समर्थित 14 फ़ॉर्मेट (EAN-8, EAN-13, UPC-A, UPC-E, Code-128/39/93, ITF/ITF-14, Codabar, QR, Data Matrix, PDF417, Aztec) स्वीकार किए जाते हैं।`,
      errorEn: `Unsupported barcode symbology (${declared.rawLabel}). Only the 14 supported formats (EAN-8/13, UPC-A/E, Code-128/39/93, ITF/ITF-14, Codabar, QR, Data Matrix, PDF417, Aztec) are accepted.`,
    };
  }

  const payload = extractStructuredBarcodePayload(rawTrimmed);
  const code = payload.lookupCode.replace(/\s+/g, '').slice(0, 64);
  const normalizedCode = normalizeBarcodeOrSku(code);

  if (!rawTrimmed || code.length < 3) {
    return {
      supported: declared ? declared.supported : true,
      valid: false,
      format: declared?.format,
      rawFormat: declared?.rawLabel,
      code,
      normalizedCode,
      payload,
      errorHi: 'कृपया कम से कम 3 अक्षरों/अंकों का मान्य बारकोड या SKU स्कैन/दर्ज करें।',
      errorEn: 'Please scan or enter a valid barcode or SKU (at least 3 characters).',
    };
  }

  // Control characters reject guard
  if (/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(code)) {
    return {
      supported: false,
      valid: false,
      rawFormat: declared?.rawLabel || 'binary',
      code,
      normalizedCode,
      payload,
      errorHi: 'बारकोड में अमान्य/असमर्थित बाइनरी कैरेक्टर मिले हैं।',
      errorEn: 'Barcode payload contains unsupported control/binary characters.',
    };
  }

  let resolvedFormat: UniversalBarcodeFormat | undefined = declared?.format;

  // Manual entry format inference (strict rules; no wildcard garbage acceptance)
  if (!resolvedFormat) {
    if (payload.isStructuredPayload) {
      resolvedFormat = 'QR Code';
    } else if (/^\d{13}$/.test(code)) {
      resolvedFormat = 'EAN-13';
    } else if (/^\d{14}$/.test(code)) {
      resolvedFormat = 'ITF-14';
    } else if (/^\d{12}$/.test(code)) {
      resolvedFormat = 'UPC-A';
    } else if (/^\d{8}$/.test(code)) {
      resolvedFormat = verifyGs1CheckDigit(code) ? 'EAN-8' : 'UPC-E';
    } else if (/^\d{6,7}$/.test(code)) {
      resolvedFormat = 'UPC-E';
    } else if (/^\d{4,18}$/.test(code) && code.length % 2 === 0 && code.length !== 10) {
      // Allow even-length numeric ITF or Code-128 SKU; verify GS1 formats strictly below
      resolvedFormat = 'ITF';
    } else if (/^[ABCD][0-9\-$:/.+]+[ABCD]$/i.test(code)) {
      resolvedFormat = 'Codabar';
    } else if (/^[A-Z0-9\-_.:/$+%]+$/i.test(code)) {
      resolvedFormat = 'Code-128';
    } else {
      return {
        supported: false,
        valid: false,
        rawFormat: 'unsupported-characters',
        code,
        normalizedCode,
        payload,
        errorHi:
          'यह कोड समर्थित बारकोड/SKU मानक से मेल नहीं खाता। कृपया सही बारकोड, SKU या QR कोड उपयोग करें।',
        errorEn:
          'Entered value does not match any supported barcode/SKU character standard.',
      };
    }
  }

  // Format-specific structural & checksum validation (prevents silent false positives)
  if (resolvedFormat === 'EAN-13') {
    if (!/^\d{13}$/.test(code) || !verifyGs1CheckDigit(code)) {
      return {
        supported: true,
        valid: false,
        format: 'EAN-13',
        code,
        normalizedCode,
        checkDigitValid: false,
        payload,
        errorHi: `EAN-13 चेक डिजिट (${code}) अमान्य है — कृपया दोबारा साफ़ स्कैन करें या अंक जाँचें।`,
        errorEn: `Invalid EAN-13 check digit (${code}). Rescan cleanly or verify digits.`,
      };
    }
    return {
      supported: true,
      valid: true,
      format: 'EAN-13',
      code,
      normalizedCode,
      checkDigitValid: true,
      payload,
    };
  }

  if (resolvedFormat === 'EAN-8') {
    if (!/^\d{8}$/.test(code) || !verifyGs1CheckDigit(code)) {
      return {
        supported: true,
        valid: false,
        format: 'EAN-8',
        code,
        normalizedCode,
        checkDigitValid: false,
        payload,
        errorHi: `EAN-8 चेक डिजिट (${code}) अमान्य है।`,
        errorEn: `Invalid EAN-8 check digit (${code}).`,
      };
    }
    return {
      supported: true,
      valid: true,
      format: 'EAN-8',
      code,
      normalizedCode,
      checkDigitValid: true,
      payload,
    };
  }

  if (resolvedFormat === 'UPC-A') {
    if (!/^\d{12}$/.test(code) || !verifyGs1CheckDigit(code)) {
      return {
        supported: true,
        valid: false,
        format: 'UPC-A',
        code,
        normalizedCode,
        checkDigitValid: false,
        payload,
        errorHi: `UPC-A चेक डिजिट (${code}) अमान्य है।`,
        errorEn: `Invalid UPC-A check digit (${code}).`,
      };
    }
    return {
      supported: true,
      valid: true,
      format: 'UPC-A',
      code,
      normalizedCode,
      checkDigitValid: true,
      payload,
    };
  }

  if (resolvedFormat === 'UPC-E') {
    if (/^\d{8}$/.test(code)) {
      const expanded = expandUpcEToUpcA(code);
      if (!expanded) {
        return {
          supported: true,
          valid: false,
          format: 'UPC-E',
          code,
          normalizedCode,
          checkDigitValid: false,
          payload,
          errorHi: `UPC-E कोड (${code}) का चेक डिजिट या प्रारूप अमान्य है।`,
          errorEn: `Invalid UPC-E format or check digit (${code}).`,
        };
      }
      return {
        supported: true,
        valid: true,
        format: 'UPC-E',
        code,
        normalizedCode,
        checkDigitValid: true,
        payload,
      };
    }
    if (!/^\d{6,7}$/.test(code)) {
      return {
        supported: true,
        valid: false,
        format: 'UPC-E',
        code,
        normalizedCode,
        payload,
        errorHi: `UPC-E केवल 6, 7 या 8 अंकों का हो सकता है।`,
        errorEn: `UPC-E must be 6, 7, or 8 digits.`,
      };
    }
    return { supported: true, valid: true, format: 'UPC-E', code, normalizedCode, payload };
  }

  if (resolvedFormat === 'ITF-14') {
    if (!/^\d{14}$/.test(code) || !verifyGs1CheckDigit(code)) {
      return {
        supported: true,
        valid: false,
        format: 'ITF-14',
        code,
        normalizedCode,
        checkDigitValid: false,
        payload,
        errorHi: `ITF-14 (GTIN-14) चेक डिजिट (${code}) अमान्य है।`,
        errorEn: `Invalid ITF-14 GS1 check digit (${code}).`,
      };
    }
    return {
      supported: true,
      valid: true,
      format: 'ITF-14',
      code,
      normalizedCode,
      checkDigitValid: true,
      payload,
    };
  }

  if (resolvedFormat === 'ITF') {
    if (!/^\d+$/.test(code) || code.length < 4 || code.length % 2 !== 0) {
      return {
        supported: true,
        valid: false,
        format: 'ITF',
        code,
        normalizedCode,
        payload,
        errorHi: 'ITF बारकोड में सम (even) संख्या में अंक होने आवश्यक हैं।',
        errorEn: 'ITF barcode requires an even number of numeric digits.',
      };
    }
    return { supported: true, valid: true, format: 'ITF', code, normalizedCode, payload };
  }

  if (resolvedFormat === 'Code-39') {
    if (!/^[0-9A-Z\-. $/+%]+$/i.test(code)) {
      return {
        supported: true,
        valid: false,
        format: 'Code-39',
        code,
        normalizedCode,
        payload,
        errorHi: 'Code-39 में अमान्य कैरेक्टर मिले हैं।',
        errorEn: 'Invalid character for Code-39 format.',
      };
    }
    return { supported: true, valid: true, format: 'Code-39', code, normalizedCode, payload };
  }

  if (resolvedFormat === 'Codabar') {
    if (!/^[A-Da-d]?[0-9\-$:/.+]{2,}[A-Da-d]?$/.test(code)) {
      return {
        supported: true,
        valid: false,
        format: 'Codabar',
        code,
        normalizedCode,
        payload,
        errorHi: 'Codabar प्रारूप अमान्य है।',
        errorEn: 'Invalid Codabar payload.',
      };
    }
    return { supported: true, valid: true, format: 'Codabar', code, normalizedCode, payload };
  }

  // Code-128, Code-93, QR Code, Data Matrix, PDF417, Aztec
  return {
    supported: true,
    valid: true,
    format: resolvedFormat,
    code,
    normalizedCode,
    payload,
  };
}

/**
 * Generates a shop-unique Retailer Custom SKU compatible with Code-128 & QR labels.
 */
export function generateCustomSkuCode(params: {
  shopName?: string;
  category?: string;
  productName?: string;
  existingBarcodesAndSkus?: Set<string> | string[];
}): string {
  const existingSet = new Set<string>();
  if (params.existingBarcodesAndSkus) {
    for (const entry of params.existingBarcodesAndSkus) {
      const n = normalizeBarcodeOrSku(entry);
      if (n) existingSet.add(n);
    }
  }

  const cleanToken = (val: string | undefined, fallback: string, len: number) => {
    const cleaned = String(val || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
    return (cleaned || fallback).slice(0, len);
  };

  const shopCode = cleanToken(params.shopName, 'OPM', 3);
  const catCode = cleanToken(params.category, 'GEN', 3);
  const prodCode = cleanToken(params.productName, 'SKU', 3);

  for (let attempt = 0; attempt < 15; attempt++) {
    const timePart = Date.now().toString(36).toUpperCase().slice(-4);
    const randPart = Math.random().toString(36).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3) || 'X7A';
    const candidate = `OPM-${shopCode}${catCode}-${prodCode}${timePart}${randPart}`.slice(0, 24);
    if (!existingSet.has(candidate)) {
      return candidate;
    }
  }

  return `OPM-${shopCode}-${Date.now().toString(36).toUpperCase()}`;
}

/**
 * Standard ISO/IEC 15417 Code-128 width patterns (values 0..106: 6 module widths b,s,b,s,b,s; 106 = 7 modules).
 */
const CODE128_PATTERNS: readonly string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];

function escapeXmlText(val: string): string {
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Encodes an ASCII string (32..126) into raw Code-128B module bars/spaces and produces a crisp,
 * ISO/IEC 15417 scannable SVG barcode label + data URL.
 */
export function encodeCode128BSvg(
  rawText: string,
  options?: { productTitle?: string; priceLabel?: string }
): {
  cleanValue: string;
  modules: number[];
  svgMarkup: string;
  dataUri: string;
} {
  const sanitized = String(rawText || '')
    .trim()
    .replace(/[^\x20-\x7E]/g, '')
    .slice(0, 48);
  const cleanValue = sanitized || 'OPM-SKU-0001';

  const codes: number[] = [104]; // Start Code B
  let checksum = 104;

  for (let i = 0; i < cleanValue.length; i++) {
    const ascii = cleanValue.charCodeAt(i);
    const val = ascii - 32;
    codes.push(val);
    checksum += val * (i + 1);
  }

  codes.push(checksum % 103);
  codes.push(106); // Stop pattern

  const modules: number[] = [];
  for (const codeVal of codes) {
    const pat = CODE128_PATTERNS[codeVal] || CODE128_PATTERNS[0];
    for (let j = 0; j < pat.length; j++) {
      const width = Number(pat[j]);
      const isBar = j % 2 === 0 ? 1 : 0;
      for (let w = 0; w < width; w++) {
        modules.push(isBar);
      }
    }
  }

  const quietModules = 10;
  const barWidth = 2;
  const barcodeWidth = modules.length * barWidth;
  const svgWidth = barcodeWidth + quietModules * 2 * barWidth;
  const topPadding = options?.productTitle ? 22 : 10;
  const barHeight = 64;
  const svgHeight = topPadding + barHeight + 28;

  // Build compact horizontal rect runs for crisp bars
  const rects: string[] = [];
  let runStart = -1;
  for (let idx = 0; idx <= modules.length; idx++) {
    const bit = idx < modules.length ? modules[idx] : 0;
    if (bit === 1 && runStart === -1) {
      runStart = idx;
    } else if (bit === 0 && runStart !== -1) {
      const x = (quietModules + runStart) * barWidth;
      const w = (idx - runStart) * barWidth;
      rects.push(`<rect x="${x}" y="${topPadding}" width="${w}" height="${barHeight}" fill="#000000"/>`);
      runStart = -1;
    }
  }

  const headerLine = options?.productTitle
    ? `<text x="${svgWidth / 2}" y="15" text-anchor="middle" font-family="ui-sans-serif, system-ui, sans-serif" font-size="11" font-weight="700" fill="#0F172A">${escapeXmlText(options.productTitle.slice(0, 32))}${options.priceLabel ? ` · ${escapeXmlText(options.priceLabel)}` : ''}</text>`
    : '';

  const svgMarkup = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${svgWidth}" height="${svgHeight}" viewBox="0 0 ${svgWidth} ${svgHeight}" role="img" aria-label="SKU Barcode ${escapeXmlText(cleanValue)}">`,
    `<rect width="${svgWidth}" height="${svgHeight}" fill="#FFFFFF"/>`,
    headerLine,
    ...rects,
    `<text x="${svgWidth / 2}" y="${topPadding + barHeight + 18}" text-anchor="middle" font-family="ui-monospace, monospace" font-size="13" font-weight="700" letter-spacing="1.5" fill="#000000">${escapeXmlText(cleanValue)}</text>`,
    `</svg>`,
  ].join('');

  return {
    cleanValue,
    modules,
    svgMarkup,
    dataUri: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`,
  };
}
