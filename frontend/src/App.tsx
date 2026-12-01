import { useCallback, useEffect, useState } from 'react';
import {
  LayoutGrid,
  LayoutDashboard,
  Boxes,
  ShoppingCart,
  ShoppingBag,
  BookOpen,
  Users,
  Store,
  ShieldCheck,
  Crown,
  Search,
  LogOut,
  Building2,
  Factory,
  BarChart3
} from 'lucide-react';
import { apiFetch, formatIDR } from './api';
import {
  AddonDto,
  ChartOfAccount,
  DashboardSummary,
  ErpAppDescriptor,
  InvoiceDto,
  Item,
  JournalEntryDto,
  LoginResponse,
  Partner,
  PurchaseOrderDto,
  SalesOrderDto,
  SecurityPolicyDto,
  StockBalanceRow,
  StockLedgerRow,
  Warehouse
} from './types';
import { LoginView } from './components/LoginView';
import { CommandAction, CommandPalette } from './components/CommandPalette';
import { AppLauncherView } from './components/AppLauncherView';
import { SalesView } from './components/SalesView';
import { PurchaseView } from './components/PurchaseView';
import { InventoryView } from './components/InventoryView';
import { AccountingView } from './components/AccountingView';
import { PartnersView } from './components/PartnersView';
import { AddonsAndPrimeView } from './components/AddonsAndPrimeView';
import { SecurityPolicyView } from './components/SecurityPolicyView';

type NavPage =
  | 'apps'
  | 'dashboard'
  | 'inventory'
  | 'purchase'
  | 'sales'
  | 'accounting'
  | 'partners'
  | 'addons'
  | 'security';

