import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Badge,
  Button,
  Card,
  ConfigProvider,
  Drawer,
  Dropdown,
  Tag,
  Timeline,
  message,
  theme
} from 'antd';
import {
  AppstoreOutlined,
  BookOutlined,
  BugOutlined,
  ClockCircleOutlined,
  CrownOutlined,
  DownOutlined,
  LogoutOutlined,
  MessageOutlined,
  MoonOutlined,
  RobotOutlined,
  SearchOutlined,
  SunOutlined,
  SwapOutlined
} from '@ant-design/icons';
import { apiFetch } from './api';
import {
  AccountingDashboardDto,
  AddonDto,
  AdminOverviewDto,
  BalanceSheetDto,
  ChartOfAccount,
  DebugInfoDto,
  DebugLevel,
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
import { SalesSubTab, SalesView } from './components/SalesView';
import { PurchaseView } from './components/PurchaseView';
import { InventoryView } from './components/InventoryView';
import { InvoicingSubTab, InvoicingView } from './components/InvoicingView';
import { AccountingSubTab, AccountingView } from './components/AccountingView';
import { PartnersView } from './components/PartnersView';
import { AppsStoreView } from './components/AppsStoreView';
import { SettingsAdminView } from './components/SettingsAdminView';
import { DebugDrawer } from './components/DebugDrawer';
import { AiChatView } from './components/AiChatView';
import { DocsPortalView, SAKA_VERSION } from './components/DocsPortalView';
import { PrimeWorkspaceView } from './components/PrimeWorkspaceView';

type ActiveApp =
  | 'home'
  | 'invoicing'
  | 'accounting'
  | 'sales'
  | 'purchase'
  | 'inventory'
  | 'crm'
  | 'ai-chat'
  | 'addons'
  | 'settings'
  | 'pos-basic'
  | 'project'
  | 'employees'
  | 'mrp'
  | 'consolidation'
  | 'studio'
  | 'insight'
  | 'indonesia-pack'
  | 'helpdesk-sign';

function readInitialDebugLevel(): DebugLevel {
  const param = new URLSearchParams(window.location.search).get('debug');
  if (param === '1' || param === 'assets' || param === 'tests') return param;
  return 'off';
}

export function App() {
  const [session, setSession] = useState<LoginResponse | null>(() => {
    const raw = localStorage.getItem('saka_session');
    return raw ? (JSON.parse(raw) as LoginResponse) : null;
  });

  const [darkMode, setDarkMode] = useState(true);
  const [activeApp, setActiveApp] = useState<ActiveApp>('home');
  const [salesTab, setSalesTab] = useState<SalesSubTab>('orders');
  const [invoicingTab, setInvoicingTab] = useState<InvoicingSubTab>('customer');
  const [accountingTab, setAccountingTab] = useState<AccountingSubTab>('dashboard');
  const [debugLevel, setDebugLevel] = useState<DebugLevel>(readInitialDebugLevel);
  const [debugDrawerOpen, setDebugDrawerOpen] = useState(false);
  const [chatterOpen, setChatterOpen] = useState(false);
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [docsOpen, setDocsOpen] = useState(() =>
    window.location.pathname.startsWith('/documentation')
  );

  const [apps, setApps] = useState<ErpAppDescriptor[]>([]);
  const [editionInfo, setEditionInfo] = useState<{ edition: 'CORE' | 'PRIME'; primePluginLoaded: boolean }>({
    edition: 'CORE',
    primePluginLoaded: false
  });
  const [accDash, setAccDash] = useState<AccountingDashboardDto | null>(null);
  const [balanceSheet, setBalanceSheet] = useState<BalanceSheetDto | null>(null);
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
  const [adminOverview, setAdminOverview] = useState<AdminOverviewDto | null>(null);
  const [auditLogs, setAuditLogs] = useState<{ id: string; action: string; entityName: string; detail?: string; createdAt: string }[]>([]);
  const [debugInfo, setDebugInfo] = useState<DebugInfoDto | null>(null);

  const [msgApi, contextHolder] = message.useMessage();
  const showMessage = useCallback(
    (text: string, isError = false) => {
      if (isError) msgApi.error(text);
      else msgApi.success(text);
    },
    [msgApi]
  );

  const token = session?.accessToken ?? null;
  const isSuperAdmin =
    session?.user.isSuperAdmin === true ||
    session?.user.role?.toUpperCase() === 'SUPERADMIN';
  const canManageApps =
    isSuperAdmin || session?.user.role?.toUpperCase() === 'ADMIN';

  const changeDebugLevel = useCallback((lvl: DebugLevel) => {
    setDebugLevel(lvl);
    const url = new URL(window.location.href);
    if (lvl === 'off') url.searchParams.delete('debug');
    else url.searchParams.set('debug', lvl);
    window.history.replaceState({}, '', url.toString());
  }, []);

  const openDocsPortal = useCallback(() => {
    setDocsOpen(true);
    const url = new URL(window.location.href);
    url.pathname = `/documentation/${SAKA_VERSION}`;
    window.history.replaceState({}, '', url.toString());
  }, []);

  const closeDocsPortal = useCallback(() => {
    setDocsOpen(false);
    const url = new URL(window.location.href);
    url.pathname = '/';
    window.history.replaceState({}, '', url.toString());
  }, []);

  const loadAll = useCallback(async () => {
    if (!token) return;
    try {
      const [edRes, appsRes, addonRes, polRes] = await Promise.all([
        apiFetch<{ edition: 'CORE' | 'PRIME'; primePluginLoaded: boolean }>('/api/system/edition', token),
        apiFetch<ErpAppDescriptor[]>('/api/apps', token),
        apiFetch<AddonDto[]>('/api/addons', token),
        apiFetch<SecurityPolicyDto>('/api/security/policy', token)
      ]);
      setEditionInfo(edRes);
      setApps(appsRes);
      setAddons(addonRes);
      setSecPolicy(polRes);

      const installed = new Set(appsRes.filter((a) => a.isInstalled).map((a) => a.id));
      const primeAccActive = appsRes.some((a) => a.id === 'accounting' && a.isInstalled && a.isActive);

      const safeGet = async <T,>(path: string, fallback: T): Promise<T> => {
        try {
          return await apiFetch<T>(path, token);
        } catch {
          return fallback;
        }
      };

      const [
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
        accDashRes,
        bsRes,
        admRes,
        audRes
      ] = await Promise.all([
        installed.has('crm') ? safeGet<Partner[]>('/api/partners', []) : Promise.resolve([]),
        installed.has('inventory') ? safeGet<Warehouse[]>('/api/inventory/warehouses', []) : Promise.resolve([]),
        installed.has('inventory') ? safeGet<Item[]>('/api/inventory/items', []) : Promise.resolve([]),
        installed.has('inventory') ? safeGet<StockBalanceRow[]>('/api/inventory/balances', []) : Promise.resolve([]),
        installed.has('inventory') ? safeGet<StockLedgerRow[]>('/api/inventory/ledgers', []) : Promise.resolve([]),
        installed.has('sales') ? safeGet<SalesOrderDto[]>('/api/sales/orders', []) : Promise.resolve([]),
        installed.has('purchase') ? safeGet<PurchaseOrderDto[]>('/api/purchase/orders', []) : Promise.resolve([]),
        installed.has('invoicing') ? safeGet<ChartOfAccount[]>('/api/invoicing/accounts', []) : Promise.resolve([]),
        installed.has('invoicing') ? safeGet<JournalEntryDto[]>('/api/invoicing/journals', []) : Promise.resolve([]),
        installed.has('invoicing') ? safeGet<InvoiceDto[]>('/api/invoicing/invoices', []) : Promise.resolve([]),
        primeAccActive ? safeGet<AccountingDashboardDto | null>('/api/accounting/reports/dashboard', null) : Promise.resolve(null),
        primeAccActive ? safeGet<BalanceSheetDto | null>('/api/accounting/reports/balance-sheet', null) : Promise.resolve(null),
        safeGet<AdminOverviewDto | null>('/api/admin/overview', null),
        safeGet<{ id: string; action: string; entityName: string; detail?: string; createdAt: string }[]>('/api/identity/audit-logs', [])
      ]);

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
      setAccDash(accDashRes);
      setBalanceSheet(bsRes);
      setAdminOverview(admRes);
      setAuditLogs(audRes);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('401')) {
        localStorage.removeItem('saka_session');
        setSession(null);
      }
    }
  }, [token]);

  const loadDebugInfo = useCallback(async () => {
    if (!token) return;
    try {
      const info = await apiFetch<DebugInfoDto>(
        `/api/system/debug-info?level=${debugLevel === 'off' ? '1' : debugLevel}`,
        token
      );
      setDebugInfo(info);
    } catch {
      setDebugInfo(null);
    }
  }, [token, debugLevel]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (debugLevel !== 'off' || debugDrawerOpen) {
      void loadDebugInfo();
    }
  }, [debugLevel, debugDrawerOpen, loadDebugInfo]);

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

  const handleSwitchCompany = async (companyId: string) => {
    if (!token) return;
    try {
      const nextSession = await apiFetch<LoginResponse>('/api/auth/switch-company', token, {
        method: 'POST',
        body: JSON.stringify({ companyId })
      });
      localStorage.setItem('saka_session', JSON.stringify(nextSession));
      setSession(nextSession);
      showMessage(`Switched workspace to ${nextSession.user.companyName}`);
    } catch (err) {
      showMessage(err instanceof Error ? err.message : 'Gagal berpindah perusahaan.', true);
    }
  };

  const openAppByDescriptor = (app: ErpAppDescriptor) => {
    if (app.edition === 'PRIME' && !app.isActive) {
      setActiveApp('settings');
      return;
    }
    const map: Record<string, ActiveApp> = {
      sales: 'sales',
      purchase: 'purchase',
      inventory: 'inventory',
      invoicing: 'invoicing',
      accounting: 'accounting',
      crm: 'crm',
      'ai-chat': 'ai-chat',
      addons: 'addons',
      settings: 'settings',
      'pos-basic': 'pos-basic',
      project: 'project',
      employees: 'employees',
      mrp: 'mrp',
      consolidation: 'consolidation',
      studio: 'studio',
      insight: 'insight',
      'indonesia-pack': 'indonesia-pack',
      'helpdesk-sign': 'helpdesk-sign'
    };
    setActiveApp(map[app.id] ?? 'addons');
  };

  const moduleMenus = useMemo(() => {
    switch (activeApp) {
      case 'invoicing':
        return [
          {
            label: 'Customers',
            items: [
              { key: 'cust-inv', label: 'Customer Invoices', onClick: () => setInvoicingTab('customer') },
              { key: 'cust-list', label: 'Customers', onClick: () => setActiveApp('crm') }
            ]
          },
          {
            label: 'Vendors',
            items: [
              { key: 'vend-bill', label: 'Vendor Bills', onClick: () => setInvoicingTab('vendor') },
              { key: 'vend-list', label: 'Vendors', onClick: () => setActiveApp('crm') }
            ]
          },
          {
            label: 'Accounting',
            items: [
              { key: 'jrn', label: 'Journal Entries', onClick: () => setInvoicingTab('journals') },
              { key: 'coa', label: 'Chart of Accounts', onClick: () => setInvoicingTab('coa') }
            ]
          },
          { label: 'Configuration', onClick: () => setActiveApp('settings') }
        ];
      case 'accounting':
        return [
          { label: 'Dashboard', onClick: () => setAccountingTab('dashboard') },
          { label: 'Balance Sheet', onClick: () => setAccountingTab('balance-sheet') },
          { label: 'Journals', onClick: () => setAccountingTab('journals') },
          { label: 'Invoices', onClick: () => setAccountingTab('invoices') },
          { label: 'COA', onClick: () => setAccountingTab('coa') }
        ];
      case 'sales':
        return [
          {
            label: 'Orders',
            items: [
              { key: 'so', label: 'Quotations & Orders', onClick: () => setSalesTab('orders') },
              { key: 'cust', label: 'Customers', onClick: () => setActiveApp('crm') }
            ]
          },
          { label: 'To Invoice', onClick: () => setSalesTab('to-invoice') },
          { label: 'Products', onClick: () => setActiveApp('inventory') }
        ];
      case 'purchase':
        return [
          {
            label: 'Orders',
            items: [
              { key: 'po', label: 'RFQ & Purchase Orders', onClick: () => setActiveApp('purchase') },
              { key: 'vend', label: 'Vendors', onClick: () => setActiveApp('crm') }
            ]
          },
          { label: 'Products', onClick: () => setActiveApp('inventory') }
        ];
      case 'inventory':
        return [
          { label: 'Overview', onClick: () => setActiveApp('inventory') },
          { label: 'Products', onClick: () => setActiveApp('inventory') },
          { label: 'Operations', onClick: () => setActiveApp('sales') }
        ];
      case 'addons':
        return [
          { label: 'Apps', onClick: () => setActiveApp('addons') },
          { label: 'Upgrade to Prime', onClick: () => setActiveApp('settings') }
        ];
      case 'settings':
        return [
          { label: 'Access Groups', onClick: () => setActiveApp('settings') },
          { label: 'Users & Companies', onClick: () => setActiveApp('settings') },
          { label: 'Database Manager', onClick: () => setActiveApp('settings') }
        ];
      case 'ai-chat':
        return [
          { label: 'ERP Report Copilot', onClick: () => setActiveApp('ai-chat') },
          { label: 'Sales Reports', onClick: () => setActiveApp('sales') },
          { label: 'Inventory Reports', onClick: () => setActiveApp('inventory') }
        ];
      default:
        return [];
    }
  }, [activeApp]);

  if (docsOpen) {
    return (
      <ConfigProvider
        theme={{
          algorithm: darkMode ? theme.darkAlgorithm : theme.defaultAlgorithm,
          token: { colorPrimary: '#714B67', borderRadius: 8 }
        }}
      >
        <DocsPortalView
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode((v) => !v)}
          onBackToApp={closeDocsPortal}
          appActionLabel={session ? 'Back to SAKA ERP' : 'Back to Login'}
        />
      </ConfigProvider>
    );
  }

  if (!session || !token) {
    return (
      <LoginView
        onLogin={(s) => {
          localStorage.setItem('saka_session', JSON.stringify(s));
          setSession(s);
        }}
        onOpenDocs={openDocsPortal}
      />
    );
  }

  const handleLogout = () => {
    localStorage.removeItem('saka_session');
    setSession(null);
  };

  const aiChatInstalled = apps.some((a) => a.id === 'ai-chat' && a.isInstalled);

  const commandActions: CommandAction[] = [
    { id: 'home', label: 'Odoo Home App Menu (9-Dots)', category: 'Navigasi', onSelect: () => setActiveApp('home') },
    { id: 'sales', label: 'Sales Orders & Quotations', category: 'Sales (Core)', onSelect: () => { setActiveApp('sales'); setSalesTab('orders'); } },
    { id: 'sales-inv', label: 'Sales: Orders to Invoice', category: 'Sales (Core)', onSelect: () => { setActiveApp('sales'); setSalesTab('to-invoice'); } },
    { id: 'purchase', label: 'Purchase Orders & Goods Receipt', category: 'Purchase (Core)', onSelect: () => setActiveApp('purchase') },
    { id: 'inventory', label: 'Inventory Products & Stock Ledger', category: 'Inventory (Core)', onSelect: () => setActiveApp('inventory') },
    { id: 'invoicing', label: 'Invoicing (Customer Invoices & Vendor Bills)', category: 'Invoicing (Core)', onSelect: () => { setActiveApp('invoicing'); setInvoicingTab('customer'); } },
    { id: 'ai-chat', label: 'SAKA AI Chat (Tanya Laporan ERP Live)', category: 'AI & Analytics', onSelect: () => setActiveApp('ai-chat') },
    { id: 'docs', label: `SAKA Documentation Portal (${SAKA_VERSION})`, category: 'Dokumentasi', onSelect: openDocsPortal },
    { id: 'addons', label: 'SAKA Apps Store (Install / Uninstall)', category: 'Apps', onSelect: () => setActiveApp('addons') },
    { id: 'settings', label: 'Settings, Access Groups, DB Manager & CVE', category: 'SuperAdmin', onSelect: () => setActiveApp('settings') }
  ];

  const appLabelMap: Record<ActiveApp, string> = {
    home: 'Home Menu',
    invoicing: 'Invoicing',
    accounting: 'Accounting (Prime)',
    sales: 'Sales',
    purchase: 'Purchase',
    inventory: 'Inventory',
    crm: 'Contacts',
    'ai-chat': 'SAKA AI Chat',
    addons: 'Apps',
    settings: 'Settings',
    'pos-basic': 'Point of Sale',
    project: 'Project',
    employees: 'Employees',
    mrp: 'Manufacturing (MRP II)',
    consolidation: 'Consolidation',
    studio: 'SAKA Studio',
    insight: 'SAKA Insight BI',
    'indonesia-pack': 'Coretax Indonesia',
    'helpdesk-sign': 'Helpdesk & Sign'
  };

  return (
    <ConfigProvider
      theme={{
        algorithm: darkMode ? theme.darkAlgorithm : theme.defaultAlgorithm,
        token: {
          colorPrimary: '#714B67',
          borderRadius: 8
        }
      }}
    >
      {contextHolder}
      <div
        className={`min-h-screen flex flex-col transition-colors ${
          darkMode ? 'dark bg-[#1b1d24] text-slate-100' : 'bg-slate-50 text-slate-900'
        }`}
      >
        <header
          className={`h-12 px-3 flex items-center justify-between border-b sticky top-0 z-30 ${
            darkMode
              ? 'bg-[#262933] border-slate-700/80 text-slate-100'
              : 'bg-[#1E293B] border-slate-700 text-white'
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <Button
              type="text"
              icon={<AppstoreOutlined className="text-lg text-white" />}
              onClick={() => setActiveApp(activeApp === 'home' ? 'sales' : 'home')}
              title="Home Menu (App Switcher)"
              className="text-white hover:bg-white/10 shrink-0"
            />

            <button
              onClick={() => setActiveApp(activeApp === 'home' ? 'sales' : activeApp)}
              className="font-bold text-sm px-2 py-1 rounded hover:bg-white/10 flex items-center gap-2 shrink-0 text-white whitespace-nowrap"
            >
              <span className="w-5 h-5 rounded bg-[#714B67] flex items-center justify-center text-[11px] font-bold">
                S
              </span>
              {appLabelMap[activeApp]}
            </button>

            <nav className="hidden md:flex items-center gap-1 ml-2">
              {moduleMenus.map((m) =>
                m.items ? (
                  <Dropdown
                    key={m.label}
                    menu={{
                      items: m.items.map((it) => ({
                        key: it.key,
                        label: it.label,
                        onClick: it.onClick
                      }))
                    }}
                  >
                    <button className="px-2.5 py-1 rounded text-xs text-slate-200 hover:bg-white/10 flex items-center gap-1">
                      {m.label} <DownOutlined className="text-[9px]" />
                    </button>
                  </Dropdown>
                ) : (
                  <button
                    key={m.label}
                    onClick={m.onClick}
                    className="px-2.5 py-1 rounded text-xs text-slate-200 hover:bg-white/10"
                  >
                    {m.label}
                  </button>
                )
              )}
            </nav>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <Tag color="purple" className="hidden md:inline-flex font-mono text-[10px] m-0">
              {SAKA_VERSION}
            </Tag>
            <Tag color={editionInfo.edition === 'PRIME' ? 'gold' : 'green'} className="hidden sm:inline-flex font-mono text-[10px] m-0">
              {editionInfo.edition}
            </Tag>

            {aiChatInstalled && (
              <Button
                type="text"
                size="small"
                onClick={() => setAiDrawerOpen(true)}
                icon={<RobotOutlined className="text-indigo-300" />}
                className="text-slate-200 hover:bg-white/10"
                title="SAKA AI Chat (Laporan ERP Live)"
              >
                <span className="hidden sm:inline text-xs font-medium">AI Chat</span>
              </Button>
            )}

            <Button
              type="text"
              size="small"
              onClick={openDocsPortal}
              icon={<BookOutlined className="text-purple-300" />}
              className="text-slate-200 hover:bg-white/10"
              title={`SAKA Documentation (${SAKA_VERSION})`}
            >
              <span className="hidden xl:inline text-xs">Docs</span>
            </Button>

            <Button
              type="text"
              size="small"
              onClick={() => setPaletteOpen(true)}
              icon={<SearchOutlined className="text-slate-200" />}
              className="text-slate-200 hover:bg-white/10 hidden sm:inline-flex"
            >
              <span className="text-[11px] font-mono">Ctrl+K</span>
            </Button>

            <Badge count={auditLogs.length} size="small" offset={[-2, 4]}>
              <Button
                type="text"
                size="small"
                icon={<MessageOutlined className="text-slate-200" />}
                onClick={() => setChatterOpen(true)}
                title="Audit & Chatter"
              />
            </Badge>

            <Badge count={salesOrders.filter((s) => s.status !== 'DELIVERED' && s.status !== 'CANCELLED').length} size="small" offset={[-2, 4]}>
              <Button
                type="text"
                size="small"
                icon={<ClockCircleOutlined className="text-slate-200" />}
                onClick={() => { setActiveApp('sales'); setSalesTab('orders'); }}
                title="Pending Deliveries"
              />
            </Badge>

            <Dropdown
              menu={{
                items: [
                  { key: '1', label: 'Activate Developer Mode (?debug=1)', onClick: () => changeDebugLevel('1') },
                  { key: 'assets', label: 'Developer Mode with Assets (?debug=assets)', onClick: () => changeDebugLevel('assets') },
                  { key: 'tests', label: 'Developer Mode with Tests (?debug=tests)', onClick: () => changeDebugLevel('tests') },
                  { type: 'divider' },
                  { key: 'inspect', label: 'Open Technical Inspector Drawer', onClick: () => setDebugDrawerOpen(true) },
                  { key: 'off', label: 'Deactivate Developer Mode', danger: true, onClick: () => changeDebugLevel('off') }
                ]
              }}
            >
              <Button
                type="text"
                size="small"
                icon={<BugOutlined className={debugLevel !== 'off' ? 'text-amber-400' : 'text-slate-300'} />}
                className="text-xs"
              >
                {debugLevel !== 'off' && (
                  <span className="text-[10px] font-mono text-amber-300 ml-1">debug={debugLevel}</span>
                )}
              </Button>
            </Dropdown>

            {isSuperAdmin && adminOverview && adminOverview.companies.length > 1 ? (
              <Dropdown
                menu={{
                  items: adminOverview.companies.map((c) => ({
                    key: c.id,
                    label: `${c.code} — ${c.name}`,
                    icon: <SwapOutlined />,
                    onClick: () => handleSwitchCompany(c.id)
                  }))
                }}
              >
                <button className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded bg-white/10 hover:bg-white/15 text-xs text-slate-100">
                  <CrownOutlined className="text-amber-400" />
                  <span>{session.user.companyName}</span>
                  <DownOutlined className="text-[9px]" />
                </button>
              </Dropdown>
            ) : (
              <span className="hidden lg:inline-flex items-center px-2 py-1 rounded bg-white/10 text-xs text-slate-200">
                {session.user.companyName}
              </span>
            )}

            <Button
              type="text"
              size="small"
              icon={darkMode ? <SunOutlined className="text-amber-300" /> : <MoonOutlined className="text-slate-200" />}
              onClick={() => setDarkMode((v) => !v)}
              title="Toggle Light / Dark Odoo Theme"
            />

            <Dropdown
              menu={{
                items: [
                  { key: 'role', disabled: true, label: `${session.user.fullName} (${session.user.role})` },
                  { key: 'apps', label: 'SAKA Apps Store', onClick: () => setActiveApp('addons') },
                  { key: 'docs', label: `Documentation (${SAKA_VERSION})`, icon: <BookOutlined />, onClick: openDocsPortal },
                  { key: 'settings', label: 'Settings, Access Groups & DB Manager', onClick: () => setActiveApp('settings') },
                  { type: 'divider' },
                  { key: 'logout', label: 'Log Out', icon: <LogoutOutlined />, danger: true, onClick: handleLogout }
                ]
              }}
            >
              <button className="flex items-center gap-1.5 px-2 py-1 rounded hover:bg-white/10 text-xs">
                <span className="w-6 h-6 rounded-full bg-indigo-600 text-white font-bold flex items-center justify-center text-[11px]">
                  {session.user.fullName.charAt(0)}
                </span>
                <Tag color={isSuperAdmin ? 'gold' : 'blue'} className="m-0 text-[10px]">
                  {session.user.role}
                </Tag>
              </button>
            </Dropdown>
          </div>
        </header>

        <main className="flex-1 p-5 max-w-[1440px] w-full mx-auto">
          {activeApp === 'home' && (
            <AppLauncherView
              apps={apps}
              debugLevel={debugLevel}
              onSelectApp={openAppByDescriptor}
              onOpenAppsStore={() => setActiveApp('addons')}
              onOpenDocs={openDocsPortal}
            />
          )}

          {activeApp === 'invoicing' && (
            <InvoicingView
              token={token}
              subTab={invoicingTab}
              onChangeSubTab={setInvoicingTab}
              invoices={invoices}
              partners={partners}
              accounts={accounts}
              journals={journals}
              debugLevel={debugLevel}
              onRefresh={loadAll}
              onMessage={showMessage}
            />
          )}

          {activeApp === 'accounting' && (
            <AccountingView
              token={token}
              subTab={accountingTab}
              onChangeSubTab={setAccountingTab}
              dashboard={accDash}
              balanceSheet={balanceSheet}
              accounts={accounts}
              journals={journals}
              invoices={invoices}
              debugLevel={debugLevel}
              onNavigateSales={() => { setActiveApp('sales'); setSalesTab('orders'); }}
              onNavigatePurchase={() => setActiveApp('purchase')}
              onMessage={showMessage}
            />
          )}

          {activeApp === 'sales' && (
            <SalesView
              token={token}
              subTab={salesTab}
              onChangeSubTab={setSalesTab}
              orders={salesOrders}
              partners={partners}
              items={items}
              warehouses={warehouses}
              debugLevel={debugLevel}
              onRefresh={loadAll}
              onOpenInvoiceInInvoicing={() => { setActiveApp('invoicing'); setInvoicingTab('customer'); }}
              onMessage={showMessage}
            />
          )}

          {activeApp === 'purchase' && (
            <PurchaseView
              token={token}
              orders={purchaseOrders}
              partners={partners}
              items={items}
              warehouses={warehouses}
              debugLevel={debugLevel}
              onRefresh={loadAll}
              onMessage={showMessage}
            />
          )}

          {activeApp === 'inventory' && (
            <InventoryView
              token={token}
              balances={balances}
              ledgers={ledgers}
              warehouses={warehouses}
              debugLevel={debugLevel}
              onRefresh={loadAll}
              onMessage={showMessage}
            />
          )}

          {activeApp === 'crm' && (
            <PartnersView
              token={token}
              partners={partners}
              debugLevel={debugLevel}
              onRefresh={loadAll}
              onMessage={showMessage}
            />
          )}

          {activeApp === 'addons' && (
            <AppsStoreView
              token={token}
              edition={editionInfo.edition}
              primePluginLoaded={editionInfo.primePluginLoaded}
              apps={apps}
              addons={addons}
              debugLevel={debugLevel}
              canManageApps={canManageApps}
              onRefresh={loadAll}
              onOpenApp={openAppByDescriptor}
              onOpenPrimeSettings={() => setActiveApp('settings')}
              onMessage={showMessage}
            />
          )}

          {activeApp === 'settings' && (
            <SettingsAdminView
              token={token}
              isSuperAdmin={isSuperAdmin}
              activeCompanyId={session.user.companyId}
              edition={editionInfo.edition}
              primePluginLoaded={editionInfo.primePluginLoaded}
              adminOverview={adminOverview}
              policy={secPolicy}
              debugLevel={debugLevel}
              onChangeDebugLevel={changeDebugLevel}
              onSwitchCompany={handleSwitchCompany}
              onDatabaseSwitched={handleLogout}
              onRefresh={loadAll}
              onMessage={showMessage}
            />
          )}

          {activeApp === 'ai-chat' && (
            <AiChatView
              token={token}
              companyName={session.user.companyName}
              edition={editionInfo.edition}
              debugLevel={debugLevel}
              onMessage={showMessage}
            />
          )}

          {(activeApp === 'mrp' ||
            activeApp === 'consolidation' ||
            activeApp === 'studio' ||
            activeApp === 'insight' ||
            activeApp === 'indonesia-pack' ||
            activeApp === 'helpdesk-sign') && (
            <PrimeWorkspaceView
              token={token}
              moduleKind={activeApp}
              debugLevel={debugLevel}
              onBackToApps={() => setActiveApp('addons')}
              onMessage={showMessage}
            />
          )}

          {(activeApp === 'pos-basic' || activeApp === 'project' || activeApp === 'employees') && (
            <Card
              title={`${appLabelMap[activeApp]} (Installed Community Module)`}
              extra={<Button size="small" onClick={() => setActiveApp('addons')}>Manage in SAKA Apps</Button>}
            >
              <p className="text-sm text-slate-400">
                Modul <strong>{appLabelMap[activeApp]}</strong> aktif karena telah diinstal melalui{' '}
                <strong>SAKA Apps Store</strong>. Anda dapat menggunakannya atau meng-uninstall kapan saja dari menu
                Apps.
              </p>
            </Card>
          )}
        </main>

        <CommandPalette
          open={paletteOpen}
          onClose={() => setPaletteOpen(false)}
          actions={commandActions}
          stocks={balances}
          onNavigateInventory={() => setActiveApp('inventory')}
        />

        <DebugDrawer
          open={debugDrawerOpen}
          onClose={() => setDebugDrawerOpen(false)}
          debugLevel={debugLevel}
          debugInfo={debugInfo}
          onChangeDebugLevel={changeDebugLevel}
          onReloadDebugInfo={loadDebugInfo}
        />

        <Drawer
          title="Audit Trail & Chatter"
          placement="right"
          width={420}
          open={chatterOpen}
          onClose={() => setChatterOpen(false)}
        >
          <Timeline
            items={auditLogs.slice(0, 20).map((log) => ({
              children: (
                <div className="text-xs">
                  <div className="font-semibold">{log.action}</div>
                  <div className="text-slate-400">{log.detail || log.entityName}</div>
                  <div className="text-[10px] font-mono text-slate-500">{log.createdAt}</div>
                </div>
              )
            }))}
          />
        </Drawer>

        <Drawer
          title={
            <div className="flex items-center gap-2">
              <RobotOutlined className="text-indigo-400" />
              <span>SAKA AI Chat (Live ERP Copilot)</span>
              <Tag color={editionInfo.edition === 'PRIME' ? 'gold' : 'green'} className="m-0">
                {editionInfo.edition}
              </Tag>
            </div>
          }
          placement="right"
          width={640}
          open={aiDrawerOpen}
          onClose={() => setAiDrawerOpen(false)}
        >
          <AiChatView
            token={token}
            companyName={session.user.companyName}
            edition={editionInfo.edition}
            debugLevel={debugLevel}
            compact
            onMessage={showMessage}
          />
        </Drawer>
      </div>
    </ConfigProvider>
  );
}

export default App;
