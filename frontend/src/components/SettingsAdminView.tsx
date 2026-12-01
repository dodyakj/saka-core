import { AiSettingsDrawer } from './AiSettingsDrawer';
import { StorageSettingsPanel } from './StorageSettingsPanel';
import { TechnicalModelsView, TechnicalTarget } from './technical/TechnicalModelsView';
import React, { useState } from 'react';
import {
  Button,
  Card,
  Checkbox,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Switch,
  Table,
  Tabs,
  Tag
} from 'antd';
import {
  BugOutlined,
  CrownOutlined,
  DatabaseOutlined,
  DeleteOutlined,
  EditOutlined,
  KeyOutlined,
  LockOutlined,
  PlusOutlined,
  SafetyCertificateOutlined,
  SwapOutlined,
  UserOutlined,
  RobotOutlined,
  CloudServerOutlined
} from '@ant-design/icons';
import { apiFetch } from '../api';
import { AccessGroupDto, AdminOverviewDto, DebugLevel, ModelAccessRuleDto, SecurityPolicyDto } from '../types';
import { DatabaseManagerView } from './DatabaseManagerView';
import { OdooFieldLabel } from './OdooFormKit';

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
  onDatabaseSwitched: () => void;
  onRefresh: () => Promise<void>;
  onMessage: (msg: string, isError?: boolean) => void;
  /** Controlled tab (Odoo-style submenu). */
  activeTab?: string;
  onChangeTab?: (key: string) => void;
  onOpenAppsStore?: () => void;
  technicalTarget?: TechnicalTarget | null;
}

