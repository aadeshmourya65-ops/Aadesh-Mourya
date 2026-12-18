import React, { useEffect, useRef, useState } from 'react';
import LeafletRaw from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  AdvancedMarker,
  Map as GoogleMap,
  MapMouseEvent,
  Pin,
  useMap,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  CheckCircle2,
  LocateFixed,
  MapPin,
  Navigation,
} from 'lucide-react';
import { isValidLatLng } from '../utils/geoAndPricing';
import { useLanguage } from '../i18n';
import {
  getGoogleMapsClientConfig,
  GOOGLE_MAPS_ATTRIBUTION_IDS,
  GoogleMapProviderHost,
} from './GoogleMapShell';

const L =
  (LeafletRaw as unknown as { default?: typeof LeafletRaw }).default ?? LeafletRaw;

export type LocationPinSource =
  | 'gps'
  | 'map-pin'
  | 'geocoded-address'
  | 'pincode-centroid';

interface LocationPinPickerMapProps {
  lat: number;
  lng: number;
  locationSource?: LocationPinSource;
  requiresPinConfirmation?: boolean;
  addressLabel?: string;
  title?: string;
  heightClassName?: string;
  readOnly?: boolean;
  busyGps?: boolean;
  onChangeCoordinates?: (lat: number, lng: number, source: LocationPinSource) => void;
  onRequestLiveGps?: () => void;
  onConfirmCurrentPin?: () => void;
}

const GooglePinCameraController: React.FC<{
  lat: number;
  lng: number;
  hasValidCoords: boolean;
}> = ({ lat, lng, hasValidCoords }) => {
  const map = useMap();
  useEffect(() => {
    if (!map || !hasValidCoords) return;
    map.panTo({ lat, lng });
    if ((map.getZoom() ?? 0) < 15) {
      map.setZoom(15);
    }
  }, [map, lat, lng, hasValidCoords]);
  return null;
};

const LeafletPinPickerViewport: React.FC<{
  lat: number;
  lng: number;
  hasValidCoords: boolean;
  heightClassName: string;
  readOnly: boolean;
  onChangeCoordinates?: (lat: number, lng: number, source: LocationPinSource) => void;
}> = ({ lat, lng, hasValidCoords, heightClassName, readOnly, onChangeCoordinates }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const [mapReady, setMapReady] = useState(false);

  const onChangeRef = useRef(onChangeCoordinates);
  onChangeRef.current = onChangeCoordinates;

  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) return;

    const startCenter: [number, number] = hasValidCoords
      ? [lat, lng]
      : [28.367, 79.4304];

    const map = L.map(container, {
      center: startCenter,
      zoom: hasValidCoords ? 15 : 5,
      zoomControl: true,
      attributionControl: true,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (readOnly || !onChangeRef.current) return;
      const nextLat = Number(e.latlng.lat.toFixed(6));
      const nextLng = Number(e.latlng.lng.toFixed(6));
      if (isValidLatLng(nextLat, nextLng)) {
        onChangeRef.current(nextLat, nextLng, 'map-pin');
      }
    });

    mapRef.current = map;
    setMapReady(true);

    const timer = setTimeout(() => {
      try {
        map.invalidateSize();
      } catch {
        // ignore layout race
      }
    }, 150);

    return () => {
      clearTimeout(timer);
      try {
        map.remove();
      } catch {
        // ignore cleanup
      }
      mapRef.current = null;
      markerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readOnly]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    if (!hasValidCoords) {
      if (markerRef.current) {
        map.removeLayer(markerRef.current);
        markerRef.current = null;
      }
      return;
    }

    const pinIcon = L.divIcon({
      className: 'opm-picker-pin',
      html: `<div style="width:28px;height:28px;border-radius:9999px;background:#1565C0;border:3px solid #FFFFFF;box-shadow:0 4px 12px rgba(13,71,161,0.4);display:flex;align-items:center;justify-content:center;color:#FFFFFF;"><span style="width:8px;height:8px;border-radius:9999px;background:#FFFFFF;display:block;"></span></div>`,
      iconSize: [28, 28],
      iconAnchor: [14, 14],
    });

    if (!markerRef.current) {
      const marker = L.marker([lat, lng], {
        icon: pinIcon,
        draggable: !readOnly,
      }).addTo(map);

      marker.on('dragend', () => {
        if (readOnly || !onChangeRef.current) return;
        const pos = marker.getLatLng();
        const nextLat = Number(pos.lat.toFixed(6));
        const nextLng = Number(pos.lng.toFixed(6));
        if (isValidLatLng(nextLat, nextLng)) {
          onChangeRef.current(nextLat, nextLng, 'map-pin');
        }
      });

      markerRef.current = marker;
    } else {
      markerRef.current.setLatLng([lat, lng]);
    }

    try {
      map.setView([lat, lng], Math.max(map.getZoom(), 15), { animate: true });
    } catch {
      // ignore view errors
    }
  }, [lat, lng, hasValidCoords, mapReady, readOnly]);

  return (
    <div
      ref={containerRef}
      className={`w-full ${heightClassName} rounded-xl overflow-hidden border border-slate-200 bg-slate-100 relative z-0`}
    />
  );
};

