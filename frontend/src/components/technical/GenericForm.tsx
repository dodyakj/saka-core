import React, { useCallback, useEffect, useMemo, useState } from 'react';
import dayjs from 'dayjs';
import { Button, DatePicker, Dropdown, Empty, Input, InputNumber, Modal, Popconfirm, Select, Spin, Switch, Table, Tag } from 'antd';
import {
  CopyOutlined,
  DeleteOutlined,
  InboxOutlined,
  PlayCircleOutlined,
  PlusOutlined,
  SaveOutlined,
  SettingOutlined,
  UndoOutlined
} from '@ant-design/icons';
import { apiFetch } from '../../api';
import { canOpenModel, openRecord } from '../../openRecord';
import { MailTemplatePreview } from './MailTemplatePreview';
import { M2O_SELECT_PROPS, Many2OneArrow, RecordLink, SearchMoreModal, searchMoreFooter } from '../Many2OneLink';
import { displayValue, FieldDef, Fields, orm, OrmRecord } from '../../orm';
import { SakaFieldLabel } from '../SakaFormKit';

type Values = Record<string, unknown>;

/** Model-specific server buttons shown in the form header (like action buttons on a document). */
const serverButton = (key: string, label: string, url: (id: string) => string) => ({
  key,
  label,
  icon: <PlayCircleOutlined />,
  run: async (token: string, id: string) => {
    const r = await apiFetch<{ ok: boolean; message: string }>(url(id), token, { method: 'POST' });
    if (!r.ok) throw new Error(r.message);
    return r.message;
  }
});

const MODEL_BUTTONS: Record<string, { key: string; label: string; icon: React.ReactNode; run: (token: string, id: string) => Promise<string> }[]> = {
  'mrp.production': [
    serverButton('confirm', 'Confirm', (id) => `/api/mrp/productions/${id}/confirm`),
    serverButton('check', 'Check Availability', (id) => `/api/mrp/productions/${id}/check`),
    serverButton('done', 'Mark as Done', (id) => `/api/mrp/productions/${id}/done`),
    serverButton('cancel', 'Cancel', (id) => `/api/mrp/productions/${id}/cancel`)
  ],
  'mrp.workorder': [
    serverButton('start', 'Start', (id) => `/api/mrp/workorders/${id}/start`),
    serverButton('pause', 'Pause', (id) => `/api/mrp/workorders/${id}/pause`),
    serverButton('done', 'Done', (id) => `/api/mrp/workorders/${id}/done`)
  ],
  'mrp.unbuild': [serverButton('unbuild', 'Unbuild', (id) => `/api/mrp/unbuilds/${id}/validate`)],
  'mrp.bom': [serverButton('price', 'Compute Price from BoM', (id) => `/api/mrp/boms/${id}/compute-price`)],
  'mrp.workcenter': [serverButton('unblock', 'Unblock', (id) => `/api/mrp/workcenters/${id}/unblock`)],
  'account.asset': [
    serverButton('confirm', 'Confirm', (id) => `/api/accounting/assets/${id}/confirm`),
    serverButton('depreciate', 'Post Depreciation', (id) => `/api/accounting/assets/${id}/depreciate`)
  ],
  'ir.cron': [
    {
      key: 'run',
      label: 'Run Manually',
      icon: <PlayCircleOutlined />,
      run: async (token, id) => {
        const r = await apiFetch<{ ok: boolean; message: string }>(`/api/cron/${id}/run`, token, { method: 'POST' });
        if (!r.ok) throw new Error(r.message);
        return r.message;
      }
    }
  ]
};

/** Developer mode (?debug=1 / assets / tests): the URL always mirrors the debug level. */
const debugOn = () => {
  const d = new URLSearchParams(window.location.search).get('debug');
  return d === '1' || d === 'assets' || d === 'tests';
};

/** Field label; in developer mode it shows the technical name with the field inspector tooltip (as on the dedicated forms). */
const FieldLabel: React.FC<{ model: string; name: string; def: FieldDef; readonly?: boolean; size?: 'sm' | 'md' }> = ({ model, name, def, readonly, size = 'md' }) =>
  debugOn() ? (
    <SakaFieldLabel
      label={def.string}
      model={model}
      field={name}
      type={def.type}
      relation={def.relation ?? undefined}
      required={def.required}
      readonly={readonly ?? (def.readonly || !def.store)}
      help={def.help ?? undefined}
      debugLevel="1"
    />
  ) : (
    <span className={size === 'sm' ? 'text-xs font-semibold text-[#5A6A85]' : undefined}>
      {def.string}
      {def.required && <span className="text-rose-500">*</span>}
    </span>
  );

