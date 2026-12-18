import dns from 'node:dns/promises';
import net from 'node:net';

export interface ExtractedProductLinkContext {
  ok: boolean;
  url: string;
  domain: string;
  title: string;
  summaryText: string;
  warning?: string;
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata',
  '169.254.169.254',
  '::1',
  '0.0.0.0',
]);

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // Carrier-grade NAT
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().replace(/^\[|\]$/g, '').toLowerCase();
  const ver = net.isIP(ip);
  if (ver === 4) {
    return isPrivateOrReservedIpv4(ip);
  }
  if (ver === 6) {
    if (ip === '::1' || ip === '::' || ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe80:')) {
      return true;
    }
    if (ip.startsWith('::ffff:')) {
      const mapped = ip.slice('::ffff:'.length);
      if (net.isIP(mapped) === 4) return isPrivateOrReservedIpv4(mapped);
    }
    return false;
  }
  return true;
}

export async function validateSafePublicProductUrl(rawUrl: string): Promise<URL> {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 500) {
    throw new Error('Please enter a valid Company or Product URL.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid URL format. Please start with https:// or http://');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only https:// or http:// product URLs are supported.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Product URL cannot include login credentials.');
  }

  const host = parsed.hostname.trim().toLowerCase();
  if (
    !host ||
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    throw new Error('Private or internal network URLs are not allowed.');
  }

  if (net.isIP(host) !== 0) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error('Private or local IP URLs are not allowed.');
    }
    return parsed;
  }

  let resolvedAddresses: Array<{ address: string }> = [];
  try {
    resolvedAddresses = await dns.lookup(host, { all: true });
  } catch {
    throw new Error('Could not resolve that website domain. Please check the URL.');
  }

  if (
    resolvedAddresses.length === 0 ||
    resolvedAddresses.some((entry) => isPrivateOrReservedIp(entry.address))
  ) {
    throw new Error('Target website resolved to a restricted network address.');
  }

  return parsed;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_m, code) => {
      const n = Number(code);
      return Number.isFinite(n) && n >= 32 && n < 127 ? String.fromCharCode(n) : ' ';
    });
}

