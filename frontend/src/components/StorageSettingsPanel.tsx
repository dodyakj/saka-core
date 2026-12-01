import React, { useEffect, useState } from 'react';
import { Alert, Button, Input, Space, Spin, Switch, Tag } from 'antd';
import { CheckCircleFilled, CloseCircleFilled, CloudServerOutlined, SaveOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { apiFetch } from '../api';

interface StorageSettings {
  addonInstalled: boolean;
  endpoint: string;
  accessKey: string;
  hasSecret: boolean;
  secretHint?: string | null;
  bucket: string;
  useSsl: boolean;
  source: 'settings' | 'env' | 'default';
}

interface Props {
  token: string;
  onOpenAppsStore?: () => void;
  onMessage: (m: string, isError?: boolean) => void;
}

/** Settings → Storage: MinIO / S3 attachment backend (add-on saka.addon.storage-minio). */
export const StorageSettingsPanel: React.FC<Props> = ({ token, onOpenAppsStore, onMessage }) => {
  const [cfg, setCfg] = useState<StorageSettings | null>(null);
  const [endpoint, setEndpoint] = useState('');
  const [accessKey, setAccessKey] = useState('');
  const [secret, setSecret] = useState('');
  const [bucket, setBucket] = useState('saka-attachments');
  const [useSsl, setUseSsl] = useState(false);
  const [active, setActive] = useState<{ backend: string; location: string; fallbackReason?: string | null } | null>(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<{ ok: boolean; latencyMs?: number; location?: string; error?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      const s = await apiFetch<StorageSettings>('/api/attachments/storage/settings', token);
      setCfg(s);
      setEndpoint(s.endpoint);
      setAccessKey(s.accessKey);
      setBucket(s.bucket || 'saka-attachments');
      setUseSsl(s.useSsl);
      setSecret('');
      setActive(await apiFetch('/api/attachments/storage', token));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memuat pengaturan storage.');
    }
  };
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const payload = () => ({ endpoint, accessKey, secretKey: secret || null, bucket, useSsl });

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await apiFetch('/api/attachments/storage/settings', token, { method: 'PUT', body: JSON.stringify(payload()) });
      onMessage('Pengaturan storage tersimpan.');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal menyimpan.');
    } finally {
      setSaving(false);
    }
  };

  const runTest = async () => {
    setTesting(true);
    setTest(null);
    try {
      setTest(await apiFetch('/api/attachments/storage/test', token, { method: 'POST', body: JSON.stringify(payload()) }));
    } catch (e) {
      setTest({ ok: false, error: e instanceof Error ? e.message : 'Gagal' });
    } finally {
      setTesting(false);
    }
  };

  if (!cfg && !error) return <div className="py-12 text-center"><Spin /></div>;

  return (
    <div className="mm-card bg-white dark:bg-[#1A2537] p-5 max-w-3xl space-y-4 text-[13px]">
      <div className="flex items-center justify-between gap-3 border-b border-[#EEF2F6] dark:border-slate-700 pb-3">
        <div>
          <div className="font-semibold text-[15px] flex items-center gap-2">
            <CloudServerOutlined className="text-[#00A1FF]" /> Storage Lampiran
          </div>
          <div className="text-[12px] text-[#5A6A85]">Tempat file lampiran (ir.attachment) disimpan.</div>
        </div>
        {cfg?.addonInstalled && (
          <Space>
            <Button icon={<ThunderboltOutlined />} loading={testing} onClick={() => void runTest()}>
              Test
            </Button>
            <Button type="primary" icon={<SaveOutlined />} loading={saving} onClick={() => void save()}>
              Simpan
            </Button>
          </Space>
        )}
      </div>

      {error && <Alert type="error" showIcon message={error} />}

      {active && (
        <div className="flex items-center gap-2 flex-wrap">
          Aktif sekarang:
          <Tag color={active.backend === 'minio' ? 'green' : 'default'} className="m-0">
            {active.backend === 'minio' ? `MinIO · ${active.location}` : 'Filestore lokal'}
          </Tag>
          {active.fallbackReason && <span className="text-[12px] text-[#5A6A85]">({active.fallbackReason})</span>}
        </div>
      )}

      {cfg && !cfg.addonInstalled ? (
        <Alert
          type="info"
          showIcon
          message="Add-on MinIO / S3 Attachment Storage belum diinstal"
          description={
            <div className="space-y-2">
              <div>Tanpa add-on ini, lampiran disimpan di filestore lokal server. Instal add-on <code>saka.addon.storage-minio</code> untuk menyimpan ke MinIO atau S3-compatible storage.</div>
              {onOpenAppsStore && (
                <Button size="small" type="primary" onClick={onOpenAppsStore}>
                  Buka SAKA Apps
                </Button>
              )}
            </div>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="space-y-1 md:col-span-2">
            <span className="font-semibold">Endpoint</span>
            <Input value={endpoint} onChange={(e) => setEndpoint(e.target.value)} placeholder="minio.perusahaan.id:9000 (kosongkan = filestore lokal)" className="font-mono" />
          </label>
          <label className="space-y-1">
            <span className="font-semibold">Access Key</span>
            <Input value={accessKey} onChange={(e) => setAccessKey(e.target.value)} autoComplete="off" />
          </label>
          <label className="space-y-1">
            <span className="font-semibold flex items-center gap-2">
              Secret Key {cfg?.hasSecret && !secret && <Tag color="green" className="m-0 font-mono">{cfg.secretHint}</Tag>}
            </span>
            <Input.Password
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              placeholder={cfg?.hasSecret ? 'Tersimpan (terenkripsi). Isi untuk mengganti.' : ''}
              autoComplete="new-password"
            />
          </label>
          <label className="space-y-1">
            <span className="font-semibold">Bucket</span>
            <Input value={bucket} onChange={(e) => setBucket(e.target.value)} className="font-mono" />
          </label>
          <label className="space-y-1">
            <span className="font-semibold block">HTTPS (SSL)</span>
            <Switch checked={useSsl} onChange={setUseSsl} />
          </label>
          {test && (
            <div className={`md:col-span-2 flex items-start gap-2 ${test.ok ? 'text-[#00A994]' : 'text-red-500'}`}>
              {test.ok ? <CheckCircleFilled className="mt-0.5" /> : <CloseCircleFilled className="mt-0.5" />}
              <span className="break-all">{test.ok ? `Terhubung ke ${test.location} · ${test.latencyMs} ms (bucket dibuat bila belum ada)` : test.error}</span>
            </div>
          )}
          <div className="md:col-span-2 text-[11px] text-[#5A6A85]">
            Secret key disimpan terenkripsi di server. Bila MinIO tidak dapat dihubungi, lampiran sementara disimpan di filestore lokal dan dicoba ulang tiap 5 menit.
          </div>
        </div>
      )}
    </div>
  );
};
