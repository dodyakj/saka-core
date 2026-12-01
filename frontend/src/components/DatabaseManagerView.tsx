import React, { useCallback, useEffect, useState } from 'react';
import { Button, Card, Checkbox, Form, Input, Modal, Popconfirm, Space, Table, Tag, Alert } from 'antd';
import {
  CopyOutlined,
  DatabaseOutlined,
  DeleteOutlined,
  DownloadOutlined,
  PlusOutlined,
  CheckCircleOutlined,
  ArrowLeftOutlined
} from '@ant-design/icons';
import { apiFetch } from '../api';
import { DatabaseSummaryDto } from '../types';

interface Props {
  onBackToLogin?: () => void;
  onDatabaseSwitched?: (dbName: string) => void;
  onMessage?: (msg: string, isError?: boolean) => void;
}

export const DatabaseManagerView: React.FC<Props> = ({
  onBackToLogin,
  onDatabaseSwitched,
  onMessage
}) => {
  const [databases, setDatabases] = useState<DatabaseSummaryDto[]>([]);
  const [activeDb, setActiveDb] = useState<string>('saka_demo');
  const [createOpen, setCreateOpen] = useState(false);
  const [dupTarget, setDupTarget] = useState<string | null>(null);
  const [dupName, setDupName] = useState('');
  const [masterPwd, setMasterPwd] = useState('saka_master_2026');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ text: string; isError?: boolean } | null>(null);

  // Create form
  const [dbName, setDbName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [adminEmail, setAdminEmail] = useState('superadmin@saka.local');
  const [adminPassword, setAdminPassword] = useState('SuperAdmin@Saka2026!');
  const [loadDemoData, setLoadDemoData] = useState(true);

  const notify = (text: string, isError = false) => {
    setStatusMsg({ text, isError });
    onMessage?.(text, isError);
  };

  const loadList = useCallback(async () => {
    try {
      const res = await apiFetch<{ activeDatabase: string; databases: DatabaseSummaryDto[] }>('/api/databases', null);
      setActiveDb(res.activeDatabase);
      setDatabases(res.databases);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memuat daftar database.', true);
    }
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const handleCreate = async () => {
    setBusy(true);
    try {
      await apiFetch('/api/databases', null, {
        method: 'POST',
        body: JSON.stringify({
          masterPassword: masterPwd,
          databaseName: dbName,
          companyName: companyName || dbName,
          adminEmail,
          adminPassword,
          loadDemoData
        })
      });
      setCreateOpen(false);
      setDbName('');
      setCompanyName('');
      await loadList();
      notify(`Database '${dbName}' berhasil dibuat (${loadDemoData ? 'dengan Data Demo' : 'Database Bersih'}).`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal membuat database.', true);
    } finally {
      setBusy(false);
    }
  };

  const handleSelect = async (name: string) => {
    setBusy(true);
    try {
      const res = await apiFetch<{ activeDatabase: string; message: string }>(
        `/api/databases/${encodeURIComponent(name)}/select`,
        null,
        { method: 'POST' }
      );
      setActiveDb(res.activeDatabase);
      await loadList();
      notify(res.message);
      onDatabaseSwitched?.(name);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memilih database.', true);
    } finally {
      setBusy(false);
    }
  };

  const handleDuplicate = async () => {
    if (!dupTarget || !dupName.trim()) return;
    setBusy(true);
    try {
      await apiFetch(`/api/databases/${encodeURIComponent(dupTarget)}/duplicate`, null, {
        method: 'POST',
        body: JSON.stringify({ masterPassword: masterPwd, targetName: dupName.trim() })
      });
      setDupTarget(null);
      setDupName('');
      await loadList();
      notify(`Database '${dupTarget}' diduplikasi ke '${dupName}'.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Duplikasi gagal.', true);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (name: string) => {
    setBusy(true);
    try {
      await apiFetch(
        `/api/databases/${encodeURIComponent(name)}?masterPassword=${encodeURIComponent(masterPwd)}`,
        null,
        { method: 'DELETE' }
      );
      await loadList();
      notify(`Database '${name}' berhasil dihapus.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menghapus database.', true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-700/30">
        <div className="flex items-center gap-3">
          {onBackToLogin && (
            <Button size="small" icon={<ArrowLeftOutlined />} onClick={onBackToLogin}>
              Back to Login
            </Button>
          )}
          <DatabaseOutlined className="text-lg text-[#714B67]" />
          <div>
            <div className="font-bold text-base">SAKA Database Manager (/web/database/manager)</div>
            <div className="text-xs text-slate-400">
              Active Database: <Tag color="purple" className="font-mono">{activeDb}</Tag>
              Master Password Dev Default: <code className="font-mono">saka_master_2026</code>
            </div>
          </div>
        </div>
        <Space>
          <Input.Password
            size="small"
            value={masterPwd}
            onChange={(e) => setMasterPwd(e.target.value)}
            placeholder="Master Password"
            style={{ width: 170 }}
          />
          <Button type="primary" size="small" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>
            Create Database
          </Button>
        </Space>
      </div>

      {statusMsg && (
        <Alert
          type={statusMsg.isError ? 'error' : 'success'}
          showIcon
          closable
          onClose={() => setStatusMsg(null)}
          message={statusMsg.text}
        />
      )}

      <Card size="small">
        <Table
          size="small"
          rowKey="name"
          pagination={false}
          dataSource={databases}
          columns={[
            {
              title: 'Database Name',
              dataIndex: 'name',
              render: (v, row) => (
                <Space>
                  <span className="font-mono font-bold">{v}</span>
                  {row.isActive && <Tag color="green" icon={<CheckCircleOutlined />}>Active</Tag>}
                  {row.hasDemoData ? <Tag color="gold">Demo Data</Tag> : <Tag color="blue">Clean</Tag>}
                </Space>
              )
            },
            {
              title: 'Size',
              dataIndex: 'sizeBytes',
              align: 'right',
              render: (v: number) => <span className="font-mono text-xs">{(v / 1024).toFixed(1)} KB</span>
            },
            {
              title: 'Actions',
              align: 'right',
              render: (_, row) => (
                <Space size="small">
                  {!row.isActive && (
                    <Button size="small" type="primary" loading={busy} onClick={() => handleSelect(row.name)}>
                      Use DB
                    </Button>
                  )}
                  <Button
                    size="small"
                    icon={<DownloadOutlined />}
                    href={`/api/databases/${encodeURIComponent(row.name)}/backup?masterPassword=${encodeURIComponent(masterPwd)}`}
                  >
                    Backup
                  </Button>
                  <Button
                    size="small"
                    icon={<CopyOutlined />}
                    onClick={() => {
                      setDupTarget(row.name);
                      setDupName(`${row.name}_copy`);
                    }}
                  >
                    Duplicate
                  </Button>
                  {row.name !== 'saka_demo' && (
                    <Popconfirm
                      title={`Hapus database '${row.name}' permanen?`}
                      onConfirm={() => handleDelete(row.name)}
                    >
                      <Button size="small" danger icon={<DeleteOutlined />}>
                        Delete
                      </Button>
                    </Popconfirm>
                  )}
                </Space>
              )
            }
          ]}
        />
      </Card>

      <Modal
        title="Create New SAKA ERP Database"
        open={createOpen}
        confirmLoading={busy}
        onCancel={() => setCreateOpen(false)}
        onOk={handleCreate}
        okText="Create Database"
      >
        <Form layout="vertical" className="mt-3">
          <Form.Item label="Master Password" required>
            <Input.Password value={masterPwd} onChange={(e) => setMasterPwd(e.target.value)} />
          </Form.Item>
          <Form.Item label="Database Name (huruf, angka, _ atau -)" required>
            <Input value={dbName} onChange={(e) => setDbName(e.target.value)} placeholder="pt_sentosa_prod" />
          </Form.Item>
          <Form.Item label="Nama Perusahaan Awal">
            <Input value={companyName} onChange={(e) => setCompanyName(e.target.value)} placeholder="PT Sentosa Jaya" />
          </Form.Item>
          <Form.Item label="SuperAdmin Email">
            <Input value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} />
          </Form.Item>
          <Form.Item label="SuperAdmin Password">
            <Input.Password value={adminPassword} onChange={(e) => setAdminPassword(e.target.value)} />
          </Form.Item>
          <Form.Item>
            <Checkbox checked={loadDemoData} onChange={(e) => setLoadDemoData(e.target.checked)}>
              <strong>Load Demo Data</strong> (Centang untuk mengisi contoh Pelanggan, Vendor, SKU, Sales, Purchase &amp; Invoice seperti Odoo Demo)
            </Checkbox>
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={`Duplicate Database '${dupTarget}'`}
        open={dupTarget !== null}
        confirmLoading={busy}
        onCancel={() => setDupTarget(null)}
        onOk={handleDuplicate}
      >
        <Form layout="vertical" className="mt-3">
          <Form.Item label="Target Database Name">
            <Input value={dupName} onChange={(e) => setDupName(e.target.value)} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};
