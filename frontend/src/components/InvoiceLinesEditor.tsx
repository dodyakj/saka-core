import React from 'react';
import { Button, Input, InputNumber, Select, Tag } from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { formatIDR } from '../api';
import { Item } from '../types';
import { Many2OneField, Many2OneValue } from './Many2OneLink';

export interface EditLine {
  key: string;
  itemId?: string | null;
  description: string;
  qty: number;
  uom?: string | null;
  unitPrice: number;
}

export const lineTotal = (l: EditLine) => Math.round(l.qty * l.unitPrice * 100) / 100;
export const newLineKey = () => `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Invoice lines: editable grid for draft invoices, read-only table otherwise. */
export const InvoiceLinesEditor: React.FC<{
  lines: EditLine[];
  items: Item[];
  editable: boolean;
  vendor: boolean;
  taxRate: number;
  debug: boolean;
  onChange: (lines: EditLine[]) => void;
}> = ({ lines, items, editable, vendor, taxRate, debug, onChange }) => {
  const set = (key: string, patch: Partial<EditLine>) => onChange(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const pickProduct = (key: string, itemId?: string) => {
    const it = items.find((i) => i.id === itemId);
    set(key, it
      ? { itemId: it.id, description: `[${it.sku}] ${it.name}`, uom: it.uom, unitPrice: vendor ? it.standardCost : it.salesPrice }
      : { itemId: null });
  };
  const add = () => onChange([...lines, { key: newLineKey(), itemId: null, description: '', qty: 1, unitPrice: 0 }]);
  const th = 'font-semibold px-3 py-2';

  return (
    <div>
      <div className="text-[13px] font-semibold text-[#00A1FF] border-b-2 border-[#00A1FF] inline-block pb-1 mb-2">
        Invoice Lines{debug && <span className="ml-1 font-mono text-[10px]">(invoice_line_ids)</span>}
      </div>
      <div className="overflow-x-auto rounded-lg border border-[#E0E6EB] dark:border-slate-700">
        <table className="w-full text-[13px]">
          <thead className="bg-[#F6F9FC] dark:bg-slate-800/60 text-[#5A6A85] dark:text-slate-400">
            <tr>
              <th className={`${th} text-left w-[240px]`}>Product</th>
              <th className={`${th} text-left`}>Label</th>
              <th className={`${th} text-right w-[110px]`}>Quantity</th>
              <th className={`${th} text-right w-[160px]`}>Unit Price</th>
              <th className={`${th} text-right w-[90px]`}>Taxes</th>
              <th className={`${th} text-right w-[150px]`}>Amount</th>
              {editable && <th className="w-10" />}
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.key} className="border-t border-[#EEF2F6] dark:border-slate-700/60 align-middle">
                <td className="px-3 py-1.5">
                  {editable ? (
                    <Many2OneField model="product.product" id={l.itemId} label="Product">
                      <Select
                        showSearch
                        allowClear
                        optionFilterProp="label"
                        className="w-full"
                        placeholder="Pilih produk"
                        value={l.itemId || undefined}
                        onChange={(v) => pickProduct(l.key, v as string | undefined)}
                        options={items.map((it) => ({ value: it.id, label: `${it.sku} — ${it.name}` }))}
                      />
                    </Many2OneField>
                  ) : l.itemId ? (
                    <Many2OneValue model="product.product" id={l.itemId}>{items.find((i) => i.id === l.itemId)?.sku ?? 'Produk'}</Many2OneValue>
                  ) : (
                    <span className="text-[#5A6A85]">—</span>
                  )}
                </td>
                <td className="px-3 py-1.5">
                  {editable ? (
                    <Input variant="underlined" value={l.description} placeholder="Deskripsi" onChange={(e) => set(l.key, { description: e.target.value })} />
                  ) : (
                    l.description
                  )}
                </td>
                <td className="px-3 py-1.5 text-right font-mono">
                  {editable ? (
                    <InputNumber variant="underlined" className="w-full" min={0.0001} value={l.qty} onChange={(v) => set(l.key, { qty: Number(v ?? 0) })} />
                  ) : (
                    `${Number(l.qty).toLocaleString('id-ID')} ${l.uom ?? ''}`
                  )}
                </td>
                <td className="px-3 py-1.5 text-right font-mono">
                  {editable ? (
                    <InputNumber
                      variant="underlined"
                      className="w-full"
                      min={0}
                      value={l.unitPrice}
                      formatter={(v) => `${v ?? ''}`.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}
                      parser={(v) => Number((v ?? '').replace(/\./g, '').replace(/[^\d-]/g, '') || 0)}
                      onChange={(v) => set(l.key, { unitPrice: Number(v ?? 0) })}
                    />
                  ) : (
                    `Rp ${formatIDR(l.unitPrice)}`
                  )}
                </td>
                <td className="px-3 py-1.5 text-right">{taxRate ? <Tag className="m-0">PPN {taxRate}%</Tag> : '-'}</td>
                <td className="px-3 py-1.5 text-right font-mono font-semibold">Rp {formatIDR(lineTotal(l))}</td>
                {editable && (
                  <td className="px-1 text-center">
                    <Button type="text" size="small" danger icon={<DeleteOutlined />} aria-label="Hapus baris" onClick={() => onChange(lines.filter((x) => x.key !== l.key))} />
                  </td>
                )}
              </tr>
            ))}
            {lines.length === 0 && (
              <tr>
                <td colSpan={editable ? 7 : 6} className="px-3 py-4 text-center text-[#5A6A85] italic">
                  Belum ada baris — subtotal diisi manual.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {editable && (
        <Button type="link" icon={<PlusOutlined />} className="px-1 mt-1" onClick={add}>
          Add a line
        </Button>
      )}
    </div>
  );
};