export function extractStructuredTextFromHtml(html: string): {
  title: string;
  summaryText: string;
} {
  const safeHtml = html.slice(0, 450_000);

  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(safeHtml);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1]).replace(/\s+/g, ' ').trim().slice(0, 200) : '';

  const metaParts: string[] = [];
  const metaRegex = /<meta\s+[^>]*>/gi;
  let metaMatch: RegExpExecArray | null;
  while ((metaMatch = metaRegex.exec(safeHtml)) !== null && metaParts.length < 16) {
    const tag = metaMatch[0];
    const nameMatch = /(?:name|property)=["']([^"']+)["']/i.exec(tag);
    const contentMatch = /content=["']([\s\S]*?)["']/i.exec(tag);
    if (nameMatch && contentMatch) {
      const k = nameMatch[1].toLowerCase();
      if (
        k === 'description' ||
        k === 'keywords' ||
        k === 'og:title' ||
        k === 'og:description' ||
        k === 'og:site_name' ||
        k === 'product:brand'
      ) {
        const val = decodeHtmlEntities(contentMatch[1]).replace(/\s+/g, ' ').trim();
        if (val) metaParts.push(`${k}: ${val.slice(0, 400)}`);
      }
    }
  }

  const ldJsonBlocks: string[] = [];
  const ldRegex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let ldMatch: RegExpExecArray | null;
  while ((ldMatch = ldRegex.exec(safeHtml)) !== null && ldJsonBlocks.length < 4) {
    const rawJson = ldMatch[1].trim();
    if (!rawJson || rawJson.length > 20_000) continue;
    try {
      const parsed = JSON.parse(rawJson) as unknown;
      const sanitized = JSON.stringify(parsed);
      if (/Product|Brand|weight|material|model|sku|description/i.test(sanitized)) {
        ldJsonBlocks.push(sanitized.slice(0, 2800));
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }

  const bodyOnly = safeHtml
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/(p|div|li|tr|td|th|h1|h2|h3|h4|section|article|br)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  const plainBody = decodeHtmlEntities(bodyOnly)
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim()
    .slice(0, 6500);

  const combined = [
    title ? `Page Title: ${title}` : '',
    metaParts.length > 0 ? `Meta Info:\n${metaParts.join('\n')}` : '',
    ldJsonBlocks.length > 0 ? `Product Structured Data:\n${ldJsonBlocks.join('\n')}` : '',
    plainBody ? `Visible Page Content:\n${plainBody}` : '',
  ]
    .filter(Boolean)
    .join('\n\n')
    .slice(0, 10_000);

  return { title, summaryText: combined };
}

export async function fetchSafeProductLinkContext(
  rawUrl: string
): Promise<ExtractedProductLinkContext> {
  let currentUrl = await validateSafePublicProductUrl(rawUrl);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);

  try {
    let response: Response | null = null;
    for (let redirectHop = 0; redirectHop <= 2; redirectHop += 1) {
      response = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (compatible; OPMMartCatalogAssistant/1.0; +https://opmmart.app)',
          Accept: 'text/html,application/xhtml+xml,text/plain;q=0.8',
          'Accept-Language': 'en-IN,en;q=0.9,hi;q=0.8',
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const locationHeader = response.headers.get('location');
        if (!locationHeader || redirectHop === 2) {
          return {
            ok: false,
            url: currentUrl.toString(),
            domain: currentUrl.hostname,
            title: '',
            summaryText: '',
            warning: 'Website redirected too many times. Photos or manual entry can still be used.',
          };
        }
        const resolvedNext = new URL(locationHeader, currentUrl).toString();
        currentUrl = await validateSafePublicProductUrl(resolvedNext);
        continue;
      }
      break;
    }

    if (!response || !response.ok) {
      return {
        ok: false,
        url: currentUrl.toString(),
        domain: currentUrl.hostname,
        title: '',
        summaryText: '',
        warning: `Could not read details from ${currentUrl.hostname} (HTTP ${response?.status ?? 'error'}).`,
      };
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (
      contentType &&
      !contentType.includes('text/html') &&
      !contentType.includes('application/xhtml+xml') &&
      !contentType.includes('text/plain') &&
      !contentType.includes('application/json')
    ) {
      return {
        ok: false,
        url: currentUrl.toString(),
        domain: currentUrl.hostname,
        title: '',
        summaryText: '',
        warning: `URL ${currentUrl.hostname} does not point to a readable product webpage.`,
      };
    }

    const reader = response.body?.getReader();
    let htmlText = '';
    if (reader) {
      const decoder = new TextDecoder('utf-8', { fatal: false });
      let bytesRead = 0;
      while (bytesRead < 450_000) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          bytesRead += value.byteLength;
          htmlText += decoder.decode(value, { stream: true });
        }
      }
      htmlText += decoder.decode();
    } else {
      htmlText = (await response.text()).slice(0, 450_000);
    }

    const extracted = extractStructuredTextFromHtml(htmlText);
    if (!extracted.summaryText || extracted.summaryText.length < 30) {
      return {
        ok: false,
        url: currentUrl.toString(),
        domain: currentUrl.hostname,
        title: extracted.title,
        summaryText: '',
        warning: `No readable product text found at ${currentUrl.hostname}.`,
      };
    }

    return {
      ok: true,
      url: currentUrl.toString(),
      domain: currentUrl.hostname,
      title: extracted.title,
      summaryText: extracted.summaryText,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to fetch URL';
    return {
      ok: false,
      url: currentUrl.toString(),
      domain: currentUrl.hostname,
      title: '',
      summaryText: '',
      warning:
        msg.includes('abort') || msg.includes('Timeout')
          ? `Timeout while reading ${currentUrl.hostname}.`
          : msg,
    };
  } finally {
    clearTimeout(timeout);
  }
}
