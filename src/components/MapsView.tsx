import React, { useEffect, useMemo, useRef, useState } from 'react';
import LeafletRaw from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  CheckCircle2,
  Clock,
  LocateFixed,
  MapPin,
  Navigation,
  Phone,
  Route,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { Shop } from '../types/opm';
import { translateByKey, useLanguage } from '../i18n';
import { resolveApiUrl } from '../utils/apiClient';
import {
  fetchMotorcycleRouteViaServer,
  isValidLatLng,
  MotorcycleRouteResult,
} from '../utils/geoAndPricing';
import {
  getGoogleMapsClientConfig,
  GOOGLE_MAPS_ATTRIBUTION_IDS,
  GoogleMapProviderHost,
} from './GoogleMapShell';

const L =
  (LeafletRaw as unknown as { default?: typeof LeafletRaw }).default ?? LeafletRaw;

const escapeHtml = (val: string): string =>
  val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const GoogleNearbyOverlays: React.FC<{
  customerLat: number;
  customerLng: number;
  hasValidCenter: boolean;
  radiusKm: number;
  shops: Shop[];
  routeCoordinates: Array<[number, number]>;
  recenterNonce: number;
}> = ({
  customerLat,
  customerLng,
  hasValidCenter,
  radiusKm,
  shops,
  routeCoordinates,
  recenterNonce,
}) => {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');
  const coreLib = useMapsLibrary('core');

  useEffect(() => {
    if (!map || !mapsLib || !coreLib) return;
    const overlays: Array<{ setMap: (m: null) => void }> = [];

    if (hasValidCenter) {
      const circle = new mapsLib.Circle({
        map,
        center: { lat: customerLat, lng: customerLng },
        radius: Math.min(15, radiusKm) * 1000,
        strokeColor: '#1565C0',
        strokeOpacity: 0.55,
        strokeWeight: 1.5,
        fillColor: '#1565C0',
        fillOpacity: 0.06,
        clickable: false,
      });
      overlays.push(circle);
    }

    if (routeCoordinates.length > 1) {
      const poly = new mapsLib.Polyline({
        map,
        path: routeCoordinates.map(([lat, lng]) => ({ lat, lng })),
        strokeColor: '#1565C0',
        strokeOpacity: 0.9,
        strokeWeight: 5,
      });
      overlays.push(poly);
    }

    try {
      const bounds = new coreLib.LatLngBounds();
      let count = 0;
      if (hasValidCenter) {
        bounds.extend({ lat: customerLat, lng: customerLng });
        count++;
      }
      if (routeCoordinates.length > 1) {
        routeCoordinates.forEach(([lat, lng]) => {
          bounds.extend({ lat, lng });
          count++;
        });
      } else {
        shops.forEach((s) => {
          if (isValidLatLng(s.lat, s.lng)) {
            bounds.extend({ lat: s.lat, lng: s.lng });
            count++;
          }
        });
      }
      if (count > 1) {
        map.fitBounds(bounds, 36);
      } else if (hasValidCenter) {
        map.panTo({ lat: customerLat, lng: customerLng });
        map.setZoom(13);
      }
    } catch {
      // Ignore transient Google bounds setup errors
    }

    return () => {
      overlays.forEach((o) => {
        try {
          o.setMap(null);
        } catch {
          // Ignore cleanup errors
        }
      });
    };
  }, [
    map,
    mapsLib,
    coreLib,
    hasValidCenter,
    customerLat,
    customerLng,
    radiusKm,
    shops,
    routeCoordinates,
    recenterNonce,
  ]);

  return null;
};

const GoogleDeliveryOverlays: React.FC<{
  shopLat: number;
  shopLng: number;
  customerLat: number;
  customerLng: number;
  liveLat?: number;
  liveLng?: number;
  hasLiveGps: boolean;
  routeCoordinates: Array<[number, number]>;
}> = ({
  shopLat,
  shopLng,
  customerLat,
  customerLng,
  liveLat,
  liveLng,
  hasLiveGps,
  routeCoordinates,
}) => {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');
  const coreLib = useMapsLibrary('core');

  useEffect(() => {
    if (!map || !mapsLib || !coreLib) return;
    let poly: { setMap: (m: null) => void } | null = null;

    if (routeCoordinates.length > 1) {
      poly = new mapsLib.Polyline({
        map,
        path: routeCoordinates.map(([lat, lng]) => ({ lat, lng })),
        strokeColor: '#1565C0',
        strokeOpacity: 0.9,
        strokeWeight: 5,
      });
    }

    try {
      const bounds = new coreLib.LatLngBounds();
      let count = 0;
      if (isValidLatLng(shopLat, shopLng)) {
        bounds.extend({ lat: shopLat, lng: shopLng });
        count++;
      }
      if (isValidLatLng(customerLat, customerLng)) {
        bounds.extend({ lat: customerLat, lng: customerLng });
        count++;
      }
      if (hasLiveGps && liveLat !== undefined && liveLng !== undefined) {
        bounds.extend({ lat: liveLat, lng: liveLng });
        count++;
      }
      if (routeCoordinates.length > 1) {
        routeCoordinates.forEach(([lat, lng]) => bounds.extend({ lat, lng }));
      }
      if (count > 1) {
        map.fitBounds(bounds, 32);
      } else if (isValidLatLng(customerLat, customerLng)) {
        map.panTo({ lat: customerLat, lng: customerLng });
        map.setZoom(13);
      }
    } catch {
      // Ignore transient Google bounds errors
    }

    return () => {
      if (poly) {
        try {
          poly.setMap(null);
        } catch {
          // Ignore cleanup
        }
      }
    };
  }, [
    map,
    mapsLib,
    coreLib,
    shopLat,
    shopLng,
    customerLat,
    customerLng,
    liveLat,
    liveLng,
    hasLiveGps,
    routeCoordinates,
  ]);

  return null;
};

