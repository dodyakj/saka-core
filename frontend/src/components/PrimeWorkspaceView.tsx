import React, { useEffect, useState } from 'react';
import { Alert, Button, Card, Input, Space, Spin, Table, Tag } from 'antd';
import { CrownOutlined, ReloadOutlined, RobotOutlined, SafetyCertificateOutlined } from '@ant-design/icons';
import { apiFetch, formatIDR } from '../api';
import { DebugLevel } from '../types';
import { SakaFieldLabel } from './SakaFormKit';

export type PrimeModuleKind = 'mrp' | 'consolidation' | 'studio' | 'insight' | 'indonesia-pack' | 'helpdesk-sign';

interface Props {
  token: string;
  moduleKind: PrimeModuleKind;
  debugLevel: DebugLevel;
  onBackToApps: () => void;
  onMessage: (msg: string, isError?: boolean) => void;
}

export const PrimeWorkspaceView: React.FC<Props> = ({
  token,
  moduleKind,
  debugLevel,
  onBackToApps,
  onMessage
}) => {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [insightPrompt, setInsightPrompt] = useState('Proyeksi stok & permintaan 30 hari');
  const [insightAnswer, setInsightAnswer] = useState<string | null>(null);
  const [webhookUrl, setWebhookUrl] = useState('https://coretax.pajak.go.id/api/webhook');

  const meta: Record<PrimeModuleKind, { title: string; endpoint: string; model: string; feature: string }> = {
    mrp: {
      title: 'Manufacturing (MRP II) — SAKA Prime',
      endpoint: '/api/prime/mrp/work-orders',
      model: 'mrp.production',
      feature: 'MRP_II'
    },
    consolidation: {
      title: 'Multi-Company Consolidation — SAKA Prime',
      endpoint: '/api/prime/consolidation/trial-balance',
      model: 'account.consolidation',
      feature: 'CONSOLIDATION'
    },
    studio: {
      title: 'SAKA Studio (Custom Schemas) — SAKA Prime',
      endpoint: '/api/prime/studio/schemas',
      model: 'ir.model.fields',
      feature: 'SAKA_STUDIO'
    },
    insight: {
      title: 'SAKA Insight (BI & AI Forecasting) — SAKA Prime',
      endpoint: '/api/prime/insight/forecast',
      model: 'saka.insight.forecast',
      feature: 'SAKA_INSIGHT'
    },
    'indonesia-pack': {
      title: 'Coretax E-Faktur & Bank H2H — SAKA Prime',
      endpoint: '/api/prime/connectors/status',
      model: 'l10n_id.coretax',
      feature: 'ID_TAX_BANK'
    },
    'helpdesk-sign': {
      title: 'Helpdesk, Documents & Sign — SAKA Prime',
      endpoint: '/api/system/edition',
      model: 'helpdesk.ticket / sign.request',
      feature: 'HELPDESK_SIGN'
    }
  };

  const current = meta[moduleKind];

  const loadPrimeData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<Record<string, unknown>>(current.endpoint, token);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data SAKA Prime.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadPrimeData();
  }, [moduleKind]);

  const askInsightAi = async () => {
    try {
      const res = await apiFetch<{ answer: string }>('/api/prime/insight/ai-chat', token, {
        method: 'POST',
        body: JSON.stringify({ message: insightPrompt })
      });
      setInsightAnswer(res.answer);
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal menghubungi Insight AI.', true);
    }
  };

  const testCoretaxWebhook = async () => {
    try {
      const res = await apiFetch<{ accepted: boolean; reason: string }>('/api/prime/connectors/webhook-test', token, {
        method: 'POST',
        body: JSON.stringify({ endpointUrl: webhookUrl })
      });
      onMessage(`Webhook valid (${res.reason})`);
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Webhook diblokir SSRF Guard.', true);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-700/30">
        <Space wrap>
          <CrownOutlined className="text-amber-400 text-lg" />
          <span className="text-base font-bold">{current.title}</span>
          <Tag color="gold">PRIME ENTERPRISE</Tag>
          {debugLevel !== 'off' && (
            <Tag color="geekblue" className="font-mono text-[10px]">
              model: {current.model} | gate: {current.feature}
            </Tag>
          )}
        </Space>
        <Space>
          <Button size="small" icon={<ReloadOutlined />} onClick={() => void loadPrimeData()}>
            Refresh
          </Button>
          <Button size="small" onClick={onBackToApps}>
            Manage in Apps Store
          </Button>
        </Space>
      </div>

      {error && <Alert type="error" showIcon message={error} />}
      {loading && <Spin />}

      {moduleKind === 'mrp' && data && Array.isArray(data.workOrders) && (
        <Card size="small" title="Manufacturing Work Orders">
          <Table
            size="small"
            pagination={false}
            rowKey="id"
            dataSource={data.workOrders as Record<string, unknown>[]}
            columns={[
              { title: 'MO Reference', dataIndex: 'id', render: (v: string) => <span className="font-mono font-bold text-indigo-400">{v}</span> },
              { title: 'Product', dataIndex: 'product' },
              { title: 'BOM Level', dataIndex: 'bomLevel', align: 'right' },
              { title: 'Qty Target', dataIndex: 'qtyTarget', align: 'right' },
              { title: 'Status', dataIndex: 'status', render: (v: string) => <Tag color={v === 'IN_PROGRESS' ? 'gold' : 'blue'}>{v}</Tag> },
              { title: 'QC', dataIndex: 'qcPassed', render: (v: boolean) => <Tag color={v ? 'green' : 'default'}>{v ? 'PASSED' : 'PENDING'}</Tag> }
            ]}
          />
        </Card>
      )}

      {moduleKind === 'consolidation' && data && (
        <Card size="small" title="Consolidated Intercompany Summary">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div>
              <SakaFieldLabel label="Entities" model="account.consolidation" field="company_ids" type="many2many" debugLevel={debugLevel} />
              <div className="mt-1 space-y-1">
                {((data.consolidatedEntities as string[]) ?? []).map((c) => (
                  <Tag key={c} color="purple">{c}</Tag>
                ))}
              </div>
            </div>
            <div>
              <SakaFieldLabel label="Intercompany Eliminations" model="account.consolidation" field="elimination_amount" type="monetary" debugLevel={debugLevel} />
              <div className="font-mono font-bold text-base mt-1">
                Rp {formatIDR(Number(data.intercompanyEliminations ?? 0))}
              </div>
            </div>
            <div>
              <SakaFieldLabel label="Consolidated Equity" model="account.consolidation" field="equity_total" type="monetary" debugLevel={debugLevel} />
              <div className="font-mono font-bold text-base text-emerald-400 mt-1">
                Rp {formatIDR(Number(data.consolidatedEquity ?? 0))}
              </div>
            </div>
          </div>
        </Card>
      )}

      {moduleKind === 'studio' && data && Array.isArray(data.customModels) && (
        <Card size="small" title="Custom Studio Fields & Model Extensions">
          <Table
            size="small"
            pagination={false}
            rowKey="model"
            dataSource={data.customModels as { model: string; customFields: string[] }[]}
            columns={[
              { title: 'Target DB Model', dataIndex: 'model', render: (v: string) => <span className="font-mono font-bold">{v}</span> },
              {
                title: 'Custom Fields (ir.model.fields)',
                dataIndex: 'customFields',
                render: (fields: string[]) => fields.map((f) => <Tag key={f} color="cyan" className="font-mono">{f}</Tag>)
              }
            ]}
          />
        </Card>
      )}

      {moduleKind === 'insight' && data && (
        <div className="space-y-4">
          {Array.isArray(data.recommendations) && (
            <Card size="small" title={`AI Demand Forecast (${String(data.horizonDays ?? 30)} Days Horizon)`}>
              <Table
                size="small"
                pagination={false}
                rowKey="sku"
                dataSource={data.recommendations as Record<string, unknown>[]}
                columns={[
                  { title: 'SKU', dataIndex: 'sku', render: (v: string) => <span className="font-mono font-bold text-indigo-400">{v}</span> },
                  { title: 'Predicted Demand', dataIndex: 'predictedDemandQty', align: 'right' },
                  { title: 'Reorder Suggested', dataIndex: 'reorderSuggested', render: (v: boolean) => <Tag color={v ? 'orange' : 'green'}>{v ? 'REORDER' : 'OK'}</Tag> },
                  { title: 'Confidence', dataIndex: 'confidence', align: 'right', render: (v: number) => `${Math.round(v * 100)}%` }
                ]}
              />
            </Card>
          )}
          <Card size="small" title={<Space><RobotOutlined /><span>SAKA Insight Enterprise AI Engine</span></Space>}>
            <div className="flex gap-2">
              <Input value={insightPrompt} onChange={(e) => setInsightPrompt(e.target.value)} onPressEnter={() => void askInsightAi()} />
              <Button type="primary" onClick={() => void askInsightAi()}>Ask Insight AI</Button>
            </div>
            {insightAnswer && <Alert className="mt-3" type="success" showIcon message={insightAnswer} />}
          </Card>
        </div>
      )}

      {moduleKind === 'indonesia-pack' && data && (
        <div className="space-y-4">
          {Array.isArray(data.connectors) && (
            <Card size="small" title="Indonesia Localization & Coretax Connectors">
              <Table
                size="small"
                pagination={false}
                rowKey="id"
                dataSource={data.connectors as Record<string, unknown>[]}
                columns={[
                  { title: 'Connector ID', dataIndex: 'id', render: (v: string) => <span className="font-mono">{v}</span> },
                  { title: 'Service', dataIndex: 'name' },
                  { title: 'Status', dataIndex: 'status', render: (v: string) => <Tag color="green">{v}</Tag> }
                ]}
              />
            </Card>
          )}
          <Card size="small" title={<Space><SafetyCertificateOutlined /><span>Test Webhook Outbound (SSRF Guarded)</span></Space>}>
            <div className="space-y-2">
              <SakaFieldLabel label="Endpoint URL" model="l10n_id.coretax" field="webhook_url" type="char" debugLevel={debugLevel} />
              <div className="flex gap-2">
                <Input value={webhookUrl} onChange={(e) => setWebhookUrl(e.target.value)} />
                <Button type="primary" onClick={() => void testCoretaxWebhook()}>Validate Webhook</Button>
              </div>
            </div>
          </Card>
        </div>
      )}

      {moduleKind === 'helpdesk-sign' && (
        <Card size="small" title="Helpdesk, Documents & Sign (SAKA Prime Active)">
          <p className="text-xs text-slate-400 m-0">
            Modul <strong>Helpdesk, Documents &amp; Sign</strong> aktif dalam lisensi <strong>SAKA Prime</strong> untuk workspace ini. SuperAdmin memiliki akses penuh ke tiket layanan, manajemen dokumen, dan tanda tangan digital.
          </p>
        </Card>
      )}
    </div>
  );
};
