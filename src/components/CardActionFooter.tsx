import React from 'react';

interface CardActionFooterProps {
  children: React.ReactNode;
  className?: string;
}

export const CardActionFooter: React.FC<CardActionFooterProps> = ({
  children,
  className = '',
}) => {
  return (
    <div
      className={`mt-auto pt-3 border-t border-[#ECE9E3] dark:border-[#252C32] flex flex-wrap items-center gap-2 ${className}`}
    >
      {children}
    </div>
  );
};
