import { ChartOfAccount, InvoiceDto, JournalEntryDto, PurchaseOrderDto, SalesOrderDto } from './types';
import { fmtDate, fmtIDR, PrintDoc } from './printReport';
import { appSetting } from './appSettings';
import type { TransferDetail, TransferKind } from './components/TransfersView';

const SO_STATE: Record<string, string> = { DRAFT: 'Quotation', SENT: 'Quotation Sent', CONFIRMED: 'Sales Order', DELIVERED: 'Delivered', CANCELLED: 'Cancelled' };
const PO_STATE: Record<string, string> = { DRAFT: 'RFQ', SENT: 'RFQ Sent', CONFIRMED: 'Purchase Order', RECEIVED: 'Received', CANCELLED: 'Cancelled' };
const INV_STATUS: Record<string, string> = { TO_INVOICE: 'To Invoice', INVOICED: 'Fully Invoiced', NOTHING: 'Nothing to Invoice' };
const PICK_STATE: Record<string, string> = { DRAFT: 'Ready', POSTED: 'Done', CANCELLED: 'Cancelled' };
const INV_STATE: Record<string, string> = { DRAFT: 'Draft', POSTED: 'Posted', PAID: 'Paid', CANCELLED: 'Cancelled' };

const qty = (n: number, uom?: string) => `${Number(n).toLocaleString('id-ID')} ${uom ?? ''}`.trim();

export const salesOrderDoc = (o: SalesOrderDto): PrintDoc => ({
  title: o.status === 'DRAFT' || o.status === 'SENT' ? 'Quotation' : 'Sales Order',
  number: o.orderNumber,
  status: SO_STATE[o.status] ?? o.status,
  partnerLabel: 'Customer',
  partner: o.partnerName,
  meta: [
    ['Tanggal Order', fmtDate(o.orderDate)],
    ['Status Invoice', INV_STATUS[o.invoiceStatus ?? ''] ?? '-'],
    ['Delivery', o.deliveryOrder ? `${o.deliveryOrder.number} · ${PICK_STATE[o.deliveryOrder.status] ?? o.deliveryOrder.status}` : '-']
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
  notes:
    [o.status === 'DRAFT' || o.status === 'SENT' ? `Penawaran ini berlaku ${appSetting('sale.quotation_validity_days')} hari sejak tanggal diterbitkan.` : '', appSetting('sale.terms')]
      .filter(Boolean)
      .join('\n\n') || undefined,
  signatures: ['Disiapkan oleh', 'Disetujui oleh', 'Customer']
});

export const purchaseOrderDoc = (o: PurchaseOrderDto): PrintDoc => ({
  title: o.status === 'DRAFT' || o.status === 'SENT' ? 'Request for Quotation' : 'Purchase Order',
  number: o.orderNumber,
  status: PO_STATE[o.status] ?? o.status,
  partnerLabel: 'Vendor',
  partner: o.partnerName,
  meta: [
    ['Tanggal Order', fmtDate(o.orderDate)],
    ['Goods Receipt', o.goodsReceipt ? `${o.goodsReceipt.number} · ${PICK_STATE[o.goodsReceipt.status] ?? o.goodsReceipt.status}` : '-']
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
  const vendor = i.invoiceType.startsWith('IN_');
  const refund = i.invoiceType.endsWith('REFUND');
  return {
    title: refund ? (vendor ? 'Vendor Refund' : 'Credit Note') : vendor ? 'Vendor Bill' : 'Invoice',
    number: i.invoiceNumber,
    status: i.status === 'POSTED' && i.paymentState === 'partial' ? 'Partially Paid' : INV_STATE[i.status] ?? i.status,
    partnerLabel: vendor ? 'Vendor' : 'Customer',
    partner: i.partnerName,
    meta: [
      ['Tanggal Invoice', fmtDate(i.invoiceDate)],
      ['Jatuh Tempo', fmtDate(i.dueDate)],
      ['Source Document', i.sourceDocument ?? '-'],
      ...(i.ref ? ([['Reference', i.ref]] as [string, string][]) : [])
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
      ...((i.payments ?? []).map((p) => [`Paid on ${fmtDate(p.paymentDate)}`, fmtIDR(p.amount)]) as [string, string][]),
      ...((i.creditNotes ?? []).filter((c) => (c.applied ?? 0) > 0).map((c) => [`Reversed by ${c.invoiceNumber}`, fmtIDR(c.applied ?? 0)]) as [string, string][]),
      ['Amount Due', fmtIDR(i.status === 'DRAFT' ? i.grandTotal : (i.amountResidual ?? (i.status === 'PAID' ? 0 : i.grandTotal)))]
    ],
    notes:
      vendor || refund
        ? undefined
        : [`Mohon lakukan pembayaran sebelum ${fmtDate(i.dueDate)} dengan mencantumkan nomor ${i.invoiceNumber} sebagai referensi.`, appSetting('account.invoice_terms')]
            .filter(Boolean)
            .join('\n\n'),
    signatures: vendor || refund ? undefined : ['Hormat kami']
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

const STATE_LABEL: Record<string, string> = { draft: 'Draft', confirmed: 'Waiting', assigned: 'Ready', done: 'Done', cancel: 'Cancelled' };

/** Delivery slip / receipt / internal transfer. */
export const transferDoc = (d: TransferDetail, kind: TransferKind): PrintDoc => {
  const n = (v: number | null | undefined) => (v ?? 0).toLocaleString('id-ID', { maximumFractionDigits: 4 });
  return {
    title: kind === 'out' ? (d.returnOfId ? 'Return to Vendor' : 'Delivery Slip') : kind === 'in' ? (d.returnOfId ? 'Customer Return' : 'Receipt') : 'Internal Transfer',
    number: d.number,
    status: STATE_LABEL[d.state] ?? d.state,
    partnerLabel: kind === 'out' ? 'Delivery Address' : kind === 'in' ? 'Vendor' : undefined,
    partner: d.partnerName ?? undefined,
    meta: [
      ['Order', d.origin || '-'],
      ['Scheduled Date', fmtDate(d.scheduledDate)],
      ['Effective Date', d.doneAt ? fmtDate(d.doneAt) : '-'],
      ['From', d.sourceLocation],
      ['To', d.destLocation]
    ],
    table: {
      columns: [{ title: 'Product' }, { title: 'Demand', align: 'right' }, { title: 'Quantity', align: 'right' }],
      rows: d.lines.map((l) => [`[${l.sku}] ${l.name}`, `${n(l.demand)} ${l.uom}`, `${n(l.qtyDone)} ${l.uom}`])
    },
    notes: d.notes ?? undefined,
    signatures: kind === 'out' ? ['Pengirim', 'Penerima'] : ['Diserahkan', 'Diterima']
  };
};
