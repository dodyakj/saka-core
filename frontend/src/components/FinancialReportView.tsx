/* Accounting (SAKA Prime) financial reports: /api/accounting/financial/<code>.
   Hierarchical lines (sections → accounts → items), period filter, drafts toggle, expand / collapse, CSV export. */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Button, DatePicker, Segmented, Space, Spin, Switch, Tag } from 'antd';
import { DownloadOutlined, MinusSquareOutlined, PlusSquareOutlined, PrinterOutlined, ReloadOutlined } from '@ant-design/icons';
import dayjs, { Dayjs } from 'dayjs';
import { apiFetch, formatIDR } from '../api';
import { openRecord } from '../openRecord';

interface Column {
  label: string;
  type: 'money' | 'text' | 'date' | 'number';
}
interface Line {
  id: string;
  name: string;
  level: number;
  kind: 'section' | 'account' | 'detail' | 'total' | 'grand';
  values: (string | number | null)[];
  children?: Line[] | null;
  model?: string | null;
  recordId?: string | null;
  format?: string | null;
}
interface Result {
  code: string;
  title: string;
  dateFrom?: string | null;
  dateTo: string;
  columns: Column[];
  lines: Line[];
  notes: string[];
  draftCount: number;
}

/** Reports that show a position at a date (no period start). */
const AS_OF = new Set(['balance-sheet', 'aged-receivable', 'aged-payable', 'inventory-valuation', 'reconcile', 'tax-returns']);
const OPEN_BY_DEFAULT = new Set(['balance-sheet', 'profit-loss', 'cash-flow', 'executive-summary', 'tax-report']);

type Preset = 'month' | 'quarter' | 'year' | 'last_year' | 'custom';
const presetRange = (p: Preset): [Dayjs, Dayjs] => {
  const now = dayjs();
  switch (p) {
    case 'month':
      return [now.startOf('month'), now];
    case 'quarter':
      return [now.month(Math.floor(now.month() / 3) * 3).startOf('month'), now];
    case 'last_year':
      return [now.subtract(1, 'year').startOf('year'), now.subtract(1, 'year').endOf('year')];
    default:
      return [now.startOf('year'), now];
  }
};

const fmtValue = (v: string | number | null | undefined, col: Column, line: Line, idx: number, last: boolean): string => {
  if (v === null || v === undefined || v === '') return '';
  if (line.format === 'hide' && line.kind === 'section') return '';
  if (typeof v === 'number') {
    if (line.format === 'percent' || (line.format === 'percent-last' && last)) return `${v.toLocaleString('id-ID')} %`;
    if (line.format === 'days') return `${v.toLocaleString('id-ID')} hari`;
    if (line.format === 'number' || col.type === 'number') return v.toLocaleString('id-ID');
    if (col.type === 'money') return `Rp ${formatIDR(v)}`;
    return String(v);
  }
  if (col.type === 'date') return dayjs(v).format('DD/MM/YYYY');
  void idx;
  return String(v);
};

