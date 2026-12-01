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
  Bot
} from 'lucide-react';
import { DebugLevel, ErpAppDescriptor } from '../types';

interface Props {
  apps: ErpAppDescriptor[];
  debugLevel: DebugLevel;
  onSelectApp: (app: ErpAppDescriptor) => void;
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
  apps,
  debugLevel,
  onSelectApp,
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
      {/* Odoo-style Searchable Applications Grid */}
      <div className="mm-card saka-page bg-white dark:bg-[#1A2537] p-6 space-y-5">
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
          {installedApps.map((app, idx) => {
            const style = APP_STYLES[app.id] ?? {
              icon: <Crown className="w-6 h-6 text-white" />,
              bg: 'from-slate-500 to-slate-700'
            };
            return (
              <button
                key={app.id}
                onClick={() => onSelectApp(app)}
                style={{ animationDelay: `${Math.min(idx, 24) * 35}ms` }}
                className="saka-tile group p-4 rounded-xl border border-[#E0E6EB] dark:border-slate-700/70 bg-[#F8FAFD]/70 dark:bg-slate-800/40 hover:bg-white dark:hover:bg-slate-800 hover:border-[#00A1FF] hover:shadow-materialm transition flex flex-col items-center gap-2.5 text-center relative"
              >
                {app.edition === 'PRIME' && (
                  <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded-full bg-[#FFB900]/20 text-[#9A6B00] dark:text-amber-300 border border-[#FFB900]/40 text-[9px] font-bold">
                    PRIME
                  </span>
                )}
                <div
                  className={`w-14 h-14 rounded-2xl bg-gradient-to-br ${style.bg} saka-tile-icon shadow-sm flex items-center justify-center`}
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
