/* Reporting menus (Sales / Purchase / Invoicing analysis, Journal Items, Invoicing dashboard).
   Line-level records rendered by SakaListView in graph / pivot / list mode. */
import React, { useMemo } from 'react';
import { Tag } from 'antd';
import { formatIDR } from '../api';
import { ChartOfAccount, InvoiceDto, JournalEntryDto, PurchaseOrderDto, SalesOrderDto } from '../types';
import { SakaColumn, SakaListView } from './SakaViewEngine';

const monthOf = (d: string) => new Date(d).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
const thisMonth = (d: string) => d.slice(0, 7) === new Date().toISOString().slice(0, 7);
const thisYear = (d: string) => d.slice(0, 4) === String(new Date().getFullYear());
const money = (n: number) => `Rp ${formatIDR(n)}`;
const moneyCol = <T,>(key: string, title: string, value: (r: T) => number, optional?: 'hide'): SakaColumn<T> => ({
  key,
  title,
  align: 'right',
  sum: true,
  optional,
  value,
  render: (r) => <span className="font-mono">{money(value(r))}</span>,
  formatSum: money
});
const qtyCol = <T,>(key: string, title: string, value: (r: T) => number): SakaColumn<T> => ({
  key,
  title,
  align: 'right',
  sum: true,
  value,
  render: (r) => <span className="font-mono">{value(r).toLocaleString('id-ID')}</span>,
  formatSum: (n) => n.toLocaleString('id-ID')
});

// ------------------------------------------------------------------ Sales
export type SalesReportMode = 'report' | 'report-salesperson' | 'report-product' | 'report-customer';

interface SaleLine {
  id: string;
  orderId: string;
  order: string;
  date: string;
  customer: string;
  salesperson: string;
  product: string;
  status: string;
  qty: number;
  delivered: number;
  invoiced: number;
  untaxed: number;
}

const SALE_STATUS: Record<string, string> = { DRAFT: 'Quotation', SENT: 'Quotation Sent', CONFIRMED: 'Sales Order', DELIVERED: 'Sales Order', CANCELLED: 'Cancelled' };

export const SalesAnalysisView: React.FC<{ orders: SalesOrderDto[]; mode: SalesReportMode; onOpenOrder: (id: string) => void }> = ({ orders, mode, onOpenOrder }) => {
  const rows = useMemo<SaleLine[]>(
    () =>
      orders.flatMap((o) =>
        o.lines.map((l) => ({
          id: l.id,
          orderId: o.id,
          order: o.orderNumber,
          date: o.orderDate,
          customer: o.partnerName,
          salesperson: o.salespersonName ?? '—',
          product: `[${l.sku}] ${l.itemName}`,
          status: SALE_STATUS[o.status] ?? o.status,
          qty: l.qty,
          delivered: l.qtyDelivered ?? 0,
          invoiced: l.qtyInvoiced ?? 0,
          untaxed: l.subtotal
        }))
      ),
    [orders]
  );
  const conf: Record<SalesReportMode, { title: string; groupBy: string[]; view: 'graph' | 'pivot' }> = {
    report: { title: 'Sales Analysis', groupBy: ['month'], view: 'graph' },
    'report-salesperson': { title: 'Sales Analysis by Salesperson', groupBy: ['salesperson'], view: 'graph' },
    'report-product': { title: 'Sales Analysis by Product', groupBy: ['product'], view: 'pivot' },
    'report-customer': { title: 'Sales Analysis by Customer', groupBy: ['customer'], view: 'pivot' }
  };
  const c = conf[mode];
  return (
    <SakaListView<SaleLine>
      key={mode}
      viewId={`sales-analysis-${mode}`}
      title={c.title}
      defaultView={c.view}
      defaultGroupBy={c.groupBy}
      records={rows}
      rowKey={(r) => r.id}
      onOpen={(r) => onOpenOrder(r.orderId)}
      emptyText="Belum ada data penjualan."
      searchFields={[
        { key: 'order', label: 'Order', value: (r) => r.order },
        { key: 'customer', label: 'Customer', value: (r) => r.customer },
        { key: 'product', label: 'Product', value: (r) => r.product },
        { key: 'salesperson', label: 'Salesperson', value: (r) => r.salesperson }
      ]}
      filters={[
        { key: 'quotations', label: 'Quotations', group: 'state', predicate: (r) => r.status.startsWith('Quotation') },
        { key: 'orders', label: 'Sales Orders', group: 'state', predicate: (r) => r.status === 'Sales Order', defaultOn: true },
        { key: 'month', label: 'Bulan ini', group: 'date', predicate: (r) => thisMonth(r.date) },
        { key: 'year', label: 'Tahun ini', group: 'date', predicate: (r) => thisYear(r.date) }
      ]}
      groupBys={[
        { key: 'month', label: 'Order Date: Bulan', value: (r) => monthOf(r.date) },
        { key: 'salesperson', label: 'Salesperson', value: (r) => r.salesperson },
        { key: 'customer', label: 'Customer', value: (r) => r.customer },
        { key: 'product', label: 'Product', value: (r) => r.product },
        { key: 'status', label: 'Status', value: (r) => r.status }
      ]}
      columns={[
        { key: 'order', title: 'Order', value: (r) => r.order, render: (r) => <span className="font-mono font-bold text-[#00A1FF]">{r.order}</span> },
        { key: 'date', title: 'Order Date', value: (r) => r.date, render: (r) => <span className="font-mono">{r.date}</span> },
        { key: 'customer', title: 'Customer', value: (r) => r.customer },
        { key: 'salesperson', title: 'Salesperson', value: (r) => r.salesperson, optional: 'hide' },
        { key: 'product', title: 'Product', value: (r) => r.product },
        moneyCol<SaleLine>('untaxed', 'Untaxed Total', (r) => r.untaxed),
        qtyCol<SaleLine>('qty', 'Qty Ordered', (r) => r.qty),
        qtyCol<SaleLine>('delivered', 'Qty Delivered', (r) => r.delivered),
        qtyCol<SaleLine>('invoiced', 'Qty Invoiced', (r) => r.invoiced)
      ]}
    />
  );
};

