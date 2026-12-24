import React from 'react';

interface TlcLogoProps {
  className?: string;
  alt?: string;
}

export const TlcLogo: React.FC<TlcLogoProps> = ({
  className = 'w-40',
  alt = 'The Leasing Company',
}) => {
  return (
    <span
      className={`relative inline-flex items-center justify-center overflow-visible aspect-[3/1] select-none shrink-0 ${className}`}
    >
      <img
        src="/assets/aistudio/6958.png_aa4b4ab1.png"
        alt={alt}
        className="block dark:hidden w-full h-full object-contain object-center mix-blend-multiply"
        draggable={false}
      />
      <img
        src="/assets/aistudio/6959.png_f92cc478.png"
        alt={alt}
        className="hidden dark:block w-full h-full object-contain object-center mix-blend-screen"
        draggable={false}
      />
    </span>
  );
};
