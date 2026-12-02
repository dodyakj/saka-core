export type DebugLevel = 'off' | '1' | 'assets' | 'tests';

export interface LoginResponse {
  accessToken: string;
  expiresInSeconds: number;
  user: {
    id: string;
    email: string;
    fullName: string;
    role: string;
    isSuperAdmin?: boolean;
    companyId: string;
    companyCode: string;
    companyName: string;
    branchId: string;
    branchName: string;
  };
}

export interface ErpAppDescriptor {
  id: string;
  name: string;
  category: string;
  edition: 'CORE' | 'PRIME';
  featureCode: string;
  description: string;
  tagline: string;
  isFreeInCore: boolean;
  isActive: boolean;
  isInstalled: boolean;
  isSystemCore: boolean;
  version: string;
  author: string;
  dependencies: string[];
  route: string;
}

export interface DatabaseSummaryDto {
  name: string;
  sizeBytes: number;
  lastModified: string;
  isActive: boolean;
  hasDemoData: boolean;
}

export interface AccountingDashboardDto {
  salesJournal: {
    toValidate: number;
    unpaidCount: number;
    unpaidAmount: number;
    lateCount: number;
    series: { label: string; value: number }[];
  };
  purchaseJournal: {
    toValidate: number;
    toPayCount: number;
    toPayAmount: number;
    series: { label: string; value: number }[];
  };
  bankJournal: {
    balance: number;
    lastStatement: number;
    toReconcile: number;
    series: { label: string; value: number }[];
  };
  miscJournal: {
    draftEntries: number;
    postedEntries: number;
    inventoryValue: number;
  };
}

export interface BalanceSheetDto {
  asOfDate: string;
  draftJournalsCount: number;
  assets: {
    bankAndCash: number;
    receivables: number;
    inventory: number;
    totalCurrentAssets: number;
    fixedAssets: number;
    totalAssets: number;
  };
  liabilities: {
    payables: number;
    taxesPayable: number;
    totalCurrentLiabilities: number;
    totalLiabilities: number;
  };
  equity: {
    equityCapital: number;
    currentYearEarnings: number;
    totalEquity: number;
  };
  totalLiabilitiesAndEquity: number;
}

export interface Partner {
  id: string;
  code: string;
  name: string;
  email?: string;
  phone?: string;
  isCustomer: boolean;
  isSupplier: boolean;
  creditLimit: number;
  paymentTermsDays: number;
}

export interface Warehouse {
  id: string;
  code: string;
  name: string;
}

export interface Item {
  id: string;
  sku: string;
  name: string;
  itemType: string;
  uom: string;
  costingMethod: string;
  standardCost: number;
  salesPrice: number;
}

export interface StockBalanceRow {
  id: string;
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  itemId: string;
  sku: string;
  itemName: string;
  itemType: string;
  uom: string;
  standardCost: number;
  salesPrice: number;
  qtyOnHand: number;
  qtyReserved: number;
  averageCost: number;
  stockValue: number;
  rowVersion: number;
}

export interface StockLedgerRow {
  id: string;
  transactionDate: string;
  referenceType: string;
  referenceNo: string;
  warehouseName: string;
  sku: string;
  itemName: string;
  qtyIn: number;
  qtyOut: number;
  unitCost: number;
  balanceQty: number;
}

export interface SalesOrderLineDto {
  id: string;
  itemId: string;
  sku: string;
  itemName: string;
  uom: string;
  qty: number;
  unitPrice: number;
  subtotal: number;
  qtyDelivered?: number;
  qtyInvoiced?: number;
  invoicePolicy?: string;
}

export interface SalesOrderDto {
  id: string;
  orderNumber: string;
  orderDate: string;
  partnerId: string;
  partnerName: string;
  userId?: string | null;
  salespersonName?: string | null;
  warehouseId: string;
  status: string;
  subtotal: number;
  taxAmount: number;
  grandTotal: number;
  invoiceStatus?: string;
  invoiceCount?: number;
  linkedInvoice?: {
    id: string;
    invoiceNumber: string;
    invoiceType?: string;
    status: string;
  } | null;
  deliveryCount?: number;
  deliveryOrder?: {
    id: string;
    number: string;
    status: string;
    journalEntryId?: string;
  } | null;
  lines: SalesOrderLineDto[];
}

export interface PurchaseOrderLineDto {
  id: string;
  itemId: string;
  sku: string;
  itemName: string;
  uom: string;
  qty: number;
  unitCost: number;
  subtotal: number;
}

