import React from 'react';
import { MaterialCategory } from '../types/opm';
import { useLanguage } from '../i18n';

export const OPM_LOGO_SRC = '/assets/opm-logo.webp';
export const OPM_LOGO_SM_SRC = '/assets/opm-logo-sm.webp';
export const OPM_LOGO_PNG_FALLBACK = '/assets/opm-logo-192.png';

export const OpmLogo: React.FC<{ size?: 'sm' | 'md' | 'lg'; showTagline?: boolean; inverse?: boolean }> = ({
  size = 'md',
  showTagline = false,
  inverse = false,
}) => {
  const { t } = useLanguage();
  const [imgSrc, setImgSrc] = React.useState(size === 'sm' ? OPM_LOGO_SM_SRC : OPM_LOGO_SRC);
  const [imgFailed, setImgFailed] = React.useState(false);
  const imgSize =
    size === 'sm' ? 'w-14 h-10' : size === 'lg' ? 'w-28 h-20 sm:w-32 sm:h-24' : 'w-20 h-14';
  const titleSize =
    size === 'sm' ? 'text-xl' : size === 'lg' ? 'text-3xl sm:text-4xl' : 'text-2xl';
  const martSize =
    size === 'sm' ? 'text-lg' : size === 'lg' ? 'text-2xl sm:text-3xl' : 'text-xl';

  return (
    <div className="inline-flex flex-col items-center select-none">
      <div
        className={`flex items-center justify-center ${
          inverse ? 'bg-white rounded-2xl px-2.5 py-1.5 shadow-sm' : ''
        }`}
      >
        {!imgFailed ? (
          <img
            src={imgSrc}
            alt={t('brand.fullName')}
            decoding="async"
            onError={() => {
              if (imgSrc !== OPM_LOGO_PNG_FALLBACK) {
                setImgSrc(OPM_LOGO_PNG_FALLBACK);
              } else {
                setImgFailed(true);
              }
            }}
            className={`${imgSize} object-contain`}
          />
        ) : (
          <div className={`${imgSize} rounded-xl bg-gradient-to-br from-[#0D47A1] to-[#1E88E5] text-white font-display font-extrabold text-lg flex items-center justify-center shadow-xs`}>
            {t('brand.prefix')}
          </div>
        )}
      </div>
      <div className={`font-display font-extrabold tracking-tight leading-none flex items-baseline mt-1 ${titleSize}`}>
        <span className={inverse ? 'text-white' : 'text-[#1338BE]'}>{t('brand.prefix')}</span>
        <span className={`text-[#F97316] ml-1 ${martSize}`}>{t('brand.suffix')}</span>
      </div>
      {showTagline && (
        <div
          className={`mt-1 font-semibold tracking-wide ${
            size === 'sm' ? 'text-[10px]' : 'text-xs'
          } ${inverse ? 'text-blue-100' : 'text-slate-800'}`}
        >
          {t('brand.tagline')}
        </div>
      )}
    </div>
  );
};

