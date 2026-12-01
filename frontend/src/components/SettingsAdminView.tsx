import React, { useState } from 'react';
import { Button, Card, Form, Input, Modal, Select, Space, Switch, Table, Tabs, Tag } from 'antd';
import {
  BugOutlined,
  CrownOutlined,
  KeyOutlined,
  PlusOutlined,
  SafetyCertificateOutlined,
  SwapOutlined,
  UserOutlined
} from '@ant-design/icons';
import { apiFetch } from '../api';
import { AdminOverviewDto, DebugLevel, SecurityPolicyDto } from '../types';

interface Props {
  token: string;
  isSuperAdmin: boolean;
  activeCompanyId: string;
  edition: 'CORE' | 'PRIME';
  primePluginLoaded: boolean;
  adminOverview: AdminOverviewDto | null;
  policy: SecurityPolicyDto | null;
  debugLevel: DebugLevel;
  onChangeDebugLevel: (level: DebugLevel) => void;
  onSwitchCompany: (companyId: string) => Promise<void>;
  onRefresh: () => Promise<void>;
  onMessage: (msg: string, isError?: boolean) => void;
}

export const SettingsAdminView: React.FC<Props> = ({
  token,
  isSuperAdmin,
  activeCompanyId,
  edition,
  primePluginLoaded,
  adminOverview,
  policy,
  debugLevel,
  onChangeDebugLevel,
  onSwitchCompany,
  onRefresh,
  onMessage
}) => {
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState('SALES_OFFICER');
  const [newCompanyId, setNewCompanyId] = useState(activeCompanyId);

  const [licenseInput, setLicenseInput] = useState('');
  const [activating, setActivating] = useState(false);
  const [probeResult, setProbeResult] = useState<string | null>(null);

  const [webhookUrl, setWebhookUrl] = useState('http://169.254.169.254/latest/meta-data/');
  const [webhookRes, setWebhookRes] = useState<string | null>(null);
  const [uploadName, setUploadName] = useState('invoice-xss.svg');
  const [uploadRes, setUploadRes] = useState<string | null>(null);

  const handleCreateUser = async () => {
    try {
      await apiFetch('/api/admin/users', token, {
        method: 'POST',
        body: JSON.stringify({
          email: newEmail,
          fullName: newFullName,
          password: newPassword,
          role: newRole,
          companyId: isSuperAdmin ? newCompanyId : activeCompanyId
        })
      });
      setUserModalOpen(false);
      setNewEmail('');
      setNewFullName('');
      setNewPassword('');
      await onRefresh();
      onMessage('Pengguna baru berhasil ditambahkan.');
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal membuat user.', true);
    }
  };

  const handleToggleUser = async (id: string) => {
    try {
      await apiFetch(`/api/admin/users/${id}/toggle`, token, { method: 'POST' });
      await onRefresh();
      onMessage('Status pengguna diperbarui.');
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal mengubah status.', true);
    }
  };

  const handleActivateLicense = async () => {
    setActivating(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/license/activate', token, {
        method: 'POST',
        body: JSON.stringify({ licenseContent: licenseInput })
      });
      await onRefresh();
      setLicenseInput('');
      onMessage(res.message);
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Aktivasi lisensi gagal.', true);
    } finally {
      setActivating(false);
    }
  };

  const handleProbePrime = async (route: string) => {
    try {
      const res = await apiFetch<unknown>(route, token);
      setProbeResult(JSON.stringify(res, null, 2));
      onMessage('Endpoint SAKA Prime merespons.');
    } catch (err) {
      setProbeResult(`Server-Side Gate Response: ${err instanceof Error ? err.message : 'Blocked'}`);
    }
  };

  const testSsrf = async () => {
    try {
      const r = await apiFetch<{ reason: string }>('/api/security/validate-webhook', token, {
        method: 'POST',
        body: JSON.stringify({ url: webhookUrl })
      });
      setWebhookRes(`DIIZINKAN: ${r.reason}`);
    } catch (err) {
      setWebhookRes(`DIBLOKIR OLEH SSRF GUARD: ${err instanceof Error ? err.message : 'Blocked'}`);
    }
  };

  const testUpload = async () => {
    try {
      const r = await apiFetch<{ reason: string }>('/api/security/validate-upload', token, {
        method: 'POST',
        body: JSON.stringify({ fileName: uploadName })
      });
      setUploadRes(`DIIZINKAN: ${r.reason}`);
    } catch (err) {
      setUploadRes(`DIBLOKIR OLEH UPLOAD GUARD: ${err instanceof Error ? err.message : 'Blocked'}`);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-700/30">
        <div>
          <span className="text-base font-bold">Settings &amp; SuperAdmin Control Center</span>
          <span className="ml-3 text-xs text-slate-400">
            Kelola Multi-Company, Pengguna, Developer Mode, Lisensi Prime, &amp; Kebijakan CVE
          </span>
        </div>
        {isSuperAdmin && <Tag color="gold" icon={<CrownOutlined />}>SUPERADMIN ACCESS</Tag>}
      </div>

      <Tabs
        items={[
          {
            key: 'general',
            label: (
              <Space>
                <BugOutlined /> Developer Tools &amp; Edition
              </Space>
            ),
            children: (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <Card size="small" title="Developer Tools (Odoo Debug Mode)">
                  <p className="text-xs text-slate-400 mb-3">
                    Aktifkan mode debug seperti Odoo (`?debug=1`, `?debug=assets`, `?debug=tests`) untuk melihat nama
                    model PostgreSQL, UUIDv7, asset bundle Vite, &amp; assembly plugin.
                  </p>
                  <Space wrap>
                    <Button
                      size="small"
                      type={debugLevel === '1' ? 'primary' : 'default'}
                      onClick={() => onChangeDebugLevel('1')}
                    >
                      Activate developer mode (?debug=1)
                    </Button>
                    <Button
                      size="small"
                      type={debugLevel === 'assets' ? 'primary' : 'default'}
                      onClick={() => onChangeDebugLevel('assets')}
                    >
                      Activate developer mode (with assets)
                    </Button>
                    <Button
                      size="small"
                      type={debugLevel === 'tests' ? 'primary' : 'default'}
                      onClick={() => onChangeDebugLevel('tests')}
                    >
                      Activate developer mode (with tests)
                    </Button>
                    {debugLevel !== 'off' && (
                      <Button size="small" danger onClick={() => onChangeDebugLevel('off')}>
                        Deactivate developer mode
                      </Button>
                    )}
                  </Space>
                </Card>

                <Card
                  size="small"
                  title={
                    <Space>
                      <KeyOutlined className="text-amber-500" />
                      <span>Lisensi SAKA Prime (saka-prime.lic)</span>
                    </Space>
                  }
                >
                  <div className="space-y-3">
                    <div className="text-xs">
                      Status Edisi: <Tag color={edition === 'PRIME' ? 'gold' : 'green'}>{edition}</Tag>
                      Plugin: <strong>{primePluginLoaded ? 'Saka.Prime.Module.dll Loaded' : 'Core Only'}</strong>
                    </div>
                    <Input.TextArea
                      rows={3}
                      value={licenseInput}
                      onChange={(e) => setLicenseInput(e.target.value)}
                      placeholder="Tempel JSON isi saka-prime.lic yang ditandatangani RSA-SHA256..."
                      className="font-mono text-xs"
                    />
                    <Space wrap>
                      <Button
                        size="small"
                        type="primary"
                        loading={activating}
                        disabled={!licenseInput.trim()}
                        onClick={handleActivateLicense}
                      >
                        Aktivasi Lisensi RSA
                      </Button>
                      <Button size="small" onClick={() => handleProbePrime('/api/prime/mrp/work-orders')}>
                        Uji Endpoint MRP II
                      </Button>
                      <Button size="small" onClick={() => handleProbePrime('/api/prime/insight/forecast')}>
                        Uji SAKA Insight AI
                      </Button>
                    </Space>
                    {probeResult && (
                      <pre className="p-2.5 rounded bg-slate-900 text-amber-200 text-[11px] font-mono overflow-x-auto">
                        {probeResult}
                      </pre>
                    )}
                  </div>
                </Card>
              </div>
            )
          },
          {
            key: 'superadmin',
            label: (
              <Space>
                <UserOutlined /> Users &amp; Companies ({adminOverview?.users.length ?? 0})
              </Space>
            ),
            children: (
              <div className="space-y-4">
                {adminOverview ? (
                  <>
                    <Card
                      size="small"
                      title="Companies (Multi-Tenant)"
                      extra={
                        isSuperAdmin && <Tag color="gold">SuperAdmin dapat berpindah tenant secara langsung</Tag>
                      }
                    >
                      <Table
                        size="small"
                        pagination={false}
                        rowKey="id"
                        dataSource={adminOverview.companies}
                        columns={[
                          { title: 'Code', dataIndex: 'code', render: (v) => <span className="font-mono font-bold">{v}</span> },
                          { title: 'Company Name', dataIndex: 'name' },
                          { title: 'NPWP / Tax ID', dataIndex: 'taxId' },
                          { title: 'Currency', dataIndex: 'baseCurrency' },
                          {
                            title: 'Action',
                            render: (_, row) =>
                              row.id === activeCompanyId ? (
                                <Tag color="green">Active Workspace</Tag>
                              ) : isSuperAdmin ? (
                                <Button
                                  size="small"
                                  icon={<SwapOutlined />}
                                  onClick={() => onSwitchCompany(row.id)}
                                >
                                  Switch Here
                                </Button>
                              ) : (
                                <Tag>Isolated</Tag>
                              )
                          }
                        ]}
                      />
                    </Card>

                    <Card
                      size="small"
                      title="Users & RBAC Roles"
                      extra={
                        <Button
                          size="small"
                          type="primary"
                          icon={<PlusOutlined />}
                          onClick={() => setUserModalOpen(true)}
                        >
                          Add User
                        </Button>
                      }
                    >
                      <Table
                        size="small"
                        rowKey="id"
                        dataSource={adminOverview.users}
                        columns={[
                          { title: 'Email', dataIndex: 'email', render: (v) => <span className="font-mono text-xs">{v}</span> },
                          { title: 'Full Name', dataIndex: 'fullName' },
                          {
                            title: 'Role',
                            dataIndex: 'role',
                            render: (v) => <Tag color={v === 'SUPERADMIN' ? 'gold' : v === 'ADMIN' ? 'purple' : 'blue'}>{v}</Tag>
                          },
                          {
                            title: 'Active',
                            dataIndex: 'isActive',
                            render: (v, row) => (
                              <Switch size="small" checked={v} onChange={() => handleToggleUser(row.id)} />
                            )
                          }
                        ]}
                      />
                    </Card>
                  </>
                ) : (
                  <Card size="small">Login sebagai ADMIN atau SUPERADMIN untuk mengakses manajemen user.</Card>
                )}
              </div>
            )
          },
          {
            key: 'security',
            label: (
              <Space>
                <SafetyCertificateOutlined /> Security &amp; CVE Policy
              </Space>
            ),
            children: (
              <div className="space-y-4">
                {policy && (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <Card size="small" title={`Defense-in-Depth & In-Scope CVE (SLA ${policy.triageSlaHours}h)`}>
                      <ul className="space-y-1.5 text-xs list-disc pl-4">
                        {policy.hardeningControls.map((c) => (
                          <li key={c}>{c}</li>
                        ))}
                      </ul>
                      <div className="mt-3 pt-2 border-t border-slate-700/30 font-semibold text-xs">
                        In-Scope CVE Categories:
                      </div>
                      <ul className="space-y-1 text-xs text-slate-400 list-disc pl-4 mt-1">
                        {policy.inScopeCveCategories.map((c) => (
                          <li key={c}>{c}</li>
                        ))}
                      </ul>
                    </Card>
                    <Card size="small" title="Non-Qualifying Vulnerabilities (Odoo Security Report Parity)">
                      <ul className="space-y-1 text-xs text-slate-400 list-disc pl-4 max-h-64 overflow-y-auto">
                        {policy.nonQualifyingCategories.map((c) => (
                          <li key={c}>{c}</li>
                        ))}
                      </ul>
                    </Card>
                  </div>
                )}

                <Card size="small" title="Simulasi Uji Kontrol Keamanan Live">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <div className="text-xs font-semibold">SSRF Guard Tester (file://, 127.0.0.1, 169.254.169.254)</div>
                      <Space.Compact className="w-full">
                        <Input size="small" value={webhookUrl} onChange={(e) => setWebhookUrl(e.target.value)} />
                        <Button size="small" type="primary" onClick={testSsrf}>
                          Uji URL
                        </Button>
                      </Space.Compact>
                      {webhookRes && <div className="text-[11px] font-mono text-amber-400">{webhookRes}</div>}
                    </div>
                    <div className="space-y-2">
                      <div className="text-xs font-semibold">Upload Guard Tester (.svg, .html, .pdf)</div>
                      <Space.Compact className="w-full">
                        <Input size="small" value={uploadName} onChange={(e) => setUploadName(e.target.value)} />
                        <Button size="small" type="primary" onClick={testUpload}>
                          Uji File
                        </Button>
                      </Space.Compact>
                      {uploadRes && <div className="text-[11px] font-mono text-amber-400">{uploadRes}</div>}
                    </div>
                  </div>
                </Card>
              </div>
            )
          }
        ]}
      />

      <Modal
        title="Tambah Pengguna Baru"
        open={userModalOpen}
        onCancel={() => setUserModalOpen(false)}
        onOk={handleCreateUser}
      >
        <Form layout="vertical" className="mt-3">
          <Form.Item label="Email">
            <Input value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="user@saka.local" />
          </Form.Item>
          <Form.Item label="Nama Lengkap">
            <Input value={newFullName} onChange={(e) => setNewFullName(e.target.value)} placeholder="Nama Lengkap" />
          </Form.Item>
          <Form.Item label="Kata Sandi">
            <Input.Password value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
          </Form.Item>
          <Form.Item label="Role">
            <Select
              value={newRole}
              onChange={setNewRole}
              options={[
                { value: 'SALES_OFFICER', label: 'SALES_OFFICER' },
                { value: 'PURCHASE_OFFICER', label: 'PURCHASE_OFFICER' },
                { value: 'ADMIN', label: 'ADMIN' },
                ...(isSuperAdmin ? [{ value: 'SUPERADMIN', label: 'SUPERADMIN' }] : [])
              ]}
            />
          </Form.Item>
          {isSuperAdmin && adminOverview && (
            <Form.Item label="Company">
              <Select
                value={newCompanyId}
                onChange={setNewCompanyId}
                options={adminOverview.companies.map((c) => ({ value: c.id, label: `${c.code} — ${c.name}` }))}
              />
            </Form.Item>
          )}
        </Form>
      </Modal>
    </div>
  );
};
