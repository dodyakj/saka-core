/* URL routing: /saka/login, /saka (home), /saka/<app>[/<record id or tab>] — query (?debug=1) is kept. */
import { MODEL_APP } from './openRecord';
import { apiFetch } from './api';

export const ROUTE_BASE = '/saka';

/** app id → URL segment */
const APP_SLUG: Record<string, string> = {
  sales: 'sale',
  crm: 'contacts',
  'ai-chat': 'ai',
  addons: 'apps'
};
const SLUG_APP: Record<string, string> = Object.fromEntries(Object.entries(APP_SLUG).map(([a, s]) => [s, a]));

/** app → model whose record ids appear in the URL */
export const APP_MODEL: Record<string, string> = Object.entries(MODEL_APP).reduce<Record<string, string>>((acc, [m, a]) => {
  if (!(a in acc)) acc[a] = m; // first model of an app is its main one (inventory → product.product)
  return acc;
}, {});

/* Inventory: /saka/inventory/deliveries (section) · /saka/inventory/out-12 (transfer) · /saka/inventory/7 (product) */
export const INVENTORY_SECTION_SLUG: Record<string, string> = {
  in: 'receipts',
  out: 'deliveries',
  internal: 'internal',
  all: 'transfers',
  products: 'products',
  moves: 'moves',
  physical: 'physical-inventory',
  locations: 'locations',
  'moves-analysis': 'moves-analysis'
};
export const TRANSFER_URL_PREFIX: Record<string, string> = {
  'stock.picking.out': 'out',
  'stock.picking.in': 'in',
  'stock.picking.internal': 'internal'
};
export function parseInventorySub(sub: string): { section?: string; model?: string; ref?: string } {
  const sec = Object.entries(INVENTORY_SECTION_SLUG).find(([, slug]) => slug === sub);
  if (sec) return { section: sec[0] };
  const m = /^(out|in|internal)-(.+)$/.exec(sub);
  if (m) return { model: Object.entries(TRANSFER_URL_PREFIX).find(([, p]) => p === m[1])![0], ref: m[2] };
  return { model: 'product.product', ref: sub };
}

export const appSlug = (app: string) => APP_SLUG[app] ?? app;

export function buildPath(app: string, sub?: string | null) {
  if (app === 'home') return ROUTE_BASE;
  return `${ROUTE_BASE}/${appSlug(app)}${sub ? `/${encodeURIComponent(sub)}` : ''}`;
}

export interface Route {
  app: string | null; // null = not a /saka route
  sub: string | null; // record id or settings tab
  login: boolean;
}

export function parsePath(pathname: string): Route {
  if (pathname !== ROUTE_BASE && !pathname.startsWith(`${ROUTE_BASE}/`)) return { app: null, sub: null, login: false };
  const [slug, sub] = pathname.slice(ROUTE_BASE.length).split('/').filter(Boolean);
  if (!slug) return { app: 'home', sub: null, login: false };
  if (slug === 'login') return { app: null, sub: null, login: true };
  const app = SLUG_APP[slug] ?? slug;
  return { app, sub: sub ? decodeURIComponent(sub) : null, login: false };
}

/** Navigate (push) unless the URL already matches. */
export function syncUrl(path: string, replace = false) {
  if (window.location.pathname === path) return;
  const url = path + window.location.search;
  if (replace) window.history.replaceState({}, '', url);
  else window.history.pushState({}, '', url);
}

/* ---- short numeric record IDs in URLs (/saka/sale/12) ⇄ UUIDs ---- */

const GUID_RX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const byGuid = new Map<string, number>();
const byNum = new Map<string, string>();

/** rec_id of a record (cached); null when unknown. */
export async function recIdOf(token: string, model: string, guid: string): Promise<number | null> {
  const k = `${model}:${guid}`;
  if (byGuid.has(k)) return byGuid.get(k)!;
  try {
    const r = await apiFetch<{ rec_id?: number }>(`/api/orm/${model}/${guid}?fields=rec_id`, token);
    if (typeof r.rec_id === 'number' && r.rec_id > 0) {
      byGuid.set(k, r.rec_id);
      byNum.set(`${model}:${r.rec_id}`, guid);
      return r.rec_id;
    }
  } catch {
    /* no access / not found */
  }
  return null;
}

/** URL segment → record UUID: accepts a number (rec_id) or a UUID. */
export async function resolveRecordRef(token: string, model: string, ref: string): Promise<string | null> {
  if (GUID_RX.test(ref)) return ref;
  if (!/^\d{1,9}$/.test(ref)) return null;
  const k = `${model}:${ref}`;
  if (byNum.has(k)) return byNum.get(k)!;
  try {
    const rows = await apiFetch<{ id: string }[]>(`/api/orm/${model}/search_read`, token, {
      method: 'POST',
      body: JSON.stringify({ domain: [['rec_id', '=', Number(ref)]], fields: ['rec_id'], limit: 1 })
    });
    if (rows[0]) {
      byNum.set(k, rows[0].id);
      byGuid.set(`${model}:${rows[0].id}`, Number(ref));
      return rows[0].id;
    }
  } catch {
    /* ignore */
  }
  return null;
}