interface WidgetProps {
  token: string;
  name: string;
  def: FieldDef;
  value: unknown;
  readonly: boolean;
  onChange: (v: unknown) => void;
  onOpenRelated?: (model: string, id: string) => void;
}

const isSimple = (f: FieldDef) => f.type !== 'one2many' && f.type !== 'many2many';

/** many2one: remote name_search select + internal link. */
const Many2OneWidget: React.FC<WidgetProps> = ({ token, def, value, readonly, onChange, onOpenRelated }) => {
  const current = Array.isArray(value) ? (value as [string, string]) : null;
  const [opts, setOpts] = useState<{ value: string; label: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(false);
  const search = useCallback(
    async (q: string) => {
      if (!def.relation) return;
      setLoading(true);
      try {
        setOpts((await orm(token).nameSearch(def.relation, q, 12)).map((r) => ({ value: r.id, label: r.display_name })));
      } finally {
        setLoading(false);
      }
    },
    [def.relation, token]
  );
  const options = current && !opts.some((o) => o.value === current[0]) ? [{ value: current[0], label: current[1] }, ...opts] : opts;
  const openCurrent = () => (canOpenModel(def.relation!) ? openRecord(def.relation!, current![0]) : onOpenRelated?.(def.relation!, current![0]));
  if (readonly) {
    return current ? (
      <div className="saka-m2o-readonly">
        {def.relation ? <RecordLink onOpen={openCurrent}>{current[1]}</RecordLink> : current[1]}
      </div>
    ) : (
      <div className="saka-m2o-readonly text-[#5A6A85]">—</div>
    );
  }
  const canOpen = !!current && !!def.relation && (canOpenModel(def.relation) || !!onOpenRelated);
  return (
    <div className="saka-m2o">
      <Select
        {...M2O_SELECT_PROPS}
        className="flex-1 min-w-0"
        showSearch
        allowClear={!def.required}
        value={current?.[0]}
        filterOption={false}
        open={open}
        onOpenChange={setOpen}
        onSearch={(q) => void search(q)}
        onFocus={() => !opts.length && void search('')}
        notFoundContent={loading ? <Spin size="small" /> : undefined}
        options={options}
        popupRender={(menu) => searchMoreFooter(menu, () => { setOpen(false); setMore(true); })}
        onChange={(id, opt) => onChange(id ? [id, (opt as { label: string }).label] : false)}
      />
      {canOpen && <Many2OneArrow onOpen={openCurrent} />}
      <SearchMoreModal
        open={more}
        title={def.string}
        onClose={() => setMore(false)}
        fetch={async (q) => (await orm(token).nameSearch(def.relation!, q, 80)).map((r) => ({ value: r.id, label: r.display_name, text: r.display_name }))}
        onPick={(v) => {
          void orm(token).nameGet(def.relation!, [String(v)]).then((n) => onChange([String(v), n[0]?.display_name ?? String(v)]));
        }}
      />
    </div>
  );
};

/** many2many: tags select with remote search. Value = ids[]. */
const Many2ManyWidget: React.FC<WidgetProps & { names: Record<string, string> }> = ({ token, def, value, readonly, onChange, names }) => {
  const ids = (Array.isArray(value) ? value : []) as string[];
  const [opts, setOpts] = useState<{ value: string; label: string }[]>([]);
  const search = async (q: string) => def.relation && setOpts((await orm(token).nameSearch(def.relation, q, 20)).map((r) => ({ value: r.id, label: r.display_name })));
  const options = [...ids.filter((id) => !opts.some((o) => o.value === id)).map((id) => ({ value: id, label: names[id] ?? id.slice(0, 8) })), ...opts];
  return (
    <Select
      mode="multiple"
      className="w-full"
      disabled={readonly}
      value={ids}
      filterOption={false}
      onSearch={(q) => void search(q)}
      onFocus={() => !opts.length && void search('')}
      options={options}
      onChange={(v) => onChange(v)}
      tagRender={({ label, closable, onClose }) => (
        <Tag color="blue" closable={closable} onClose={onClose} className="rounded-full m-0.5">
          {label}
        </Tag>
      )}
    />
  );
};

export const FieldWidget: React.FC<WidgetProps & { names?: Record<string, string> }> = (p) => {
  const { def, value, readonly, onChange } = p;
  switch (def.type) {
    case 'boolean':
      return <Switch checked={!!value} disabled={readonly} onChange={onChange} />;
    case 'integer':
    case 'float':
    case 'monetary':
      return (
        <InputNumber
          className="w-full"
          disabled={readonly}
          value={value === null || value === undefined || value === false ? null : Number(value)}
          precision={def.type === 'integer' ? 0 : undefined}
          formatter={def.type === 'monetary' ? (v) => `${v ?? ''}`.replace(/\B(?=(\d{3})+(?!\d))/g, '.') : undefined}
          parser={def.type === 'monetary' ? (v) => Number((v ?? '').replace(/\./g, '')) as unknown as number : undefined}
          prefix={def.type === 'monetary' ? 'Rp' : undefined}
          onChange={(v) => onChange(v ?? 0)}
        />
      );
    case 'date':
      return (
        <DatePicker
          className="w-full"
          disabled={readonly}
          value={value ? dayjs(String(value)) : null}
          format="DD/MM/YYYY"
          onChange={(d) => onChange(d ? d.format('YYYY-MM-DD') : false)}
        />
      );
    case 'datetime':
      return <Input disabled value={value ? new Date(String(value)).toLocaleString('id-ID') : ''} />;
    case 'selection':
      return (
        <Select
          className="w-full"
          disabled={readonly}
          allowClear={!def.required}
          value={(value as string) || undefined}
          options={(def.selection ?? []).map(([k, l]) => ({ value: k, label: l }))}
          onChange={(v) => onChange(v ?? false)}
        />
      );
    case 'text':
      return <Input.TextArea disabled={readonly} autoSize={{ minRows: 2, maxRows: 6 }} value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value)} />;
    case 'many2one':
      return <Many2OneWidget {...p} />;
    case 'many2many':
      return <Many2ManyWidget {...p} names={p.names ?? {}} />;
    default:
      return <Input disabled={readonly} value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value)} />;
  }
};

