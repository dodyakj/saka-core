import { openRecord } from '../openRecord';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Checkbox, Spin, Tabs, Tooltip } from 'antd';
import { CheckCircleOutlined, QuestionCircleOutlined, SyncOutlined } from '@ant-design/icons';
import { FieldDef, Fields, orm, OrmRecord } from '../orm';
import { FieldWidget } from './technical/GenericForm';
import { DebugLevel } from '../types';
import { SakaFieldLabel } from './SakaFormKit';

const MODEL = 'product.product';

/** Tab layout: each tab has two columns of groups; each group is a titled list of fields. */
const LAYOUT: { key: string; label: string; groups: { title: string; fields: string[] }[][] }[] = [
  {
    key: 'general',
    label: 'General Information',
    groups: [
      [{ title: 'Product', fields: ['item_type', 'category_id', 'barcode'] }],
      [{ title: 'Taxes', fields: ['tax_id', 'supplier_tax_id'] }]
    ]
  },
  {
    key: 'sales',
    label: 'Sales',
    groups: [
      [{ title: 'Invoicing', fields: ['invoice_policy'] }],
      [{ title: 'Sales Description', fields: ['description_sale'] }]
    ]
  },
  {
    key: 'purchase',
    label: 'Purchase',
    groups: [
      [{ title: 'Vendor', fields: ['seller_id', 'vendor_lead_time', 'min_purchase_qty'] }],
      [{ title: 'Vendor Bills', fields: ['purchase_method'] }, { title: 'Purchase Description', fields: ['description_purchase'] }]
    ]
  },
  {
    key: 'inventory',
    label: 'Inventory',
    groups: [
      [
        { title: 'Logistics', fields: ['weight', 'volume', 'sale_delay'] },
        { title: 'Traceability', fields: ['tracking'] }
      ],
      [
        { title: 'Reordering', fields: ['reorder_min', 'reorder_max'] },
        { title: 'Operation Notes', fields: ['description_picking_in', 'description_picking_out'] }
      ]
    ]
  },
  {
    key: 'accounting',
    label: 'Accounting',
    groups: [
      [{ title: 'Receivables', fields: ['income_account_id'] }, { title: 'Payables', fields: ['expense_account_id'] }],
      [{ title: 'Stock Valuation', fields: ['costing_method', 'inventory_account_id', 'cogs_account_id'] }]
    ]
  },
  {
    key: 'notes',
    label: 'Internal Notes',
    groups: [[{ title: '', fields: ['description'] }]]
  }
];

const toApi = (def: FieldDef, v: unknown) => (def.type === 'many2one' ? (Array.isArray(v) ? v[0] : false) : v);

/**
 * Detail tabs of a product (General / Sales / Purchase / Inventory / Accounting / Notes),
 * read and written through the ORM with autosave.
 */
