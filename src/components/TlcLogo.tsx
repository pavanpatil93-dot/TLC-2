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
      className={`relative block overflow-hidden aspect-[11/4] select-none shrink-0 ${className}`}
    >
      <img
        src="/assets/aistudio/6958.png_aa4b4ab1.png"
        alt={alt}
        className="block dark:hidden w-full h-full object-cover object-[50%_49%] mix-blend-multiply"
        draggable={false}
      />
      <img
        src="/assets/aistudio/6959.png_f92cc478.png"
        alt={alt}
        className="hidden dark:block w-full h-full object-cover object-[50%_49%] mix-blend-screen"
        draggable={false}
      />
    </span>
  );
};
