import React, { useState } from 'react';
import { Input, Tag } from 'antd';
import {
  ShoppingBag,
  ShoppingCart,
  Boxes,
  BookOpen,
  Users,
  Store,
  Settings,
  Calculator,
  FolderKanban,
  UserCheck,
  Factory,
  Layers,
  Wand2,
  BarChart3,
  Landmark,
  LifeBuoy,
  Truck,
  Crown,
  Search,
  Bot,
  TrendingUp,
  Receipt
} from 'lucide-react';
import { DebugLevel, ErpAppDescriptor } from '../types';
import { formatIDR } from '../api';

interface Props {
  userName: string;
  companyName: string;
  edition: 'CORE' | 'PRIME';
  apps: ErpAppDescriptor[];
  salesTotal: number;
  salesCount: number;
  toInvoiceCount: number;
  inventoryValue: number;
  unpaidInvoicesAmount: number;
  debugLevel: DebugLevel;
  onSelectApp: (app: ErpAppDescriptor) => void;
  onQuickOpenAiFinance: () => void;
  onQuickOpenSales: () => void;
  onQuickOpenInventory: () => void;
  onQuickOpenInvoicing: () => void;
  onOpenAppsStore: () => void;
  onOpenDocs?: () => void;
}

const APP_STYLES: Record<string, { icon: React.ReactNode; bg: string }> = {
  sales: { icon: <ShoppingBag className="w-6 h-6 text-white" />, bg: 'from-[#FF6692] to-rose-500' },
  purchase: { icon: <ShoppingCart className="w-6 h-6 text-white" />, bg: 'from-[#00A1FF] to-cyan-500' },
  inventory: { icon: <Boxes className="w-6 h-6 text-white" />, bg: 'from-[#FFB900] to-orange-500' },
  invoicing: { icon: <BookOpen className="w-6 h-6 text-white" />, bg: 'from-[#00CEB6] to-teal-500' },
  accounting: { icon: <BookOpen className="w-6 h-6 text-white" />, bg: 'from-[#714B67] to-[#8965E5]' },
  crm: { icon: <Users className="w-6 h-6 text-white" />, bg: 'from-emerald-500 to-teal-600' },
  'ai-chat': { icon: <Bot className="w-6 h-6 text-white" />, bg: 'from-[#00A1FF] to-[#8965E5]' },
  'pos-basic': { icon: <Calculator className="w-6 h-6 text-white" />, bg: 'from-[#8965E5] to-indigo-600' },
  project: { icon: <FolderKanban className="w-6 h-6 text-white" />, bg: 'from-sky-500 to-blue-600' },
  employees: { icon: <UserCheck className="w-6 h-6 text-white" />, bg: 'from-teal-500 to-emerald-600' },
  'saka.addon.courier-id': { icon: <Truck className="w-6 h-6 text-white" />, bg: 'from-orange-500 to-rose-500' },
  addons: { icon: <Store className="w-6 h-6 text-white" />, bg: 'from-indigo-500 to-blue-600' },
  settings: { icon: <Settings className="w-6 h-6 text-white" />, bg: 'from-slate-600 to-slate-800' },
  mrp: { icon: <Factory className="w-6 h-6 text-white" />, bg: 'from-amber-500 to-yellow-600' },
  consolidation: { icon: <Layers className="w-6 h-6 text-white" />, bg: 'from-fuchsia-600 to-purple-700' },
  studio: { icon: <Wand2 className="w-6 h-6 text-white" />, bg: 'from-rose-500 to-pink-600' },
  insight: { icon: <BarChart3 className="w-6 h-6 text-white" />, bg: 'from-blue-600 to-indigo-700' },
  'indonesia-pack': { icon: <Landmark className="w-6 h-6 text-white" />, bg: 'from-emerald-600 to-teal-700' },
  'helpdesk-sign': { icon: <LifeBuoy className="w-6 h-6 text-white" />, bg: 'from-indigo-600 to-violet-700' }
};

