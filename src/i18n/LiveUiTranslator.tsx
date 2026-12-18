import React, { useEffect, useRef } from 'react';
import { SHOP_CATEGORIES } from '../utils/shopCategories';
import type { LanguageCode } from './languages';
import { getLoadedLocaleBundle, subscribeLocaleLoads } from './localeRegistry';
import { en } from './translations/en';
import type { LocaleBundle } from './translations/localeTypes';

type TranslatableAttr = 'placeholder' | 'title' | 'aria-label';
const TRANSLATABLE_ATTRS: TranslatableAttr[] = ['placeholder', 'title', 'aria-label'];

const SKIP_TEXT_PARENT_SELECTOR =
  'script, style, noscript, svg, code, pre, kbd, textarea, input, select, option, [data-no-translate="true"], .leaflet-control-attribution';
const SKIP_ATTR_ANCESTOR_SELECTOR = '[data-no-translate="true"], .leaflet-control-attribution';

interface CompiledLookup {
  exact: Map<string, string>;
  lower: Map<string, string>;
}

const lookupCache = new Map<LanguageCode, CompiledLookup>();

function buildLookup(code: LanguageCode, bundle: LocaleBundle): CompiledLookup {
  const cached = lookupCache.get(code);
  if (cached) return cached;

  const exact = new Map<string, string>();
  const lower = new Map<string, string>();

  const register = (source: string, target: string | undefined) => {
    const src = source.trim();
    const dst = (target || '').trim();
    if (!src || !dst || src === dst) return;
    if (!exact.has(src)) {
      exact.set(src, dst);
    }
    if (src.length >= 3) {
      const lc = src.toLowerCase();
      if (!lower.has(lc)) {
        lower.set(lc, dst);
      }
    }
  };

  // 1. High-priority explicit UI phrases
  for (const [src, dst] of Object.entries(bundle.phrases)) {
    register(src, dst);
  }

  // 2. Shop category IDs mapped via English display names
  for (const cat of SHOP_CATEGORIES) {
    const localized = bundle.categories[cat.id];
    if (localized) {
      register(cat.nameEn, localized);
      register(cat.displayValue, localized);
    }
  }

  // 3. Product category & unit maps
  for (const [src, dst] of Object.entries(bundle.categories)) {
    if (!/^[a-z_]+$/.test(src)) {
      register(src, dst);
    }
  }
  for (const [src, dst] of Object.entries(bundle.units)) {
    register(src, dst);
  }

  // 4. Static strings from full English translation dictionary
  for (const [key, enVal] of Object.entries(en) as Array<[keyof typeof en, string]>) {
    if (!enVal || enVal.includes('{')) continue;
    const translated = bundle.dict[key];
    if (translated) {
      register(enVal, translated);
    }
  }

  const compiled = { exact, lower };
  lookupCache.set(code, compiled);
  return compiled;
}

function lookupDirect(trimmed: string, lookup: CompiledLookup): string | null {
  const exactHit = lookup.exact.get(trimmed);
  if (exactHit) return exactHit;
  if (trimmed.length >= 3) {
    const lowerHit = lookup.lower.get(trimmed.toLowerCase());
    if (lowerHit) return lowerHit;
  }
  return null;
}

function translateString(raw: string, lookup: CompiledLookup): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length < 2) return null;
  // Skip numbers, currency amounts, URLs, emails, phone numbers, GST/IFSC codes
  if (/^[\d\s.,₹+%/-]+$/.test(trimmed)) return null;
  if (/^(https?:\/\/|mailto:|tel:|\+91[\s-\d]+)$/i.test(trimmed)) return null;

  const leadingWs = raw.slice(0, raw.length - raw.trimStart().length);
  const trailingWs = raw.slice(raw.trimEnd().length);

  const direct = lookupDirect(trimmed, lookup);
  if (direct) {
    return `${leadingWs}${direct}${trailingWs}`;
  }

  // Strip common trailing punctuation/markers and retry
  const punctMatch = trimmed.match(/^(.+?)(\s*(?::|\*|→|»|«|\.{3}))$/);
  if (punctMatch) {
    const core = punctMatch[1].trim();
    const suffix = punctMatch[2];
    const hit = lookupDirect(core, lookup);
    if (hit) {
      return `${leadingWs}${hit}${suffix}${trailingWs}`;
    }
  }

  // Strip surrounding parentheses
  if (trimmed.startsWith('(') && trimmed.endsWith(')') && trimmed.length > 4) {
    const inner = trimmed.slice(1, -1).trim();
    const hit = lookupDirect(inner, lookup);
    if (hit) {
      return `${leadingWs}(${hit})${trailingWs}`;
    }
  }

  // Common numeric patterns ("12 Products", "5 Orders", "15 KM")
  const countNounMatch = trimmed.match(
    /^(\d[\d,]*)\s+(Products|Product|Items|Item|Orders|Order|Shops|Shop|Retailers|Retailer|Distributors|Distributor|Customers|Customer|Units|Unit|Reviews|Review|Notifications|Notification|KM|km)$/
  );
  if (countNounMatch) {
    const [, num, noun] = countNounMatch;
    const translatedNoun = lookupDirect(noun, lookup);
    if (translatedNoun) {
      return `${leadingWs}${num} ${translatedNoun}${trailingWs}`;
    }
  }

  return null;
}

