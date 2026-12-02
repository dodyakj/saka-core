import React, { useEffect, useMemo, useState } from 'react';
import { Alert, AutoComplete, Button, Checkbox, Drawer, Input, InputNumber, Segmented, Slider, Space, Tag, Tooltip } from 'antd';
import {
  ApiOutlined,
  CheckCircleFilled,
  CloseCircleFilled,
  KeyOutlined,
  ReloadOutlined,
  SaveOutlined,
  ThunderboltOutlined
} from '@ant-design/icons';
import { apiFetch } from '../api';

export interface AiProviderOption {
  id: string;
  label: string;
  baseUrl: string;
  defaultModel: string;
}

export interface AiSettingsView {
  provider: string;
  baseUrl: string;
  model: string;
  temperature: number;
  maxTokens: number;
  systemPrompt?: string | null;
  hasApiKey: boolean;
  apiKeyInvalid?: boolean;
  apiKeyHint?: string | null;
  updatedAt?: string | null;
  source: 'settings' | 'env' | 'default';
  providers: AiProviderOption[];
}

interface ModelInfo {
  id: string;
  name: string;
  contextLength?: number | null;
  promptPrice?: string | null;
  completionPrice?: string | null;
}

interface Props {
  /** Render as a Settings section instead of a drawer. */
  inline?: boolean;
  open: boolean;
  token: string;
  onClose: () => void;
  onSaved: (s: AiSettingsView) => void;
  onMessage?: (msg: string, isError?: boolean) => void;
}

