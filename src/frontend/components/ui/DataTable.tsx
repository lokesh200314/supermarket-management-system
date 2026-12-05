import React from 'react';

export interface DataTableColumn<T> {
  key: string;
  header: React.ReactNode;
  align?: 'left' | 'center' | 'right';
  headerClassName?: string;
  cellClassName?: string;
  /** Optional: hide this column in mobile stacked cards */
  hideOnMobile?: boolean;
  /** Optional: span full width in mobile card detail grid */
  mobileFullWidth?: boolean;
  render: (row: T, index: number) => React.ReactNode;
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  data: T[];
  rowKey: (row: T, index: number) => string | number;
  loading?: boolean;
  emptyMessage?: string;
  minWidthClassName?: string;
  containerClassName?: string;
  onRowClick?: (row: T) => void;
  rowClassName?: (row: T) => string;
  /** Optional custom mobile card renderer (defaults to auto-generated card from columns) */
  renderMobileCard?: (row: T, index: number) => React.ReactNode;
}

const ALIGN_CLASS: Record<'left' | 'center' | 'right', string> = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
};

export function DataTable<T>({
  columns,
  data,
  rowKey,
  loading = false,
  emptyMessage = 'No records found.',
  minWidthClassName = 'min-w-[680px]',
  containerClassName = '',
  onRowClick,
  rowClassName,
  renderMobileCard,
}: DataTableProps<T>) {
  if (loading) {
    return (
      <div
        className={`h-[260px] animate-pulse rounded-[16px] bg-slate-100 sm:h-[300px] ${containerClassName}`}
      />
    );
  }

  const mobileColumns = columns.filter((col) => !col.hideOnMobile);
  const primaryCol = mobileColumns[0];
  const trailingCol =
    mobileColumns.length > 1 ? mobileColumns[mobileColumns.length - 1] : null;
  const detailCols =
    mobileColumns.length > 2 ? mobileColumns.slice(1, -1) : [];

  return (
    <div
      className={`overflow-hidden rounded-[16px] border border-slate-200/80 bg-white ${containerClassName}`}
    >
      {/* Mobile Stacked Card List (< md) */}
      <div className="divide-y divide-slate-100 md:hidden">
        {data.length === 0 ? (
          <div className="px-4 py-10 text-center text-[12.5px] text-slate-400">
            {emptyMessage}
          </div>
        ) : (
          data.map((row, rowIndex) => {
            if (renderMobileCard) {
              return (
                <div
                  key={rowKey(row, rowIndex)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={`p-3.5 transition-colors ${
                    onRowClick ? 'cursor-pointer active:bg-slate-50' : ''
                  } ${rowClassName ? rowClassName(row) : ''}`}
                >
                  {renderMobileCard(row, rowIndex)}
                </div>
              );
            }

            return (
              <div
                key={rowKey(row, rowIndex)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={`p-3.5 transition-colors ${
                  onRowClick ? 'cursor-pointer active:bg-[#F7F9FF]' : ''
                } ${rowClassName ? rowClassName(row) : ''}`}
              >
                {/* Card Header: Primary column + Trailing status/action column */}
                <div className="flex items-start justify-between gap-3">
                  {primaryCol && (
                    <div
                      className={`min-w-0 flex-1 text-[13px] ${primaryCol.cellClassName ?? ''}`}
                    >
                      {primaryCol.render(row, rowIndex)}
                    </div>
                  )}
                  {trailingCol && (
                    <div
                      className="shrink-0 text-right text-[12.5px]"
                      onClick={(e) => {
                        if (
                          (e.target as HTMLElement).closest(
                            'button, a, select, input'
                          )
                        ) {
                          e.stopPropagation();
                        }
                      }}
                    >
                      {trailingCol.render(row, rowIndex)}
                    </div>
                  )}
                </div>

                {/* Card Details Grid */}
                {detailCols.length > 0 && (
                  <div className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-slate-100/90 pt-2.5">
                    {detailCols.map((col) => (
                      <div
                        key={col.key}
                        className={`min-w-0 ${col.mobileFullWidth ? 'col-span-2' : ''}`}
                        onClick={(e) => {
                          if (
                            (e.target as HTMLElement).closest(
                              'button, a, select, input'
                            )
                          ) {
                            e.stopPropagation();
                          }
                        }}
                      >
                        <p className="text-[10.5px] font-medium text-slate-400">
                          {col.header}
                        </p>
                        <div
                          className={`mt-0.5 break-words text-[12px] text-slate-700 ${col.cellClassName ?? ''}`}
                        >
                          {col.render(row, rowIndex)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Tablet & Desktop Data Table (>= md) */}
      <div className="hidden overflow-x-auto md:block">
        <table className={`w-full text-left ${minWidthClassName}`}>
          <thead>
            <tr className="border-b border-slate-200/70 bg-[#F7F8FA] text-[12px] font-medium text-slate-500">
              {columns.map((col, idx) => {
                const edgePad =
                  idx === 0
                    ? 'pl-5 pr-3'
                    : idx === columns.length - 1
                      ? 'pl-3 pr-5'
                      : 'px-3';
                const align = ALIGN_CLASS[col.align ?? 'left'];
                return (
                  <th
                    key={col.key}
                    className={`py-3.5 ${edgePad} ${align} ${col.headerClassName ?? ''}`}
                  >
                    {col.header}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-[12.5px]">
            {data.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length}
                  className="px-5 py-12 text-center text-slate-400"
                >
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              data.map((row, rowIndex) => (
                <tr
                  key={rowKey(row, rowIndex)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={`transition-colors hover:bg-[#FAFBFD] ${
                    onRowClick ? 'cursor-pointer' : ''
                  } ${rowClassName ? rowClassName(row) : ''}`}
                >
                  {columns.map((col, colIndex) => {
                    const edgePad =
                      colIndex === 0
                        ? 'pl-5 pr-3'
                        : colIndex === columns.length - 1
                          ? 'pl-3 pr-5'
                          : 'px-3';
                    const align = ALIGN_CLASS[col.align ?? 'left'];
                    return (
                      <td
                        key={col.key}
                        className={`py-3.5 ${edgePad} ${align} ${col.cellClassName ?? ''}`}
                      >
                        {col.render(row, rowIndex)}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
