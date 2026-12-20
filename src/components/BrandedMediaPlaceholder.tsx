import React from 'react';
import { Building2 } from 'lucide-react';

interface BrandedMediaPlaceholderProps {
  label?: string;
  className?: string;
}

export const BrandedMediaPlaceholder: React.FC<BrandedMediaPlaceholderProps> = ({
  label = 'Project photos coming soon',
  className = '',
}) => {
  return (
    <div
      className={`flex h-full w-full flex-col items-center justify-center gap-1.5 bg-[#F4F2EE] dark:bg-[#121619] text-[#646D72] dark:text-[#9AA3A8] px-4 text-center ${className}`}
    >
      <Building2 className="w-7 h-7 text-[#E96932]/80" aria-hidden="true" />
      <span className="text-xs font-medium">{label}</span>
      <span className="text-[10px] uppercase tracking-wider text-[#8C9499] dark:text-[#6E777D]">
        The Leasing Company · Pune
      </span>
    </div>
  );
};
