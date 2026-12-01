import React, { useEffect, useState } from 'react';
import { Alert, Button, Modal, Select, Spin } from 'antd';
import { EyeOutlined } from '@ant-design/icons';
import { apiFetch } from '../../api';

interface Rendered {
  subject: string;
  email_from?: string | null;
  email_to?: string | null;
  email_cc?: string | null;
  body_html: string;
  record?: string | null;
  warnings: string[];
}

/** "Preview" for mail.template: pick a record of the template's model and see the rendered email. */
export const MailTemplatePreview: React.FC<{ token: string; templateId: string; model?: string }> = ({ token, templateId, model }) => {
  const [open, setOpen] = useState(false);
  const [resId, setResId] = useState<string | undefined>();
  const [opts, setOpts] = useState<{ value: string; label: string }[]>([]);
  const [data, setData] = useState<Rendered | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const search = async (q: string) => {
    if (!model) return;
    try {
      const hits = await apiFetch<{ id: string; display_name: string }[]>(
        `/api/orm/${model}/name_search?name=${encodeURIComponent(q)}&limit=20`,
        token
      );
      setOpts(hits.map((h) => ({ value: h.id, label: h.display_name })));
    } catch {
      setOpts([]);
    }
  };

  useEffect(() => {
    if (!open) return;
    void search('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, model]);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setLoading(true);
    setError(null);
    apiFetch<Rendered>(`/api/mail/templates/${templateId}/render`, token, {
      method: 'POST',
      body: JSON.stringify({ resId: resId ?? null })
    })
      .then((r) => alive && setData(r))
      .catch((e) => alive && (setData(null), setError(e instanceof Error ? e.message : 'Gagal merender template.')))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [open, resId, templateId, token]);

  const row = (label: string, v?: string | null) => (
    <div className="grid grid-cols-[70px_1fr] gap-2 text-[13px]">
      <span className="text-[#5A6A85]">{label}</span>
      <span className="font-medium break-all">{v || <span className="text-[#5A6A85] italic">—</span>}</span>
    </div>
  );

  return (
    <>
      <Button size="small" icon={<EyeOutlined />} onClick={() => setOpen(true)}>
        Preview
      </Button>
      <Modal open={open} onCancel={() => setOpen(false)} footer={null} width={760} title="Preview email" destroyOnClose>
        <div className="space-y-3">
          <Select
            showSearch
            allowClear
            className="w-full"
            placeholder={data?.record ? `Contoh: ${data.record} (record terbaru)` : 'Pilih record untuk contoh'}
            filterOption={false}
            onSearch={(q) => void search(q)}
            options={opts}
            value={resId}
            onChange={(v) => setResId(v)}
          />
          {error && <Alert type="error" showIcon message={error} />}
          {data && data.warnings.length > 0 && (
            <Alert type="warning" showIcon message="Placeholder bermasalah" description={<ul className="list-disc pl-4">{data.warnings.map((w) => <li key={w}>{w}</li>)}</ul>} />
          )}
          <Spin spinning={loading}>
            {data && (
              <div className="rounded-lg border border-[#E5EAEF] dark:border-slate-700 overflow-hidden">
                <div className="px-4 py-3 space-y-1 bg-[#F6F9FC] dark:bg-[#111C2D] border-b border-[#E5EAEF] dark:border-slate-700">
                  {row('From', data.email_from)}
                  {row('To', data.email_to)}
                  {data.email_cc && row('Cc', data.email_cc)}
                  <div className="pt-1 text-[15px] font-semibold">{data.subject}</div>
                </div>
                {/* sandbox without allow-scripts: template HTML can never run code */}
                <iframe title="Isi email" sandbox="" srcDoc={`<!doctype html><meta charset="utf-8"><base target="_blank"><body style="font:14px/1.6 system-ui,sans-serif;color:#2A3547;margin:16px">${data.body_html}</body>`} className="w-full h-[340px] bg-white" />
              </div>
            )}
          </Spin>
        </div>
      </Modal>
    </>
  );
};