interface NearbyShopsMapProps {
  shops: Shop[];
  selectedShopId: string;
  radiusKm: number;
  centerLabel: string;
  customerLat: number;
  customerLng: number;
  geoapifyConfigured?: boolean;
  onSelectShop: (shop: Shop) => void;
}

const LeafletNearbyViewport: React.FC<{
  shops: Shop[];
  selectedShopId: string;
  radiusKm: number;
  centerLabel: string;
  customerLat: number;
  customerLng: number;
  hasValidCenter: boolean;
  geoapifyConfigured: boolean;
  routeData: MotorcycleRouteResult | null;
  recenterNonce: number;
  onSelectShop: (shop: Shop) => void;
  onErrorChange: (msg: string) => void;
}> = ({
  shops,
  selectedShopId,
  radiusKm,
  centerLabel,
  customerLat,
  customerLng,
  hasValidCenter,
  geoapifyConfigured,
  routeData,
  recenterNonce,
  onSelectShop,
  onErrorChange,
}) => {
  const { language } = useLanguage();
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const layersGroupRef = useRef<L.LayerGroup | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);

  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || mapInstanceRef.current) return;

    const initialCenter: [number, number] = hasValidCenter
      ? [customerLat, customerLng]
      : [22.5937, 78.9629];

    let resizeTimer: ReturnType<typeof setTimeout> | null = null;
    try {
      const map = L.map(container, {
        center: initialCenter,
        zoom: hasValidCenter ? 12 : 4,
        zoomControl: true,
        attributionControl: true,
      });

      const layers = L.layerGroup().addTo(map);
      mapInstanceRef.current = map;
      layersGroupRef.current = layers;
      onErrorChange('');

      resizeTimer = setTimeout(() => {
        try {
          map.invalidateSize();
        } catch {
          // ignore resize errors after unmount
        }
      }, 150);

      return () => {
        if (resizeTimer) clearTimeout(resizeTimer);
        try {
          map.remove();
        } catch {
          // ignore cleanup errors
        }
        mapInstanceRef.current = null;
        layersGroupRef.current = null;
        tileLayerRef.current = null;
      };
    } catch {
      onErrorChange(translateByKey('map.initError', undefined, language));
      return () => {
        if (resizeTimer) clearTimeout(resizeTimer);
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    try {
      if (tileLayerRef.current) {
        map.removeLayer(tileLayerRef.current);
        tileLayerRef.current = null;
      }

      const tiles = geoapifyConfigured
        ? L.tileLayer(resolveApiUrl('/api/geoapify/tile/{z}/{x}/{y}.png'), {
            maxZoom: 19,
            attribution: '&copy; Geoapify &copy; OpenStreetMap contributors',
          })
        : L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '&copy; OpenStreetMap contributors',
          });
      tiles.addTo(map);
      tileLayerRef.current = tiles;
    } catch {
      // Keep base container intact even if tile layer setup fails
    }
  }, [geoapifyConfigured]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    const layers = layersGroupRef.current;
    if (!map || !layers) return;

    layers.clearLayers();
    const boundsPoints: L.LatLngExpression[] = [];

    if (hasValidCenter) {
      const customerLatLng: [number, number] = [customerLat, customerLng];
      boundsPoints.push(customerLatLng);

      const boundary = L.circle(customerLatLng, {
        radius: Math.min(15, radiusKm) * 1000,
        color: '#1565C0',
        weight: 1.5,
        dashArray: '6 6',
        fillColor: '#1565C0',
        fillOpacity: 0.06,
      });
      boundary.addTo(layers);

      const youBadge = translateByKey('common.you', undefined, language);
      const customerIcon = L.divIcon({
        className: 'opm-customer-pin',
        html: `<div style="width:28px;height:28px;border-radius:9999px;background:#1565C0;border:3px solid #FFFFFF;box-shadow:0 4px 10px rgba(0,0,0,0.28);display:flex;align-items:center;justify-content:center;color:#fff;font-weight:800;font-size:10px;">${escapeHtml(youBadge)}</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });

      const yourAreaLabel = translateByKey('home.yourArea', undefined, language);

      L.marker(customerLatLng, { icon: customerIcon })
        .bindPopup(
          `<div style="font-size:12px;line-height:1.4"><strong>${escapeHtml(yourAreaLabel)}</strong><br/>${escapeHtml(centerLabel)}</div>`
        )
        .addTo(layers);
    }

    const kmUnit = translateByKey('common.km', undefined, language);
    const roadLabel = translateByKey('map.roadDistanceLabel', undefined, language);
    const straightLabel = translateByKey('common.straightLine', undefined, language);

    shops.forEach((shop, idx) => {
      if (!isValidLatLng(shop.lat, shop.lng)) return;
      const isActive = shop.id === selectedShopId;
      const pt: [number, number] = [shop.lat, shop.lng];
      boundsPoints.push(pt);
      const hasVerifiedRoad =
        shop.routeStatus === 'verified' && typeof shop.roadDistanceKm === 'number';
      const displayKm =
        typeof shop.straightLineKm === 'number' ? shop.straightLineKm : shop.distanceKm;
      const distBadge = hasVerifiedRoad ? `${shop.roadDistanceKm} ${kmUnit} ${roadLabel}` : straightLabel;

      const shopIcon = L.divIcon({
        className: 'opm-shop-pin',
        html: `<div style="padding:3px 7px;border-radius:10px;background:${isActive ? '#0D47A1' : '#1565C0'};color:#FFFFFF;border:2px solid #FFFFFF;box-shadow:0 4px 10px rgba(15,23,42,0.3);font-weight:700;font-size:11px;white-space:nowrap;transform:translate(-50%,-50%);">#${idx + 1} · ${displayKm} ${escapeHtml(kmUnit)}</div>`,
        iconSize: [10, 10],
        iconAnchor: [0, 0],
      });

      const marker = L.marker(pt, { icon: shopIcon });
      marker.bindPopup(
        `<div style="font-size:12px;line-height:1.4"><strong>${escapeHtml(shop.name)}</strong><br/>${escapeHtml(shop.address)}<br/><span style="color:${hasVerifiedRoad ? '#15803D' : '#1565C0'};font-weight:700;">${displayKm} ${escapeHtml(kmUnit)} ${escapeHtml(distBadge)}</span></div>`
      );
      marker.on('click', () => {
        onSelectShop(shop);
      });
      marker.addTo(layers);
    });

    try {
      if (routeData && routeData.coordinates.length > 1) {
        const polyline = L.polyline(routeData.coordinates, {
          color: '#1565C0',
          weight: 5,
          opacity: 0.9,
        });
        polyline.addTo(layers);
        map.fitBounds(polyline.getBounds(), { padding: [28, 28], maxZoom: 15 });
      } else if (boundsPoints.length > 1) {
        map.fitBounds(L.latLngBounds(boundsPoints), { padding: [32, 32], maxZoom: 14 });
      } else if (hasValidCenter) {
        map.setView([customerLat, customerLng], 12);
      }
    } catch {
      // Ignore transient Leaflet bounds errors while container animates
    }
  }, [
    shops,
    selectedShopId,
    radiusKm,
    centerLabel,
    customerLat,
    customerLng,
    hasValidCenter,
    routeData,
    recenterNonce,
    onSelectShop,
    language,
  ]);

  return <div ref={mapContainerRef} className="w-full h-64 sm:h-72 z-0" />;
};

