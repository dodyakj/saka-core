import React, { useLayoutEffect, useRef, useState } from 'react';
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
  /** All menus (with their path) — shown as search results */
  menus?: { id: string; label: string; path: string; onOpen: () => void }[];
}

/** every word of the query appears in the text */
export const matchesWords = (text: string, q: string) => {
  const t = text.toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => t.includes(w));
};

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

const ORDER_KEY = 'saka_app_order';
const readOrder = (): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(ORDER_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
};

export const AppLauncherView: React.FC<Props> = ({
  apps,
  debugLevel,
  onSelectApp,
  onOpenAppsStore,
  onOpenDocs,
  menus = []
}) => {
  const [query, setQuery] = useState('');
  const [order, setOrder] = useState<string[]>(readOrder);
  const [dragId, setDragId] = useState<string | null>(null);
  /** Live order while dragging (sortable preview); committed on drop. */
  const [liveOrder, setLiveOrder] = useState<string[] | null>(null);
  const nodes = useRef(new Map<string, HTMLButtonElement>());
  const prevRects = useRef<Map<string, DOMRect> | null>(null);

  const rank = (id: string) => {
    const i = order.indexOf(id);
    return i === -1 ? Number.MAX_SAFE_INTEGER : i;
  };
  const installed = apps
    .filter((a) => a.isInstalled)
    .map((a, i) => ({ a, i }))
    .sort((x, y) => rank(x.a.id) - rank(y.a.id) || x.i - y.i)
    .map((x) => x.a);
  const q = query.trim().toLowerCase();
  const canDrag = !q;
  const ordered = liveOrder
    ? (liveOrder.map((id) => installed.find((a) => a.id === id)).filter(Boolean) as ErpAppDescriptor[])
    : installed;
  const installedApps = q ? ordered.filter((a) => a.name.toLowerCase().includes(q) || a.id.toLowerCase().includes(q)) : ordered;

  const saveOrder = (ids: string[]) => {
    setOrder(ids);
    if (ids.length) localStorage.setItem(ORDER_KEY, JSON.stringify(ids));
    else localStorage.removeItem(ORDER_KEY);
  };

  // FLIP: capture positions before reorder, animate the others sliding into place.
  const captureRects = () => {
    const m = new Map<string, DOMRect>();
    nodes.current.forEach((el, id) => m.set(id, el.getBoundingClientRect()));
    prevRects.current = m;
  };
  useLayoutEffect(() => {
    const prev = prevRects.current;
    if (!prev) return;
    prevRects.current = null;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    nodes.current.forEach((el, id) => {
      const before = prev.get(id);
      if (!before || reduce) return;
      el.style.transition = 'none';
      el.style.transform = '';
      const after = el.getBoundingClientRect();
      const dx = before.left - after.left;
      const dy = before.top - after.top;
      if (!dx && !dy) return;
      el.style.transform = `translate(${dx}px, ${dy}px)`;
      void el.offsetWidth;
      el.style.transition = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)';
      el.style.transform = '';
    });
  });

  const moveLive = (overId: string) => {
    if (!dragId || overId === dragId) return;
    const ids = liveOrder ?? installed.map((a) => a.id);
    const from = ids.indexOf(dragId);
    const to = ids.indexOf(overId);
    if (from < 0 || to < 0 || from === to) return;
    const next = [...ids];
    next.splice(to, 0, next.splice(from, 1)[0]);
    captureRects();
    setLiveOrder(next);
  };
  const endDrag = (commit: boolean) => {
    if (commit && liveOrder) saveOrder(liveOrder);
    setDragId(null);
    setLiveOrder(null);
  };

  return (
    <div className="space-y-6">
      <div className="mm-card saka-page bg-white dark:bg-[#1A2537] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#111C2D] dark:text-white m-0">
              Installed ERP Applications ({installedApps.length})
            </h3>
            <p className="text-xs text-[#5A6A85] dark:text-slate-400 m-0">
              Klik untuk membuka, seret untuk mengatur urutan, atau tekan{' '}
              <kbd className="px-1.5 py-0.5 rounded bg-[#EFF4FA] dark:bg-slate-700 font-mono text-[10px]">Ctrl+K</kbd>
              {order.length > 0 && (
                <button type="button" onClick={() => saveOrder([])} className="ml-2 text-[#00A1FF] hover:underline">
                  Reset urutan
                </button>
              )}
            </p>
          </div>
          <div className="w-full sm:w-80">
            <Input
              allowClear
              size="middle"
              className="rounded-full"
              prefix={<Search className="w-4 h-4 text-[#5A6A85] mr-1" />}
              placeholder="Cari aplikasi atau menu (mis. chart, payments)…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>

        <div
          className="grid grid-cols-[repeat(auto-fill,minmax(76px,1fr))] gap-x-2 gap-y-7 pb-4"
          onDragOver={(e) => {
            if (dragId) e.preventDefault();
          }}
          onDrop={(e) => {
            e.preventDefault();
            if (dragId) endDrag(true);
          }}
        >
          {installedApps.map((app, idx) => {
            const style = APP_STYLES[app.id] ?? {
              icon: <Crown className="w-6 h-6 text-white" />,
              bg: 'from-slate-500 to-slate-700'
            };
            const isDragging = dragId === app.id;
            return (
              <button
                key={app.id}
                type="button"
                aria-label={app.name}
                draggable={canDrag}
                onClick={() => onSelectApp(app)}
                ref={(el) => {
                  if (el) nodes.current.set(app.id, el);
                  else nodes.current.delete(app.id);
                }}
                onDragStart={(e) => {
                  setDragId(app.id);
                  setLiveOrder(installed.map((x) => x.id));
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', app.id);
                  const icon = e.currentTarget.querySelector('.saka-tile-icon');
                  if (icon) e.dataTransfer.setDragImage(icon, 28, 28);
                }}
                onDragEnter={(e) => {
                  if (!dragId) return;
                  e.preventDefault();
                  moveLive(app.id);
                }}
                onDragOver={(e) => {
                  if (!dragId) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  endDrag(true);
                }}
                onDragEnd={(e) => endDrag(e.dataTransfer.dropEffect !== 'none')}
                style={{ animationDelay: `${Math.min(idx, 24) * 25}ms` }}
                className={`saka-app-icon group relative flex flex-col items-center justify-start py-1 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-[#00A1FF] ${
                  canDrag ? 'cursor-grab active:cursor-grabbing' : ''
                } ${isDragging ? 'saka-app-placeholder' : ''}`}
              >
                <div
                  className={`relative w-14 h-14 rounded-2xl bg-gradient-to-br ${style.bg} saka-tile-icon shadow-sm flex items-center justify-center transition`}
                >
                  {style.icon}
                  {app.edition === 'PRIME' && (
                    <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#FFB900] border-2 border-white dark:border-[#1A2537] flex items-center justify-center">
                      <Crown className="w-2 h-2 text-white" />
                    </span>
                  )}
                </div>
                <span className="saka-app-label pointer-events-none absolute top-[62px] left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-md bg-[#111C2D] dark:bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-white dark:text-[#111C2D] shadow-md">
                  {app.name}
                  {app.edition === 'PRIME' && <span className="ml-1 text-[#FFB900] dark:text-amber-600">· PRIME</span>}
                </span>
                {debugLevel !== 'off' && <Tag className="font-mono text-[9px] m-0 mt-1">{app.id}</Tag>}
              </button>
            );
          })}
        </div>

        {q && (
          <div className="space-y-1">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5A6A85]">Menu</div>
            {(() => {
              const hits = menus.filter((m) => matchesWords(m.path, q)).slice(0, 30);
              if (hits.length === 0) return <div className="text-[13px] text-[#9CA3AF] py-2">Tidak ada menu yang cocok dengan “{query}”.</div>;
              return (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1">
                  {hits.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={m.onOpen}
                      className="text-left px-3 py-2 rounded-lg hover:bg-[#00A1FF]/8 border border-transparent hover:border-[#00A1FF]/30 transition"
                    >
                      <div className="text-[13px] font-semibold text-[#111C2D] dark:text-slate-100">{m.label}</div>
                      <div className="text-[11px] text-[#5A6A85] truncate">{m.path}</div>
                    </button>
                  ))}
                </div>
              );
            })()}
          </div>
        )}

        <div className="pt-3 border-t border-[#E0E6EB] dark:border-slate-700/60 flex flex-wrap items-center justify-between gap-3 text-xs">
          <button onClick={onOpenAppsStore} className="text-[#00A1FF] hover:underline font-semibold">
            Install / Uninstall modul di SAKA Apps Store ({apps.filter((a) => !a.isInstalled).length} modul tersedia)
          </button>
          {onOpenDocs && (
            <button onClick={onOpenDocs} className="text-[#8965E5] hover:underline font-semibold">
              Buka SAKA Documentation (SAKABETA0.1) →
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
