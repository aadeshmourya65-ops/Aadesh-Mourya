import React, { useEffect, useState } from 'react';
import {
  APILoadingStatus,
  APIProvider,
  useApiLoadingStatus,
} from '@vis.gl/react-google-maps';

export const GOOGLE_MAPS_ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];

export function getGoogleMapsClientConfig(): {
  enabled: boolean;
  apiKey: string;
  mapId: string;
} {
  const rawKey = String(import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '')
    .trim()
    .replace(/^['"]+|['"]+$/g, '');
  const apiKey = rawKey && !/^(?:your_|my_)/i.test(rawKey) ? rawKey : '';
  const rawMapId = String(import.meta.env.VITE_GOOGLE_MAPS_MAP_ID || 'DEMO_MAP_ID')
    .trim()
    .replace(/^['"]+|['"]+$/g, '');
  return {
    enabled: Boolean(apiKey),
    apiKey,
    mapId: rawMapId || 'DEMO_MAP_ID',
  };
}

interface ErrorBoundaryProps {
  fallback: React.ReactNode;
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class MapRenderErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch() {
    // Fallback map renders cleanly if third-party map SDK fails
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

const GoogleApiStatusWatcher: React.FC<{
  onFailure: () => void;
  children: React.ReactNode;
}> = ({ onFailure, children }) => {
  const status = useApiLoadingStatus();

  useEffect(() => {
    if (
      status === APILoadingStatus.FAILED ||
      status === APILoadingStatus.AUTH_FAILURE
    ) {
      onFailure();
    }
  }, [status, onFailure]);

  return <>{children}</>;
};

export const GoogleMapProviderHost: React.FC<{
  children: React.ReactNode;
  fallback: React.ReactNode;
}> = ({ children, fallback }) => {
  const cfg = getGoogleMapsClientConfig();
  const [failed, setFailed] = useState(false);

  if (!cfg.enabled || failed) {
    return <>{fallback}</>;
  }

  return (
    <MapRenderErrorBoundary fallback={fallback}>
      <APIProvider
        apiKey={cfg.apiKey}
        language="en"
        region="IN"
        onError={() => setFailed(true)}
      >
        <GoogleApiStatusWatcher onFailure={() => setFailed(true)}>
          {children}
        </GoogleApiStatusWatcher>
      </APIProvider>
    </MapRenderErrorBoundary>
  );
};
