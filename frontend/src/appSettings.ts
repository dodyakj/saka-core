/* Per-company app settings (Settings → Sales / Purchase / Inventory / Invoicing), cached for the UI and reports. */
import { apiFetch } from './api';

export interface AppSettingDef {
  key: string;
  app: 'sales' | 'purchase' | 'inventory' | 'invoicing';
  section: string;
  label: string;
  help: string;
  type: 'number' | 'select' | 'text';
  default: string;
  min?: number | null;
  max?: number | null;
  options?: { value: string; label: string }[] | null;
}

export interface AppSettingsResponse {
  values: Record<string, string>;
  canEdit: boolean;
  settings: AppSettingDef[];
}

const DEFAULTS: Record<string, string> = {
  'sale.tax_rate': '11',
  'sale.quotation_validity_days': '30',
  'purchase.tax_rate': '11',
  'stock.low_stock_threshold': '10',
  'account.customer_payment_days': '30',
  'account.vendor_payment_days': '14'
};
let values: Record<string, string> = {};
const listeners = new Set<() => void>();

export const appSetting = (key: string) => values[key] ?? DEFAULTS[key] ?? '';
export const appSettingNumber = (key: string) => Number(appSetting(key)) || 0;
export const onAppSettings = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
export const setAppSettings = (v: Record<string, string>) => {
  values = v;
  listeners.forEach((l) => l());
};

export async function loadAppSettings(token: string) {
  try {
    const r = await apiFetch<AppSettingsResponse>('/api/settings/apps', token);
    setAppSettings(r.values);
    return r;
  } catch {
    return null;
  }
}