export const ProductTabs: React.FC<{
  token: string;
  productId: string;
  readonly?: boolean;
  debugLevel: DebugLevel;
  onMessage: (m: string, e?: boolean) => void;
}> = ({ token, productId, readonly, debugLevel, onMessage }) => {
  const [fields, setFields] = useState<Fields | null>(null);
  const [rec, setRec] = useState<OrmRecord | null>(null);
  const [pending, setPending] = useState<Record<string, unknown>>({});
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const timer = useRef<number | null>(null);

  useEffect(() => {
    let alive = true;
    setRec(null);
    setPending({});
    setStatus('idle');
    Promise.all([orm(token).fieldsGet(MODEL), orm(token).read(MODEL, productId)])
      .then(([f, r]) => alive && (setFields(f), setRec(r)))
      .catch((e) => onMessage(e instanceof Error ? e.message : 'Gagal memuat detail produk.', true));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, productId]);

  const flush = useCallback(
    async (vals: Record<string, unknown>) => {
      if (!fields || Object.keys(vals).length === 0) return;
      setStatus('saving');
      try {
        await orm(token).write(MODEL, [productId], Object.fromEntries(Object.entries(vals).map(([n, v]) => [n, toApi(fields[n], v)])));
        setPending((p) => {
          const next = { ...p };
          for (const k of Object.keys(vals)) if (next[k] === vals[k]) delete next[k];
          return next;
        });
        setStatus('saved');
      } catch (e) {
        setStatus('error');
        onMessage(e instanceof Error ? e.message : 'Gagal menyimpan.', true);
      }
    },
    [fields, productId, token, onMessage]
  );

  useEffect(() => {
    if (Object.keys(pending).length === 0) return;
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(pending), 700);
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [pending, flush]);

  if (!fields || !rec) return <div className="py-8 text-center"><Spin /></div>;

  const value = (n: string) => (n in pending ? pending[n] : rec[n]);
  const set = (n: string, v: unknown) => {
    setRec((r) => (r ? { ...r, [n]: v } : r));
    setPending((p) => ({ ...p, [n]: v }));
  };

  const field = (n: string) => {
    const def = fields[n];
    if (!def) return null;
    const wide = def.type === 'text';
    return (
      <div key={n} className={wide ? 'space-y-1 py-1.5' : 'grid grid-cols-[170px_1fr] items-center gap-3 py-1.5'}>
        {debugLevel !== 'off' ? (
          <label>
            <SakaFieldLabel label={def.string} model="product.product" field={n} type={def.type} relation={def.relation ?? undefined}
              required={def.required} readonly={!!readonly || def.readonly} help={def.help ?? undefined} debugLevel={debugLevel} />
          </label>
        ) : (
          <label className="text-[13px] font-semibold text-[#2A3547] dark:text-slate-200 flex items-center gap-1">
            {def.string}
            {def.help && (
              <Tooltip title={def.help}>
                <QuestionCircleOutlined className="text-[10px] text-amber-500" />
              </Tooltip>
            )}
          </label>
        )}
        <FieldWidget token={token} name={n} def={def} value={value(n)} readonly={!!readonly || def.readonly} onChange={(v) => set(n, v)} onOpenRelated={openRecord} />
      </div>
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-5">
          {(['sale_ok', 'purchase_ok'] as const).map((n) => (
            <Checkbox key={n} disabled={readonly} checked={!!value(n)} onChange={(e) => set(n, e.target.checked)}>
              <span className="text-[13px] font-medium">{fields[n]?.string}</span>
            </Checkbox>
          ))}
        </div>
        <span className="text-[11px] font-mono">
          {status === 'saving' && <span className="text-[#00A1FF]"><SyncOutlined spin /> Saving…</span>}
          {status === 'saved' && <span className="text-emerald-600"><CheckCircleOutlined /> Saved</span>}
        </span>
      </div>
      {status === 'error' && <Alert type="error" showIcon message="Perubahan terakhir belum tersimpan — perbaiki isian lalu ubah lagi." />}
      <Tabs
        items={LAYOUT.filter((t) => (t.key === 'sales' ? value('sale_ok') : t.key === 'purchase' ? value('purchase_ok') : true)).map((t) => ({
          key: t.key,
          label: t.label,
          children: (
            <div className={`grid grid-cols-1 ${t.groups.length > 1 ? 'md:grid-cols-2' : ''} gap-x-10 gap-y-4 pt-1`}>
              {t.groups.map((col, ci) => (
                <div key={ci} className="space-y-4">
                  {col.map((g) => (
                    <div key={g.title || ci}>
                      {g.title && (
                        <div className="text-[11px] font-bold uppercase tracking-wider text-[#714B67] dark:text-[#d8b4cf] border-b border-[#E0E6EB] dark:border-slate-700 pb-1 mb-1">
                          {g.title}
                        </div>
                      )}
                      {g.fields.map(field)}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )
        }))}
      />
    </div>
  );
};
