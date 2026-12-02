import React, { useCallback, useEffect, useState } from 'react';
import { Button, Empty, Input, Spin } from 'antd';
import { ArrowRightOutlined, MessageOutlined, ReloadOutlined } from '@ant-design/icons';
import { apiFetch } from '../api';

interface ChatterMessage {
  id: string;
  type: 'notification' | 'comment';
  body?: string | null;
  author: string;
  date: string;
  tracking: { field: string; label: string; oldValue?: string | null; newValue?: string | null }[];
}

const when = (d: string) => {
  const t = new Date(d);
  const mins = Math.round((Date.now() - t.getTime()) / 60000);
  if (mins < 1) return 'baru saja';
  if (mins < 60) return `${mins} menit lalu`;
  if (mins < 24 * 60) return `${Math.round(mins / 60)} jam lalu`;
  return t.toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

/**
 * Chatter under a form: field tracking ("Status: Quotation → Sales Order") and notes.
 * `reloadKey` refreshes it after the form saves.
 */
export const RecordChatter: React.FC<{ token: string; model: string; resId?: string | null; reloadKey?: unknown }> = ({ token, model, resId, reloadKey }) => {
  const [msgs, setMsgs] = useState<ChatterMessage[] | null>(null);
  const [note, setNote] = useState('');
  const [posting, setPosting] = useState(false);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    if (!resId) return;
    try {
      setMsgs(await apiFetch<ChatterMessage[]>(`/api/mail/messages?model=${encodeURIComponent(model)}&resId=${resId}`, token));
    } catch {
      setMsgs([]);
    }
  }, [model, resId, token]);

  useEffect(() => {
    setMsgs(null);
    void load();
  }, [load, reloadKey]);

  if (!resId) return null;

  const post = async () => {
    if (!note.trim()) return;
    setPosting(true);
    try {
      await apiFetch('/api/mail/messages', token, { method: 'POST', body: JSON.stringify({ model, resId, body: note }) });
      setNote('');
      setOpen(false);
      await load();
    } finally {
      setPosting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto mt-3 saka-chatter">
      <div className="flex items-center gap-2 mb-2">
        <Button size="small" icon={<MessageOutlined />} onClick={() => setOpen((o) => !o)}>
          Log note
        </Button>
        <Button size="small" type="text" icon={<ReloadOutlined />} onClick={() => void load()} aria-label="Muat ulang" />
      </div>
      {open && (
        <div className="mb-3 flex gap-2 items-start">
          <Input.TextArea autoSize={{ minRows: 2, maxRows: 6 }} maxLength={4000} value={note} placeholder="Tulis catatan internal…" onChange={(e) => setNote(e.target.value)} />
          <Button type="primary" loading={posting} disabled={!note.trim()} onClick={() => void post()}>
            Log
          </Button>
        </div>
      )}
      {msgs === null ? (
        <div className="py-4 text-center"><Spin size="small" /></div>
      ) : msgs.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Belum ada aktivitas" />
      ) : (
        <ul className="space-y-3 list-none p-0 m-0">
          {msgs.map((m) => (
            <li key={m.id} className="flex gap-3">
              <span className="w-8 h-8 shrink-0 rounded-full bg-gradient-to-br from-[#00A1FF] to-[#8965E5] text-white text-xs font-bold flex items-center justify-center">
                {m.author.charAt(0).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-[13px]">
                  <span className="font-semibold text-[#111C2D] dark:text-slate-100">{m.author}</span>
                  <span className="ml-2 text-[11px] text-[#6B7280]" title={new Date(m.date).toLocaleString('id-ID')}>{when(m.date)}</span>
                </div>
                {m.body && (
                  <div className={`text-[13px] whitespace-pre-wrap ${m.type === 'comment' ? 'mt-1 px-3 py-2 rounded-lg bg-[#F3F5F8] dark:bg-slate-800/60' : 'text-[#5A6A85] dark:text-slate-400'}`}>
                    {m.body}
                  </div>
                )}
                {m.tracking.length > 0 && (
                  <ul className="list-none p-0 m-0 mt-0.5 space-y-0.5">
                    {m.tracking.map((t) => (
                      <li key={t.field} className="text-[13px] text-[#374151] dark:text-slate-300 flex flex-wrap items-center gap-1.5">
                        <span className="text-[#6B7280]">{t.oldValue || 'None'}</span>
                        <ArrowRightOutlined className="text-[10px] text-[#9CA3AF]" />
                        <span className="font-medium">{t.newValue || 'None'}</span>
                        <span className="text-[12px] text-[#6B7280]">({t.label})</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
