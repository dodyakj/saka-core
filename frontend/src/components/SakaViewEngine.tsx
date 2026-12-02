import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Checkbox, Dropdown, Empty, Popconfirm, Select, Tag, Tooltip } from 'antd';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis
} from 'recharts';
import { PrintDoc, printDocuments, printListReport } from '../printReport';
import { openReport } from '../reports';
import {
  AppstoreOutlined,
  PrinterOutlined,
  AreaChartOutlined,
  BarChartOutlined,
  BarsOutlined,
  LineChartOutlined,
  PieChartOutlined,
  SwapOutlined,
  TableOutlined,
  CaretDownOutlined,
  CaretRightOutlined,
  CloseOutlined,
  DownloadOutlined,
  FilterOutlined,
  GroupOutlined,
  LeftOutlined,
  PlusOutlined,
  RightOutlined,
  SearchOutlined,
  SettingOutlined,
  SlidersOutlined,
  SortAscendingOutlined,
  SortDescendingOutlined,
  StarOutlined
} from '@ant-design/icons';

/* ------------------------------------------------------------------ *
 * SAKA View Engine
 * Control panel (search facets, filters, group by, favorites, pager,
 * view switcher) + List view (selection, sort, groups with subtotals)
 * + Kanban view (grouped columns). Client-side over a record array.
 * ------------------------------------------------------------------ */

export type ViewMode = 'list' | 'kanban' | 'pivot' | 'graph';
type GraphType = 'bar' | 'line' | 'pie';
const COUNT = '__count';
const CHART_COLORS = ['#00A1FF', '#714B67', '#13DEB9', '#FFAE1F', '#FA896B', '#5D87FF', '#8E6CEF', '#49BEFF', '#E85D9E', '#7ACB5B'];
const compactNum = (n: number) =>
  Math.abs(n) >= 1e9 ? `${(n / 1e9).toFixed(1)}M` : Math.abs(n) >= 1e6 ? `${(n / 1e6).toFixed(1)}jt` : Math.abs(n) >= 1e3 ? `${(n / 1e3).toFixed(0)}rb` : String(n);

export interface SakaColumn<T> {
  key: string;
  title: string;
  /** Raw value for sort / CSV / subtotal. */
  value?: (r: T) => string | number | boolean | null | undefined;
  render?: (r: T) => React.ReactNode;
  align?: 'left' | 'right' | 'center';
  width?: number | string;
  sortable?: boolean;
  /** Show sum in group rows & footer (numeric columns). */
  sum?: boolean;
  /** Formatter for sums. */
  formatSum?: (n: number) => React.ReactNode;
  /** Hidden by default (toggle via optional columns menu). */
  optional?: 'show' | 'hide';
}

export interface SakaSearchField<T> {
  key: string;
  label: string;
  value: (r: T) => string | null | undefined;
}

export interface SakaFilter<T> {
  key: string;
  label: string;
  predicate: (r: T) => boolean;
  /** Filters in the same group are OR-ed, different groups AND-ed (rule). */
  group?: string;
  defaultOn?: boolean;
}

export interface SakaGroupBy<T> {
  key: string;
  label: string;
  value: (r: T) => string | null | undefined;
}

export interface SakaAction<T> {
  key: string;
  label: string;
  danger?: boolean;
  confirm?: string;
  onClick: (rows: T[]) => void | Promise<void>;
}

export interface SakaListViewProps<T> {
  /** Unique key used to remember view mode etc. */
  viewId: string;
  title: string;
  records: T[];
  rowKey: (r: T) => string;
  columns: SakaColumn<T>[];
  searchFields: SakaSearchField<T>[];
  filters?: SakaFilter<T>[];
  groupBys?: SakaGroupBy<T>[];
  kanbanCard?: (r: T) => React.ReactNode;
  /** Group-by key used for kanban columns when no group by is active. */
  kanbanGroupBy?: string;
  defaultView?: ViewMode;
  /** Group-by keys active when the view opens (e.g. a report menu grouped by product). */
  defaultGroupBy?: string[];
  onOpen?: (r: T) => void;
  onNew?: () => void;
  newLabel?: string;
  actions?: SakaAction<T>[];
  extraButtons?: React.ReactNode;
  /** Business-document template for Print action (report). */
  printDoc?: (r: T) => PrintDoc;
  /** Print selected rows as a PDF report (/report/pdf/…) of this model; ids default to rowKey. */
  printReport?: { model: string; id?: (r: T) => string };
  debugTag?: React.ReactNode;
  pageSize?: number;
  /** Disable row animation on very large lists. */
  emptyText?: string;
}

type Facet =
  | { type: 'search'; field: string; label: string; values: string[] }
  | { type: 'filter'; group: string; keys: string[] }
  | { type: 'groupby'; keys: string[] }
  /** Drill-down from a pivot cell / graph bar: group-by key = value conditions. */
  | { type: 'drill'; conds: [string, string][] };

