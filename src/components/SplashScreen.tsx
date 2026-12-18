import React, { useEffect, useState } from 'react';
import { OPM_LOGO_PNG_FALLBACK, OPM_LOGO_SRC } from './Illustrations';
import { useLanguage } from '../i18n';

interface SplashScreenProps {
  onFinish: () => void;
  totalDurationMs?: number;
  readyToDismiss?: boolean;
}

const FADE_DURATION_MS = 220;

export const SplashScreen: React.FC<SplashScreenProps> = ({
  onFinish,
  totalDurationMs = 550,
  readyToDismiss = false,
}) => {
  const { t } = useLanguage();
  const [logoSrc, setLogoSrc] = useState(OPM_LOGO_SRC);
  const [logoFailed, setLogoFailed] = useState(false);
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const effectiveTotal = prefersReducedMotion
      ? Math.min(totalDurationMs, 260)
      : readyToDismiss
        ? Math.min(totalDurationMs, 420)
        : totalDurationMs;
    const exitStartMs = Math.max(160, effectiveTotal - FADE_DURATION_MS);

    const exitTimer = window.setTimeout(() => {
      setExiting(true);
    }, exitStartMs);

    const finishTimer = window.setTimeout(() => {
      onFinish();
    }, effectiveTotal);

    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(finishTimer);
    };
  }, [onFinish, totalDurationMs, readyToDismiss]);

  return (
    <div
      role="status"
      aria-label={t('brand.fullName')}
      className={`opm-splash-root fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden select-none px-6 ${
        exiting ? 'opm-splash-exit' : ''
      }`}
    >
      {/* Subtle radial studio lighting (blue & soft white ambient layers) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opm-splash-ambient-bg"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute w-[360px] h-[360px] sm:w-[460px] sm:h-[460px] rounded-full opm-splash-blue-halo"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute w-[230px] h-[230px] sm:w-[280px] sm:h-[280px] rounded-full opm-splash-white-halo"
      />

      {/* Center 3D Logo Stage + Brand + Tagline + Progress Indicator */}
      <div className="relative z-10 flex flex-col items-center text-center max-w-sm w-full">
        {/* 3D Logo Reveal Container */}
        <div className="relative flex items-center justify-center w-40 h-40 sm:w-48 sm:h-48">
          {/* Glowing Blue & White Orbital Light Rings */}
          <div
            aria-hidden="true"
            className="absolute inset-1 rounded-full opm-splash-ring-outer"
          />
          <div
            aria-hidden="true"
            className="absolute inset-4 rounded-full opm-splash-ring-inner"
          />

          {/* 3D Animated Logo Medallion */}
          <div className="opm-splash-logo-3d relative w-28 h-28 sm:w-32 sm:h-32 rounded-[28px] bg-white flex items-center justify-center p-3.5 shadow-[0_18px_50px_rgba(37,99,235,0.48),0_0_36px_rgba(255,255,255,0.55)] ring-1 ring-white/80">
            {!logoFailed ? (
              <img
                src={logoSrc}
                alt={t('brand.fullName')}
                width={120}
                height={88}
                decoding="sync"
                fetchPriority="high"
                referrerPolicy="no-referrer"
                onError={() => {
                  if (logoSrc !== OPM_LOGO_PNG_FALLBACK) {
                    setLogoSrc(OPM_LOGO_PNG_FALLBACK);
                  } else {
                    setLogoFailed(true);
                  }
                }}
                className="w-full h-full object-contain mix-blend-multiply"
              />
            ) : (
              <div className="w-full h-full rounded-2xl bg-gradient-to-br from-[#0B3EC6] to-[#F97316] text-white font-display font-extrabold text-4xl flex items-center justify-center">
                M
              </div>
            )}
          </div>
        </div>

        {/* Brand Name */}
        <h1 className="opm-splash-title mt-3 font-display font-extrabold tracking-tight text-3xl sm:text-4xl leading-none flex items-baseline justify-center gap-2">
          <span className="text-white drop-shadow-[0_2px_12px_rgba(255,255,255,0.3)]">{t('brand.prefix')}</span>
          <span className="text-[#FB923C] drop-shadow-[0_2px_14px_rgba(249,115,22,0.35)]">{t('brand.suffix')}</span>
        </h1>

        {/* Tagline */}
        <p className="opm-splash-tagline mt-2.5 text-xs sm:text-sm font-semibold tracking-wide text-blue-100/95 text-balance">
          {t('brand.taglineFull')}
        </p>

        {/* Smooth GPU-composited Loading Indicator */}
        <div
          aria-hidden="true"
          className="opm-splash-loader-wrap mt-6 w-44 sm:w-52 h-1 rounded-full bg-white/15 overflow-hidden relative"
        >
          <div className="opm-splash-loader-bar absolute inset-0 rounded-full" />
        </div>
      </div>
    </div>
  );
};
