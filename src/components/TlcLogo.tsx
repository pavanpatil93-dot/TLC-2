import React from 'react';

interface TlcLogoProps {
  className?: string;
  alt?: string;
  showSubtitle?: boolean;
}

export const TlcLogo: React.FC<TlcLogoProps> = ({
  className = '',
  alt = 'The Leasing Company',
  showSubtitle = true,
}) => {
  return (
    <span
      data-testid="tlc-brand-lockup"
      className={`inline-flex items-center gap-2.5 sm:gap-3 select-none shrink-0 ${className}`}
    >
      <span className="h-9 w-9 sm:h-11 sm:w-11 lg:h-12 lg:w-12 rounded-xl bg-[#141413] border border-[#E96932]/45 shadow-xs p-1 inline-flex items-center justify-center shrink-0 overflow-hidden">
        <img
          src="/assets/tlc-emblem-cropped.png"
          alt={alt}
          className="w-full h-full object-contain object-center"
          draggable={false}
        />
      </span>
      <span className="flex flex-col text-left leading-none min-w-0">
        <span className="text-[12px] min-[360px]:text-[13px] sm:text-[15px] font-extrabold tracking-tight text-[#202629] dark:text-[#F5F5F2] whitespace-nowrap">
          THE LEASING COMPANY
        </span>
        {showSubtitle && (
          <span className="hidden sm:block text-[9.5px] font-bold tracking-[0.16em] text-[#C84E1B] dark:text-[#F48A5D] uppercase mt-1 whitespace-nowrap">
            COMMERCIAL REAL ESTATE
          </span>
        )}
      </span>
    </span>
  );
};