export const ConstructionSkylineHero: React.FC = () => (
  <svg viewBox="0 0 360 190" fill="none" className="w-full h-full object-cover" aria-label="Construction skyline with cranes, cement bags, bricks, and steel">
    <defs>
      <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#EFF6FF" />
        <stop offset="65%" stopColor="#DBEAFE" />
        <stop offset="100%" stopColor="#F8FAFC" />
      </linearGradient>
      <linearGradient id="bldgBlue" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#3B82F6" />
        <stop offset="100%" stopColor="#1E3A8A" />
      </linearGradient>
      <linearGradient id="bldgSlate" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#64748B" />
        <stop offset="100%" stopColor="#334155" />
      </linearGradient>
    </defs>

    <rect width="360" height="190" fill="url(#skyGrad)" />

    {/* Soft clouds */}
    <ellipse cx="75" cy="40" rx="45" ry="14" fill="white" fillOpacity="0.8" />
    <ellipse cx="275" cy="34" rx="52" ry="15" fill="white" fillOpacity="0.75" />

    {/* Left Tower Crane */}
    <rect x="64" y="28" width="6" height="125" fill="#F59E0B" />
    <rect x="28" y="34" width="98" height="5" fill="#F59E0B" />
    <line x1="67" y1="20" x2="32" y2="34" stroke="#D97706" strokeWidth="1.5" />
    <line x1="67" y1="20" x2="120" y2="34" stroke="#D97706" strokeWidth="1.5" />
    <rect x="108" y="34" width="12" height="8" fill="#B45309" />
    <line x1="42" y1="39" x2="42" y2="74" stroke="#475569" strokeWidth="1.4" />

    {/* Right Crane */}
    <rect x="292" y="42" width="5" height="112" fill="#FB923C" />
    <rect x="242" y="47" width="84" height="4.5" fill="#FB923C" />
    <line x1="294" y1="34" x2="246" y2="47" stroke="#EA580C" strokeWidth="1.4" />
    <line x1="294" y1="34" x2="322" y2="47" stroke="#EA580C" strokeWidth="1.4" />

    {/* City Skyline Buildings */}
    <rect x="18" y="102" width="34" height="56" rx="2" fill="#CBD5E1" />
    <rect x="86" y="88" width="40" height="70" rx="2" fill="url(#bldgSlate)" />
    <rect x="132" y="64" width="44" height="94" rx="3" fill="url(#bldgBlue)" />
    <rect x="182" y="46" width="50" height="112" rx="3" fill="#1D4ED8" />
    <rect x="238" y="80" width="42" height="78" rx="2" fill="#475569" />
    <rect x="310" y="92" width="38" height="66" rx="2" fill="#94A3B8" />

    {/* Building Windows */}
    {[0, 1, 2, 3, 4, 5].map((r) =>
      [0, 1, 2].map((c) => (
        <rect key={`w1-${r}-${c}`} x={139 + c * 12} y={72 + r * 12} width="7" height="7" rx="1" fill="#BFDBFE" fillOpacity="0.7" />
      ))
    )}
    {[0, 1, 2, 3, 4, 5, 6].map((r) =>
      [0, 1, 2].map((c) => (
        <rect key={`w2-${r}-${c}`} x={190 + c * 13} y={54 + r * 12} width="8" height="8" rx="1" fill="#DBEAFE" fillOpacity="0.85" />
      ))
    )}

    {/* Ground */}
    <rect x="0" y="148" width="360" height="42" fill="#E2E8F0" />
    <rect x="0" y="148" width="360" height="4" fill="#CBD5E1" />

    {/* Left: Stacked Cement Bags */}
    <g transform="translate(14, 126)">
      <rect x="0" y="34" width="66" height="16" rx="4" fill="#E2E8F0" stroke="#94A3B8" strokeWidth="1.2" />
      <rect x="6" y="20" width="66" height="16" rx="4" fill="#F1F5F9" stroke="#94A3B8" strokeWidth="1.2" />
      <rect x="14" y="6" width="64" height="16" rx="4" fill="#F8FAFC" stroke="#94A3B8" strokeWidth="1.2" />
      <rect x="22" y="10" width="48" height="8" rx="1.5" fill="#FACC15" />
      <text x="46" y="16" textAnchor="middle" fontSize="6" fontWeight="bold" fill="#1E293B">CEMENT</text>
      <rect x="14" y="24" width="48" height="8" rx="1.5" fill="#FACC15" />
      <rect x="8" y="38" width="48" height="8" rx="1.5" fill="#EAB308" />
    </g>

    {/* Center: Bundled TMT Steel Bars */}
    <g transform="translate(122, 138)">
      <rect x="0" y="12" width="110" height="22" rx="4" fill="#64748B" />
      {[0, 1, 2, 3, 4].map((i) => (
        <line key={`bar-${i}`} x1="6" y1={16 + i * 4} x2="104" y2={16 + i * 4} stroke="#CBD5E1" strokeWidth="2.2" />
      ))}
      <circle cx="106" cy="23" r="9" fill="#475569" stroke="#CBD5E1" strokeWidth="1.5" />
      <circle cx="104" cy="20" r="2" fill="#E2E8F0" />
      <circle cx="109" cy="22" r="2" fill="#E2E8F0" />
      <circle cx="105" cy="26" r="2" fill="#E2E8F0" />
    </g>

    {/* Right: Pallet of Red Bricks */}
    <g transform="translate(248, 120)">
      <rect x="2" y="46" width="94" height="8" rx="1.5" fill="#A16207" />
      {[0, 1, 2, 3].map((row) =>
        [0, 1, 2, 3].map((col) => (
          <rect
            key={`brk-${row}-${col}`}
            x={4 + col * 22 + (row % 2 === 1 ? 4 : 0)}
            y={4 + row * 10.5}
            width="20"
            height="9"
            rx="1.2"
            fill={col % 2 === 0 ? '#EA580C' : '#C2410C'}
            stroke="#7C2D12"
            strokeWidth="0.7"
          />
        ))
      )}
    </g>
  </svg>
);