const DEFAULT_MODELS = [
  'sales.order',
  'purchase.order',
  'inventory.item',
  'invoicing.invoice',
  'commercial.partner',
  'identity.user',
  'platform.apps'
];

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
  onDatabaseSwitched,
  onRefresh,
  onMessage, activeTab, onChangeTab, onOpenAppsStore, technicalTarget }) => {
  // Users CRUD state
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [newEmail, setNewEmail] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState('SALES_OFFICER');
  const [newCompanyId, setNewCompanyId] = useState(activeCompanyId);
  const [selectedUserGroupIds, setSelectedUserGroupIds] = useState<string[]>([]);
  const [userActive, setUserActive] = useState(true);

  // Access Groups CRUD state
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<AccessGroupDto | null>(null);
  const [grpCode, setGrpCode] = useState('');
  const [grpName, setGrpName] = useState('');
  const [grpCategory, setGrpCategory] = useState('Operations');
  const [grpPerms, setGrpPerms] = useState('');
  const [grpRules, setGrpRules] = useState<ModelAccessRuleDto[]>([]);
  const [grpUserIds, setGrpUserIds] = useState<string[]>([]);

  // License & Security Testers
  const [licenseInput, setLicenseInput] = useState('');
  const [activating, setActivating] = useState(false);
  const [probeResult, setProbeResult] = useState<string | null>(null);
  const [webhookUrl, setWebhookUrl] = useState('http://169.254.169.254/latest/meta-data/');
  const [webhookRes, setWebhookRes] = useState<string | null>(null);
  const [uploadName, setUploadName] = useState('invoice-xss.svg');
  const [uploadRes, setUploadRes] = useState<string | null>(null);

  const openNewUser = () => {
    setEditingUserId(null);
    setNewEmail('');
    setNewFullName('');
    setNewPassword('');
    setNewRole('SALES_OFFICER');
    setNewCompanyId(activeCompanyId);
    setSelectedUserGroupIds([]);
    setUserActive(true);
    setUserModalOpen(true);
  };

  const openEditUser = (u: AdminOverviewDto['users'][number]) => {
    setEditingUserId(u.id);
    setNewEmail(u.email);
    setNewFullName(u.fullName);
    setNewPassword('');
    setNewRole(u.role);
    setNewCompanyId(u.companyId);
    setSelectedUserGroupIds(u.groupIds ?? []);
    setUserActive(u.isActive);
    setUserModalOpen(true);
  };

  const handleSaveUser = async () => {
    try {
      if (editingUserId) {
        await apiFetch(`/api/admin/users/${editingUserId}`, token, {
          method: 'PUT',
          body: JSON.stringify({
            fullName: newFullName,
            role: newRole,
            isActive: userActive,
            groupIds: selectedUserGroupIds
          })
        });
        onMessage('Pengguna diperbarui.');
      } else {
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
        onMessage('Pengguna baru berhasil ditambahkan.');
      }
      setUserModalOpen(false);
      await onRefresh();
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal menyimpan user.', true);
    }
  };

  const handleDeleteUser = async (id: string) => {
    try {
      await apiFetch(`/api/admin/users/${id}`, token, { method: 'DELETE' });
      await onRefresh();
      onMessage('Pengguna dihapus.');
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal menghapus user.', true);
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

  const openNewGroup = () => {
    setEditingGroup(null);
    setGrpCode('GROUP_CUSTOM');
    setGrpName('Custom Operations Group');
    setGrpCategory('Operations');
    setGrpPerms('sales.order.read,inventory.stock.read');
    setGrpRules(
      DEFAULT_MODELS.map((m) => ({
        modelName: m,
        canRead: true,
        canWrite: false,
        canCreate: false,
        canDelete: false
      }))
    );
    setGrpUserIds([]);
    setGroupModalOpen(true);
  };

  const openEditGroup = (g: AccessGroupDto) => {
    setEditingGroup(g);
    setGrpCode(g.code);
    setGrpName(g.name);
    setGrpCategory(g.category);
    setGrpPerms(g.permissionsCsv);
    const mergedRules = DEFAULT_MODELS.map((m) => {
      const existing = g.rules.find((r) => r.modelName === m);
      return existing ?? { modelName: m, canRead: false, canWrite: false, canCreate: false, canDelete: false };
    });
    setGrpRules(mergedRules);
    setGrpUserIds(g.userIds ?? []);
    setGroupModalOpen(true);
  };

  const handleSaveGroup = async () => {
    try {
      const payload = {
        code: grpCode,
        name: grpName,
        category: grpCategory,
        permissionsCsv: grpPerms,
        rules: grpRules,
        userIds: grpUserIds
      };
      if (editingGroup) {
        await apiFetch(`/api/admin/groups/${editingGroup.id}`, token, {
          method: 'PUT',
          body: JSON.stringify(payload)
        });
        onMessage(`Access Group '${grpName}' diperbarui.`);
      } else {
        await apiFetch('/api/admin/groups', token, {
          method: 'POST',
          body: JSON.stringify(payload)
        });
        onMessage(`Access Group '${grpName}' dibuat.`);
      }
      setGroupModalOpen(false);
      await onRefresh();
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal menyimpan Access Group.', true);
    }
  };

  const handleDeleteGroup = async (id: string) => {
    try {
      await apiFetch(`/api/admin/groups/${id}`, token, { method: 'DELETE' });
      await onRefresh();
      onMessage('Access Group dihapus.');
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal menghapus Access Group.', true);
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
          <span className="text-base font-bold">Settings, Access Rights &amp; SuperAdmin</span>
          <span className="ml-3 text-xs text-slate-400">
            Users &amp; Companies, System Groups (`ir.model.access`), Database Manager, Debug Mode, &amp; CVE Security
          </span>
        </div>
        {isSuperAdmin && <Tag color="gold" icon={<CrownOutlined />}>SUPERADMIN ACCESS</Tag>}
      </div>

      <Tabs
        activeKey={activeTab}
        onChange={onChangeTab}
        items={[
          {
            key: 'ai',
            label: (
              <Space>
                <RobotOutlined /> SAKA-AI
              </Space>
            ),
            children: <AiSettingsDrawer inline open token={token} onClose={() => undefined} onSaved={() => undefined} onMessage={onMessage} />
          },
          {
            key: 'storage',
            label: (
              <Space>
                <CloudServerOutlined /> Storage
              </Space>
            ),
            children: <StorageSettingsPanel token={token} onOpenAppsStore={onOpenAppsStore} onMessage={onMessage} />
          },
          ...(debugLevel !== 'off' || technicalTarget
            ? [
                {
                  key: 'technical',
                  label: (
                    <Space>
                      <DatabaseOutlined /> Technical
                    </Space>
                  ),
                  children: <TechnicalModelsView token={token} target={technicalTarget} onMessage={onMessage} />
                }
              ]
            : []),
          {
            key: 'groups',
            label: (
              <Space>
                <LockOutlined /> System Groups &amp; Access Rights ({adminOverview?.groups?.length ?? 0})
              </Space>
            ),
            children: (
              <Card
                size="small"
                title="Access Groups & Model Access Rights Matrix (ir.model.access)"
                extra={
                  adminOverview && (
                    <Button size="small" type="primary" icon={<PlusOutlined />} onClick={openNewGroup}>
                      New Access Group
                    </Button>
                  )
                }
              >
                {adminOverview ? (
                  <Table
                    size="small"
                    rowKey="id"
                    dataSource={adminOverview.groups}
                    columns={[
                      { title: 'Code', dataIndex: 'code', render: (v) => <span className="font-mono font-bold text-indigo-400">{v}</span> },
                      { title: 'Group Name', dataIndex: 'name' },
                      { title: 'Category', dataIndex: 'category', render: (v) => <Tag>{v}</Tag> },
                      {
                        title: 'Model Rules',
                        render: (_, g) => (
                          <Space wrap size={4}>
                            {g.rules.map((r) => (
                              <Tag key={r.modelName} className="font-mono text-[10px]">
                                {r.modelName}: {r.canRead ? 'R' : '-'}{r.canWrite ? 'W' : '-'}{r.canCreate ? 'C' : '-'}{r.canDelete ? 'D' : '-'}
                              </Tag>
                            ))}
                          </Space>
                        )
                      },
                      {
                        title: 'Users',
                        render: (_, g) => <Tag color="blue">{g.userIds.length} user(s)</Tag>
                      },
                      {
                        title: 'Actions',
                        align: 'right',
                        render: (_, g) => (
                          <Space size="small">
                            <Button size="small" icon={<EditOutlined />} onClick={() => openEditGroup(g)}>
                              Configure
                            </Button>
                            {!g.isSystem && (
                              <Popconfirm title={`Hapus group ${g.name}?`} onConfirm={() => handleDeleteGroup(g.id)}>
                                <Button size="small" danger icon={<DeleteOutlined />} />
                              </Popconfirm>
                            )}
                          </Space>
                        )
                      }
                    ]}
                  />
                ) : (
                  <div className="text-xs text-slate-400">Login sebagai ADMIN atau SUPERADMIN untuk mengatur Access Groups.</div>
                )}
              </Card>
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
                      extra={isSuperAdmin && <Tag color="gold">SuperAdmin dapat berpindah tenant langsung</Tag>}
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
                                <Button size="small" icon={<SwapOutlined />} onClick={() => onSwitchCompany(row.id)}>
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
                      title="Users & Assigned Groups"
                      extra={
                        <Button size="small" type="primary" icon={<PlusOutlined />} onClick={openNewUser}>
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
                            render: (v, row) => <Switch size="small" checked={v} onChange={() => handleToggleUser(row.id)} />
                          },
                          {
                            title: 'Actions',
                            align: 'right',
                            render: (_, row) => (
                              <Space size="small">
                                <Button size="small" icon={<EditOutlined />} onClick={() => openEditUser(row)} />
                                <Popconfirm title={`Hapus user ${row.email}?`} onConfirm={() => handleDeleteUser(row.id)}>
                                  <Button size="small" danger icon={<DeleteOutlined />} />
                                </Popconfirm>
                              </Space>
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
            key: 'db-manager',
            label: (
              <Space>
                <DatabaseOutlined /> Database Manager
              </Space>
            ),
            children: (
              <DatabaseManagerView
                onDatabaseSwitched={() => onDatabaseSwitched()}
                onMessage={onMessage}
              />
            )
          },
          {
            key: 'general',
            label: (
              <Space>
                <BugOutlined /> Developer Tools &amp; Prime License
              </Space>
            ),
            children: (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <Card size="small" title="Developer Tools (Odoo Debug Mode)">
                  <p className="text-xs text-slate-400 mb-3">
                    Aktifkan mode debug (`?debug=1`, `?debug=assets`, `?debug=tests`) untuk menampilkan nama model,
                    UUIDv7, asset bundle Vite, &amp; assembly plugin.
                  </p>
                  <Space wrap>
                    <Button size="small" type={debugLevel === '1' ? 'primary' : 'default'} onClick={() => onChangeDebugLevel('1')}>
                      Activate developer mode (?debug=1)
                    </Button>
                    <Button size="small" type={debugLevel === 'assets' ? 'primary' : 'default'} onClick={() => onChangeDebugLevel('assets')}>
                      Activate developer mode (with assets)
                    </Button>
                    <Button size="small" type={debugLevel === 'tests' ? 'primary' : 'default'} onClick={() => onChangeDebugLevel('tests')}>
                      Activate developer mode (with tests)
                    </Button>
                    {debugLevel !== 'off' && (
                      <Button size="small" danger onClick={() => onChangeDebugLevel('off')}>
                        Deactivate
                      </Button>
                    )}
                  </Space>
                </Card>

                <Card size="small" title={<Space><KeyOutlined className="text-amber-500" /><span>Lisensi SAKA Prime (saka-prime.lic)</span></Space>}>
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
                      <Button size="small" type="primary" loading={activating} disabled={!licenseInput.trim()} onClick={handleActivateLicense}>
                        Aktivasi Lisensi RSA
                      </Button>
                      <Button size="small" onClick={() => handleProbePrime('/api/accounting/reports/dashboard')}>
                        Uji Accounting Prime Gate
                      </Button>
                      <Button size="small" onClick={() => handleProbePrime('/api/prime/mrp/work-orders')}>
                        Uji MRP II Gate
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
                        {policy.hardeningControls.map((c) => <li key={c}>{c}</li>)}
                      </ul>
                    </Card>
                    <Card size="small" title="Non-Qualifying Vulnerabilities (Odoo Security Report Parity)">
                      <ul className="space-y-1 text-xs text-slate-400 list-disc pl-4 max-h-64 overflow-y-auto">
                        {policy.nonQualifyingCategories.map((c) => <li key={c}>{c}</li>)}
                      </ul>
                    </Card>
                  </div>
                )}

                <Card size="small" title="Simulasi Uji Kontrol Keamanan Live">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <div className="text-xs font-semibold">SSRF Guard Tester</div>
                      <Space.Compact className="w-full">
                        <Input size="small" value={webhookUrl} onChange={(e) => setWebhookUrl(e.target.value)} />
                        <Button size="small" type="primary" onClick={testSsrf}>Uji URL</Button>
                      </Space.Compact>
                      {webhookRes && <div className="text-[11px] font-mono text-amber-400">{webhookRes}</div>}
                    </div>
                    <div className="space-y-2">
                      <div className="text-xs font-semibold">Upload Guard Tester</div>
                      <Space.Compact className="w-full">
                        <Input size="small" value={uploadName} onChange={(e) => setUploadName(e.target.value)} />
                        <Button size="small" type="primary" onClick={testUpload}>Uji File</Button>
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

      {/* User Modal */}
      <Modal
        title={editingUserId ? `Edit User: ${newEmail}` : 'Tambah Pengguna Baru'}
        open={userModalOpen}
        onCancel={() => setUserModalOpen(false)}
        onOk={handleSaveUser}
      >
        <Form layout="vertical" className="mt-3">
          {!editingUserId && (
            <Form.Item
              label={<OdooFieldLabel label="Email" model="res.users" field="login" type="char" dbTable="identity.users" dbColumn="email" required debugLevel={debugLevel} />}
              required
            >
              <Input value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="user@saka.local" />
            </Form.Item>
          )}
          <Form.Item
            label={<OdooFieldLabel label="Nama Lengkap" model="res.users" field="name" type="char" dbTable="identity.users" dbColumn="full_name" required debugLevel={debugLevel} />}
            required
          >
            <Input value={newFullName} onChange={(e) => setNewFullName(e.target.value)} />
          </Form.Item>
          {!editingUserId && (
            <Form.Item
              label={<OdooFieldLabel label="Kata Sandi" model="res.users" field="password" type="char (PBKDF2)" dbTable="identity.users" dbColumn="password_hash" required debugLevel={debugLevel} />}
              required
            >
              <Input.Password value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
            </Form.Item>
          )}
          <Form.Item
            label={<OdooFieldLabel label="Role" model="res.users" field="role" type="selection" dbTable="identity.users" dbColumn="role" debugLevel={debugLevel} />}
          >
            <Select
              value={newRole}
              onChange={setNewRole}
              options={[
                { value: 'SALES_OFFICER', label: 'SALES_OFFICER' },
                { value: 'PURCHASE_OFFICER', label: 'PURCHASE_OFFICER' },
                { value: 'USER', label: 'USER' },
                { value: 'ADMIN', label: 'ADMIN' },
                ...(isSuperAdmin ? [{ value: 'SUPERADMIN', label: 'SUPERADMIN' }] : [])
              ]}
            />
          </Form.Item>
          {editingUserId && adminOverview && (
            <Form.Item
              label={<OdooFieldLabel label="Assigned Access Groups" model="res.users" field="groups_id" type="many2many" relation="res.groups" dbTable="identity.user_access_groups" debugLevel={debugLevel} />}
            >
              <Select
                mode="multiple"
                value={selectedUserGroupIds}
                onChange={setSelectedUserGroupIds}
                options={adminOverview.groups.map((g) => ({ value: g.id, label: `${g.code} (${g.name})` }))}
              />
            </Form.Item>
          )}
          {!editingUserId && isSuperAdmin && adminOverview && (
            <Form.Item
              label={<OdooFieldLabel label="Company" model="res.users" field="company_id" type="many2one" relation="res.company" dbTable="identity.users" dbColumn="company_id" debugLevel={debugLevel} />}
            >
              <Select
                value={newCompanyId}
                onChange={setNewCompanyId}
                options={adminOverview.companies.map((c) => ({ value: c.id, label: `${c.code} — ${c.name}` }))}
              />
            </Form.Item>
          )}
        </Form>
      </Modal>

      {/* Access Group & Model Rights Modal */}
      <Modal
        title={editingGroup ? `Configure Access Group: ${editingGroup.name}` : 'Create System Access Group'}
        width={760}
        open={groupModalOpen}
        onCancel={() => setGroupModalOpen(false)}
        onOk={handleSaveGroup}
      >
        <Form layout="vertical" className="mt-3">
          <div className="grid grid-cols-3 gap-3">
            <Form.Item label={<OdooFieldLabel label="Code" model="res.groups" field="code" type="char" dbTable="identity.access_groups" dbColumn="code" required debugLevel={debugLevel} />} required>
              <Input value={grpCode} disabled={Boolean(editingGroup)} onChange={(e) => setGrpCode(e.target.value)} />
            </Form.Item>
            <Form.Item label={<OdooFieldLabel label="Name" model="res.groups" field="name" type="char" dbTable="identity.access_groups" dbColumn="name" required debugLevel={debugLevel} />} required>
              <Input value={grpName} onChange={(e) => setGrpName(e.target.value)} />
            </Form.Item>
            <Form.Item label={<OdooFieldLabel label="Category" model="res.groups" field="category_id" type="char" dbTable="identity.access_groups" dbColumn="category" debugLevel={debugLevel} />}>
              <Input value={grpCategory} onChange={(e) => setGrpCategory(e.target.value)} />
            </Form.Item>
          </div>
          <Form.Item label={<OdooFieldLabel label="Permissions CSV" model="res.groups" field="permissions_csv" type="text" dbTable="identity.access_groups" dbColumn="permissions_csv" debugLevel={debugLevel} />}>
            <Input value={grpPerms} onChange={(e) => setGrpPerms(e.target.value)} className="font-mono text-xs" />
          </Form.Item>
          {adminOverview && (
            <Form.Item label={<OdooFieldLabel label="Members (Users)" model="res.groups" field="users" type="many2many" relation="res.users" dbTable="identity.user_access_groups" debugLevel={debugLevel} />}>
              <Select
                mode="multiple"
                value={grpUserIds}
                onChange={setGrpUserIds}
                options={adminOverview.users.map((u) => ({ value: u.id, label: `${u.fullName} (${u.email})` }))}
              />
            </Form.Item>
          )}
          <div className="text-xs font-bold mb-2">Model Access Rights (Read / Write / Create / Delete)</div>
          <Table
            size="small"
            pagination={false}
            rowKey="modelName"
            dataSource={grpRules}
            columns={[
              { title: 'Model', dataIndex: 'modelName', render: (v) => <span className="font-mono text-xs">{v}</span> },
              {
                title: 'Read',
                align: 'center',
                render: (_, r) => (
                  <Checkbox
                    checked={r.canRead}
                    onChange={(e) => setGrpRules((prev) => prev.map((x) => (x.modelName === r.modelName ? { ...x, canRead: e.target.checked } : x)))}
                  />
                )
              },
              {
                title: 'Write',
                align: 'center',
                render: (_, r) => (
                  <Checkbox
                    checked={r.canWrite}
                    onChange={(e) => setGrpRules((prev) => prev.map((x) => (x.modelName === r.modelName ? { ...x, canWrite: e.target.checked } : x)))}
                  />
                )
              },
              {
                title: 'Create',
                align: 'center',
                render: (_, r) => (
                  <Checkbox
                    checked={r.canCreate}
                    onChange={(e) => setGrpRules((prev) => prev.map((x) => (x.modelName === r.modelName ? { ...x, canCreate: e.target.checked } : x)))}
                  />
                )
              },
              {
                title: 'Delete',
                align: 'center',
                render: (_, r) => (
                  <Checkbox
                    checked={r.canDelete}
                    onChange={(e) => setGrpRules((prev) => prev.map((x) => (x.modelName === r.modelName ? { ...x, canDelete: e.target.checked } : x)))}
                  />
                )
              }
            ]}
          />
        </Form>
      </Modal>
    </div>
  );
};
