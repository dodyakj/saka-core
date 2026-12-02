import { ChartOfAccount, InvoiceDto, JournalEntryDto, PurchaseOrderDto, SalesOrderDto } from './types';
import { fmtDate, fmtIDR, PrintDoc } from './printReport';

const qty = (n: number, uom?: string) => `${Number(n).toLocaleString('id-ID')} ${uom ?? ''}`.trim();

export const salesOrderDoc = (o: SalesOrderDto): PrintDoc => ({
  title: o.status === 'DRAFT' || o.status === 'SENT' ? 'Quotation' : 'Sales Order',
  number: o.orderNumber,
  status: o.status,
  partnerLabel: 'Customer',
  partner: o.partnerName,
  meta: [
    ['Tanggal Order', fmtDate(o.orderDate)],
    ['Status Invoice', o.linkedInvoice ? `Invoiced (${o.linkedInvoice.invoiceNumber})` : o.invoiceStatus ?? '-'],
    ['Delivery', o.deliveryOrder ? `${o.deliveryOrder.number} · ${o.deliveryOrder.status}` : '-']
  ],
  table: {
    columns: [{ title: 'Kode' }, { title: 'Deskripsi' }, { title: 'Qty', align: 'right' }, { title: 'Harga Satuan', align: 'right' }, { title: 'Subtotal', align: 'right' }],
    rows: o.lines.map((l) => [l.sku, l.itemName, qty(l.qty, l.uom), fmtIDR(l.unitPrice), fmtIDR(l.subtotal)])
  },
  totals: [
    ['Untaxed Amount', fmtIDR(o.subtotal)],
    ['PPN', fmtIDR(o.taxAmount)],
    ['Total', fmtIDR(o.grandTotal), true]
  ],
  notes: o.status === 'DRAFT' || o.status === 'SENT' ? 'Penawaran ini berlaku 30 hari sejak tanggal diterbitkan.' : undefined,
  signatures: ['Disiapkan oleh', 'Disetujui oleh', 'Customer']
});

export const purchaseOrderDoc = (o: PurchaseOrderDto): PrintDoc => ({
  title: o.status === 'DRAFT' || o.status === 'SENT' ? 'Request for Quotation' : 'Purchase Order',
  number: o.orderNumber,
  status: o.status,
  partnerLabel: 'Vendor',
  partner: o.partnerName,
  meta: [
    ['Tanggal Order', fmtDate(o.orderDate)],
    ['Goods Receipt', o.goodsReceipt ? `${o.goodsReceipt.number} · ${o.goodsReceipt.status}` : '-']
  ],
  table: {
    columns: [{ title: 'Kode' }, { title: 'Deskripsi' }, { title: 'Qty', align: 'right' }, { title: 'Harga Satuan', align: 'right' }, { title: 'Subtotal', align: 'right' }],
    rows: o.lines.map((l) => [l.sku, l.itemName, qty(l.qty, l.uom), fmtIDR(l.unitCost), fmtIDR(l.subtotal)])
  },
  totals: [
    ['Untaxed Amount', fmtIDR(o.subtotal)],
    ['PPN', fmtIDR(o.taxAmount)],
    ['Total', fmtIDR(o.grandTotal), true]
  ],
  signatures: ['Purchasing', 'Disetujui oleh', 'Vendor']
});

export const invoiceDoc = (i: InvoiceDto): PrintDoc => {
  const vendor = i.invoiceType === 'IN_INVOICE';
  return {
    title: vendor ? 'Vendor Bill' : 'Invoice',
    number: i.invoiceNumber,
    status: i.status,
    partnerLabel: vendor ? 'Vendor' : 'Customer',
    partner: i.partnerName,
    meta: [
      ['Tanggal Invoice', fmtDate(i.invoiceDate)],
      ['Jatuh Tempo', fmtDate(i.dueDate)],
      ['Source Document', i.sourceDocument ?? '-']
    ],
    table: {
      columns: [
        { title: 'Deskripsi' },
        { title: 'Qty', align: 'right' },
        { title: 'Harga Satuan', align: 'right' },
        { title: 'Pajak', align: 'right' },
        { title: 'Jumlah', align: 'right' }
      ],
      rows: (i.lines?.length
        ? i.lines
        : [{ description: i.sourceDocument ? `Tagihan atas ${i.sourceDocument}` : 'Tagihan', qty: 1, uom: '', unitPrice: i.subtotal, taxRate: i.subtotal ? (i.taxAmount / i.subtotal) * 100 : 0, subtotal: i.subtotal }]
      ).map((l) => [
        l.description,
        qty(l.qty, l.uom ?? undefined),
        fmtIDR(l.unitPrice),
        l.taxRate ? `PPN ${Number(l.taxRate.toFixed(2)).toLocaleString('id-ID')}%` : '-',
        fmtIDR(l.subtotal)
      ])
    },
    totals: [
      ['Untaxed Amount', fmtIDR(i.subtotal)],
      ['PPN', fmtIDR(i.taxAmount)],
      ['Total', fmtIDR(i.grandTotal), true],
      ...(i.status === 'PAID' ? ([['Amount Due', fmtIDR(0)]] as [string, string][]) : ([['Amount Due', fmtIDR(i.grandTotal)]] as [string, string][]))
    ],
    notes: vendor ? undefined : `Mohon lakukan pembayaran sebelum ${fmtDate(i.dueDate)} dengan mencantumkan nomor ${i.invoiceNumber} sebagai referensi.`,
    signatures: vendor ? undefined : ['Hormat kami']
  };
};

export const journalDoc = (j: JournalEntryDto, accounts: ChartOfAccount[] = []): PrintDoc => {
  const acc = (id: string) => {
    const a = accounts.find((x) => x.id === id);
    return a ? `${a.code} ${a.name}` : id.slice(0, 8);
  };
  return {
    title: 'Journal Entry',
    number: j.journalNumber,
    status: j.status,
    meta: [
      ['Tanggal', fmtDate(j.postingDate)],
      ['Referensi', j.referenceDoc ?? '-'],
      ['Label', j.description ?? '-']
    ],
    table: {
      columns: [{ title: 'Akun' }, { title: 'Label' }, { title: 'Debit', align: 'right' }, { title: 'Credit', align: 'right' }],
      rows: j.lines.map((l) => [acc(l.accountId), l.description ?? '', l.debit ? fmtIDR(l.debit) : '', l.credit ? fmtIDR(l.credit) : ''])
    },
    totals: [
      ['Total Debit', fmtIDR(j.totalDebit)],
      ['Total Credit', fmtIDR(j.totalCredit), true]
    ],
    signatures: ['Dibuat oleh', 'Diperiksa oleh', 'Disetujui oleh']
  };
};
