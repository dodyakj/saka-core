import React, { useEffect, useState } from 'react';
import { Search, ArrowRight, Crown } from 'lucide-react';
import { StockBalanceRow } from '../types';

export interface CommandAction {
  id: string;
  label: string;
  category: string;
  badge?: string;
  onSelect: () => void;
}

interface Props {
  open: boolean;
  onClose: () => void;
  actions: CommandAction[];
  stocks: StockBalanceRow[];
  onNavigateInventory: () => void;
}

export const CommandPalette: React.FC<Props> = ({
  open,
  onClose,
  actions,
  stocks,
  onNavigateInventory
}) => {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  // menus (id menu-…) only appear when searching; every word must match the label or the menu path
  const words = q.split(/\s+/).filter(Boolean);
  const filteredActions = actions
    .filter((a) => (a.id.startsWith('menu-') ? words.length > 0 : true))
    .filter((a) => words.every((w) => `${a.label} ${a.category}`.toLowerCase().includes(w)))
    .slice(0, 60);
  const filteredStocks = stocks
    .filter((s) => s.sku.toLowerCase().includes(q) || s.itemName.toLowerCase().includes(q))
    .slice(0, 4);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-start justify-center pt-24 px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white dark:bg-[#262933] rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700/80 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-700/80">
          <Search className="w-4 h-4 text-slate-400" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ketik perintah (mis. 'Buat PO', 'Sales', 'SKU-001', 'Security')..."
            className="w-full bg-transparent text-sm text-slate-800 dark:text-slate-100 focus:outline-none"
          />
          <kbd className="px-2 py-0.5 text-[10px] font-mono bg-slate-100 text-slate-500 rounded border border-slate-200 dark:border-slate-700/80">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-700/50">
          {filteredActions.map((act) => (
            <button
              key={act.id}
              onClick={() => {
                act.onSelect();
                onClose();
              }}
              className="w-full px-4 py-2.5 flex items-center justify-between hover:bg-blue-50 dark:hover:bg-slate-800 text-left transition"
            >
              <div>
                <div className="text-sm font-medium text-slate-800 dark:text-slate-200 flex items-center gap-2">
                  {act.label}
                  {act.badge === 'PRIME' && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold bg-amber-100 text-amber-800 rounded">
                      <Crown className="w-3 h-3" /> PRIME
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-500">{act.category}</div>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-400" />
            </button>
          ))}

          {filteredStocks.length > 0 && (
            <div className="bg-slate-50/70 dark:bg-[#1f222b]">
              <div className="px-4 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Cek Stok SKU Cepat
              </div>
              {filteredStocks.map((s) => (
                <button
                  key={s.id}
                  onClick={() => {
                    onNavigateInventory();
                    onClose();
                  }}
                  className="w-full px-4 py-2 flex items-center justify-between hover:bg-blue-50 dark:hover:bg-slate-800 text-left text-xs"
                >
                  <div>
                    <span className="font-mono font-semibold text-blue-700 mr-2">{s.sku}</span>
                    <span className="text-slate-700 dark:text-slate-300">{s.itemName}</span>
                  </div>
                  <span className="font-mono tabular-nums font-semibold text-emerald-700">
                    {s.qtyOnHand} {s.uom}
                  </span>
                </button>
              ))}
            </div>
          )}

          {filteredActions.length === 0 && filteredStocks.length === 0 && (
            <div className="px-4 py-6 text-center text-xs text-slate-500">
              Tidak ada perintah atau SKU yang cocok dengan "{query}".
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