export interface PurchaseOrderDto {
  id: string;
  orderNumber: string;
  orderDate: string;
  partnerId: string;
  partnerName: string;
  warehouseId: string;
  status: string;
  subtotal: number;
  taxAmount: number;
  grandTotal: number;
  receiptCount?: number;
  billStatus?: string;
  billCount?: number;
  linkedBill?: { id: string; invoiceNumber: string; status: string; invoiceType?: string } | null;
  goodsReceipt?: {
    id: string;
    number: string;
    status: string;
    journalEntryId?: string;
  } | null;
  lines: PurchaseOrderLineDto[];
}

export interface ChartOfAccount {
  id: string;
  code: string;
  name: string;
  accountType: string;
  isReconcilable: boolean;
}

export interface JournalEntryDto {
  id: string;
  journalNumber: string;
  postingDate: string;
  referenceDoc?: string;
  description?: string;
  status: string;
  totalDebit: number;
  totalCredit: number;
  lines: {
    id: string;
    accountId: string;
    debit: number;
    credit: number;
    description?: string;
  }[];
}

export interface InvoiceDto {
  id: string;
  invoiceType: string;
  invoiceNumber: string;
  partnerId: string;
  partnerName: string;
  invoiceDate: string;
  dueDate: string;
  subtotal: number;
  taxAmount: number;
  grandTotal: number;
  status: string;
  sourceDocument?: string;
  lines?: InvoiceLineDto[];
  amountResidual?: number;
  paymentState?: 'not_paid' | 'partial' | 'paid' | 'reversed';
  reversedEntryId?: string | null;
  reversedEntryNumber?: string | null;
  salesOrderId?: string | null;
  purchaseOrderId?: string | null;
  ref?: string | null;
  creditNotes?: { id: string; invoiceNumber: string; status: string; grandTotal: number; applied?: number }[];
  payments?: { id: string; number: string; paymentDate: string; amount: number; memo?: string | null; paymentType: string }[];
}

export interface InvoiceLineDto {
  id: string;
  itemId?: string | null;
  description: string;
  qty: number;
  uom?: string | null;
  unitPrice: number;
  taxRate: number;
  subtotal: number;
}

export interface AddonDto {
  id: string;
  name: string;
  version: string;
  minCoreVersion: string;
  requiredEdition: string;
  category: string;
  license: string;
  author: string;
  description: string;
  schemaName: string;
  dependencies: string[];
  permissions: string[];
  uiSlots: string[];
  isEligible: boolean;
}

export interface SecurityPolicyDto {
  policyVersion: string;
  contact: string;
  triageSlaHours: number;
  referenceStandard: string;
  hardeningControls: string[];
  inScopeCveCategories: string[];
  nonQualifyingCategories: string[];
}

export interface ModelAccessRuleDto {
  id?: string;
  modelName: string;
  canRead: boolean;
  canWrite: boolean;
  canCreate: boolean;
  canDelete: boolean;
}

export interface AccessGroupDto {
  id: string;
  code: string;
  name: string;
  category: string;
  permissionsCsv: string;
  isSystem: boolean;
  rules: ModelAccessRuleDto[];
  userIds: string[];
}

export interface AdminOverviewDto {
  isSuperAdmin: boolean;
  companies: CompanyDto[];
  users: {
    id: string;
    companyId: string;
    email: string;
    fullName: string;
    role: string;
    permissionsCsv: string;
    isActive: boolean;
    groupIds: string[];
  }[];
  groups: AccessGroupDto[];
  installedModulesCount: number;
}

export interface DebugInfoDto {
  debugLevel: string;
  environment: string;
  edition: string;
  dbProvider: string;
  activeCompanyId: string;
  activeUserRole: string;
  primePluginLoaded: boolean;
  models: { model: string; clrType: string; rows: number }[];
  assemblies: { id: string; name: string; edition: string; assembly: string; version: string }[];
  webAssets: string[];
}

export interface AiMetricCard {
  label: string;
  value: string;
  tone?: string | null;
}

export interface AiTablePayload {
  title: string;
  columns: string[];
  rows: Record<string, string>[];
}

export interface AiChatResponse {
  companyName: string;
  edition: 'CORE' | 'PRIME';
  answer: string;
  metrics: AiMetricCard[];
  tables: AiTablePayload[];
  suggestedFollowUps: string[];
  source?: 'llm' | 'rules' | 'saka';
  provider?: string;
  model?: string;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  response?: AiChatResponse;
  error?: string;
}

export interface CompanyDto {
  id: string;
  code: string;
  name: string;
  taxId?: string | null;
  baseCurrency: string;
  edition: string;
  street?: string | null;
  street2?: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
  country?: string | null;
  phone?: string | null;
  mobile?: string | null;
  email?: string | null;
  website?: string | null;
  companyRegistry?: string | null;
  reportFooter?: string | null;
  logo?: string | null;
}
