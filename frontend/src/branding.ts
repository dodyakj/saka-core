import { apiFetch } from './api';

/** Public branding: tab title, favicon (company logo) and login background. */
export interface Branding {
  title: string;
  loginBackground: string | null;
  logo: string | null;
  companyName: string | null;
}

export const DEFAULT_BRANDING: Branding = { title: 'SAKA ERP', loginBackground: null, logo: null, companyName: null };

const IMG_DATA_URL = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
export const safeImage = (v?: string | null) => (v && IMG_DATA_URL.test(v) ? v : null);

let current: Branding = DEFAULT_BRANDING;
const listeners = new Set<(b: Branding) => void>();

export const getBranding = () => current;
export const onBranding = (l: (b: Branding) => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Applies title + favicon to the document. `page` is appended like "Sales - SAKA ERP". */
export function applyDocumentBranding(page?: string) {
  document.title = page ? `${page} - ${current.title}` : current.title;
  const link = (document.getElementById('saka-favicon') as HTMLLinkElement | null) ?? Object.assign(document.createElement('link'), { id: 'saka-favicon', rel: 'icon' });
  const logo = safeImage(current.logo);
  link.type = logo ? logo.slice(5, logo.indexOf(';')) : 'image/svg+xml';
  link.href = logo ?? '/favicon.svg';
  if (!link.parentNode) document.head.appendChild(link);
}

export async function loadBranding(): Promise<Branding> {
  try {
    const b = await apiFetch<Branding>('/api/branding', null);
    current = { ...DEFAULT_BRANDING, ...b, title: b.title || 'SAKA ERP' };
  } catch {
    current = DEFAULT_BRANDING;
  }
  applyDocumentBranding();
  listeners.forEach((l) => l(current));
  return current;
}
