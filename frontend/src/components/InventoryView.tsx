import React, { useState } from 'react';
import { Boxes, History, Plus } from 'lucide-react';
import { apiFetch, formatIDR } from '../api';
import { StockBalanceRow, StockLedgerRow } from '../types';

interface Props {
  token: string;
  balances: StockBalanceRow[];
  ledgers: StockLedgerRow[];
  onRefresh: () => Promise<void>;
  onMessage: (msg: string, isError?: boolean) => void;
}

export const InventoryView: React.FC<Props> = ({
  token,
  balances,
  ledgers,
  onRefresh,
  onMessage
}) => {
  const [tab, setTab] = useState<'balances' | 'ledgers' | 'new-item'>('balances');
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [standardCost, setStandardCost] = useState(0);
  const [salesPrice, setSalesPrice] = useState(0);

  const handleCreateItem = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/inventory/items', token, {
        method: 'POST',
        body: JSON.stringify({ sku, name, itemType: 'STORABLE', uom: 'PCS', standardCost, salesPrice })
      });
      setSku('');
      setName('');
      await onRefresh();
      setTab('balances');
      onMessage('Item SKU baru berhasil ditambahkan ke seluruh gudang.');
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal menambah SKU.', true);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs text-slate-500">Home &gt; Rantai Pasok &gt; Inventaris &amp; Multi-Gudang</div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">Inventaris &amp; Stock Ledger (SAKA Core)</h2>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setTab('balances')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 border ${
              tab === 'balances' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white dark:bg-[#262933] text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
            }`}
          >
            <Boxes className="w-4 h-4" /> Saldo Real-Time
          </button>
          <button
            onClick={() => setTab('ledgers')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 border ${
              tab === 'ledgers' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white dark:bg-[#262933] text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
            }`}
          >
            <History className="w-4 h-4" /> Immutable Stock Ledger
          </button>
          <button
            onClick={() => setTab('new-item')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 border ${
              tab === 'new-item' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white dark:bg-[#262933] text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
            }`}
          >
            <Plus className="w-4 h-4" /> SKU Baru
          </button>
        </div>
      </div>

      {tab === 'balances' && (
        <div className="bg-white dark:bg-[#262933] rounded-xl border border-slate-200 dark:border-slate-700/80 overflow-hidden shadow-xs">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-[#1f222b] text-slate-600 dark:text-slate-400 uppercase font-semibold border-b border-slate-200 dark:border-slate-700/80">
              <tr>
                <th className="px-4 py-3 text-left">SKU</th>
                <th className="px-4 py-3 text-left">Nama Barang</th>
                <th className="px-4 py-3 text-left">Gudang</th>
                <th className="px-4 py-3 text-right">Qty On Hand</th>
                <th className="px-4 py-3 text-right">Average Cost</th>
                <th className="px-4 py-3 text-right">Nilai Persediaan</th>
                <th className="px-4 py-3 text-center">RowVersion</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700/50">
              {balances.map((b) => (
                <tr key={b.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                  <td className="px-4 py-3 font-mono font-bold text-blue-700">{b.sku}</td>
                  <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">{b.itemName}</td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{b.warehouseName}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-emerald-700">
                    {b.qtyOnHand} {b.uom}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">Rp {formatIDR(b.averageCost)}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">
                    Rp {formatIDR(b.stockValue)}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span className="px-2 py-0.5 rounded bg-slate-100 font-mono text-[10px] text-slate-600 dark:text-slate-400">
                      v{b.rowVersion}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'ledgers' && (
        <div className="bg-white dark:bg-[#262933] rounded-xl border border-slate-200 dark:border-slate-700/80 overflow-hidden shadow-xs">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-[#1f222b] text-slate-600 dark:text-slate-400 uppercase font-semibold border-b border-slate-200 dark:border-slate-700/80">
              <tr>
                <th className="px-4 py-3 text-left">Referensi</th>
                <th className="px-4 py-3 text-left">Tipe</th>
                <th className="px-4 py-3 text-left">SKU &amp; Item</th>
                <th className="px-4 py-3 text-right">Masuk</th>
                <th className="px-4 py-3 text-right">Keluar</th>
                <th className="px-4 py-3 text-right">Unit Cost</th>
                <th className="px-4 py-3 text-right">Saldo Akhir</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700/50">
              {ledgers.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                  <td className="px-4 py-2.5 font-mono font-semibold text-slate-800 dark:text-slate-200">{l.referenceNo}</td>
                  <td className="px-4 py-2.5">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-700 dark:text-slate-300">
                      {l.referenceType}
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="font-mono text-blue-700 mr-1.5">{l.sku}</span>
                    {l.itemName}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-700">
                    {l.qtyIn > 0 ? `+${l.qtyIn}` : '-'}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-red-600">
                    {l.qtyOut > 0 ? `-${l.qtyOut}` : '-'}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">Rp {formatIDR(l.unitCost)}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold">{l.balanceQty}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'new-item' && (
        <form onSubmit={handleCreateItem} className="bg-white dark:bg-[#262933] rounded-xl border border-slate-200 dark:border-slate-700/80 p-6 max-w-lg space-y-4">
          <h3 className="font-bold text-base text-slate-900 dark:text-slate-100">Tambah Produk / SKU Baru</h3>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">Kode SKU</label>
            <input
              required
              placeholder="SKU-099"
              value={sku}
              onChange={(e) => setSku(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">Nama Barang</label>
            <input
              required
              placeholder="Switch Managed 24-Port"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm dark:bg-[#1b1d24] dark:text-slate-100"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">Harga Beli Standar</label>
              <input
                type="number"
                value={standardCost}
                onChange={(e) => setStandardCost(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">Harga Jual Standar</label>
              <input
                type="number"
                value={salesPrice}
                onChange={(e) => setSalesPrice(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-mono tabular-nums"
              />
            </div>
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold"
          >
            Simpan Item
          </button>
        </form>
      )}
    </div>
  );
};