/** Convert a widget value to the API write format. */
const toApi = (def: FieldDef, v: unknown): unknown => {
  if (def.type === 'many2one') return Array.isArray(v) ? v[0] : false;
  if (def.type === 'many2many') return [[6, 0, (v as string[]) ?? []]];
  return v;
};

/* ------------------------------------------------------------------ one2many */

interface O2MLine {
  key: string;
  id?: string;
  values: Values;
  state: 'saved' | 'new' | 'changed';
}

const One2ManyEditor: React.FC<{
  token: string;
  def: FieldDef;
  ids: string[];
  readonly: boolean;
  onCommands: (cmds: unknown[]) => void;
}> = ({ token, def, ids, readonly, onCommands }) => {
  const [coFields, setCoFields] = useState<Fields | null>(null);
  const [lines, setLines] = useState<O2MLine[]>([]);
  const [deleted, setDeleted] = useState<string[]>([]);
  const [editing, setEditing] = useState<O2MLine | null>(null);
  const [draft, setDraft] = useState<Values>({});

  useEffect(() => {
    if (!def.relation) return;
    const api = orm(token);
    void (async () => {
      const f = await api.fieldsGet(def.relation!);
      setCoFields(f);
      const rows = ids.length ? await api.searchRead(def.relation!, [['id', 'in', ids]], undefined, 200) : [];
      setLines(rows.map((r) => ({ key: r.id, id: r.id, values: r, state: 'saved' })));
      setDeleted([]);
    })();
  }, [def.relation, ids, token]);

  const editable = useMemo(
    () =>
      coFields
        ? Object.entries(coFields).filter(([n, f]) => n !== 'id' && n !== def.relation_field && n !== 'company_id' && isSimple(f) && f.store && !f.readonly)
        : [],
    [coFields, def.relation_field]
  );
  const columns = editable.slice(0, 5);

  // emit commands whenever lines change
  useEffect(() => {
    if (!coFields) return;
    const cmds: unknown[] = [];
    for (const l of lines) {
      const vals = Object.fromEntries(editable.filter(([n]) => n in l.values).map(([n, f]) => [n, toApi(f, l.values[n])]));
      if (l.state === 'new') cmds.push([0, 0, vals]);
      if (l.state === 'changed' && l.id) cmds.push([1, l.id, vals]);
    }
    deleted.forEach((id) => cmds.push([2, id]));
    onCommands(cmds);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, deleted]);

  const openLine = (l: O2MLine | null) => {
    setEditing(l ?? { key: `new-${Date.now()}`, values: {}, state: 'new' });
    setDraft({ ...(l?.values ?? {}) });
  };
  const commitLine = () => {
    if (!editing) return;
    const missing = editable.filter(([n, f]) => f.required && (draft[n] === undefined || draft[n] === '' || draft[n] === false)).map(([, f]) => f.string);
    if (missing.length) {
      Modal.warning({ title: 'Field wajib', content: missing.join(', ') });
      return;
    }
    setLines((ls) => {
      const exists = ls.some((x) => x.key === editing.key);
      const updated: O2MLine = { ...editing, values: draft, state: editing.state === 'saved' ? 'changed' : editing.state };
      return exists ? ls.map((x) => (x.key === editing.key ? updated : x)) : [...ls, updated];
    });
    setEditing(null);
  };

  if (!coFields) return <Spin size="small" />;
  return (
    <div className="space-y-2">
      <Table
        size="small"
        rowKey="key"
        pagination={false}
        dataSource={lines}
        locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Belum ada baris" /> }}
        onRow={(l) => ({ onClick: () => !readonly && openLine(l), className: readonly ? '' : 'cursor-pointer' })}
        columns={[
          ...columns.map(([n, f]) => ({
            key: n,
            title: def.relation ? <FieldLabel model={def.relation} name={n} def={f} /> : f.string,
            align: (['monetary', 'float', 'integer'].includes(f.type) ? 'right' : 'left') as 'left' | 'right',
            render: (_: unknown, l: O2MLine) => displayValue(f, l.values[n])
          })),
          {
            key: '_state',
            width: 90,
            render: (_: unknown, l: O2MLine) =>
              l.state !== 'saved' ? <Tag color={l.state === 'new' ? 'green' : 'blue'} className="m-0">{l.state === 'new' ? 'baru' : 'diubah'}</Tag> : null
          },
          ...(readonly
            ? []
            : [
                {
                  key: '_del',
                  width: 40,
                  render: (_: unknown, l: O2MLine) => (
                    <Button
                      type="text"
                      size="small"
                      danger
                      icon={<DeleteOutlined />}
                      onClick={(e) => {
                        e.stopPropagation();
                        setLines((ls) => ls.filter((x) => x.key !== l.key));
                        if (l.id) setDeleted((d) => [...d, l.id!]);
                      }}
                    />
                  )
                }
              ])
        ]}
      />
      {!readonly && (
        <Button type="link" size="small" icon={<PlusOutlined />} onClick={() => openLine(null)} className="px-0">
          Add a line
        </Button>
      )}
      <Modal open={!!editing} title={editing?.state === 'new' ? `Tambah ${def.string}` : `Ubah ${def.string}`} onOk={commitLine} onCancel={() => setEditing(null)} okText="Simpan baris" destroyOnHidden>
        <div className="grid grid-cols-1 gap-3 pt-2">
          {editable.map(([n, f]) => (
            <label key={n} className="space-y-1 block">
              <FieldLabel model={def.relation ?? ''} name={n} def={f} size="sm" />
              <FieldWidget token={token} name={n} def={f} value={draft[n]} readonly={false} onChange={(v) => setDraft((d) => ({ ...d, [n]: v }))} />
            </label>
          ))}
        </div>
      </Modal>
    </div>
  );
};

