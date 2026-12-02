/* Global record navigation ("internal link" on many2one / smart buttons).
 * Any component: openRecord('res.partner', id) → App switches app and opens that record's form. */

export interface OpenRecordDetail {
  model: string;
  id: string;
}

export interface PendingRecord extends OpenRecordDetail {
  nonce: number;
}

export const OPEN_RECORD_EVENT = 'saka:open-record';

export function openRecord(model: string, id: string) {
  window.dispatchEvent(new CustomEvent<OpenRecordDetail>(OPEN_RECORD_EVENT, { detail: { model, id } }));
}

/** Models that have a form view in the web client (model → app). */
export const MODEL_APP: Record<string, string> = {
  'res.partner': 'crm',
  'sale.order': 'sales',
  'purchase.order': 'purchase',
  'account.move': 'invoicing',
  'product.product': 'inventory'
};

export const canOpenModel = (model: string) => model in MODEL_APP;

/** Guess the model of a source-document reference like "SO/2026/12/0001". */
export const modelFromReference = (ref?: string | null): string | null => {
  if (!ref) return null;
  if (/^SO\//i.test(ref)) return 'sale.order';
  if (/^PO\//i.test(ref)) return 'purchase.order';
  if (/^(INV|BILL|RINV|RBILL)\//i.test(ref)) return 'account.move';
  return null;
};
