import React, { useEffect, useMemo, useState } from 'react';
import { Button, Input, InputNumber, Select, Spin } from 'antd';
import { SaveOutlined } from '@ant-design/icons';
import { apiFetch } from '../api';
import { AppSettingDef, AppSettingsResponse, loadAppSettings, setAppSettings } from '../appSettings';

/** Settings of one app (Sales, Purchase, Inventory, Invoicing), grouped in sections like a classic ERP settings page. */
export const AppSettingsPanel: React.FC<{
  token: string;
  app: AppSettingDef['app'];
  onMessage: (m: string, isError?: boolean) => void;
  extra?: React.ReactNode;
}> = ({ token, app, onMessage, extra }) => {
  const [data, setData] = useState<AppSettingsResponse | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void loadAppSettings(token).then((r) => {
      setData(r);
      setDraft(r?.values ?? {});
    });
  }, [token]);

  const defs = useMemo(() => (data?.settings ?? []).filter((s) => s.app === app), [data, app]);
  const sections = useMemo(() => [...new Set(defs.map((d) => d.section))], [defs]);
  const dirty = defs.some((d) => (draft[d.key] ?? '') !== (data?.values[d.key] ?? ''));

  const save = async () => {
    setSaving(true);
    try {
      const changed = Object.fromEntries(defs.filter((d) => draft[d.key] !== data?.values[d.key]).map((d) => [d.key, draft[d.key] ?? '']));
      const values = await apiFetch<Record<string, string>>('/api/settings/apps', token, { method: 'PUT', body: JSON.stringify(changed) });
      setAppSettings(values);
      setData((d) => (d ? { ...d, values } : d));
      setDraft(values);
      onMessage('Pengaturan disimpan.');
    } catch (e) {
      onMessage(e instanceof Error ? e.message : 'Gagal menyimpan pengaturan.', true);
    } finally {
      setSaving(false);
    }
  };

  if (!data) return <div className="py-16 text-center"><Spin /></div>;
  const ro = !data.canEdit;
  const control = (d: AppSettingDef) => {
    const v = draft[d.key] ?? d.default;
    const set = (nv: string) => setDraft((x) => ({ ...x, [d.key]: nv }));
    if (d.type === 'select')
      return <Select className="w-full max-w-xs" disabled={ro} value={v} onChange={set} options={(d.options ?? []).map((o) => ({ value: o.value, label: o.label }))} />;
    if (d.type === 'number')
      return <InputNumber className="w-40" disabled={ro} min={d.min ?? undefined} max={d.max ?? undefined} value={Number(v)} onChange={(n) => set(String(n ?? d.default))} />;
    return <Input.TextArea disabled={ro} autoSize={{ minRows: 2, maxRows: 6 }} maxLength={2000} value={v} onChange={(e) => set(e.target.value)} />;
  };

  return (
    <div className="saka-settings-page">
      {(dirty || ro) && (
        <div className="sticky top-0 z-10 flex items-center gap-3 px-6 py-2 bg-white/95 dark:bg-[#1A2537]/95 border-b border-[#E5EAEF] dark:border-slate-700">
          {ro ? (
            <span className="text-[12px] text-[#5A6A85]">Hanya admin yang bisa mengubah pengaturan ini.</span>
          ) : (
            <>
              <Button size="small" type="primary" icon={<SaveOutlined />} loading={saving} onClick={() => void save()}>
                Save
              </Button>
              <Button size="small" onClick={() => setDraft(data.values)}>
                Discard
              </Button>
            </>
          )}
        </div>
      )}
      {sections.map((sec) => (
        <section key={sec} className="saka-settings-section">
          <h3>{sec}</h3>
          <div className="saka-settings-grid">
            {defs
              .filter((d) => d.section === sec)
              .map((d) => (
                <div key={d.key} className={`saka-setting ${d.type === 'text' ? 'col-span-full' : ''}`}>
                  <div className="saka-setting-title">{d.label}</div>
                  <div className="saka-setting-help">{d.help}</div>
                  <div className="mt-2">{control(d)}</div>
                </div>
              ))}
          </div>
        </section>
      ))}
      {extra}
    </div>
  );
};