export const LiveUiTranslator: React.FC<{ language: LanguageCode }> = ({ language }) => {
  const originalTextMapRef = useRef(new WeakMap<Text, string>());
  const translatedTextMapRef = useRef(new WeakMap<Text, string>());
  const originalAttrMapRef = useRef(new WeakMap<Element, Partial<Record<TranslatableAttr, string>>>());
  const translatedAttrMapRef = useRef(new WeakMap<Element, Partial<Record<TranslatableAttr, string>>>());
  const trackedNodesRef = useRef(new Set<Text>());
  const trackedElsRef = useRef(new Set<Element>());
  const isApplyingRef = useRef(false);

  useEffect(() => {
    if (typeof document === 'undefined' || !document.body) return;

    let rafId: number | null = null;
    let observer: MutationObserver | null = null;

    const restoreAll = () => {
      for (const node of trackedNodesRef.current) {
        if (!node.isConnected) {
          trackedNodesRef.current.delete(node);
          continue;
        }
        const orig = originalTextMapRef.current.get(node);
        const applied = translatedTextMapRef.current.get(node);
        if (orig !== undefined && applied !== undefined && node.nodeValue === applied) {
          node.nodeValue = orig;
        }
        translatedTextMapRef.current.delete(node);
      }

      for (const el of trackedElsRef.current) {
        if (!el.isConnected) {
          trackedElsRef.current.delete(el);
          continue;
        }
        const origAttrs = originalAttrMapRef.current.get(el);
        const appliedAttrs = translatedAttrMapRef.current.get(el);
        if (!origAttrs || !appliedAttrs) continue;
        for (const attr of TRANSLATABLE_ATTRS) {
          const origVal = origAttrs[attr];
          const appliedVal = appliedAttrs[attr];
          if (origVal !== undefined && appliedVal !== undefined && el.getAttribute(attr) === appliedVal) {
            el.setAttribute(attr, origVal);
          }
        }
        translatedAttrMapRef.current.delete(el);
      }
    };

    const processNode = (node: Text, lookup: CompiledLookup) => {
      const parent = node.parentElement;
      if (!parent || parent.closest(SKIP_TEXT_PARENT_SELECTOR)) return;

      const currentVal = node.nodeValue ?? '';
      const lastApplied = translatedTextMapRef.current.get(node);

      let sourceText: string;
      if (lastApplied !== undefined && currentVal === lastApplied) {
        sourceText = originalTextMapRef.current.get(node) ?? currentVal;
      } else {
        sourceText = currentVal;
        originalTextMapRef.current.set(node, currentVal);
        translatedTextMapRef.current.delete(node);
      }

      const nextVal = translateString(sourceText, lookup);
      if (nextVal && nextVal !== sourceText) {
        if (node.nodeValue !== nextVal) {
          node.nodeValue = nextVal;
        }
        translatedTextMapRef.current.set(node, nextVal);
        trackedNodesRef.current.add(node);
      } else if (lastApplied !== undefined && currentVal === lastApplied && node.nodeValue !== sourceText) {
        node.nodeValue = sourceText;
        translatedTextMapRef.current.delete(node);
      }
    };

    const processElementAttrs = (el: Element, lookup: CompiledLookup) => {
      if (el.closest(SKIP_ATTR_ANCESTOR_SELECTOR)) return;
      for (const attr of TRANSLATABLE_ATTRS) {
        const currentVal = el.getAttribute(attr);
        if (!currentVal) continue;

        let origRecord = originalAttrMapRef.current.get(el);
        if (!origRecord) {
          origRecord = {};
          originalAttrMapRef.current.set(el, origRecord);
        }
        let appliedRecord = translatedAttrMapRef.current.get(el);
        if (!appliedRecord) {
          appliedRecord = {};
          translatedAttrMapRef.current.set(el, appliedRecord);
        }

        let sourceVal: string;
        if (appliedRecord[attr] !== undefined && currentVal === appliedRecord[attr]) {
          sourceVal = origRecord[attr] ?? currentVal;
        } else {
          sourceVal = currentVal;
          origRecord[attr] = currentVal;
          delete appliedRecord[attr];
        }

        const nextVal = translateString(sourceVal, lookup);
        if (nextVal && nextVal !== sourceVal) {
          if (el.getAttribute(attr) !== nextVal) {
            el.setAttribute(attr, nextVal);
          }
          appliedRecord[attr] = nextVal;
          trackedElsRef.current.add(el);
        } else if (appliedRecord[attr] !== undefined && currentVal === appliedRecord[attr]) {
          el.setAttribute(attr, sourceVal);
          delete appliedRecord[attr];
        }
      }
    };

    const applyTranslations = () => {
      if (isApplyingRef.current) return;
      isApplyingRef.current = true;
      try {
        if (language === 'en' || language === 'hi') {
          restoreAll();
          return;
        }

        const bundle = getLoadedLocaleBundle(language);
        if (!bundle) return;
        const lookup = buildLookup(language, bundle);

        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
        let current: Node | null = walker.currentNode;
        while (current) {
          if (current.nodeType === Node.TEXT_NODE) {
            processNode(current as Text, lookup);
          } else if (current.nodeType === Node.ELEMENT_NODE) {
            processElementAttrs(current as Element, lookup);
          }
          current = walker.nextNode();
        }
      } finally {
        observer?.takeRecords();
        isApplyingRef.current = false;
      }
    };

    const scheduleApply = () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        applyTranslations();
      });
    };

    applyTranslations();

    const unsubLoads = subscribeLocaleLoads(() => {
      scheduleApply();
    });

    if (language !== 'en' && language !== 'hi') {
      observer = new MutationObserver(() => {
        if (!isApplyingRef.current) {
          scheduleApply();
        }
      });
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: TRANSLATABLE_ATTRS,
      });
    }

    return () => {
      unsubLoads();
      observer?.disconnect();
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [language]);

  return null;
};
