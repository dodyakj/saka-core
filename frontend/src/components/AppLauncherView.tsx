import React from 'react';
import {
  ShoppingBag,
  ShoppingCart,
  Boxes,
  BookOpen,
  Users,
  Store,
  Factory,
  Layers,
  Wand2,
  BarChart3,
  Landmark,
  LifeBuoy,
  Crown,
  CheckCircle2,
  Lock
} from 'lucide-react';
import { ErpAppDescriptor } from '../types';

interface Props {
  apps: ErpAppDescriptor[];
  onSelectApp: (app: ErpAppDescriptor) => void;
}

const ICONS: Record<string, React.ReactNode> = {
  sales: <ShoppingBag className="w-6 h-6" />,
  purchase: <ShoppingCart className="w-6 h-6" />,
  inventory: <Boxes className="w-6 h-6" />,
  accounting: <BookOpen className="w-6 h-6" />,
  crm: <Users className="w-6 h-6" />,
  addons: <Store className="w-6 h-6" />,
  mrp: <Factory className="w-6 h-6" />,
  consolidation: <Layers className="w-6 h-6" />,
  studio: <Wand2 className="w-6 h-6" />,
  insight: <BarChart3 className="w-6 h-6" />,
  'indonesia-pack': <Landmark className="w-6 h-6" />,
  'helpdesk-sign': <LifeBuoy className="w-6 h-6" />
};

export const AppLauncherView: React.FC<Props> = ({ apps, onSelectApp }) => {
  const coreApps = apps.filter((a) => a.edition === 'CORE');
  const primeApps = apps.filter((a) => a.edition === 'PRIME');

  return (
    <div className="space-y-8">
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <div>
            <h2 className="text-lg font-bold text-slate-900">SAKA Core Modules — Open Edition (Gratis)</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Setara Odoo Community (CE): Sales, Purchase, Inventory, Invoicing & Basic Accounting, CRM, & App Store.
            </p>
          </div>
          <span className="px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
            100% Open Source • Aktif
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {coreApps.map((app) => (
            <button
              key={app.id}
              onClick={() => onSelectApp(app)}
              className="group p-4 rounded-xl border border-slate-200 hover:border-blue-500 hover:shadow-md bg-white text-left transition flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between mb-3">
                  <div className="p-2.5 rounded-lg bg-blue-50 text-blue-600 group-hover:bg-blue-600 group-hover:text-white transition">
                    {ICONS[app.id] || <Boxes className="w-6 h-6" />}
                  </div>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800">
                    <CheckCircle2 className="w-3 h-3" /> FREE / CORE
                  </span>
                </div>
                <h3 className="font-bold text-sm text-slate-900">{app.name}</h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">{app.description}</p>
              </div>
              <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                <span>{app.category}</span>
                <span className="font-mono text-slate-400">{app.odooEquivalent}</span>
              </div>
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-xl border border-amber-200/80 p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Crown className="w-5 h-5 text-amber-600" />
              SAKA Prime Modules — Enterprise Edition
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Berada di repository <code className="font-mono bg-slate-100 px-1 rounded">saka-prime</code>, setara Odoo Enterprise (EE) dengan proteksi lisensi RSA <code className="font-mono bg-slate-100 px-1 rounded">saka-prime.lic</code>.
            </p>
          </div>
          <span className="px-3 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
            Enterprise Plugin
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {primeApps.map((app) => (
            <button
              key={app.id}
              onClick={() => onSelectApp(app)}
              className="group p-4 rounded-xl border border-slate-200 hover:border-amber-500 hover:shadow-md bg-slate-50/40 text-left transition flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between mb-3">
                  <div className="p-2.5 rounded-lg bg-amber-100 text-amber-700 group-hover:bg-amber-600 group-hover:text-white transition">
                    {ICONS[app.id] || <Crown className="w-6 h-6" />}
                  </div>
                  {app.isActive ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800">
                      <CheckCircle2 className="w-3 h-3" /> PRIME AKTIF
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800">
                      <Lock className="w-3 h-3" /> PRIME PREVIEW
                    </span>
                  )}
                </div>
                <h3 className="font-bold text-sm text-slate-900">{app.name}</h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">{app.description}</p>
              </div>
              <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                <span>{app.category}</span>
                <span className="font-mono text-slate-400">{app.odooEquivalent}</span>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
