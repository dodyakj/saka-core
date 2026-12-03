import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Segmented, Spin, Switch, Table, Tag } from 'antd';
import { DatabaseOutlined } from '@ant-design/icons';
import { SakaColumn, SakaFilter, SakaGroupBy, SakaListView, SakaSearchField } from '../SakaViewEngine';
import { displayValue, FieldDef, Fields, ModelSummary, orm, OrmRecord } from '../../orm';
import { GenericForm } from './GenericForm';

export interface TechnicalTarget {
  target: 'models' | 'model' | 'page';
  value?: string;
  label?: string;
  /** open this record's form directly (link from a many2one of another app) */
  recordId?: string;
  nonce: number;
}

interface Props {
  token: string;
  /** Menu action to show (Technical menu / model action from another app). */
  target?: TechnicalTarget | null;
  /** Rendered inside a business app (hide the ← Models navigation). */
  embedded?: boolean;
  onMessage: (m: string, isError?: boolean) => void;
}

const PAGE_INFO: Record<string, string> = {
  messages: 'mail.message — pesan & log chatter',
  channels: 'discuss.channel — channel Discuss',
  'activity-types': 'mail.activity.type — jenis aktivitas (call, meeting, to-do)',
  emails: 'mail.mail — antrean email keluar',
  'email-templates': 'mail.template — template email dokumen',
  'mail-servers': 'ir.mail_server — SMTP keluar',
  sms: 'sms.sms — antrean SMS',
  actions: 'ir.actions.act_window — window actions',
  'server-actions': 'ir.actions.server — server actions',
  cron: 'ir.cron — scheduled actions',
  iap: 'iap.account — In-App Purchase',
  views: 'ir.ui.view — arsitektur view XML',
  automation: 'base.automation — automation rules',
  reports: 'ir.actions.report — laporan QWeb/PDF',
  sequences: 'ir.sequence — penomoran dokumen',
  'external-ids': 'ir.model.data — external identifiers (xml_id)',
  'record-rules': 'ir.rule — record rules',
  privacy: 'privacy.log — log akses data pribadi',
  'working-schedules': 'resource.calendar — jam kerja',
  calendar: 'calendar.event — event kalender',
  languages: 'res.lang — bahasa',
  translations: 'ir.translation — terjemahan',
  courier: 'saka.addon.courier-id — ongkir & lacak resi'
};

const TYPE_COLOR: Record<string, string> = {
  many2one: 'purple',
  one2many: 'magenta',
  many2many: 'geekblue',
  selection: 'gold',
  monetary: 'green',
  boolean: 'cyan',
  date: 'orange',
  datetime: 'orange'
};

/** Menu action `technical:model:<model>?field=a,b` → model + domain (+ defaults for new records). */
export function parseModelAction(value?: string): { model: string; domain: unknown[]; defaults: Record<string, unknown> } {
  const [model, query = ''] = (value ?? '').split('?');
  const domain: unknown[] = [];
  const defaults: Record<string, unknown> = {};
  const conv = (v: string): unknown => (v === 'true' ? true : v === 'false' ? false : v);
  new URLSearchParams(query).forEach((raw, field) => {
    const vals = raw.split(',').filter(Boolean).map(conv);
    if (!vals.length) return;
    domain.push(vals.length === 1 ? [field, '=', vals[0]] : [field, 'in', vals]);
    defaults[field] = vals[0];
  });
  return { model, domain, defaults };
}