export const NearbyShopsMap: React.FC<NearbyShopsMapProps> = ({
  shops,
  selectedShopId,
  radiusKm,
  centerLabel,
  customerLat,
  customerLng,
  geoapifyConfigured = true,
  onSelectShop,
}) => {
  const { t } = useLanguage();
  const hasValidCenter = isValidLatLng(customerLat, customerLng);
  const gCfg = getGoogleMapsClientConfig();

  const [routeShopId, setRouteShopId] = useState<string>('');
  const [routeData, setRouteData] = useState<MotorcycleRouteResult | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState('');
  const [mapError, setMapError] = useState('');
  const [recenterNonce, setRecenterNonce] = useState(0);
  const [infoShopId, setInfoShopId] = useState<string | null>(null);

  const selectedShop = useMemo(
    () => shops.find((s) => s.id === selectedShopId) ?? shops[0] ?? null,
    [shops, selectedShopId]
  );

  const infoShop = useMemo(
    () => (infoShopId ? shops.find((s) => s.id === infoShopId) ?? null : null),
    [shops, infoShopId]
  );

  useEffect(() => {
    if (routeShopId && !shops.some((s) => s.id === routeShopId)) {
      setRouteShopId('');
      setRouteData(null);
      setRouteError('');
    }
  }, [shops, routeShopId]);

  useEffect(() => {
    if (!hasValidCenter || !selectedShop || !isValidLatLng(selectedShop.lat, selectedShop.lng)) {
      setRouteData(null);
      setRouteError('');
      return;
    }

    let cancelled = false;
    setRouteShopId(selectedShop.id);
    setRouteError('');
    setRouteLoading(true);

    void fetchMotorcycleRouteViaServer({
      fromLat: customerLat,
      fromLng: customerLng,
      toLat: selectedShop.lat,
      toLng: selectedShop.lng,
    })
      .then((res) => {
        if (!cancelled) {
          setRouteData(res);
          setRouteError('');
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setRouteData(null);
          setRouteError(err instanceof Error ? err.message : t('map.routeAutoFailed'));
        }
      })
      .finally(() => {
        if (!cancelled) setRouteLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedShop?.id, selectedShop?.lat, selectedShop?.lng, customerLat, customerLng, hasValidCenter, t]);

  const handleLoadRoute = async (shop: Shop) => {
    if (!hasValidCenter || !isValidLatLng(shop.lat, shop.lng)) {
      setRouteError(t('map.routeGpsError'));
      return;
    }
    setRouteShopId(shop.id);
    onSelectShop(shop);
    setRouteError('');
    setRouteLoading(true);
    try {
      const res = await fetchMotorcycleRouteViaServer({
        fromLat: customerLat,
        fromLng: customerLng,
        toLat: shop.lat,
        toLng: shop.lng,
      });
      setRouteData(res);
    } catch (err) {
      setRouteData(null);
      setRouteError(err instanceof Error ? err.message : t('map.routeFailed'));
    } finally {
      setRouteLoading(false);
    }
  };

  const leafletFallback = (
    <LeafletNearbyViewport
      shops={shops}
      selectedShopId={selectedShopId}
      radiusKm={radiusKm}
      centerLabel={centerLabel}
      customerLat={customerLat}
      customerLng={customerLng}
      hasValidCenter={hasValidCenter}
      geoapifyConfigured={geoapifyConfigured}
      routeData={routeData}
      recenterNonce={recenterNonce}
      onSelectShop={onSelectShop}
      onErrorChange={setMapError}
    />
  );

  return (
    <div className="bg-white rounded-3xl border border-slate-200 p-4 shadow-sm space-y-3.5">
      <div className="rounded-2xl bg-gradient-to-br from-[#0D47A1] to-[#1565C0] text-white p-4 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <LocateFixed className="w-4 h-4 text-amber-300" />
            <span className="font-display font-bold text-sm">{t('map.liveMapTitle')}</span>
          </div>
          <span className="bg-white/20 text-white text-[11px] font-bold px-2.5 py-0.5 rounded-lg tabular-nums whitespace-nowrap shrink-0">
            {t('map.withinKm', { km: radiusKm })}
          </span>
        </div>

        <p className="text-xs text-blue-100 leading-snug whitespace-normal break-words">
          {t('map.activeArea')} <strong className="text-white">{centerLabel}</strong>
        </p>

        <div className="flex items-center justify-between text-[11px] text-blue-100 pt-1 border-t border-white/15 font-mono-num">
          <span>
            {hasValidCenter
              ? `GPS: ${customerLat.toFixed(5)}, ${customerLng.toFixed(5)}`
              : t('map.waitingGps')}
          </span>
          <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
            <ShieldCheck className="w-3.5 h-3.5" />
            {t('map.verifiedOnly')}
          </span>
        </div>
      </div>

      {/* Interactive Road Map Viewport */}
      <div className="relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-100 isolate">
        <GoogleMapProviderHost fallback={leafletFallback}>
          <div className="w-full h-64 sm:h-72 z-0">
            <GoogleMap
              mapId={gCfg.mapId}
              internalUsageAttributionIds={GOOGLE_MAPS_ATTRIBUTION_IDS}
              defaultCenter={hasValidCenter ? { lat: customerLat, lng: customerLng } : { lat: 28.367, lng: 79.4304 }}
              defaultZoom={hasValidCenter ? 12 : 5}
              gestureHandling="greedy"
              streetViewControl={false}
              mapTypeControl={false}
              fullscreenControl={false}
              className="w-full h-full"
            >
              <GoogleNearbyOverlays
                customerLat={customerLat}
                customerLng={customerLng}
                hasValidCenter={hasValidCenter}
                radiusKm={radiusKm}
                shops={shops}
                routeCoordinates={routeData?.coordinates || []}
                recenterNonce={recenterNonce}
              />
              {hasValidCenter && (
                <AdvancedMarker position={{ lat: customerLat, lng: customerLng }} title={centerLabel}>
                  <Pin background="#1565C0" borderColor="#FFFFFF" glyphColor="#FFFFFF" />
                </AdvancedMarker>
              )}
              {shops.map((shop, idx) => {
                if (!isValidLatLng(shop.lat, shop.lng)) return null;
                const isActive = shop.id === selectedShopId;
                return (
                  <AdvancedMarker
                    key={shop.id}
                    position={{ lat: shop.lat, lng: shop.lng }}
                    title={shop.name}
                    onClick={() => {
                      onSelectShop(shop);
                      setInfoShopId(shop.id);
                    }}
                  >
                    <Pin
                      background={isActive ? '#0D47A1' : '#0EA5E9'}
                      borderColor="#FFFFFF"
                      glyphColor="#FFFFFF"
                      glyphText={`${idx + 1}`}
                    />
                  </AdvancedMarker>
                );
              })}
              {infoShop && isValidLatLng(infoShop.lat, infoShop.lng) && (
                <InfoWindow
                  position={{ lat: infoShop.lat, lng: infoShop.lng }}
                  onCloseClick={() => setInfoShopId(null)}
                >
                  <div className="text-xs leading-snug max-w-[200px]">
                    <div className="font-bold text-slate-900">{infoShop.name}</div>
                    <div className="text-slate-600 mt-0.5">{infoShop.address}</div>
                    <div className="font-bold text-[#1565C0] mt-1">
                      {typeof infoShop.straightLineKm === 'number'
                        ? infoShop.straightLineKm
                        : infoShop.distanceKm}{' '}
                      {t('common.km')}
                    </div>
                  </div>
                </InfoWindow>
              )}
            </GoogleMap>
          </div>
        </GoogleMapProviderHost>

        {mapError && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-100/95 p-4 text-center text-xs font-semibold text-slate-600 z-10">
            {mapError}
          </div>
        )}
        <div className="absolute top-2.5 right-2.5 z-[400] flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setRouteData(null);
              setRecenterNonce((n) => n + 1);
            }}
            className="px-2.5 py-1.5 rounded-lg bg-white/95 hover:bg-white text-slate-800 border border-slate-200 shadow-sm text-[11px] font-bold cursor-pointer whitespace-nowrap"
          >
            {t('map.center15Km')}
          </button>
          {selectedShop && hasValidCenter && (
            <button
              type="button"
              disabled={routeLoading}
              onClick={() => void handleLoadRoute(selectedShop)}
              className="px-2.5 py-1.5 rounded-lg bg-[#1565C0] hover:bg-[#0D47A1] text-white shadow-sm text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <Route className="w-3.5 h-3.5" />
              <span>{routeLoading ? t('map.routing') : t('map.showRoute')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Route Summary */}
      {routeData && selectedShop && (
        <div className="rounded-xl bg-[#EAF3FF] border border-[#CFE2FF] px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
          <div className="min-w-0">
            <div className="font-bold text-[#1565C0] truncate">
              {t('map.routeTo', { shop: selectedShop.name })}
            </div>
            <div className="text-[11px] text-slate-600">
              {t('map.roadRouteShown')}
            </div>
          </div>
          <div className="text-right shrink-0 tabular-nums">
            <div className="font-extrabold text-slate-900">
              {routeData.distanceKm} {t('common.km')}
            </div>
            <div className="text-[11px] font-bold text-[#1565C0]">
              {t('common.minApprox', { mins: routeData.durationMinutes })}
            </div>
          </div>
        </div>
      )}

      {routeError && (
        <p className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-3 py-2 rounded-xl">
          {routeError}
        </p>
      )}

      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-bold text-slate-700">{t('map.nearestShops')}</span>
          <span className="text-slate-500 tabular-nums">{t('map.foundCount', { count: shops.length })}</span>
        </div>

        {shops.length === 0 ? (
          <div className="rounded-2xl bg-slate-50 border border-slate-100 p-4 text-xs text-slate-500 text-center">
            {t('map.noShops', { km: radiusKm })}
          </div>
        ) : (
          <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
            {shops.map((shop, idx) => {
              const active = shop.id === selectedShopId;
              const hasVerifiedRoad =
                shop.routeStatus === 'verified' && typeof shop.roadDistanceKm === 'number';
              const shownKm =
                typeof shop.straightLineKm === 'number' ? shop.straightLineKm : shop.distanceKm;
              return (
                <div
                  key={shop.id}
                  onClick={() => onSelectShop(shop)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectShop(shop);
                    }
                  }}
                  className={`w-full text-left p-3 rounded-2xl border transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                    active
                      ? 'border-[#1565C0] bg-[#EAF3FF]/80'
                      : 'border-slate-200 bg-slate-50/40 hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-extrabold text-[#1565C0] tabular-nums">
                        #{idx + 1}
                      </span>
                      <span className="font-bold text-xs text-slate-900 truncate">{shop.name}</span>
                    </div>
                    <p className="text-[11px] text-slate-500 truncate mt-0.5">{shop.address}</p>
                    <p className="text-[11px] text-slate-600 flex items-center gap-1 mt-0.5 tabular-nums">
                      <Phone className="w-3 h-3 text-slate-400" />
                      <span>{shop.contact}</span>
                    </p>
                  </div>
                  <div className="text-right shrink-0 flex flex-col items-end gap-1">
                    <div className="text-xs font-extrabold text-[#1565C0] tabular-nums">
                      {shownKm} {t('common.km')}{hasVerifiedRoad ? ` (${shop.roadDistanceKm} ${t('common.km')})` : ''}
                    </div>
                    {typeof shop.durationMinutes === 'number' && shop.durationMinutes > 0 && (
                      <div className="text-[10px] font-semibold text-slate-500 inline-flex items-center gap-1 tabular-nums">
                        <Clock className="w-3 h-3" />
                        <span>{t('common.minApprox', { mins: shop.durationMinutes })}</span>
                      </div>
                    )}
                    {hasValidCenter && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleLoadRoute(shop);
                        }}
                        className="px-2 py-1 rounded-lg bg-[#EAF3FF] hover:bg-[#1565C0] text-[#1565C0] hover:text-white text-[10px] font-bold transition-colors cursor-pointer whitespace-nowrap"
                      >
                        {t('map.directions')}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

interface LiveDeliveryMapProps {
  progressStep: number;
  originLabel: string;
  destinationLabel: string;
  distanceKm: number;
  shopLat: number;
  shopLng: number;
  customerLat: number;
  customerLng: number;
  liveLat?: number;
  liveLng?: number;
  liveTrackingActive: boolean;
  geoapifyConfigured?: boolean;
}

const LeafletDeliveryViewport: React.FC<{
  originLabel: string;
  destinationLabel: string;
  shopLat: number;
  shopLng: number;
  customerLat: number;
  customerLng: number;
  liveLat?: number;
  liveLng?: number;
  hasLiveGps: boolean;
  hasValidEndpoints: boolean;
  geoapifyConfigured: boolean;
  routeResult: MotorcycleRouteResult | null;
  onErrorChange: (msg: string) => void;
}> = ({
  originLabel,
  destinationLabel,
  shopLat,
  shopLng,
  customerLat,
  customerLng,
  liveLat,
  liveLng,
  hasLiveGps,
  hasValidEndpoints,
  geoapifyConfigured,
  routeResult,
  onErrorChange,
}) => {
  const { language } = useLanguage();
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const layersGroupRef = useRef<L.LayerGroup | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);

  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || mapInstanceRef.current) return;

    const initialCenter: [number, number] = hasValidEndpoints
      ? [customerLat, customerLng]
      : [22.5937, 78.9629];

    let resizeTimer: ReturnType<typeof setTimeout> | null = null;
    try {
      const map = L.map(container, {
        center: initialCenter,
        zoom: hasValidEndpoints ? 12 : 4,
        zoomControl: true,
      });
      const layers = L.layerGroup().addTo(map);
      mapInstanceRef.current = map;
      layersGroupRef.current = layers;
      onErrorChange('');

      resizeTimer = setTimeout(() => {
        try {
          map.invalidateSize();
        } catch {
          // ignore resize errors
        }
      }, 150);

      return () => {
        if (resizeTimer) clearTimeout(resizeTimer);
        try {
          map.remove();
        } catch {
          // ignore cleanup errors
        }
        mapInstanceRef.current = null;
        layersGroupRef.current = null;
        tileLayerRef.current = null;
      };
    } catch {
      onErrorChange(translateByKey('map.liveInitError', undefined, language));
      return () => {
        if (resizeTimer) clearTimeout(resizeTimer);
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    try {
      if (tileLayerRef.current) {
        map.removeLayer(tileLayerRef.current);
        tileLayerRef.current = null;
      }

      const tiles = geoapifyConfigured
        ? L.tileLayer(resolveApiUrl('/api/geoapify/tile/{z}/{x}/{y}.png'), {
            maxZoom: 19,
            attribution: '&copy; Geoapify &copy; OpenStreetMap contributors',
          })
        : L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '&copy; OpenStreetMap contributors',
          });
      tiles.addTo(map);
      tileLayerRef.current = tiles;
    } catch {
      // ignore tile setup errors
    }
  }, [geoapifyConfigured]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    const layers = layersGroupRef.current;
    if (!map || !layers) return;

    layers.clearLayers();
    const pts: L.LatLngExpression[] = [];

    const pickupLabel = translateByKey('map.pickupShop', undefined, language);
    const deliverySiteLabel = translateByKey('map.deliverySite', undefined, language);

    if (isValidLatLng(shopLat, shopLng)) {
      const sPt: [number, number] = [shopLat, shopLng];
      pts.push(sPt);
      const shopIcon = L.divIcon({
        className: 'opm-delivery-shop',
        html: `<div style="padding:3px 7px;border-radius:10px;background:#1565C0;color:#fff;border:2px solid #fff;font-size:11px;font-weight:700;white-space:nowrap;transform:translate(-50%,-50%);box-shadow:0 3px 8px rgba(0,0,0,0.25);">${escapeHtml(pickupLabel)}</div>`,
        iconSize: [10, 10],
        iconAnchor: [0, 0],
      });
      L.marker(sPt, { icon: shopIcon })
        .bindPopup(`<strong>${escapeHtml(pickupLabel)}</strong><br/>${escapeHtml(originLabel)}`)
        .addTo(layers);
    }

    if (isValidLatLng(customerLat, customerLng)) {
      const cPt: [number, number] = [customerLat, customerLng];
      pts.push(cPt);
      const custIcon = L.divIcon({
        className: 'opm-delivery-cust',
        html: `<div style="padding:3px 7px;border-radius:10px;background:#16A34A;color:#fff;border:2px solid #fff;font-size:11px;font-weight:700;white-space:nowrap;transform:translate(-50%,-50%);box-shadow:0 3px 8px rgba(0,0,0,0.25);">${escapeHtml(deliverySiteLabel)}</div>`,
        iconSize: [10, 10],
        iconAnchor: [0, 0],
      });
      L.marker(cPt, { icon: custIcon })
        .bindPopup(`<strong>${escapeHtml(deliverySiteLabel)}</strong><br/>${escapeHtml(destinationLabel)}`)
        .addTo(layers);
    }

    if (hasLiveGps && liveLat !== undefined && liveLng !== undefined) {
      const lPt: [number, number] = [liveLat, liveLng];
      pts.push(lPt);
      const liveIcon = L.divIcon({
        className: 'opm-delivery-live',
        html: `<div style="padding:3px 7px;border-radius:10px;background:#F59E0B;color:#0F172A;border:2px solid #fff;font-size:11px;font-weight:800;white-space:nowrap;transform:translate(-50%,-50%);box-shadow:0 3px 8px rgba(0,0,0,0.3);">GPS</div>`,
        iconSize: [10, 10],
        iconAnchor: [0, 0],
      });
      L.marker(lPt, { icon: liveIcon }).addTo(layers);
    }

    try {
      if (routeResult && routeResult.coordinates.length > 1) {
        const poly = L.polyline(routeResult.coordinates, {
          color: '#1565C0',
          weight: 5,
          opacity: 0.9,
        });
        poly.addTo(layers);
        map.fitBounds(poly.getBounds(), { padding: [26, 26], maxZoom: 15 });
      } else if (pts.length >= 2) {
        map.fitBounds(L.latLngBounds(pts), { padding: [28, 28], maxZoom: 14 });
      } else if (pts.length === 1) {
        map.setView(pts[0], 13);
      }
    } catch {
      // ignore transient bounds errors
    }
  }, [
    shopLat,
    shopLng,
    customerLat,
    customerLng,
    liveLat,
    liveLng,
    hasLiveGps,
    originLabel,
    destinationLabel,
    routeResult,
    language,
  ]);

  return <div ref={mapContainerRef} className="w-full h-52 sm:h-56 z-0" />;
};

export const LiveDeliveryMap: React.FC<LiveDeliveryMapProps> = ({
  progressStep,
  originLabel,
  destinationLabel,
  distanceKm,
  shopLat,
  shopLng,
  customerLat,
  customerLng,
  liveLat,
  liveLng,
  liveTrackingActive,
  geoapifyConfigured = true,
}) => {
  const { t } = useLanguage();
  const gCfg = getGoogleMapsClientConfig();

  const [routeResult, setRouteResult] = useState<MotorcycleRouteResult | null>(null);
  const [liveRouteError, setLiveRouteError] = useState('');
  const [liveMapError, setLiveMapError] = useState('');

  const hasValidEndpoints =
    isValidLatLng(shopLat, shopLng) && isValidLatLng(customerLat, customerLng);

  const hasLiveGps =
    typeof liveLat === 'number' &&
    typeof liveLng === 'number' &&
    isValidLatLng(liveLat, liveLng);

  const progressPct = Math.min(100, Math.max(10, Math.round(((progressStep + 1) / 5) * 100)));

  useEffect(() => {
    if (!hasValidEndpoints) {
      setRouteResult(null);
      setLiveRouteError('');
      return;
    }
    let cancelled = false;
    setLiveRouteError('');
    void fetchMotorcycleRouteViaServer({
      fromLat: shopLat,
      fromLng: shopLng,
      toLat: customerLat,
      toLng: customerLng,
    })
      .then((res) => {
        if (!cancelled) {
          setRouteResult(res);
          setLiveRouteError('');
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setRouteResult(null);
          setLiveRouteError(err instanceof Error ? err.message : t('map.routeAutoFailed'));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [hasValidEndpoints, shopLat, shopLng, customerLat, customerLng, t]);

  const leafletFallback = (
    <LeafletDeliveryViewport
      originLabel={originLabel}
      destinationLabel={destinationLabel}
      shopLat={shopLat}
      shopLng={shopLng}
      customerLat={customerLat}
      customerLng={customerLng}
      liveLat={liveLat}
      liveLng={liveLng}
      hasLiveGps={hasLiveGps}
      hasValidEndpoints={hasValidEndpoints}
      geoapifyConfigured={geoapifyConfigured}
      routeResult={routeResult}
      onErrorChange={setLiveMapError}
    />
  );

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
          <Navigation className="w-4 h-4 text-[#1565C0]" />
          <span>{t('map.deliveryRoute')}</span>
        </div>
        <span className="text-xs font-extrabold text-[#1565C0] bg-[#EAF3FF] px-2.5 py-0.5 rounded-lg tabular-nums">
          {routeResult
            ? `${routeResult.distanceKm} ${t('common.km')} · ${t('common.minApprox', { mins: routeResult.durationMinutes })}`
            : t('map.distanceBadge', { km: distanceKm })}
        </span>
      </div>

      {/* Interactive Road Route Map */}
      <div className="relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-100 isolate">
        <GoogleMapProviderHost fallback={leafletFallback}>
          <div className="w-full h-52 sm:h-56 z-0">
            <GoogleMap
              mapId={gCfg.mapId}
              internalUsageAttributionIds={GOOGLE_MAPS_ATTRIBUTION_IDS}
              defaultCenter={
                isValidLatLng(customerLat, customerLng)
                  ? { lat: customerLat, lng: customerLng }
                  : { lat: 28.367, lng: 79.4304 }
              }
              defaultZoom={12}
              gestureHandling="greedy"
              streetViewControl={false}
              mapTypeControl={false}
              fullscreenControl={false}
              className="w-full h-full"
            >
              <GoogleDeliveryOverlays
                shopLat={shopLat}
                shopLng={shopLng}
                customerLat={customerLat}
                customerLng={customerLng}
                liveLat={liveLat}
                liveLng={liveLng}
                hasLiveGps={hasLiveGps}
                routeCoordinates={routeResult?.coordinates || []}
              />
              {isValidLatLng(shopLat, shopLng) && (
                <AdvancedMarker position={{ lat: shopLat, lng: shopLng }} title={originLabel}>
                  <Pin background="#1565C0" borderColor="#FFFFFF" glyphColor="#FFFFFF" glyphText="S" />
                </AdvancedMarker>
              )}
              {isValidLatLng(customerLat, customerLng) && (
                <AdvancedMarker position={{ lat: customerLat, lng: customerLng }} title={destinationLabel}>
                  <Pin background="#16A34A" borderColor="#FFFFFF" glyphColor="#FFFFFF" glyphText="D" />
                </AdvancedMarker>
              )}
              {hasLiveGps && liveLat !== undefined && liveLng !== undefined && (
                <AdvancedMarker position={{ lat: liveLat, lng: liveLng }} title="Delivery GPS">
                  <Pin background="#F59E0B" borderColor="#FFFFFF" glyphColor="#0F172A" glyphText="G" />
                </AdvancedMarker>
              )}
            </GoogleMap>
          </div>
        </GoogleMapProviderHost>

        {liveMapError && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-100/95 p-4 text-center text-xs font-semibold text-slate-600 z-10">
            {liveMapError}
          </div>
        )}
      </div>

      {liveRouteError && (
        <p className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-3 py-2 rounded-xl">
          {liveRouteError}
        </p>
      )}

      {/* Progress Meter */}
      <div className="space-y-1.5">
        <div className="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[#0D47A1] to-[#1E88E5] rounded-full transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
          <span className="inline-flex items-center gap-1">
            <Truck className="w-3.5 h-3.5 text-[#1565C0]" />
            {originLabel}
          </span>
          <span className="tabular-nums">{progressPct}%</span>
        </div>
      </div>

      {/* Endpoint Coordinates */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
        <div className="bg-white rounded-xl p-2.5 border border-slate-200">
          <div className="font-bold text-slate-700 flex items-center gap-1">
            <MapPin className="w-3 h-3 text-[#1565C0]" />
            <span>{t('map.pickupShop')}</span>
          </div>
          <div className="text-slate-600 whitespace-normal break-words mt-0.5">{originLabel}</div>
          <div className="font-mono-num text-slate-400 mt-0.5">
            {shopLat.toFixed(4)}, {shopLng.toFixed(4)}
          </div>
        </div>
        <div className="bg-white rounded-xl p-2.5 border border-slate-200">
          <div className="font-bold text-slate-700 flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
            <span>{t('map.deliverySite')}</span>
          </div>
          <div className="text-slate-600 whitespace-normal break-words mt-0.5">{destinationLabel}</div>
          <div className="font-mono-num text-slate-400 mt-0.5">
            {customerLat.toFixed(4)}, {customerLng.toFixed(4)}
          </div>
        </div>
      </div>

      {hasLiveGps && (
        <div className="flex items-center justify-between text-xs bg-emerald-50 border border-emerald-200 text-emerald-800 px-3 py-2 rounded-xl font-bold tabular-nums">
          <span className="flex items-center gap-1.5">
            <LocateFixed className="w-3.5 h-3.5" />
            {liveTrackingActive ? t('map.livePartnerGps') : t('map.lastPartnerGps')}
          </span>
          <span className="font-mono-num">
            {liveLat!.toFixed(5)}, {liveLng!.toFixed(5)}
          </span>
        </div>
      )}
    </div>
  );
};
