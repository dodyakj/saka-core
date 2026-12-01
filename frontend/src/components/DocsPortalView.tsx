import React, { useMemo, useState } from 'react';
import { Alert, Button, Card, Input, Space, Table, Tag } from 'antd';
import {
  ArrowLeftOutlined,
  BookOutlined,
  BugOutlined,
  CloudServerOutlined,
  CodeOutlined,
  DatabaseOutlined,
  HomeOutlined,
  LeftOutlined,
  RightOutlined,
  RobotOutlined,
  SafetyCertificateOutlined,
  SearchOutlined,
  SettingOutlined
} from '@ant-design/icons';

export const SAKA_VERSION = 'SAKABETA0.1';

interface DocArticle {
  id: string;
  section: 'user' | 'developer' | 'admin' | 'security';
  sectionLabel: string;
  title: string;
  odooRef: string;
  summary: string;
  highlights: string[];
  sections: {
    heading: string;
    body: string;
    code?: string;
    table?: { columns: string[]; rows: Record<string, string>[] };
    note?: string;
  }[];
}

const DOC_ARTICLES: DocArticle[] = [
  {
    id: 'release-notes',
    section: 'user',
    sectionLabel: 'Getting Started',
    title: 'SAKABETA0.1 Release Notes & Overview',
    odooRef: 'Odoo 19.0 / 20.0 Parity Release',
    summary:
      'SAKA ERP SAKABETA0.1 adalah rilis Beta pertama dengan arsitektur Dual-Repository (SAKA Core Open Edition & SAKA Prime Enterprise), antarmuka Odoo 19/20 inline autosave form, Developer Mode field inspector (?debug=1), Database Manager (/web/database/manager), dan SAKA AI Chat.',
    highlights: [
      'Version Tag: SAKABETA0.1',
      'Core Edition (Gratis): Sales, Purchase, Inventory, Invoicing, CRM & Partners, SAKA AI Chat, SAKA Apps Store',
      'Prime Edition (RSA-SHA256): Full Accounting (Balance Sheet & Dashboard), MRP II, Consolidation, Studio, Insight BI AI, Indonesia Tax Pack'
    ],
    sections: [
      {
        heading: 'Apa yang Tersedia di SAKABETA0.1',
        body: 'SAKA ERP menyatukan kecepatan .NET 9 Minimal API + PostgreSQL/SQLite dengan ergonomi UI/UX Odoo 19/20. Semua transaksi utama menggunakan Form Sheet inline dengan Autosave otomatis (tanpa modal Edit terpisah), lengkap dengan Debug Field Inspector saat Developer Mode (?debug=1) diaktifkan.',
        table: {
          columns: ['Area', 'Odoo 20.0 Equivalent', 'SAKA Module / Feature', 'Edition'],
          rows: [
            { Area: 'Sales', 'Odoo 20.0 Equivalent': 'Sales + To Invoice', 'SAKA Module / Feature': 'sales (SO, Delivery, To Invoice inside Sales)', Edition: 'CORE (Free)' },
            { Area: 'Purchase', 'Odoo 20.0 Equivalent': 'Purchase (RFQ, PO, Receipt)', 'SAKA Module / Feature': 'purchase (RFQ, Split Proforma, Goods Receipt)', Edition: 'CORE (Free)' },
            { Area: 'Inventory', 'Odoo 20.0 Equivalent': 'Inventory (Products, Quants, Moves)', 'SAKA Module / Feature': 'inventory (Balances RowVersion, Stock Ledger)', Edition: 'CORE (Free)' },
            { Area: 'Invoicing', 'Odoo 20.0 Equivalent': 'Invoicing (CE)', 'SAKA Module / Feature': 'invoicing (Customer Invoice, Vendor Bill, Basic Journals/COA)', Edition: 'CORE (Free)' },
            { Area: 'Accounting', 'Odoo 20.0 Equivalent': 'Accounting (EE)', 'SAKA Module / Feature': 'accounting (Dashboard, Balance Sheet, Consolidation)', Edition: 'PRIME (Licensed)' },
            { Area: 'AI Copilot', 'Odoo 20.0 Equivalent': 'Odoo AI / Ask AI Reports', 'SAKA Module / Feature': 'ai-chat (Natural Language Live ERP Reports)', Edition: 'CORE / PRIME' },
            { Area: 'Apps & DB', 'Odoo 20.0 Equivalent': 'Apps & /web/database/manager', 'SAKA Module / Feature': 'addons + DatabaseManager (Demo/Clean DB)', Edition: 'CORE (System)' }
          ]
        }
      }
    ]
  },
  {
    id: 'user-sales-purchase',
    section: 'user',
    sectionLabel: 'User Docs · Applications',
    title: 'Sales, To Invoice, Purchase & Inventory',
    odooRef: 'Odoo 20.0 · User Docs / Sales & Supply Chain',
    summary:
      'Alur operasional end-to-end mulai dari Quotation (Sales Order), Konfirmasi & Surat Jalan (Auto-Jurnal HPP), menu To Invoice di dalam modul Sales, RFQ/Purchase Order dengan Split Vendor Proforma Preview, hingga mutasi stok real-time.',
    highlights: [
      'Menu To Invoice tetap berada di dalam Sales (tidak loncat ke Accounting)',
      'Edit Sales Order, Purchase Order, Invoice, Partner, dan Produk langsung inline pada Form Sheet dengan Autosave otomatis (650ms debounce + Cloud Save Ctrl+S)',
      'Shortcut Form: Alt+N untuk menambah baris order, Ctrl+S untuk flush simpan langsung'
    ],
    sections: [
      {
        heading: '1. Inline Autosave Form View (Odoo 16–20 Behavior)',
        body: 'Saat Anda membuka dokumen berstatus DRAFT (atau menekan + New / New RFQ), semua field (Customer/Vendor, Warehouse, Order Date, dan Order Lines SKU/Qty/Unit Price) langsung dapat diedit di dalam lembaran form tanpa popup Edit modal. Perubahan disinkronkan otomatis ke backend melalui PUT/POST API dengan indikator Saved / Autosaving di header dokumen.',
        note: 'Menekan Confirm, Cancel, atau Back to List saat masih ada perubahan belum tersimpan akan otomatis mem-flush autosave terlebih dahulu sebelum transisi status.'
      },
      {
        heading: '2. Alur Sales → Delivery → Invoicing (Core Free)',
        body: 'Buat Quotation (DRAFT) → Confirm Sales Order (membuat Surat Jalan DRAFT) → Post Surat Jalan (mengurangi stok & membuat jurnal HPP otomatis) → Klik To Invoice pada menu Sales untuk menerbitkan Customer Invoice di modul Invoicing.'
      }
    ]
  },
  {
    id: 'user-invoicing-vs-accounting',
    section: 'user',
    sectionLabel: 'User Docs · Finance',
    title: 'Invoicing (Core) vs Accounting Full EE (Prime)',
    odooRef: 'Odoo 20.0 · Finance / Accounting vs Invoicing',
    summary:
      'Pemisahan lisensi identik dengan Odoo Community vs Enterprise: modul Invoicing (faktur pelanggan, tagihan vendor, pembayaran, daftar jurnal & COA dasar) gratis di SAKA Core, sedangkan Accounting Dashboard & Balance Sheet penuh berada di SAKA Prime.',
    highlights: [
      'Invoicing (invoicing) = CORE (Free & Terinstal Default)',
      'Accounting (accounting) = PRIME (RequiresPrimeEdition FULL_ACCOUNTING)',
      'Ekspor CSV aman dilengkapi mitigasi Formula Injection (=, +, -, @ prefix escaping)'
    ],
    sections: [
      {
        heading: 'Perbandingan Fitur Finance Core vs Prime',
        body: 'Organisasi yang hanya membutuhkan penagihan dan kontrol piutang/hutang cukup menggunakan SAKA Core (Invoicing). Jika memerlukan laporan Neraca (Balance Sheet), Dashboard Akuntansi real-time, e-Faktur/CoreTax Indonesia, dan konsolidasi multi-perusahaan, aktifkan lisensi SAKA Prime.',
        table: {
          columns: ['Fitur', 'SAKA Core (Invoicing)', 'SAKA Prime (Accounting EE)'],
          rows: [
            { Fitur: 'Customer Invoices & Vendor Bills', 'SAKA Core (Invoicing)': 'Tersedia (Gratis)', 'SAKA Prime (Accounting EE)': 'Tersedia' },
            { Fitur: 'Register Payment & CSV Aman', 'SAKA Core (Invoicing)': 'Tersedia (Gratis)', 'SAKA Prime (Accounting EE)': 'Tersedia' },
            { Fitur: 'Accounting Dashboard & Balance Sheet', 'SAKA Core (Invoicing)': 'Terkunci (Prime)', 'SAKA Prime (Accounting EE)': 'Aktif Penuh' },
            { Fitur: 'Multi-Company Consolidation & CoreTax', 'SAKA Core (Invoicing)': 'Terkunci (Prime)', 'SAKA Prime (Accounting EE)': 'Aktif Penuh' }
          ]
        }
      }
    ]
  },
  {
    id: 'user-ai-chat',
    section: 'user',
    sectionLabel: 'User Docs · Productivity & AI',
    title: 'SAKA AI Chat (Live ERP Report Copilot)',
    odooRef: 'Odoo 20.0 · AI & Reporting Assistant',
    summary:
      'Modul SAKA AI Chat (ai-chat) memungkinkan pengguna menanyakan laporan Sales, To Invoice, Purchase, Saldo Stok & Low-Stock, Faktur Belum Lunas, Neraca/Jurnal, dan Audit Trail dalam bahasa natural langsung dari App Launcher atau Drawer Topbar.',
    highlights: [
      'Endpoint: POST /api/ai/chat dilindungi Tenant Guard, Installed Module check, dan RBAC per laporan',
      'Mengembalikan narasi ringkas + KPI Statistic Cards + Tabel Interaktif + Suggested Follow-ups',
      'Tersedia juga endpoint Prime POST /api/prime/insight/ai-chat untuk analitik lanjutan Insight BI'
    ],
    sections: [
      {
        heading: 'Contoh Pertanyaan yang Didukung',
        body: 'AI Chat memetakan intent pertanyaan Anda ke query EF Core real-time yang terisolasi berdasarkan CompanyId dan hak akses (permissions) pengguna yang sedang login:',
        code: `POST /api/ai/chat
Authorization: Bearer <jwt_token>
Content-Type: application/json

{
  "message": "Ringkasan penjualan & order To Invoice bulan ini"
}`
      },
      {
        heading: 'Keamanan & Isolasi Data AI Chat',
        body: 'Pengguna tanpa izin sales.order.read, purchase.order.read, inventory.stock.read, atau invoicing.invoice.read tidak akan menerima data pada domain tersebut (cross-tenant & RBAC-safe secara bawaan).',
        note: 'Modul ai-chat dapat di-install atau di-uninstall kapan saja dari SAKA Apps Store oleh Admin/SuperAdmin.'
      }
    ]
  },
  {
    id: 'dev-architecture',
    section: 'developer',
    sectionLabel: 'Developer · Architecture',
    title: 'Dual-Repository Architecture (saka-core & saka-prime)',
    odooRef: 'Odoo 20.0 · Developer / Server Framework',
    summary:
      'SAKA memisahkan kode Open Core (saka-core) dari modul komersial tertutup (saka-prime). Core hanya menyimpan RSA Public Key untuk verifikasi lisensi, sedangkan Private Key penandatangan lisensi hanya ada di saka-prime.',
    highlights: [
      'Backend: ASP.NET Core .NET 9 Minimal API + Entity Framework Core 9 (PostgreSQL 16+ / SQLite)',
      'Frontend: React 18 + TypeScript + Vite + Ant Design + Recharts + Lucide + Tailwind CSS',
      'Plugin Loading: Saka.Core.Api memindai DLL eksternal dari Plugins:Directory saat startup'
    ],
    sections: [
      {
        heading: 'Struktur Direktori & Modul',
        body: 'Setiap bounded context diimplementasikan sebagai proyek .NET modular yang mengimplementasikan ISakaModule.',
        code: `SAKA/
├── saka-core/
│   ├── backend/src/
│   │   ├── Saka.SharedKernel/           # Contracts, Attributes, Module Catalog
│   │   ├── Saka.Core.Infrastructure/    # SakaDbContext, Seeder, RSA Verifier, DB Manager
│   │   ├── Saka.Core.Api/               # Host, Security Gate, SPA Fallback, Swagger
│   │   └── Modules/
│   │       ├── Saka.Modules.Identity/   # Auth, Users, Access Groups (ir.model.access)
│   │       ├── Saka.Modules.Commercial/ # Sales, Purchase, Partners
│   │       ├── Saka.Modules.Inventory/  # Warehouses, Items, RowVersion Stock, Ledger
│   │       ├── Saka.Modules.Accounting/ # Invoicing (Core) + Prime Accounting Gate
│   │       └── Saka.Modules.AiChat/     # SAKA AI Chat ERP Report Copilot
│   └── frontend/                        # React + Vite + AntD Web UI -> wwwroot
└── saka-prime/
    └── backend/src/
        ├── Saka.Prime.Module/           # Dynamic plugin entry
        ├── Saka.Prime.Insight/          # Insight BI AI endpoint (/api/prime/insight/ai-chat)
        └── Saka.Prime.Manufacturing/    # MRP II`
      }
    ]
  },
  {
    id: 'dev-debug-fields',
    section: 'developer',
    sectionLabel: 'Developer · Developer Mode',
    title: 'Developer Mode (?debug=1) & Technical Field Inspector',
    odooRef: 'Odoo 20.0 · Developer Mode / Inspect Field Attributes',
    summary:
      'Mengaktifkan ?debug=1, ?debug=assets, atau ?debug=tests pada URL membuka inspektor teknis identik Odoo Developer Mode: setiap label field dan kolom tabel menampilkan nama field teknis, object/model Odoo, tabel DB, kolom, tipe data, dan relasinya.',
    highlights: [
      '?debug=1: Menampilkan badge model, nama teknis field di samping label, dan Tooltip teknis Odoo saat hover',
      '?debug=assets: Membuka daftar Vite JS/CSS asset bundles & .NET Assemblies yang aktif pada Debug Drawer',
      '?debug=tests: Menampilkan diagnosa penyedia DB, Edition Gate, dan status kontrol keamanan'
    ],
    sections: [
      {
        heading: 'Pemetaan Field & Object Utama (Odoo ↔ SAKA DB)',
        body: 'Gunakan tabel referensi berikut saat melakukan debugging field di mode ?debug=1:',
        table: {
          columns: ['Odoo Model', 'Field Name', 'Type / Relation', 'SAKA DB Table.Column'],
          rows: [
            { 'Odoo Model': 'sale.order', 'Field Name': 'partner_id', 'Type / Relation': 'many2one (res.partner)', 'SAKA DB Table.Column': 'commercial.sales_orders.partner_id' },
            { 'Odoo Model': 'sale.order', 'Field Name': 'warehouse_id', 'Type / Relation': 'many2one (stock.warehouse)', 'SAKA DB Table.Column': 'commercial.sales_orders.warehouse_id' },
            { 'Odoo Model': 'sale.order', 'Field Name': 'date_order', 'Type / Relation': 'date', 'SAKA DB Table.Column': 'commercial.sales_orders.order_date' },
            { 'Odoo Model': 'sale.order.line', 'Field Name': 'product_uom_qty / price_unit', 'Type / Relation': 'float / monetary', 'SAKA DB Table.Column': 'commercial.sales_order_lines.(qty, unit_price)' },
            { 'Odoo Model': 'purchase.order', 'Field Name': 'partner_id / date_order', 'Type / Relation': 'many2one / date', 'SAKA DB Table.Column': 'commercial.purchase_orders.(partner_id, order_date)' },
            { 'Odoo Model': 'account.move', 'Field Name': 'amount_untaxed / invoice_date_due', 'Type / Relation': 'monetary / date', 'SAKA DB Table.Column': 'commercial.invoices.(subtotal, due_date)' },
            { 'Odoo Model': 'product.template', 'Field Name': 'default_code / list_price', 'Type / Relation': 'char / monetary', 'SAKA DB Table.Column': 'inventory.items.(sku, sales_price)' },
            { 'Odoo Model': 'res.partner', 'Field Name': 'ref / credit_limit', 'Type / Relation': 'char / monetary', 'SAKA DB Table.Column': 'commercial.partners.(code, credit_limit)' }
          ]
        }
      },
      {
        heading: 'Cara Menggunakan <OdooFieldLabel> pada Komponen Baru',
        body: 'Setiap komponen React di SAKA ERP menggunakan OdooFormKit agar konsisten saat Developer Mode diaktifkan:',
        code: `<OdooFieldLabel
  label="Customer"
  model="sale.order"
  field="partner_id"
  type="many2one"
  relation="res.partner"
  dbTable="commercial.sales_orders"
  dbColumn="partner_id"
  required
  debugLevel={debugLevel}
/>`
      }
    ]
  },
  {
    id: 'admin-db-rbac',
    section: 'admin',
    sectionLabel: 'Administration · System & Databases',
    title: 'Database Manager, SuperAdmin & Access Groups',
    odooRef: 'Odoo 20.0 · Administration / Maintain & Security Groups',
    summary:
      'Mengelola multi-database SQLite/PostgreSQL lengkap dengan toggle Load Demo Data di /web/database/manager, konfigurasi System Access Groups (ir.model.access) per model (Read/Write/Create/Delete), serta Install/Uninstall modul di SAKA Apps Store.',
    highlights: [
      'Akses Database Manager di /web/database/manager atau tab Settings → Database Manager',
      'Master Password diatur lewat SAKA_DB_MASTER_PASSWORD di file .env (create, backup .db, duplicate, select, delete)',
      'SUPERADMIN memiliki kontrol penuh Switch Company dan Access Groups; modul Apps dipaksa di level middleware API'
    ],
    sections: [
      {
        heading: 'Opsi Load Demo Data saat Membuat Database',
        body: 'Identik dengan Odoo Database Selector/Manager, saat membuat database baru Anda dapat mencentang Load Demo Data (untuk mengisi perusahaan, gudang, 12 SKU demo, Customer/Vendor, Sales/Purchase order awal) atau mengosongkannya untuk database produksi bersih.',
        note: 'Hanya SuperAdmin/Admin dengan izin module.manage yang dapat melakukan Install/Uninstall modul di SAKA Apps Store.'
      }
    ]
  },
  {
    id: 'security-cve',
    section: 'security',
    sectionLabel: 'Security & Contributing',
    title: 'Security Architecture & Odoo CVE Non-Qualifying Policy',
    odooRef: 'Odoo Security Disclosure (#non-qualifying) Parity',
    summary:
      'SAKA ERP menerapkan standar pengamanan identik dengan Odoo Responsible Disclosure Program (https://www.odoo.com/id_ID/security-report#non-qualifying) untuk mencegah False Positive sekaligus menutup kerentanan berdampak nyata.',
    highlights: [
      'PBKDF2-SHA512 per-user salt hashing + Tenant Isolation via Global Query Filters & JWT Claim Guard',
      'SSRF IPv4/IPv6 loopback/private-range validator pada endpoint webhook',
      'CSV Export Formula Sanitization, Upload Safe-List MIME/Extension, Security Headers (CSP, X-Frame-Options, nosniff)',
      'Public Endpoint Policy: kebijakan #non-qualifying membedakan bug konfigurasi non-eksploitabel vs CVE valid'
    ],
    sections: [
      {
        heading: 'Endpoint Keamanan & Kebijakan Publik',
        body: 'Detail lengkap kebijakan keamanan dapat dilihat melalui API atau tab Settings → Security & CVE Policy di dalam aplikasi:',
        code: `GET /api/security/policy
POST /api/security/validate-webhook   # SSRF Protection check
POST /api/security/validate-upload    # Safe-list extension/size check`
      }
    ]
  }
];