export const ShopFrontArtwork: React.FC<{ shopName: string; className?: string }> = ({
  shopName,
  className = 'w-full h-full',
}) => (
  <svg viewBox="0 0 320 170" fill="none" className={className} aria-label={`${shopName} storefront`}>
    <rect width="320" height="170" fill="#E0F2FE" />
    <rect x="0" y="138" width="320" height="32" fill="#CBD5E1" />
    {/* Building body */}
    <rect x="24" y="20" width="272" height="122" rx="6" fill="#F8FAFC" stroke="#94A3B8" strokeWidth="1.5" />
    {/* Signboard */}
    <rect x="34" y="28" width="252" height="42" rx="4" fill="#1E3A8A" />
    <rect x="38" y="32" width="244" height="34" rx="3" fill="#FFFBEB" stroke="#F59E0B" strokeWidth="1.5" />
    <text x="160" y="51" textAnchor="middle" fontSize="15" fontWeight="800" fill="#DC2626" fontFamily="Plus Jakarta Sans, sans-serif">
      {shopName}
    </text>
    <text x="160" y="62" textAnchor="middle" fontSize="7.5" fontWeight="700" fill="#1E3A8A">
      BUILDING MATERIAL • CEMENT • BRICKS • STEEL
    </text>
    {/* Shutters */}
    <rect x="40" y="80" width="70" height="62" fill="#64748B" rx="2" />
    <rect x="125" y="80" width="70" height="62" fill="#475569" rx="2" />
    <rect x="210" y="80" width="70" height="62" fill="#64748B" rx="2" />
    {[0, 1, 2, 3, 4].map((i) => (
      <g key={`shutter-${i}`}>
        <line x1="42" y1={90 + i * 10} x2="108" y2={90 + i * 10} stroke="#94A3B8" strokeWidth="1.5" />
        <line x1="127" y1={90 + i * 10} x2="193" y2={90 + i * 10} stroke="#94A3B8" strokeWidth="1.5" />
        <line x1="212" y1={90 + i * 10} x2="278" y2={90 + i * 10} stroke="#94A3B8" strokeWidth="1.5" />
      </g>
    ))}
    {/* Stacked Display Bags & Bricks */}
    <rect x="46" y="114" width="38" height="28" rx="3" fill="#FACC15" stroke="#CA8A04" />
    <text x="65" y="131" textAnchor="middle" fontSize="6" fontWeight="800" fill="#1E293B">UltraTech</text>
    <rect x="220" y="118" width="44" height="24" rx="2" fill="#EA580C" stroke="#9A3412" />
    <line x1="220" y1="126" x2="264" y2="126" stroke="#7C2D12" strokeWidth="1" />
    <line x1="220" y1="134" x2="264" y2="134" stroke="#7C2D12" strokeWidth="1" />
  </svg>
);

