import React from 'react';

export interface ResponsiveDataColumn<T> {
  key: string;
  header: React.ReactNode;
  align?: 'left' | 'right' | 'center';
  width?: string;
  headerClassName?: string;
  cellClassName?: string;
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
  compact?: boolean;
  tableLayout?: 'auto' | 'fixed';
  desktopBreakpoint?: 'md' | 'lg';
  containedScroll?: boolean;
}

export function ResponsiveDataList<T>({
  items,
  keyExtractor,
  columns,
  renderMobileCard,
  emptyState,
  className = '',
  stickyHeader = false,
  compact = false,
  tableLayout = 'auto',
  desktopBreakpoint = 'md',
  containedScroll = true,
}: ResponsiveDataListProps<T>) {
  if (items.length === 0) {
    return <>{emptyState ?? null}</>;
  }

  return (
    <div className={className}>
      {/* Mobile-first card stack (360px-767px) */}
      <div className={`space-y-3 ${desktopBreakpoint === 'lg' ? 'lg:hidden' : 'md:hidden'}`}>
        {items.map((item) => (
          <React.Fragment key={keyExtractor(item)}>
            {renderMobileCard(item)}
          </React.Fragment>
        ))}
      </div>

      {/* Desktop table view (768px+) */}
      <div
        className={`${desktopBreakpoint === 'lg' ? 'hidden lg:block' : 'hidden md:block'} rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] ${
          tableLayout === 'fixed' ? 'overflow-x-clip' : 'overflow-x-auto'
        } ${
          stickyHeader && containedScroll ? 'max-h-[70vh] overflow-y-auto' : ''
        }`}
      >
        <table className={`w-full text-left border-collapse ${tableLayout === 'fixed' ? 'table-fixed' : ''}`}>
          <thead className={stickyHeader ? 'sticky top-0 z-10 shadow-xs' : undefined}>
            <tr className="border-b border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619]">
              {columns.map((col) => (
                <th
                  key={col.key}
                  style={col.width ? { width: col.width } : undefined}
                  className={`${compact ? 'px-2.5 py-2' : 'px-3.5 py-2.5'} text-[11px] font-semibold uppercase tracking-wider text-[#646D72] dark:text-[#9AA3A8] ${
                    stickyHeader ? 'bg-[#F8F7F4] dark:bg-[#121619]' : ''
                  } ${
                    col.align === 'right'
                      ? 'text-right'
                      : col.align === 'center'
                      ? 'text-center'
                      : 'text-left'
                  } ${col.headerClassName || ''}`}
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
                    className={`${compact ? 'px-2.5 py-2.5' : 'px-4 py-3'} text-sm text-[#121619] dark:text-[#F4F2EE] ${
                      col.align === 'right'
                        ? 'text-right'
                        : col.align === 'center'
                        ? 'text-center'
                        : 'text-left'
                    } ${col.cellClassName || ''}`}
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
