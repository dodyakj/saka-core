/* URL routing: /saka/login, /saka (home), /saka/<app>[/<record id or tab>] — query (?debug=1) is kept. */
import { MODEL_APP } from './openRecord';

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
export const APP_MODEL: Record<string, string> = Object.fromEntries(Object.entries(MODEL_APP).map(([m, a]) => [a, m]));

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