export const MaterialArtwork: React.FC<{ type: MaterialCategory; className?: string }> = ({
  type,
  className = 'w-full h-24',
}) => {
  if (type === 'Cement') {
    return (
      <svg viewBox="0 0 120 90" fill="none" className={className} aria-label="Cement bags">
        <rect width="120" height="90" rx="8" fill="#FEF9C3" />
        <g transform="translate(14, 16)">
          <rect x="6" y="34" width="80" height="22" rx="5" fill="#FACC15" stroke="#CA8A04" strokeWidth="1.5" />
          <rect x="10" y="18" width="76" height="22" rx="5" fill="#FDE047" stroke="#CA8A04" strokeWidth="1.5" />
          <rect x="14" y="2" width="68" height="22" rx="5" fill="#FEF08A" stroke="#CA8A04" strokeWidth="1.5" />
          <rect x="24" y="7" width="48" height="12" rx="2" fill="#1E293B" />
          <text x="48" y="15.5" textAnchor="middle" fontSize="6.5" fontWeight="800" fill="#FACC15">UltraTech</text>
          <text x="48" y="32" textAnchor="middle" fontSize="6" fontWeight="800" fill="#1E293B">CEMENT 50KG</text>
        </g>
      </svg>
    );
  }
  if (type === 'Bricks') {
    return (
      <svg viewBox="0 0 120 90" fill="none" className={className} aria-label="Red clay bricks">
        <rect width="120" height="90" rx="8" fill="#FFF7ED" />
        <g transform="translate(18, 22)">
          {[0, 1, 2].map((row) =>
            [0, 1, 2].map((col) => (
              <rect
                key={`b-${row}-${col}`}
                x={col * 26 + (row % 2 === 1 ? 6 : 0)}
                y={row * 16}
                width="24"
                height="13"
                rx="2"
                fill={col === 1 ? '#EA580C' : '#DC2626'}
                stroke="#7C2D12"
                strokeWidth="1"
              />
            ))
          )}
        </g>
      </svg>
    );
  }
  if (type === 'Steel') {
    return (
      <svg viewBox="0 0 120 90" fill="none" className={className} aria-label="TMT steel bars">
        <rect width="120" height="90" rx="8" fill="#F1F5F9" />
        <g transform="translate(12, 22)">
          {[0, 1, 2, 3, 4].map((i) => (
            <g key={`s-${i}`}>
              <rect x="0" y={i * 9} width="90" height="6.5" rx="3" fill="#64748B" />
              <line x1="6" y1={i * 9 + 2} x2="84" y2={i * 9 + 2} stroke="#CBD5E1" strokeWidth="1.5" strokeDasharray="3 3" />
            </g>
          ))}
          <circle cx="92" cy="21" r="14" fill="#475569" stroke="#94A3B8" strokeWidth="2" />
          <circle cx="88" cy="17" r="3" fill="#E2E8F0" />
          <circle cx="96" cy="17" r="3" fill="#E2E8F0" />
          <circle cx="92" cy="25" r="3" fill="#E2E8F0" />
        </g>
      </svg>
    );
  }
  if (type === 'Sand' || type === 'Aggregate' || type === 'Tiles') {
    return (
      <svg viewBox="0 0 120 90" fill="none" className={className} aria-label="Construction aggregates and sand">
        <rect width="120" height="90" rx="8" fill="#F8FAFC" />
        <path d="M16 70 Q60 16 104 70 Z" fill="#D97706" fillOpacity="0.75" />
        <path d="M26 70 Q60 28 96 70 Z" fill="#F59E0B" fillOpacity="0.85" />
        <circle cx="48" cy="56" r="2.5" fill="#92400E" />
        <circle cx="62" cy="48" r="2" fill="#92400E" />
        <circle cx="71" cy="60" r="2.8" fill="#92400E" />
      </svg>
    );
  }

  const label = (type || 'PRODUCT').slice(0, 14).toUpperCase();
  const isPaint = /paint|primer|putty|distemper|enamel|varnish/i.test(type);
  if (isPaint) {
    return (
      <svg viewBox="0 0 120 90" fill="none" className={className} aria-label={type}>
        <rect width="120" height="90" rx="8" fill="#EAF3FF" />
        <rect x="34" y="22" width="52" height="50" rx="6" fill="#FFFFFF" stroke="#1565C0" strokeWidth="2" />
        <rect x="32" y="18" width="56" height="9" rx="3" fill="#0D47A1" />
        <path d="M40 34 H80 V44 C72 49 66 40 58 46 C50 51 45 43 40 46 Z" fill="#1E88E5" />
        <text x="60" y="61" textAnchor="middle" fontSize="6.5" fontWeight="800" fill="#172B4D">
          {label}
        </text>
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 120 90" fill="none" className={className} aria-label={type || 'Product'}>
      <rect width="120" height="90" rx="8" fill="#EAF3FF" />
      <rect x="28" y="18" width="64" height="52" rx="10" fill="#FFFFFF" stroke="#CFE2FF" strokeWidth="1.5" />
      <rect x="42" y="28" width="36" height="22" rx="5" fill="#1565C0" fillOpacity="0.12" stroke="#1565C0" strokeWidth="1.5" />
      <path d="M50 39 L56 45 L71 32" stroke="#1565C0" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <text x="60" y="61" textAnchor="middle" fontSize="6.2" fontWeight="800" fill="#172B4D">
        {label}
      </text>
    </svg>
  );
};

export const ProjectArtwork: React.FC<{ type: 'dream-home' | 'shop-construction'; className?: string }> = ({
  type,
  className = 'w-full h-36',
}) => {
  if (type === 'dream-home') {
    return (
      <svg viewBox="0 0 320 150" fill="none" className={className} aria-label="Modern Dream Home">
        <defs>
          <linearGradient id="homeSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#BAE6FD" />
            <stop offset="100%" stopColor="#F0F9FF" />
          </linearGradient>
        </defs>
        <rect width="320" height="150" fill="url(#homeSky)" />
        <rect x="0" y="122" width="320" height="28" fill="#86EFAC" />
        <rect x="115" y="122" width="90" height="28" fill="#CBD5E1" />
        {/* Modern 2-Story House */}
        <rect x="46" y="64" width="228" height="62" rx="3" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.5" />
        <rect x="74" y="28" width="172" height="40" rx="2" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1.5" />
        {/* Flat Modern Roof Overhangs */}
        <rect x="64" y="22" width="192" height="8" rx="2" fill="#1E293B" />
        <rect x="38" y="60" width="244" height="7" rx="2" fill="#334155" />
        {/* Warm Accent Wood Panel & Glass Windows */}
        <rect x="90" y="36" width="54" height="24" rx="2" fill="#0EA5E9" fillOpacity="0.65" stroke="#0369A1" />
        <rect x="166" y="36" width="66" height="24" rx="2" fill="#0EA5E9" fillOpacity="0.65" stroke="#0369A1" />
        <rect x="58" y="76" width="48" height="36" rx="2" fill="#38BDF8" fillOpacity="0.55" stroke="#0284C7" />
        <rect x="132" y="78" width="56" height="48" rx="2" fill="#F59E0B" fillOpacity="0.85" />
        <rect x="210" y="76" width="48" height="36" rx="2" fill="#38BDF8" fillOpacity="0.55" stroke="#0284C7" />
        {/* Trees */}
        <circle cx="24" cy="100" r="18" fill="#22C55E" />
        <rect x="22" y="114" width="4" height="14" fill="#78350F" />
        <circle cx="294" cy="98" r="20" fill="#16A34A" />
        <rect x="292" y="114" width="4" height="14" fill="#78350F" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 320 150" fill="none" className={className} aria-label="Shop Construction">
      <rect width="320" height="150" fill="#E0F2FE" />
      <rect x="0" y="124" width="320" height="26" fill="#CBD5E1" />
      <rect x="44" y="32" width="232" height="94" rx="4" fill="#F8FAFC" stroke="#94A3B8" strokeWidth="1.5" />
      <rect x="56" y="42" width="208" height="30" rx="3" fill="#1D4ED8" />
      <text x="160" y="61" textAnchor="middle" fontSize="13" fontWeight="800" fill="#FDE047">COMMERCIAL COMPLEX</text>
      <rect x="56" y="80" width="60" height="46" fill="#64748B" />
      <rect x="130" y="80" width="60" height="46" fill="#475569" />
      <rect x="204" y="80" width="60" height="46" fill="#64748B" />
    </svg>
  );
};

export const UserPortrait: React.FC<{ name: string }> = ({ name }) => {
  const safeName = (name || 'User').trim();
  const initials = safeName
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || 'U';

  return (
    <svg viewBox="0 0 96 96" className="w-full h-full" aria-label={name}>
      <rect width="96" height="96" rx="48" fill="#DBEAFE" />
      <circle cx="48" cy="36" r="18" fill="#FDBA74" />
      {/* Hair */}
      <path d="M30 34 C30 18 66 18 66 34 C62 25 34 25 30 34 Z" fill="#1E293B" />
      {/* Beard / Smile */}
      <path d="M36 42 Q48 55 60 42" stroke="#1E293B" strokeWidth="2.5" fill="none" strokeLinecap="round" />
      {/* Shoulders / Shirt */}
      <path d="M18 92 C18 66 78 66 78 92 Z" fill="#1D4ED8" />
      <path d="M38 68 L48 80 L58 68" fill="#FFFFFF" />
      <title>{initials}</title>
    </svg>
  );
};

export type HomeCategoryVisualKey =
  | 'building_material'
  | 'produce'
  | 'restaurant'
  | 'kirana'
  | 'clothing'
  | 'electronics'
  | 'hardware'
  | 'furniture'
  | 'steel'
  | 'more';

export const HomeHeroConstructionArt: React.FC<{ className?: string }> = ({
  className = 'w-full h-full',
}) => (
  <svg
    viewBox="0 0 260 190"
    fill="none"
    className={className}
    aria-label="Construction engineer with cement bags and red bricks"
  >
    <defs>
      <linearGradient id="heroRightSky" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#CBE5FF" />
        <stop offset="65%" stopColor="#9ED0FF" />
        <stop offset="100%" stopColor="#7BB8F9" />
      </linearGradient>
      <linearGradient id="cementBagGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#E9D6B5" />
        <stop offset="100%" stopColor="#C8AB7D" />
      </linearGradient>
      <linearGradient id="vestGreenGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#D9F99D" />
        <stop offset="100%" stopColor="#84CC16" />
      </linearGradient>
    </defs>

    <rect width="260" height="190" fill="url(#heroRightSky)" />
    {/* Soft sunlight clouds */}
    <ellipse cx="62" cy="34" rx="44" ry="15" fill="#FFFFFF" fillOpacity="0.65" />
    <ellipse cx="145" cy="24" rx="34" ry="12" fill="#FFFFFF" fillOpacity="0.55" />

    {/* Background Under-Construction Building Frame & Crane */}
    <rect x="8" y="38" width="96" height="128" rx="3" fill="#B8C8DA" fillOpacity="0.7" />
    <rect x="16" y="46" width="80" height="120" fill="#D5E1EE" fillOpacity="0.6" />
    {[0, 1, 2, 3, 4].map((row) => (
      <g key={`floor-${row}`}>
        <rect x="14" y={50 + row * 22} width="84" height="4" fill="#7D93AE" />
        {[0, 1, 2].map((col) => (
          <rect
            key={`col-${row}-${col}`}
            x={22 + col * 26}
            y={54 + row * 22}
            width="16"
            height="16"
            rx="1"
            fill="#8AA0BA"
            fillOpacity="0.55"
          />
        ))}
      </g>
    ))}
    {/* Rebar Vertical Rods Top */}
    {[0, 1, 2, 3, 4].map((r) => (
      <rect key={`rebar-top-${r}`} x={112 + r * 6} y="16" width="2.2" height="145" fill="#475569" />
    ))}

    {/* Ground Base */}
    <rect x="0" y="164" width="260" height="26" fill="#C29C6C" fillOpacity="0.45" />

    {/* Cement Bags Stack */}
    <g transform="translate(8, 108)">
      <rect x="2" y="28" width="70" height="30" rx="6" fill="url(#cementBagGrad)" stroke="#9C7B4F" strokeWidth="1.2" />
      <rect x="10" y="10" width="68" height="28" rx="6" fill="#EAD9BC" stroke="#9C7B4F" strokeWidth="1.2" />
      <rect x="18" y="16" width="52" height="14" rx="2" fill="#FFFFFF" fillOpacity="0.55" />
      <text x="44" y="26" textAnchor="middle" fontSize="8" fontWeight="800" fill="#1E3A8A">
        CEMENT
      </text>
      <text x="37" y="47" textAnchor="middle" fontSize="7" fontWeight="800" fill="#334155">
        50 KG
      </text>
    </g>

    {/* Red Bricks Stack */}
    <g transform="translate(68, 128)">
      {[0, 1, 2, 3].map((row) =>
        [0, 1, 2].map((col) => (
          <rect
            key={`hero-brk-${row}-${col}`}
            x={col * 24 + (row % 2 === 1 ? 5 : 0)}
            y={row * 10.5}
            width="22"
            height="9"
            rx="1.5"
            fill={(row + col) % 2 === 0 ? '#E2532B' : '#C9411D'}
            stroke="#7C2D12"
            strokeWidth="0.7"
          />
        ))
      )}
    </g>

    {/* Smiling Engineer / Builder Character */}
    <g transform="translate(142, 22)">
      {/* Back Hair & Neck */}
      <rect x="44" y="68" width="20" height="16" rx="6" fill="#D99B6B" />
      {/* Shirt Torso */}
      <path d="M16 146 C16 92 92 92 92 146 Z" fill="#1E3A8A" />
      {/* Reflective Vest */}
      <path d="M22 86 L42 82 L54 114 L66 82 L86 86 L92 146 L16 146 Z" fill="url(#vestGreenGrad)" />
      {/* Vest Silver Reflective Strips */}
      <rect x="23" y="114" width="22" height="5" rx="1" fill="#F1F5F9" />
      <rect x="63" y="114" width="22" height="5" rx="1" fill="#F1F5F9" />
      <rect x="26" y="128" width="20" height="5" rx="1" fill="#F1F5F9" />
      <rect x="62" y="128" width="20" height="5" rx="1" fill="#F1F5F9" />
      {/* Folded Arms */}
      <rect x="14" y="110" width="80" height="22" rx="11" fill="#2563EB" />
      <rect x="24" y="114" width="60" height="14" rx="7" fill="#E3AA7E" />
      {/* Head */}
      <ellipse cx="54" cy="48" rx="22" ry="26" fill="#E6AE82" />
      {/* Beard & Mustache */}
      <path d="M34 50 C34 72 74 72 74 50 C70 59 63 63 54 63 C45 63 38 59 34 50 Z" fill="#1E293B" />
      {/* Eyes & Eyebrows */}
      <ellipse cx="45" cy="44" rx="2.5" ry="2.2" fill="#0F172A" />
      <ellipse cx="63" cy="44" rx="2.5" ry="2.2" fill="#0F172A" />
      <path d="M40 38 Q45 35 50 38" stroke="#1E293B" strokeWidth="2" strokeLinecap="round" />
      <path d="M58 38 Q63 35 68 38" stroke="#1E293B" strokeWidth="2" strokeLinecap="round" />
      {/* Smile */}
      <path d="M46 54 Q54 60 62 54" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
      {/* Yellow Hardhat */}
      <path d="M28 32 C28 11 80 11 80 32 Z" fill="#FACC15" stroke="#CA8A04" strokeWidth="1.2" />
      <rect x="47" y="12" width="14" height="18" rx="4" fill="#FDE047" />
      <path d="M22 31 Q54 36 86 31 Q88 35 80 36 Q54 40 28 36 Q20 35 22 31 Z" fill="#EAB308" />
    </g>
  </svg>
);

export const HomeCategoryIllustration: React.FC<{
  visualKey: HomeCategoryVisualKey;
  className?: string;
}> = ({ visualKey, className = 'w-12 h-12' }) => {
  switch (visualKey) {
    case 'building_material':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <g transform="translate(6, 12)">
            <rect x="2" y="28" width="22" height="10" rx="2" fill="#DC4A25" stroke="#8F2A12" strokeWidth="1" />
            <rect x="26" y="28" width="22" height="10" rx="2" fill="#E85A34" stroke="#8F2A12" strokeWidth="1" />
            <rect x="8" y="18" width="22" height="10" rx="2" fill="#EA580C" stroke="#8F2A12" strokeWidth="1" />
            <rect x="32" y="18" width="18" height="10" rx="2" fill="#C8401B" stroke="#8F2A12" strokeWidth="1" />
            <rect x="14" y="8" width="22" height="10" rx="2" fill="#F2673E" stroke="#8F2A12" strokeWidth="1" />
            <rect x="19" y="10" width="12" height="3" rx="1" fill="#FDBA74" fillOpacity="0.6" />
          </g>
        </svg>
      );
    case 'produce':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* Leafy greens & veggies */}
          <circle cx="24" cy="22" r="9" fill="#22C55E" />
          <circle cx="34" cy="18" r="8" fill="#16A34A" />
          <circle cx="43" cy="23" r="7" fill="#DC2626" />
          <circle cx="19" cy="27" r="6" fill="#EF4444" />
          <ellipse cx="32" cy="27" rx="8" ry="5.5" fill="#F59E0B" />
          {/* Woven Basket */}
          <path d="M12 28 H52 L47 50 C46 53 43 55 40 55 H24 C21 55 18 53 17 50 Z" fill="#D97706" stroke="#92400E" strokeWidth="1.4" />
          <rect x="10" y="26" width="44" height="5" rx="2.5" fill="#F59E0B" stroke="#92400E" strokeWidth="1.2" />
          <line x1="20" y1="32" x2="22" y2="54" stroke="#92400E" strokeWidth="1.2" />
          <line x1="32" y1="32" x2="32" y2="54" stroke="#92400E" strokeWidth="1.2" />
          <line x1="44" y1="32" x2="42" y2="54" stroke="#92400E" strokeWidth="1.2" />
        </svg>
      );
    case 'restaurant':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* White / Metallic Thali Plate */}
          <circle cx="32" cy="34" r="23" fill="#E2E8F0" stroke="#94A3B8" strokeWidth="1.5" />
          <circle cx="32" cy="34" r="19" fill="#F8FAFC" />
          {/* Top Katori Bowls */}
          <circle cx="23" cy="25" r="5" fill="#EA580C" stroke="#CBD5E1" strokeWidth="1.5" />
          <circle cx="34" cy="22" r="4.5" fill="#FACC15" stroke="#CBD5E1" strokeWidth="1.5" />
          <circle cx="43" cy="27" r="4.5" fill="#16A34A" stroke="#CBD5E1" strokeWidth="1.5" />
          {/* Rice & Roti/Naan */}
          <ellipse cx="26" cy="41" rx="8" ry="6" fill="#FDE68A" stroke="#D97706" strokeWidth="1" />
          <circle cx="40" cy="40" r="6" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="1" />
          <circle cx="39" cy="39" r="2.2" fill="#EA580C" />
        </svg>
      );
    case 'kirana':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* Bottles & Groceries sticking out */}
          <rect x="20" y="13" width="8" height="17" rx="2" fill="#16A34A" />
          <rect x="29" y="10" width="9" height="20" rx="2" fill="#F59E0B" />
          <rect x="39" y="15" width="8" height="15" rx="2" fill="#EF4444" />
          {/* Blue Shopping Basket */}
          <path d="M10 26 H54 L49 51 C48 53 46 54 44 54 H20 C18 54 16 53 15 51 Z" fill="#2563EB" stroke="#1E40AF" strokeWidth="1.4" />
          <rect x="8" y="24" width="48" height="5" rx="2.5" fill="#3B82F6" stroke="#1E40AF" strokeWidth="1.2" />
          <line x1="20" y1="33" x2="21" y2="48" stroke="#93C5FD" strokeWidth="2" strokeLinecap="round" />
          <line x1="32" y1="33" x2="32" y2="48" stroke="#93C5FD" strokeWidth="2" strokeLinecap="round" />
          <line x1="44" y1="33" x2="43" y2="48" stroke="#93C5FD" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'clothing':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* Sky Shirt */}
          <path d="M12 18 L22 14 L27 18 L34 14 L42 18 L45 28 L39 30 L39 48 H15 V30 L9 28 Z" fill="#60A5FA" stroke="#2563EB" strokeWidth="1" />
          {/* Cobalt Shirt */}
          <path d="M22 20 L31 16 L36 20 L42 16 L51 20 L54 30 L48 32 L48 50 H25 V32 L19 30 Z" fill="#2563EB" stroke="#1E40AF" strokeWidth="1" />
          <path d="M31 16 L36 23 L42 16" fill="#FFFFFF" />
        </svg>
      );
    case 'electronics':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* Laptop */}
          <rect x="19" y="15" width="35" height="24" rx="2.5" fill="#1E293B" />
          <rect x="22" y="18" width="29" height="18" rx="1.5" fill="#60A5FA" />
          <path d="M15 39 H57 L53 45 H19 Z" fill="#CBD5E1" stroke="#64748B" strokeWidth="1" />
          {/* Smartphone */}
          <rect x="9" y="21" width="18" height="31" rx="3.5" fill="#0F172A" stroke="#CBD5E1" strokeWidth="1" />
          <rect x="11.5" y="24.5" width="13" height="23" rx="1.5" fill="#38BDF8" />
          <circle cx="18" cy="49.5" r="1" fill="#94A3B8" />
        </svg>
      );
    case 'hardware':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* Yellow Drill */}
          <rect x="11" y="18" width="24" height="12" rx="4" fill="#FACC15" stroke="#B45309" strokeWidth="1.2" />
          <rect x="35" y="21" width="10" height="6" rx="1" fill="#475569" />
          <line x1="45" y1="24" x2="54" y2="24" stroke="#64748B" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M18 30 L14 48 H23 L26 30 Z" fill="#1E293B" />
          <rect x="12" y="47" width="14" height="5" rx="2" fill="#FACC15" stroke="#B45309" strokeWidth="1" />
          {/* Hammer */}
          <rect x="42" y="27" width="5" height="24" rx="2" fill="#D97706" transform="rotate(15 42 27)" />
          <rect x="34" y="23" width="18" height="7" rx="2" fill="#64748B" transform="rotate(15 34 23)" />
        </svg>
      );
    case 'furniture':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* Backrest */}
          <rect x="16" y="14" width="32" height="24" rx="7" fill="#D97706" />
          {/* Seat & Arms */}
          <rect x="10" y="26" width="10" height="20" rx="5" fill="#B45309" />
          <rect x="44" y="26" width="10" height="20" rx="5" fill="#B45309" />
          <rect x="18" y="34" width="28" height="12" rx="4" fill="#F59E0B" />
          {/* Wooden Legs */}
          <rect x="16" y="45" width="4" height="8" rx="1.5" fill="#78350F" />
          <rect x="44" y="45" width="4" height="8" rx="1.5" fill="#78350F" />
        </svg>
      );
    case 'steel':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <g key={`pipe-${i}`} transform={`translate(${8 + i * 3}, ${36 - i * 6})`}>
              <rect x="0" y="0" width="38" height="9" rx="4.5" fill="#94A3B8" stroke="#475569" strokeWidth="1" />
              <ellipse cx="38" cy="4.5" rx="3.2" ry="4.5" fill="#334155" stroke="#CBD5E1" strokeWidth="1" />
            </g>
          ))}
        </svg>
      );
    case 'more':
    default:
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <rect x="8" y="8" width="48" height="48" rx="16" fill="#E0ECFF" />
          <circle cx="22" cy="32" r="4" fill="#1D6FE8" />
          <circle cx="32" cy="32" r="4" fill="#1D6FE8" />
          <circle cx="42" cy="32" r="4" fill="#1D6FE8" />
        </svg>
      );
  }
};

