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
  onMessage?: (msg: string, isError?: boolean) => void;
}

const QUICK_PROMPTS = [
  'Ringkasan penjualan & order To Invoice',
  'Cek saldo stok gudang & persediaan menipis',
  'Faktur belum lunas & tagihan vendor',
  'Laporan neraca keuangan & jurnal umum',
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
            <strong key={j} className="text-slate-100 font-semibold">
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
  onMessage
}) => {
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<AiChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      timestamp: new Date().toLocaleTimeString('id-ID', { hour12: false }),
      text: `Halo! Saya **SAKA AI Chat (ERP Report Copilot)** untuk **${companyName}**.\nTanyakan laporan langsung tentang **Sales Order & To Invoice**, **Purchase & Receipt**, **Stok Gudang**, **Customer Invoice / Vendor Bill**, **Neraca / Jurnal**, atau **Audit Trail**.`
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

  return (
    <div className={compact ? 'flex flex-col h-[calc(100vh-110px)] space-y-3' : 'space-y-4'}>
      {!compact && (
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-700/30">
          <Space wrap>
            <RobotOutlined className="text-xl text-indigo-400" />
            <span className="text-base font-bold">SAKA AI Chat — Live ERP Report Assistant</span>
            <Tag color={edition === 'PRIME' ? 'gold' : 'green'}>{edition}</Tag>
            {debugLevel !== 'off' && (
              <Tag color="geekblue" className="font-mono text-[10px]">
                endpoint: POST /api/ai/chat | module: ai-chat
              </Tag>
            )}
          </Space>

          <Button
            size="small"
            icon={<ClearOutlined />}
            onClick={() => setMessages((prev) => prev.slice(0, 1))}
          >
            Clear Chat
          </Button>
        </div>
      )}

      <div className="flex flex-wrap gap-1.5">
        {QUICK_PROMPTS.map((q) => (
          <Button
            key={q}
            size="small"
            icon={<ThunderboltOutlined />}
            disabled={loading}
            onClick={() => void sendPrompt(q)}
          >
            {q}
          </Button>
        ))}
      </div>

      <div
        className={`flex-1 overflow-y-auto space-y-3 pr-1 ${
          compact ? 'min-h-0' : 'max-h-[60vh] min-h-[340px]'
        }`}
      >
        {messages.map((m) => (
          <Card
            key={m.id}
            size="small"
            className={
              m.role === 'user'
                ? 'border-indigo-500/40 bg-indigo-950/20 ml-6'
                : 'border-slate-700/50 mr-2'
            }
            title={
              <Space size="small">
                {m.role === 'user' ? (
                  <UserOutlined className="text-indigo-400" />
                ) : (
                  <RobotOutlined className="text-emerald-400" />
                )}
                <span className="text-xs font-bold">
                  {m.role === 'user' ? 'Anda' : 'SAKA AI Assistant'}
                </span>
                <span className="text-[10px] font-mono text-slate-400">{m.timestamp}</span>
              </Space>
            }
          >
            {m.error ? (
              <Alert type="error" showIcon message={m.error} />
            ) : (
              <div className="space-y-3 text-xs">
                <div>{renderFormattedText(m.text)}</div>

                {m.response && m.response.metrics && m.response.metrics.length > 0 && (
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2 pt-1">
                    {m.response.metrics.map((card, idx) => (
                      <Card key={idx} size="small" className="border-slate-700/40">
                        <Statistic
                          title={<span className="text-[11px]">{card.label}</span>}
                          value={card.value}
                          valueStyle={{
                            fontSize: compact ? 13 : 15,
                            fontFamily: 'JetBrains Mono, monospace',
                            color:
                              card.tone === 'warning'
                                ? '#f59e0b'
                                : card.tone === 'success'
                                ? '#10b981'
                                : card.tone === 'danger'
                                ? '#f43f5e'
                                : undefined
                          }}
                        />
                      </Card>
                    ))}
                  </div>
                )}

                {m.response && m.response.tables && m.response.tables.length > 0 && (
                  <div className="space-y-3">
                    {m.response.tables.map((tbl, tIdx) => (
                      <div key={tIdx} className="space-y-1">
                        <div className="text-[11px] font-bold text-slate-300">{tbl.title}</div>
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
                    <span className="text-[10px] text-slate-400 mr-1">Tindak lanjut:</span>
                    {m.response.suggestedFollowUps.map((f) => (
                      <Tag
                        key={f}
                        color="purple"
                        className="cursor-pointer hover:opacity-80 m-0"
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
          <Card size="small">
            <Space>
              <Spin size="small" />
              <span className="text-xs text-slate-400">Mengambil &amp; menghitung data laporan ERP real-time...</span>
            </Space>
          </Card>
        )}
        <div ref={bottomRef} />
      </div>

      <div className="pt-2 border-t border-slate-700/30 space-y-1.5">
        <OdooFieldLabel
          label="Pertanyaan Laporan ERP"
          model="saka.ai.chat"
          field="prompt"
          type="text"
          help="Menjawab pertanyaan laporan Sales, To Invoice, Purchase, Inventory, Invoicing, Balance Sheet, dan Audit Log berdasarkan tenant & RBAC user."
          debugLevel={debugLevel}
        />
        <div className="flex gap-2">
          <Input
            value={prompt}
            disabled={loading}
            placeholder="Contoh: Berapa total penjualan, order To Invoice, atau stok menipis bulan ini?"
            onChange={(e) => setPrompt(e.target.value)}
            onPressEnter={() => void sendPrompt()}
          />
          <Button
            type="primary"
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
