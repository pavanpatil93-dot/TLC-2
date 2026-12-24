import React, { useState } from 'react';
import { BrandedMediaPlaceholder } from './BrandedMediaPlaceholder';

interface CardMediaProps {
  src?: string | null;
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
  alt,
  placeholderLabel = 'Project photos coming soon',
  isBuildingFallback = false,
  fit = 'cover',
  topLeft,
  topRight,
  className = '',
}) => {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = Boolean(src && failedSrc !== src);

  return (
    <div
      className={`relative w-full aspect-[16/9] overflow-hidden bg-[#F4F2EE] dark:bg-[#121619] ${className}`}
    >
      {showImage ? (
        <img
          src={src!}
          alt={alt}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className={`h-full w-full ${fit === 'contain' ? 'object-contain p-1.5' : 'object-cover'}`}
          onError={() => setFailedSrc(src || null)}
        />
      ) : (
        <BrandedMediaPlaceholder label={placeholderLabel} />
      )}

      {topLeft && <div className="absolute top-2.5 left-2.5 z-10">{topLeft}</div>}
      {topRight && <div className="absolute top-2.5 right-2.5 z-10">{topRight}</div>}

      {showImage && isBuildingFallback && (
        <span className="absolute bottom-2 left-2 rounded bg-black/75 px-2 py-0.5 text-[10px] font-medium text-white">
          Building photograph
        </span>
      )}
    </div>
  );
};
