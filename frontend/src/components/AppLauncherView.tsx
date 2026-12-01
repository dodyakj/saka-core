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
  BookMarked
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
  sales: { icon: <ShoppingBag className="w-7 h-7 text-white" />, bg: 'from-pink-500 to-rose-600' },
  purchase: { icon: <ShoppingCart className="w-7 h-7 text-white" />, bg: 'from-cyan-500 to-teal-600' },
  inventory: { icon: <Boxes className="w-7 h-7 text-white" />, bg: 'from-amber-500 to-orange-600' },
  invoicing: { icon: <BookOpen className="w-7 h-7 text-white" />, bg: 'from-teal-500 to-emerald-600' },
  accounting: { icon: <BookOpen className="w-7 h-7 text-white" />, bg: 'from-[#714B67] to-purple-700' },
  crm: { icon: <Users className="w-7 h-7 text-white" />, bg: 'from-emerald-500 to-green-600' },
  'ai-chat': { icon: <Bot className="w-7 h-7 text-white" />, bg: 'from-indigo-500 to-fuchsia-600' },
  docs: { icon: <BookMarked className="w-7 h-7 text-white" />, bg: 'from-purple-600 to-indigo-700' },
  'pos-basic': { icon: <Calculator className="w-7 h-7 text-white" />, bg: 'from-violet-500 to-indigo-600' },
  project: { icon: <FolderKanban className="w-7 h-7 text-white" />, bg: 'from-sky-500 to-blue-600' },
  employees: { icon: <UserCheck className="w-7 h-7 text-white" />, bg: 'from-teal-500 to-emerald-600' },
  'saka.addon.courier-id': { icon: <Truck className="w-7 h-7 text-white" />, bg: 'from-orange-500 to-red-600' },
  addons: { icon: <Store className="w-7 h-7 text-white" />, bg: 'from-indigo-500 to-blue-700' },
  settings: { icon: <Settings className="w-7 h-7 text-white" />, bg: 'from-slate-600 to-slate-800' },
  mrp: { icon: <Factory className="w-7 h-7 text-white" />, bg: 'from-amber-600 to-yellow-700' },
  consolidation: { icon: <Layers className="w-7 h-7 text-white" />, bg: 'from-fuchsia-600 to-purple-800' },
  studio: { icon: <Wand2 className="w-7 h-7 text-white" />, bg: 'from-rose-600 to-pink-700' },
  insight: { icon: <BarChart3 className="w-7 h-7 text-white" />, bg: 'from-blue-600 to-indigo-800' },
  'indonesia-pack': { icon: <Landmark className="w-7 h-7 text-white" />, bg: 'from-emerald-600 to-teal-800' },
  'helpdesk-sign': { icon: <LifeBuoy className="w-7 h-7 text-white" />, bg: 'from-indigo-600 to-violet-800' }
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
    <div className="max-w-4xl mx-auto py-8 px-4">
      <div className="max-w-md mx-auto mb-8">
        <Input
          allowClear
          size="large"
          prefix={<Search className="w-4 h-4 text-slate-400 mr-1" />}
          placeholder="Search installed apps... (or press Ctrl+K)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-6 justify-items-center">
        {installedApps.map((app) => {
          const style = APP_STYLES[app.id] ?? {
            icon: <Crown className="w-7 h-7 text-white" />,
            bg: 'from-slate-500 to-slate-700'
          };
          return (
            <button
              key={app.id}
              onClick={() => onSelectApp(app)}
              className="group flex flex-col items-center gap-2 text-center w-24 focus:outline-none"
            >
              <div
                className={`w-16 h-16 rounded-2xl bg-gradient-to-br ${style.bg} shadow-lg group-hover:scale-105 group-hover:shadow-xl transition flex items-center justify-center relative`}
              >
                {style.icon}
                {app.edition === 'PRIME' && (
                  <span className="absolute -top-1.5 -right-1.5 px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-900 text-[9px] font-bold shadow">
                    PRIME
                  </span>
                )}
              </div>
              <span className="text-xs font-medium leading-tight">{app.name}</span>
              {debugLevel !== 'off' && (
                <Tag className="font-mono text-[9px] m-0">{app.id}</Tag>
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-10 flex flex-wrap items-center justify-center gap-4 text-xs">
        <button
          onClick={onOpenAppsStore}
          className="text-slate-400 hover:text-indigo-400 underline underline-offset-4"
        >
          Install / Uninstall modul lainnya di SAKA Apps Store ({apps.filter((a) => !a.isInstalled).length} modul tersedia)
        </button>
        {onOpenDocs && (
          <button
            onClick={onOpenDocs}
            className="text-purple-400 hover:text-purple-300 underline underline-offset-4 font-semibold"
          >
            SAKA Documentation (SAKABETA0.1 · Odoo 20 Parity)
          </button>
        )}
      </div>
    </div>
  );
};