export const FinancialReportView: React.FC<{ token: string; code: string; title?: string; onMessage: (m: string, e?: boolean) => void }> = ({
  token,
  code,
  title,
  onMessage
}) => {
  const asOf = AS_OF.has(code);
  const [preset, setPreset] = useState<Preset>(code === 'general-ledger' || code === 'journal-audit' || code === 'tax-report' ? 'month' : 'year');
  const [range, setRange] = useState<[Dayjs, Dayjs]>(() => presetRange(code === 'general-ledger' || code === 'journal-audit' || code === 'tax-report' ? 'month' : 'year'));
  const [drafts, setDrafts] = useState(false);
  const [data, setData] = useState<Result | null>(null);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const q = new URLSearchParams({ dateTo: range[1].format('YYYY-MM-DD'), includeDrafts: String(drafts) });
      if (!asOf) q.set('dateFrom', range[0].format('YYYY-MM-DD'));
      const r = await apiFetch<Result>(`/api/accounting/financial/${code}?${q}`, token);
      setData(r);
      if (OPEN_BY_DEFAULT.has(code)) {
        const ids = new Set<string>();
        const walk = (ls: Line[]) => ls.forEach((l) => l.kind !== 'account' && l.children?.length && (ids.add(l.id), walk(l.children)));
        walk(r.lines);
        setOpen(ids);
      } else setOpen(new Set());
    } catch (e) {
      onMessage(e instanceof Error ? e.message : 'Gagal memuat laporan.', true);
    } finally {
      setLoading(false);
    }
  }, [code, token, range, drafts, asOf, onMessage]);

  useEffect(() => {
    void load();
  }, [load]);

  const flat = useMemo(() => {
    const out: Line[] = [];
    const walk = (ls: Line[]) =>
      ls.forEach((l) => {
        out.push(l);
        if (l.children?.length && open.has(l.id)) walk(l.children);
      });
    walk(data?.lines ?? []);
    return out;
  }, [data, open]);

  const allIds = useMemo(() => {
    const ids: string[] = [];
    const walk = (ls: Line[]) => ls.forEach((l) => l.children?.length && (ids.push(l.id), walk(l.children)));
    walk(data?.lines ?? []);
    return ids;
  }, [data]);

  const exportCsv = () => {
    if (!data) return;
    const all: Line[] = [];
    const walk = (ls: Line[]) => ls.forEach((l) => (all.push(l), l.children && walk(l.children)));
    walk(data.lines);
    const cell = (v: unknown) => {
      let s = v === null || v === undefined ? '' : String(v);
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
      return `"${s.replace(/"/g, '""')}"`;
    };
    const rows = [['Name', ...data.columns.map((c) => c.label)].map(cell).join(','), ...all.map((l) => [`${'  '.repeat(l.level)}${l.name}`, ...l.values].map(cell).join(','))];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${code}-${range[1].format('YYYY-MM-DD')}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const toggle = (id: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div className="space-y-3">
      <div className="mm-card bg-white dark:bg-[#1A2537] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-lg font-semibold">{data?.title ?? title ?? code}</div>
          <div className="text-[12px] text-[#5A6A85]">
            {asOf ? `Per ${range[1].format('DD MMM YYYY')}` : `${range[0].format('DD MMM YYYY')} – ${range[1].format('DD MMM YYYY')}`}
          </div>
        </div>
        <Space wrap>
          {!asOf && (
            <Segmented
              size="small"
              value={preset}
              onChange={(v) => {
                const p = v as Preset;
                setPreset(p);
                if (p !== 'custom') setRange(presetRange(p));
              }}
              options={[
                { value: 'month', label: 'Bulan ini' },
                { value: 'quarter', label: 'Kuartal ini' },
                { value: 'year', label: 'Tahun ini' },
                { value: 'last_year', label: 'Tahun lalu' },
                { value: 'custom', label: 'Custom' }
              ]}
            />
          )}
          {asOf ? (
            <DatePicker size="small" value={range[1]} allowClear={false} onChange={(d) => d && setRange([range[0], d])} format="DD/MM/YYYY" />
          ) : (
            <DatePicker.RangePicker
              size="small"
              value={range}
              allowClear={false}
              format="DD/MM/YYYY"
              onChange={(v) => {
                if (v?.[0] && v[1]) {
                  setPreset('custom');
                  setRange([v[0], v[1]]);
                }
              }}
            />
          )}
          <span className="flex items-center gap-1.5 text-[12px] text-[#5A6A85]">
            <Switch size="small" checked={drafts} onChange={setDrafts} /> Termasuk draft
          </span>
          <Button size="small" icon={<PlusSquareOutlined />} onClick={() => setOpen(new Set(allIds))}>
            Buka semua
          </Button>
          <Button size="small" icon={<MinusSquareOutlined />} onClick={() => setOpen(new Set())}>
            Tutup
          </Button>
          <Button size="small" icon={<ReloadOutlined />} onClick={() => void load()} />
          <Button size="small" icon={<DownloadOutlined />} onClick={exportCsv} disabled={!data}>
            CSV
          </Button>
          <Button size="small" icon={<PrinterOutlined />} onClick={() => window.print()}>
            Print
          </Button>
        </Space>
      </div>

      {data && data.draftCount > 0 && !drafts && (
        <Alert type="info" showIcon message={`${data.draftCount} jurnal draft tidak termasuk dalam laporan ini.`} />
      )}

      <div className="mm-card bg-white dark:bg-[#1A2537] overflow-x-auto">
        {loading && !data ? (
          <div className="py-16 text-center">
            <Spin />
          </div>
        ) : (
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-[#E5EAEF] dark:border-slate-700 text-[#5A6A85]">
                <th className="text-left px-4 py-2 font-semibold"> </th>
                {data?.columns.map((c) => (
                  <th key={c.label} className={`px-3 py-2 font-semibold whitespace-nowrap ${c.type === 'money' || c.type === 'number' ? 'text-right' : 'text-left'}`}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {flat.map((l) => {
                const hasKids = !!l.children?.length;
                const strong = l.kind === 'section' || l.kind === 'total' || l.kind === 'grand';
                return (
                  <tr
                    key={`${l.id}-${l.level}`}
                    className={`border-b border-[#F1F4F7] dark:border-slate-800 ${l.kind === 'grand' ? 'bg-[#F6F8FA] dark:bg-slate-800/60' : ''} ${hasKids ? 'cursor-pointer hover:bg-slate-500/5' : ''}`}
                    onClick={() => hasKids && toggle(l.id)}
                  >
                    <td className={`px-4 py-1.5 ${strong ? 'font-semibold' : ''} ${l.kind === 'detail' ? 'text-[#5A6A85]' : ''}`} style={{ paddingLeft: 16 + l.level * 18 }}>
                      {hasKids && <span className="inline-block w-4 text-[#714B67]">{open.has(l.id) ? '▾' : '▸'}</span>}
                      {l.model && l.recordId ? (
                        <button
                          type="button"
                          className="text-[#00A1FF] hover:underline"
                          onClick={(e) => {
                            e.stopPropagation();
                            openRecord(l.model!, l.recordId!);
                          }}
                        >
                          {l.name}
                        </button>
                      ) : (
                        l.name
                      )}
                    </td>
                    {data?.columns.map((c, i) => (
                      <td
                        key={c.label}
                        className={`px-3 py-1.5 whitespace-nowrap ${c.type === 'money' || c.type === 'number' ? 'text-right font-mono' : ''} ${strong ? 'font-semibold' : ''} ${
                          typeof l.values[i] === 'number' && (l.values[i] as number) < 0 ? 'text-red-600' : ''
                        }`}
                      >
                        {c.type === 'text' && l.values[i] && String(l.values[i]).includes('terkunci') ? (
                          <Tag color="green" className="m-0">{String(l.values[i])}</Tag>
                        ) : (
                          fmtValue(l.values[i], c, l, i, i === data.columns.length - 1)
                        )}
                      </td>
                    ))}
                  </tr>
                );
              })}
              {data && flat.length === 0 && (
                <tr>
                  <td colSpan={(data.columns.length ?? 0) + 1} className="text-center py-10 text-[#5A6A85]">
                    Tidak ada data pada periode ini.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
      {data?.notes.map((n) => (
        <div key={n} className="text-[12px] text-[#5A6A85]">
          {n}
        </div>
      ))}
    </div>
  );
};

const LOCKS: { key: string; label: string; help: string }[] = [
  { key: 'sale_lock_date', label: 'Sales Lock Date', help: 'Invoice & credit note customer bertanggal ≤ tanggal ini tidak bisa diposting/dibatalkan.' },
  { key: 'purchase_lock_date', label: 'Purchase Lock Date', help: 'Vendor bill & refund bertanggal ≤ tanggal ini dikunci.' },
  { key: 'tax_lock_date', label: 'Tax Return Lock Date', help: 'Dokumen berpajak ≤ tanggal ini dikunci (SPT sudah dilaporkan).' },
  { key: 'fiscalyear_lock_date', label: 'Global Lock Date', help: 'Semua jurnal & dokumen ≤ tanggal ini dikunci; dapat dibuka kembali.' },
  { key: 'hard_lock_date', label: 'Hard Lock Date', help: 'Kunci permanen: tidak dapat dimundurkan atau dihapus.' }
];

export const LockDatesView: React.FC<{ token: string; onMessage: (m: string, e?: boolean) => void }> = ({ token, onMessage }) => {
  const [dates, setDates] = useState<Record<string, string | null> | null>(null);
  const [edit, setEdit] = useState<Record<string, string | null>>({});
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await apiFetch<Record<string, string | null>>('/api/accounting/lock-dates', token);
      setDates(d);
      setEdit(d);
    } catch (e) {
      onMessage(e instanceof Error ? e.message : 'Gagal memuat lock dates.', true);
    }
  }, [token, onMessage]);
  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    setSaving(true);
    try {
      const d = await apiFetch<Record<string, string | null>>('/api/accounting/lock-dates', token, { method: 'PUT', body: JSON.stringify(edit) });
      setDates(d);
      setEdit(d);
      onMessage('Lock dates disimpan.');
    } catch (e) {
      onMessage(e instanceof Error ? e.message : 'Gagal menyimpan.', true);
    } finally {
      setSaving(false);
    }
  };

  if (!dates) return <div className="py-16 text-center"><Spin /></div>;
  const dirty = LOCKS.some((l) => (edit[l.key] ?? null) !== (dates[l.key] ?? null));
  return (
    <div className="mm-card bg-white dark:bg-[#1A2537] p-6 max-w-3xl space-y-5">
      <div>
        <div className="text-lg font-semibold">Lock Dates</div>
        <div className="text-[12px] text-[#5A6A85]">Kunci periode akuntansi agar jurnal dan dokumen lama tidak berubah. Pembayaran baru tetap bisa dicatat.</div>
      </div>
      {LOCKS.map((l) => (
        <div key={l.key} className="grid grid-cols-[220px_200px_1fr] items-center gap-3">
          <span className="font-semibold">{l.label}</span>
          <DatePicker
            value={edit[l.key] ? dayjs(edit[l.key]) : null}
            format="DD/MM/YYYY"
            allowClear={l.key !== 'hard_lock_date' || !dates[l.key]}
            disabledDate={(d) => d.isAfter(dayjs(), 'day') || (l.key === 'hard_lock_date' && !!dates[l.key] && d.isBefore(dayjs(dates[l.key]), 'day'))}
            onChange={(d) => setEdit((e) => ({ ...e, [l.key]: d ? d.format('YYYY-MM-DD') : null }))}
          />
          <span className="text-[12px] text-[#5A6A85]">{l.help}</span>
        </div>
      ))}
      <Space>
        <Button type="primary" disabled={!dirty} loading={saving} onClick={() => void save()}>
          Save
        </Button>
        <Button disabled={!dirty} onClick={() => setEdit(dates)}>
          Discard
        </Button>
      </Space>
    </div>
  );
};
