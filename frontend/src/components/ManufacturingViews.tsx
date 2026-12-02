/* Manufacturing (SAKA Prime): overview, work order planning, master production schedule, OEE, settings and the shop floor.
   Records (MOs, BoMs, work centers…) open in the generic list/form through menu actions ("technical:model:…"). */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Button, DatePicker, Empty, Input, InputNumber, Modal, Popconfirm, Progress, Segmented, Select, Space, Spin, Tag, Tooltip } from 'antd';
import {
  CheckOutlined,
  LeftOutlined,
  PauseOutlined,
  PlusOutlined,
  ReloadOutlined,
  RightOutlined,
  StopOutlined,
  ThunderboltOutlined,
  CaretRightOutlined,
  DeleteOutlined
} from '@ant-design/icons';
import dayjs, { Dayjs } from 'dayjs';
import { apiFetch } from '../api';
import { Item, Warehouse } from '../types';

type Msg = (m: string, isError?: boolean) => void;
/** Run a menu action key (e.g. "technical:model:mrp.production?state=DRAFT") with a label. */
type RunAction = (action: string, label: string) => void;
const M = 'technical:model:';
const errText = (e: unknown) => (e instanceof Error ? e.message : 'Gagal.');

async function post(token: string, url: string, body?: unknown): Promise<string> {
  const r = await apiFetch<{ ok: boolean; message: string }>(url, token, { method: 'POST', body: body ? JSON.stringify(body) : undefined });
  return r.message;
}

const Card: React.FC<{ title?: React.ReactNode; extra?: React.ReactNode; className?: string; children: React.ReactNode }> = ({ title, extra, className, children }) => (
  <div className={`mm-card bg-white dark:bg-[#1A2537] p-4 ${className ?? ''}`}>
    {(title || extra) && (
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="font-semibold">{title}</div>
        {extra}
      </div>
    )}
    {children}
  </div>
);

const hours = (n: number) => `${n.toLocaleString('id-ID', { maximumFractionDigits: 1 })} j`;

/* ================================================================ Overview */

interface OverviewWc {
  id: string;
  name: string;
  code?: string | null;
  oeeTarget: number;
  ready: number;
  pending: number;
  progress: number;
  late: number;
  loadHours: number;
  oee: number | null;
  running: boolean;
  blocked?: string | null;
}
interface Overview {
  workcenters: OverviewWc[];
  productions: { draft: number; confirmed: number; progress: number; toClose: number; late: number; waiting: number; done30: number };
}
interface Loss {
  id: string;
  name: string;
  lossType: string;
}

export const BlockModal: React.FC<{ token: string; workcenter: { id: string; name: string } | null; onClose: (changed: boolean) => void; onMessage: Msg }> = ({
  token,
  workcenter,
  onClose,
  onMessage
}) => {
  const [losses, setLosses] = useState<Loss[]>([]);
  const [lossId, setLossId] = useState<string>();
  const [desc, setDesc] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!workcenter) return;
    setLossId(undefined);
    setDesc('');
    apiFetch<Loss[]>('/api/mrp/workcenters/losses', token).then(setLosses, (e) => onMessage(errText(e), true));
  }, [workcenter, token, onMessage]);
  return (
    <Modal
      open={!!workcenter}
      title={`Blokir ${workcenter?.name ?? ''}`}
      okText="Blokir"
      okButtonProps={{ danger: true, disabled: !lossId, loading: busy }}
      onCancel={() => onClose(false)}
      onOk={async () => {
        setBusy(true);
        try {
          onMessage(await post(token, `/api/mrp/workcenters/${workcenter!.id}/block`, { lossId, description: desc || null }));
          onClose(true);
        } catch (e) {
          onMessage(errText(e), true);
        } finally {
          setBusy(false);
        }
      }}
    >
      <Space direction="vertical" className="w-full">
        <Select className="w-full" placeholder="Alasan" value={lossId} onChange={setLossId} options={losses.map((l) => ({ value: l.id, label: l.name }))} />
        <Input.TextArea rows={3} placeholder="Keterangan" value={desc} onChange={(e) => setDesc(e.target.value)} />
        <div className="text-[12px] text-[#5A6A85]">Work order yang sedang berjalan di work center ini dijeda; waktu blokir dihitung sebagai kehilangan di laporan OEE.</div>
      </Space>
    </Modal>
  );
};