const csvCell = (v: unknown) => {
  let s = v === null || v === undefined ? '' : String(v);
  // anti formula-injection (selaras SpreadsheetExportSanitizer di backend)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};

const readStoredView = (id: string, fallback: ViewMode): ViewMode => {
  const v = localStorage.getItem(`saka_view_${id}`);
  return v === 'list' || v === 'kanban' || v === 'pivot' || v === 'graph' ? v : fallback;
};

export function SakaListView<T>(props: SakaListViewProps<T>) {
  const {
    viewId,
    title,
    records,
    rowKey,
    columns,
    searchFields,
    filters = [],
    groupBys = [],
    kanbanCard,
    kanbanGroupBy,
    defaultView = 'list',
    defaultGroupBy,
    onOpen,
    onNew,
    newLabel = 'New',
    actions = [],
    extraButtons,
    printDoc,
    printReport,
    debugTag,
    pageSize = 80,
    emptyText = 'Belum ada data. Klik New untuk membuat record pertama.'
  } = props;

  const analytic = groupBys.length > 0;
  const [view, setView] = useState<ViewMode>(() => {
    const v = readStoredView(viewId, defaultView);
    if (v === 'kanban' && !kanbanCard) return 'list';
    if ((v === 'pivot' || v === 'graph') && !analytic) return 'list';
    return v;
  });
  const [pivotRow, setPivotRow] = useState<string | undefined>(undefined);
  const [pivotCol, setPivotCol] = useState<string | undefined>(undefined);
  const [measure, setMeasure] = useState<string | undefined>(undefined);
  const [graphType, setGraphType] = useState<GraphType>('bar');
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeSearchIdx, setActiveSearchIdx] = useState(0);
  const [panelOpen, setPanelOpen] = useState(false);
  const [facets, setFacets] = useState<Facet[]>(() => {
    const defaults = filters.filter((f) => f.defaultOn);
    const byGroup = new Map<string, string[]>();
    defaults.forEach((f) => byGroup.set(f.group ?? f.key, [...(byGroup.get(f.group ?? f.key) ?? []), f.key]));
    const out: Facet[] = [...byGroup.entries()].map(([group, keys]) => ({ type: 'filter' as const, group, keys }));
    const gb = (defaultGroupBy ?? []).filter((k) => groupBys.some((g) => g.key === k));
    if (gb.length) out.push({ type: 'groupby', keys: gb });
    return out;
  });
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' } | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(0);
  const [hiddenCols, setHiddenCols] = useState<Set<string>>(
    () => new Set(columns.filter((c) => c.optional === 'hide').map((c) => c.key))
  );
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    localStorage.setItem(`saka_view_${viewId}`, view);
  }, [view, viewId]);

  // tutup dropdown saat klik di luar
  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
        setPanelOpen(false);
      }
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  useEffect(() => setPage(0), [facets, sort]);

  const activeGroupKeys = useMemo(
    () => facets.filter((f): f is Extract<Facet, { type: 'groupby' }> => f.type === 'groupby').flatMap((f) => f.keys),
    [facets]
  );
  const activeFilterKeys = useMemo(
    () => new Set(facets.filter((f): f is Extract<Facet, { type: 'filter' }> => f.type === 'filter').flatMap((f) => f.keys)),
    [facets]
  );

  // ---- domain evaluation ----
  const filtered = useMemo(() => {
    return records.filter((r) => {
      for (const f of facets) {
        if (f.type === 'search') {
          const sf = searchFields.find((s) => s.key === f.field);
          if (!sf) continue;
          const v = (sf.value(r) ?? '').toString().toLowerCase();
          if (!f.values.some((q) => v.includes(q.toLowerCase()))) return false;
        } else if (f.type === 'filter') {
          const preds = filters.filter((x) => f.keys.includes(x.key));
          if (preds.length && !preds.some((p) => p.predicate(r))) return false;
        } else if (f.type === 'drill') {
          for (const [k, v] of f.conds) {
            const g = groupBys.find((x) => x.key === k);
            if (g && (g.value(r) || 'None') !== v) return false;
          }
        }
      }
      return true;
    });
  }, [records, facets, searchFields, filters, groupBys]);

  const sorted = useMemo(() => {
    if (!sort) return filtered;
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.value) return filtered;
    const dir = sort.dir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const va = col.value!(a);
      const vb = col.value!(b);
      if (va === vb) return 0;
      if (va === null || va === undefined) return 1;
      if (vb === null || vb === undefined) return -1;
      return (typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb))) * dir;
    });
  }, [filtered, sort, columns]);

  const visibleCols = columns.filter((c) => !hiddenCols.has(c.key));
  const optionalCols = columns.filter((c) => c.optional);
  const sumCols = visibleCols.filter((c) => c.sum && c.value);
  const sumOf = (rows: T[], c: SakaColumn<T>) => rows.reduce((acc, r) => acc + (Number(c.value!(r)) || 0), 0);

  // ---- search facets ----
  const addSearchFacet = (fieldKey: string, text: string) => {
    const sf = searchFields.find((s) => s.key === fieldKey);
    if (!sf || !text.trim()) return;
    setFacets((fs) => {
      const existing = fs.find((f) => f.type === 'search' && f.field === fieldKey) as Extract<Facet, { type: 'search' }> | undefined;
      if (existing) {
        return fs.map((f) => (f === existing ? { ...existing, values: [...existing.values, text.trim()] } : f));
      }
      return [...fs, { type: 'search', field: fieldKey, label: sf.label, values: [text.trim()] }];
    });
    setQuery('');
    setSearchOpen(false);
    setActiveSearchIdx(0);
  };

  const toggleFilter = (f: SakaFilter<T>) => {
    const group = f.group ?? f.key;
    setFacets((fs) => {
      const existing = fs.find((x) => x.type === 'filter' && x.group === group) as Extract<Facet, { type: 'filter' }> | undefined;
      if (!existing) return [...fs, { type: 'filter', group, keys: [f.key] }];
      const keys = existing.keys.includes(f.key) ? existing.keys.filter((k) => k !== f.key) : [...existing.keys, f.key];
      return keys.length ? fs.map((x) => (x === existing ? { ...existing, keys } : x)) : fs.filter((x) => x !== existing);
    });
  };

  const toggleGroupBy = (g: SakaGroupBy<T>) => {
    setCollapsed(new Set());
    setFacets((fs) => {
      const existing = fs.find((x) => x.type === 'groupby') as Extract<Facet, { type: 'groupby' }> | undefined;
      if (!existing) return [...fs, { type: 'groupby', keys: [g.key] }];
      const keys = existing.keys.includes(g.key) ? existing.keys.filter((k) => k !== g.key) : [...existing.keys, g.key];
      return keys.length ? fs.map((x) => (x === existing ? { type: 'groupby', keys } : x)) : fs.filter((x) => x !== existing);
    });
  };

  const facetText = (f: Facet) => {
    if (f.type === 'search') return { icon: <SearchOutlined />, label: f.label, text: f.values.join(' or ') };
    if (f.type === 'filter')
      return { icon: <FilterOutlined />, label: '', text: f.keys.map((k) => filters.find((x) => x.key === k)?.label ?? k).join(' or ') };
    if (f.type === 'drill')
      return {
        icon: <FilterOutlined />,
        label: '',
        text: f.conds.map(([k, v]) => `${groupBys.find((x) => x.key === k)?.label ?? k}: ${v}`).join(' & ')
      };
    return { icon: <GroupOutlined />, label: '', text: f.keys.map((k) => groupBys.find((x) => x.key === k)?.label ?? k).join(' > ') };
  };

  const onSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (query.trim() && searchFields.length) addSearchFacet(searchFields[activeSearchIdx]?.key ?? searchFields[0].key, query);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveSearchIdx((i) => Math.min(i + 1, searchFields.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveSearchIdx((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Backspace' && !query && facets.length) {
      setFacets((fs) => fs.slice(0, -1));
    } else if (e.key === 'Escape') {
      setSearchOpen(false);
      setPanelOpen(false);
    }
  };

  // ---- grouping tree ----
  interface GroupNode {
    id: string;
    label: string;
    rows: T[];
    children?: GroupNode[];
  }
  const buildGroups = (rows: T[], keys: string[], prefix: string): GroupNode[] => {
    const [first, ...rest] = keys;
    const g = groupBys.find((x) => x.key === first);
    if (!g) return [];
    const map = new Map<string, T[]>();
    rows.forEach((r) => {
      const label = g.value(r) || 'None';
      map.set(label, [...(map.get(label) ?? []), r]);
    });
    return [...map.entries()].map(([label, groupRows]) => {
      const id = `${prefix}/${first}:${label}`;
      return { id, label, rows: groupRows, children: rest.length ? buildGroups(groupRows, rest, id) : undefined };
    });
  };
  const groups = activeGroupKeys.length ? buildGroups(sorted, activeGroupKeys, '') : null;

  // ---- paging (only when not grouped) ----
  const total = sorted.length;
  const pageRows = groups ? sorted : sorted.slice(page * pageSize, page * pageSize + pageSize);
  const pagerText = groups
    ? `${groups.length} grup`
    : total === 0
    ? '0'
    : `${page * pageSize + 1}-${Math.min(total, (page + 1) * pageSize)} / ${total}`;

  // ---- selection ----
  const selectedRows = sorted.filter((r) => selected.has(rowKey(r)));
  const printSelected = () => {
    if (printReport) void openReport(printReport.model, selectedRows.map((r) => (printReport.id ?? rowKey)(r)));
    else if (printDoc) printDocuments(selectedRows.map(printDoc));
  };
  const allPageSelected = pageRows.length > 0 && pageRows.every((r) => selected.has(rowKey(r)));
  const toggleRow = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const toggleAll = () =>
    setSelected((s) => {
      const n = new Set(s);
      if (allPageSelected) pageRows.forEach((r) => n.delete(rowKey(r)));
      else pageRows.forEach((r) => n.add(rowKey(r)));
      return n;
    });

  const exportCsv = (rows: T[]) => {
    const cols = visibleCols.filter((c) => c.value);
    const lines = [cols.map((c) => csvCell(c.title)).join(',')];
    rows.forEach((r) => lines.push(cols.map((c) => csvCell(c.value!(r))).join(',')));
    const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${viewId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const printList = () => {
    const cols = visibleCols.filter((c) => c.value);
    const cellText = (r: T, c: SakaColumn<T>) => {
      const v = c.value!(r);
      if (typeof v === 'number' && c.formatSum) {
        const f = c.formatSum(v);
        return typeof f === 'string' ? f : v.toLocaleString('id-ID');
      }
      return typeof v === 'number' ? v.toLocaleString('id-ID') : String(v ?? '');
    };
    const sumText = (rows: T[]) =>
      cols.map((c, i) => {
        if (i === 0 || !c.sum) return '';
        const n = sumOf(rows, c);
        const f = c.formatSum?.(n);
        return typeof f === 'string' ? f : n.toLocaleString('id-ID');
      });
    const firstGroup = activeGroupKeys[0] ? groupBys.find((g) => g.key === activeGroupKeys[0]) : undefined;
    const groupsForPrint = firstGroup
      ? [...sorted.reduce((m, r) => m.set(firstGroup.value(r) || 'None', [...(m.get(firstGroup.value(r) || 'None') ?? []), r]), new Map<string, T[]>())].map(
          ([label, rows]) => ({ label, rows: rows.map((r) => cols.map((c) => cellText(r, c))), subtotal: sumText(rows) })
        )
      : undefined;
    const totals = cols.some((c) => c.sum) ? ['Total', ...sumText(sorted).slice(1)] : undefined;
    printListReport({
      title,
      filters: facets.map((f) => facetText(f).text),
      columns: cols.map((c) => ({ title: c.title, align: c.align })),
      rows: groupsForPrint ? undefined : sorted.map((r) => cols.map((c) => cellText(r, c))),
      groups: groupsForPrint,
      totals
    });
  };

  const filterGroups = useMemo(() => {
    const out: SakaFilter<T>[][] = [];
    let current = '';
    filters.forEach((f) => {
      const g = f.group ?? f.key;
      if (g !== current || !out.length) {
        out.push([f]);
        current = g;
      } else out[out.length - 1].push(f);
    });
    return out;
  }, [filters]);

  // ---- renderers ----
  const renderRow = (r: T, depth: number) => {
    const id = rowKey(r);
    const isSel = selected.has(id);
    return (
      <tr
        key={id}
        onClick={() => onOpen?.(r)}
        className={`saka-row border-b border-[#EEF2F6] dark:border-slate-700/40 ${onOpen ? 'cursor-pointer' : ''} ${
          isSel ? 'bg-[#00A1FF]/8' : 'hover:bg-[#00A1FF]/5'
        }`}
      >
        <td className="w-10 px-3" onClick={(e) => e.stopPropagation()}>
          <Checkbox checked={isSel} onChange={() => toggleRow(id)} />
        </td>
        {visibleCols.map((c, ci) => (
          <td
            key={c.key}
            className={`py-2 px-3 text-[13px] ${c.align === 'right' ? 'text-right tabular-nums' : c.align === 'center' ? 'text-center' : ''}`}
            style={ci === 0 && depth ? { paddingLeft: 12 + depth * 18 } : undefined}
          >
            {c.render ? c.render(r) : String(c.value?.(r) ?? '')}
          </td>
        ))}
        {optionalCols.length > 0 && <td />}
      </tr>
    );
  };

  const renderGroup = (g: GroupNode, depth: number): React.ReactNode => {
    const isCollapsed = collapsed.has(g.id);
    return (
      <React.Fragment key={g.id}>
        <tr
          className="saka-group-row cursor-pointer bg-[#F4F7FB] dark:bg-slate-800/60 hover:bg-[#EAF2FB] dark:hover:bg-slate-800 border-b border-[#E0E6EB] dark:border-slate-700/60"
          onClick={() =>
            setCollapsed((s) => {
              const n = new Set(s);
              if (n.has(g.id)) n.delete(g.id);
              else n.add(g.id);
              return n;
            })
          }
        >
          <td className="w-10 px-3" />
          {visibleCols.map((c, ci) =>
            ci === 0 ? (
              <td key={c.key} className="py-2 px-3 text-[13px] font-semibold" style={{ paddingLeft: 12 + depth * 18 }}>
                <span className="inline-flex items-center gap-1.5">
                  {isCollapsed ? <CaretRightOutlined className="text-[10px]" /> : <CaretDownOutlined className="text-[10px]" />}
                  {g.label} <span className="text-[#5A6A85] font-normal">({g.rows.length})</span>
                </span>
              </td>
            ) : (
              <td key={c.key} className={`py-2 px-3 text-[13px] font-semibold ${c.align === 'right' ? 'text-right tabular-nums' : ''}`}>
                {c.sum && c.value ? (c.formatSum ? c.formatSum(sumOf(g.rows, c)) : sumOf(g.rows, c).toLocaleString('id-ID')) : null}
              </td>
            )
          )}
          {optionalCols.length > 0 && <td />}
        </tr>
        {!isCollapsed &&
          (g.children ? g.children.map((child) => renderGroup(child, depth + 1)) : g.rows.map((r) => renderRow(r, depth + 1)))}
      </React.Fragment>
    );
  };

  const kanbanKey = activeGroupKeys[0] ?? kanbanGroupBy;
  const kanbanGroupDef = groupBys.find((g) => g.key === kanbanKey);
  const kanbanColumns = useMemo(() => {
    if (!kanbanGroupDef) return null;
    const map = new Map<string, T[]>();
    sorted.forEach((r) => {
      const label = kanbanGroupDef.value(r) || 'None';
      map.set(label, [...(map.get(label) ?? []), r]);
    });
    return [...map.entries()];
  }, [sorted, kanbanGroupDef]);

  // ---- pivot / graph model (shared, by convention) ----
  const measures = columns.filter((c) => c.sum && c.value);
  const measureKey = measure ?? sumCols[0]?.key ?? measures[0]?.key ?? COUNT;
  const measureCol = measures.find((c) => c.key === measureKey);
  const measureLabel = measureCol?.title ?? 'Count';
  const measureOf = (rows: T[]) => (measureCol ? sumOf(rows, measureCol) : rows.length);
  const fmtMeasure = (n: number): React.ReactNode =>
    measureCol?.formatSum ? measureCol.formatSum(n) : n.toLocaleString('id-ID');
  const rowDimKey = pivotRow ?? activeGroupKeys[0] ?? kanbanGroupBy ?? groupBys[0]?.key;
  const rowDim = groupBys.find((g) => g.key === rowDimKey);
  const colDimKey = pivotCol === undefined ? activeGroupKeys.find((k) => k !== rowDimKey) : pivotCol || undefined;
  const colDim = colDimKey && colDimKey !== rowDimKey ? groupBys.find((g) => g.key === colDimKey) : undefined;
  const byLabel = (a: string, b: string) => a.localeCompare(b, 'id', { numeric: true });

  const pivot = (() => {
    if (!rowDim || (view !== 'pivot' && view !== 'graph')) return null;
    const cells = new Map<string, Map<string, T[]>>();
    const rowMap = new Map<string, T[]>();
    const colMap = new Map<string, T[]>();
    sorted.forEach((r) => {
      const rl = rowDim.value(r) || 'None';
      rowMap.set(rl, [...(rowMap.get(rl) ?? []), r]);
      if (colDim) {
        const cl = colDim.value(r) || 'None';
        colMap.set(cl, [...(colMap.get(cl) ?? []), r]);
        const row = cells.get(rl) ?? new Map<string, T[]>();
        row.set(cl, [...(row.get(cl) ?? []), r]);
        cells.set(rl, row);
      }
    });
    const rowLabels = [...rowMap.keys()].sort(byLabel);
    const colLabels = [...colMap.keys()].sort(byLabel);
    const cellVal = (rl: string, cl: string) => {
      const rows = cells.get(rl)?.get(cl);
      return rows ? measureOf(rows) : null;
    };
    let max = 0;
    rowLabels.forEach((rl) =>
      colDim ? colLabels.forEach((cl) => (max = Math.max(max, Math.abs(cellVal(rl, cl) ?? 0)))) : (max = Math.max(max, Math.abs(measureOf(rowMap.get(rl)!))))
    );
    return { rowLabels, colLabels, rowMap, colMap, cellVal, max };
  })();

  const drill = (conds: [string, string][]) => {
    setFacets((fs) => [...fs, { type: 'drill', conds }]);
    setView('list');
  };

  const exportPivotCsv = () => {
    if (!pivot || !rowDim) return;
    const head = [rowDim.label, ...(colDim ? pivot.colLabels : []), `Total ${measureLabel}`];
    const lines = [head.map(csvCell).join(',')];
    pivot.rowLabels.forEach((rl) =>
      lines.push(
        [rl, ...(colDim ? pivot.colLabels.map((cl) => pivot.cellVal(rl, cl) ?? '') : []), measureOf(pivot.rowMap.get(rl)!)]
          .map(csvCell)
          .join(',')
      )
    );
    lines.push(['Total', ...(colDim ? pivot.colLabels.map((cl) => measureOf(pivot.colMap.get(cl)!)) : []), measureOf(sorted)].map(csvCell).join(','));
    const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${viewId}-pivot.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const heat = (v: number | null) =>
    v && pivot?.max ? { backgroundColor: `rgba(0,161,255,${(0.04 + 0.2 * (Math.abs(v) / pivot.max)).toFixed(3)})` } : undefined;

  const dimOptions = groupBys.map((g) => ({ value: g.key, label: g.label }));
  const analyticToolbar = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 border-b border-[#EEF2F6] dark:border-slate-700/60 text-[12px]">
      <label className="flex items-center gap-1.5 text-[#5A6A85]">
        Measure
        <Select
          size="small"
          value={measureKey}
          onChange={setMeasure}
          style={{ minWidth: 130 }}
          options={[...measures.map((m) => ({ value: m.key, label: m.title })), { value: COUNT, label: 'Count' }]}
        />
      </label>
      <label className="flex items-center gap-1.5 text-[#5A6A85]">
        {view === 'graph' && graphType !== 'pie' ? 'Sumbu X' : 'Baris'}
        <Select size="small" value={rowDimKey} onChange={setPivotRow} style={{ minWidth: 140 }} options={dimOptions} />
      </label>
      {!(view === 'graph' && graphType === 'pie') && (
        <label className="flex items-center gap-1.5 text-[#5A6A85]">
          {view === 'graph' ? 'Seri / Stack' : 'Kolom'}
          <Select
            size="small"
            value={colDim?.key ?? ''}
            onChange={(v) => setPivotCol(v)}
            style={{ minWidth: 140 }}
            options={[{ value: '', label: '— Tidak ada —' }, ...dimOptions.filter((o) => o.value !== rowDimKey)]}
          />
        </label>
      )}
      {view === 'pivot' && colDim && (
        <Tooltip title="Tukar baris & kolom">
          <Button
            size="small"
            icon={<SwapOutlined />}
            onClick={() => {
              const r = rowDimKey;
              setPivotRow(colDim.key);
              setPivotCol(r);
            }}
          />
        </Tooltip>
      )}
      {view === 'graph' && (
        <div className="flex rounded-md border border-[#D5DDE6] dark:border-slate-600 overflow-hidden">
          {(
            [
              ['bar', <BarChartOutlined key="b" />, 'Bar'],
              ['line', <LineChartOutlined key="l" />, 'Line'],
              ['pie', <PieChartOutlined key="p" />, 'Pie']
            ] as [GraphType, React.ReactNode, string][]
          ).map(([t, icon, label]) => (
            <Tooltip key={t} title={`${label} chart`}>
              <button
                type="button"
                onClick={() => setGraphType(t)}
                className={`h-6 w-8 flex items-center justify-center transition ${
                  graphType === t ? 'bg-[#714B67] text-white' : 'text-[#5A6A85] hover:bg-slate-500/10'
                }`}
              >
                {icon}
              </button>
            </Tooltip>
          ))}
        </div>
      )}
      <div className="flex-1" />
      {view === 'pivot' && (
        <Button size="small" icon={<DownloadOutlined />} onClick={exportPivotCsv}>
          Download CSV
        </Button>
      )}
    </div>
  );

  const graphData = pivot
    ? pivot.rowLabels.map((rl) => {
        const d: Record<string, string | number> = { name: rl, [measureLabel]: measureOf(pivot.rowMap.get(rl)!) };
        if (colDim) pivot.colLabels.forEach((cl) => (d[cl] = pivot.cellVal(rl, cl) ?? 0));
        return d;
      })
    : [];
  const series = colDim && pivot ? pivot.colLabels : [measureLabel];
  const tooltipFmt = (v: unknown) => (measureCol?.formatSum ? (measureCol.formatSum(Number(v)) as React.ReactNode) : Number(v).toLocaleString('id-ID'));
  const onChartClick = (rl?: string, cl?: string) => {
    if (!rowDim || !rl) return;
    const conds: [string, string][] = [[rowDim.key, rl]];
    if (colDim && cl && cl !== measureLabel) conds.push([colDim.key, cl]);
    drill(conds);
  };

  const viewModes: [ViewMode, React.ReactNode, string][] = [
    ...(kanbanCard ? ([['kanban', <AppstoreOutlined key="k" />, 'Kanban']] as [ViewMode, React.ReactNode, string][]) : []),
    ['list', <BarsOutlined key="l" />, 'List'],
    ...(analytic
      ? ([
          ['pivot', <TableOutlined key="p" />, 'Pivot'],
          ['graph', <AreaChartOutlined key="g" />, 'Graph']
        ] as [ViewMode, React.ReactNode, string][])
      : [])
  ];

  const renderCard = (r: T, i: number) => (
    <div
      key={rowKey(r)}
      onClick={() => onOpen?.(r)}
      style={{ animationDelay: `${Math.min(i, 20) * 25}ms` }}
      className="saka-tile saka-kanban-card cursor-pointer rounded-xl border border-[#E0E6EB] dark:border-slate-700/70 bg-white dark:bg-[#1A2537] p-3 hover:border-[#00A1FF]"
    >
      {kanbanCard!(r)}
    </div>
  );

  return (
    <div className="space-y-3">
      {/* ===================== CONTROL PANEL ===================== */}
      <div className="mm-card bg-white dark:bg-[#1A2537] px-4 py-3 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto] items-center gap-3">
        {/* left: New + breadcrumb */}
        <div className="flex items-center gap-2 min-w-0">
          {onNew && (
            <Button type="primary" size="middle" icon={<PlusOutlined />} onClick={onNew} className="shrink-0">
              {newLabel}
            </Button>
          )}
          <span className="text-base font-semibold text-[#111C2D] dark:text-white truncate">{title}</span>
          <Dropdown
            trigger={['click']}
            menu={{
              items: [
                { key: 'export', icon: <DownloadOutlined />, label: `Export semua (${total})`, onClick: () => exportCsv(sorted) },
                { key: 'print-list', icon: <PrinterOutlined />, label: `Print daftar (${total})`, onClick: printList }
              ]
            }}
          >
            <Button type="text" size="small" icon={<SettingOutlined />} className="text-[#5A6A85]" />
          </Dropdown>
          {debugTag}
        </div>

        {/* center: search with facets */}
        <div ref={searchBoxRef} className="relative">
          <div
            className="flex items-center flex-wrap gap-1 min-h-[36px] rounded-lg border border-[#D5DDE6] dark:border-slate-600 bg-white dark:bg-slate-900/40 pl-2 pr-1 focus-within:border-[#00A1FF] focus-within:ring-2 focus-within:ring-[#00A1FF]/15 transition"
            onClick={() => inputRef.current?.focus()}
          >
            <SearchOutlined className="text-[#5A6A85] mr-1" />
            {facets.map((f, i) => {
              const t = facetText(f);
              return (
                <span
                  key={i}
                  className="saka-facet inline-flex items-center rounded-md overflow-hidden border border-[#C9D6E3] dark:border-slate-600 text-[12px]"
                >
                  <span className="px-1.5 py-0.5 bg-[#714B67] text-white flex items-center gap-1">
                    {t.icon}
                    {t.label && <span>{t.label}</span>}
                  </span>
                  <span className="px-1.5 py-0.5 bg-[#F4F7FB] dark:bg-slate-800">{t.text}</span>
                  <button
                    type="button"
                    className="px-1 py-0.5 bg-[#F4F7FB] dark:bg-slate-800 hover:text-red-500"
                    onClick={(e) => {
                      e.stopPropagation();
                      setFacets((fs) => fs.filter((_, j) => j !== i));
                    }}
                  >
                    <CloseOutlined className="text-[9px]" />
                  </button>
                </span>
              );
            })}
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setSearchOpen(!!e.target.value);
                setPanelOpen(false);
                setActiveSearchIdx(0);
              }}
              onKeyDown={onSearchKeyDown}
              placeholder={facets.length ? '' : 'Search...'}
              className="flex-1 min-w-[80px] bg-transparent outline-none text-[13px] py-1"
            />
            <button
              type="button"
              title="Toggle Search Panel"
              onClick={(e) => {
                e.stopPropagation();
                setPanelOpen((v) => !v);
                setSearchOpen(false);
              }}
              className={`h-7 w-7 rounded-md flex items-center justify-center transition ${
                panelOpen ? 'bg-[#00A1FF]/15 text-[#00A1FF]' : 'text-[#5A6A85] hover:bg-slate-500/10'
              }`}
            >
              <CaretDownOutlined className={`text-[11px] transition-transform ${panelOpen ? 'rotate-180' : ''}`} />
            </button>
          </div>

          {/* autocomplete: "Search <field> for: <query>" */}
          {searchOpen && query && (
            <div className="saka-dropdown absolute z-40 left-0 right-0 mt-1 rounded-lg border border-[#E0E6EB] dark:border-slate-700 bg-white dark:bg-[#1A2537] shadow-materialmLg py-1">
              {searchFields.map((sf, i) => (
                <button
                  key={sf.key}
                  type="button"
                  onMouseEnter={() => setActiveSearchIdx(i)}
                  onClick={() => addSearchFacet(sf.key, query)}
                  className={`w-full text-left px-3 py-1.5 text-[13px] ${i === activeSearchIdx ? 'bg-[#00A1FF]/10' : ''}`}
                >
                  Search <strong>{sf.label}</strong> for: <em className="not-italic font-semibold text-[#00A1FF]">{query}</em>
                </button>
              ))}
            </div>
          )}

          {/* search panel: Filters | Group By | Favorites */}
          {panelOpen && (
            <div className="saka-dropdown absolute z-40 left-0 right-0 lg:left-auto lg:w-[620px] mt-1 rounded-xl border border-[#E0E6EB] dark:border-slate-700 bg-white dark:bg-[#1A2537] shadow-materialmLg p-4 grid grid-cols-1 sm:grid-cols-3 gap-4 text-[13px]">
              <div>
                <div className="font-semibold mb-2 flex items-center gap-1.5 text-[#714B67] dark:text-purple-300">
                  <FilterOutlined /> Filters
                </div>
                {filterGroups.length === 0 && <div className="text-[#5A6A85]">—</div>}
                {filterGroups.map((grp, gi) => (
                  <div key={gi} className={gi ? 'border-t border-[#EEF2F6] dark:border-slate-700/60 pt-1 mt-1' : ''}>
                    {grp.map((f) => (
                      <button
                        key={f.key}
                        type="button"
                        onClick={() => toggleFilter(f)}
                        className="w-full text-left px-2 py-1 rounded hover:bg-slate-500/10 flex items-center gap-2"
                      >
                        <span className={`w-3 text-[#00A1FF] ${activeFilterKeys.has(f.key) ? '' : 'invisible'}`}>✓</span>
                        {f.label}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
              <div>
                <div className="font-semibold mb-2 flex items-center gap-1.5 text-[#00A1FF]">
                  <GroupOutlined /> Group By
                </div>
                {groupBys.length === 0 && <div className="text-[#5A6A85]">—</div>}
                {groupBys.map((g) => (
                  <button
                    key={g.key}
                    type="button"
                    onClick={() => toggleGroupBy(g)}
                    className="w-full text-left px-2 py-1 rounded hover:bg-slate-500/10 flex items-center gap-2"
                  >
                    <span className={`w-3 text-[#00A1FF] ${activeGroupKeys.includes(g.key) ? '' : 'invisible'}`}>✓</span>
                    {g.label}
                  </button>
                ))}
              </div>
              <div>
                <div className="font-semibold mb-2 flex items-center gap-1.5 text-amber-500">
                  <StarOutlined /> Favorites
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setFacets([]);
                    setSort(null);
                  }}
                  className="w-full text-left px-2 py-1 rounded hover:bg-slate-500/10"
                >
                  Reset ke tampilan awal
                </button>
                <button
                  type="button"
                  onClick={() => exportCsv(sorted)}
                  className="w-full text-left px-2 py-1 rounded hover:bg-slate-500/10"
                >
                  Export hasil ({total})
                </button>
              </div>
            </div>
          )}
        </div>

        {/* right: selection actions / pager / view switcher */}
        <div className="flex items-center justify-end gap-2 flex-wrap">
          {selectedRows.length > 0 && (
            <div className="saka-subbar flex items-center gap-1.5">
              <Tag color="blue" className="m-0">
                {selectedRows.length} selected
              </Tag>
              <Dropdown
                trigger={['click']}
                menu={{
                  items: [
                    { key: 'export', icon: <DownloadOutlined />, label: 'Export', onClick: () => exportCsv(selectedRows) },
                    ...(printDoc
                      ? [{ key: 'print', icon: <PrinterOutlined />, label: `Print (${selectedRows.length})`, onClick: () => printSelected() }]
                      : []),
                    ...actions.map((a) => ({
                      key: a.key,
                      danger: a.danger,
                      label: a.confirm ? (
                        <Popconfirm
                          title={a.confirm.replace('{n}', String(selectedRows.length))}
                          onConfirm={async () => {
                            await a.onClick(selectedRows);
                            setSelected(new Set());
                          }}
                        >
                          <span onClick={(e) => e.stopPropagation()}>{a.label}</span>
                        </Popconfirm>
                      ) : (
                        a.label
                      ),
                      onClick: a.confirm
                        ? undefined
                        : async () => {
                            await a.onClick(selectedRows);
                            setSelected(new Set());
                          }
                    }))
                  ]
                }}
              >
                <Button size="small" icon={<SettingOutlined />}>
                  Actions
                </Button>
              </Dropdown>
              {printDoc && (
                <Tooltip title="Print dokumen terpilih">
                  <Button size="small" icon={<PrinterOutlined />} onClick={() => printSelected()} />
                </Tooltip>
              )}
              <Button size="small" type="text" onClick={() => setSelected(new Set())}>
                Unselect
              </Button>
            </div>
          )}
          {extraButtons}
          <span className="text-[12px] text-[#5A6A85] tabular-nums whitespace-nowrap">{pagerText}</span>
          {!groups && (view === 'list' || view === 'kanban') && (
            <Button.Group size="small">
              <Button icon={<LeftOutlined />} disabled={page === 0} onClick={() => setPage((p) => p - 1)} />
              <Button icon={<RightOutlined />} disabled={(page + 1) * pageSize >= total} onClick={() => setPage((p) => p + 1)} />
            </Button.Group>
          )}
          {viewModes.length > 1 && (
            <div className="flex rounded-lg border border-[#D5DDE6] dark:border-slate-600 overflow-hidden">
              {viewModes.map(([mode, icon, label]) => (
                <Tooltip key={mode} title={label}>
                  <button
                    type="button"
                    aria-label={`${label} view`}
                    onClick={() => setView(mode)}
                    className={`h-8 w-9 flex items-center justify-center transition ${
                      view === mode ? 'bg-[#00A1FF] text-white' : 'text-[#5A6A85] hover:bg-slate-500/10'
                    }`}
                  >
                    {icon}
                  </button>
                </Tooltip>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ===================== LIST VIEW ===================== */}
      {view === 'list' && (
        <div key={`list-${activeGroupKeys.join(',')}`} className="saka-page mm-card bg-white dark:bg-[#1A2537] overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b border-[#E0E6EB] dark:border-slate-700 bg-white dark:bg-[#1A2537]">
                <th className="w-10 px-3 py-2.5 text-left">
                  <Checkbox checked={allPageSelected} indeterminate={!allPageSelected && pageRows.some((r) => selected.has(rowKey(r)))} onChange={toggleAll} />
                </th>
                {visibleCols.map((c) => {
                  const canSort = c.sortable !== false && !!c.value;
                  const isSorted = sort?.key === c.key;
                  return (
                    <th
                      key={c.key}
                      style={{ width: c.width }}
                      onClick={() =>
                        canSort &&
                        setSort((s) =>
                          s?.key === c.key ? (s.dir === 'asc' ? { key: c.key, dir: 'desc' } : null) : { key: c.key, dir: 'asc' }
                        )
                      }
                      className={`group py-2.5 px-3 text-[13px] font-semibold text-[#2A3547] dark:text-slate-200 whitespace-nowrap select-none ${
                        c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : 'text-left'
                      } ${canSort ? 'cursor-pointer hover:text-[#00A1FF]' : ''}`}
                    >
                      {c.title}
                      {canSort && (
                        <span className={`ml-1 text-[10px] ${isSorted ? 'text-[#00A1FF]' : 'opacity-0 group-hover:opacity-50'}`}>
                          {isSorted && sort?.dir === 'desc' ? <SortDescendingOutlined /> : <SortAscendingOutlined />}
                        </span>
                      )}
                    </th>
                  );
                })}
                {optionalCols.length > 0 && (
                  <th className="w-8 px-1 text-right">
                    <Dropdown
                      trigger={['click']}
                      menu={{
                        items: optionalCols.map((c) => ({
                          key: c.key,
                          label: (
                            <Checkbox checked={!hiddenCols.has(c.key)}>
                              {c.title}
                            </Checkbox>
                          ),
                          onClick: () =>
                            setHiddenCols((h) => {
                              const n = new Set(h);
                              if (n.has(c.key)) n.delete(c.key);
                              else n.add(c.key);
                              return n;
                            })
                        }))
                      }}
                    >
                      <Button type="text" size="small" icon={<SlidersOutlined />} className="text-[#5A6A85]" />
                    </Dropdown>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {groups ? groups.map((g) => renderGroup(g, 0)) : pageRows.map((r) => renderRow(r, 0))}
              {total === 0 && (
                <tr>
                  <td colSpan={visibleCols.length + 1 + (optionalCols.length ? 1 : 0)} className="py-12">
                    <Empty description={facets.length ? 'Tidak ada record yang cocok dengan pencarian.' : emptyText} />
                  </td>
                </tr>
              )}
            </tbody>
            {sumCols.length > 0 && total > 0 && (
              <tfoot>
                <tr className="border-t-2 border-[#E0E6EB] dark:border-slate-700">
                  <td />
                  {visibleCols.map((c) => (
                    <td key={c.key} className={`py-2 px-3 text-[13px] font-bold ${c.align === 'right' ? 'text-right tabular-nums' : ''}`}>
                      {c.sum && c.value ? (c.formatSum ? c.formatSum(sumOf(sorted, c)) : sumOf(sorted, c).toLocaleString('id-ID')) : null}
                    </td>
                  ))}
                  {optionalCols.length > 0 && <td />}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}

      {/* ===================== KANBAN VIEW ===================== */}
      {view === 'kanban' && kanbanCard && (
        <div key={`kanban-${kanbanKey ?? ''}`} className="saka-page">
          {total === 0 ? (
            <div className="mm-card bg-white dark:bg-[#1A2537] py-12">
              <Empty description={facets.length ? 'Tidak ada record yang cocok dengan pencarian.' : emptyText} />
            </div>
          ) : kanbanColumns ? (
            <div className="flex gap-3 overflow-x-auto pb-2 items-start">
              {kanbanColumns.map(([label, rows]) => (
                <div key={label} className="w-72 shrink-0 rounded-xl bg-[#F4F7FB] dark:bg-slate-800/50 p-2.5 space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-[13px] font-semibold text-[#111C2D] dark:text-white truncate">{label}</span>
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-white dark:bg-slate-700 text-[#5A6A85] dark:text-slate-300">
                      {rows.length}
                    </span>
                  </div>
                  {sumCols[0] && (
                    <div className="h-1.5 rounded-full bg-[#00A1FF]/20 overflow-hidden mx-1">
                      <div
                        className="h-full bg-[#00A1FF] rounded-full saka-progress"
                        style={{ width: `${Math.max(6, (sumOf(rows, sumCols[0]) / Math.max(1, sumOf(sorted, sumCols[0]))) * 100)}%` }}
                      />
                    </div>
                  )}
                  <div className="space-y-2">{rows.map((r, i) => renderCard(r, i))}</div>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              {sorted.map((r, i) => renderCard(r, i))}
            </div>
          )}
        </div>
      )}

      {/* ===================== PIVOT VIEW ===================== */}
      {view === 'pivot' && pivot && rowDim && (
        <div key={`pivot-${rowDimKey}-${colDim?.key ?? ''}-${measureKey}`} className="saka-page mm-card bg-white dark:bg-[#1A2537] overflow-hidden">
          {analyticToolbar}
          {total === 0 ? (
            <div className="py-12">
              <Empty description="Tidak ada data untuk dianalisis." />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="saka-pivot w-full border-collapse text-[13px]">
                <thead>
                  {colDim && (
                    <tr className="bg-[#F4F7FB] dark:bg-slate-800/60">
                      <th className="border border-[#E0E6EB] dark:border-slate-700 px-3 py-2" />
                      <th
                        colSpan={pivot.colLabels.length}
                        className="border border-[#E0E6EB] dark:border-slate-700 px-3 py-2 text-left font-semibold text-[#714B67] dark:text-purple-300"
                      >
                        <CaretDownOutlined className="text-[10px] mr-1" />
                        {colDim.label}
                      </th>
                      <th className="border border-[#E0E6EB] dark:border-slate-700 px-3 py-2" />
                    </tr>
                  )}
                  <tr className="bg-[#F4F7FB] dark:bg-slate-800/60">
                    <th className="border border-[#E0E6EB] dark:border-slate-700 px-3 py-2 text-left font-semibold text-[#714B67] dark:text-purple-300 min-w-[180px]">
                      <CaretDownOutlined className="text-[10px] mr-1" />
                      {rowDim.label}
                    </th>
                    {colDim &&
                      pivot.colLabels.map((cl) => (
                        <th key={cl} className="border border-[#E0E6EB] dark:border-slate-700 px-3 py-2 text-right font-semibold whitespace-nowrap">
                          {cl}
                        </th>
                      ))}
                    <th className="border border-[#E0E6EB] dark:border-slate-700 px-3 py-2 text-right font-bold whitespace-nowrap">
                      Total · {measureLabel}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {pivot.rowLabels.map((rl, ri) => {
                    const rowTotal = measureOf(pivot.rowMap.get(rl)!);
                    return (
                      <tr key={rl} className="saka-row" style={{ animationDelay: `${Math.min(ri, 20) * 20}ms` }}>
                        <th
                          onClick={() => drill([[rowDim.key, rl]])}
                          className="border border-[#E0E6EB] dark:border-slate-700 px-3 py-2 text-left font-medium cursor-pointer hover:text-[#00A1FF]"
                        >
                          {rl} <span className="text-[11px] text-[#5A6A85] font-normal">({pivot.rowMap.get(rl)!.length})</span>
                        </th>
                        {colDim &&
                          pivot.colLabels.map((cl) => {
                            const v = pivot.cellVal(rl, cl);
                            return (
                              <td
                                key={cl}
                                style={heat(v)}
                                onClick={() => v !== null && drill([[rowDim.key, rl], [colDim.key, cl]])}
                                className={`border border-[#E0E6EB] dark:border-slate-700 px-3 py-2 text-right tabular-nums ${
                                  v !== null ? 'cursor-pointer hover:outline hover:outline-1 hover:outline-[#00A1FF]' : ''
                                }`}
                              >
                                {v !== null ? fmtMeasure(v) : ''}
                              </td>
                            );
                          })}
                        <td
                          style={colDim ? undefined : heat(rowTotal)}
                          onClick={() => drill([[rowDim.key, rl]])}
                          className="border border-[#E0E6EB] dark:border-slate-700 px-3 py-2 text-right tabular-nums font-semibold cursor-pointer"
                        >
                          {fmtMeasure(rowTotal)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-[#F4F7FB] dark:bg-slate-800/60 font-bold">
                    <th className="border border-[#E0E6EB] dark:border-slate-700 px-3 py-2 text-left">Total</th>
                    {colDim &&
                      pivot.colLabels.map((cl) => (
                        <td key={cl} className="border border-[#E0E6EB] dark:border-slate-700 px-3 py-2 text-right tabular-nums">
                          {fmtMeasure(measureOf(pivot.colMap.get(cl)!))}
                        </td>
                      ))}
                    <td className="border border-[#E0E6EB] dark:border-slate-700 px-3 py-2 text-right tabular-nums text-[#00A1FF]">
                      {fmtMeasure(measureOf(sorted))}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ===================== GRAPH VIEW ===================== */}
      {view === 'graph' && pivot && rowDim && (
        <div key={`graph-${graphType}`} className="saka-page mm-card bg-white dark:bg-[#1A2537] overflow-hidden">
          {analyticToolbar}
          {total === 0 ? (
            <div className="py-12">
              <Empty description="Tidak ada data untuk dianalisis." />
            </div>
          ) : (
            <div className="p-4 h-[420px] text-[12px]">
              <ResponsiveContainer width="100%" height="100%">
                {graphType === 'pie' ? (
                  <PieChart>
                    <Pie
                      data={graphData}
                      dataKey={measureLabel}
                      nameKey="name"
                      innerRadius="45%"
                      outerRadius="80%"
                      paddingAngle={2}
                      label={(e: { name?: string; percent?: number }) => `${e.name} ${((e.percent ?? 0) * 100).toFixed(0)}%`}
                      onClick={(d: { name?: string }) => onChartClick(d?.name)}
                      className="cursor-pointer"
                    >
                      {graphData.map((d, i) => (
                        <Cell key={String(d.name)} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <ChartTooltip formatter={tooltipFmt} />
                    <Legend />
                  </PieChart>
                ) : graphType === 'line' ? (
                  <LineChart data={graphData} margin={{ top: 10, right: 20, left: 10, bottom: 10 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b833" />
                    <XAxis dataKey="name" tick={{ fill: '#5A6A85' }} />
                    <YAxis tickFormatter={compactNum} tick={{ fill: '#5A6A85' }} />
                    <ChartTooltip formatter={tooltipFmt} />
                    <Legend />
                    {series.map((s, i) => (
                      <Line key={s} type="monotone" dataKey={s} stroke={CHART_COLORS[i % CHART_COLORS.length]} strokeWidth={2.5} dot={{ r: 4 }} activeDot={{ r: 6 }} />
                    ))}
                  </LineChart>
                ) : (
                  <BarChart data={graphData} margin={{ top: 10, right: 20, left: 10, bottom: 10 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b833" vertical={false} />
                    <XAxis dataKey="name" tick={{ fill: '#5A6A85' }} />
                    <YAxis tickFormatter={compactNum} tick={{ fill: '#5A6A85' }} />
                    <ChartTooltip formatter={tooltipFmt} cursor={{ fill: '#00A1FF10' }} />
                    <Legend />
                    {series.map((s, i) => (
                      <Bar
                        key={s}
                        dataKey={s}
                        stackId={colDim ? 'stack' : undefined}
                        fill={CHART_COLORS[i % CHART_COLORS.length]}
                        radius={colDim ? undefined : [6, 6, 0, 0]}
                        maxBarSize={64}
                        className="cursor-pointer"
                        onClick={(d: { payload?: { name?: string } }) => onChartClick(d?.payload?.name, s)}
                      />
                    ))}
                  </BarChart>
                )}
              </ResponsiveContainer>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Small helper: status badge colors. */
export const SakaBadge: React.FC<{ status: string; map?: Record<string, string> }> = ({ status, map }) => {
  const colors: Record<string, string> = {
    DRAFT: 'default',
    SENT: 'cyan',
    CONFIRMED: 'blue',
    DELIVERED: 'green',
    RECEIVED: 'green',
    POSTED: 'green',
    PAID: 'success',
    DONE: 'green',
    CANCELLED: 'red',
    CANCEL: 'red',
    TO_INVOICE: 'orange',
    INVOICED: 'green',
    NOTHING: 'default',
    ...map
  };
  return (
    <Tag color={colors[status] ?? 'default'} className="m-0 rounded-full text-[11px]">
      {status.replace(/_/g, ' ')}
    </Tag>
  );
};
