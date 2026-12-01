import React, { useState } from 'react';
import {
  Button,
  Checkbox,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Space,
  Table,
  Tag
} from 'antd';
import { DeleteOutlined, EditOutlined, PlusOutlined } from '@ant-design/icons';
import { apiFetch, formatIDR } from '../api';
import { DebugLevel, Partner } from '../types';

interface Props {
  token: string;
  partners: Partner[];
  debugLevel: DebugLevel;
  onRefresh: () => Promise<void>;
  onMessage: (msg: string, isError?: boolean) => void;
}

export const PartnersView: React.FC<Props> = ({ token, partners, debugLevel, onRefresh, onMessage }) => {
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<'ALL' | 'CUSTOMER' | 'SUPPLIER'>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Partner | null>(null);
  const [busy, setBusy] = useState(false);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [isCustomer, setIsCustomer] = useState(true);
  const [isSupplier, setIsSupplier] = useState(false);
  const [creditLimit, setCreditLimit] = useState(100_000_000);
  const [paymentTermsDays, setPaymentTermsDays] = useState(30);

  const openNew = () => {
    setEditing(null);
    setCode('');
    setName('');
    setEmail('');
    setPhone('');
    setIsCustomer(true);
    setIsSupplier(false);
    setCreditLimit(100_000_000);
    setPaymentTermsDays(30);
    setModalOpen(true);
  };

  const openEdit = (p: Partner) => {
    setEditing(p);
    setCode(p.code);
    setName(p.name);
    setEmail(p.email ?? '');
    setPhone(p.phone ?? '');
    setIsCustomer(p.isCustomer);
    setIsSupplier(p.isSupplier);
    setCreditLimit(p.creditLimit);
    setPaymentTermsDays(p.paymentTermsDays);
    setModalOpen(true);
  };

  const handleSave = async () => {
    setBusy(true);
    try {
      const payload = { code, name, email, phone, isCustomer, isSupplier, creditLimit, paymentTermsDays };
      if (editing) {
        await apiFetch(`/api/partners/${editing.id}`, token, {
          method: 'PUT',
          body: JSON.stringify(payload)
        });
        onMessage(`Partner ${name} diperbarui.`);
      } else {
        await apiFetch('/api/partners', token, {
          method: 'POST',
          body: JSON.stringify(payload)
        });
        onMessage(`Partner ${name} ditambahkan.`);
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal menyimpan partner.', true);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBusy(true);
    try {
      await apiFetch(`/api/partners/${id}`, token, { method: 'DELETE' });
      await onRefresh();
      onMessage('Partner berhasil dihapus.');
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal menghapus partner.', true);
    } finally {
      setBusy(false);
    }
  };

  const filtered = partners.filter((p) => {
    if (filterType === 'CUSTOMER' && !p.isCustomer) return false;
    if (filterType === 'SUPPLIER' && !p.isSupplier) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q);
    }
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-700/30">
        <Space wrap>
          <Button size="small" type="primary" icon={<PlusOutlined />} onClick={openNew}>
            New Contact
          </Button>
          <span className="text-base font-bold">CRM &amp; Contacts (Customers / Vendors)</span>
          {debugLevel !== 'off' && <Tag color="geekblue" className="font-mono text-[10px]">model: commercial.partners</Tag>}
        </Space>

        <Space wrap size="small">
          <Input.Search
            allowClear
            size="small"
            placeholder="Search partner..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ width: 200 }}
          />
          <Button size="small" type={filterType === 'ALL' ? 'primary' : 'default'} onClick={() => setFilterType('ALL')}>
            All
          </Button>
          <Button size="small" type={filterType === 'CUSTOMER' ? 'primary' : 'default'} onClick={() => setFilterType('CUSTOMER')}>
            Customers
          </Button>
          <Button size="small" type={filterType === 'SUPPLIER' ? 'primary' : 'default'} onClick={() => setFilterType('SUPPLIER')}>
            Vendors
          </Button>
        </Space>
      </div>

      <Table
        size="small"
        rowKey="id"
        dataSource={filtered}
        columns={[
          { title: 'Code', dataIndex: 'code', render: (v) => <span className="font-mono font-bold text-indigo-400">{v}</span> },
          { title: 'Name', dataIndex: 'name' },
          {
            title: 'Type',
            render: (_, p) => (
              <Space size={4}>
                {p.isCustomer && <Tag color="blue">Customer</Tag>}
                {p.isSupplier && <Tag color="gold">Vendor</Tag>}
              </Space>
            )
          },
          { title: 'Email', dataIndex: 'email' },
          { title: 'Credit Limit', dataIndex: 'creditLimit', align: 'right', render: (v) => <span className="font-mono tabular-nums">Rp {formatIDR(v)}</span> },
          { title: 'Terms', dataIndex: 'paymentTermsDays', align: 'right', render: (v) => `${v} Days` },
          {
            title: 'Actions',
            align: 'right',
            render: (_, row) => (
              <Space size="small">
                <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(row)} />
                <Popconfirm title={`Hapus partner ${row.name}?`} onConfirm={() => handleDelete(row.id)}>
                  <Button size="small" danger icon={<DeleteOutlined />} />
                </Popconfirm>
              </Space>
            )
          }
        ]}
      />

      <Modal
        title={editing ? `Edit ${editing.name}` : 'Tambah Pelanggan / Vendor Baru'}
        open={modalOpen}
        confirmLoading={busy}
        onCancel={() => setModalOpen(false)}
        onOk={handleSave}
      >
        <Form layout="vertical" className="mt-3">
          <div className="grid grid-cols-2 gap-3">
            <Form.Item label="Code" required>
              <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="CUST-003" />
            </Form.Item>
            <Form.Item label="Name" required>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="PT Mitra Abadi" />
            </Form.Item>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Form.Item label="Email">
              <Input value={email} onChange={(e) => setEmail(e.target.value)} />
            </Form.Item>
            <Form.Item label="Phone">
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
            </Form.Item>
          </div>
          <Space className="mb-3">
            <Checkbox checked={isCustomer} onChange={(e) => setIsCustomer(e.target.checked)}>Customer</Checkbox>
            <Checkbox checked={isSupplier} onChange={(e) => setIsSupplier(e.target.checked)}>Vendor</Checkbox>
          </Space>
          <div className="grid grid-cols-2 gap-3">
            <Form.Item label="Credit Limit (IDR)">
              <InputNumber className="w-full" min={0} value={creditLimit} onChange={(v) => setCreditLimit(Number(v ?? 0))} />
            </Form.Item>
            <Form.Item label="Payment Terms (Days)">
              <InputNumber className="w-full" min={1} value={paymentTermsDays} onChange={(v) => setPaymentTermsDays(Number(v ?? 30))} />
            </Form.Item>
          </div>
        </Form>
      </Modal>
    </div>
  );
};
