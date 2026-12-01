import React, { useMemo, useState } from 'react';
import { Button, Card, Input, Space, Tag } from 'antd';
import {
  CheckCircleOutlined,
  CrownOutlined,
  DeleteOutlined,
  DownloadOutlined,
  LockOutlined,
  SearchOutlined,
  KeyOutlined
} from '@ant-design/icons';
import { apiFetch } from '../api';
import { AddonDto, DebugLevel, ErpAppDescriptor } from '../types';

interface Props {
  token: string;
  edition: 'CORE' | 'PRIME';
  primePluginLoaded: boolean;
  apps: ErpAppDescriptor[];
  addons: AddonDto[];
  debugLevel: DebugLevel;
  canManageApps: boolean;
  onRefresh: () => Promise<void>;
  onOpenApp: (app: ErpAppDescriptor) => void;
  onOpenPrimeSettings: () => void;
  onMessage: (msg: string, isError?: boolean) => void;
}

export const AppsStoreView: React.FC<Props> = ({
  token,
  edition,
  primePluginLoaded,
  apps,
  addons,
  debugLevel,
  canManageApps,
  onRefresh,
  onOpenApp,
  onOpenPrimeSettings,
  onMessage
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'INSTALLED' | 'NOT_INSTALLED' | 'CORE' | 'PRIME'>('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [installingAll, setInstallingAll] = useState(false);

  const installableApps = useMemo(
    () => apps.filter((a) => !a.isInstalled && a.isActive),
    [apps]
  );

  const handleInstallAllEligible = async () => {
    if (installableApps.length === 0) return;
    setInstallingAll(true);
    try {
      for (const app of installableApps) {
        await apiFetch(`/api/apps/${encodeURIComponent(app.id)}/install`, token, {
          method: 'POST'
        });
      }
      await onRefresh();
      onMessage(`Berhasil menginstal ${installableApps.length} modul (${edition}).`);
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal menginstal semua modul.', true);
    } finally {
      setInstallingAll(false);
    }
  };

  const categories = useMemo(() => {
    const set = new Set(apps.map((a) => a.category));
    return ['ALL', ...Array.from(set)];
  }, [apps]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return apps.filter((a) => {
      if (categoryFilter !== 'ALL' && a.category !== categoryFilter) return false;
      if (statusFilter === 'INSTALLED' && !a.isInstalled) return false;
      if (statusFilter === 'NOT_INSTALLED' && a.isInstalled) return false;
      if (statusFilter === 'CORE' && a.edition !== 'CORE') return false;
      if (statusFilter === 'PRIME' && a.edition !== 'PRIME') return false;
      if (q && !a.name.toLowerCase().includes(q) && !a.id.toLowerCase().includes(q) && !a.description.toLowerCase().includes(q))
        return false;
      return true;
    });
  }, [apps, categoryFilter, statusFilter, search]);

  const handleInstall = async (app: ErpAppDescriptor) => {
    setBusyId(app.id);
    try {
      const res = await apiFetch<{ message: string }>(`/api/apps/${encodeURIComponent(app.id)}/install`, token, {
        method: 'POST'
      });
      await onRefresh();
      onMessage(res.message);
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal menginstal modul.', true);
    } finally {
      setBusyId(null);
    }
  };

  const handleUninstall = async (app: ErpAppDescriptor) => {
    setBusyId(app.id);
    try {
      const res = await apiFetch<{ message: string }>(`/api/apps/${encodeURIComponent(app.id)}/uninstall`, token, {
        method: 'POST'
      });
      await onRefresh();
      onMessage(res.message);
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal meng-uninstall modul.', true);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Odoo Apps Control Panel */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-700/30">
        <div className="flex items-center gap-3 flex-wrap">
          <span className="text-base font-bold">SAKA Apps Store</span>
          <Tag color={edition === 'PRIME' ? 'gold' : 'green'}>
            Edition: {edition} {primePluginLoaded ? '+ Prime Assembly' : '(Open Core)'}
          </Tag>
        </div>
        <Space wrap>
          <Input
            allowClear
            size="small"
            prefix={<SearchOutlined />}
            placeholder="Search Apps & Add-ons..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ width: 240 }}
          />
          {canManageApps && installableApps.length > 0 && (
            <Button
              size="small"
              type="primary"
              icon={<DownloadOutlined />}
              loading={installingAll}
              onClick={() => void handleInstallAllEligible()}
            >
              Install All Eligible ({installableApps.length})
            </Button>
          )}
          <Button size="small" icon={<KeyOutlined />} onClick={onOpenPrimeSettings}>
            Activate Prime License
          </Button>
        </Space>
      </div>

      {/* Filter Pills */}
      <Space wrap size="small">
        {(['ALL', 'INSTALLED', 'NOT_INSTALLED', 'CORE', 'PRIME'] as const).map((f) => (
          <Button
            key={f}
            size="small"
            type={statusFilter === f ? 'primary' : 'default'}
            onClick={() => setStatusFilter(f)}
          >
            {f === 'ALL'
              ? `All (${apps.length})`
              : f === 'INSTALLED'
              ? `Installed (${apps.filter((a) => a.isInstalled).length})`
              : f === 'NOT_INSTALLED'
              ? `Available (${apps.filter((a) => !a.isInstalled).length})`
              : f === 'CORE'
              ? 'SAKA Core (Free)'
              : 'SAKA Prime (EE)'}
          </Button>
        ))}
      </Space>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Odoo Apps Category Sidebar */}
        <div className="lg:col-span-3 space-y-1">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-2 pb-1">
            Categories
          </div>
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setCategoryFilter(cat)}
              className={`w-full text-left px-3 py-2 rounded-lg text-xs font-medium transition flex items-center justify-between ${
                categoryFilter === cat
                  ? 'bg-[#714B67] text-white font-semibold'
                  : 'hover:bg-slate-500/10 text-slate-400'
              }`}
            >
              <span>{cat === 'ALL' ? 'All Categories' : cat}</span>
              <span className="font-mono text-[10px]">
                {cat === 'ALL' ? apps.length : apps.filter((a) => a.category === cat).length}
              </span>
            </button>
          ))}

          {/* Detected Manifests Summary */}
          <Card size="small" className="mt-4">
            <div className="text-[11px] font-bold mb-1">Detected saka-addon.json ({addons.length})</div>
            <div className="space-y-1">
              {addons.map((ad) => (
                <div key={ad.id} className="text-[10px] font-mono text-slate-400 flex justify-between">
                  <span className="truncate">{ad.id}</span>
                  <span>v{ad.version}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>

        {/* Odoo Apps Card Grid */}
        <div className="lg:col-span-9 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((app) => {
            const lockedByPrime = app.edition === 'PRIME' && !app.isActive;
            return (
              <Card
                key={app.id}
                size="small"
                className="flex flex-col justify-between shadow-xs hover:border-indigo-500/60 transition"
                styles={{ body: { display: 'flex', flexDirection: 'column', height: '100%', justifyContent: 'space-between' } }}
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div>
                      <div className="font-bold text-sm">{app.name}</div>
                      <div className="text-[11px] text-slate-400">{app.category} • v{app.version}</div>
                    </div>
                    <Space size={4}>
                      {app.edition === 'PRIME' ? (
                        <Tag color="gold" icon={<CrownOutlined />}>PRIME</Tag>
                      ) : (
                        <Tag color="green">CORE</Tag>
                      )}
                    </Space>
                  </div>

                  <p className="text-xs text-slate-400 leading-relaxed mb-3">{app.description}</p>

                  {debugLevel !== 'off' && (
                    <div className="mb-3 p-2 rounded bg-slate-500/10 font-mono text-[10px] space-y-0.5">
                      <div>technical_name: {app.id}</div>
                      <div>author: {app.author}</div>
                      {app.dependencies.length > 0 && (
                        <div>depends: {app.dependencies.join(', ')}</div>
                      )}
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-700/20 flex items-center justify-between gap-2">
                  <span className="text-[10px] font-mono text-slate-400 truncate">{app.odooEquivalent}</span>
                  <Space size="small">
                    {app.isInstalled ? (
                      <>
                        <Button size="small" type="primary" onClick={() => onOpenApp(app)}>
                          Open
                        </Button>
                        {!app.isSystemCore && canManageApps && (
                          <Button
                            size="small"
                            danger
                            icon={<DeleteOutlined />}
                            loading={busyId === app.id}
                            onClick={() => handleUninstall(app)}
                          >
                            Uninstall
                          </Button>
                        )}
                        {app.isSystemCore && (
                          <Tag color="blue" icon={<CheckCircleOutlined />}>System</Tag>
                        )}
                      </>
                    ) : lockedByPrime ? (
                      <Button
                        size="small"
                        type="default"
                        icon={<LockOutlined />}
                        onClick={onOpenPrimeSettings}
                      >
                        Upgrade
                      </Button>
                    ) : (
                      <Button
                        size="small"
                        type="primary"
                        icon={<DownloadOutlined />}
                        loading={busyId === app.id}
                        disabled={!canManageApps}
                        onClick={() => handleInstall(app)}
                      >
                        Install
                      </Button>
                    )}
                  </Space>
                </div>
              </Card>
            );
          })}
        </div>
      </div>
    </div>
  );
};