interface Props {
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
  onBackToApp: () => void;
  appActionLabel?: string;
}

export const DocsPortalView: React.FC<Props> = ({
  darkMode = true,
  onToggleDarkMode,
  onBackToApp,
  appActionLabel = 'Open SAKA ERP App'
}) => {
  const [selectedArticleId, setSelectedArticleId] = useState<string>('index');
  const [search, setSearch] = useState('');

  const filteredArticles = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return DOC_ARTICLES;
    return DOC_ARTICLES.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        a.summary.toLowerCase().includes(q) ||
        a.odooRef.toLowerCase().includes(q) ||
        a.highlights.some((h) => h.toLowerCase().includes(q)) ||
        a.sections.some(
          (s) =>
            s.heading.toLowerCase().includes(q) ||
            s.body.toLowerCase().includes(q) ||
            (s.code ?? '').toLowerCase().includes(q)
        )
    );
  }, [search]);

  const activeArticle =
    selectedArticleId === 'index'
      ? null
      : DOC_ARTICLES.find((a) => a.id === selectedArticleId) ?? null;

  const activeIdx = activeArticle ? DOC_ARTICLES.findIndex((a) => a.id === activeArticle.id) : -1;

  const sectionGroups: { key: DocArticle['section']; title: string; icon: React.ReactNode; badge: string }[] = [
    { key: 'user', title: 'User Docs', icon: <BookOutlined className="text-pink-400" />, badge: 'Applications' },
    { key: 'developer', title: 'Developer', icon: <CodeOutlined className="text-cyan-400" />, badge: 'Framework & Debug' },
    { key: 'admin', title: 'Administration', icon: <SettingOutlined className="text-amber-400" />, badge: 'Ops & DB' },
    { key: 'security', title: 'Security & Policy', icon: <SafetyCertificateOutlined className="text-emerald-400" />, badge: 'CVE Policy' }
  ];

  return (
    <div
      className={`min-h-screen flex flex-col ${
        darkMode ? 'bg-[#171923] text-slate-100' : 'bg-slate-50 text-slate-900'
      }`}
    >
      {/* Odoo.com/documentation/20.0 style top navigation bar */}
      <header
        className={`sticky top-0 z-30 border-b px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 ${
          darkMode ? 'bg-[#1f232e] border-slate-700/80' : 'bg-white border-slate-200 shadow-sm'
        }`}
      >
        <div className="flex items-center gap-3">
          <button
            onClick={() => setSelectedArticleId('index')}
            className="flex items-center gap-2 font-bold text-sm hover:opacity-85"
          >
            <span className="w-7 h-7 rounded-lg bg-[#714B67] text-white flex items-center justify-center font-bold">
              S
            </span>
            <span>SAKA Documentation</span>
          </button>

          <Tag color="purple" className="font-mono text-[11px] font-bold m-0">
            {SAKA_VERSION}
          </Tag>
          <span className="hidden md:inline text-[11px] text-slate-400 font-mono">
            /documentation/{SAKA_VERSION} (Odoo 19/20 Parity)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Input
            allowClear
            size="small"
            prefix={<SearchOutlined className="text-slate-400" />}
            placeholder="Search documentation, models, fields..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ width: 260 }}
          />
          {onToggleDarkMode && (
            <Button size="small" onClick={onToggleDarkMode}>
              {darkMode ? 'Light' : 'Dark'}
            </Button>
          )}
          <Button size="small" type="primary" icon={<ArrowLeftOutlined />} onClick={onBackToApp}>
            {appActionLabel}
          </Button>
        </div>
      </header>

      <div className="max-w-[1400px] w-full mx-auto flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 p-5">
        {/* Left Navigation Sidebar */}
        <aside className="lg:col-span-3 space-y-4">
          <Card size="small" className={darkMode ? 'bg-[#1f232e] border-slate-700/80' : ''}>
            <div className="space-y-3">
              <button
                onClick={() => setSelectedArticleId('index')}
                className={`w-full text-left px-2.5 py-1.5 rounded text-xs font-semibold flex items-center gap-2 ${
                  selectedArticleId === 'index'
                    ? 'bg-[#714B67]/25 text-purple-300 border border-[#714B67]/50'
                    : 'hover:bg-slate-700/20'
                }`}
              >
                <HomeOutlined />
                <span>Documentation Home ({SAKA_VERSION})</span>
              </button>

              {sectionGroups.map((grp) => {
                const itemsInGroup = filteredArticles.filter((a) => a.section === grp.key);
                if (itemsInGroup.length === 0) return null;
                return (
                  <div key={grp.key} className="space-y-1">
                    <div className="px-2 pt-2 text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                      {grp.icon}
                      <span>{grp.title}</span>
                    </div>
                    {itemsInGroup.map((art) => (
                      <button
                        key={art.id}
                        onClick={() => setSelectedArticleId(art.id)}
                        className={`w-full text-left px-3 py-1.5 rounded text-xs transition ${
                          selectedArticleId === art.id
                            ? 'bg-indigo-500/20 text-indigo-300 font-semibold border-l-2 border-indigo-400'
                            : 'text-slate-400 hover:text-slate-200 hover:bg-slate-700/20'
                        }`}
                      >
                        {art.title}
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>
          </Card>
        </aside>

        {/* Main Documentation Content Area */}
        <main className="lg:col-span-9 space-y-5">
          {!activeArticle ? (
            <>
              <Card
                className={`border-indigo-500/30 ${
                  darkMode ? 'bg-gradient-to-br from-[#231f33] via-[#1f232e] to-[#1a2234]' : ''
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-2 max-w-2xl">
                    <Space wrap>
                      <Tag color="magenta" className="font-mono font-bold">{SAKA_VERSION}</Tag>
                      <Tag color="blue">Odoo 20.0 Documentation Style</Tag>
                      <Tag color="green">Core (Free) + Prime (EE)</Tag>
                    </Space>
                    <h1 className="text-2xl font-bold tracking-tight m-0">
                      SAKA ERP Documentation Hub
                    </h1>
                    <p className="text-sm text-slate-400 m-0">
                      Dokumentasi resmi pengguna, developer, dan administrator untuk <strong>SAKA ERP ({SAKA_VERSION})</strong>, disusun mengikuti struktur portal <strong>Odoo Documentation 20.0</strong> lengkap dengan panduan Debug Field Inspector, Inline Autosave Forms, SAKA AI Chat, dan Kebijakan Keamanan CVE.
                    </p>
                  </div>
                  <Space wrap>
                    <Button type="primary" onClick={() => setSelectedArticleId('release-notes')}>
                      Baca Release {SAKA_VERSION}
                    </Button>
                    <Button icon={<BugOutlined />} onClick={() => setSelectedArticleId('dev-debug-fields')}>
                      Debug Fields (?debug=1)
                    </Button>
                    <Button icon={<RobotOutlined />} onClick={() => setSelectedArticleId('user-ai-chat')}>
                      SAKA AI Chat Guide
                    </Button>
                  </Space>
                </div>
              </Card>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {sectionGroups.map((grp) => {
                  const groupArticles = filteredArticles.filter((a) => a.section === grp.key);
                  return (
                    <Card
                      key={grp.key}
                      size="small"
                      title={
                        <Space>
                          {grp.icon}
                          <span>{grp.title}</span>
                          <Tag className="text-[10px]">{grp.badge}</Tag>
                        </Space>
                      }
                    >
                      <div className="space-y-2.5">
                        {groupArticles.map((art) => (
                          <div
                            key={art.id}
                            onClick={() => setSelectedArticleId(art.id)}
                            className="p-2.5 rounded-lg border border-slate-700/40 hover:border-indigo-400/60 cursor-pointer transition"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-sm text-indigo-400">{art.title}</span>
                              <RightOutlined className="text-[10px] text-slate-400" />
                            </div>
                            <div className="text-[11px] font-mono text-slate-400 mt-0.5">{art.odooRef}</div>
                            <p className="text-xs text-slate-400 mt-1 mb-0 line-clamp-2">{art.summary}</p>
                          </div>
                        ))}
                      </div>
                    </Card>
                  );
                })}
              </div>

              <Card size="small" title="Quick Feature & Infrastructure Shortcuts">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="p-3 rounded border border-slate-700/40 space-y-1">
                    <div className="font-bold flex items-center gap-1.5">
                      <DatabaseOutlined className="text-indigo-400" /> Database Manager
                    </div>
                    <div className="font-mono text-slate-400">/web/database/manager</div>
                    <div className="text-slate-400">Create Clean DB or Load Demo Data, Backup .db, Duplicate, Select.</div>
                  </div>
                  <div className="p-3 rounded border border-slate-700/40 space-y-1">
                    <div className="font-bold flex items-center gap-1.5">
                      <BugOutlined className="text-amber-400" /> Developer Mode URLs
                    </div>
                    <div className="font-mono text-slate-400">?debug=1 | ?debug=assets | ?debug=tests</div>
                    <div className="text-slate-400">Hover any field label to view Model, DB Column, Type &amp; Relation.</div>
                  </div>
                  <div className="p-3 rounded border border-slate-700/40 space-y-1">
                    <div className="font-bold flex items-center gap-1.5">
                      <CloudServerOutlined className="text-emerald-400" /> Live Report AI Endpoint
                    </div>
                    <div className="font-mono text-slate-400">POST /api/ai/chat</div>
                    <div className="text-slate-400">Tenant-isolated KPI + Table reporting engine in SAKA AI Chat.</div>
                  </div>
                </div>
              </Card>
            </>
          ) : (
            <Card>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b border-slate-700/40 text-xs">
                <Space wrap>
                  <button
                    onClick={() => setSelectedArticleId('index')}
                    className="text-indigo-400 hover:underline"
                  >
                    Documentation ({SAKA_VERSION})
                  </button>
                  <span>/</span>
                  <span className="text-slate-400">{activeArticle.sectionLabel}</span>
                  <span>/</span>
                  <span className="font-semibold">{activeArticle.title}</span>
                </Space>
                <Tag color="blue" className="font-mono text-[10px]">{activeArticle.odooRef}</Tag>
              </div>

              <div className="space-y-5">
                <div>
                  <h1 className="text-xl font-bold mb-2">{activeArticle.title}</h1>
                  <p className="text-sm text-slate-400 leading-relaxed">{activeArticle.summary}</p>
                </div>

                <Card size="small" title="Key Highlights">
                  <ul className="list-disc pl-5 space-y-1 text-xs m-0">
                    {activeArticle.highlights.map((h) => (
                      <li key={h}>{h}</li>
                    ))}
                  </ul>
                </Card>

                {activeArticle.sections.map((sec) => (
                  <div key={sec.heading} className="space-y-2.5 pt-2">
                    <h2 className="text-base font-bold border-b border-slate-700/30 pb-1">
                      {sec.heading}
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-300 leading-relaxed m-0">
                      {sec.body}
                    </p>
                    {sec.note && <Alert type="info" showIcon message={sec.note} />}
                    {sec.table && (
                      <Table
                        size="small"
                        pagination={false}
                        scroll={{ x: true }}
                        rowKey={(_, idx) => `${sec.heading}-${idx}`}
                        dataSource={sec.table.rows}
                        columns={sec.table.columns.map((c) => ({
                          title: c,
                          dataIndex: c,
                          key: c,
                          render: (val: string) => <span className="font-mono text-xs">{val}</span>
                        }))}
                      />
                    )}
                    {sec.code && (
                      <pre className="p-3 rounded-lg bg-slate-950 text-slate-200 border border-slate-800 text-xs font-mono overflow-x-auto m-0">
                        {sec.code}
                      </pre>
                    )}
                  </div>
                ))}

                <div className="pt-4 border-t border-slate-700/40 flex items-center justify-between gap-3">
                  <Button
                    size="small"
                    icon={<LeftOutlined />}
                    onClick={() =>
                      setSelectedArticleId(
                        activeIdx > 0 ? DOC_ARTICLES[activeIdx - 1].id : 'index'
                      )
                    }
                  >
                    {activeIdx > 0 ? DOC_ARTICLES[activeIdx - 1].title : 'Back to Index'}
                  </Button>
                  {activeIdx >= 0 && activeIdx < DOC_ARTICLES.length - 1 && (
                    <Button
                      size="small"
                      type="primary"
                      onClick={() => setSelectedArticleId(DOC_ARTICLES[activeIdx + 1].id)}
                    >
                      {DOC_ARTICLES[activeIdx + 1].title} <RightOutlined />
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          )}
        </main>
      </div>
    </div>
  );
};
