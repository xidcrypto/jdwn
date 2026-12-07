'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Search,
  Server,
  X,
} from 'lucide-react';

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right' | 'center';
  nowrap?: boolean;
  className?: string;
  dataLabel?: string;
  sortValue?: (row: T) => string | number | boolean | null | undefined;
  render: (row: T) => ReactNode;
}

export interface DataTableProps<T> {
  data: T[];
  columns: DataTableColumn<T>[];
  rowKey: (row: T) => string | number;
  loading?: boolean;
  searchPlaceholder?: string;
  searchValue?: (row: T) => string;
  toolbarExtra?: ReactNode;
  emptyTitle?: string;
  emptySub?: string;
  itemLabel?: string;
  footerNote?: ReactNode;
  defaultPageSize?: number;
  pageSizeOptions?: number[];
  onRowClick?: (row: T) => void;
  rowClassName?: (row: T) => string;
  defaultSort?: { key: string; dir: 'asc' | 'desc' };
  tableClassName?: string;
}

export default function DataTable<T>({
  data,
  columns,
  rowKey,
  loading = false,
  searchPlaceholder = 'Cari data…',
  searchValue,
  toolbarExtra,
  emptyTitle = 'Belum ada data',
  emptySub = 'Data akan muncul setelah tersedia.',
  itemLabel = 'data',
  footerNote,
  defaultPageSize = 10,
  pageSizeOptions = [10, 25, 50, 100],
  onRowClick,
  rowClassName,
  defaultSort,
  tableClassName = '',
}: DataTableProps<T>) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(defaultPageSize);
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' } | null>(
    defaultSort ?? null,
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || !searchValue) return data;
    return data.filter((row) => searchValue(row).toLowerCase().includes(q));
  }, [data, query, searchValue]);

  const sorted = useMemo(() => {
    if (!sort) return filtered;
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.sortValue) return filtered;
    const getVal = col.sortValue;
    const dir = sort.dir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const av = getVal(a);
      const bv = getVal(b);
      if (av === bv) return 0;
      if (av === null || av === undefined) return 1;
      if (bv === null || bv === undefined) return -1;
      if (typeof av === 'number' && typeof bv === 'number') {
        return (av - bv) * dir;
      }
      if (typeof av === 'boolean' && typeof bv === 'boolean') {
        return (Number(av) - Number(bv)) * dir;
      }
      return String(av).localeCompare(String(bv), 'id', { numeric: true }) * dir;
    });
  }, [filtered, sort, columns]);

  useEffect(() => {
    setPage(1);
  }, [query, pageSize, data.length]);

  const total = sorted.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(page, 1), totalPages);
  const start = total ? (safePage - 1) * pageSize : 0;
  const end = Math.min(start + pageSize, total);
  const paged = useMemo(() => sorted.slice(start, end), [sorted, start, end]);

  const toggleSort = (key: string) => {
    setSort((prev) => {
      if (!prev || prev.key !== key) return { key, dir: 'desc' };
      if (prev.dir === 'desc') return { key, dir: 'asc' };
      return null;
    });
  };

  return (
    <div className="dt-root">
      {(searchValue || toolbarExtra) ? (
        <div className="dt-toolbar">
          {toolbarExtra ? <div className="dt-toolbar-extra">{toolbarExtra}</div> : null}
          {searchValue ? (
            <div className="dt-search">
              <Search size={14} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
              />
              {query ? (
                <button
                  type="button"
                  className="dt-search-clear"
                  onClick={() => setQuery('')}
                  aria-label="Bersihkan pencarian"
                >
                  <X size={13} />
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="table-wrap dt-wrap">
        <table className={`table dt-table ${tableClassName}`.trim()}>
          <thead>
            <tr>
              {columns.map((col) => {
                const sortable = Boolean(col.sortValue);
                const isSorted = sort?.key === col.key;
                const alignStyle = col.align ? { textAlign: col.align } : undefined;
                return (
                  <th key={col.key} style={alignStyle} className={col.nowrap ? 'nowrap' : undefined}>
                    {sortable ? (
                      <button
                        type="button"
                        className={`dt-sort-btn ${isSorted ? 'sorted' : ''}`}
                        onClick={() => toggleSort(col.key)}
                        style={
                          col.align === 'right'
                            ? { justifyContent: 'flex-end', width: '100%' }
                            : undefined
                        }
                      >
                        <span>{col.header}</span>
                        {isSorted ? (
                          sort?.dir === 'asc' ? (
                            <ArrowUp size={12} />
                          ) : (
                            <ArrowDown size={12} />
                          )
                        ) : (
                          <ArrowUpDown size={12} className="dt-sort-idle" />
                        )}
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {loading && !data.length ? (
              Array.from({ length: 4 }).map((_, i) => (
                <tr key={`sk-${i}`}>
                  {columns.map((col, j) => (
                    <td key={`${col.key}-${j}`}>
                      <div
                        className="skeleton"
                        style={{ height: 14, width: j === 0 ? 150 : 70 }}
                      />
                    </td>
                  ))}
                </tr>
              ))
            ) : !paged.length ? (
              <tr>
                <td colSpan={columns.length}>
                  <div className="empty dt-empty">
                    <Server size={26} />
                    <h3>{query ? 'Tidak ada hasil cocok' : emptyTitle}</h3>
                    <p>{query ? `Tidak ditemukan data untuk "${query}".` : emptySub}</p>
                  </div>
                </td>
              </tr>
            ) : (
              paged.map((row) => {
                const extraCls = rowClassName ? rowClassName(row) : '';
                return (
                  <tr
                    key={rowKey(row)}
                    className={`${onRowClick ? 'dt-clickable' : ''} ${extraCls}`.trim()}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                  >
                    {columns.map((col) => (
                      <td
                        key={col.key}
                        data-label={col.dataLabel ?? col.header}
                        className={`${col.nowrap ? 'nowrap' : ''} ${col.className ?? ''}`.trim()}
                        style={col.align ? { textAlign: col.align } : undefined}
                      >
                        {col.render(row)}
                      </td>
                    ))}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {total > 0 ? (
        <div className="dt-foot">
          <div className="dt-foot-info">
            Menampilkan <b>{start + 1}</b>–<b>{end}</b> dari <b>{total}</b> {itemLabel}
            {query && total !== data.length ? (
              <span className="dt-ttl"> (filter dari {data.length})</span>
            ) : null}
            {footerNote}
          </div>
          <div className="dt-foot-ctrl">
            <label className="dt-size">
              <span>Baris</span>
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                aria-label="Jumlah baris per halaman"
              >
                {pageSizeOptions.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <div className="dt-pager">
              <button
                type="button"
                className="btn ghost icon sm"
                onClick={() => setPage(1)}
                disabled={safePage <= 1}
                title="Halaman pertama"
                aria-label="Halaman pertama"
              >
                <ChevronsLeft size={15} />
              </button>
              <button
                type="button"
                className="btn ghost icon sm"
                onClick={() => setPage(safePage - 1)}
                disabled={safePage <= 1}
                title="Sebelumnya"
                aria-label="Halaman sebelumnya"
              >
                <ChevronLeft size={15} />
              </button>
              <span className="dt-page">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                className="btn ghost icon sm"
                onClick={() => setPage(safePage + 1)}
                disabled={safePage >= totalPages}
                title="Berikutnya"
                aria-label="Halaman berikutnya"
              >
                <ChevronRight size={15} />
              </button>
              <button
                type="button"
                className="btn ghost icon sm"
                onClick={() => setPage(totalPages)}
                disabled={safePage >= totalPages}
                title="Halaman terakhir"
                aria-label="Halaman terakhir"
              >
                <ChevronsRight size={15} />
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