const PROVIDER_HELP: Record<string, React.ReactNode> = {
  openrouter: (
    <>
      Satu API key untuk ratusan model (Claude, GPT, Gemini, Llama, Qwen, DeepSeek). Buat key di{' '}
      <a href="https://openrouter.ai/keys" target="_blank" rel="noreferrer">openrouter.ai/keys</a>. Default{' '}
      <code>openrouter/free</code> = otomatis memakai model <strong>gratis</strong> yang tersedia.
    </>
  ),
  openai: <>API key dari platform.openai.com. Klik “Muat model” untuk daftar model yang tersedia untuk key Anda.</>,
  anthropic: <>API key dari console.anthropic.com. Memakai Messages API langsung.</>,
  custom: <>Endpoint OpenAI-compatible: Ollama (<code>http://localhost:11434/v1</code>), LM Studio, vLLM, Groq, Together, dsb. API key opsional.</>,
  saka: (
    <>
      <strong>SAKA-AI bawaan</strong> — tanya jawab langsung tanpa model eksternal &amp; tanpa API key: sapaan, panduan cara pakai, dan laporan ERP live (penjualan, stok, piutang, laba rugi). Pilih provider lain untuk jawaban LLM yang lebih luwes.
    </>
  )
};

const pricePerM = (p?: string | null) => {
  const n = Number(p);
  if (!p || Number.isNaN(n)) return null;
  return n === 0 ? 'gratis' : `$${(n * 1_000_000).toFixed(2)}/M`;
};

export const AiSettingsDrawer: React.FC<Props> = ({ inline, open, token, onClose, onSaved, onMessage }) => {
  const [current, setCurrent] = useState<AiSettingsView | null>(null);
  const [provider, setProvider] = useState('saka');
  const [baseUrl, setBaseUrl] = useState('');
  const [model, setModel] = useState('');
  const [apiKey, setApiKey] = useState('');
  /** read-only until focused: stops browsers from autofilling the login password into the key field */
  const [keyLocked, setKeyLocked] = useState(true);
  const [clearKey, setClearKey] = useState(false);
  const [temperature, setTemperature] = useState(0.2);
  const [maxTokens, setMaxTokens] = useState(1200);
  const [systemPrompt, setSystemPrompt] = useState('');
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [freeOnly, setFreeOnly] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<{ ok: boolean; latencyMs: number; reply?: string; error?: string; model?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const providerDef = current?.providers.find((p) => p.id === provider);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setTest(null);
    apiFetch<AiSettingsView>('/api/ai/settings', token)
      .then((s) => {
        setCurrent(s);
        const p = s.provider === 'disabled' ? 'saka' : s.provider;
        const def = s.providers.find((x) => x.id === p);
        setProvider(p);
        setBaseUrl(s.baseUrl || def?.baseUrl || '');
        setModel(s.model || def?.defaultModel || '');
        setTemperature(s.temperature ?? 0.2);
        setMaxTokens(s.maxTokens ?? 1200);
        setSystemPrompt(s.systemPrompt ?? '');
        setApiKey('');
        setClearKey(false);
        setModels([]);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Gagal memuat pengaturan AI.'));
  }, [open, token]);

  const payload = () => ({
    provider,
    baseUrl: baseUrl.trim() || null,
    model: model.trim() || null,
    apiKey: apiKey.trim() || null,
    clearApiKey: clearKey || undefined,
    temperature,
    maxTokens,
    systemPrompt: systemPrompt.trim() || null
  });

  const changeProvider = (p: string) => {
    const def = current?.providers.find((x) => x.id === p);
    setProvider(p);
    setBaseUrl(def?.baseUrl ?? '');
    setModel(def?.defaultModel ?? '');
    setModels([]);
    setTest(null);
  };

  const loadModels = async () => {
    setLoadingModels(true);
    setError(null);
    try {
      const list = await apiFetch<ModelInfo[]>('/api/ai/models', token, { method: 'POST', body: JSON.stringify(payload()) });
      setModels(list);
      if (!list.length) onMessage?.('Provider tidak mengembalikan daftar model.', true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memuat model.');
    } finally {
      setLoadingModels(false);
    }
  };

  const runTest = async () => {
    setTesting(true);
    setTest(null);
    try {
      const r = await apiFetch<{ ok: boolean; latencyMs: number; reply?: string; error?: string; model?: string }>(
        '/api/ai/settings/test',
        token,
        { method: 'POST', body: JSON.stringify(payload()) }
      );
      setTest(r);
    } catch (e) {
      setTest({ ok: false, latencyMs: 0, error: e instanceof Error ? e.message : 'Gagal' });
    } finally {
      setTesting(false);
    }
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const s = await apiFetch<AiSettingsView>('/api/ai/settings', token, { method: 'PUT', body: JSON.stringify(payload()) });
      setCurrent(s);
      setApiKey('');
      setClearKey(false);
      onSaved(s);
      onMessage?.('Pengaturan AI tersimpan.');
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal menyimpan.');
    } finally {
      setSaving(false);
    }
  };

  const isFree = (m: ModelInfo) => m.id.endsWith(':free') || m.id === 'openrouter/free' || (m.promptPrice === '0' && m.completionPrice === '0');
  const modelOptions = useMemo(
    () =>
      models.filter((m) => !freeOnly || provider !== 'openrouter' || isFree(m)).map((m) => {
        const price = pricePerM(m.promptPrice);
        return {
          value: m.id,
          label: (
            <div className="flex items-center justify-between gap-3">
              <span className="truncate">
                <span className="font-medium">{m.name}</span>
                {m.name !== m.id && <span className="text-[11px] text-[#5A6A85] ml-1.5 font-mono">{m.id}</span>}
              </span>
              <span className="shrink-0 text-[10px] text-[#5A6A85]">
                {m.contextLength ? `${Math.round(m.contextLength / 1000)}k ctx` : ''} {price ? `· ${price}` : ''}
              </span>
            </div>
          )
        };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [models, freeOnly, provider]
  );

  const disabled = provider === 'saka';
  const needsKey = provider !== 'custom' && provider !== 'saka';
  const keyReady = !!apiKey.trim() || (current?.hasApiKey && !clearKey);

  const actions = (
    <Space>
      {!inline && <Button onClick={onClose}>Batal</Button>}
      <Button type="primary" icon={<SaveOutlined />} loading={saving} onClick={() => void save()}>
        Simpan
      </Button>
    </Space>
  );
  const content = (
      <div className="space-y-5 text-[13px]">
        {current?.source === 'env' && (
          <Alert type="info" showIcon message="Saat ini memakai konfigurasi dari .env (SAKA_AI_*). Simpan untuk menggantinya per perusahaan." />
        )}
        {error && <Alert type="error" showIcon message={error} closable onClose={() => setError(null)} />}

        <section className="space-y-2">
          <div className="font-semibold text-[#111C2D] dark:text-white">Provider</div>
          <Segmented
            block
            value={provider}
            onChange={(v) => changeProvider(String(v))}
            options={[
              { value: 'saka', label: 'SAKA-AI' },
              { value: 'openrouter', label: 'OpenRouter' },
              { value: 'openai', label: 'OpenAI' },
              { value: 'anthropic', label: 'Anthropic' },
              { value: 'custom', label: 'Custom' }
            ]}
          />
          <p className="text-[12px] text-[#5A6A85] dark:text-slate-400 m-0">{PROVIDER_HELP[provider]}</p>
        </section>

        {!disabled && (
          <>
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#111C2D] dark:text-white flex items-center gap-1.5">
                  <KeyOutlined /> API Key {!needsKey && <span className="font-normal text-[#5A6A85]">(opsional)</span>}
                </span>
                {current?.hasApiKey && !clearKey && !apiKey && (
                  <span className="flex items-center gap-2">
                    <Tag color="green" className="m-0 font-mono">
                      {current.apiKeyHint}
                    </Tag>
                    <Button size="small" type="link" danger onClick={() => setClearKey(true)} className="p-0">
                      Hapus
                    </Button>
                  </span>
                )}
              </div>
              {current?.apiKeyInvalid && !clearKey && (
                <div className="text-[12px] text-red-600 bg-red-50 border border-red-200 rounded-md px-2 py-1.5">
                  Key yang tersimpan bukan API key {provider === 'anthropic' ? 'Anthropic' : 'OpenRouter'} (kemungkinan password yang diisi otomatis oleh browser).
                  Sementara memakai key server bila ada. Klik Hapus lalu Simpan, atau tempel key yang benar.
                </div>
              )}
              <Input.Password
                name="saka-ai-api-key"
                readOnly={keyLocked}
                onFocus={() => setKeyLocked(false)}
                data-lpignore="true"
                data-1p-ignore="true"
                data-form-type="other"
                value={apiKey}
                onChange={(e) => {
                  setApiKey(e.target.value);
                  setClearKey(false);
                }}
                placeholder={
                  current?.hasApiKey && !clearKey
                    ? 'Tersimpan (terenkripsi). Isi untuk mengganti.'
                    : provider === 'openrouter'
                    ? 'sk-or-v1-...'
                    : provider === 'anthropic'
                    ? 'sk-ant-...'
                    : 'sk-...'
                }
                autoComplete="new-password"
              />
              {clearKey && <div className="text-[12px] text-red-500">API key akan dihapus saat disimpan.</div>}
              <div className="text-[11px] text-[#5A6A85] dark:text-slate-400">
                Disimpan terenkripsi di server, tidak pernah dikirim balik ke browser.
              </div>
            </section>

            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#111C2D] dark:text-white flex items-center gap-2">
                  Model
                  {provider === 'openrouter' && (
                    <Checkbox checked={freeOnly} onChange={(e) => setFreeOnly(e.target.checked)} className="font-normal text-[12px]">
                      Gratis saja
                    </Checkbox>
                  )}
                </span>
                <Tooltip title={needsKey && !keyReady && provider !== 'openrouter' ? 'Isi API key dulu' : 'Ambil daftar model dari provider'}>
                  <Button size="small" icon={<ReloadOutlined />} loading={loadingModels} onClick={() => void loadModels()}>
                    Muat model{models.length ? ` (${models.length})` : ''}
                  </Button>
                </Tooltip>
              </div>
              <AutoComplete
                className="w-full"
                value={model}
                options={modelOptions}
                onChange={setModel}
                popupMatchSelectWidth
                filterOption={(input, opt) => String(opt?.value ?? '').toLowerCase().includes(input.toLowerCase())}
                placeholder={providerDef?.defaultModel || 'mis. gpt-4o-mini, anthropic/claude-sonnet-4.5, llama3.1'}
              />
            </section>

            <section className="space-y-2">
              <div className="font-semibold text-[#111C2D] dark:text-white">Base URL</div>
              <Input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder={providerDef?.baseUrl} className="font-mono text-[12px]" />
            </section>

            <section className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <div className="font-semibold text-[#111C2D] dark:text-white">Temperature: {temperature.toFixed(1)}</div>
                <Slider min={0} max={1.5} step={0.1} value={temperature} onChange={setTemperature} />
                <div className="text-[11px] text-[#5A6A85]">Rendah = jawaban angka lebih konsisten.</div>
              </div>
              <div className="space-y-1">
                <div className="font-semibold text-[#111C2D] dark:text-white">Max tokens</div>
                <InputNumber className="w-full" min={64} max={32000} step={100} value={maxTokens} onChange={(v) => setMaxTokens(Number(v) || 1200)} />
              </div>
            </section>

            <section className="space-y-2">
              <div className="font-semibold text-[#111C2D] dark:text-white">Instruksi tambahan (opsional)</div>
              <Input.TextArea
                value={systemPrompt}
                onChange={(e) => setSystemPrompt(e.target.value)}
                autoSize={{ minRows: 2, maxRows: 6 }}
                maxLength={4000}
                showCount
                placeholder="mis. Selalu sertakan rekomendasi tindakan. Jawab dengan gaya formal."
              />
            </section>

            <section className="rounded-xl border border-[#E0E6EB] dark:border-slate-700 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#111C2D] dark:text-white">Uji koneksi</span>
                <Button icon={<ThunderboltOutlined />} loading={testing} onClick={() => void runTest()}>
                  Test
                </Button>
              </div>
              {test &&
                (test.ok ? (
                  <div className="flex items-center gap-2 text-[#00A994]">
                    <CheckCircleFilled /> Terhubung ke <span className="font-mono">{test.model}</span> · {test.latencyMs} ms · balasan: “{test.reply}”
                  </div>
                ) : (
                  <div className="flex items-start gap-2 text-red-500">
                    <CloseCircleFilled className="mt-0.5" /> <span className="break-all">{test.error}</span>
                  </div>
                ))}
            </section>
          </>
        )}
      </div>
  );

  if (inline)
    return (
      <div className="mm-card bg-white dark:bg-[#1A2537] p-5 max-w-3xl space-y-4">
        <div className="flex items-center justify-between gap-3 border-b border-[#EEF2F6] dark:border-slate-700 pb-3">
          <div>
            <div className="font-semibold text-[15px] flex items-center gap-2">
              <ApiOutlined className="text-[#00A1FF]" /> SAKA-AI
            </div>
            <div className="text-[12px] text-[#5A6A85]">Mode asisten &amp; model AI untuk AI Chat perusahaan ini.</div>
          </div>
          {actions}
        </div>
        {content}
      </div>
    );

  return (
    <Drawer
      open={open}
      onClose={onClose}
      width={560}
      title={
        <span className="flex items-center gap-2">
          <ApiOutlined className="text-[#00A1FF]" /> AI Model &amp; API Key
        </span>
      }
      extra={actions}
    >
      {content}
    </Drawer>
  );
};
