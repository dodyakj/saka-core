import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, DatePicker, Empty, Input, InputNumber, Modal, Popconfirm, Select, Space, Spin, Tabs, Tag } from 'antd';
import {
  CheckOutlined,
  CloseOutlined,
  DeleteOutlined,
  FileTextOutlined,
  PlusOutlined,
  PrinterOutlined,
  ReloadOutlined,
  RollbackOutlined,
  SaveOutlined,
  ShoppingCartOutlined,
  SwapOutlined
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { apiFetch } from '../api';
import { Warehouse } from '../types';
import { SakaListView } from './SakaViewEngine';
import { SakaFieldLabel, SakaSmartButton, SakaStatusbar } from './SakaFormKit';
import { RecordBreadcrumbs } from './RecordBreadcrumbs';
import { RecordChatter } from './RecordChatter';
import { RecordLink, M2O_SELECT_PROPS } from './Many2OneLink';
import { PendingRecord, openRecord, useActiveRecord } from '../openRecord';
import { fmtDate } from '../printReport';
import { openReport } from '../reports';

export type TransferKind = 'in' | 'out' | 'internal';
export type TransferSection = TransferKind | 'all';

export const KIND_MODEL: Record<TransferKind, string> = {
  in: 'stock.picking.in',
  out: 'stock.picking.out',
  internal: 'stock.picking.internal'
};
export const MODEL_KIND: Record<string, TransferKind> = {
  'stock.picking.in': 'in',
  'stock.picking.out': 'out',
  'stock.picking.internal': 'internal'
};
const KIND_LABEL: Record<TransferSection, string> = { in: 'Receipts', out: 'Delivery Orders', internal: 'Internal Transfers', all: 'Transfers' };
const KIND_SINGLE: Record<TransferKind, string> = { in: 'Receipt', out: 'Delivery', internal: 'Internal Transfer' };

type State = 'draft' | 'confirmed' | 'assigned' | 'done' | 'cancel';
const STATE_LABEL: Record<State, string> = { draft: 'Draft', confirmed: 'Waiting', assigned: 'Ready', done: 'Done', cancel: 'Cancelled' };
const STATE_COLOR: Record<State, string> = { draft: 'default', confirmed: 'orange', assigned: 'blue', done: 'green', cancel: 'red' };

export interface TransferRow {
  kind: TransferKind;
  id: string;
  recId: number;
  number: string;
  partnerId?: string | null;
  partnerName?: string | null;
  origin?: string | null;
  sourceModel?: string | null;
  sourceId?: string | null;
  sourceLocation: string;
  destLocation: string;
  scheduledDate: string;
  doneAt?: string | null;
  status: string;
  state: State;
  backorderOfId?: string | null;
  returnOfId?: string | null;
  isLate: boolean;
  lineCount: number;
}

export interface TransferLine {
  id: string;
  itemId: string;
  sku: string;
  name: string;
  uom: string;
  demand: number;
  qtyDone: number;
  available?: number | null;
}

export interface TransferDetail extends TransferRow {
  sourceNumber?: string | null;
  sourceWarehouseId?: string | null;
  destWarehouseId?: string | null;
  notes?: string | null;
  journalEntryId?: string | null;
  journalNumber?: string | null;
  related: { kind: TransferKind; id: string; number: string; state: State; relation: 'backorder' | 'return' | 'backorder_of' | 'return_of' }[];
  returnable?: { itemId: string; qty: number }[] | null;
  lines: TransferLine[];
}

interface ItemOption {
  id: string;
  sku: string;
  name: string;
  itemType: string;
}

const StateTag: React.FC<{ state: State; late?: boolean }> = ({ state, late }) => (
  <Space size={4}>
    <Tag color={STATE_COLOR[state]} className="m-0">{STATE_LABEL[state]}</Tag>
    {late && <Tag color="red" className="m-0">Late</Tag>}
  </Space>
);

const qty = (n: number | null | undefined) => (n ?? 0).toLocaleString('id-ID', { maximumFractionDigits: 4 });

/* ------------------------------------------------------------------ overview */

interface OverviewCard {
  kind: TransferKind;
  name: string;
  ready: number;
  waiting: number;
  late: number;
  backorders: number;
  draft: number;
  done: number;
}

export const InventoryOverview: React.FC<{ token: string; onOpen: (kind: TransferSection, filter?: string) => void }> = ({ token, onOpen }) => {
  const [cards, setCards] = useState<OverviewCard[] | null>(null);
  useEffect(() => {
    apiFetch<OverviewCard[]>('/api/inventory/transfers/overview', token)
      .then(setCards)
      .catch(() => setCards([]));
  }, [token]);
  if (!cards) return <div className="py-16 text-center"><Spin /></div>;
  const icon = (k: TransferKind) => (k === 'in' ? <ShoppingCartOutlined /> : k === 'out' ? <SwapOutlined rotate={0} /> : <SwapOutlined />);
  return (
    <div className="space-y-3">
      <div className="text-lg font-semibold text-[#111C2D] dark:text-slate-100">Inventory Overview</div>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {cards.map((c) => {
          const todo = c.ready + c.draft;
          return (
            <div key={c.kind} className="saka-form-sheet p-5 flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <button type="button" className="text-[15px] font-semibold text-[#714B67] hover:underline bg-transparent border-0 p-0 cursor-pointer" onClick={() => onOpen(c.kind)}>
                  {c.name}
                </button>
                <span className="text-[#9CA3AF] text-lg">{icon(c.kind)}</span>
              </div>
              <div className="flex items-start justify-between gap-3">
                <Button type="primary" onClick={() => onOpen(c.kind, 'ready')} disabled={todo === 0}>
                  {todo} To Process
                </Button>
                <div className="text-[13px] space-y-1 text-right">
                  {c.waiting > 0 && (
                    <button type="button" className="block w-full text-right bg-transparent border-0 p-0 cursor-pointer text-[#5A6A85] hover:text-[#714B67]" onClick={() => onOpen(c.kind, 'waiting')}>
                      {c.waiting} Waiting
                    </button>
                  )}
                  {c.late > 0 && (
                    <button type="button" className="block w-full text-right bg-transparent border-0 p-0 cursor-pointer text-rose-600 hover:underline" onClick={() => onOpen(c.kind, 'late')}>
                      {c.late} Late
                    </button>
                  )}
                  {c.backorders > 0 && (
                    <button type="button" className="block w-full text-right bg-transparent border-0 p-0 cursor-pointer text-[#5A6A85] hover:text-[#714B67]" onClick={() => onOpen(c.kind, 'backorders')}>
                      {c.backorders} Back Orders
                    </button>
                  )}
                  {c.waiting + c.late + c.backorders === 0 && <span className="text-[#9CA3AF]">{c.done} done</span>}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ list + form */

interface Props {
  token: string;
  section: TransferSection;
  /** quick filter from the overview: ready | waiting | late | backorders */
  quickFilter?: string | null;
  warehouses: Warehouse[];
  openRecord?: PendingRecord | null;
  onMessage: (m: string, isError?: boolean) => void;
  /** stock changed (refresh balances/ledgers) */
  onStockChanged?: () => void;
}

export const TransfersView: React.FC<Props> = ({ token, section, quickFilter, warehouses, openRecord: pending, onMessage, onStockChanged }) => {
  const [rows, setRows] = useState<TransferRow[] | null>(null);
  const [current, setCurrent] = useState<{ kind: TransferKind; id: string | null } | null>(null);

  const load = useCallback(async () => {
    try {
      setRows(await apiFetch<TransferRow[]>('/api/inventory/transfers', token));
    } catch (e) {
      setRows([]);
      onMessage(e instanceof Error ? e.message : 'Gagal memuat transfer.', true);
    }
  }, [token, onMessage]);

  useEffect(() => {
    void load();
  }, [load]);

  // back to the list when the menu section changes
  useEffect(() => {
    setCurrent(null);
  }, [section, quickFilter]);

  // internal link (SO → Delivery, breadcrumbs, URL)
  useEffect(() => {
    if (!pending) return;
    const kind = MODEL_KIND[pending.model];
    if (kind) setCurrent(pending.id ? { kind, id: pending.id } : null);
  }, [pending]);

  const records = useMemo(() => (rows ?? []).filter((r) => section === 'all' || r.kind === section), [rows, section]);

  if (current) {
    return (
      <TransferForm
        key={`${current.kind}:${current.id ?? 'new'}`}
        token={token}
        kind={current.kind}
        id={current.id}
        listLabel={KIND_LABEL[section === 'all' ? 'all' : current.kind]}
        warehouses={warehouses}
        onMessage={onMessage}
        onBack={() => {
          setCurrent(null);
          void load();
        }}
        onOpen={(kind, id) => setCurrent({ kind, id })}
        onChanged={() => {
          void load();
          onStockChanged?.();
        }}
      />
    );
  }

  if (!rows) return <div className="py-16 text-center"><Spin /></div>;

  const filters = [
    { key: 'ready', label: 'Ready', group: 'state', predicate: (r: TransferRow) => r.state === 'assigned' || r.state === 'draft', defaultOn: quickFilter === 'ready' },
    { key: 'waiting', label: 'Waiting', group: 'state', predicate: (r: TransferRow) => r.state === 'confirmed', defaultOn: quickFilter === 'waiting' },
    { key: 'done', label: 'Done', group: 'state', predicate: (r: TransferRow) => r.state === 'done' },
    { key: 'cancel', label: 'Cancelled', group: 'state', predicate: (r: TransferRow) => r.state === 'cancel' },
    { key: 'late', label: 'Late', group: 'when', predicate: (r: TransferRow) => r.isLate, defaultOn: quickFilter === 'late' },
    { key: 'backorders', label: 'Back Orders', group: 'when', predicate: (r: TransferRow) => !!r.backorderOfId, defaultOn: quickFilter === 'backorders' },
    { key: 'returns', label: 'Returns', group: 'when', predicate: (r: TransferRow) => !!r.returnOfId },
    ...(section === 'all'
      ? [
          { key: 'k_in', label: 'Receipts', group: 'kind', predicate: (r: TransferRow) => r.kind === 'in' },
          { key: 'k_out', label: 'Deliveries', group: 'kind', predicate: (r: TransferRow) => r.kind === 'out' },
          { key: 'k_int', label: 'Internal', group: 'kind', predicate: (r: TransferRow) => r.kind === 'internal' }
        ]
      : [])
  ];

  return (
    <SakaListView<TransferRow>
      key={`${section}:${quickFilter ?? ''}`}
      viewId={`inventory-transfers-${section}`}
      title={KIND_LABEL[section]}
      records={records}
      rowKey={(r) => `${r.kind}:${r.id}`}
      onOpen={(r) => setCurrent({ kind: r.kind, id: r.id })}
      onNew={section === 'internal' || section === 'all' ? () => setCurrent({ kind: 'internal', id: null }) : undefined}
      extraButtons={
        <Button size="small" type="text" icon={<ReloadOutlined />} onClick={() => void load()} aria-label="Muat ulang" />
      }
      searchFields={[
        { key: 'ref', label: 'Reference', value: (r) => r.number },
        { key: 'origin', label: 'Source Document', value: (r) => r.origin },
        { key: 'partner', label: 'Contact', value: (r) => r.partnerName }
      ]}
      filters={filters}
      groupBys={[
        { key: 'state', label: 'Status', value: (r) => STATE_LABEL[r.state] },
        { key: 'kind', label: 'Operation Type', value: (r) => KIND_LABEL[r.kind] },
        { key: 'date', label: 'Scheduled Date', value: (r) => r.scheduledDate }
      ]}
      kanbanGroupBy="state"
      kanbanCard={(r) => (
        <div className="space-y-1">
          <div className="flex justify-between gap-2">
            <span className="font-semibold">{r.number}</span>
            <StateTag state={r.state} late={r.isLate} />
          </div>
          <div className="text-xs text-[#5A6A85]">{r.partnerName ?? `${r.sourceLocation} → ${r.destLocation}`}</div>
          <div className="text-xs text-[#9CA3AF]">{fmtDate(r.scheduledDate)} · {r.origin}</div>
        </div>
      )}
      columns={[
        { key: 'ref', title: 'Reference', value: (r) => r.number, render: (r) => <span className="font-semibold">{r.number}</span> },
        { key: 'from', title: 'From', value: (r) => r.sourceLocation },
        { key: 'to', title: 'To', value: (r) => r.destLocation },
        { key: 'partner', title: 'Contact', value: (r) => r.partnerName ?? '' },
        {
          key: 'date',
          title: 'Scheduled Date',
          value: (r) => r.scheduledDate,
          render: (r) => <span className={r.isLate ? 'text-rose-600 font-medium' : ''}>{fmtDate(r.scheduledDate)}</span>
        },
        { key: 'origin', title: 'Source Document', value: (r) => r.origin ?? '' },
        { key: 'kind', title: 'Operation Type', value: (r) => KIND_LABEL[r.kind], optional: section === 'all' ? 'show' : 'hide' },
        { key: 'state', title: 'Status', value: (r) => STATE_LABEL[r.state], render: (r) => <StateTag state={r.state} late={r.isLate} /> }
      ]}
    />
  );
};

/* ------------------------------------------------------------------ form */

const TransferForm: React.FC<{
  token: string;
  kind: TransferKind;
  id: string | null;
  listLabel: string;
  warehouses: Warehouse[];
  onMessage: (m: string, isError?: boolean) => void;
  onBack: () => void;
  onOpen: (kind: TransferKind, id: string) => void;
  onChanged: () => void;
}> = ({ token, kind, id, listLabel, warehouses, onMessage, onBack, onOpen, onChanged }) => {
  const [doc, setDoc] = useState<TransferDetail | null>(null);
  const [lines, setLines] = useState<TransferLine[]>([]);
  const [scheduled, setScheduled] = useState<string>(dayjs().format('YYYY-MM-DD'));
  const [notes, setNotes] = useState('');
  const [srcWh, setSrcWh] = useState<string | undefined>(warehouses[0]?.id);
  const [dstWh, setDstWh] = useState<string | undefined>(warehouses[1]?.id);
  const [items, setItems] = useState<ItemOption[]>([]);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [backorderAsk, setBackorderAsk] = useState<{ item: string; demand: number; done: number }[] | null>(null);
  const [returnOpen, setReturnOpen] = useState(false);
  const [returnQty, setReturnQty] = useState<Record<string, number>>({});
  const [reloadKey, setReloadKey] = useState(0);

  const isNew = id === null;
  const editable = isNew || (doc != null && doc.state !== 'done' && doc.state !== 'cancel');
  const linesEditable = kind === 'internal' && editable;

  useActiveRecord(doc ? { model: KIND_MODEL[kind], id: doc.id, label: doc.number, listLabel } : null);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const d = await apiFetch<TransferDetail>(`/api/inventory/transfers/${kind}/${id}`, token);
      setDoc(d);
      setLines(d.lines);
      setScheduled(d.scheduledDate);
      setNotes(d.notes ?? '');
      setSrcWh(d.sourceWarehouseId ?? undefined);
      setDstWh(d.destWarehouseId ?? undefined);
      setDirty(false);
      setReloadKey((k) => k + 1);
    } catch (e) {
      onMessage(e instanceof Error ? e.message : 'Transfer tidak ditemukan.', true);
      onBack();
    }
  }, [id, kind, token, onMessage, onBack]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (kind !== 'internal') return;
    apiFetch<ItemOption[]>('/api/inventory/items', token)
      .then((list) => setItems(list.filter((i) => i.itemType !== 'SERVICE')))
      .catch(() => setItems([]));
  }, [kind, token]);

  const payload = () => ({
    scheduledDate: scheduled,
    notes,
    sourceWarehouseId: kind === 'internal' ? srcWh : undefined,
    destWarehouseId: kind === 'internal' ? dstWh : undefined,
    lines: lines.map((l) => ({ id: l.id.startsWith('new:') ? null : l.id, itemId: l.itemId, qty: l.demand, qtyDone: l.qtyDone }))
  });

  /** Saves; for a new internal transfer returns the created id. */
  const save = async (): Promise<string | null> => {
    if (kind === 'internal' && lines.some((l) => !l.itemId || l.demand <= 0)) {
      onMessage('Lengkapi produk dan kuantitas (> 0).', true);
      return null;
    }
    if (isNew) {
      const r = await apiFetch<{ id: string }>('/api/inventory/transfers/internal', token, { method: 'POST', body: JSON.stringify(payload()) });
      return r.id;
    }
    await apiFetch(`/api/inventory/transfers/${kind}/${id}`, token, { method: 'PUT', body: JSON.stringify(payload()) });
    return id;
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      onMessage(e instanceof Error ? e.message : 'Gagal.', true);
    } finally {
      setBusy(false);
    }
  };

  const doSave = () =>
    run(async () => {
      const newId = await save();
      if (!newId) return;
      onMessage('Tersimpan.');
      onChanged();
      if (isNew) onOpen(kind, newId);
      else await load();
    });

  const validate = (createBackorder?: boolean) =>
    run(async () => {
      const tid = dirty || isNew ? await save() : id;
      if (!tid) return;
      const res = await fetch(`/api/inventory/transfers/${kind}/${tid}/validate`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ createBackorder: createBackorder ?? null })
      });
      const body = await res.json().catch(() => ({}));
      if (res.status === 409 && body.code === 'backorder_required') {
        if (isNew) onOpen(kind, tid);
        setBackorderAsk(body.lines ?? []);
        return;
      }
      if (!res.ok) throw new Error(body.error ?? `Validasi gagal (${res.status}).`);
      setBackorderAsk(null);
      onMessage(body.backorderId ? 'Transfer selesai; sisa kuantitas dipindah ke backorder.' : 'Transfer selesai (Done).');
      onChanged();
      if (isNew) onOpen(kind, tid);
      else await load();
    });

  const cancel = () =>
    run(async () => {
      await apiFetch(`/api/inventory/transfers/${kind}/${id}/cancel`, token, { method: 'POST' });
      onMessage('Transfer dibatalkan.');
      onChanged();
      await load();
    });

  const createReturn = () =>
    run(async () => {
      const ls = Object.entries(returnQty)
        .filter(([, q]) => q > 0)
        .map(([itemId, q]) => ({ itemId, qty: q }));
      const r = await apiFetch<{ kind: TransferKind; id: string }>(`/api/inventory/transfers/${kind}/${id}/return`, token, {
        method: 'POST',
        body: JSON.stringify({ lines: ls })
      });
      setReturnOpen(false);
      onMessage('Retur dibuat. Validasi untuk memproses barang.');
      onChanged();
      openRecord(KIND_MODEL[r.kind], r.id);
      onOpen(r.kind, r.id);
    });

  const setAllDone = () => {
    setLines((ls) => ls.map((l) => ({ ...l, qtyDone: l.demand })));
    setDirty(true);
  };

  const print = () => {
    if (doc) void openReport(KIND_MODEL[kind], [doc.id]);
  };


  if (!isNew && !doc) return <div className="py-16 text-center"><Spin /></div>;

  const state: State = isNew ? 'draft' : doc!.state;
  const whName = (wid?: string) => {
    const w = warehouses.find((x) => x.id === wid);
    return w ? `${w.code}/Stock` : '';
  };
  const relatedOf = (rel: string) => doc?.related.filter((r) => r.relation === rel) ?? [];
  const backorders = relatedOf('backorder');
  const returns = relatedOf('return');
  const parent = [...relatedOf('backorder_of'), ...relatedOf('return_of')];
  const returnableQty = (itemId: string) => doc?.returnable?.find((r) => r.itemId === itemId)?.qty ?? 0;
  const canReturn = kind !== 'internal' && state === 'done' && (doc?.returnable?.length ?? 0) > 0;
  const showAvailable = kind !== 'in' && state !== 'done' && state !== 'cancel';

  const debug = ['1', 'assets', 'tests'].includes(new URLSearchParams(window.location.search).get('debug') ?? '');
  /** label → technical field (name, type, relation) for the developer-mode inspector */
  const TECH: Record<string, [string, string, string?]> = {
    'Delivery Address': ['partner_id', 'many2one', 'res.partner'],
    'Receive From': ['partner_id', 'many2one', 'res.partner'],
    'Source Location': ['location_id', 'many2one', 'stock.warehouse'],
    'Destination Location': ['location_dest_id', 'many2one', 'stock.warehouse'],
    'Back Order of': ['backorder_id', 'many2one', KIND_MODEL[kind]],
    'Return of': ['return_id', 'many2one', KIND_MODEL[kind]],
    'Scheduled Date': ['scheduled_date', 'date'],
    'Effective Date': ['date_done', 'datetime'],
    'Source Document': ['origin', 'char'],
    Status: ['state', 'selection']
  };
  const field = (label: string, control: React.ReactNode) => (
    <div className={`grid ${debug ? 'grid-cols-[200px_minmax(0,1fr)]' : 'grid-cols-[150px_1fr]'} items-center gap-3 min-h-[32px]`}>
      {debug && TECH[label] ? (
        <span className="min-w-0 [&>span]:flex-wrap">
          <SakaFieldLabel label={label} model={KIND_MODEL[kind]} field={TECH[label][0]} type={TECH[label][1]} relation={TECH[label][2]} readonly={!linesEditable} debugLevel="1" />
        </span>
      ) : (
        <span className="text-[13px] font-semibold text-[#374151] dark:text-slate-300">{label}</span>
      )}
      <div className="text-[14px] min-w-0">{control}</div>
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="mm-card bg-white dark:bg-[#1A2537] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <RecordBreadcrumbs rootLabel={listLabel} onRoot={onBack} current={doc?.number ?? 'New'} />
        {editable && (dirty || isNew) && (
          <Space>
            <Button size="small" type="primary" icon={<SaveOutlined />} loading={busy} onClick={() => void doSave()}>
              Save
            </Button>
            {!isNew && (
              <Button size="small" onClick={() => void load()}>
                Discard
              </Button>
            )}
          </Space>
        )}
      </div>

      <div className="space-y-3 max-w-5xl mx-auto">
        <div className="saka-form-header">
          <Space wrap>
            {editable && (
              <Button size="small" type="primary" shape="round" icon={<CheckOutlined />} loading={busy} onClick={() => void validate()}>
                Validate
              </Button>
            )}
            {editable && !isNew && kind !== 'in' && (
              <Button size="small" shape="round" icon={<ReloadOutlined />} onClick={() => void load()}>
                Check Availability
              </Button>
            )}
            {editable && !isNew && lines.some((l) => l.qtyDone !== l.demand) && (
              <Button size="small" shape="round" onClick={setAllDone}>
                Set Quantities
              </Button>
            )}
            {!isNew && (
              <Button size="small" shape="round" icon={<PrinterOutlined />} onClick={print}>
                Print
              </Button>
            )}
            {canReturn && (
              <Button
                size="small"
                shape="round"
                icon={<RollbackOutlined />}
                onClick={() => {
                  setReturnQty(Object.fromEntries((doc!.returnable ?? []).map((r) => [r.itemId, r.qty])));
                  setReturnOpen(true);
                }}
              >
                Return
              </Button>
            )}
            {editable && !isNew && (
              <Popconfirm title="Batalkan transfer ini?" onConfirm={() => void cancel()}>
                <Button size="small" shape="round" icon={<CloseOutlined />}>
                  Cancel
                </Button>
              </Popconfirm>
            )}
          </Space>
          <SakaStatusbar
            current={state}
            stages={[
              { key: 'draft', label: 'Draft' },
              { key: 'confirmed', label: 'Waiting' },
              { key: 'assigned', label: 'Ready' },
              { key: 'done', label: state === 'cancel' ? 'Cancelled' : 'Done' }
            ].map((s) => (state === 'cancel' && s.key === 'done' ? { key: 'cancel', label: 'Cancelled' } : s))}
          />
        </div>

        <div className="saka-form-sheet p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E0E6EB] dark:border-slate-700/60 pb-4">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5A6A85] dark:text-slate-400">
                {doc?.returnOfId ? `Return · ${KIND_SINGLE[kind]}` : KIND_SINGLE[kind]}
              </div>
              <h2 className="text-2xl font-bold text-[#111C2D] dark:text-white m-0">{doc?.number ?? 'New'}</h2>
            </div>
            <div className="flex flex-wrap gap-2">
              {doc?.sourceModel && doc.sourceId && (
                <SakaSmartButton
                  icon={<FileTextOutlined />}
                  value={doc.sourceNumber ?? doc.origin ?? ''}
                  label={doc.sourceModel === 'sale.order' ? 'Sales Order' : 'Purchase Order'}
                  onClick={() => openRecord(doc.sourceModel!, doc.sourceId!)}
                />
              )}
              {backorders.length > 0 && (
                <SakaSmartButton
                  icon={<SwapOutlined />}
                  value={backorders.length}
                  label="Back Order"
                  tone="success"
                  onClick={() => {
                    openRecord(KIND_MODEL[backorders[0].kind], backorders[0].id);
                    onOpen(backorders[0].kind, backorders[0].id);
                  }}
                />
              )}
              {returns.length > 0 && (
                <SakaSmartButton
                  icon={<RollbackOutlined />}
                  value={returns.length}
                  label="Returns"
                  tone="purple"
                  onClick={() => {
                    openRecord(KIND_MODEL[returns[0].kind], returns[0].id);
                    onOpen(returns[0].kind, returns[0].id);
                  }}
                />
              )}
              {doc?.journalEntryId && <SakaSmartButton icon={<FileTextOutlined />} value={doc.journalNumber ?? ''} label="Journal Entry" />}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-2">
            <div className="space-y-2">
              {kind !== 'internal' &&
                field(
                  kind === 'out' ? 'Delivery Address' : 'Receive From',
                  doc?.partnerId ? <RecordLink onOpen={() => openRecord('res.partner', doc.partnerId!)}>{doc.partnerName}</RecordLink> : <span className="text-[#9CA3AF]">-</span>
                )}
              {field(
                'Source Location',
                linesEditable ? (
                  <Select
                    {...M2O_SELECT_PROPS}
                    className="w-full"
                    value={srcWh}
                    onChange={(v) => {
                      setSrcWh(v);
                      setDirty(true);
                    }}
                    options={warehouses.map((w) => ({ value: w.id, label: `${w.code}/Stock` }))}
                  />
                ) : (
                  doc?.sourceLocation ?? whName(srcWh)
                )
              )}
              {field(
                'Destination Location',
                linesEditable ? (
                  <Select
                    {...M2O_SELECT_PROPS}
                    className="w-full"
                    value={dstWh}
                    onChange={(v) => {
                      setDstWh(v);
                      setDirty(true);
                    }}
                    options={warehouses.filter((w) => w.id !== srcWh).map((w) => ({ value: w.id, label: `${w.code}/Stock` }))}
                  />
                ) : (
                  doc?.destLocation ?? whName(dstWh)
                )
              )}
              {parent.length > 0 &&
                field(
                  parent[0].relation === 'backorder_of' ? 'Back Order of' : 'Return of',
                  <RecordLink
                    onOpen={() => {
                      openRecord(KIND_MODEL[parent[0].kind], parent[0].id);
                      onOpen(parent[0].kind, parent[0].id);
                    }}
                  >
                    {parent[0].number}
                  </RecordLink>
                )}
            </div>
            <div className="space-y-2">
              {field(
                'Scheduled Date',
                editable ? (
                  <DatePicker
                    variant="underlined"
                    className="w-full"
                    allowClear={false}
                    format="DD/MM/YYYY"
                    value={dayjs(scheduled)}
                    onChange={(d) => {
                      if (d) setScheduled(d.format('YYYY-MM-DD'));
                      setDirty(true);
                    }}
                  />
                ) : (
                  fmtDate(scheduled)
                )
              )}
              {doc?.doneAt && field('Effective Date', new Date(doc.doneAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }))}
              {field('Source Document', doc?.origin || <span className="text-[#9CA3AF]">-</span>)}
              {doc && field('Status', <StateTag state={doc.state} late={doc.isLate} />)}
            </div>
          </div>

          <Tabs
            items={[
              {
                key: 'ops',
                label: 'Operations',
                children: (
                  <div className="overflow-x-auto">
                    <table className="w-full text-[13px]">
                      <thead>
                        <tr className="border-b border-[#E0E6EB] dark:border-slate-700 text-left text-[#5A6A85]">
                          <th className="py-2 pr-2 font-semibold">Product</th>
                          <th className="py-2 px-2 font-semibold text-right w-28">Demand</th>
                          {showAvailable && <th className="py-2 px-2 font-semibold text-right w-28">Available</th>}
                          <th className="py-2 px-2 font-semibold text-right w-32">Quantity</th>
                          <th className="py-2 pl-2 font-semibold w-16">Unit</th>
                          {linesEditable && <th className="w-8" />}
                        </tr>
                      </thead>
                      <tbody>
                        {lines.map((l, i) => {
                          const short = showAvailable && l.available != null && l.available < l.demand;
                          return (
                            <tr key={l.id} className="border-b border-[#F0F2F5] dark:border-slate-800">
                              <td className="py-1.5 pr-2">
                                {linesEditable ? (
                                  <Select
                                    {...M2O_SELECT_PROPS}
                                    showSearch
                                    optionFilterProp="label"
                                    className="w-full"
                                    value={l.itemId || undefined}
                                    placeholder="Pilih produk"
                                    onChange={(v) => {
                                      const it = items.find((x) => x.id === v);
                                      setLines((ls) => ls.map((x, j) => (j === i ? { ...x, itemId: v, sku: it?.sku ?? '', name: it?.name ?? '' } : x)));
                                      setDirty(true);
                                    }}
                                    options={items.map((it) => ({ value: it.id, label: `[${it.sku}] ${it.name}` }))}
                                  />
                                ) : (
                                  <RecordLink onOpen={() => openRecord('product.product', l.itemId)}>
                                    <span className="text-[#5A6A85] mr-1">[{l.sku}]</span>
                                    {l.name}
                                  </RecordLink>
                                )}
                              </td>
                              <td className="py-1.5 px-2 text-right font-mono">
                                {linesEditable ? (
                                  <InputNumber
                                    size="small"
                                    min={0}
                                    variant="underlined"
                                    className="w-24"
                                    value={l.demand}
                                    onChange={(v) => {
                                      setLines((ls) => ls.map((x, j) => (j === i ? { ...x, demand: Number(v ?? 0) } : x)));
                                      setDirty(true);
                                    }}
                                  />
                                ) : (
                                  qty(l.demand)
                                )}
                              </td>
                              {showAvailable && (
                                <td className={`py-1.5 px-2 text-right font-mono ${short ? 'text-rose-600 font-semibold' : 'text-[#00A994]'}`}>
                                  {l.available == null ? '-' : qty(l.available)}
                                </td>
                              )}
                              <td className="py-1.5 px-2 text-right font-mono">
                                {editable ? (
                                  <InputNumber
                                    size="small"
                                    min={0}
                                    variant="underlined"
                                    className="w-24"
                                    value={l.qtyDone}
                                    onChange={(v) => {
                                      setLines((ls) => ls.map((x, j) => (j === i ? { ...x, qtyDone: Number(v ?? 0) } : x)));
                                      setDirty(true);
                                    }}
                                  />
                                ) : (
                                  <span className={l.qtyDone < l.demand ? 'text-amber-600' : ''}>{qty(l.qtyDone)}</span>
                                )}
                              </td>
                              <td className="py-1.5 pl-2 text-[#5A6A85]">{l.uom}</td>
                              {linesEditable && (
                                <td className="text-right">
                                  <Button
                                    size="small"
                                    type="text"
                                    danger
                                    icon={<DeleteOutlined />}
                                    aria-label="Hapus baris"
                                    onClick={() => {
                                      setLines((ls) => ls.filter((_, j) => j !== i));
                                      setDirty(true);
                                    }}
                                  />
                                </td>
                              )}
                            </tr>
                          );
                        })}
                        {lines.length === 0 && (
                          <tr>
                            <td colSpan={6}>
                              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Belum ada produk" />
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                    {linesEditable && (
                      <Button
                        type="link"
                        size="small"
                        icon={<PlusOutlined />}
                        className="mt-1 px-0"
                        onClick={() => {
                          setLines((ls) => [...ls, { id: `new:${Date.now()}`, itemId: '', sku: '', name: '', uom: 'PCS', demand: 1, qtyDone: 0 }]);
                          setDirty(true);
                        }}
                      >
                        Add a line
                      </Button>
                    )}
                    {editable && !isNew && (
                      <div className="mt-2 text-[12px] text-[#6B7280]">
                        Kosongkan Quantity untuk memproses semua Demand. Jika Quantity lebih kecil dari Demand, saat Validate Anda bisa membuat backorder untuk sisanya.
                      </div>
                    )}
                  </div>
                )
              },
              {
                key: 'note',
                label: 'Note',
                children: (
                  <Input.TextArea
                    autoSize={{ minRows: 3, maxRows: 10 }}
                    maxLength={4000}
                    disabled={!editable}
                    value={notes}
                    placeholder="Catatan internal…"
                    onChange={(e) => {
                      setNotes(e.target.value);
                      setDirty(true);
                    }}
                  />
                )
              }
            ]}
          />
        </div>
      </div>

      {doc && <RecordChatter token={token} model={KIND_MODEL[kind]} resId={doc.id} reloadKey={reloadKey} />}

      <Modal
        open={backorderAsk !== null}
        title="Create Backorder?"
        onCancel={() => setBackorderAsk(null)}
        footer={[
          <Button key="discard" onClick={() => setBackorderAsk(null)}>
            Discard
          </Button>,
          <Button key="no" loading={busy} onClick={() => void validate(false)}>
            No Backorder
          </Button>,
          <Button key="yes" type="primary" loading={busy} onClick={() => void validate(true)}>
            Create Backorder
          </Button>
        ]}
      >
        <p className="text-[13px]">
          Anda memproses lebih sedikit dari permintaan awal. Buat backorder jika sisanya akan diproses nanti; pilih <b>No Backorder</b> jika sisanya tidak akan
          diproses.
        </p>
        <ul className="text-[13px] pl-4">
          {(backorderAsk ?? []).map((l, i) => (
            <li key={i}>
              {l.item}: {qty(l.done)} dari {qty(l.demand)}
            </li>
          ))}
        </ul>
      </Modal>

      <Modal
        open={returnOpen}
        title={`Reverse Transfer — ${doc?.number ?? ''}`}
        okText="Return"
        confirmLoading={busy}
        onOk={() => void createReturn()}
        onCancel={() => setReturnOpen(false)}
      >
        <table className="w-full text-[13px]">
          <thead>
            <tr className="text-left text-[#5A6A85] border-b border-[#E0E6EB]">
              <th className="py-1.5">Product</th>
              <th className="py-1.5 text-right">Quantity</th>
            </tr>
          </thead>
          <tbody>
            {(doc?.returnable ?? []).map((r) => {
              const l = doc!.lines.find((x) => x.itemId === r.itemId);
              return (
                <tr key={r.itemId} className="border-b border-[#F0F2F5]">
                  <td className="py-1.5">{l ? `[${l.sku}] ${l.name}` : r.itemId}</td>
                  <td className="py-1.5 text-right">
                    <InputNumber
                      size="small"
                      min={0}
                      max={returnableQty(r.itemId)}
                      value={returnQty[r.itemId] ?? 0}
                      onChange={(v) => setReturnQty((q) => ({ ...q, [r.itemId]: Number(v ?? 0) }))}
                    />
                    <span className="ml-1 text-[#9CA3AF]">/ {qty(r.qty)}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="text-[12px] text-[#6B7280] mt-2">
          {kind === 'out'
            ? 'Barang kembali ke stok; HPP dibalik. Buat credit note dari invoice jika perlu.'
            : 'Barang dikirim kembali ke vendor; stok dan hutang penerimaan berkurang.'}
        </p>
      </Modal>
    </div>
  );
};
