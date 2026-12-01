import React, { useEffect, useState } from 'react';
import { Plus, Check, PackageCheck, SplitSquareHorizontal, Trash2, FileScan } from 'lucide-react';
import { apiFetch, formatIDR } from '../api';
import { Item, Partner, PurchaseOrderDto, Warehouse } from '../types';

interface Props {
  token: string;
  orders: PurchaseOrderDto[];
  partners: Partner[];
  items: Item[];
  warehouses: Warehouse[];
  onRefresh: () => Promise<void>;
  onMessage: (msg: string, isError?: boolean) => void;
}

export const PurchaseView: React.FC<Props> = ({
  token,
  orders,
  partners,
  items,
  warehouses,
  onRefresh,
  onMessage
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(orders[0]?.id ?? null);
  const [creating, setCreating] = useState(false);
  const [splitView, setSplitView] = useState(false);
  const [busy, setBusy] = useState(false);

  const suppliers = partners.filter((p) => p.isSupplier);
  const [partnerId, setPartnerId] = useState(suppliers[0]?.id ?? '');
  const [warehouseId, setWarehouseId] = useState(warehouses[0]?.id ?? '');
  const [gridLines, setGridLines] = useState<{ itemId: string; qty: number; unitAmount: number }[]>([
    { itemId: items[0]?.id ?? '', qty: 5, unitAmount: items[0]?.standardCost ?? 0 }
  ]);

  useEffect(() => {
    if (!selectedId && orders.length > 0) setSelectedId(orders[0].id);
  }, [orders, selectedId]);

  useEffect(() => {
    if (suppliers.length > 0 && !partnerId) setPartnerId(suppliers[0].id);
    if (warehouses.length > 0 && !warehouseId) setWarehouseId(warehouses[0].id);
  }, [suppliers, warehouses, partnerId, warehouseId]);

  const selected = orders.find((o) => o.id === selectedId) ?? orders[0] ?? null;

  const handleCreatePo = async () => {
    if (!partnerId || !warehouseId || gridLines.length === 0) return;
    setBusy(true);
    try {
      const created = await apiFetch<{ id: string }>('/api/purchase/orders', token, {
        method: 'POST',
        body: JSON.stringify({
          partnerId,
          warehouseId,
          orderDate: new Date().toISOString().slice(0, 10),
          lines: gridLines
        })
      });
      await onRefresh();
      setCreating(false);
      setSelectedId(created.id);
      onMessage('Purchase Order berhasil dibuat.');
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal membuat PO.', true);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmPo = async (id: string) => {
    setBusy(true);
    try {
      await apiFetch(`/api/purchase/orders/${id}/confirm`, token, { method: 'POST' });
      await onRefresh();
      onMessage('PO dikonfirmasi & Goods Receipt (DRAFT) dibuat.');
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal konfirmasi PO.', true);
    } finally {
      setBusy(false);
    }
  };

  const handlePostReceipt = async (receiptId: string) => {
    setBusy(true);
    try {
      const res = await apiFetch<{ message: string; journalNumber: string }>(
        `/api/purchase/receipts/${receiptId}/post`,
        token,
        { method: 'POST' }
      );
      await onRefresh();
      onMessage(`${res.message} (${res.journalNumber})`);
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal posting penerimaan barang.', true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs text-slate-500">Home &gt; Pembelian &gt; Purchase Orders &amp; Goods Receipt</div>
          <h2 className="text-xl font-bold text-slate-900">Modul Pembelian (SAKA Core — Gratis)</h2>
        </div>
        <div className="flex items-center gap-2">
          {!creating && selected && (
            <button
              onClick={() => setSplitView((v) => !v)}
              className={`px-3.5 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 ${
                splitView
                  ? 'bg-amber-50 border-amber-400 text-amber-800'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <SplitSquareHorizontal className="w-4 h-4" />
              {splitView ? 'Tutup Smart Split-View' : 'Smart Split-View'}
            </button>
          )}
          <button
            onClick={() => setCreating((v) => !v)}
            className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            {creating ? 'Kembali ke Daftar' : 'Buat Purchase Order'}
          </button>
        </div>
      </div>

      {creating ? (
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
            <h3 className="font-bold text-base text-slate-900">Purchase Order Baru</h3>
            <button
              onClick={handleCreatePo}
              disabled={busy}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              {busy ? 'Menyimpan...' : 'Simpan PO'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Supplier</label>
              <select
                value={partnerId}
                onChange={(e) => setPartnerId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              >
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} — {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Gudang Tujuan</label>
              <select
                value={warehouseId}
                onChange={(e) => setWarehouseId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              >
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.code} — {w.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <table className="w-full text-xs border border-slate-200 rounded-lg overflow-hidden">
            <thead className="bg-slate-50 text-slate-600 uppercase font-semibold border-b border-slate-200">
              <tr>
                <th className="px-3 py-2.5 text-left">Produk / SKU</th>
                <th className="px-3 py-2.5 text-right w-28">Qty</th>
                <th className="px-3 py-2.5 text-right w-44">Harga Beli (IDR)</th>
                <th className="px-3 py-2.5 text-right w-44">Subtotal</th>
                <th className="px-3 py-2.5 w-10"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {gridLines.map((line, idx) => (
                <tr key={idx}>
                  <td className="px-3 py-2">
                    <select
                      value={line.itemId}
                      onChange={(e) => {
                        const item = items.find((i) => i.id === e.target.value);
                        setGridLines((prev) =>
                          prev.map((r, i) =>
                            i === idx
                              ? { ...r, itemId: e.target.value, unitAmount: item?.standardCost ?? 0 }
                              : r
                          )
                        );
                      }}
                      className="w-full px-2 py-1.5 border border-slate-300 rounded"
                    >
                      {items.map((it) => (
                        <option key={it.id} value={it.id}>
                          {it.sku} — {it.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-3 py-2">
                    <input
                      type="number"
                      min={1}
                      value={line.qty}
                      onChange={(e) =>
                        setGridLines((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, qty: Number(e.target.value) || 0 } : r))
                        )
                      }
                      className="w-full px-2 py-1.5 border border-slate-300 rounded text-right font-mono tabular-nums"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <input
                      type="number"
                      min={0}
                      value={line.unitAmount}
                      onChange={(e) =>
                        setGridLines((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, unitAmount: Number(e.target.value) || 0 } : r
                          )
                        )
                      }
                      className="w-full px-2 py-1.5 border border-slate-300 rounded text-right font-mono tabular-nums"
                    />
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold">
                    Rp {formatIDR(line.qty * line.unitAmount)}
                  </td>
                  <td className="px-3 py-2 text-center">
                    {gridLines.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setGridLines((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-red-500"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <button
            type="button"
            onClick={() =>
              setGridLines((prev) => [
                ...prev,
                { itemId: items[0]?.id ?? '', qty: 5, unitAmount: items[0]?.standardCost ?? 0 }
              ])
            }
            className="px-3 py-1.5 rounded-lg border border-dashed border-slate-300 text-xs text-slate-600 font-medium"
          >
            + Tambah Baris Item
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {!splitView && (
            <div className="lg:col-span-4 bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs font-bold uppercase tracking-wider text-slate-600">
                Daftar Purchase Order ({orders.length})
              </div>
              <div className="divide-y divide-slate-100">
                {orders.map((ord) => (
                  <button
                    key={ord.id}
                    onClick={() => setSelectedId(ord.id)}
                    className={`w-full px-4 py-3 text-left ${
                      selected?.id === ord.id ? 'bg-blue-50/80 border-l-4 border-l-blue-600' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-bold text-slate-900">{ord.orderNumber}</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-700">
                        {ord.status}
                      </span>
                    </div>
                    <div className="text-xs text-slate-700 mt-1">{ord.partnerName}</div>
                    <div className="text-right font-mono tabular-nums text-xs font-semibold text-slate-900 mt-1">
                      Rp {formatIDR(ord.grandTotal)}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {splitView && selected && (
            <div className="lg:col-span-5 bg-slate-800 text-slate-100 rounded-xl border border-slate-700 p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between border-b border-slate-700 pb-3 mb-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-400">
                    <FileScan className="w-4 h-4" />
                    Smart Split-View: Scan Faktur / Penawaran Supplier
                  </div>
                  <span className="text-[10px] font-mono bg-slate-700 px-2 py-0.5 rounded">PDF PREVIEW</span>
                </div>
                <div className="bg-white text-slate-900 rounded-lg p-5 font-mono text-[11px] space-y-3 shadow-inner">
                  <div className="flex justify-between border-b pb-2">
                    <div>
                      <div className="font-bold text-sm">{selected.partnerName}</div>
                      <div className="text-slate-500">Proforma Vendor Bill</div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold">REF: {selected.orderNumber}</div>
                      <div>{selected.orderDate}</div>
                    </div>
                  </div>
                  {selected.lines.map((l) => (
                    <div key={l.id} className="flex justify-between">
                      <span>
                        {l.sku} ({l.qty} {l.uom})
                      </span>
                      <span className="tabular-nums">Rp {formatIDR(l.subtotal)}</span>
                    </div>
                  ))}
                  <div className="border-t pt-2 flex justify-between font-bold">
                    <span>TOTAL + PPN 11%</span>
                    <span className="tabular-nums">Rp {formatIDR(selected.grandTotal)}</span>
                  </div>
                </div>
              </div>
              <p className="text-[11px] text-slate-400 mt-4">
                Bandingkan dokumen supplier di panel kiri dengan form penerimaan SAKA ERP di panel kanan tanpa
                berpindah tab.
              </p>
            </div>
          )}

          <div className={`${splitView ? 'lg:col-span-7' : 'lg:col-span-8'} bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden`}>
            {selected ? (
              <div>
                <div className="p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/50">
                  <div>
                    <h3 className="text-lg font-bold font-mono text-slate-900">#{selected.orderNumber}</h3>
                    <p className="text-xs text-slate-500 mt-1">
                      Supplier: <strong className="text-slate-800">{selected.partnerName}</strong> • Status:{' '}
                      <strong>{selected.status}</strong>
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {selected.status === 'DRAFT' && (
                      <button
                        disabled={busy}
                        onClick={() => handleConfirmPo(selected.id)}
                        className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold flex items-center gap-1.5"
                      >
                        <Check className="w-3.5 h-3.5" /> Konfirmasi PO
                      </button>
                    )}
                    {selected.goodsReceipt && selected.goodsReceipt.status === 'DRAFT' && (
                      <button
                        disabled={busy}
                        onClick={() => handlePostReceipt(selected.goodsReceipt!.id)}
                        className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5"
                      >
                        <PackageCheck className="w-3.5 h-3.5" /> Post Penerimaan Barang ({selected.goodsReceipt.number})
                      </button>
                    )}
                  </div>
                </div>

                <div className="p-5">
                  <table className="w-full text-xs border border-slate-200 rounded-lg overflow-hidden">
                    <thead className="bg-slate-50 text-slate-600 uppercase font-semibold border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2.5 text-left">SKU</th>
                        <th className="px-3 py-2.5 text-left">Nama Barang</th>
                        <th className="px-3 py-2.5 text-right">Qty</th>
                        <th className="px-3 py-2.5 text-right">Harga Beli</th>
                        <th className="px-3 py-2.5 text-right">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selected.lines.map((l) => (
                        <tr key={l.id}>
                          <td className="px-3 py-2.5 font-mono font-semibold text-blue-700">{l.sku}</td>
                          <td className="px-3 py-2.5">{l.itemName}</td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            {l.qty} {l.uom}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            {formatIDR(l.unitCost)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold">
                            {formatIDR(l.subtotal)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  <div className="mt-4 flex justify-end">
                    <div className="w-full max-w-xs space-y-1.5 text-xs bg-slate-50 p-4 rounded-lg border border-slate-200">
                      <div className="flex justify-between text-slate-600">
                        <span>Subtotal</span>
                        <span className="font-mono tabular-nums">Rp {formatIDR(selected.subtotal)}</span>
                      </div>
                      <div className="flex justify-between text-slate-600">
                        <span>PPN Masukan (11%)</span>
                        <span className="font-mono tabular-nums">Rp {formatIDR(selected.taxAmount)}</span>
                      </div>
                      <div className="flex justify-between text-sm font-bold text-slate-900 pt-2 border-t border-slate-200">
                        <span>GRAND TOTAL</span>
                        <span className="font-mono tabular-nums text-blue-700">Rp {formatIDR(selected.grandTotal)}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-8 text-center text-sm text-slate-500">Belum ada Purchase Order.</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