export function App() {
  const [session, setSession] = useState<LoginResponse | null>(() => {
    const raw = localStorage.getItem('saka_session');
    return raw ? (JSON.parse(raw) as LoginResponse) : null;
  });

  const [page, setPage] = useState<NavPage>('apps');
  const [selectedPrimeId, setSelectedPrimeId] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [toast, setToast] = useState<{ text: string; isError?: boolean } | null>(null);

  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [apps, setApps] = useState<ErpAppDescriptor[]>([]);
  const [editionInfo, setEditionInfo] = useState<{ edition: 'CORE' | 'PRIME'; primePluginLoaded: boolean }>({
    edition: 'CORE',
    primePluginLoaded: false
  });
  const [partners, setPartners] = useState<Partner[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [balances, setBalances] = useState<StockBalanceRow[]>([]);
  const [ledgers, setLedgers] = useState<StockLedgerRow[]>([]);
  const [salesOrders, setSalesOrders] = useState<SalesOrderDto[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrderDto[]>([]);
  const [accounts, setAccounts] = useState<ChartOfAccount[]>([]);
  const [journals, setJournals] = useState<JournalEntryDto[]>([]);
  const [invoices, setInvoices] = useState<InvoiceDto[]>([]);
  const [addons, setAddons] = useState<AddonDto[]>([]);
  const [secPolicy, setSecPolicy] = useState<SecurityPolicyDto | null>(null);

  const showMessage = useCallback((text: string, isError = false) => {
    setToast({ text, isError });
    setTimeout(() => setToast(null), 5000);
  }, []);

  const token = session?.accessToken ?? null;

  const loadAll = useCallback(async () => {
    if (!token) return;
    try {
      const [
        edRes,
        appsRes,
        sumRes,
        partRes,
        whRes,
        itemRes,
        balRes,
        ledRes,
        soRes,
        poRes,
        coaRes,
        jrnRes,
        invRes,
        addonRes,
        polRes
      ] = await Promise.all([
        apiFetch<{ edition: 'CORE' | 'PRIME'; primePluginLoaded: boolean }>('/api/system/edition', token),
        apiFetch<ErpAppDescriptor[]>('/api/apps', token),
        apiFetch<DashboardSummary>('/api/dashboard/summary', token),
        apiFetch<Partner[]>('/api/partners', token),
        apiFetch<Warehouse[]>('/api/inventory/warehouses', token),
        apiFetch<Item[]>('/api/inventory/items', token),
        apiFetch<StockBalanceRow[]>('/api/inventory/balances', token),
        apiFetch<StockLedgerRow[]>('/api/inventory/ledgers', token),
        apiFetch<SalesOrderDto[]>('/api/sales/orders', token),
        apiFetch<PurchaseOrderDto[]>('/api/purchase/orders', token),
        apiFetch<ChartOfAccount[]>('/api/accounting/accounts', token),
        apiFetch<JournalEntryDto[]>('/api/accounting/journals', token),
        apiFetch<InvoiceDto[]>('/api/accounting/invoices', token),
        apiFetch<AddonDto[]>('/api/addons', token),
        apiFetch<SecurityPolicyDto>('/api/security/policy', token)
      ]);
      setEditionInfo(edRes);
      setApps(appsRes);
      setSummary(sumRes);
      setPartners(partRes);
      setWarehouses(whRes);
      setItems(itemRes);
      setBalances(balRes);
      setLedgers(ledRes);
      setSalesOrders(soRes);
      setPurchaseOrders(poRes);
      setAccounts(coaRes);
      setJournals(jrnRes);
      setInvoices(invRes);
      setAddons(addonRes);
      setSecPolicy(polRes);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('401')) {
        localStorage.removeItem('saka_session');
        setSession(null);
      }
    }
  }, [token]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Global Command Palette Shortcut: Ctrl+K / Cmd+K
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setPaletteOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (!session || !token) {
    return (
      <LoginView
        onLogin={(s) => {
          localStorage.setItem('saka_session', JSON.stringify(s));
          setSession(s);
        }}
      />
    );
  }

  const handleLogout = () => {
    localStorage.removeItem('saka_session');
    setSession(null);
  };

  const primeApps = apps.filter((a) => a.edition === 'PRIME');

  const commandActions: CommandAction[] = [
    { id: 'apps', label: 'Buka App Launcher (Semua Modul ERP)', category: 'Navigasi', onSelect: () => setPage('apps') },
    { id: 'sales', label: 'Buka Modul Penjualan / Buat Sales Order', category: 'Penjualan (Core)', onSelect: () => setPage('sales') },
    { id: 'purchase', label: 'Buka Modul Pembelian / Buat PO', category: 'Rantai Pasok (Core)', onSelect: () => setPage('purchase') },
    { id: 'inventory', label: 'Cek Stok Gudang & Stock Ledger', category: 'Inventaris (Core)', onSelect: () => setPage('inventory') },
    { id: 'accounting', label: 'Buka Jurnal Umum, COA & Faktur', category: 'Akuntansi (Core)', onSelect: () => setPage('accounting') },
    { id: 'partners', label: 'Kelola Pelanggan & Supplier (CRM)', category: 'Komersial (Core)', onSelect: () => setPage('partners') },
    { id: 'addons', label: 'SAKA App Store & Aktivasi SAKA Prime', category: 'Platform', badge: 'PRIME', onSelect: () => setPage('addons') },
    { id: 'security', label: 'Kebijakan Keamanan, CVE & SSRF Tester', category: 'Pengaturan', onSelect: () => setPage('security') }
  ];

  const handleSelectApp = (app: ErpAppDescriptor) => {
    if (app.edition === 'PRIME') {
      setSelectedPrimeId(app.id);
      setPage('addons');
      return;
    }
    const map: Record<string, NavPage> = {
      sales: 'sales',
      purchase: 'purchase',
      inventory: 'inventory',
      accounting: 'accounting',
      crm: 'partners',
      addons: 'addons'
    };
    setPage(map[app.id] ?? 'dashboard');
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Topbar */}
      <header className="h-14 bg-[#1E293B] text-white border-b border-slate-700 px-4 flex items-center justify-between gap-4 sticky top-0 z-30">
        <div className="flex items-center gap-4">
          <button onClick={() => setPage('apps')} className="flex items-center gap-2.5 text-left">
            <div className="w-8 h-8 rounded-lg bg-[#2563EB] flex items-center justify-center font-bold text-sm">
              S
            </div>
            <div>
              <div className="font-bold text-sm leading-none tracking-tight">SAKA ERP</div>
              <div className="text-[10px] text-slate-400">Web-Based Enterprise</div>
            </div>
          </button>

          <div className="hidden md:flex items-center gap-2 px-3 py-1 rounded-lg bg-slate-800 border border-slate-700 text-xs text-slate-200">
            <Building2 className="w-3.5 h-3.5 text-amber-400" />
            <span>{session.user.companyName}</span>
            <span className="text-slate-500">({session.user.branchName})</span>
          </div>
        </div>

        <button
          onClick={() => setPaletteOpen(true)}
          className="flex-1 max-w-md px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs text-slate-300 flex items-center justify-between transition"
        >
          <span className="flex items-center gap-2">
            <Search className="w-3.5 h-3.5 text-slate-400" />
            Command Palette (Cari modul, SKU, atau perintah...)
          </span>
          <kbd className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] font-mono">
            Ctrl+K
          </kbd>
        </button>

        <div className="flex items-center gap-3">
          <span
            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
              editionInfo.edition === 'PRIME'
                ? 'bg-amber-500/20 text-amber-300 border-amber-400/40'
                : 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
            }`}
          >
            SAKA {editionInfo.edition}
          </span>
          <div className="hidden sm:block text-right">
            <div className="text-xs font-semibold leading-tight">{session.user.fullName}</div>
            <div className="text-[10px] text-slate-400 font-mono">{session.user.role}</div>
          </div>
          <button
            onClick={handleLogout}
            title="Keluar"
            className="p-2 rounded-lg hover:bg-slate-800 text-slate-300 hover:text-white"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      <div className="flex-1 flex">
        {/* Sidebar */}
        <aside className="w-60 bg-white border-r border-slate-200 p-3 flex flex-col justify-between shrink-0">
          <nav className="space-y-1 text-xs font-medium">
            <button
              onClick={() => setPage('apps')}
              className={`w-full px-3 py-2 rounded-lg flex items-center gap-2.5 transition ${
                page === 'apps' ? 'bg-blue-50 text-blue-700 font-semibold' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <LayoutGrid className="w-4 h-4" /> Semua Aplikasi (Apps)
            </button>
            <button
              onClick={() => setPage('dashboard')}
              className={`w-full px-3 py-2 rounded-lg flex items-center gap-2.5 transition ${
                page === 'dashboard' ? 'bg-blue-50 text-blue-700 font-semibold' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <LayoutDashboard className="w-4 h-4" /> Dashboard
            </button>

            <div className="pt-3 pb-1 px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              SAKA Core (Gratis)
            </div>
            <button
              onClick={() => setPage('sales')}
              className={`w-full px-3 py-2 rounded-lg flex items-center gap-2.5 transition ${
                page === 'sales' ? 'bg-blue-50 text-blue-700 font-semibold' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <ShoppingBag className="w-4 h-4" /> Penjualan (Sales)
            </button>
            <button
              onClick={() => setPage('purchase')}
              className={`w-full px-3 py-2 rounded-lg flex items-center gap-2.5 transition ${
                page === 'purchase' ? 'bg-blue-50 text-blue-700 font-semibold' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <ShoppingCart className="w-4 h-4" /> Pembelian (Purchase)
            </button>
            <button
              onClick={() => setPage('inventory')}
              className={`w-full px-3 py-2 rounded-lg flex items-center gap-2.5 transition ${
                page === 'inventory' ? 'bg-blue-50 text-blue-700 font-semibold' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Boxes className="w-4 h-4" /> Inventaris &amp; Gudang
            </button>
            <button
              onClick={() => setPage('accounting')}
              className={`w-full px-3 py-2 rounded-lg flex items-center gap-2.5 transition ${
                page === 'accounting' ? 'bg-blue-50 text-blue-700 font-semibold' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <BookOpen className="w-4 h-4" /> Akuntansi &amp; Faktur
            </button>
            <button
              onClick={() => setPage('partners')}
              className={`w-full px-3 py-2 rounded-lg flex items-center gap-2.5 transition ${
                page === 'partners' ? 'bg-blue-50 text-blue-700 font-semibold' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Users className="w-4 h-4" /> CRM &amp; Partners
            </button>

            <div className="pt-3 pb-1 px-3 text-[10px] font-bold uppercase tracking-wider text-amber-600 flex items-center gap-1">
              <Crown className="w-3 h-3" /> SAKA Prime (Enterprise)
            </div>
            <button
              onClick={() => {
                setSelectedPrimeId('mrp');
                setPage('addons');
              }}
              className="w-full px-3 py-2 rounded-lg flex items-center justify-between text-slate-600 hover:bg-amber-50 transition"
            >
              <span className="flex items-center gap-2.5">
                <Factory className="w-4 h-4 text-amber-600" /> Manufaktur MRP II
              </span>
              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">PRIME</span>
            </button>
            <button
              onClick={() => {
                setSelectedPrimeId('insight');
                setPage('addons');
              }}
              className="w-full px-3 py-2 rounded-lg flex items-center justify-between text-slate-600 hover:bg-amber-50 transition"
            >
              <span className="flex items-center gap-2.5">
                <BarChart3 className="w-4 h-4 text-amber-600" /> SAKA Insight BI/AI
              </span>
              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">PRIME</span>
            </button>

            <div className="pt-3 pb-1 px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Platform &amp; Keamanan
            </div>
            <button
              onClick={() => setPage('addons')}
              className={`w-full px-3 py-2 rounded-lg flex items-center gap-2.5 transition ${
                page === 'addons' ? 'bg-blue-50 text-blue-700 font-semibold' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Store className="w-4 h-4" /> SAKA App Store
            </button>
            <button
              onClick={() => setPage('security')}
              className={`w-full px-3 py-2 rounded-lg flex items-center gap-2.5 transition ${
                page === 'security' ? 'bg-blue-50 text-blue-700 font-semibold' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <ShieldCheck className="w-4 h-4" /> Security &amp; CVE Policy
            </button>
          </nav>

          <div className="mt-6 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs space-y-2">
            <div className="font-bold text-amber-900 flex items-center gap-1.5">
              <Crown className="w-4 h-4 text-amber-600" />
              {editionInfo.edition === 'PRIME' ? 'Lisensi Prime Aktif' : 'Upgrade ke SAKA Prime'}
            </div>
            <p className="text-[11px] text-amber-800 leading-relaxed">
              {editionInfo.edition === 'PRIME'
                ? 'Modul Enterprise, MRP II, Konsolidasi, dan SAKA Insight tersedia.'
                : 'Aktifkan MRP II, Konsolidasi Multi-PT, SAKA Studio, & Coretax lewat saka-prime.lic.'}
            </p>
            <button
              onClick={() => setPage('addons')}
              className="w-full py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold"
            >
              {editionInfo.edition === 'PRIME' ? 'Kelola Lisensi' : 'Lihat Pratinjau & Aktivasi'}
            </button>
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex-1 p-6 overflow-x-hidden">
          {toast && (
            <div
              className={`mb-4 px-4 py-3 rounded-xl text-xs font-semibold border shadow-xs ${
                toast.isError
                  ? 'bg-red-50 border-red-200 text-red-800'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              }`}
            >
              {toast.text}
            </div>
          )}

          {page === 'apps' && <AppLauncherView apps={apps} onSelectApp={handleSelectApp} />}

          {page === 'dashboard' && summary && (
            <div className="space-y-6">
              <div>
                <h2 className="text-xl font-bold text-slate-900">Ringkasan Operasional Enterprise</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Data real-time terisolasi untuk perusahaan <strong>{session.user.companyName}</strong>.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
                  <div className="text-xs font-semibold text-slate-500">Total Penjualan ({summary.salesCount} SO)</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-blue-700 mt-2">
                    Rp {formatIDR(summary.salesTotal)}
                  </div>
                </div>
                <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
                  <div className="text-xs font-semibold text-slate-500">Total Pembelian ({summary.purchaseCount} PO)</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-2">
                    Rp {formatIDR(summary.purchaseTotal)}
                  </div>
                </div>
                <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
                  <div className="text-xs font-semibold text-slate-500">Nilai Persediaan ({summary.itemCount} SKU)</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-2">
                    Rp {formatIDR(summary.stockValue)}
                  </div>
                </div>
                <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
                  <div className="text-xs font-semibold text-slate-500">Jurnal Akuntansi Terposting</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-amber-700 mt-2">
                    {summary.postedJournals} Jurnal
                  </div>
                </div>
              </div>
            </div>
          )}

          {page === 'sales' && (
            <SalesView
              token={token}
              orders={salesOrders}
              partners={partners}
              items={items}
              warehouses={warehouses}
              onRefresh={loadAll}
              onMessage={showMessage}
            />
          )}

          {page === 'purchase' && (
            <PurchaseView
              token={token}
              orders={purchaseOrders}
              partners={partners}
              items={items}
              warehouses={warehouses}
              onRefresh={loadAll}
              onMessage={showMessage}
            />
          )}

          {page === 'inventory' && (
            <InventoryView
              token={token}
              balances={balances}
              ledgers={ledgers}
              onRefresh={loadAll}
              onMessage={showMessage}
            />
          )}

          {page === 'accounting' && (
            <AccountingView
              token={token}
              accounts={accounts}
              journals={journals}
              invoices={invoices}
              onMessage={showMessage}
            />
          )}

          {page === 'partners' && (
            <PartnersView
              token={token}
              partners={partners}
              onRefresh={loadAll}
              onMessage={showMessage}
            />
          )}

          {page === 'addons' && (
            <AddonsAndPrimeView
              token={token}
              edition={editionInfo.edition}
              primePluginLoaded={editionInfo.primePluginLoaded}
              addons={addons}
              primeApps={primeApps}
              selectedPrimeAppId={selectedPrimeId}
              onRefresh={loadAll}
              onMessage={showMessage}
            />
          )}

          {page === 'security' && <SecurityPolicyView token={token} policy={secPolicy} />}
        </main>
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        actions={commandActions}
        stocks={balances}
        onNavigateInventory={() => setPage('inventory')}
      />
    </div>
  );
}

export default App;
