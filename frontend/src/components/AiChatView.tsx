import React, { useEffect, useRef, useState } from 'react';
import { Alert, Button, Card, Input, Space, Spin, Statistic, Table, Tag } from 'antd';
import { ClearOutlined, RobotOutlined, SendOutlined, ThunderboltOutlined, UserOutlined } from '@ant-design/icons';
import { apiFetch } from '../api';
import { AiChatMessage, AiChatResponse, DebugLevel } from '../types';
import { OdooFieldLabel } from './OdooFormKit';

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
  'Laporan keuangan di tahun ini berapa pendapatan, laba bersih & kas?',
  'Ringkasan penjualan & order To Invoice',
  'Cek saldo stok gudang & persediaan menipis',
  'Faktur belum lunas & tagihan vendor',
  'Laporan pembelian PO & Goods Receipt',
  'Log audit & aktivitas sistem'
];

function renderFormattedText(text: string) {
  return text.split('\n').map((line, i) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return (
      <div key={i} className={line.trim() === '' ? 'h-2' : 'leading-relaxed'}>
        {parts.map((part, j) =>
          part.startsWith('**') && part.endsWith('**') ? (
            <strong key={j} className="text-[#111C2D] dark:text-slate-100 font-semibold">
              {part.slice(2, -2)}
            </strong>
          ) : (
            <span key={j}>{part}</span>
          )
        )}
      </div>
    );
  });
}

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
  const [messages, setMessages] = useState<AiChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      timestamp: new Date().toLocaleTimeString('id-ID', { hour12: false }),
      text: `Halo! Saya **SAKA AI Chat (ERP Financial & Operations Copilot)** untuk **${companyName}**.\nTanyakan langsung **laporan keuangan tahun ini (pendapatan, HPP, laba bersih, kas, piutang/hutang)**, **Sales Order & To Invoice**, **Purchase & Receipt**, **Stok Gudang**, atau **Audit Trail**.`
    }
  ]);

  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const sendPrompt = async (customText?: string) => {
    const query = (customText ?? prompt).trim();
    if (!query || loading) return;

    if (!customText) setPrompt('');
    const userMsg: AiChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: query,
      timestamp: new Date().toLocaleTimeString('id-ID', { hour12: false })
    };
    setMessages((prev) => [...prev, userMsg]);
    setLoading(true);

    try {
      const res = await apiFetch<AiChatResponse>('/api/ai/chat', token, {
        method: 'POST',
        body: JSON.stringify({ message: query })
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.answer,
          timestamp: new Date().toLocaleTimeString('id-ID', { hour12: false }),
          response: res
        }
      ]);
    } catch (err) {
      const errText = err instanceof Error ? err.message : 'Gagal memproses pertanyaan AI Chat.';
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          text: errText,
          error: errText,
          timestamp: new Date().toLocaleTimeString('id-ID', { hour12: false })
        }
      ]);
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
  }, [initialPrompt]);

  return (
    <div className={compact ? 'flex flex-col h-[calc(100vh-110px)] space-y-3' : 'space-y-4 max-w-6xl mx-auto'}>
      {!compact && (
        <div className="mm-card bg-gradient-to-r from-[#00A1FF] to-[#8965E5] text-white p-5 border-none flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <RobotOutlined className="text-xl" />
              <span className="text-lg font-bold">SAKA AI Chat — Financial &amp; ERP Report Copilot</span>
              <span className="px-2.5 py-0.5 rounded-full bg-white/20 text-[11px] font-mono font-bold">
                {edition}
              </span>
              {debugLevel !== 'off' && (
                <Tag color="geekblue" className="font-mono text-[10px]">
                  endpoint: POST /api/ai/chat | module: ai-chat
                </Tag>
              )}
            </div>
            <p className="text-xs text-white/85 m-0">
              Analisis instan laporan keuangan tahun berjalan (Pendapatan, HPP, Laba Bersih, Kas, Piutang/Hutang), Penjualan, &amp; Stok untuk <strong>{companyName}</strong>.
            </p>
          </div>

          <Button
            size="small"
            icon={<ClearOutlined />}
            onClick={() => setMessages((prev) => prev.slice(0, 1))}
            className="rounded-full"
          >
            Reset Chat
          </Button>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {QUICK_PROMPTS.map((q) => (
          <Button
            key={q}
            size="small"
            shape="round"
            icon={<ThunderboltOutlined className="text-[#00A1FF]" />}
            disabled={loading}
            onClick={() => void sendPrompt(q)}
          >
            {q}
          </Button>
        ))}
      </div>

      <div
        className={`flex-1 overflow-y-auto space-y-3 pr-1 ${
          compact ? 'min-h-0' : 'max-h-[58vh] min-h-[360px]'
        }`}
      >
        {messages.map((m) => (
          <Card
            key={m.id}
            size="small"
            className={
              m.role === 'user'
                ? 'mm-card border-[#00A1FF]/40 bg-[#00A1FF]/5 dark:bg-[#00A1FF]/10 ml-8'
                : 'mm-card bg-white dark:bg-[#1A2537] mr-2'
            }
            title={
              <Space size="small">
                {m.role === 'user' ? (
                  <UserOutlined className="text-[#00A1FF]" />
                ) : (
                  <RobotOutlined className="text-[#00CEB6]" />
                )}
                <span className="text-xs font-bold text-[#111C2D] dark:text-slate-100">
                  {m.role === 'user' ? 'Anda' : 'SAKA AI Copilot'}
                </span>
                <span className="text-[10px] font-mono text-[#5A6A85] dark:text-slate-400">{m.timestamp}</span>
              </Space>
            }
          >
            {m.error ? (
              <Alert type="error" showIcon message={m.error} />
            ) : (
              <div className="space-y-3 text-xs text-[#2A3547] dark:text-slate-200">
                <div>{renderFormattedText(m.text)}</div>

                {m.response && m.response.metrics && m.response.metrics.length > 0 && (
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 pt-1">
                    {m.response.metrics.map((card, idx) => (
                      <div
                        key={idx}
                        className="p-3 rounded-xl border border-[#E0E6EB] dark:border-slate-700/60 bg-[#F8FAFD] dark:bg-slate-800/60"
                      >
                        <Statistic
                          title={<span className="text-[11px] text-[#5A6A85] dark:text-slate-400">{card.label}</span>}
                          value={card.value}
                          valueStyle={{
                            fontSize: compact ? 13 : 15,
                            fontWeight: 700,
                            fontFamily: 'JetBrains Mono, monospace',
                            color:
                              card.tone === 'warning' || card.tone === 'amber'
                                ? '#D97706'
                                : card.tone === 'success' || card.tone === 'green'
                                ? '#00A994'
                                : card.tone === 'danger'
                                ? '#E11D48'
                                : '#00A1FF'
                          }}
                        />
                      </div>
                    ))}
                  </div>
                )}

                {m.response && m.response.tables && m.response.tables.length > 0 && (
                  <div className="space-y-3">
                    {m.response.tables.map((tbl, tIdx) => (
                      <div key={tIdx} className="space-y-1.5">
                        <div className="text-xs font-bold text-[#111C2D] dark:text-slate-200">{tbl.title}</div>
                        <Table
                          size="small"
                          pagination={false}
                          scroll={{ x: true }}
                          rowKey={(_, i) => `${tIdx}-${i}`}
                          dataSource={tbl.rows}
                          columns={tbl.columns.map((col) => ({
                            title: col,
                            dataIndex: col,
                            key: col,
                            render: (v: string) => <span className="font-mono text-[11px]">{v}</span>
                          }))}
                        />
                      </div>
                    ))}
                  </div>
                )}

                {m.response && m.response.suggestedFollowUps && m.response.suggestedFollowUps.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[10px] text-[#5A6A85] dark:text-slate-400 mr-1">Tindak lanjut:</span>
                    {m.response.suggestedFollowUps.map((f) => (
                      <Tag
                        key={f}
                        color="blue"
                        className="cursor-pointer hover:opacity-80 m-0 rounded-full px-2.5"
                        onClick={() => void sendPrompt(f)}
                      >
                        {f}
                      </Tag>
                    ))}
                  </div>
                )}
              </div>
            )}
          </Card>
        ))}

        {loading && (
          <Card size="small" className="mm-card">
            <Space>
              <Spin size="small" />
              <span className="text-xs text-[#5A6A85] dark:text-slate-400">
                Menghitung laporan keuangan &amp; data ERP secara real-time...
              </span>
            </Space>
          </Card>
        )}
        <div ref={bottomRef} />
      </div>

      <div className="pt-2 border-t border-[#E0E6EB] dark:border-slate-700/40 space-y-1.5">
        <OdooFieldLabel
          label="Tanyakan Laporan Keuangan / ERP"
          model="saka.ai.chat"
          field="prompt"
          type="text"
          help="Tanyakan pendapatan tahun ini, laba rugi, kas, piutang, penjualan To Invoice, atau stok gudang."
          debugLevel={debugLevel}
        />
        <div className="flex gap-2">
          <Input
            size="large"
            className="rounded-full px-4"
            value={prompt}
            disabled={loading}
            placeholder="Contoh: Laporan keuangan tahun ini berapa pendapatan, laba bersih, dan saldo kas?"
            onChange={(e) => setPrompt(e.target.value)}
            onPressEnter={() => void sendPrompt()}
          />
          <Button
            size="large"
            type="primary"
            shape="round"
            icon={<SendOutlined />}
            loading={loading}
            onClick={() => void sendPrompt()}
          >
            Tanya AI
          </Button>
        </div>
      </div>
    </div>
  );
};
