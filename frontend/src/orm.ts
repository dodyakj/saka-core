/* Typed client for the SAKA ORM base API (/api/orm) — see docs/ORM.md. */
import { apiFetch } from './api';

export type FieldType =
  | 'char' | 'text' | 'integer' | 'float' | 'monetary' | 'boolean' | 'date' | 'datetime'
  | 'selection' | 'many2one' | 'one2many' | 'many2many' | 'binary';

export interface FieldDef {
  type: FieldType;
  string: string;
  required: boolean;
  readonly: boolean;
  store: boolean;
  help?: string | null;
  relation?: string | null;
  relation_field?: string | null;
  selection?: [string, string][] | null;
}

export type Fields = Record<string, FieldDef>;
export type M2O = [string, string] | false;
export type OrmRecord = Record<string, unknown> & { id: string; display_name: string };
export type Domain = unknown[];

export interface ModelSummary {
  model: string;
  name: string;
  fields: number;
  rec_name?: string | null;
  writable: boolean;
}

const post = <T,>(token: string, path: string, body: unknown) =>
  apiFetch<T>(path, token, { method: 'POST', body: JSON.stringify(body) });

export const orm = (token: string) => ({
  models: () => apiFetch<ModelSummary[]>('/api/orm/models', token),
  fieldsGet: (model: string) => apiFetch<Fields>(`/api/orm/${model}/fields_get`, token),
  nameSearch: (model: string, name = '', limit = 8) =>
    apiFetch<{ id: string; display_name: string }[]>(`/api/orm/${model}/name_search?name=${encodeURIComponent(name)}&limit=${limit}`, token),
  nameGet: (model: string, ids: string[]) =>
    ids.length ? apiFetch<{ id: string; display_name: string }[]>(`/api/orm/${model}/name_get?ids=${ids.join(',')}`, token) : Promise.resolve([]),
  read: (model: string, id: string) => apiFetch<OrmRecord>(`/api/orm/${model}/${id}`, token),
  searchRead: (model: string, domain: Domain = [], fields?: string[], limit = 80, order?: string) =>
    post<OrmRecord[]>(token, `/api/orm/${model}/search_read`, { domain, fields, limit, order }),
  searchCount: (model: string, domain: Domain = []) => post<number>(token, `/api/orm/${model}/search_count`, { domain }),
  create: (model: string, values: Record<string, unknown>) => post<{ id: string }>(token, `/api/orm/${model}/create`, { values }),
  write: (model: string, ids: string[], values: Record<string, unknown>) =>
    post<{ updated: number }>(token, `/api/orm/${model}/write`, { ids, values }),
  unlink: (model: string, ids: string[]) => post<{ deleted: number }>(token, `/api/orm/${model}/unlink`, { ids }),
  archive: (model: string, ids: string[], active: boolean) =>
    post<{ updated: number }>(token, `/api/orm/${model}/${active ? 'action_unarchive' : 'action_archive'}`, { ids }),
  copy: (model: string, id: string) => post<{ id: string }>(token, `/api/orm/${model}/copy`, { id })
});

/** Display text of a value for list cells. */
export const displayValue = (f: FieldDef | undefined, v: unknown): string => {
  if (v === null || v === undefined || v === false) return f?.type === 'boolean' ? 'No' : '';
  if (!f) return String(v);
  switch (f.type) {
    case 'many2one':
      return Array.isArray(v) ? String(v[1]) : '';
    case 'one2many':
    case 'many2many':
      return Array.isArray(v) ? `${v.length} record` : '';
    case 'selection':
      return f.selection?.find(([k]) => k === v)?.[1] ?? String(v);
    case 'boolean':
      return v ? 'Yes' : 'No';
    case 'monetary':
      return `Rp ${Math.round(Number(v)).toLocaleString('id-ID')}`;
    case 'float':
      return Number(v).toLocaleString('id-ID', { maximumFractionDigits: 4 });
    case 'datetime':
      return new Date(String(v)).toLocaleString('id-ID');
    default:
      return String(v);
  }
};
