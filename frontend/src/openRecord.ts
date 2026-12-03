import { useEffect, useSyncExternalStore } from 'react';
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

/* ---------------------------------------------------------------- breadcrumbs
 * Following a link from a record (SO → Customer) pushes the origin record on a stack;
 * the target form shows "Quotations / SO/2026/12/0002 / CV Garuda" and each crumb leads back. */

export interface Crumb {
  model: string;
  id: string;
  /** record name, e.g. SO/2026/12/0002 */
  label: string;
  /** name of the list the record belongs to, e.g. Quotations */
  listLabel: string;
}

let active: Crumb | null = null;
const activeListeners = new Set<(c: Crumb | null) => void>();
const setActive = (c: Crumb | null) => {
  active = c;
  activeListeners.forEach((l) => l(c));
};
/** Subscribe to the record shown in the current form (null = list). Used for the URL. */
export const onActiveRecordChange = (l: (c: Crumb | null) => void) => {
  activeListeners.add(l);
  return () => activeListeners.delete(l);
};
let stack: Crumb[] = [];
let navigatingUntil = 0;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
const dispatch = (model: string, id: string) => {
  navigatingUntil = Date.now() + 1500;
  window.dispatchEvent(new CustomEvent<OpenRecordDetail>(OPEN_RECORD_EVENT, { detail: { model, id } }));
};

/** Open a record's form; the record currently shown (if any) becomes a breadcrumb. */
export function openRecord(model: string, id: string) {
  if (active && !(active.model === model && active.id === id)) {
    const at = stack.findIndex((c) => c.model === model && c.id === id);
    stack = at >= 0 ? stack.slice(0, at) : [...stack, active];
    notify();
  }
  dispatch(model, id);
}

/** Go back to breadcrumb i: its record (list=false) or the list it came from (list=true). */
export function backToCrumb(i: number, list = false) {
  const c = stack[i];
  if (!c) return;
  stack = stack.slice(0, i);
  notify();
  dispatch(c.model, list ? '' : c.id);
}

export function clearCrumbs() {
  if (stack.length === 0) return;
  stack = [];
  notify();
}

export function useCrumbs(): Crumb[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => stack
  );
}

/**
 * Declare the record a form view is showing (null in list view). Going back to a list or leaving
 * the app by other means (menus) clears the breadcrumbs; following links keeps them.
 */
export function useActiveRecord(crumb: Crumb | null) {
  const key = crumb ? `${crumb.model}:${crumb.id}:${crumb.label}:${crumb.listLabel}` : '';
  useEffect(() => {
    setActive(crumb);
    if (!crumb && Date.now() > navigatingUntil) clearCrumbs(); // back to the list
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(
    () => () => {
      // view unmounted: forget it; unless a link caused it, the trail is over
      setActive(null);
      if (Date.now() > navigatingUntil) clearCrumbs();
    },
    []
  );
}

/** Models that have a form view in the web client (model → app). */
export const MODEL_APP: Record<string, string> = {
  'res.partner': 'crm',
  'sale.order': 'sales',
  'purchase.order': 'purchase',
  'account.move': 'invoicing',
  'account.account': 'invoicing',
  'product.product': 'inventory',
  'stock.picking.out': 'inventory',
  'stock.picking.in': 'inventory',
  'stock.picking.internal': 'inventory'
};

export const canOpenModel = (model: string) => model in MODEL_APP;

/** Guess the model of a source-document reference like "SO/2026/12/0001". */
export const modelFromReference = (ref?: string | null): string | null => {
  if (!ref) return null;
  if (/^SO\//i.test(ref)) return 'sale.order';
  if (/^PO\//i.test(ref)) return 'purchase.order';
  if (/^(INV|BILL|RINV|RBILL)\//i.test(ref)) return 'account.move';
  if (/^DO\//i.test(ref)) return 'stock.picking.out';
  if (/^GR\//i.test(ref)) return 'stock.picking.in';
  if (/^INT\//i.test(ref)) return 'stock.picking.internal';
  return null;
};