export const Nearby15KmStorefrontArt: React.FC<{ className?: string }> = ({
  className = 'w-14 h-12',
}) => (
  <svg viewBox="0 0 68 58" fill="none" className={className} aria-hidden="true">
    {/* Shop Base */}
    <rect x="10" y="24" width="48" height="28" rx="3" fill="#FFFBEB" stroke="#CBD5E1" strokeWidth="1.5" />
    {/* Windows & Door */}
    <rect x="15" y="31" width="16" height="14" rx="2" fill="#BAE6FD" stroke="#60A5FA" strokeWidth="1.2" />
    <rect x="36" y="31" width="16" height="21" rx="2" fill="#93C5FD" stroke="#2563EB" strokeWidth="1.2" />
    {/* Awning Stripes */}
    <path d="M6 12 H62 L65 24 H3 Z" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="1" />
    <path d="M6 12 H15 L13 24 H3 Z" fill="#DC2626" />
    <path d="M23 12 H33 L32 24 H21 Z" fill="#DC2626" />
    <path d="M41 12 H51 L51 24 H41 Z" fill="#DC2626" />
    <path d="M58 12 H62 L65 24 H59 Z" fill="#DC2626" />
    {/* Awning Scallops */}
    {[0, 1, 2, 3, 4, 5].map((i) => (
      <circle
        key={`sc-${i}`}
        cx={8.5 + i * 10}
        cy="24"
        r="4.5"
        fill={i % 2 === 0 ? '#DC2626' : '#F8FAFC'}
      />
    ))}
  </svg>
);

export const Nearby15KmPinArt: React.FC<{ className?: string }> = ({
  className = 'w-12 h-11',
}) => (
  <svg viewBox="0 0 64 56" fill="none" className={className} aria-hidden="true">
    {/* Stylized Map Card */}
    <path d="M4 38 L22 30 L42 36 L60 28 V48 L42 54 L22 48 L4 54 Z" fill="#DCFCE7" stroke="#93C5FD" strokeWidth="1.2" />
    <path d="M12 48 L48 34" stroke="#FFFFFF" strokeWidth="3.5" strokeLinecap="round" />
    <path d="M26 32 L40 52" stroke="#FDE68A" strokeWidth="2.5" strokeLinecap="round" />
    {/* Red Map Pin */}
    <path
      d="M34 6 C26.8 6 21 11.8 21 19 C21 28.5 34 40 34 40 C34 40 47 28.5 47 19 C47 11.8 41.2 6 34 6 Z"
      fill="#EF4444"
      stroke="#B91C1C"
      strokeWidth="1.5"
    />
    <circle cx="34" cy="18.5" r="5" fill="#FFFFFF" />
  </svg>
);