export const AppLauncherView: React.FC<Props> = ({
  userName,
  companyName,
  edition,
  apps,
  salesTotal,
  salesCount,
  toInvoiceCount,
  inventoryValue,
  unpaidInvoicesAmount,
  debugLevel,
  onSelectApp,
  onQuickOpenAiFinance,
  onQuickOpenSales,
  onQuickOpenInventory,
  onQuickOpenInvoicing,
  onOpenAppsStore,
  onOpenDocs
}) => {
  const [query, setQuery] = useState('');
  const installedApps = apps.filter(
    (a) =>
      a.isInstalled &&
      (!query.trim() ||
        a.name.toLowerCase().includes(query.toLowerCase()) ||
        a.id.toLowerCase().includes(query.toLowerCase()))
  );

  return (
    <div className="space-y-6">
      {/* MaterialM Welcome Hero + 3 Pastel Executive KPI Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 rounded-xl bg-gradient-to-r from-[#00A1FF] to-[#267DFF] text-white p-6 shadow-materialm flex flex-col justify-between relative overflow-hidden">
          <div className="absolute -right-8 -top-8 w-44 h-44 rounded-full bg-white/10 pointer-events-none" />
          <div className="relative z-10 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-white/90">
              <span>{companyName}</span>
              <span className="px-2 py-0.5 rounded-full bg-white/20 font-mono text-[10px] font-bold">
                {edition}
              </span>
            </div>
            <h2 className="text-2xl font-bold tracking-tight text-white m-0">
              Welcome, {userName}
            </h2>
            <p className="text-xs text-white/85 m-0">
              Kelola Penjualan, Pembelian, Gudang, Invoicing &amp; Laporan Keuangan berbasis AI dalam satu workspace Odoo-friendly.
            </p>
          </div>

          <div className="relative z-10 mt-5 flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center divide-x divide-white/25 rounded-full bg-slate-900/15 px-4 py-2 text-xs backdrop-blur-xs">
              <div className="pr-4">
                <div className="font-bold text-sm font-mono tabular-nums">{salesCount}</div>
                <div className="text-[10px] text-white/80">Sales Orders</div>
              </div>
              <div className="pl-4">
                <div className="font-bold text-sm font-mono tabular-nums">{toInvoiceCount}</div>
                <div className="text-[10px] text-white/80">To Invoice</div>
              </div>
            </div>

            <button
              type="button"
              onClick={onQuickOpenAiFinance}
              className="h-9 px-4 rounded-full bg-white text-[#0077C2] hover:bg-slate-50 font-semibold text-xs flex items-center gap-2 shadow-sm transition"
            >
              <Bot className="w-4 h-4" />
              Tanya AI Pendapatan Tahun Ini
            </button>
          </div>
        </div>

        <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={onQuickOpenSales}
            className="text-left rounded-xl p-5 bg-[#FF6692]/10 dark:bg-[#FF6692]/15 border border-[#FF6692]/20 hover:border-[#FF6692]/50 transition flex flex-col justify-between"
          >
            <div className="w-10 h-10 rounded-full bg-[#FF6692] text-white flex items-center justify-center shadow-xs">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div className="mt-4">
              <div className="text-xs font-medium text-[#5A6A85] dark:text-slate-300">Total Penjualan</div>
              <div className="text-base font-bold font-mono tabular-nums text-[#111C2D] dark:text-white mt-0.5">
                Rp {formatIDR(salesTotal)}
              </div>
              <div className="text-[11px] text-[#C82357] dark:text-pink-300 font-semibold mt-1">
                {toInvoiceCount} To Invoice →
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={onQuickOpenInventory}
            className="text-left rounded-xl p-5 bg-[#8965E5]/10 dark:bg-[#8965E5]/15 border border-[#8965E5]/20 hover:border-[#8965E5]/50 transition flex flex-col justify-between"
          >
            <div className="w-10 h-10 rounded-full bg-[#8965E5] text-white flex items-center justify-center shadow-xs">
              <Boxes className="w-5 h-5" />
            </div>
            <div className="mt-4">
              <div className="text-xs font-medium text-[#5A6A85] dark:text-slate-300">Nilai Stok Gudang</div>
              <div className="text-base font-bold font-mono tabular-nums text-[#111C2D] dark:text-white mt-0.5">
                Rp {formatIDR(inventoryValue)}
              </div>
              <div className="text-[11px] text-[#6B46D9] dark:text-purple-300 font-semibold mt-1">
                Live Stock Valuation →
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={onQuickOpenInvoicing}
            className="text-left rounded-xl p-5 bg-[#00CEB6]/10 dark:bg-[#00CEB6]/15 border border-[#00CEB6]/20 hover:border-[#00CEB6]/50 transition flex flex-col justify-between"
          >
            <div className="w-10 h-10 rounded-full bg-[#00CEB6] text-white flex items-center justify-center shadow-xs">
              <Receipt className="w-5 h-5" />
            </div>
            <div className="mt-4">
              <div className="text-xs font-medium text-[#5A6A85] dark:text-slate-300">Piutang Belum Lunas</div>
              <div className="text-base font-bold font-mono tabular-nums text-[#111C2D] dark:text-white mt-0.5">
                Rp {formatIDR(unpaidInvoicesAmount)}
              </div>
              <div className="text-[11px] text-[#008C7B] dark:text-emerald-300 font-semibold mt-1">
                Invoicing (Core Free) →
              </div>
            </div>
          </button>
        </div>
      </div>

      {/* Odoo-style Searchable Applications Grid */}
      <div className="mm-card bg-white dark:bg-[#1A2537] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#111C2D] dark:text-white m-0">
              Installed ERP Applications ({installedApps.length})
            </h3>
            <p className="text-xs text-[#5A6A85] dark:text-slate-400 m-0">
              Pilih aplikasi untuk membuka workspace, atau tekan <kbd className="px-1.5 py-0.5 rounded bg-[#EFF4FA] dark:bg-slate-700 font-mono text-[10px]">Ctrl+K</kbd>
            </p>
          </div>
          <div className="w-full sm:w-80">
            <Input
              allowClear
              size="middle"
              className="rounded-full"
              prefix={<Search className="w-4 h-4 text-[#5A6A85] mr-1" />}
              placeholder="Search installed apps..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-4">
          {installedApps.map((app) => {
            const style = APP_STYLES[app.id] ?? {
              icon: <Crown className="w-6 h-6 text-white" />,
              bg: 'from-slate-500 to-slate-700'
            };
            return (
              <button
                key={app.id}
                onClick={() => onSelectApp(app)}
                className="group p-4 rounded-xl border border-[#E0E6EB] dark:border-slate-700/70 bg-[#F8FAFD]/70 dark:bg-slate-800/40 hover:bg-white dark:hover:bg-slate-800 hover:border-[#00A1FF] hover:shadow-materialm transition flex flex-col items-center gap-2.5 text-center relative"
              >
                {app.edition === 'PRIME' && (
                  <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded-full bg-[#FFB900]/20 text-[#9A6B00] dark:text-amber-300 border border-[#FFB900]/40 text-[9px] font-bold">
                    PRIME
                  </span>
                )}
                <div
                  className={`w-14 h-14 rounded-2xl bg-gradient-to-br ${style.bg} shadow-sm group-hover:scale-105 transition flex items-center justify-center`}
                >
                  {style.icon}
                </div>
                <div className="text-xs font-semibold text-[#111C2D] dark:text-slate-100 leading-snug line-clamp-2 min-h-[32px] flex items-center">
                  {app.name}
                </div>
                {debugLevel !== 'off' && (
                  <Tag className="font-mono text-[9px] m-0">{app.id}</Tag>
                )}
              </button>
            );
          })}
        </div>

        <div className="pt-3 border-t border-[#E0E6EB] dark:border-slate-700/60 flex flex-wrap items-center justify-between gap-3 text-xs">
          <button
            onClick={onOpenAppsStore}
            className="text-[#00A1FF] hover:underline font-semibold"
          >
            Install / Uninstall modul di SAKA Apps Store ({apps.filter((a) => !a.isInstalled).length} modul tersedia)
          </button>
          {onOpenDocs && (
            <button
              onClick={onOpenDocs}
              className="text-[#8965E5] hover:underline font-semibold"
            >
              Buka SAKA Documentation (SAKABETA0.1 · Odoo 20 Parity) →
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