/** Generic list for any model, built from fields_get (default list/kanban). */
const GenericList: React.FC<{
  token: string;
  model: ModelSummary;
  fields: Fields;
  /** Action domain (menu `?field=value`), always applied. */
  domain?: unknown[];
  title?: string;
  onOpen: (id: string) => void;
  onNew: () => void;
  onMessage: Props['onMessage'];
}> = ({ token, model, fields, domain: actionDomain, title, onOpen, onNew, onMessage }) => {
  const api = useMemo(() => orm(token), [token]);
  const [rows, setRows] = useState<OrmRecord[] | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const hasActive = 'active' in fields;

  const listFields = useMemo(() => {
    const entries = Object.entries(fields).filter(([n, f]) => n !== 'id' && n !== 'company_id' && f.type !== 'one2many' && f.type !== 'text');
    const rec = model.rec_name && fields[model.rec_name] ? [[model.rec_name, fields[model.rec_name]] as [string, FieldDef]] : [];
    return [...rec, ...entries.filter(([n]) => n !== model.rec_name)].slice(0, 7);
  }, [fields, model.rec_name]);

  const load = useCallback(async () => {
    setRows(null);
    try {
      const domain = [...(actionDomain ?? []), ...(hasActive && showArchived ? [['active', 'in', [true, false]]] : [])];
      setRows(await api.searchRead(model.model, domain, [...listFields.map(([n]) => n), ...(hasActive ? ['active'] : [])], 500));
    } catch (e) {
      onMessage(e instanceof Error ? e.message : 'Gagal memuat data.', true);
      setRows([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, model.model, listFields, hasActive, showArchived, onMessage, JSON.stringify(actionDomain ?? [])]);

  useEffect(() => {
    void load();
  }, [load]);

  const columns: SakaColumn<OrmRecord>[] = listFields.map(([n, f]) => ({
    key: n,
    title: f.string,
    align: ['monetary', 'float', 'integer'].includes(f.type) ? 'right' : 'left',
    sum: f.type === 'monetary',
    value: (r) => (f.type === 'many2one' ? displayValue(f, r[n]) : ['monetary', 'float', 'integer'].includes(f.type) ? Number(r[n] ?? 0) : displayValue(f, r[n])),
    render: (r) =>
      f.type === 'boolean' ? (
        <Tag color={r[n] ? 'green' : 'default'} className="m-0">{displayValue(f, r[n])}</Tag>
      ) : f.type === 'selection' ? (
        <Tag className="m-0 rounded-full">{displayValue(f, r[n])}</Tag>
      ) : f.type === 'many2many' ? (
        <span className="text-[#5A6A85]">{displayValue(f, r[n])}</span>
      ) : (
        <span className={['monetary', 'float', 'integer'].includes(f.type) ? 'font-mono' : ''}>{displayValue(f, r[n])}</span>
      ),
    formatSum: f.type === 'monetary' ? (s) => `Rp ${Math.round(s).toLocaleString('id-ID')}` : undefined
  }));
  const searchFields: SakaSearchField<OrmRecord>[] = listFields
    .filter(([, f]) => ['char', 'many2one', 'selection'].includes(f.type))
    .map(([n, f]) => ({ key: n, label: f.string, value: (r) => displayValue(f, r[n]) }));
  const groupBys: SakaGroupBy<OrmRecord>[] = Object.entries(fields)
    .filter(([n, f]) => ['many2one', 'selection', 'boolean'].includes(f.type) && listFields.some(([x]) => x === n))
    .map(([n, f]) => ({ key: n, label: f.string, value: (r) => displayValue(f, r[n]) }));
  const filters: SakaFilter<OrmRecord>[] = Object.entries(fields)
    .filter(([n, f]) => f.type === 'boolean' && n !== 'active' && listFields.some(([x]) => x === n))
    .map(([n, f]) => ({ key: n, label: f.string, group: n, predicate: (r) => !!r[n] }));

  if (!rows) return <div className="py-16 text-center"><Spin /></div>;
  return (
    <SakaListView<OrmRecord>
      key={`${model.model}-${showArchived}`}
      viewId={`technical-${model.model}`}
      title={title ?? model.name}
      records={rows}
      rowKey={(r) => r.id}
      columns={columns}
      searchFields={searchFields}
      filters={filters}
      groupBys={groupBys}
      onOpen={(r) => onOpen(r.id)}
      onNew={model.writable ? onNew : undefined}
      extraButtons={
        hasActive ? (
          <span className="flex items-center gap-1.5 text-[12px] text-[#5A6A85]">
            <Switch size="small" checked={showArchived} onChange={setShowArchived} /> Arsip
          </span>
        ) : undefined
      }
      actions={
        model.writable
          ? [
              ...(hasActive
                ? [
                    {
                      key: 'archive',
                      label: 'Archive',
                      onClick: async (sel: OrmRecord[]) => {
                        await api.archive(model.model, sel.map((r) => r.id), false);
                        void load();
                      }
                    }
                  ]
                : []),
              {
                key: 'delete',
                label: 'Delete',
                danger: true,
                confirm: 'Hapus {n} record?',
                onClick: async (sel: OrmRecord[]) => {
                  try {
                    await api.unlink(model.model, sel.map((r) => r.id));
                  } catch (e) {
                    onMessage(e instanceof Error ? e.message : 'Gagal menghapus.', true);
                  }
                  void load();
                }
              }
            ]
          : []
      }
      debugTag={<Tag className="font-mono text-[10px] m-0">{model.model}</Tag>}
    />
  );
};

export const TechnicalModelsView: React.FC<Props> = ({ token, target, embedded, onMessage }) => {
  const api = useMemo(() => orm(token), [token]);
  const [models, setModels] = useState<ModelSummary[] | null>(null);
  const [current, setCurrent] = useState<ModelSummary | null>(null);
  const [fields, setFields] = useState<Fields | null>(null);
  const [tab, setTab] = useState<'records' | 'fields'>('records');
  const [recordId, setRecordId] = useState<string | null | undefined>(undefined); // undefined = list, null = new
  const [page, setPage] = useState<{ key: string; label?: string } | null>(null);
  const [action, setAction] = useState<{ domain: unknown[]; defaults: Record<string, unknown>; label?: string } | null>(null);

  useEffect(() => {
    api.models().then(setModels).catch((e) => onMessage(e instanceof Error ? e.message : 'Gagal memuat model.', true));
  }, [api, onMessage]);

  const openModel = async (m: ModelSummary, id?: string, act: typeof action = null) => {
    setAction(act);
    setCurrent(m);
    setFields(null);
    setRecordId(id);
    setTab('records');
    try {
      setFields(await api.fieldsGet(m.model));
    } catch (e) {
      onMessage(e instanceof Error ? e.message : 'Tidak ada akses ke model ini.', true);
    }
  };

  // follow menu actions (technical:model:x / technical:page:x / technical:models)
  useEffect(() => {
    if (!target || !models) return;
    if (target.target === 'page') {
      setCurrent(null);
      setPage({ key: target.value ?? '', label: target.label });
      return;
    }
    setPage(null);
    if (target.target === 'models') {
      setCurrent(null);
      setRecordId(undefined);
      return;
    }
    const act = parseModelAction(target.value);
    const m = models.find((x) => x.model === act.model);
    if (m) void openModel(m, target.recordId, { domain: act.domain, defaults: act.defaults, label: target.label });
    else onMessage(`Model ${act.model} tidak tersedia / tidak ada akses.`, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target?.nonce, models]);

  const openRelated = (model: string, id: string) => {
    const m = models?.find((x) => x.model === model);
    if (m) void openModel(m, id);
  };

  if (!models) return <div className="py-16 text-center"><Spin /></div>;

  if (page)
    return (
      <div className="mm-card saka-page bg-white dark:bg-[#1A2537] p-8 text-center space-y-3">
        <DatabaseOutlined className="text-3xl text-[#714B67]" />
        <div className="text-lg font-semibold">{page.label ?? page.key}</div>
        <div className="font-mono text-[12px] text-[#5A6A85]">{PAGE_INFO[page.key] ?? page.key}</div>
        <p className="text-[13px] text-[#5A6A85] max-w-lg mx-auto">
          Menu ini sudah terdaftar di <code>ir.ui.menu</code>, tetapi halamannya belum diimplementasikan di SAKA. Fitur ini
          tercatat di roadmap (docs/ROADMAP.md). Menu dapat dinonaktifkan atau diubah di <strong>Technical → User Interface → Menu Items</strong>.
        </p>
        <Button onClick={() => setPage(null)}>← Models</Button>
      </div>
    );

  if (!current)
    return (
      <div className="mm-card saka-page bg-white dark:bg-[#1A2537] p-4 space-y-3">
        <div className="flex items-center gap-2">
          <DatabaseOutlined className="text-[#714B67]" />
          <span className="font-semibold">Models</span>
          <span className="text-xs text-[#5A6A85]">({models.length}) — semua model data yang terdaftar (`ir.model`)</span>
        </div>
        <Table
          size="small"
          rowKey="model"
          pagination={false}
          dataSource={models}
          onRow={(m) => ({ onClick: () => void openModel(m), className: 'cursor-pointer' })}
          columns={[
            { key: 'model', title: 'Model', render: (_, m) => <span className="font-mono text-[12px] text-[#00A1FF]">{m.model}</span> },
            { key: 'name', title: 'Description', dataIndex: 'name' },
            { key: 'fields', title: 'Fields', dataIndex: 'fields', align: 'right' },
            { key: 'rec', title: 'Rec Name', render: (_, m) => <span className="font-mono text-[12px]">{m.rec_name ?? '—'}</span> },
            {
              key: 'w',
              title: 'Generic Write',
              render: (_, m) => (m.writable ? <Tag color="green" className="m-0">create / write</Tag> : <Tag className="m-0">read-only</Tag>)
            }
          ]}
        />
      </div>
    );

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 flex-wrap">
        {!embedded && (
          <Button
            size="small"
            onClick={() => {
              setCurrent(null);
              setRecordId(undefined);
            }}
          >
            ← Models
          </Button>
        )}
        <span className="font-mono text-sm text-[#00A1FF]">{current.model}</span>
        {recordId === undefined && (
          <Segmented
            size="small"
            value={tab}
            onChange={(v) => setTab(v as 'records' | 'fields')}
            options={[
              { value: 'records', label: 'Records' },
              { value: 'fields', label: `Fields (${current.fields})` }
            ]}
          />
        )}
      </div>

      {!fields ? (
        <div className="py-16 text-center"><Spin /></div>
      ) : recordId !== undefined ? (
        <GenericForm
          token={token}
          model={current.model}
          modelName={current.name}
          writable={current.writable}
          id={recordId}
          defaults={recordId === null ? action?.defaults : undefined}
          onBack={() => setRecordId(undefined)}
          onSaved={(id) => setRecordId(id)}
          onOpenRelated={openRelated}
          onMessage={onMessage}
        />
      ) : tab === 'fields' ? (
        <div className="mm-card bg-white dark:bg-[#1A2537] p-4">
          <Table
            size="small"
            rowKey={(r) => r[0]}
            pagination={false}
            dataSource={Object.entries(fields)}
            columns={[
              { key: 'n', title: 'Field Name', render: (_, [n]) => <span className="font-mono text-[12px]">{n}</span> },
              { key: 's', title: 'Label', render: (_, [, f]) => f.string },
              { key: 't', title: 'Type', render: (_, [, f]) => <Tag color={TYPE_COLOR[f.type]} className="m-0 font-mono text-[11px]">{f.type}</Tag> },
              {
                key: 'r',
                title: 'Relation',
                render: (_, [, f]) =>
                  f.relation ? (
                    <button type="button" className="font-mono text-[12px] text-[#00A1FF] hover:underline" onClick={() => { const m = models.find((x) => x.model === f.relation); if (m) void openModel(m); }}>
                      {f.relation}
                      {f.relation_field ? ` (${f.relation_field})` : ''}
                    </button>
                  ) : null
              },
              {
                key: 'flags',
                title: 'Attributes',
                render: (_, [, f]) => (
                  <span className="flex gap-1 flex-wrap">
                    {f.required && <Tag color="red" className="m-0">required</Tag>}
                    {f.readonly && <Tag className="m-0">readonly</Tag>}
                    {!f.store && <Tag color="orange" className="m-0">computed</Tag>}
                  </span>
                )
              },
              { key: 'sel', title: 'Selection', render: (_, [, f]) => <span className="text-[11px] text-[#5A6A85]">{f.selection?.map(([k]) => k).join(', ')}</span> }
            ]}
          />
        </div>
      ) : (
        <GenericList token={token} model={current} fields={fields} domain={action?.domain} title={action?.label} onOpen={(id) => setRecordId(id)} onNew={() => setRecordId(null)} onMessage={onMessage} />
      )}
    </div>
  );
};
