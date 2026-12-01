-- ============================================================================
-- SAKA ERP — PostgreSQL 16+ Core Schema (Blueprint Architecture)
-- Schemas: identity, inventory, accounting, commercial
-- Precision: UUIDv7 primary keys, NUMERIC(18,4) for financial & stock precision
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS identity;
CREATE SCHEMA IF NOT EXISTS inventory;
CREATE SCHEMA IF NOT EXISTS accounting;
CREATE SCHEMA IF NOT EXISTS commercial;

-- ==========================================
-- 1. SCHEMA: IDENTITY & MULTI-TENANCY
-- ==========================================
CREATE TABLE IF NOT EXISTS identity.companies (
    id UUID PRIMARY KEY,
    code VARCHAR(20) UNIQUE NOT NULL,
    name VARCHAR(150) NOT NULL,
    tax_id VARCHAR(50),
    base_currency CHAR(3) NOT NULL DEFAULT 'IDR',
    edition VARCHAR(20) NOT NULL DEFAULT 'CORE',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS identity.branches (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES identity.companies(id),
    code VARCHAR(20) NOT NULL,
    name VARCHAR(150) NOT NULL,
    address TEXT,
    UNIQUE(company_id, code)
);

CREATE TABLE IF NOT EXISTS identity.users (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES identity.companies(id),
    email VARCHAR(150) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    full_name VARCHAR(150) NOT NULL,
    role VARCHAR(40) NOT NULL DEFAULT 'USER',
    permissions_csv TEXT NOT NULL DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS identity.audit_logs (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES identity.companies(id),
    user_id UUID REFERENCES identity.users(id),
    action VARCHAR(80) NOT NULL,
    entity_name VARCHAR(80) NOT NULL,
    entity_id VARCHAR(80) NOT NULL,
    detail TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS identity.installed_modules (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES identity.companies(id),
    module_id VARCHAR(80) NOT NULL,
    is_installed BOOLEAN NOT NULL DEFAULT TRUE,
    version VARCHAR(30) NOT NULL DEFAULT '1.0.0',
    installed_by UUID REFERENCES identity.users(id),
    installed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(company_id, module_id)
);

CREATE TABLE IF NOT EXISTS identity.access_groups (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES identity.companies(id),
    code VARCHAR(60) NOT NULL,
    name VARCHAR(120) NOT NULL,
    category VARCHAR(60) NOT NULL DEFAULT 'Operations',
    permissions_csv TEXT NOT NULL DEFAULT '',
    is_system BOOLEAN NOT NULL DEFAULT FALSE,
    UNIQUE(company_id, code)
);

CREATE TABLE IF NOT EXISTS identity.model_access_rules (
    id UUID PRIMARY KEY,
    group_id UUID NOT NULL REFERENCES identity.access_groups(id) ON DELETE CASCADE,
    model_name VARCHAR(80) NOT NULL,
    can_read BOOLEAN NOT NULL DEFAULT TRUE,
    can_write BOOLEAN NOT NULL DEFAULT FALSE,
    can_create BOOLEAN NOT NULL DEFAULT FALSE,
    can_delete BOOLEAN NOT NULL DEFAULT FALSE,
    UNIQUE(group_id, model_name)
);

CREATE TABLE IF NOT EXISTS identity.user_groups (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
    group_id UUID NOT NULL REFERENCES identity.access_groups(id) ON DELETE CASCADE,
    UNIQUE(user_id, group_id)
);

-- ==========================================
-- 2. SCHEMA: INVENTORY & WAREHOUSE
-- ==========================================
CREATE TABLE IF NOT EXISTS inventory.items (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES identity.companies(id),
    sku VARCHAR(50) NOT NULL,
    name VARCHAR(200) NOT NULL,
    item_type VARCHAR(20) NOT NULL,
    uom VARCHAR(20) NOT NULL,
    costing_method VARCHAR(20) NOT NULL DEFAULT 'AVERAGE',
    standard_cost NUMERIC(18,4) NOT NULL DEFAULT 0,
    sales_price NUMERIC(18,4) NOT NULL DEFAULT 0,
    inventory_account_id UUID,
    cogs_account_id UUID,
    UNIQUE(company_id, sku)
);

CREATE TABLE IF NOT EXISTS inventory.warehouses (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES identity.companies(id),
    branch_id UUID NOT NULL REFERENCES identity.branches(id),
    code VARCHAR(20) NOT NULL,
    name VARCHAR(100) NOT NULL,
    UNIQUE(branch_id, code)
);

CREATE TABLE IF NOT EXISTS inventory.stock_balances (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES identity.companies(id),
    warehouse_id UUID NOT NULL REFERENCES inventory.warehouses(id),
    item_id UUID NOT NULL REFERENCES inventory.items(id),
    qty_on_hand NUMERIC(18,4) NOT NULL DEFAULT 0,
    qty_reserved NUMERIC(18,4) NOT NULL DEFAULT 0,
    average_cost NUMERIC(18,4) NOT NULL DEFAULT 0,
    row_version INT NOT NULL DEFAULT 1,
    UNIQUE(warehouse_id, item_id)
);

CREATE TABLE IF NOT EXISTS inventory.stock_ledgers (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES identity.companies(id),
    warehouse_id UUID NOT NULL REFERENCES inventory.warehouses(id),
    item_id UUID NOT NULL REFERENCES inventory.items(id),
    transaction_date TIMESTAMPTZ NOT NULL,
    reference_type VARCHAR(30) NOT NULL,
    reference_no VARCHAR(50) NOT NULL,
    qty_in NUMERIC(18,4) NOT NULL DEFAULT 0,
    qty_out NUMERIC(18,4) NOT NULL DEFAULT 0,
    unit_cost NUMERIC(18,4) NOT NULL DEFAULT 0,
    balance_qty NUMERIC(18,4) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==========================================
-- 3. SCHEMA: ACCOUNTING & FINANCE
-- ==========================================
CREATE TABLE IF NOT EXISTS accounting.chart_of_accounts (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES identity.companies(id),
    code VARCHAR(30) NOT NULL,
    name VARCHAR(150) NOT NULL,
    account_type VARCHAR(30) NOT NULL,
    is_reconcilable BOOLEAN NOT NULL DEFAULT FALSE,
    parent_id UUID REFERENCES accounting.chart_of_accounts(id),
    UNIQUE(company_id, code)
);

CREATE TABLE IF NOT EXISTS accounting.journal_entries (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES identity.companies(id),
    branch_id UUID NOT NULL REFERENCES identity.branches(id),
    journal_number VARCHAR(50) NOT NULL,
    posting_date DATE NOT NULL,
    reference_doc VARCHAR(50),
    description TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    total_debit NUMERIC(18,4) NOT NULL DEFAULT 0,
    total_credit NUMERIC(18,4) NOT NULL DEFAULT 0,
    created_by UUID NOT NULL REFERENCES identity.users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_balanced_journal CHECK (
        status = 'DRAFT' OR (total_debit = total_credit AND total_debit > 0)
    )
);

CREATE TABLE IF NOT EXISTS accounting.journal_lines (
    id UUID PRIMARY KEY,
    journal_entry_id UUID NOT NULL REFERENCES accounting.journal_entries(id) ON DELETE CASCADE,
    account_id UUID NOT NULL REFERENCES accounting.chart_of_accounts(id),
    partner_id UUID,
    description VARCHAR(255),
    debit NUMERIC(18,4) NOT NULL DEFAULT 0,
    credit NUMERIC(18,4) NOT NULL DEFAULT 0
);

-- ==========================================
-- 4. SCHEMA: SALES & PURCHASING (COMMERCIAL)
-- ==========================================
CREATE TABLE IF NOT EXISTS commercial.partners (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES identity.companies(id),
    code VARCHAR(30) NOT NULL,
    name VARCHAR(150) NOT NULL,
    email VARCHAR(150),
    phone VARCHAR(50),
    is_customer BOOLEAN NOT NULL DEFAULT FALSE,
    is_supplier BOOLEAN NOT NULL DEFAULT FALSE,
    credit_limit NUMERIC(18,4) NOT NULL DEFAULT 0,
    payment_terms_days INT NOT NULL DEFAULT 30,
    UNIQUE(company_id, code)
);

CREATE TABLE IF NOT EXISTS commercial.sales_orders (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES identity.companies(id),
    branch_id UUID NOT NULL REFERENCES identity.branches(id),
    warehouse_id UUID NOT NULL REFERENCES inventory.warehouses(id),
    partner_id UUID NOT NULL REFERENCES commercial.partners(id),
    order_number VARCHAR(50) NOT NULL,
    order_date DATE NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    subtotal NUMERIC(18,4) NOT NULL DEFAULT 0,
    tax_amount NUMERIC(18,4) NOT NULL DEFAULT 0,
    grand_total NUMERIC(18,4) NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(company_id, order_number)
);

CREATE TABLE IF NOT EXISTS commercial.sales_order_lines (
    id UUID PRIMARY KEY,
    sales_order_id UUID NOT NULL REFERENCES commercial.sales_orders(id) ON DELETE CASCADE,
    item_id UUID NOT NULL REFERENCES inventory.items(id),
    qty NUMERIC(18,4) NOT NULL,
    unit_price NUMERIC(18,4) NOT NULL,
    subtotal NUMERIC(18,4) NOT NULL
);

CREATE TABLE IF NOT EXISTS commercial.delivery_orders (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES identity.companies(id),
    branch_id UUID NOT NULL REFERENCES identity.branches(id),
    warehouse_id UUID NOT NULL REFERENCES inventory.warehouses(id),
    sales_order_id UUID NOT NULL REFERENCES commercial.sales_orders(id),
    number VARCHAR(50) NOT NULL,
    delivery_date DATE NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    journal_entry_id UUID REFERENCES accounting.journal_entries(id),
    UNIQUE(company_id, number)
);

CREATE TABLE IF NOT EXISTS commercial.delivery_order_lines (
    id UUID PRIMARY KEY,
    delivery_order_id UUID NOT NULL REFERENCES commercial.delivery_orders(id) ON DELETE CASCADE,
    item_id UUID NOT NULL REFERENCES inventory.items(id),
    item_name VARCHAR(200) NOT NULL,
    qty NUMERIC(18,4) NOT NULL,
    inventory_account_id UUID NOT NULL,
    cogs_account_id UUID NOT NULL
);

CREATE TABLE IF NOT EXISTS commercial.purchase_orders (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES identity.companies(id),
    branch_id UUID NOT NULL REFERENCES identity.branches(id),
    warehouse_id UUID NOT NULL REFERENCES inventory.warehouses(id),
    partner_id UUID NOT NULL REFERENCES commercial.partners(id),
    order_number VARCHAR(50) NOT NULL,
    order_date DATE NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    subtotal NUMERIC(18,4) NOT NULL DEFAULT 0,
    tax_amount NUMERIC(18,4) NOT NULL DEFAULT 0,
    grand_total NUMERIC(18,4) NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(company_id, order_number)
);

CREATE TABLE IF NOT EXISTS commercial.purchase_order_lines (
    id UUID PRIMARY KEY,
    purchase_order_id UUID NOT NULL REFERENCES commercial.purchase_orders(id) ON DELETE CASCADE,
    item_id UUID NOT NULL REFERENCES inventory.items(id),
    qty NUMERIC(18,4) NOT NULL,
    unit_cost NUMERIC(18,4) NOT NULL,
    subtotal NUMERIC(18,4) NOT NULL
);

CREATE TABLE IF NOT EXISTS commercial.goods_receipts (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES identity.companies(id),
    branch_id UUID NOT NULL REFERENCES identity.branches(id),
    warehouse_id UUID NOT NULL REFERENCES inventory.warehouses(id),
    purchase_order_id UUID NOT NULL REFERENCES commercial.purchase_orders(id),
    number VARCHAR(50) NOT NULL,
    receipt_date DATE NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    journal_entry_id UUID REFERENCES accounting.journal_entries(id),
    UNIQUE(company_id, number)
);

CREATE TABLE IF NOT EXISTS commercial.goods_receipt_lines (
    id UUID PRIMARY KEY,
    goods_receipt_id UUID NOT NULL REFERENCES commercial.goods_receipts(id) ON DELETE CASCADE,
    item_id UUID NOT NULL REFERENCES inventory.items(id),
    item_name VARCHAR(200) NOT NULL,
    qty NUMERIC(18,4) NOT NULL,
    unit_cost NUMERIC(18,4) NOT NULL,
    inventory_account_id UUID NOT NULL,
    accrued_payable_account_id UUID NOT NULL
);

CREATE TABLE IF NOT EXISTS commercial.invoices (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES identity.companies(id),
    branch_id UUID NOT NULL REFERENCES identity.branches(id),
    partner_id UUID NOT NULL REFERENCES commercial.partners(id),
    invoice_type VARCHAR(20) NOT NULL,
    invoice_number VARCHAR(50) NOT NULL,
    invoice_date DATE NOT NULL,
    due_date DATE NOT NULL,
    subtotal NUMERIC(18,4) NOT NULL,
    tax_amount NUMERIC(18,4) NOT NULL,
    grand_total NUMERIC(18,4) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    journal_entry_id UUID REFERENCES accounting.journal_entries(id)
);
