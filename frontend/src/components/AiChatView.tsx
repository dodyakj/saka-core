import React, { useEffect, useRef, useState } from 'react';
import { Alert, Button, Input, Table, Tag, Tooltip } from 'antd';
import {
  ArrowUpOutlined,
  ClearOutlined,
  CopyOutlined,
  RobotOutlined,
  SettingOutlined,
  ThunderboltOutlined,
  UserOutlined
} from '@ant-design/icons';
import { apiFetch } from '../api';
import { AiChatMessage, AiChatResponse, DebugLevel } from '../types';
import { AiSettingsDrawer, AiSettingsView } from './AiSettingsDrawer';

interface Props {
  token: string;
  companyName: string;
  edition: 'CORE' | 'PRIME';
  debugLevel: DebugLevel;
  compact?: boolean;
  initialPrompt?: string | null;
  onConsumeInitialPrompt?: () => void;
  onMessage?: (msg: string, isError?: boolean) => void;
}

const QUICK_PROMPTS = [
  'Laporan keuangan tahun ini: pendapatan, laba bersih & kas?',
  'Ringkasan penjualan & order To Invoice',
  'Cek stok gudang & persediaan menipis',
  'Faktur belum lunas & tagihan vendor',
  'Laporan pembelian PO & Goods Receipt',
  'Log audit & aktivitas sistem'
];

const now = () => new Date().toLocaleTimeString('id-ID', { hour12: false, hour: '2-digit', minute: '2-digit' });

/** Markdown-lite: headings, bullets, numbered lists, **bold**, *italic*, `code`. */
function renderInline(text: string, keyBase: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*)/g);
  return parts.map((part, j) => {
    const k = `${keyBase}-${j}`;
    if (part.startsWith('**') && part.endsWith('**'))
      return (
        <strong key={k} className="text-[#111C2D] dark:text-white font-semibold">
          {part.slice(2, -2)}
        </strong>
      );
    if (part.startsWith('`') && part.endsWith('`'))
      return (
        <code key={k} className="px-1 py-0.5 rounded bg-slate-500/10 font-mono text-[12px]">
          {part.slice(1, -1)}
        </code>
      );
    if (part.length > 2 && part.startsWith('*') && part.endsWith('*'))
      return (
        <em key={k} className="text-[#5A6A85] dark:text-slate-400">
          {part.slice(1, -1)}
        </em>
      );
    return <React.Fragment key={k}>{part}</React.Fragment>;
  });
}

function renderFormattedText(text: string) {
  return text.split('\n').map((raw, i) => {
    const line = raw.trimEnd();
    if (!line.trim()) return <div key={i} className="h-2" />;
    const h = line.match(/^#{1,4}\s+(.*)$/);
    if (h)
      return (
        <div key={i} className="font-semibold text-[14px] text-[#111C2D] dark:text-white mt-1">
          {renderInline(h[1], `h${i}`)}
        </div>
      );
    const b = line.match(/^\s*(?:[-•*])\s+(.*)$/);
    if (b)
      return (
        <div key={i} className="flex gap-2 pl-1">
          <span className="text-[#00A1FF] mt-[1px]">•</span>
          <span>{renderInline(b[1], `b${i}`)}</span>
        </div>
      );
    const n = line.match(/^\s*(\d+)[.)]\s+(.*)$/);
    if (n)
      return (
        <div key={i} className="flex gap-2 pl-1">
          <span className="text-[#00A1FF] font-semibold tabular-nums">{n[1]}.</span>
          <span>{renderInline(n[2], `n${i}`)}</span>
        </div>
      );
    if (/^\|.*\|$/.test(line.trim()))
      return (
        <div key={i} className="font-mono text-[12px] whitespace-pre overflow-x-auto">
          {line}
        </div>
      );
    return <div key={i}>{renderInline(line, `p${i}`)}</div>;
  });
}