// ------------------------------------------------------------------ Purchase
interface PurchaseLine {
  id: string;
  orderId: string;
  order: string;
  date: string;
  vendor: string;
  product: string;
  status: string;
  qty: number;
  untaxed: number;
}
const PO_STATUS: Record<string, string> = { DRAFT: 'RFQ', SENT: 'RFQ Sent', CONFIRMED: 'Purchase Order', RECEIVED: 'Purchase Order', CANCELLED: 'Cancelled' };

export const PurchaseAnalysisView: React.FC<{ orders: PurchaseOrderDto[]; onOpenOrder: (id: string) => void }> = ({ orders, onOpenOrder }) => {
  const rows = useMemo<PurchaseLine[]>(
    () =>
      orders.flatMap((o) =>
        o.lines.map((l) => ({
          id: l.id,
          orderId: o.id,
          order: o.orderNumber,
          date: o.orderDate,
          vendor: o.partnerName,
          product: `[${l.sku}] ${l.itemName}`,
          status: PO_STATUS[o.status] ?? o.status,
          qty: l.qty,
          untaxed: l.subtotal
        }))
      ),
    [orders]
  );
  return (
    <SakaListView<PurchaseLine>
      viewId="purchase-analysis"
      title="Purchase Analysis"
      defaultView="graph"
      defaultGroupBy={['month']}
      records={rows}
      rowKey={(r) => r.id}
      onOpen={(r) => onOpenOrder(r.orderId)}
      emptyText="Belum ada data pembelian."
      searchFields={[
        { key: 'order', label: 'Order', value: (r) => r.order },
        { key: 'vendor', label: 'Vendor', value: (r) => r.vendor },
        { key: 'product', label: 'Product', value: (r) => r.product }
      ]}
      filters={[
        { key: 'rfq', label: 'RFQs', group: 'state', predicate: (r) => r.status.startsWith('RFQ') },
        { key: 'po', label: 'Purchase Orders', group: 'state', predicate: (r) => r.status === 'Purchase Order', defaultOn: true },
        { key: 'month', label: 'Bulan ini', group: 'date', predicate: (r) => thisMonth(r.date) },
        { key: 'year', label: 'Tahun ini', group: 'date', predicate: (r) => thisYear(r.date) }
      ]}
      groupBys={[
        { key: 'month', label: 'Order Date: Bulan', value: (r) => monthOf(r.date) },
        { key: 'vendor', label: 'Vendor', value: (r) => r.vendor },
        { key: 'product', label: 'Product', value: (r) => r.product },
        { key: 'status', label: 'Status', value: (r) => r.status }
      ]}
      columns={[
        { key: 'order', title: 'Order', value: (r) => r.order, render: (r) => <span className="font-mono font-bold text-[#00A1FF]">{r.order}</span> },
        { key: 'date', title: 'Order Date', value: (r) => r.date, render: (r) => <span className="font-mono">{r.date}</span> },
        { key: 'vendor', title: 'Vendor', value: (r) => r.vendor },
        { key: 'product', title: 'Product', value: (r) => r.product },
        moneyCol<PurchaseLine>('untaxed', 'Untaxed Total', (r) => r.untaxed),
        qtyCol<PurchaseLine>('qty', 'Qty Ordered', (r) => r.qty)
      ]}
    />
  );
};

