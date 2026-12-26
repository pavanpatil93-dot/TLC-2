import React, { useEffect, useState } from 'react';
import { BrandedMediaPlaceholder } from './BrandedMediaPlaceholder';
import { REPRESENTATIVE_IMAGE_LABEL, isFallbackMediaUrl } from '../lib/fallbackMedia';

interface CardMediaProps {
  src?: string | null;
  fallbackSrc?: string | null;
  alt: string;
  placeholderLabel?: string;
  isBuildingFallback?: boolean;
  fit?: 'cover' | 'contain';
  topLeft?: React.ReactNode;
  topRight?: React.ReactNode;
  className?: string;
}

export const CardMedia: React.FC<CardMediaProps> = ({
  src,
  fallbackSrc = null,
  alt,
  placeholderLabel = 'Project photos coming soon',
  isBuildingFallback = false,
  fit = 'cover',
  topLeft,
  topRight,
  className = '',
}) => {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [failedFallback, setFailedFallback] = useState<string | null>(null);

  useEffect(() => {
    setFailedSrc(null);
  }, [src]);

  useEffect(() => {
    setFailedFallback(null);
  }, [fallbackSrc]);

  const showRealImage = Boolean(src && failedSrc !== src && !isFallbackMediaUrl(src));
  const showFallbackImage = !showRealImage && Boolean(fallbackSrc && failedFallback !== fallbackSrc);
  const showProvidedFallbackAsReal = !showRealImage && !showFallbackImage && Boolean(src && isFallbackMediaUrl(src) && failedSrc !== src);
  const activeUrl = showRealImage ? src! : showFallbackImage ? fallbackSrc! : showProvidedFallbackAsReal ? src! : null;
  const usingRepresentative = showFallbackImage || showProvidedFallbackAsReal;

  return (
    <div
      className={`relative w-full aspect-[16/9] overflow-hidden bg-gradient-to-br from-[#F4F2EE] via-[#ECE8E0] to-[#E2DDD4] dark:from-[#1A2025] dark:via-[#14191D] dark:to-[#101418] ${className}`}
    >
      {activeUrl ? (
        <img
          src={activeUrl}
          alt={usingRepresentative ? `${alt} (${REPRESENTATIVE_IMAGE_LABEL})` : alt}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className={`h-full w-full ${fit === 'contain' && !usingRepresentative ? 'object-contain p-1.5' : 'object-cover'}`}
          onError={() => {
            if (showRealImage || showProvidedFallbackAsReal) {
              setFailedSrc(src || null);
            } else {
              setFailedFallback(fallbackSrc || null);
            }
          }}
        />
      ) : (
        <BrandedMediaPlaceholder label={placeholderLabel} />
      )}

      {topLeft && <div className="absolute top-2.5 left-2.5 z-10">{topLeft}</div>}
      {topRight && <div className="absolute top-2.5 right-2.5 z-10">{topRight}</div>}

      {usingRepresentative && (
        <span className="absolute bottom-2 left-2 rounded-full bg-black/70 px-2.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-xs">
          {REPRESENTATIVE_IMAGE_LABEL}
        </span>
      )}

      {!usingRepresentative && showRealImage && isBuildingFallback && (
        <span className="absolute bottom-2 left-2 rounded bg-black/75 px-2 py-0.5 text-[10px] font-medium text-white">
          Building photograph
        </span>
      )}
    </div>
  );
};
