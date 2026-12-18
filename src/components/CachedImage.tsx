import React, { useEffect, useState } from 'react';
import {
  getSynchronouslyCachedSrc,
  isDataOrBlobUrl,
  isImageReady,
  markImageReady,
  resolveCachedImageSrc,
} from '../utils/imageCache';

interface CachedImageProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  src: string;
  alt: string;
  priority?: boolean;
  skeletonClassName?: string;
  fallback?: React.ReactNode;
}

export const CachedImage: React.FC<CachedImageProps> = ({
  src,
  alt,
  priority = false,
  skeletonClassName = 'bg-slate-100',
  fallback = null,
  className = '',
  onError,
  onLoad,
  ...rest
}) => {
  const cleanSrc = (src || '').trim();
  const initialResolved = getSynchronouslyCachedSrc(cleanSrc);
  const [displaySrc, setDisplaySrc] = useState<string>(initialResolved);
  const [loaded, setLoaded] = useState<boolean>(() => isImageReady(cleanSrc));
  const [failed, setFailed] = useState<boolean>(false);

  useEffect(() => {
    setFailed(false);
    if (!cleanSrc) {
      setDisplaySrc('');
      setLoaded(false);
      return;
    }

    const syncCached = getSynchronouslyCachedSrc(cleanSrc);
    setDisplaySrc(syncCached);

    if (isDataOrBlobUrl(syncCached) || isImageReady(cleanSrc)) {
      setLoaded(true);
      return;
    }

    setLoaded(false);
    let cancelled = false;

    void resolveCachedImageSrc(cleanSrc).then((resolved) => {
      if (cancelled) return;
      if (resolved && resolved !== cleanSrc) {
        setDisplaySrc(resolved);
      }
      if (isImageReady(resolved) || isImageReady(cleanSrc)) {
        setLoaded(true);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [cleanSrc]);

  if (!cleanSrc || failed) {
    return <>{fallback}</>;
  }

  return (
    <div className="relative w-full h-full">
      {!loaded && (
        <div
          aria-hidden="true"
          className={`absolute inset-0 animate-pulse ${skeletonClassName}`}
        />
      )}
      <img
        {...rest}
        src={displaySrc || cleanSrc}
        alt={alt}
        loading={priority ? 'eager' : rest.loading ?? 'lazy'}
        decoding={rest.decoding ?? 'async'}
        fetchPriority={priority ? 'high' : rest.fetchPriority}
        referrerPolicy={rest.referrerPolicy ?? 'no-referrer'}
        onLoad={(e) => {
          markImageReady(cleanSrc);
          if (displaySrc) markImageReady(displaySrc);
          setLoaded(true);
          onLoad?.(e);
        }}
        onError={(e) => {
          if (displaySrc && displaySrc !== cleanSrc) {
            setDisplaySrc(cleanSrc);
            return;
          }
          setFailed(true);
          onError?.(e);
        }}
        className={`${className} transition-opacity duration-150 ${
          loaded ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </div>
  );
};