// ------------------------------------------------------------------ Invoicing
const MOVE_TYPE: Record<string, string> = {
  OUT_INVOICE: 'Customer Invoice',
  OUT_REFUND: 'Customer Credit Note',
  IN_INVOICE: 'Vendor Bill',
  IN_REFUND: 'Vendor Credit Note'
};
const PAY_STATE: Record<string, string> = { not_paid: 'Not Paid', partial: 'Partially Paid', paid: 'Paid', reversed: 'Reversed' };
const sign = (i: InvoiceDto) => (i.invoiceType.endsWith('_REFUND') ? -1 : 1);

export const InvoiceAnalysisView: React.FC<{ invoices: InvoiceDto[]; onOpen: (i: InvoiceDto) => void }> = ({ invoices, onOpen }) => (
  <SakaListView<InvoiceDto>
    viewId="invoice-analysis"
    title="Invoice Analysis"
    defaultView="graph"
    defaultGroupBy={['month']}
    records={invoices.filter((i) => i.status !== 'CANCELLED')}
    rowKey={(i) => i.id}
    onOpen={onOpen}
    emptyText="Belum ada invoice."
    searchFields={[
      { key: 'number', label: 'Number', value: (i) => i.invoiceNumber },
      { key: 'partner', label: 'Partner', value: (i) => i.partnerName }
    ]}
    filters={[
      { key: 'customer', label: 'Customer Invoices', group: 'type', predicate: (i) => i.invoiceType.startsWith('OUT_'), defaultOn: true },
      { key: 'vendor', label: 'Vendor Bills', group: 'type', predicate: (i) => i.invoiceType.startsWith('IN_') },
      { key: 'posted', label: 'Posted', group: 'state', predicate: (i) => i.status === 'POSTED' || i.status === 'PAID' },
      { key: 'draft', label: 'Draft', group: 'state', predicate: (i) => i.status === 'DRAFT' },
      { key: 'year', label: 'Tahun ini', group: 'date', predicate: (i) => thisYear(i.invoiceDate) }
    ]}
    groupBys={[
      { key: 'month', label: 'Invoice Date: Bulan', value: (i) => monthOf(i.invoiceDate) },
      { key: 'partner', label: 'Partner', value: (i) => i.partnerName },
      { key: 'type', label: 'Type', value: (i) => MOVE_TYPE[i.invoiceType] ?? i.invoiceType },
      { key: 'payment', label: 'Payment Status', value: (i) => PAY_STATE[i.paymentState ?? 'not_paid'] }
    ]}
    columns={[
      { key: 'number', title: 'Number', value: (i) => i.invoiceNumber, render: (i) => <span className="font-mono font-bold text-[#00A1FF]">{i.invoiceNumber || 'Draft'}</span> },
      { key: 'date', title: 'Invoice Date', value: (i) => i.invoiceDate, render: (i) => <span className="font-mono">{i.invoiceDate}</span> },
      { key: 'partner', title: 'Partner', value: (i) => i.partnerName },
      { key: 'type', title: 'Type', value: (i) => MOVE_TYPE[i.invoiceType] ?? i.invoiceType },
      moneyCol<InvoiceDto>('untaxed', 'Untaxed Total', (i) => sign(i) * i.subtotal),
      moneyCol<InvoiceDto>('total', 'Total', (i) => sign(i) * i.grandTotal),
      moneyCol<InvoiceDto>('due', 'Amount Due', (i) => sign(i) * (i.amountResidual ?? 0), 'hide')
    ]}
  />
);

interface JournalItem {
  id: string;
  entry: string;
  date: string;
  ref: string;
  account: string;
  label: string;
  status: string;
  debit: number;
  credit: number;
}