/* ------------------------------------------------------------------ form */

interface FormProps {
  token: string;
  model: string;
  modelName: string;
  writable: boolean;
  id: string | null;
  /** Default values for a new record (menu action context). */
  defaults?: Record<string, unknown>;
  onBack: () => void;
  onSaved: (id: string) => void;
  onOpenRelated: (model: string, id: string) => void;
  onMessage: (m: string, isError?: boolean) => void;
}

export const GenericForm: React.FC<FormProps> = ({ token, model, modelName, writable, id, defaults, onBack, onSaved, onOpenRelated, onMessage }) => {
  const api = useMemo(() => orm(token), [token]);
  const [fields, setFields] = useState<Fields | null>(null);
  const [record, setRecord] = useState<OrmRecord | null>(null);
  const [edits, setEdits] = useState<Values>({});
  const [o2mCmds, setO2mCmds] = useState<Record<string, unknown[]>>({});
  const [m2mNames, setM2mNames] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    void (async () => {
      try {
        const f = await api.fieldsGet(model);
        setFields(f);
        if (id) {
          const r = await api.read(model, id);
          setRecord(r);
          const names: Record<string, string> = {};
          for (const [n, def] of Object.entries(f))
            if (def.type === 'many2many' && def.relation && Array.isArray(r[n]) && (r[n] as string[]).length)
              (await api.nameGet(def.relation, r[n] as string[])).forEach((x) => (names[x.id] = x.display_name));
          setM2mNames(names);
        } else {
          setRecord(null);
        }
        setEdits(!id && defaults ? Object.fromEntries(Object.entries(defaults).filter(([n]) => n in f)) : {});
        setO2mCmds({});
      } catch (e) {
        onMessage(e instanceof Error ? e.message : 'Gagal memuat record.', true);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, model, id, reloadKey]);

  const value = (n: string) => (n in edits ? edits[n] : record?.[n] ?? (fields?.[n]?.type === 'boolean' && n === 'active' && !id ? true : undefined));
  const dirty = Object.keys(edits).length > 0 || Object.values(o2mCmds).some((c) => c.length > 0);
  const readonlyForm = !writable;

  const save = async () => {
    if (!fields) return;
    const values: Values = {};
    for (const [n, v] of Object.entries(edits)) values[n] = toApi(fields[n], v);
    for (const [n, cmds] of Object.entries(o2mCmds)) if (cmds.length) values[n] = cmds;
    if (!id && 'active' in fields && !('active' in values)) values.active = true;
    setSaving(true);
    try {
      if (id) {
        await api.write(model, [id], values);
        onMessage('Tersimpan.');
        setReloadKey((k) => k + 1);
      } else {
        const res = await api.create(model, values);
        onMessage('Record dibuat.');
        onSaved(res.id);
      }
    } catch (e) {
      onMessage(e instanceof Error ? e.message : 'Gagal menyimpan.', true);
    } finally {
      setSaving(false);
    }
  };

  if (!fields) return <div className="py-16 text-center"><Spin /></div>;

  const simple = Object.entries(fields).filter(([n, f]) => n !== 'id' && n !== 'company_id' && isSimple(f));
  const x2many = Object.entries(fields).filter(([, f]) => !isSimple(f));
  const half = Math.ceil(simple.length / 2);
  const isArchived = record && 'active' in fields && record.active === false;

  const renderField = ([n, f]: [string, FieldDef]) => (
    <div key={n} className={`grid ${debugOn() ? 'grid-cols-[200px_minmax(0,1fr)]' : 'grid-cols-[150px_minmax(0,1fr)]'} items-center gap-3 py-1`}>
      <span className="text-[13px] font-semibold text-[#2A3547] dark:text-slate-200 min-w-0 [&>span]:flex-wrap">
        <FieldLabel model={model} name={n} def={f} readonly={readonlyForm || f.readonly || !f.store} />
        {f.help && <span className="block text-[10px] font-normal text-[#5A6A85]">{f.help}</span>}
      </span>
      <FieldWidget
        token={token}
        name={n}
        def={f}
        value={value(n)}
        names={m2mNames}
        readonly={readonlyForm || f.readonly || !f.store}
        onChange={(v) => setEdits((e) => ({ ...e, [n]: v }))}
        onOpenRelated={onOpenRelated}
      />
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="mm-card bg-white dark:bg-[#1A2537] px-4 py-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={onBack} className="text-[#00A1FF] hover:underline text-sm">
          {modelName}
        </button>
        <span className="text-sm font-semibold">/ {record?.display_name ?? 'New'}</span>
        {isArchived && <Tag color="orange">Archived</Tag>}
        {writable && (
          <>
            <Button size="small" type="primary" icon={<SaveOutlined />} disabled={!dirty} loading={saving} onClick={() => void save()}>
              Save
            </Button>
            {dirty && (
              <Button size="small" icon={<UndoOutlined />} onClick={() => (id ? setReloadKey((k) => k + 1) : onBack())}>
                Discard
              </Button>
            )}
          </>
        )}
        {id &&
          !dirty &&
          (MODEL_BUTTONS[model] ?? []).map((b) => (
            <Button
              key={b.key}
              size="small"
              icon={b.icon}
              loading={running === b.key}
              onClick={async () => {
                setRunning(b.key);
                try {
                  onMessage(await b.run(token, id));
                } catch (e) {
                  onMessage(e instanceof Error ? e.message : 'Gagal.', true);
                } finally {
                  setRunning(null);
                  setReloadKey((k) => k + 1);
                }
              }}
            >
              {b.label}
            </Button>
          ))}
        {model === 'mail.template' && id && !dirty && (
          <MailTemplatePreview token={token} templateId={id} model={typeof record?.model === 'string' ? record.model : undefined} />
        )}
        {writable && id && (
          <Dropdown
            trigger={['click']}
            menu={{
              items: [
                {
                  key: 'copy',
                  icon: <CopyOutlined />,
                  label: 'Duplicate',
                  onClick: async () => {
                    try {
                      const r = await api.copy(model, id);
                      onMessage('Record diduplikasi.');
                      onSaved(r.id);
                    } catch (e) {
                      onMessage(e instanceof Error ? e.message : 'Gagal duplikasi.', true);
                    }
                  }
                },
                ...('active' in fields
                  ? [
                      {
                        key: 'archive',
                        icon: <InboxOutlined />,
                        label: isArchived ? 'Unarchive' : 'Archive',
                        onClick: async () => {
                          try {
                            await api.archive(model, [id], !!isArchived);
                            setReloadKey((k) => k + 1);
                          } catch (e) {
                            onMessage(e instanceof Error ? e.message : 'Gagal.', true);
                          }
                        }
                      }
                    ]
                  : []),
                {
                  key: 'delete',
                  danger: true,
                  icon: <DeleteOutlined />,
                  label: (
                    <Popconfirm
                      title="Hapus record ini?"
                      onConfirm={async () => {
                        try {
                          await api.unlink(model, [id]);
                          onMessage('Record dihapus.');
                          onBack();
                        } catch (e) {
                          onMessage(e instanceof Error ? e.message : 'Gagal menghapus.', true);
                        }
                      }}
                    >
                      <span onClick={(e) => e.stopPropagation()}>Delete</span>
                    </Popconfirm>
                  )
                }
              ]
            }}
          >
            <Button size="small" icon={<SettingOutlined />}>
              Action
            </Button>
          </Dropdown>
        )}
        {!writable && <Tag className="ml-auto">read-only (model bisnis — ubah lewat modulnya)</Tag>}
        <Tag className="font-mono text-[10px] ml-auto">{model}</Tag>
      </div>

      <div className="mm-card saka-page bg-white dark:bg-[#1A2537] p-6 space-y-6">
        <div className="text-2xl font-bold text-[#111C2D] dark:text-white">{record?.display_name ?? `New ${modelName}`}</div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-10">
          <div>{simple.slice(0, half).map(renderField)}</div>
          <div>{simple.slice(half).map(renderField)}</div>
        </div>
        {x2many.map(([n, f]) => (
          <div key={n} className="space-y-2">
            <div className="text-sm font-semibold border-b border-[#EEF2F6] dark:border-slate-700 pb-1">
              <FieldLabel model={model} name={n} def={f} />
            </div>
            {f.type === 'one2many' ? (
              <One2ManyEditor
                token={token}
                def={f}
                ids={(record?.[n] as string[]) ?? []}
                readonly={readonlyForm || !f.store}
                onCommands={(cmds) => setO2mCmds((c) => ({ ...c, [n]: cmds }))}
              />
            ) : (
              <FieldWidget token={token} name={n} def={f} value={value(n)} names={m2mNames} readonly={readonlyForm} onChange={(v) => setEdits((e) => ({ ...e, [n]: v }))} />
            )}
          </div>
        ))}
        {!simple.length && !x2many.length && <Empty />}
      </div>
    </div>
  );
};