export const LocationPinPickerMap: React.FC<LocationPinPickerMapProps> = ({
  lat,
  lng,
  locationSource = 'geocoded-address',
  requiresPinConfirmation = false,
  addressLabel,
  title,
  heightClassName = 'h-56',
  readOnly = false,
  busyGps = false,
  onChangeCoordinates,
  onRequestLiveGps,
  onConfirmCurrentPin,
}) => {
  const { language, t } = useLanguage();
  const hasValidCoords = isValidLatLng(lat, lng);
  const gCfg = getGoogleMapsClientConfig();

  const badgeMeta = (() => {
    if (!hasValidCoords) {
      return {
        label:
          language === 'hi'
            ? 'अभी तक जीपीएस निर्देशांक पिन नहीं किए गए हैं'
            : 'No GPS coordinates pinned yet',
        classes: 'bg-amber-50 border-amber-200 text-amber-800',
        isWarning: true,
      };
    }
    if (locationSource === 'gps') {
      return {
        label:
          language === 'hi'
            ? 'सटीक लाइव डिवाइस जीपीएस पिन'
            : 'Exact Live Device GPS Pin',
        classes: 'bg-emerald-50 border-emerald-200 text-emerald-800',
        isWarning: false,
      };
    }
    if (locationSource === 'map-pin') {
      return {
        label:
          language === 'hi'
            ? 'मानचित्र पिन द्वारा सत्यापित स्थान'
            : 'Manual Map Pin Verified',
        classes: 'bg-[#EAF3FF] border-[#CFE2FF] text-[#1565C0]',
        isWarning: false,
      };
    }
    if (requiresPinConfirmation || locationSource === 'pincode-centroid') {
      return {
        label:
          language === 'hi'
            ? 'अनुमानित क्षेत्र मिलान — सटीक गाँव/स्थान के लिए पिन खींचकर सेट करें या लाइव जीपीएस दबाएँ'
            : 'Approximate area match — drag pin or tap map to confirm your exact location',
        classes: 'bg-amber-50 border-amber-200 text-amber-800',
        isWarning: true,
      };
    }
    return {
      label:
        language === 'hi' ? 'सत्यापित पता पिन' : 'Verified Address Pin',
      classes: 'bg-blue-50 border-blue-200 text-blue-800',
      isWarning: false,
    };
  })();

  const leafletFallback = (
    <LeafletPinPickerViewport
      lat={lat}
      lng={lng}
      hasValidCoords={hasValidCoords}
      heightClassName={heightClassName}
      readOnly={readOnly}
      onChangeCoordinates={onChangeCoordinates}
    />
  );

  const handleGoogleMapClick = (e: MapMouseEvent) => {
    if (readOnly || !onChangeCoordinates) return;
    const ll = e.detail?.latLng;
    if (!ll) return;
    const nextLat = Number(ll.lat.toFixed(6));
    const nextLng = Number(ll.lng.toFixed(6));
    if (isValidLatLng(nextLat, nextLng)) {
      onChangeCoordinates(nextLat, nextLng, 'map-pin');
    }
  };

  return (
    <div className="rounded-2xl border border-[#CFE2FF] bg-[#F7FAFF] p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#172B4D]">
            <MapPin className="w-3.5 h-3.5 text-[#1565C0] shrink-0" />
            <span>{title ?? t('pinMap.title')}</span>
          </div>
          {addressLabel && (
            <p className="text-[11px] text-slate-600 mt-0.5 line-clamp-2">{addressLabel}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {!readOnly &&
            hasValidCoords &&
            (requiresPinConfirmation || locationSource === 'pincode-centroid') &&
            onChangeCoordinates && (
              <button
                type="button"
                onClick={() => {
                  onChangeCoordinates(lat, lng, 'map-pin');
                  onConfirmCurrentPin?.();
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shadow-sm transition-colors cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{language === 'hi' ? 'पिन कन्फर्म करें' : 'Confirm Pin'}</span>
              </button>
            )}
          {!readOnly && onRequestLiveGps && (
            <button
              type="button"
              disabled={busyGps}
              onClick={onRequestLiveGps}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-[11px] font-bold shadow-sm transition-colors cursor-pointer disabled:opacity-60"
            >
              <LocateFixed className="w-3.5 h-3.5" />
              <span>{busyGps ? t('reg.cust.detecting') : t('reg.cust.useGps')}</span>
            </button>
          )}
        </div>
      </div>

      <div
        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold ${badgeMeta.classes}`}
      >
        {badgeMeta.isWarning ? (
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        )}
        <span>{badgeMeta.label}</span>
      </div>

      <GoogleMapProviderHost fallback={leafletFallback}>
        <div className={`w-full ${heightClassName} rounded-xl overflow-hidden border border-slate-200 bg-slate-100 relative z-0`}>
          <GoogleMap
            mapId={gCfg.mapId}
            internalUsageAttributionIds={GOOGLE_MAPS_ATTRIBUTION_IDS}
            defaultCenter={hasValidCoords ? { lat, lng } : { lat: 28.367, lng: 79.4304 }}
            defaultZoom={hasValidCoords ? 15 : 5}
            gestureHandling="greedy"
            disableDefaultUI={false}
            streetViewControl={false}
            mapTypeControl={false}
            fullscreenControl={false}
            onClick={handleGoogleMapClick}
            className="w-full h-full"
          >
            <GooglePinCameraController
              lat={lat}
              lng={lng}
              hasValidCoords={hasValidCoords}
            />
            {hasValidCoords && (
              <AdvancedMarker
                position={{ lat, lng }}
                draggable={!readOnly}
                onDragEnd={(ev) => {
                  if (readOnly || !onChangeCoordinates) return;
                  const ll = ev.latLng;
                  if (!ll) return;
                  const nextLat = Number(ll.lat().toFixed(6));
                  const nextLng = Number(ll.lng().toFixed(6));
                  if (isValidLatLng(nextLat, nextLng)) {
                    onChangeCoordinates(nextLat, nextLng, 'map-pin');
                  }
                }}
              >
                <Pin background="#1565C0" borderColor="#FFFFFF" glyphColor="#FFFFFF" />
              </AdvancedMarker>
            )}
          </GoogleMap>
        </div>
      </GoogleMapProviderHost>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
        <span className="inline-flex items-center gap-1 font-mono font-semibold text-slate-700">
          <Navigation className="w-3 h-3 text-[#1565C0]" />
          {hasValidCoords
            ? `${lat.toFixed(6)}, ${lng.toFixed(6)}`
            : t('pinMap.missingCoords')}
        </span>
        {!readOnly && (
          <span className="text-[10px] text-slate-500 font-medium">
            {t('pinMap.dragTip')}
          </span>
        )}
      </div>
    </div>
  );
};