export const JournalItemsView: React.FC<{ journals: JournalEntryDto[]; accounts: ChartOfAccount[] }> = ({ journals, accounts }) => {
  const accName = useMemo(() => new Map(accounts.map((a) => [a.id, `${a.code} ${a.name}`])), [accounts]);
  const rows = useMemo<JournalItem[]>(
    () =>
      journals.flatMap((j) =>
        j.lines.map((l) => ({
          id: l.id,
          entry: j.journalNumber,
          date: j.postingDate,
          ref: j.referenceDoc ?? '',
          account: accName.get(l.accountId) ?? l.accountId,
          label: l.description ?? j.description ?? '',
          status: j.status,
          debit: l.debit,
          credit: l.credit
        }))
      ),
    [journals, accName]
  );
  return (
    <SakaListView<JournalItem>
      viewId="journal-items"
      title="Journal Items"
      records={rows}
      rowKey={(r) => r.id}
      emptyText="Belum ada journal item."
      searchFields={[
        { key: 'account', label: 'Account', value: (r) => r.account },
        { key: 'entry', label: 'Journal Entry', value: (r) => r.entry },
        { key: 'label', label: 'Label', value: (r) => r.label }
      ]}
      filters={[
        { key: 'posted', label: 'Posted', group: 'state', predicate: (r) => r.status === 'POSTED', defaultOn: true },
        { key: 'draft', label: 'Draft', group: 'state', predicate: (r) => r.status === 'DRAFT' },
        { key: 'month', label: 'Bulan ini', group: 'date', predicate: (r) => thisMonth(r.date) }
      ]}
      groupBys={[
        { key: 'account', label: 'Account', value: (r) => r.account },
        { key: 'entry', label: 'Journal Entry', value: (r) => r.entry },
        { key: 'month', label: 'Date: Bulan', value: (r) => monthOf(r.date) }
      ]}
      columns={[
        { key: 'date', title: 'Date', value: (r) => r.date, render: (r) => <span className="font-mono">{r.date}</span> },
        { key: 'entry', title: 'Journal Entry', value: (r) => r.entry, render: (r) => <span className="font-mono text-[#00A1FF]">{r.entry}</span> },
        { key: 'account', title: 'Account', value: (r) => r.account },
        { key: 'label', title: 'Label', value: (r) => r.label },
        { key: 'ref', title: 'Reference', value: (r) => r.ref, optional: 'hide' },
        moneyCol<JournalItem>('debit', 'Debit', (r) => r.debit),
        moneyCol<JournalItem>('credit', 'Credit', (r) => r.credit),
        { key: 'status', title: 'Status', value: (r) => r.status, render: (r) => <Tag className="m-0">{r.status}</Tag> }
      ]}
    />
  );
};

// ------------------------------------------------------------------ Invoicing dashboard
interface CardDef {
  key: string;
  title: string;
  journal: string;
  open: number;
  draft: number;
  late: number;
  amount: number;
  tab: string;
}

export const InvoicingDashboard: React.FC<{ invoices: InvoiceDto[]; onOpenTab: (tab: string) => void }> = ({ invoices, onOpenTab }) => {
  const today = new Date().toISOString().slice(0, 10);
  const cards = useMemo<CardDef[]>(() => {
    const mk = (key: string, title: string, journal: string, types: string[], tab: string): CardDef => {
      const xs = invoices.filter((i) => types.includes(i.invoiceType) && i.status !== 'CANCELLED');
      const unpaid = xs.filter((i) => i.status !== 'DRAFT' && i.paymentState !== 'paid' && i.paymentState !== 'reversed');
      return {
        key,
        title,
        journal,
        tab,
        draft: xs.filter((i) => i.status === 'DRAFT').length,
        open: unpaid.length,
        late: unpaid.filter((i) => i.dueDate && i.dueDate < today).length,
        amount: unpaid.reduce((s, i) => s + (i.amountResidual ?? i.grandTotal), 0)
      };
    };
    return [
      mk('sale', 'Customer Invoices', 'INV', ['OUT_INVOICE'], 'customer'),
      mk('sale_refund', 'Customer Credit Notes', 'INV', ['OUT_REFUND'], 'customer_refund'),
      mk('purchase', 'Vendor Bills', 'BILL', ['IN_INVOICE'], 'vendor'),
      mk('purchase_refund', 'Vendor Refunds', 'BILL', ['IN_REFUND'], 'vendor_refund')
    ];
  }, [invoices, today]);

  return (
    <div className="space-y-3">
      <div className="text-lg font-semibold">Invoicing Dashboard</div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((c) => (
          <div key={c.key} className="mm-card bg-white dark:bg-[#1A2537] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <button type="button" className="font-semibold text-[#00A1FF] hover:underline" onClick={() => onOpenTab(c.tab)}>
                {c.title}
              </button>
              <Tag className="m-0 font-mono">{c.journal}</Tag>
            </div>
            <div className="text-2xl font-mono font-bold">{money(c.amount)}</div>
            <div className="text-[12px] text-[#5A6A85]">belum dibayar</div>
            <div className="flex flex-wrap gap-2 text-[12px]">
              <Tag color="blue" className="m-0 cursor-pointer" onClick={() => onOpenTab(c.tab)}>{c.open} terbuka</Tag>
              <Tag color={c.late ? 'red' : 'default'} className="m-0 cursor-pointer" onClick={() => onOpenTab(c.tab)}>{c.late} jatuh tempo</Tag>
              <Tag className="m-0 cursor-pointer" onClick={() => onOpenTab(c.tab)}>{c.draft} draft</Tag>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
