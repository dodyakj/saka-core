import React, { useEffect, useState } from 'react';
import { Plus, Check, Truck, FileText, Trash2, Keyboard } from 'lucide-react';
import { apiFetch, formatIDR } from '../api';
import { Item, Partner, SalesOrderDto, Warehouse } from '../types';

interface Props {
  token: string;
  orders: SalesOrderDto[];
  partners: Partner[];
  items: Item[];
  warehouses: Warehouse[];
  onRefresh: () => Promise<void>;
  onMessage: (msg: string, isError?: boolean) => void;
}

const STATUS_BADGE: Record<string, string> = {
  DRAFT: 'bg-slate-100 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700',
  CONFIRMED: 'bg-amber-100 text-amber-800 border-amber-300',
  DELIVERED: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  POSTED: 'bg-emerald-100 text-emerald-800 border-emerald-300'
};

export const SalesView: React.FC<Props> = ({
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
  const [activeTab, setActiveTab] = useState<'lines' | 'delivery' | 'audit'>('lines');
  const [busy, setBusy] = useState(false);

  // Create form state (Keyboard-First Data Grid)
  const customers = partners.filter((p) => p.isCustomer);
  const [partnerId, setPartnerId] = useState(customers[0]?.id ?? '');
  const [warehouseId, setWarehouseId] = useState(warehouses[0]?.id ?? '');
  const [gridLines, setGridLines] = useState<{ itemId: string; qty: number; unitAmount: number }[]>([
    { itemId: items[0]?.id ?? '', qty: 1, unitAmount: items[0]?.salesPrice ?? 0 }
  ]);

  useEffect(() => {
    if (!selectedId && orders.length > 0) setSelectedId(orders[0].id);
  }, [orders, selectedId]);

  useEffect(() => {
    if (customers.length > 0 && !partnerId) setPartnerId(customers[0].id);
    if (warehouses.length > 0 && !warehouseId) setWarehouseId(warehouses[0].id);
  }, [customers, warehouses, partnerId, warehouseId]);

  // Keyboard-First shortcuts (Alt+N add row, Ctrl+S save) while creating
  useEffect(() => {
    if (!creating) return;
    const handler = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        addRow();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleCreateOrder();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  });

  const selected = orders.find((o) => o.id === selectedId) ?? orders[0] ?? null;

  const addRow = () => {
    const firstItem = items[0];
    setGridLines((prev) => [
      ...prev,
      { itemId: firstItem?.id ?? '', qty: 1, unitAmount: firstItem?.salesPrice ?? 0 }
    ]);
  };

  const handleCreateOrder = async () => {
    if (!partnerId || !warehouseId || gridLines.length === 0) {
      onMessage('Pilih pelanggan, gudang, dan minimal 1 baris item.', true);
      return;
    }
    setBusy(true);
    try {
      const created = await apiFetch<{ id: string }>('/api/sales/orders', token, {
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
      onMessage('Sales Order baru berhasil dibuat.');
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal membuat SO.', true);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = async (id: string) => {
    setBusy(true);
    try {
      await apiFetch(`/api/sales/orders/${id}/confirm`, token, { method: 'POST' });
      await onRefresh();
      onMessage('Sales Order dikonfirmasi & Surat Jalan (DRAFT) dibuat.');
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal konfirmasi SO.', true);
    } finally {
      setBusy(false);
    }
  };

  const handlePostDelivery = async (deliveryId: string) => {
    setBusy(true);
    try {
      const res = await apiFetch<{ message: string; journalNumber: string }>(
        `/api/sales/deliveries/${deliveryId}/post`,
        token,
        { method: 'POST' }
      );
      await onRefresh();
      onMessage(`${res.message} (${res.journalNumber})`);
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal posting surat jalan.', true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs text-slate-500">Home &gt; Penjualan &gt; Sales Orders &amp; Surat Jalan</div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">Modul Penjualan (SAKA Core — Gratis)</h2>
        </div>
        <button
          onClick={() => setCreating((v) => !v)}
          className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-2 shadow-xs"
        >
          <Plus className="w-4 h-4" />
          {creating ? 'Kembali ke Daftar' : 'Buat Sales Order'}
        </button>
      </div>

      {creating ? (
        <div className="bg-white dark:bg-[#262933] rounded-xl border border-slate-200 dark:border-slate-700/80 p-6 shadow-xs space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-700/80">
            <div>
              <h3 className="font-bold text-base text-slate-900 dark:text-slate-100">Sales Order Baru (Keyboard-First Grid)</h3>
              <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                <Keyboard className="w-3.5 h-3.5 text-blue-600" />
                Shortcut: <kbd className="px-1.5 py-0.5 bg-slate-100 rounded font-mono">Tab</kbd> pindah sel,{' '}
                <kbd className="px-1.5 py-0.5 bg-slate-100 rounded font-mono">Alt+N</kbd> tambah baris,{' '}
                <kbd className="px-1.5 py-0.5 bg-slate-100 rounded font-mono">Ctrl+S</kbd> simpan.
              </p>
            </div>
            <button
              onClick={handleCreateOrder}
              disabled={busy}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              {busy ? 'Menyimpan...' : 'Simpan SO (Ctrl+S)'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">Pelanggan</label>
              <select
                value={partnerId}
                onChange={(e) => setPartnerId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm dark:bg-[#1b1d24] dark:text-slate-100"
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">Gudang Pengirim</label>
              <select
                value={warehouseId}
                onChange={(e) => setWarehouseId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm dark:bg-[#1b1d24] dark:text-slate-100"
              >
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.code} — {w.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="border border-slate-200 dark:border-slate-700/80 rounded-lg overflow-hidden">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-[#1f222b] text-slate-600 dark:text-slate-400 uppercase font-semibold border-b border-slate-200 dark:border-slate-700/80">
                <tr>
                  <th className="px-3 py-2.5 text-left">Produk / SKU</th>
                  <th className="px-3 py-2.5 text-right w-28">Qty</th>
                  <th className="px-3 py-2.5 text-right w-44">Harga Satuan (IDR)</th>
                  <th className="px-3 py-2.5 text-right w-44">Subtotal</th>
                  <th className="px-3 py-2.5 w-12"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700/50">
                {gridLines.map((line, idx) => (
                  <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                    <td className="px-3 py-2">
                      <select
                        value={line.itemId}
                        onChange={(e) => {
                          const item = items.find((i) => i.id === e.target.value);
                          setGridLines((prev) =>
                            prev.map((r, i) =>
                              i === idx
                                ? { ...r, itemId: e.target.value, unitAmount: item?.salesPrice ?? 0 }
                                : r
                            )
                          );
                        }}
                        className="w-full px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-[#262933] text-xs"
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
                        className="w-full px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded text-right font-mono tabular-nums dark:bg-[#1b1d24] dark:text-slate-100"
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
                        className="w-full px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded text-right font-mono tabular-nums dark:bg-[#1b1d24] dark:text-slate-100"
                      />
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                      Rp {formatIDR(line.qty * line.unitAmount)}
                    </td>
                    <td className="px-3 py-2 text-center">
                      {gridLines.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setGridLines((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-red-500 hover:text-red-700"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <button
            type="button"
            onClick={addRow}
            className="px-3 py-1.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 text-xs text-slate-600 dark:text-slate-400 hover:text-blue-600 font-medium"
          >
            + Tambah Baris (Alt+N)
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Order List */}
          <div className="lg:col-span-4 bg-white dark:bg-[#262933] rounded-xl border border-slate-200 dark:border-slate-700/80 overflow-hidden shadow-xs">
            <div className="px-4 py-3 bg-slate-50 dark:bg-[#1f222b] border-b border-slate-200 dark:border-slate-700/80 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
              Daftar Sales Order ({orders.length})
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-700/50 max-h-[540px] overflow-y-auto">
              {orders.map((ord) => (
                <button
                  key={ord.id}
                  onClick={() => setSelectedId(ord.id)}
                  className={`w-full px-4 py-3 text-left transition ${
                    selected?.id === ord.id ? 'bg-blue-50/80 dark:bg-indigo-950/50 border-l-4 border-l-blue-600' : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">{ord.orderNumber}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                        STATUS_BADGE[ord.status] || STATUS_BADGE.DRAFT
                      }`}
                    >
                      {ord.status}
                    </span>
                  </div>
                  <div className="text-xs text-slate-700 dark:text-slate-300 font-medium mt-1">{ord.partnerName}</div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 mt-1">
                    <span>{ord.orderDate}</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                      Rp {formatIDR(ord.grandTotal)}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Right Document Detail (Architecture Wireframe Style) */}
          <div className="lg:col-span-8 bg-white dark:bg-[#262933] rounded-xl border border-slate-200 dark:border-slate-700/80 shadow-xs overflow-hidden">
            {selected ? (
              <div>
                <div className="p-5 border-b border-slate-200 dark:border-slate-700/80 flex flex-wrap items-center justify-between gap-3 bg-slate-50/50 dark:bg-[#1f222b]">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <h3 className="text-lg font-bold font-mono text-slate-900 dark:text-slate-100">#{selected.orderNumber}</h3>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                          STATUS_BADGE[selected.status] || STATUS_BADGE.DRAFT
                        }`}
                      >
                        Status: {selected.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      Pelanggan: <strong className="text-slate-800 dark:text-slate-200">{selected.partnerName}</strong> • Tanggal: {selected.orderDate}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {selected.status === 'DRAFT' && (
                      <button
                        disabled={busy}
                        onClick={() => handleConfirm(selected.id)}
                        className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold flex items-center gap-1.5"
                      >
                        <Check className="w-3.5 h-3.5" /> Konfirmasi SO
                      </button>
                    )}
                    {selected.deliveryOrder && selected.deliveryOrder.status === 'DRAFT' && (
                      <button
                        disabled={busy}
                        onClick={() => handlePostDelivery(selected.deliveryOrder!.id)}
                        className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5"
                      >
                        <Truck className="w-3.5 h-3.5" /> Post Surat Jalan &amp; Auto-Jurnal HPP
                      </button>
                    )}
                  </div>
                </div>

                {/* Tabs */}
                <div className="px-5 pt-3 border-b border-slate-200 dark:border-slate-700/80 flex gap-5 text-xs font-semibold">
                  <button
                    onClick={() => setActiveTab('lines')}
                    className={`pb-2.5 border-b-2 transition ${
                      activeTab === 'lines' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500'
                    }`}
                  >
                    Baris Penjualan
                  </button>
                  <button
                    onClick={() => setActiveTab('delivery')}
                    className={`pb-2.5 border-b-2 transition ${
                      activeTab === 'delivery' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500'
                    }`}
                  >
                    Surat Jalan &amp; Jurnal Terkait
                  </button>
                  <button
                    onClick={() => setActiveTab('audit')}
                    className={`pb-2.5 border-b-2 transition ${
                      activeTab === 'audit' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500'
                    }`}
                  >
                    Info Pajak &amp; Dokumen
                  </button>
                </div>

                <div className="p-5">
                  {activeTab === 'lines' && (
                    <>
                      <table className="w-full text-xs border border-slate-200 dark:border-slate-700/80 rounded-lg overflow-hidden">
                        <thead className="bg-slate-50 dark:bg-[#1f222b] text-slate-600 dark:text-slate-400 uppercase font-semibold border-b border-slate-200 dark:border-slate-700/80">
                          <tr>
                            <th className="px-3 py-2.5 text-left">SKU</th>
                            <th className="px-3 py-2.5 text-left">Nama Barang</th>
                            <th className="px-3 py-2.5 text-right">Qty</th>
                            <th className="px-3 py-2.5 text-right">Harga Satuan</th>
                            <th className="px-3 py-2.5 text-right">Subtotal</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-700/50">
                          {selected.lines.map((l) => (
                            <tr key={l.id}>
                              <td className="px-3 py-2.5 font-mono font-semibold text-blue-700">{l.sku}</td>
                              <td className="px-3 py-2.5 text-slate-800 dark:text-slate-200">{l.itemName}</td>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                {l.qty} {l.uom}
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                {formatIDR(l.unitPrice)}
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                                {formatIDR(l.subtotal)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>

                      <div className="mt-4 flex justify-end">
                        <div className="w-full max-w-xs space-y-1.5 text-xs bg-slate-50 dark:bg-[#1f222b] p-4 rounded-lg border border-slate-200 dark:border-slate-700/80">
                          <div className="flex justify-between text-slate-600 dark:text-slate-400">
                            <span>Subtotal</span>
                            <span className="font-mono tabular-nums">Rp {formatIDR(selected.subtotal)}</span>
                          </div>
                          <div className="flex justify-between text-slate-600 dark:text-slate-400">
                            <span>PPN (11%)</span>
                            <span className="font-mono tabular-nums">Rp {formatIDR(selected.taxAmount)}</span>
                          </div>
                          <div className="flex justify-between text-sm font-bold text-slate-900 dark:text-slate-100 pt-2 border-t border-slate-200 dark:border-slate-700/80">
                            <span>GRAND TOTAL</span>
                            <span className="font-mono tabular-nums text-blue-700">
                              Rp {formatIDR(selected.grandTotal)}
                            </span>
                          </div>
                        </div>
                      </div>
                    </>
                  )}

                  {activeTab === 'delivery' && (
                    <div className="space-y-3 text-xs">
                      {selected.deliveryOrder ? (
                        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#1f222b] flex items-center justify-between">
                          <div>
                            <div className="font-mono font-bold text-slate-900 dark:text-slate-100">
                              Surat Jalan: {selected.deliveryOrder.number}
                            </div>
                            <div className="text-slate-600 dark:text-slate-400 mt-1">
                              Status: <strong>{selected.deliveryOrder.status}</strong>
                              {selected.deliveryOrder.journalEntryId && (
                                <span className="ml-2 text-emerald-700 font-medium">
                                  • Auto-Jurnal HPP &amp; Faktur Penjualan Terbentuk
                                </span>
                              )}
                            </div>
                          </div>
                          <FileText className="w-5 h-5 text-slate-400" />
                        </div>
                      ) : (
                        <div className="text-slate-500">
                          Konfirmasi Sales Order terlebih dahulu untuk menerbitkan Surat Jalan.
                        </div>
                      )}
                    </div>
                  )}

                  {activeTab === 'audit' && (
                    <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#1f222b] border border-slate-200 dark:border-slate-700/80 text-xs space-y-1.5 text-slate-600 dark:text-slate-400">
                      <div>
                        <strong>Order ID (UUIDv7):</strong> <span className="font-mono">{selected.id}</span>
                      </div>
                      <div>
                        <strong>Mekanisme Transaksi:</strong> Posting Surat Jalan membungkus pengurangan{' '}
                        <code className="font-mono">StockBalance</code> (RowVersion), penulisan{' '}
                        <code className="font-mono">StockLedger</code>, dan pencatatan{' '}
                        <code className="font-mono">JournalEntry</code> (Debit HPP / Kredit Persediaan) dalam satu
                        database transaction atomik.
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="p-8 text-center text-sm text-slate-500">Belum ada Sales Order.</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