export const MrpOverview: React.FC<{ token: string; onMessage: Msg; onAction: RunAction }> = ({ token, onMessage, onAction }) => {
  const [data, setData] = useState<Overview | null>(null);
  const [blocking, setBlocking] = useState<OverviewWc | null>(null);
  const load = useCallback(() => apiFetch<Overview>('/api/mrp/overview', token).then(setData, (e) => onMessage(errText(e), true)), [token, onMessage]);
  useEffect(() => {
    void load();
  }, [load]);
  if (!data) return <div className="py-16 text-center"><Spin /></div>;
  const p = data.productions;
  const kpis: { label: string; value: number; action: string; tone?: string }[] = [
    { label: 'To Confirm', value: p.draft, action: `${M}mrp.production?state=DRAFT` },
    { label: 'Waiting Components', value: p.waiting, action: `${M}mrp.production?reservation_state=WAITING`, tone: p.waiting ? 'text-amber-600' : undefined },
    { label: 'Confirmed', value: p.confirmed, action: `${M}mrp.production?state=CONFIRMED` },
    { label: 'In Progress', value: p.progress, action: `${M}mrp.production?state=PROGRESS` },
    { label: 'To Close', value: p.toClose, action: `${M}mrp.production?state=TO_CLOSE`, tone: p.toClose ? 'text-sky-600' : undefined },
    { label: 'Late', value: p.late, action: `${M}mrp.production?state=CONFIRMED,PROGRESS`, tone: p.late ? 'text-red-600' : undefined },
    { label: 'Done (30 hari)', value: p.done30, action: `${M}mrp.production?state=DONE` }
  ];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-lg font-semibold">Manufacturing Overview</div>
        <Space wrap>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => onAction(`${M}mrp.production`, 'Manufacturing Orders')}>
            Manufacturing Order
          </Button>
          <Button icon={<ThunderboltOutlined />} onClick={() => onAction('app:shop-floor', 'Shop Floor')}>
            Shop Floor
          </Button>
          <Button icon={<ReloadOutlined />} onClick={() => void load()} />
        </Space>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">
        {kpis.map((k) => (
          <button key={k.label} className="mm-card bg-white dark:bg-[#1A2537] p-3 text-left hover:ring-1 hover:ring-[#5D87FF]" onClick={() => onAction(k.action, `Manufacturing Orders · ${k.label}`)}>
            <div className="text-[12px] text-[#5A6A85]">{k.label}</div>
            <div className={`text-2xl font-semibold ${k.tone ?? ''}`}>{k.value}</div>
          </button>
        ))}
      </div>
      {data.workcenters.length === 0 ? (
        <Card>
          <Empty description="Belum ada work center.">
            <Button type="primary" onClick={() => onAction(`${M}mrp.workcenter`, 'Work Centers')}>Buat Work Center</Button>
          </Empty>
        </Card>
      ) : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
          {data.workcenters.map((w) => (
            <Card
              key={w.id}
              title={
                <span>
                  {w.name} {w.code && <span className="text-[#5A6A85] font-normal">({w.code})</span>}{' '}
                  {w.blocked ? <Tag color="red">Blocked</Tag> : w.running ? <Tag color="green">Running</Tag> : <Tag>Idle</Tag>}
                </span>
              }
              extra={
                w.blocked ? (
                  <Button size="small" onClick={async () => { try { onMessage(await post(token, `/api/mrp/workcenters/${w.id}/unblock`)); void load(); } catch (e) { onMessage(errText(e), true); } }}>
                    Unblock
                  </Button>
                ) : (
                  <Button size="small" danger icon={<StopOutlined />} onClick={() => setBlocking(w)}>
                    Block
                  </Button>
                )
              }
            >
              {w.blocked && <Alert className="mb-2" type="error" showIcon message={w.blocked} />}
              <div className="grid grid-cols-4 gap-2 text-center mb-3">
                {[
                  ['Ready', w.ready, 'READY'],
                  ['In Progress', w.progress, 'PROGRESS'],
                  ['Waiting', w.pending, 'PENDING'],
                  ['Late', w.late, 'READY,PENDING']
                ].map(([label, n, st]) => (
                  <button
                    key={label as string}
                    className="rounded bg-[#F4F7FB] dark:bg-[#22304A] py-1.5 hover:ring-1 hover:ring-[#5D87FF]"
                    onClick={() => onAction(`${M}mrp.workorder?workcenter_id=${w.id}&state=${st}`, `Work Orders · ${w.name}`)}
                  >
                    <div className={`text-lg font-semibold ${label === 'Late' && (n as number) > 0 ? 'text-red-600' : ''}`}>{n as number}</div>
                    <div className="text-[11px] text-[#5A6A85]">{label}</div>
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between text-[12px] text-[#5A6A85]">
                <span>Beban kerja: {hours(w.loadHours)}</span>
                <span>Target OEE {w.oeeTarget}%</span>
              </div>
              <Tooltip title="OEE 30 hari terakhir (waktu produktif / total waktu tercatat)">
                <Progress
                  percent={w.oee ?? 0}
                  format={() => (w.oee == null ? 'n/a' : `${w.oee}%`)}
                  status={w.oee != null && w.oee < w.oeeTarget ? 'exception' : 'normal'}
                  strokeColor={w.oee != null && w.oee >= w.oeeTarget ? '#13DEB9' : undefined}
                />
              </Tooltip>
            </Card>
          ))}
        </div>
      )}
      <BlockModal token={token} workcenter={blocking} onMessage={onMessage} onClose={(changed) => { setBlocking(null); if (changed) void load(); }} />
    </div>
  );
};

/* ================================================================ Planning (Gantt by production / by work center) */

interface PlanWo {
  id: string;
  name: string;
  state: string;
  productionId: string;
  production: string;
  product?: string | null;
  workcenterId: string;
  workcenter?: string | null;
  start?: string | null;
  end?: string | null;
  durationExpected: number;
  duration: number;
}
const STATE_COLOR: Record<string, string> = { PENDING: '#A0AEC0', READY: '#5D87FF', PROGRESS: '#FFAE1F', DONE: '#13DEB9' };
const STATE_LABEL: Record<string, string> = { PENDING: 'Waiting', READY: 'Ready', PROGRESS: 'In Progress', DONE: 'Finished' };

export const MrpPlanning: React.FC<{ token: string; mode: 'production' | 'workcenter'; onMessage: Msg; onAction: RunAction }> = ({ token, mode, onMessage, onAction }) => {
  const [from, setFrom] = useState<Dayjs>(() => {
    const d = dayjs().startOf('day');
    return d.subtract((d.day() + 6) % 7, 'day');
  });
  const days = 14;
  const [wos, setWos] = useState<PlanWo[] | null>(null);
  const [drag, setDrag] = useState<PlanWo | null>(null);
  const to = from.add(days - 1, 'day');
  const load = useCallback(
    () => apiFetch<PlanWo[]>(`/api/mrp/planning?dateFrom=${from.format('YYYY-MM-DD')}&dateTo=${to.format('YYYY-MM-DD')}`, token).then(setWos, (e) => onMessage(errText(e), true)),
    [from, to, token, onMessage]
  );
  useEffect(() => {
    void load();
  }, [load]);

  const groups = useMemo(() => {
    const m = new Map<string, { key: string; label: string; wos: PlanWo[] }>();
    (wos ?? []).forEach((w) => {
      const key = mode === 'production' ? w.productionId : w.workcenterId;
      const label = mode === 'production' ? `${w.production} · ${w.product ?? ''}` : w.workcenter ?? '?';
      if (!m.has(key)) m.set(key, { key, label, wos: [] });
      m.get(key)!.wos.push(w);
    });
    return [...m.values()];
  }, [wos, mode]);

  const rangeStart = from.valueOf();
  const rangeMs = days * 86_400_000;
  const pos = (w: PlanWo) => {
    const s = Math.max(dayjs(w.start ?? undefined).valueOf(), rangeStart);
    const e = Math.min(dayjs(w.end ?? w.start ?? undefined).valueOf(), rangeStart + rangeMs);
    return { left: ((s - rangeStart) / rangeMs) * 100, width: Math.max(((e - s) / rangeMs) * 100, 0.6) };
  };

  const drop = async (dayIndex: number, groupKey: string) => {
    if (!drag || !drag.start) return;
    const old = dayjs(drag.start);
    const start = from.add(dayIndex, 'day').hour(old.hour()).minute(old.minute());
    setDrag(null);
    try {
      onMessage(
        await post(token, `/api/mrp/workorders/${drag.id}/reschedule`, {
          start: start.toISOString(),
          workcenterId: mode === 'workcenter' && groupKey !== drag.workcenterId ? groupKey : null
        })
      );
      void load();
    } catch (e) {
      onMessage(errText(e), true);
    }
  };

  return (
    <div className="space-y-3">
      <div className="mm-card bg-white dark:bg-[#1A2537] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-lg font-semibold">{mode === 'production' ? 'Planning by Production' : 'Planning by Workcenter'}</div>
          <div className="text-[12px] text-[#5A6A85]">
            {from.format('DD MMM')} – {to.format('DD MMM YYYY')} · geser bar ke hari lain{mode === 'workcenter' ? ' atau work center lain' : ''} untuk menjadwalkan ulang
          </div>
        </div>
        <Space>
          <Button icon={<LeftOutlined />} onClick={() => setFrom((f) => f.subtract(7, 'day'))} />
          <Button onClick={() => setFrom(dayjs().startOf('day').subtract((dayjs().day() + 6) % 7, 'day'))}>Minggu ini</Button>
          <Button icon={<RightOutlined />} onClick={() => setFrom((f) => f.add(7, 'day'))} />
          <Button icon={<ReloadOutlined />} onClick={() => void load()} />
        </Space>
      </div>
      <div className="mm-card bg-white dark:bg-[#1A2537] overflow-x-auto">
        <div style={{ minWidth: 900 }}>
          <div className="grid border-b border-[#E5EAEF] dark:border-[#2A3A55]" style={{ gridTemplateColumns: `220px repeat(${days}, 1fr)` }}>
            <div className="p-2 text-[12px] font-semibold">{mode === 'production' ? 'Manufacturing Order' : 'Work Center'}</div>
            {Array.from({ length: days }, (_, i) => from.add(i, 'day')).map((d) => (
              <div key={d.valueOf()} className={`p-2 text-center text-[11px] ${d.isSame(dayjs(), 'day') ? 'text-[#5D87FF] font-semibold' : 'text-[#5A6A85]'} ${d.day() === 0 || d.day() === 6 ? 'bg-[#F8FAFC] dark:bg-[#1E2B40]' : ''}`}>
                {d.format('dd DD/MM')}
              </div>
            ))}
          </div>
          {wos === null ? (
            <div className="py-12 text-center"><Spin /></div>
          ) : groups.length === 0 ? (
            <Empty className="py-10" description="Tidak ada work order terjadwal pada periode ini." />
          ) : (
            groups.map((g) => (
              <div key={g.key} className="grid border-b border-[#E5EAEF] dark:border-[#2A3A55]" style={{ gridTemplateColumns: `220px 1fr` }}>
                <div className="p-2 text-[12px] font-semibold truncate" title={g.label}>{g.label}</div>
                <div className="relative" style={{ minHeight: Math.max(g.wos.length, 1) * 30 + 8 }}>
                  <div className="absolute inset-0 grid" style={{ gridTemplateColumns: `repeat(${days}, 1fr)` }}>
                    {Array.from({ length: days }, (_, i) => (
                      <div
                        key={i}
                        className={`border-l border-[#F0F3F7] dark:border-[#24324A] ${drag ? 'hover:bg-[#EEF3FF] dark:hover:bg-[#25355A]' : ''}`}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => void drop(i, g.key)}
                      />
                    ))}
                  </div>
                  {g.wos.map((w, idx) => {
                    const p = pos(w);
                    return (
                      <Tooltip
                        key={w.id}
                        title={`${w.production} · ${w.name} @ ${w.workcenter} — ${dayjs(w.start ?? undefined).format('DD/MM HH:mm')} → ${dayjs(w.end ?? undefined).format('DD/MM HH:mm')} (${Math.round(w.durationExpected)} menit, ${STATE_LABEL[w.state] ?? w.state})`}
                      >
                        <div
                          draggable={w.state !== 'DONE'}
                          onDragStart={() => setDrag(w)}
                          onDragEnd={() => setDrag(null)}
                          onClick={() => onAction(`${M}mrp.workorder?production_id=${w.productionId}`, `Work Orders · ${w.production}`)}
                          className="absolute rounded px-1.5 text-[11px] text-white truncate cursor-pointer"
                          style={{ left: `${p.left}%`, width: `${p.width}%`, top: 4 + idx * 30, height: 24, lineHeight: '24px', background: STATE_COLOR[w.state] ?? '#5D87FF' }}
                        >
                          {mode === 'production' ? `${w.name} · ${w.workcenter}` : `${w.production} · ${w.name}`}
                        </div>
                      </Tooltip>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
      <Space size="small" className="text-[12px] text-[#5A6A85]">
        {Object.entries(STATE_LABEL).map(([k, l]) => (
          <span key={k} className="inline-flex items-center gap-1">
            <span className="inline-block w-3 h-3 rounded" style={{ background: STATE_COLOR[k] }} /> {l}
          </span>
        ))}
      </Space>
    </div>
  );
};

/* ================================================================ Master Production Schedule */

interface MpsCell {
  date: string;
  forecast: number;
  incoming: number;
  suggested: number;
  projected: number;
}
interface MpsRow {
  scheduleId: string;
  productId: string;
  product: string;
  warehouse?: string | null;
  hasBom: boolean;
  onHand: number;
  safety: number;
  min: number;
  max: number;
  cells: MpsCell[];
}

export const MpsView: React.FC<{ token: string; items: Item[]; warehouses: Warehouse[]; onMessage: Msg; onAction: RunAction }> = ({ token, items, warehouses, onMessage, onAction }) => {
  const [data, setData] = useState<{ periods: string[]; rows: MpsRow[] } | null>(null);
  const [adding, setAdding] = useState(false);
  const [newProduct, setNewProduct] = useState<string>();
  const [newWh, setNewWh] = useState<string>();
  const [newSafety, setNewSafety] = useState<number>(0);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(() => apiFetch<{ periods: string[]; rows: MpsRow[] }>('/api/mrp/mps', token).then(setData, (e) => onMessage(errText(e), true)), [token, onMessage]);
  useEffect(() => {
    void load();
  }, [load]);

  const setForecast = async (row: MpsRow, date: string, qty: number | null) => {
    try {
      await apiFetch(`/api/mrp/mps/${row.scheduleId}/forecast`, token, { method: 'PUT', body: JSON.stringify({ date, qty: qty ?? 0 }) });
      void load();
    } catch (e) {
      onMessage(errText(e), true);
    }
  };
  const replenish = async (rows: MpsRow[]) => {
    setBusy(rows.length === 1 ? rows[0].scheduleId : 'all');
    try {
      const msgs: string[] = [];
      for (const r of rows) msgs.push(await post(token, `/api/mrp/mps/${r.scheduleId}/replenish`));
      onMessage(msgs.join(' '));
      void load();
    } catch (e) {
      onMessage(errText(e), true);
    } finally {
      setBusy(null);
    }
  };

  if (!data) return <div className="py-16 text-center"><Spin /></div>;
  const fmt = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 2 });
  const toReplenish = data.rows.filter((r) => r.hasBom && r.cells.some((c) => c.suggested > 0));
  return (
    <div className="space-y-3">
      <div className="mm-card bg-white dark:bg-[#1A2537] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-lg font-semibold">Master Production Schedule</div>
          <div className="text-[12px] text-[#5A6A85]">Isi perkiraan permintaan per minggu; SAKA menghitung produksi yang perlu dijadwalkan agar stok tetap di atas safety stock.</div>
        </div>
        <Space wrap>
          <Button type="primary" disabled={!toReplenish.length} loading={busy === 'all'} onClick={() => void replenish(toReplenish)}>
            Replenish ({toReplenish.length})
          </Button>
          <Button icon={<PlusOutlined />} onClick={() => setAdding(true)}>Add a Product</Button>
          <Button onClick={() => onAction(`${M}mrp.production?origin=MPS`, 'Manufacturing Orders · MPS')}>MO dari MPS</Button>
          <Button icon={<ReloadOutlined />} onClick={() => void load()} />
        </Space>
      </div>
      {data.rows.length === 0 ? (
        <Card>
          <Empty description="Belum ada produk di MPS.">
            <Button type="primary" onClick={() => setAdding(true)}>Add a Product</Button>
          </Empty>
        </Card>
      ) : (
        <div className="mm-card bg-white dark:bg-[#1A2537] overflow-x-auto">
          <table className="w-full text-[12px]" style={{ minWidth: 300 + data.periods.length * 90 }}>
            <thead>
              <tr className="border-b border-[#E5EAEF] dark:border-[#2A3A55]">
                <th className="text-left p-2 w-[260px]">Produk</th>
                {data.periods.map((p) => (
                  <th key={p} className="text-right p-2 whitespace-nowrap">
                    W{dayjs(p).format('DD/MM')}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <React.Fragment key={r.scheduleId}>
                  <tr className="bg-[#F8FAFC] dark:bg-[#1E2B40]">
                    <td className="p-2" colSpan={data.periods.length + 1}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span>
                          <span className="font-semibold">{r.product}</span>
                          {r.warehouse && <span className="text-[#5A6A85]"> · {r.warehouse}</span>}
                          <span className="text-[#5A6A85]"> · stok {fmt(r.onHand)} · safety {fmt(r.safety)}</span>
                          {!r.hasBom && <Tag className="ml-2" color="orange">tanpa BoM — beli lewat Purchase</Tag>}
                        </span>
                        <Space size="small">
                          <Button size="small" type="primary" ghost disabled={!r.hasBom || !r.cells.some((c) => c.suggested > 0)} loading={busy === r.scheduleId} onClick={() => void replenish([r])}>
                            Replenish
                          </Button>
                          <Popconfirm
                            title="Hapus produk dari MPS?"
                            onConfirm={async () => {
                              try {
                                await apiFetch(`/api/mrp/mps/${r.scheduleId}`, token, { method: 'DELETE' });
                                void load();
                              } catch (e) {
                                onMessage(errText(e), true);
                              }
                            }}
                          >
                            <Button size="small" icon={<DeleteOutlined />} />
                          </Popconfirm>
                        </Space>
                      </div>
                    </td>
                  </tr>
                  <tr>
                    <td className="p-2 pl-4 text-[#5A6A85]">Forecasted Demand</td>
                    {r.cells.map((c) => (
                      <td key={c.date} className="p-1 text-right">
                        <InputNumber
                          size="small"
                          min={0}
                          className="w-[80px]"
                          value={c.forecast}
                          onBlur={(e) => {
                            const v = Number(e.target.value.replace(/\./g, '').replace(',', '.')) || 0;
                            if (v !== c.forecast) void setForecast(r, c.date, v);
                          }}
                          onPressEnter={(e) => (e.target as HTMLInputElement).blur()}
                        />
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="p-2 pl-4 text-[#5A6A85]">Incoming (MO)</td>
                    {r.cells.map((c) => (
                      <td key={c.date} className="p-2 text-right font-mono">{c.incoming ? fmt(c.incoming) : '—'}</td>
                    ))}
                  </tr>
                  <tr>
                    <td className="p-2 pl-4 text-[#5A6A85]">Suggested Replenishment</td>
                    {r.cells.map((c) => (
                      <td key={c.date} className={`p-2 text-right font-mono ${c.suggested > 0 ? 'text-[#5D87FF] font-semibold' : ''}`}>{c.suggested ? fmt(c.suggested) : '—'}</td>
                    ))}
                  </tr>
                  <tr className="border-b border-[#E5EAEF] dark:border-[#2A3A55]">
                    <td className="p-2 pl-4 text-[#5A6A85]">Projected Inventory</td>
                    {r.cells.map((c) => (
                      <td key={c.date} className={`p-2 text-right font-mono ${c.projected < r.safety ? 'text-red-600' : ''}`}>{fmt(c.projected)}</td>
                    ))}
                  </tr>
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Modal
        open={adding}
        title="Add a Product"
        okText="Add"
        okButtonProps={{ disabled: !newProduct }}
        onCancel={() => setAdding(false)}
        onOk={async () => {
          try {
            onMessage(await post(token, '/api/mrp/mps', { productId: newProduct, warehouseId: newWh ?? null, safetyStock: newSafety }));
            setAdding(false);
            setNewProduct(undefined);
            void load();
          } catch (e) {
            onMessage(errText(e), true);
          }
        }}
      >
        <Space direction="vertical" className="w-full">
          <Select
            showSearch
            className="w-full"
            placeholder="Produk"
            optionFilterProp="label"
            value={newProduct}
            onChange={setNewProduct}
            options={items.filter((i) => i.itemType !== 'SERVICE').map((i) => ({ value: i.id, label: `[${i.sku}] ${i.name}` }))}
          />
          <Select allowClear className="w-full" placeholder="Gudang (semua)" value={newWh} onChange={setNewWh} options={warehouses.map((w) => ({ value: w.id, label: w.name }))} />
          <Space>
            <span>Safety stock</span>
            <InputNumber min={0} value={newSafety} onChange={(v) => setNewSafety(v ?? 0)} />
          </Space>
        </Space>
      </Modal>
    </div>
  );
};

/* ================================================================ OEE report */

interface OeeRow {
  id: string;
  name: string;
  oeeTarget: number;
  productive: number;
  performance: number;
  availability: number;
  quality: number;
  total: number;
  oee: number | null;
}

export const OeeView: React.FC<{ token: string; onMessage: Msg; onAction: RunAction }> = ({ token, onMessage, onAction }) => {
  const [range, setRange] = useState<[Dayjs, Dayjs]>([dayjs().subtract(29, 'day'), dayjs()]);
  const [data, setData] = useState<{ rows: OeeRow[]; losses: { reason: string; hours: number; count: number }[] } | null>(null);
  const load = useCallback(
    () =>
      apiFetch<{ rows: OeeRow[]; losses: { reason: string; hours: number; count: number }[] }>(
        `/api/mrp/oee?dateFrom=${range[0].format('YYYY-MM-DD')}&dateTo=${range[1].format('YYYY-MM-DD')}`,
        token
      ).then(setData, (e) => onMessage(errText(e), true)),
    [range, token, onMessage]
  );
  useEffect(() => {
    void load();
  }, [load]);
  return (
    <div className="space-y-3">
      <div className="mm-card bg-white dark:bg-[#1A2537] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-lg font-semibold">Overall Equipment Effectiveness</div>
          <div className="text-[12px] text-[#5A6A85]">OEE = waktu produktif ÷ seluruh waktu tercatat (produktif + kehilangan availability, performance, quality).</div>
        </div>
        <Space wrap>
          <DatePicker.RangePicker size="small" allowClear={false} format="DD/MM/YYYY" value={range} onChange={(v) => v?.[0] && v[1] && setRange([v[0], v[1]])} />
          <Button size="small" onClick={() => onAction(`${M}mrp.workcenter.productivity`, 'Time Tracking')}>Detail waktu</Button>
          <Button size="small" icon={<ReloadOutlined />} onClick={() => void load()} />
        </Space>
      </div>
      {!data ? (
        <div className="py-16 text-center"><Spin /></div>
      ) : (
        <>
          <div className="mm-card bg-white dark:bg-[#1A2537] overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-[#E5EAEF] dark:border-[#2A3A55] text-[12px] text-[#5A6A85]">
                  <th className="text-left p-2">Work Center</th>
                  <th className="text-right p-2">Produktif</th>
                  <th className="text-right p-2">Availability</th>
                  <th className="text-right p-2">Performance</th>
                  <th className="text-right p-2">Quality</th>
                  <th className="text-right p-2">Total</th>
                  <th className="p-2 w-[240px]">OEE</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.id} className="border-b border-[#F0F3F7] dark:border-[#24324A]">
                    <td className="p-2 font-semibold">{r.name}</td>
                    <td className="p-2 text-right font-mono">{hours(r.productive)}</td>
                    <td className="p-2 text-right font-mono">{hours(r.availability)}</td>
                    <td className="p-2 text-right font-mono">{hours(r.performance)}</td>
                    <td className="p-2 text-right font-mono">{hours(r.quality)}</td>
                    <td className="p-2 text-right font-mono">{hours(r.total)}</td>
                    <td className="p-2">
                      <Progress
                        size="small"
                        percent={r.oee ?? 0}
                        format={() => (r.oee == null ? 'n/a' : `${r.oee}% / ${r.oeeTarget}%`)}
                        status={r.oee != null && r.oee < r.oeeTarget ? 'exception' : 'normal'}
                        strokeColor={r.oee != null && r.oee >= r.oeeTarget ? '#13DEB9' : undefined}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Card title="Kehilangan waktu per alasan">
            {data.losses.length === 0 ? (
              <div className="text-[#5A6A85] text-[13px]">Tidak ada waktu blokir pada periode ini.</div>
            ) : (
              <table className="w-full text-[13px]">
                <tbody>
                  {data.losses.map((l) => (
                    <tr key={l.reason} className="border-b border-[#F0F3F7] dark:border-[#24324A]">
                      <td className="p-2">{l.reason}</td>
                      <td className="p-2 text-right text-[#5A6A85]">{l.count}×</td>
                      <td className="p-2 text-right font-mono">{hours(l.hours)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </>
      )}
    </div>
  );
};

/* ================================================================ Settings */

export const MrpSettingsView: React.FC<{ token: string; onMessage: Msg; onAction: RunAction }> = ({ token, onMessage, onAction }) => {
  const [s, setS] = useState<{ overheadAccountCode: string; mpsWeeks: number } | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    apiFetch<{ overheadAccountCode: string; mpsWeeks: number }>('/api/mrp/settings', token).then(setS, (e) => onMessage(errText(e), true));
  }, [token, onMessage]);
  if (!s) return <div className="py-16 text-center"><Spin /></div>;
  return (
    <div className="mm-card bg-white dark:bg-[#1A2537] p-6 max-w-3xl space-y-5">
      <div>
        <div className="text-lg font-semibold">Manufacturing Settings</div>
        <div className="text-[12px] text-[#5A6A85]">Pengaturan perhitungan biaya produksi dan Master Production Schedule.</div>
      </div>
      <div className="grid grid-cols-[240px_200px_1fr] items-center gap-3">
        <span className="font-semibold">Akun overhead dibebankan</span>
        <Input value={s.overheadAccountCode} onChange={(e) => setS({ ...s, overheadAccountCode: e.target.value })} />
        <span className="text-[12px] text-[#5A6A85]">Dikredit sebesar biaya work center (jam × tarif) dan komponen consumable saat MO selesai. Akun 5103-01 dibuat otomatis bila belum ada.</span>
        <span className="font-semibold">Horizon MPS (minggu)</span>
        <InputNumber min={4} max={52} value={s.mpsWeeks} onChange={(v) => setS({ ...s, mpsWeeks: v ?? 12 })} />
        <span className="text-[12px] text-[#5A6A85]">Jumlah minggu yang ditampilkan di Master Production Schedule.</span>
      </div>
      <Space wrap>
        <Button
          type="primary"
          loading={saving}
          onClick={async () => {
            setSaving(true);
            try {
              const r = await apiFetch<{ message: string }>('/api/mrp/settings', token, { method: 'PUT', body: JSON.stringify(s) });
              onMessage(r.message);
            } catch (e) {
              onMessage(errText(e), true);
            } finally {
              setSaving(false);
            }
          }}
        >
          Save
        </Button>
        <Button onClick={() => onAction(`${M}mrp.workcenter`, 'Work Centers')}>Work Centers</Button>
        <Button onClick={() => onAction(`${M}mrp.workcenter.productivity.loss`, 'Productivity Losses')}>Productivity Losses</Button>
        <Button onClick={() => onAction('technical:model:ir.sequence', 'Sequences')}>Sequences</Button>
      </Space>
    </div>
  );
};

/* ================================================================ Shop Floor */

interface FloorWo {
  id: string;
  name: string;
  state: string;
  workcenterId: string;
  qtyProduction: number;
  durationExpected: number;
  duration: number;
  production: string;
  productionId: string;
  product?: string | null;
  instructions?: string | null;
  runningSince?: string | null;
  components: { product?: string | null; qty: number }[];
}

const Elapsed: React.FC<{ since: string; base: number }> = ({ since, base }) => {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const secs = Math.max(0, Math.floor((now - dayjs(since).valueOf()) / 1000)) + Math.round(base * 60);
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  return <span className="font-mono">{`${h ? `${h}:` : ''}${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`}</span>;
};

export const ShopFloorView: React.FC<{ token: string; onMessage: Msg; onAction: RunAction }> = ({ token, onMessage, onAction }) => {
  const [wcs, setWcs] = useState<OverviewWc[]>([]);
  const [wc, setWc] = useState<string>('all');
  const [wos, setWos] = useState<FloorWo[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [blocking, setBlocking] = useState<OverviewWc | null>(null);
  const load = useCallback(async () => {
    try {
      const [ov, list] = await Promise.all([
        apiFetch<Overview>('/api/mrp/overview', token),
        apiFetch<FloorWo[]>(`/api/mrp/shop-floor${wc === 'all' ? '' : `?workcenterId=${wc}`}`, token)
      ]);
      setWcs(ov.workcenters);
      setWos(list);
    } catch (e) {
      onMessage(errText(e), true);
    }
  }, [token, wc, onMessage]);
  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 30_000);
    return () => clearInterval(t);
  }, [load]);

  const act = async (wo: FloorWo, what: 'start' | 'pause' | 'done') => {
    setBusy(wo.id + what);
    try {
      onMessage(await post(token, `/api/mrp/workorders/${wo.id}/${what}`));
      await load();
    } catch (e) {
      onMessage(errText(e), true);
    } finally {
      setBusy(null);
    }
  };
  const closeMo = async (wo: FloorWo) => {
    setBusy(wo.productionId);
    try {
      onMessage(await post(token, `/api/mrp/productions/${wo.productionId}/done`));
      await load();
    } catch (e) {
      onMessage(errText(e), true);
    } finally {
      setBusy(null);
    }
  };
  const current = wcs.find((w) => w.id === wc);

  return (
    <div className="space-y-3">
      <div className="mm-card bg-white dark:bg-[#1A2537] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <Segmented
          value={wc}
          onChange={(v) => setWc(String(v))}
          options={[{ value: 'all', label: 'Semua' }, ...wcs.map((w) => ({ value: w.id, label: <span>{w.name}{w.blocked ? ' ⛔' : w.running ? ' ●' : ''}</span> }))]}
        />
        <Space>
          {current &&
            (current.blocked ? (
              <Button onClick={async () => { try { onMessage(await post(token, `/api/mrp/workcenters/${current.id}/unblock`)); void load(); } catch (e) { onMessage(errText(e), true); } }}>
                Unblock {current.name}
              </Button>
            ) : (
              <Button danger icon={<StopOutlined />} onClick={() => setBlocking(current)}>
                Block
              </Button>
            ))}
          <Button onClick={() => onAction('app:mrp', 'Manufacturing')}>Manufacturing</Button>
          <Button icon={<ReloadOutlined />} onClick={() => void load()} />
        </Space>
      </div>
      {current?.blocked && <Alert type="error" showIcon message={`${current.name} diblokir: ${current.blocked}`} />}
      {wos === null ? (
        <div className="py-16 text-center"><Spin /></div>
      ) : wos.length === 0 ? (
        <Card><Empty description="Tidak ada work order yang siap dikerjakan." /></Card>
      ) : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
          {wos.map((wo) => (
            <div key={wo.id} className={`mm-card bg-white dark:bg-[#1A2537] p-4 border-l-4`} style={{ borderLeftColor: STATE_COLOR[wo.state] }}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold text-[15px]">{wo.name}</div>
                  <div className="text-[12px] text-[#5A6A85]">
                    {wo.production} · {wo.product} · {wo.qtyProduction.toLocaleString('id-ID')} unit
                    {wc === 'all' && <> · {wcs.find((w) => w.id === wo.workcenterId)?.name}</>}
                  </div>
                </div>
                <Tag color={wo.state === 'PROGRESS' ? 'orange' : wo.state === 'READY' ? 'blue' : 'default'}>{STATE_LABEL[wo.state] ?? wo.state}</Tag>
              </div>
              {wo.instructions && <div className="mt-2 text-[12px] whitespace-pre-wrap bg-[#F4F7FB] dark:bg-[#22304A] rounded p-2">{wo.instructions}</div>}
              {wo.components.length > 0 && (
                <ul className="mt-2 text-[12px] space-y-0.5">
                  {wo.components.map((c, i) => (
                    <li key={i} className="flex justify-between">
                      <span>{c.product}</span>
                      <span className="font-mono">{c.qty.toLocaleString('id-ID')}</span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-3 flex items-center justify-between">
                <span className="text-[13px]">
                  {wo.runningSince ? <Elapsed since={wo.runningSince} base={wo.duration} /> : <span className="font-mono">{Math.round(wo.duration)}′</span>}
                  <span className="text-[#5A6A85]"> / {Math.round(wo.durationExpected)}′</span>
                </span>
                <Space size="small">
                  {wo.runningSince ? (
                    <Button icon={<PauseOutlined />} loading={busy === wo.id + 'pause'} onClick={() => void act(wo, 'pause')}>Pause</Button>
                  ) : (
                    <Button type="primary" icon={<CaretRightOutlined />} disabled={wo.state === 'PENDING' || !!current?.blocked} loading={busy === wo.id + 'start'} onClick={() => void act(wo, 'start')}>
                      Start
                    </Button>
                  )}
                  <Button icon={<CheckOutlined />} disabled={wo.state === 'PENDING'} loading={busy === wo.id + 'done'} onClick={() => void act(wo, 'done')}>
                    Done
                  </Button>
                </Space>
              </div>
            </div>
          ))}
        </div>
      )}
      {wos && wos.length === 0 && <ToClose token={token} busy={busy} onClose={closeMo} />}
      <BlockModal token={token} workcenter={blocking} onMessage={onMessage} onClose={(changed) => { setBlocking(null); if (changed) void load(); }} />
    </div>
  );
};

/** Manufacturing orders whose work orders are all finished: close them from the shop floor. */
const ToClose: React.FC<{ token: string; busy: string | null; onClose: (wo: FloorWo) => void }> = ({ token, busy, onClose }) => {
  const [rows, setRows] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    apiFetch<{ id: string; name: string }[]>(
      '/api/orm/mrp.production/search_read',
      token,
      { method: 'POST', body: JSON.stringify({ domain: [['state', '=', 'TO_CLOSE']], fields: ['id', 'name'], limit: 20 }) }
    ).then((r) => setRows(r ?? []), () => setRows([]));
  }, [token, busy]);
  if (!rows.length) return null;
  return (
    <Card title="Siap ditutup">
      <Space wrap>
        {rows.map((r) => (
          <Button key={r.id} type="primary" ghost loading={busy === r.id} onClick={() => onClose({ productionId: r.id } as FloorWo)}>
            Mark as Done {r.name}
          </Button>
        ))}
      </Space>
    </Card>
  );
};
