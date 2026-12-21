import React from 'react';

export interface ResponsiveDataColumn<T> {
  key: string;
  header: React.ReactNode;
  align?: 'left' | 'right' | 'center';
  render: (item: T) => React.ReactNode;
}

interface ResponsiveDataListProps<T> {
  items: T[];
  keyExtractor: (item: T) => string;
  columns: ResponsiveDataColumn<T>[];
  renderMobileCard: (item: T) => React.ReactNode;
  emptyState?: React.ReactNode;
  className?: string;
  stickyHeader?: boolean;
}

export function ResponsiveDataList<T>({
  items,
  keyExtractor,
  columns,
  renderMobileCard,
  emptyState,
  className = '',
  stickyHeader = false,
}: ResponsiveDataListProps<T>) {
  if (items.length === 0) {
    return <>{emptyState ?? null}</>;
  }

  return (
    <div className={className}>
      {/* Mobile-first card stack (360px-767px) */}
      <div className="space-y-3 md:hidden">
        {items.map((item) => (
          <React.Fragment key={keyExtractor(item)}>
            {renderMobileCard(item)}
          </React.Fragment>
        ))}
      </div>

      {/* Desktop table view (768px+) */}
      <div
        className={`hidden md:block overflow-x-auto rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] ${
          stickyHeader ? 'max-h-[70vh] overflow-y-auto' : ''
        }`}
      >
        <table className="w-full text-left border-collapse">
          <thead className={stickyHeader ? 'sticky top-0 z-10 shadow-xs' : undefined}>
            <tr className="border-b border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619]">
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={`px-3.5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#646D72] dark:text-[#9AA3A8] ${
                    stickyHeader ? 'bg-[#F8F7F4] dark:bg-[#121619]' : ''
                  } ${
                    col.align === 'right'
                      ? 'text-right'
                      : col.align === 'center'
                      ? 'text-center'
                      : 'text-left'
                  }`}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
            {items.map((item) => (
              <tr
                key={keyExtractor(item)}
                className="hover:bg-[#F8F7F4] dark:hover:bg-[#1D2429] transition-colors"
              >
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={`px-4 py-3 text-sm text-[#121619] dark:text-[#F4F2EE] ${
                      col.align === 'right'
                        ? 'text-right'
                        : col.align === 'center'
                        ? 'text-center'
                        : 'text-left'
                    }`}
                  >
                    {col.render(item)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
