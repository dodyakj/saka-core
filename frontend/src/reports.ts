/* Report actions: /report/pdf/<report>/<rec_id[,rec_id…]> renders a PDF (like a classic ERP's report URLs). */
import { apiFetch } from './api';
import { PrintDoc } from './printReport';
import { invoiceDoc, purchaseOrderDoc, salesOrderDoc, transferDoc } from './printTemplates';
import { recIdOf, resolveRecordRef } from './routing';
import { InvoiceDto, PurchaseOrderDto, SalesOrderDto } from './types';
import type { TransferDetail, TransferKind } from './components/TransfersView';

interface ReportDef {
  model: string;
  /** builds the documents for the given record UUIDs */
  load: (token: string, ids: string[]) => Promise<PrintDoc[]>;
}

const byIds = <T extends { id: string }>(rows: T[], ids: string[]) => ids.map((id) => rows.find((r) => r.id === id)).filter((r): r is T => !!r);

const transfer = (kind: TransferKind): ReportDef => ({
  model: { in: 'stock.picking.in', out: 'stock.picking.out', internal: 'stock.picking.internal' }[kind],
  load: async (token, ids) =>
    Promise.all(ids.map(async (id) => transferDoc(await apiFetch<TransferDetail>(`/api/inventory/transfers/${kind}/${id}`, token), kind)))
});

export const REPORTS: Record<string, ReportDef> = {
  'sale.report_saleorder': {
    model: 'sale.order',
    load: async (token, ids) => byIds(await apiFetch<SalesOrderDto[]>('/api/sales/orders', token), ids).map(salesOrderDoc)
  },
  'purchase.report_purchaseorder': {
    model: 'purchase.order',
    load: async (token, ids) => byIds(await apiFetch<PurchaseOrderDto[]>('/api/purchase/orders', token), ids).map(purchaseOrderDoc)
  },
  'account.report_invoice': {
    model: 'account.move',
    load: async (token, ids) => byIds(await apiFetch<InvoiceDto[]>('/api/invoicing/invoices', token), ids).map(invoiceDoc)
  },
  'stock.report_deliveryslip': transfer('out'),
  'stock.report_receipt': transfer('in'),
  'stock.report_internal': transfer('internal')
};

export const REPORT_FOR_MODEL: Record<string, string> = Object.fromEntries(Object.entries(REPORTS).map(([name, r]) => [r.model, name]));

export const sessionToken = (): string | null => {
  try {
    return JSON.parse(localStorage.getItem('saka_session') ?? 'null')?.accessToken ?? null;
  } catch {
    return null;
  }
};

/** Opens the PDF report of records (UUIDs) in a new tab: /report/pdf/<report>/<rec ids>. */
export async function openReport(model: string, ids: string[]) {
  const name = REPORT_FOR_MODEL[model];
  const token = sessionToken();
  if (!name || !token || ids.length === 0) return;
  const w = window.open('', '_blank'); // open now (inside the click) so pop-up blockers allow it
  const refs = await Promise.all(ids.map(async (id) => (await recIdOf(token, model, id)) ?? id));
  const url = `/report/pdf/${name}/${refs.join(',')}`;
  if (w) w.location.href = url;
  else window.location.href = url;
}

/** /report/pdf/<report>/<refs> → { report, refs } */
export function parseReportPath(pathname: string): { report: string; refs: string[] } | null {
  const m = /^\/report\/pdf\/([\w.]+)\/([^/]+)\/?$/.exec(pathname);
  return m ? { report: m[1], refs: decodeURIComponent(m[2]).split(',').filter(Boolean) } : null;
}

export async function resolveRefs(token: string, model: string, refs: string[]) {
  const out: string[] = [];
  for (const r of refs) {
    const id = await resolveRecordRef(token, model, r);
    if (id) out.push(id);
  }
  return out;
}
