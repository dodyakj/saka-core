import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { loadAppSettings } from './appSettings';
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
  BankOutlined,
  BarChartOutlined,
  BookOutlined,
  BugOutlined,
  ClockCircleOutlined,
  DownOutlined,
  LayoutOutlined,
  LogoutOutlined,
  MenuOutlined,
  MessageOutlined,
  MoonOutlined,
  RobotOutlined,
  SearchOutlined,
  SettingOutlined,
  ShopOutlined,
  ShoppingCartOutlined,
  ShoppingOutlined,
  SunOutlined,
  SwapOutlined,
  TeamOutlined,
  WalletOutlined
} from '@ant-design/icons';
import { apiFetch } from './api';
import {
  AccountingDashboardDto,
  AddonDto,
  AdminOverviewDto,
  BalanceSheetDto,
  ChartOfAccount,
  CompanyDto,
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
import { printCompanyFrom, setPrintCompany } from './printReport';
import { Branding, getBranding, loadBranding, onBranding, safeImage } from './branding';
import { APP_MODEL, INVENTORY_SECTION_SLUG, TRANSFER_URL_PREFIX, buildPath, parseInventorySub, parsePath, recIdOf, resolveRecordRef, syncUrl } from './routing';
import { LoginView } from './components/LoginView';
import { CommandAction, CommandPalette } from './components/CommandPalette';
import { AppLauncherView } from './components/AppLauncherView';
import { SalesSubTab, SalesView } from './components/SalesView';
import { PurchaseSubTab, PurchaseView } from './components/PurchaseView';
import { InventorySection, InventoryView } from './components/InventoryView';
import { MODEL_KIND } from './components/TransfersView';
import { InvoicingSubTab, InvoicingView, TYPE_TAB } from './components/InvoicingView';
import { AccountingSubTab, AccountingView } from './components/AccountingView';
import { FinancialReportView, LockDatesView } from './components/FinancialReportView';
import { JournalItemsView } from './components/ReportsViews';
import { PartnersView } from './components/PartnersView';
import { AppsStoreView } from './components/AppsStoreView';
import { SettingsAdminView } from './components/SettingsAdminView';
import { DebugDrawer } from './components/DebugDrawer';
import { AiChatView } from './components/AiChatView';
import { Crumb, MODEL_APP, OPEN_RECORD_EVENT, OpenRecordDetail, PendingRecord, onActiveRecordChange } from './openRecord';
import { buildMenuTree, MenuNode, parseAction, rootForApp, UiMenu } from './menuActions';
import { TechnicalModelsView, TechnicalTarget } from './components/technical/TechnicalModelsView';
import { DocsPortalView, SAKA_VERSION } from './components/DocsPortalView';
import { PrimeWorkspaceView } from './components/PrimeWorkspaceView';
import { MpsView, MrpOverview, MrpPlanning, MrpSettingsView, OeeView, ShopFloorView } from './components/ManufacturingViews';
import { DatabaseManagerView } from './components/DatabaseManagerView';

const DB_MANAGER_PATH = '/web/database/manager';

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
  | 'helpdesk-sign'
  | 'shop-floor';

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

  const [darkMode, setDarkMode] = useState(false);
  const [layoutMode, setLayoutMode] = useState<'horizontal' | 'vertical'>('horizontal');
  // initial screen from the URL: /saka/<app>[/<record id | settings tab>]
  const initialRoute = useMemo(() => parsePath(window.location.pathname), []);
  const [activeApp, setActiveApp] = useState<ActiveApp>(() => (initialRoute.app ?? 'home') as ActiveApp);
  const activeAppRef = useRef(activeApp);
  activeAppRef.current = activeApp;
  const [aiInitialPrompt, setAiInitialPrompt] = useState<string | null>(null);
  const [pendingRecord, setPendingRecord] = useState<PendingRecord | null>(null);
  const [settingsTab, setSettingsTab] = useState(() => (initialRoute.app === 'settings' && initialRoute.sub) || 'home');
  const [activeRecord, setActiveRecord] = useState<Crumb | null>(null);
  /** URL segment of the open record: its short numeric ID (falls back to the UUID). */
  const [recordRef, setRecordRef] = useState<string | null>(null);
  useEffect(() => {
    const off = onActiveRecordChange(setActiveRecord);
    return () => {
      off();
    };
  }, []);
  const [brand, setBrand] = useState<Branding>(getBranding());
  useEffect(() => {
    const off = onBranding(setBrand);
    void loadBranding();
    return () => {
      off();
    };
  }, []);
  const [menus, setMenus] = useState<UiMenu[]>([]);
  /** Technical / model action target: inside Settings, or inside another app (e.g. Contacts → Contact Tags). */
  const [technicalTarget, setTechnicalTarget] = useState<(TechnicalTarget & { app: string }) | null>(null);
  const [salesTab, setSalesTab] = useState<SalesSubTab>('orders');
  const [purchaseTab, setPurchaseTab] = useState<PurchaseSubTab>('rfq');
  const [invoicingTab, setInvoicingTab] = useState<InvoicingSubTab>('customer');
  const [accountingTab, setAccountingTab] = useState<AccountingSubTab>('dashboard');
  const [mrpTab, setMrpTab] = useState('overview');
  const [inventorySection, setInventorySection] = useState<InventorySection>('overview');
  const [inventoryQuick, setInventoryQuick] = useState<string | null>(null);
  const [debugLevel, setDebugLevel] = useState<DebugLevel>(readInitialDebugLevel);
  const invoicesRef = useRef<{ id: string; invoiceType: string }[]>([]);
  useEffect(() => {
    const onOpen = (e: Event) => {
      const { model, id } = (e as CustomEvent<OpenRecordDetail>).detail ?? {};
      const app = model ? MODEL_APP[model] : undefined;
      if (!app && model && id) {
        // config / master model without its own app view (account.tax, uom.uom, …): generic form inside the current app
        const here = activeAppRef.current;
        const t = { target: 'model' as const, value: model, recordId: id, nonce: Date.now() };
        if (here === 'home' || here === 'settings') {
          setActiveApp('settings');
          setSettingsTab('technical');
          setTechnicalTarget({ ...t, app: 'settings' });
        } else setTechnicalTarget({ ...t, app: here });
        return;
      }
      if (!app || id === undefined) return; // id '' = back to the list
      setTechnicalTarget(null); // leave a master form opened from a link
      if (model === 'sale.order') setSalesTab((t) => (t.startsWith('report') ? 'orders' : t));
      if (model === 'purchase.order') setPurchaseTab((t) => (t === 'report' ? 'rfq' : t));
      if (model === 'product.product') setInventorySection((s) => (s === 'moves' ? s : 'products'));
      if (MODEL_KIND[model]) setInventorySection((s) => (s === 'all' || s === MODEL_KIND[model] ? s : MODEL_KIND[model]));
      if (model === 'account.account') setInvoicingTab('coa');
      if (model === 'account.move') {
        const inv = invoicesRef.current.find((i) => i.id === id);
        setInvoicingTab(TYPE_TAB[inv?.invoiceType ?? ''] ?? 'customer');
      }
      setActiveApp(app as ActiveApp);
      setPendingRecord({ model, id, nonce: Date.now() });
    };
    window.addEventListener(OPEN_RECORD_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_RECORD_EVENT, onOpen);
  }, []);
  const [debugDrawerOpen, setDebugDrawerOpen] = useState(false);
  const [chatterOpen, setChatterOpen] = useState(false);
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [docsOpen, setDocsOpen] = useState(() =>
    window.location.pathname.startsWith('/documentation')
  );

  const [dbManagerOpen, setDbManagerOpen] = useState(() =>
    window.location.pathname.startsWith(DB_MANAGER_PATH)
  );

  useEffect(() => {
    const onPop = () => setDbManagerOpen(window.location.pathname.startsWith(DB_MANAGER_PATH));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const openDbManager = useCallback(() => {
    window.history.pushState({}, '', DB_MANAGER_PATH);
    setDbManagerOpen(true);
  }, []);

  const closeDbManager = useCallback(() => {
    window.history.pushState({}, '', '/');
    setDbManagerOpen(false);
  }, []);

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
      apiFetch<UiMenu[]>('/api/menus', token).then(setMenus).catch(() => setMenus([]));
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
      invoicesRef.current = invRes;
      setAccDash(accDashRes);
      setBalanceSheet(bsRes);
      setAdminOverview(admRes);
      setAuditLogs(audRes);
      const coRes = await safeGet<{ companies: CompanyDto[] } | null>('/api/identity/companies', null);
      const current = coRes?.companies.find((c) => c.id === session?.user.companyId) ?? coRes?.companies[0];
      setPrintCompany(current ? printCompanyFrom(current) : null);
      void loadAppSettings(session!.accessToken);
      void loadBranding();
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

  const legacyMenus = useMemo(() => {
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
          {
            label: 'General Settings',
            items: [
              { key: 'home', label: 'Settings', onClick: () => setSettingsTab('home') },
              { key: 'ai', label: 'SAKA-AI', onClick: () => setSettingsTab('ai') },
              { key: 'storage', label: 'Storage (Lampiran)', onClick: () => setSettingsTab('storage') },
              { key: 'general', label: 'Developer Tools & License', onClick: () => setSettingsTab('general') },
              { key: 'security', label: 'Security', onClick: () => setSettingsTab('security') }
            ]
          },
          {
            label: 'Users & Companies',
            items: [
              { key: 'superadmin', label: 'Users', onClick: () => setSettingsTab('superadmin') },
              { key: 'companies', label: 'Companies', onClick: () => setSettingsTab('companies') },
              { key: 'groups', label: 'Access Groups', onClick: () => setSettingsTab('groups') }
            ]
          },
          { label: 'Database Manager', onClick: openDbManager },
          ...(debugLevel !== 'off'
            ? [
                {
                  label: 'Technical',
                  items: [{ key: 'technical', label: 'Models (ir.model)', onClick: () => setSettingsTab('technical') }]
                }
              ]
            : [])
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
  }, [activeApp, openDbManager, debugLevel]);

  useEffect(() => {
    setTechnicalTarget((t) => (t && t.app !== activeApp ? null : t));
  }, [activeApp]);

  // ---- ir.ui.menu: data-driven submenu (falls back to legacyMenus when /api/menus is unavailable) ----
  const menuTree = useMemo(() => buildMenuTree(menus, debugLevel !== 'off'), [menus, debugLevel]);
  const runMenu = useCallback(
    (node: MenuNode, fromApp?: string) => {
      const a = parseAction(node.action);
      const ctxApp = fromApp ?? activeApp; // app the menu belongs to (search results run from anywhere)
      setTechnicalTarget(null);
      if (fromApp && fromApp !== 'home') setActiveApp(fromApp as ActiveApp);
      switch (a.kind) {
        case 'app':
          setActiveApp(a.app as ActiveApp);
          if (a.app === 'mrp') setMrpTab('overview');
          break;
        case 'mrp':
          setActiveApp('mrp');
          setMrpTab(a.tab || 'overview');
          break;
        case 'sales':
          setActiveApp('sales');
          setSalesTab(a.tab as SalesSubTab);
          break;
        case 'purchase':
          setActiveApp('purchase');
          setPurchaseTab((a.tab || 'rfq') as PurchaseSubTab);
          break;
        case 'invoicing':
          setActiveApp('invoicing');
          setInvoicingTab(a.tab as InvoicingSubTab);
          break;
        case 'accounting':
          setActiveApp('accounting');
          setAccountingTab(a.tab as AccountingSubTab);
          break;
        case 'inventory':
          setActiveApp('inventory');
          setInventorySection((a.tab || 'overview') as InventorySection);
          setInventoryQuick(null);
          break;
        case 'settings':
          setActiveApp('settings');
          setSettingsTab(a.tab);
          break;
        case 'technical': {
          const t = { target: a.target, value: a.value, label: node.name, nonce: Date.now() };
          if (ctxApp === 'settings' || ctxApp === 'home' || a.target !== 'model') {
            setActiveApp('settings');
            setSettingsTab('technical');
            setTechnicalTarget({ ...t, app: 'settings' });
          } else {
            setTechnicalTarget({ ...t, app: ctxApp });
          }
          break;
        }
        case 'dbmanager':
          openDbManager();
          break;
      }
    },
    [activeApp, openDbManager]
  );
  /** Run an action key from a custom screen (Manufacturing overview, shop floor…) as if it were a menu. */
  const runAction = useCallback(
    (action: string, label: string) =>
      runMenu({ action, name: label, id: action, xmlId: action, sequence: 0, module: 'mrp', edition: 'PRIME', debugOnly: false, children: [] }, 'mrp'),
    [runMenu]
  );
  /** Every menu with an action, with its path ("Invoicing / Configuration / Chart of Accounts"), for search. */
  const menuEntries = useMemo(() => {
    const out: { id: string; label: string; path: string; app: string; node: MenuNode }[] = [];
    const walk = (n: MenuNode, trail: string[], app: string) => {
      const path = [...trail, n.name];
      if (n.action && n.children.length === 0) out.push({ id: n.id, label: n.name, path: path.join(' / '), app, node: n });
      n.children.forEach((c) => walk(c, path, app));
    };
    menuTree.forEach((root) => {
      const a = parseAction(root.action);
      root.children.forEach((c) => walk(c, [root.name], a.kind === 'app' ? a.app : 'home'));
    });
    return out;
  }, [menuTree]);

  const moduleMenus = useMemo(() => {
    const root = rootForApp(menuTree, activeApp);
    if (!root) return menus.length ? [] : legacyMenus;
    return root.children.map((l2) =>
      l2.children.length
        ? {
            label: l2.name,
            items: l2.children.map((l3) =>
              l3.children.length
                ? {
                    key: l3.id,
                    type: 'group' as const,
                    label: l3.name,
                    children: l3.children.map((l4) => ({ key: l4.id, label: l4.name, onClick: () => runMenu(l4) }))
                  }
                : { key: l3.id, label: l3.name, onClick: () => runMenu(l3) }
            )
          }
        : { label: l2.name, onClick: () => runMenu(l2) }
    );
  }, [menuTree, activeApp, menus.length, legacyMenus, runMenu]);

  // ---- URL ⇄ screen ----
  useEffect(() => {
    if (docsOpen || dbManagerOpen) return;
    if (!session) {
      syncUrl('/saka/login', true);
      return;
    }
    const recordOpen = !!activeRecord && MODEL_APP[activeRecord.model] === activeApp;
    if (recordOpen && recordRef === null) return; // wait for the numeric ID (one history entry)
    const recordId = recordOpen ? recordRef : null;
    const sub =
      activeApp === 'settings'
        ? settingsTab !== 'home' ? settingsTab : null
        : activeApp === 'inventory' && !recordId
          ? INVENTORY_SECTION_SLUG[inventorySection] ?? null
          : recordId;
    syncUrl(buildPath(activeApp, sub), window.location.pathname === '/saka/login' || window.location.pathname === '/');
  }, [session, activeApp, activeRecord, recordRef, settingsTab, inventorySection, docsOpen, dbManagerOpen]);

  // numeric ID of the open record for the URL
  useEffect(() => {
    setRecordRef(null);
    if (!activeRecord || !session) return;
    let alive = true;
    const prefix = TRANSFER_URL_PREFIX[activeRecord.model];
    void recIdOf(session.accessToken, activeRecord.model, activeRecord.id).then(
      (n) => alive && setRecordRef(prefix ? `${prefix}-${n ?? activeRecord.id}` : n ? String(n) : activeRecord.id)
    );
    return () => {
      alive = false;
    };
  }, [activeRecord, session]);

  // open the record named in the URL (/saka/sale/12) once signed in
  const openFromUrl = useCallback(
    async (app: string, sub: string | null) => {
      let model = APP_MODEL[app];
      if (!model || !session) return;
      if (app === 'inventory' && !sub) {
        setInventorySection('overview');
        return;
      }
      if (app === 'inventory' && sub) {
        const r = parseInventorySub(sub);
        if (r.section) {
          setInventorySection(r.section as InventorySection);
          return;
        }
        model = r.model!;
        sub = r.ref!;
        if (MODEL_KIND[model]) setInventorySection((s) => (s === 'all' ? s : MODEL_KIND[model]));
        else setInventorySection('products');
      }
      if (!sub) {
        setPendingRecord({ model, id: '', nonce: Date.now() });
        return;
      }
      const id = await resolveRecordRef(session.accessToken, model, sub);
      if (id) setPendingRecord({ model, id, nonce: Date.now() });
    },
    [session]
  );
  const initialOpened = useRef(false);
  useEffect(() => {
    if (!session || initialOpened.current) return;
    initialOpened.current = true;
    if (initialRoute.app && initialRoute.sub && initialRoute.app !== 'settings') void openFromUrl(initialRoute.app, initialRoute.sub);
    else if (initialRoute.app === 'inventory' && !initialRoute.sub) setInventorySection('overview');
  }, [session, initialRoute, openFromUrl]);

  useEffect(() => {
    const onPop = () => {
      const r = parsePath(window.location.pathname);
      if (!r.app) return;
      setActiveApp(r.app as ActiveApp);
      if (r.app === 'settings') setSettingsTab(r.sub || 'home');
      else void openFromUrl(r.app, r.sub);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [openFromUrl]);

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

  if (dbManagerOpen) {
    return (
      <ConfigProvider theme={{ algorithm: theme.defaultAlgorithm, token: { colorPrimary: '#00A1FF', borderRadius: 10 } }}>
        <div className="min-h-screen bg-[#F8FAFD] text-[#111C2D] p-6">
          <div className="max-w-4xl mx-auto bg-white rounded-2xl border border-[#E0E6EB] p-6 shadow-materialmLg">
            <DatabaseManagerView
              onBackToLogin={closeDbManager}
              onDatabaseSwitched={() => {
                localStorage.removeItem('saka_session');
                setSession(null);
                closeDbManager();
              }}
            />
          </div>
        </div>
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
        onOpenDbManager={openDbManager}
      />
    );
  }

  const handleLogout = () => {
    localStorage.removeItem('saka_session');
    setSession(null);
  };

  const aiChatInstalled = apps.some((a) => a.id === 'ai-chat' && a.isInstalled);

  const commandActions: CommandAction[] = [
    { id: 'home', label: 'Home App Menu (9-Dots)', category: 'Navigasi', onSelect: () => setActiveApp('home') },
    { id: 'sales', label: 'Sales Orders & Quotations', category: 'Sales (Core)', onSelect: () => { setActiveApp('sales'); setSalesTab('orders'); } },
    { id: 'sales-inv', label: 'Sales: Orders to Invoice', category: 'Sales (Core)', onSelect: () => { setActiveApp('sales'); setSalesTab('to-invoice'); } },
    { id: 'purchase', label: 'Purchase Orders & Goods Receipt', category: 'Purchase (Core)', onSelect: () => setActiveApp('purchase') },
    { id: 'inventory', label: 'Inventory Products & Stock Ledger', category: 'Inventory (Core)', onSelect: () => setActiveApp('inventory') },
    { id: 'invoicing', label: 'Invoicing (Customer Invoices & Vendor Bills)', category: 'Invoicing (Core)', onSelect: () => { setActiveApp('invoicing'); setInvoicingTab('customer'); } },
    { id: 'ai-chat', label: 'SAKA AI Chat (Tanya Laporan ERP Live)', category: 'AI & Analytics', onSelect: () => setActiveApp('ai-chat') },
    { id: 'docs', label: `SAKA Documentation Portal (${SAKA_VERSION})`, category: 'Dokumentasi', onSelect: openDocsPortal },
    { id: 'addons', label: 'SAKA Apps Store (Install / Uninstall)', category: 'Apps', onSelect: () => setActiveApp('addons') },
    { id: 'settings', label: 'Settings, Access Groups, DB Manager & CVE', category: 'SuperAdmin', onSelect: () => setActiveApp('settings') },
    { id: 'db-manager', label: 'Database Manager (/web/database/manager)', category: 'SuperAdmin', onSelect: openDbManager }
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
    'helpdesk-sign': 'Helpdesk & Sign',
    'shop-floor': 'Shop Floor'
  };

  const primaryNavDefs: { id: ActiveApp; label: string; icon: React.ReactNode; show?: boolean }[] = [
    { id: 'home', label: 'Overview', icon: <AppstoreOutlined /> },
    { id: 'sales', label: 'Sales', icon: <ShoppingOutlined /> },
    { id: 'purchase', label: 'Purchase', icon: <ShoppingCartOutlined /> },
    { id: 'inventory', label: 'Inventory', icon: <ShopOutlined /> },
    { id: 'invoicing', label: 'Invoicing', icon: <WalletOutlined /> },
    { id: 'accounting', label: 'Accounting EE', icon: <BarChartOutlined />, show: editionInfo.edition === 'PRIME' },
    { id: 'crm', label: 'Contacts', icon: <TeamOutlined /> },
    { id: 'ai-chat', label: 'AI Reports', icon: <RobotOutlined />, show: aiChatInstalled },
    { id: 'addons', label: 'Apps Store', icon: <MenuOutlined /> },
    { id: 'settings', label: 'Settings', icon: <SettingOutlined /> }
  ];
  const primaryNavItems = primaryNavDefs.filter((x) => x.show !== false);

  return (
    <ConfigProvider
      theme={{
        algorithm: darkMode ? theme.darkAlgorithm : theme.defaultAlgorithm,
        token: {
          colorPrimary: '#00A1FF',
          borderRadius: 10,
          fontFamily: 'Inter, system-ui, sans-serif',
          ...(darkMode
            ? {
                colorBgLayout: '#111C2D',
                colorBgContainer: '#1A2537',
                colorBorder: '#2A384D'
              }
            : {
                colorBgLayout: '#F8FAFD',
                colorBgContainer: '#FFFFFF',
                colorBorder: '#E0E6EB'
              })
        }
      }}
    >
      {contextHolder}
      <div
        className={`min-h-screen flex flex-col transition-colors ${
          darkMode ? 'dark bg-[#111C2D] text-slate-100' : 'bg-[#F8FAFD] text-[#111C2D]'
        }`}
      >
        {/* Top MaterialM Utility Header */}
        <header
          className={`sticky top-0 z-30 border-b ${
            darkMode
              ? 'bg-[#1A2537] border-slate-700/70 text-slate-100'
              : 'bg-white border-[#E0E6EB] text-[#111C2D]'
          }`}
        >
          <div className="max-w-[1440px] mx-auto px-4 h-14 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <Button
                type="text"
                shape="circle"
                icon={<AppstoreOutlined className="text-base text-[#00A1FF]" />}
                onClick={() => setActiveApp(activeApp === 'home' ? 'sales' : 'home')}
                title="Home App Menu (9-Dots)"
                className="bg-[#00A1FF]/10 hover:bg-[#00A1FF]/20 shrink-0"
              />

              <button
                onClick={() => setActiveApp('home')}
                className="font-bold text-sm px-2 py-1 rounded-full hover:bg-slate-500/10 flex items-center gap-2 shrink-0 whitespace-nowrap"
              >
                {safeImage(brand.logo) ? (
                  <img src={safeImage(brand.logo)!} alt="" className="h-6 max-w-[90px] object-contain" />
                ) : (
                  <span className="w-6 h-6 rounded-lg bg-gradient-to-br from-[#00A1FF] to-[#8965E5] text-white flex items-center justify-center text-xs font-bold shadow-xs">
                    {brand.title.charAt(0).toUpperCase()}
                  </span>
                )}
                <span className="hidden sm:inline">{brand.title}</span>
              </button>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {aiChatInstalled && (
                <Button
                  type="primary"
                  size="small"
                  shape="round"
                  onClick={() => setAiDrawerOpen(true)}
                  icon={<RobotOutlined />}
                  className="bg-gradient-to-r from-[#00A1FF] to-[#8965E5] border-none shadow-xs"
                  title="SAKA AI Chat (Laporan Keuangan & ERP Live)"
                >
                  <span className="hidden sm:inline text-xs font-semibold">AI Chat</span>
                </Button>
              )}

              <Button
                type="text"
                size="small"
                shape="round"
                onClick={() => setPaletteOpen(true)}
                icon={<SearchOutlined />}
                className="hidden sm:inline-flex"
              >
                <span className="text-[11px] font-mono">Ctrl+K</span>
              </Button>

              <div className="flex items-center gap-2.5 px-1">
                <Badge count={auditLogs.length} size="small" overflowCount={99}>
                  <Button
                    type="text"
                    size="small"
                    shape="circle"
                    icon={<MessageOutlined />}
                    onClick={() => setChatterOpen(true)}
                    title="Audit & Chatter"
                  />
                </Badge>

                <Badge count={salesOrders.filter((s) => s.status !== 'DELIVERED' && s.status !== 'CANCELLED').length} size="small" color="#00A1FF">
                  <Button
                    type="text"
                    size="small"
                    shape="circle"
                    icon={<ClockCircleOutlined />}
                    onClick={() => { setActiveApp('sales'); setSalesTab('orders'); }}
                    title="Pending Deliveries"
                  />
                </Badge>
              </div>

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
                  shape="round"
                  icon={<BugOutlined className={debugLevel !== 'off' ? 'text-amber-500' : ''} />}
                  className="text-xs"
                >
                  {debugLevel !== 'off' && (
                    <span className="text-[10px] font-mono text-amber-600 dark:text-amber-300 font-bold ml-1">debug={debugLevel}</span>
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
                  <button
                    className="hidden md:flex items-center gap-1 px-2 py-1 rounded-md hover:bg-slate-500/10 text-xs font-medium transition max-w-[180px]"
                    title={`Perusahaan: ${session.user.companyName} (klik untuk berpindah)`}
                  >
                    <BankOutlined className="text-[#5A6A85] dark:text-slate-400" />
                    <span className="truncate">{session.user.companyName}</span>
                    <DownOutlined className="text-[9px] text-[#5A6A85]" />
                  </button>
                </Dropdown>
              ) : (
                <span className="hidden md:inline-flex items-center gap-1 px-2 py-1 text-xs font-medium max-w-[180px]" title={session.user.companyName}>
                  <BankOutlined className="text-[#5A6A85] dark:text-slate-400" />
                  <span className="truncate">{session.user.companyName}</span>
                </span>
              )}

              <Dropdown
                menu={{
                  items: [
                    {
                      key: 'role',
                      disabled: true,
                      label: (
                        <div className="leading-tight py-0.5">
                          <div className="font-semibold text-[#111C2D] dark:text-slate-100">{session.user.fullName}</div>
                          <div className="text-[11px]">{session.user.email} · {session.user.role}</div>
                        </div>
                      )
                    },
                    { type: 'divider' },
                    { key: 'docs', label: 'Documentation', icon: <BookOutlined />, onClick: openDocsPortal },
                    { key: 'apps', label: 'Apps', icon: <AppstoreOutlined />, onClick: () => setActiveApp('addons') },
                    { key: 'settings', label: 'Settings', icon: <SettingOutlined />, onClick: () => setActiveApp('settings') },
                    { type: 'divider' },
                    {
                      key: 'theme',
                      label: darkMode ? 'Light mode' : 'Dark mode',
                      icon: darkMode ? <SunOutlined /> : <MoonOutlined />,
                      onClick: () => setDarkMode((v) => !v)
                    },
                    {
                      key: 'layout',
                      label: layoutMode === 'horizontal' ? 'Sidebar layout' : 'Horizontal layout',
                      icon: <LayoutOutlined />,
                      onClick: () => setLayoutMode((m) => (m === 'horizontal' ? 'vertical' : 'horizontal'))
                    },
                    { type: 'divider' },
                    { key: 'logout', label: 'Log Out', icon: <LogoutOutlined />, danger: true, onClick: handleLogout }
                  ]
                }}
              >
                <button className="flex items-center p-0.5 rounded-full hover:ring-2 hover:ring-[#00A1FF]/30 transition" title={`${session.user.fullName} (${session.user.role})`}>
                  <span className="w-7 h-7 rounded-full bg-gradient-to-br from-[#00A1FF] to-[#8965E5] text-white font-bold flex items-center justify-center text-xs shadow-xs">
                    {session.user.fullName.charAt(0)}
                  </span>
                </button>
              </Dropdown>
            </div>
          </div>

          {/* Tier 2 MaterialM Horizontal Pill Navigation & Module Submenus */}
          {layoutMode === 'horizontal' && activeApp !== 'home' && (
            <div
              className={`border-t px-4 ${
                darkMode ? 'border-slate-700/60 bg-[#1A2537]/95' : 'border-[#E0E6EB] bg-white/95'
              }`}
            >
              <div key={activeApp} className="saka-subbar max-w-[1440px] mx-auto h-11 flex items-center gap-1 overflow-x-auto">
                <button
                  onClick={() => setActiveApp(activeApp)}
                  className="pr-3 mr-1 text-sm font-semibold text-[#111C2D] dark:text-white whitespace-nowrap border-r border-[#E0E6EB] dark:border-slate-700"
                >
                  {appLabelMap[activeApp]}
                </button>
                {moduleMenus.map((m) =>
                  m.items ? (
                    <Dropdown
                      key={m.label}
                      menu={{
                        items: m.items.map((it) =>
                          'children' in it && it.children
                            ? { key: it.key, type: 'group' as const, label: it.label, children: it.children }
                            : { key: it.key, label: it.label, onClick: 'onClick' in it ? it.onClick : undefined }
                        ),
                        className: 'saka-menu-dropdown'
                      }}
                    >
                      <button className="px-3 py-1.5 rounded-full text-[13px] font-medium text-[#2A3547] dark:text-slate-200 hover:bg-[#00A1FF]/10 hover:text-[#00A1FF] flex items-center gap-1 whitespace-nowrap transition">
                        {m.label} <DownOutlined className="text-[9px]" />
                      </button>
                    </Dropdown>
                  ) : (
                    <button
                      key={m.label}
                      onClick={m.onClick}
                      className="px-3 py-1.5 rounded-full text-[13px] font-medium text-[#2A3547] dark:text-slate-200 hover:bg-[#00A1FF]/10 hover:text-[#00A1FF] whitespace-nowrap transition"
                    >
                      {m.label}
                    </button>
                  )
                )}
              </div>
            </div>
          )}
        </header>

        <div className="flex-1 flex max-w-[1440px] w-full mx-auto">
          {/* Optional MaterialM Dual-Rail Vertical Sidebar Mode */}
          {layoutMode === 'vertical' && (
            <aside
              className={`hidden md:flex shrink-0 border-r ${
                darkMode ? 'border-slate-700/70 bg-[#1A2537]' : 'border-[#E0E6EB] bg-white'
              }`}
            >
              {/* Secondary Navigation Menu Sidebar */}
              <div className="w-52 p-3 space-y-4">
                <div>
                  <div className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-[#5A6A85] dark:text-slate-400">
                    SAKA Workspace
                  </div>
                  <div className="space-y-1">
                    {primaryNavItems.map((nav) => (
                      <button
                        key={nav.id}
                        onClick={() => setActiveApp(nav.id)}
                        className={`w-full text-left px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-2.5 transition ${
                          activeApp === nav.id
                            ? 'bg-[#00A1FF]/12 text-[#00A1FF] font-semibold'
                            : 'text-[#2A3547] dark:text-slate-300 hover:bg-slate-500/10'
                        }`}
                      >
                        {nav.icon}
                        <span>{nav.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {moduleMenus.length > 0 && (
                  <div className="pt-3 border-t border-dashed border-[#E0E6EB] dark:border-slate-700/70">
                    <div className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-[#714B67] dark:text-purple-300">
                      {appLabelMap[activeApp]}
                    </div>
                    <div className="space-y-1">
                      {moduleMenus.map((m) =>
                        m.items ? (
                          <div key={m.label} className="space-y-0.5">
                            <div className="px-2 py-1 text-[11px] font-semibold text-[#5A6A85]">{m.label}</div>
                            {m.items.map((it) => (
                              <button
                                key={it.key}
                                onClick={it.onClick}
                                className="w-full text-left pl-4 pr-2 py-1.5 rounded-lg text-xs text-[#2A3547] dark:text-slate-300 hover:bg-[#00A1FF]/10 hover:text-[#00A1FF]"
                              >
                                • {it.label}
                              </button>
                            ))}
                          </div>
                        ) : (
                          <button
                            key={m.label}
                            onClick={m.onClick}
                            className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-[#2A3547] dark:text-slate-300 hover:bg-[#00A1FF]/10 hover:text-[#00A1FF]"
                          >
                            {m.label}
                          </button>
                        )
                      )}
                    </div>
                  </div>
                )}
              </div>
            </aside>
          )}

          <main className="flex-1 p-5 min-w-0">
          <div key={`${activeApp}-${salesTab}-${purchaseTab}-${invoicingTab}-${accountingTab}-${mrpTab}-${technicalTarget?.app === activeApp && activeApp !== 'settings' ? technicalTarget.nonce : ''}`} className="saka-page">
          {technicalTarget && technicalTarget.app === activeApp && activeApp !== 'settings' ? (
            <TechnicalModelsView token={token} target={technicalTarget} embedded onMessage={showMessage} />
          ) : (<>
          {activeApp === 'home' && (
            <AppLauncherView
              apps={apps}
              debugLevel={debugLevel}
              onSelectApp={openAppByDescriptor}
              menus={menuEntries.map((m) => ({ id: m.id, label: m.label, path: m.path, onOpen: () => runMenu(m.node, m.app) }))}
              onOpenAppsStore={() => setActiveApp('addons')}
              onOpenDocs={openDocsPortal}
            />
          )}

          {activeApp === 'invoicing' && (
            <InvoicingView
              token={token}
              openRecord={pendingRecord?.model === 'account.move' || pendingRecord?.model === 'account.account' ? pendingRecord : null}
              subTab={invoicingTab}
              onChangeSubTab={setInvoicingTab}
              invoices={invoices}
              partners={partners}
              items={items}
              accounts={accounts}
              journals={journals}
              debugLevel={debugLevel}
              onRefresh={loadAll}
              onMessage={showMessage}
            />
          )}

          {activeApp === 'accounting' && accountingTab.startsWith('report/') && (
            <FinancialReportView token={token} code={accountingTab.slice(7)} onMessage={showMessage} />
          )}
          {activeApp === 'accounting' && accountingTab === 'lock-dates' && <LockDatesView token={token} onMessage={showMessage} />}
          {activeApp === 'accounting' && accountingTab === 'journal-items' && <JournalItemsView journals={journals} accounts={accounts} />}
          {activeApp === 'accounting' && accountingTab.startsWith('inv/') && (
            <InvoicingView
              token={token}
              openRecord={pendingRecord?.model === 'account.move' || pendingRecord?.model === 'account.account' ? pendingRecord : null}
              subTab={accountingTab.slice(4) as InvoicingSubTab}
              onChangeSubTab={(t) => setAccountingTab(`inv/${t}`)}
              invoices={invoices}
              partners={partners}
              items={items}
              accounts={accounts}
              journals={journals}
              debugLevel={debugLevel}
              onRefresh={loadAll}
              onMessage={showMessage}
            />
          )}
          {activeApp === 'accounting' && !/^(report\/|inv\/|lock-dates|journal-items)/.test(accountingTab) && (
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
              onOpenInvoicing={() => { setActiveApp('invoicing'); setInvoicingTab('customer'); }}
              onRefresh={loadAll}
              onMessage={showMessage}
            />
          )}

          {activeApp === 'sales' && (
            <SalesView
              token={token}
              openRecord={pendingRecord?.model === 'sale.order' ? pendingRecord : null}
              subTab={salesTab}
              onChangeSubTab={setSalesTab}
              orders={salesOrders}
              partners={partners}
              items={items}
              warehouses={warehouses}
              debugLevel={debugLevel}
              onRefresh={loadAll}
                            onMessage={showMessage}
            />
          )}

          {activeApp === 'purchase' && (
            <PurchaseView
              token={token}
              subTab={purchaseTab}
              openRecord={pendingRecord?.model === 'purchase.order' ? pendingRecord : null}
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
              section={inventorySection}
              quickFilter={inventoryQuick}
              onSection={(sec, quick) => {
                setInventorySection(sec);
                setInventoryQuick(quick ?? null);
              }}
              openRecord={pendingRecord && (pendingRecord.model === 'product.product' || MODEL_KIND[pendingRecord.model]) ? pendingRecord : null}
            />
          )}

          {activeApp === 'crm' && (
            <PartnersView
              token={token}
              openRecord={pendingRecord?.model === 'res.partner' ? pendingRecord : null}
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
              activeTab={settingsTab}
              onChangeTab={setSettingsTab}
              technicalTarget={technicalTarget?.app === 'settings' ? technicalTarget : null}
              onOpenAppsStore={() => setActiveApp('addons')}
            />
          )}

          {activeApp === 'ai-chat' && (
            <AiChatView
              token={token}
              companyName={session.user.companyName}
              edition={editionInfo.edition}
              debugLevel={debugLevel}
              initialPrompt={aiInitialPrompt}
              onConsumeInitialPrompt={() => setAiInitialPrompt(null)}
              onMessage={showMessage}
            />
          )}

          {activeApp === 'mrp' && !(technicalTarget && technicalTarget.app === 'mrp') && (
            <>
              {mrpTab === 'overview' && <MrpOverview token={token} onMessage={showMessage} onAction={runAction} />}
              {mrpTab.startsWith('planning/') && (
                <MrpPlanning token={token} mode={mrpTab === 'planning/workcenter' ? 'workcenter' : 'production'} onMessage={showMessage} onAction={runAction} />
              )}
              {mrpTab === 'mps' && <MpsView token={token} items={items} warehouses={warehouses} onMessage={showMessage} onAction={runAction} />}
              {mrpTab === 'oee' && <OeeView token={token} onMessage={showMessage} onAction={runAction} />}
              {mrpTab === 'settings' && <MrpSettingsView token={token} onMessage={showMessage} onAction={runAction} />}
            </>
          )}
          {activeApp === 'shop-floor' && <ShopFloorView token={token} onMessage={showMessage} onAction={runAction} />}

          {(activeApp === 'consolidation' ||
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
              className="mm-card"
              title={`${appLabelMap[activeApp]} (Installed Community Module)`}
              extra={<Button size="small" shape="round" onClick={() => setActiveApp('addons')}>Manage in SAKA Apps</Button>}
            >
              <p className="text-sm text-[#5A6A85] dark:text-slate-400">
                Modul <strong>{appLabelMap[activeApp]}</strong> aktif karena telah diinstal melalui{' '}
                <strong>SAKA Apps Store</strong>. Anda dapat menggunakannya atau meng-uninstall kapan saja dari menu
                Apps.
              </p>
            </Card>
          )}
          </>)}
          </div>
          </main>
        </div>

        <CommandPalette
          open={paletteOpen}
          onClose={() => setPaletteOpen(false)}
          actions={[
            ...commandActions,
            ...menuEntries.map((m) => ({ id: `menu-${m.id}`, label: m.label, category: m.path, onSelect: () => runMenu(m.node, m.app) }))
          ]}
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