const toneColor = (tone?: string | null) =>
  tone === 'warning' || tone === 'amber'
    ? '#D97706'
    : tone === 'success' || tone === 'green'
    ? '#00A994'
    : tone === 'danger'
    ? '#E11D48'
    : tone === 'purple'
    ? '#8965E5'
    : '#00A1FF';

export const AiChatView: React.FC<Props> = ({
  token,
  companyName,
  edition,
  debugLevel,
  compact = false,
  initialPrompt,
  onConsumeInitialPrompt,
  onMessage
}) => {
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState<AiSettingsView | null>(null);
  const welcome: AiChatMessage = {
    id: 'welcome',
    role: 'assistant',
    timestamp: now(),
    text: `Halo! Saya **SAKA-AI** untuk **${companyName}**.\nTanyakan laporan keuangan tahun ini, penjualan & To Invoice, pembelian, stok gudang, atau audit trail — jawaban dihitung dari data ERP live.`
  };
  const [messages, setMessages] = useState<AiChatMessage[]>([welcome]);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    apiFetch<AiSettingsView>('/api/ai/settings', token)
      .then(setSettings)
      .catch(() => setSettings(null));
  }, [token]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, loading]);

  const llmActive = !!settings && settings.provider !== 'saka' && settings.provider !== 'disabled' && !!settings.model && (settings.hasApiKey || settings.provider === 'custom');

  const sendPrompt = async (customText?: string) => {
    const query = (customText ?? prompt).trim();
    if (!query || loading) return;
    if (!customText) setPrompt('');

    const history = messages
      .filter((m) => m.id !== 'welcome' && !m.error)
      .slice(-8)
      .map((m) => ({ role: m.role, content: m.text }));

    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', text: query, timestamp: now() }]);
    setLoading(true);
    try {
      const res = await apiFetch<AiChatResponse>('/api/ai/chat', token, {
        method: 'POST',
        body: JSON.stringify({ message: query, history })
      });
      setMessages((prev) => [...prev, { id: `a-${Date.now()}`, role: 'assistant', text: res.answer, timestamp: now(), response: res }]);
    } catch (err) {
      const errText = err instanceof Error ? err.message : 'Gagal memproses pertanyaan AI Chat.';
      setMessages((prev) => [...prev, { id: `err-${Date.now()}`, role: 'assistant', text: errText, error: errText, timestamp: now() }]);
      onMessage?.(errText, true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialPrompt) {
      onConsumeInitialPrompt?.();
      void sendPrompt(initialPrompt);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrompt]);

  const modelBadge = (
    <Tooltip title={llmActive ? `${settings?.provider} · ${settings?.model}` : 'SAKA-AI bawaan: tanya jawab langsung tanpa model eksternal. Klik untuk menghubungkan model (opsional).'}>
      <button
        type="button"
        onClick={() => setSettingsOpen(true)}
        className={`inline-flex items-center gap-1.5 max-w-[240px] rounded-full px-2.5 py-1 text-[11px] font-medium border transition hover:shadow-sm ${
          llmActive
            ? 'border-[#13DEB9]/40 bg-[#13DEB9]/10 text-[#00A994]'
            : 'border-[#8965E5]/40 bg-[#8965E5]/10 text-[#714B67] dark:text-purple-300'
        }`}
      >
        <span className={`h-1.5 w-1.5 rounded-full ${llmActive ? 'bg-[#13DEB9] animate-pulse' : 'bg-[#8965E5]'}`} />
        <span className="truncate">{llmActive ? settings?.model : 'SAKA-AI bawaan'}</span>
      </button>
    </Tooltip>
  );

  return (
    <div className={compact ? 'flex flex-col h-[calc(100vh-110px)] gap-3' : 'flex flex-col gap-3 max-w-5xl mx-auto h-[calc(100vh-150px)] min-h-[520px]'}>
      {/* header */}
      <div className="mm-card bg-white dark:bg-[#1A2537] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-10 w-10 shrink-0 rounded-xl bg-gradient-to-br from-[#00A1FF] to-[#8965E5] text-white flex items-center justify-center text-lg shadow-sm">
            <RobotOutlined />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-[15px] text-[#111C2D] dark:text-white">SAKA AI Copilot</span>
              <Tag className="m-0 rounded-full text-[10px] font-mono" color={edition === 'PRIME' ? 'gold' : 'green'}>
                {edition}
              </Tag>
              {debugLevel !== 'off' && (
                <Tag color="geekblue" className="m-0 font-mono text-[10px]">
                  POST /api/ai/chat
                </Tag>
              )}
            </div>
            <div className="text-[12px] text-[#5A6A85] dark:text-slate-400 truncate">Laporan ERP live untuk {companyName}</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {modelBadge}
          <Tooltip title="Pengaturan AI model & API key">
            <Button shape="circle" icon={<SettingOutlined />} onClick={() => setSettingsOpen(true)} aria-label="Pengaturan AI" />
          </Tooltip>
          <Tooltip title="Mulai percakapan baru">
            <Button shape="circle" icon={<ClearOutlined />} onClick={() => setMessages([welcome])} aria-label="Reset chat" />
          </Tooltip>
        </div>
      </div>

      {/* messages */}
      <div className="flex-1 min-h-0 overflow-y-auto px-1 space-y-4">
        {messages.map((m) =>
          m.role === 'user' ? (
            <div key={m.id} className="saka-chat-in flex justify-end gap-2.5">
              <div className="max-w-[78%] rounded-2xl rounded-tr-md bg-[#00A1FF] text-white px-4 py-2.5 text-[13px] leading-relaxed shadow-sm whitespace-pre-wrap">
                {m.text}
                <div className="text-[10px] text-white/70 text-right mt-1">{m.timestamp}</div>
              </div>
              <div className="h-8 w-8 shrink-0 rounded-full bg-[#00A1FF]/10 text-[#00A1FF] flex items-center justify-center">
                <UserOutlined />
              </div>
            </div>
          ) : (
            <div key={m.id} className="saka-chat-in flex gap-2.5">
              <div className="h-8 w-8 shrink-0 rounded-full bg-gradient-to-br from-[#00A1FF] to-[#8965E5] text-white flex items-center justify-center">
                <RobotOutlined />
              </div>
              <div className="group min-w-0 max-w-[88%] flex-1">
                <div className="rounded-2xl rounded-tl-md border border-[#E0E6EB] dark:border-slate-700/70 bg-white dark:bg-[#1A2537] px-4 py-3 shadow-sm">
                  {m.error ? (
                    <Alert type="error" showIcon message={m.error} className="rounded-lg" />
                  ) : (
                    <div className="space-y-3 text-[13px] leading-relaxed text-[#2A3547] dark:text-slate-200">
                      <div className="space-y-0.5">{renderFormattedText(m.text)}</div>

                      {m.response?.metrics && m.response.metrics.length > 0 && (
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                          {m.response.metrics.map((card, idx) => (
                            <div key={idx} className="rounded-xl border border-[#E0E6EB] dark:border-slate-700/60 bg-[#F8FAFD] dark:bg-slate-800/50 px-3 py-2">
                              <div className="text-[11px] text-[#5A6A85] dark:text-slate-400 truncate">{card.label}</div>
                              <div className="font-mono font-bold text-[14px] truncate" style={{ color: toneColor(card.tone) }}>
                                {card.value}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {m.response?.tables?.map((tbl, tIdx) => (
                        <div key={tIdx} className="space-y-1.5">
                          <div className="text-[12px] font-semibold text-[#111C2D] dark:text-slate-200">{tbl.title}</div>
                          <Table
                            size="small"
                            pagination={tbl.rows.length > 8 ? { pageSize: 8, size: 'small' } : false}
                            scroll={{ x: true }}
                            rowKey={(_, i) => `${tIdx}-${i}`}
                            dataSource={tbl.rows}
                            columns={tbl.columns.map((col) => ({
                              title: col,
                              dataIndex: col,
                              key: col,
                              render: (v: string) => <span className="font-mono text-[11px] whitespace-nowrap">{v}</span>
                            }))}
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2 mt-1 pl-1 text-[10px] text-[#5A6A85] dark:text-slate-500">
                  <span>{m.timestamp}</span>
                  {m.response?.source === 'llm' && <span>· {m.response.model}</span>}
                  {(m.response?.source === 'rules' || m.response?.source === 'saka') && <span>· SAKA-AI</span>}
                  {!m.error && m.id !== 'welcome' && (
                    <button
                      type="button"
                      className="opacity-0 group-hover:opacity-100 transition hover:text-[#00A1FF]"
                      onClick={() => {
                        void navigator.clipboard?.writeText(m.text);
                        onMessage?.('Jawaban disalin.');
                      }}
                    >
                      <CopyOutlined /> Salin
                    </button>
                  )}
                </div>
                {m.response?.suggestedFollowUps && m.id === messages[messages.length - 1]?.id && !loading && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {m.response.suggestedFollowUps.map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => void sendPrompt(f)}
                        className="rounded-full border border-[#00A1FF]/30 bg-[#00A1FF]/5 hover:bg-[#00A1FF]/15 text-[#0085D4] dark:text-sky-300 px-3 py-1 text-[11px] transition"
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )
        )}

        {loading && (
          <div className="saka-chat-in flex gap-2.5">
            <div className="h-8 w-8 shrink-0 rounded-full bg-gradient-to-br from-[#00A1FF] to-[#8965E5] text-white flex items-center justify-center">
              <RobotOutlined />
            </div>
            <div className="rounded-2xl rounded-tl-md border border-[#E0E6EB] dark:border-slate-700/70 bg-white dark:bg-[#1A2537] px-4 py-3 flex items-center gap-1.5">
              <span className="saka-typing" />
              <span className="saka-typing" style={{ animationDelay: '0.15s' }} />
              <span className="saka-typing" style={{ animationDelay: '0.3s' }} />
              <span className="ml-2 text-[12px] text-[#5A6A85]">{llmActive ? 'AI sedang menganalisis data ERP…' : 'Menghitung laporan…'}</span>
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* composer */}
      <div className="space-y-2">
        {messages.length <= 1 && (
          <div className="flex flex-wrap gap-1.5">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={loading}
                onClick={() => void sendPrompt(q)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#E0E6EB] dark:border-slate-700 bg-white dark:bg-[#1A2537] hover:border-[#00A1FF] hover:text-[#00A1FF] px-3 py-1.5 text-[12px] text-[#2A3547] dark:text-slate-300 transition disabled:opacity-50"
              >
                <ThunderboltOutlined className="text-[#00A1FF]" />
                {q}
              </button>
            ))}
          </div>
        )}
        <div className="flex items-end gap-2 rounded-2xl border border-[#D5DDE6] dark:border-slate-600 bg-white dark:bg-[#1A2537] pl-4 pr-2 py-2 shadow-sm focus-within:border-[#00A1FF] focus-within:ring-4 focus-within:ring-[#00A1FF]/10 transition">
          <Input.TextArea
            variant="borderless"
            value={prompt}
            autoSize={{ minRows: 1, maxRows: 6 }}
            maxLength={4000}
            placeholder="Tanya apa saja tentang data ERP… (Enter kirim, Shift+Enter baris baru)"
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void sendPrompt();
              }
            }}
            className="!px-0 !py-1.5 text-[13px] !resize-none"
          />
          <Button
            type="primary"
            shape="circle"
            size="large"
            icon={<ArrowUpOutlined />}
            loading={loading}
            disabled={!prompt.trim()}
            onClick={() => void sendPrompt()}
            aria-label="Kirim"
            className="shrink-0"
          />
        </div>
        <div className="text-[10px] text-center text-[#5A6A85] dark:text-slate-500">
          Jawaban AI bisa keliru — angka berasal dari data ERP, cek kembali sebelum keputusan penting.
        </div>
      </div>

      <AiSettingsDrawer open={settingsOpen} token={token} onClose={() => setSettingsOpen(false)} onSaved={setSettings} onMessage={onMessage} />
    </div>
  );
};
