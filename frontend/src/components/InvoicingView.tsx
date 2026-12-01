import React, { useState } from 'react';
import {
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Space,
  Steps,
  Table,
  Tag
} from 'antd';
import {
  CheckOutlined,
  DeleteOutlined,
  DollarOutlined,
  DownloadOutlined,
  EditOutlined,
  PlusOutlined,
  CloseOutlined
} from '@ant-design/icons';
import { apiFetch, formatIDR } from '../api';
import { ChartOfAccount, DebugLevel, InvoiceDto, JournalEntryDto, Partner } from '../types';

export type InvoicingSubTab = 'customer' | 'vendor' | 'journals' | 'coa';

interface Props {
  token: string;
  subTab: InvoicingSubTab;
  onChangeSubTab: (t: InvoicingSubTab) => void;
  invoices: InvoiceDto[];
  partners: Partner[];
  accounts: ChartOfAccount[];
  journals: JournalEntryDto[];
  debugLevel: DebugLevel;
  onRefresh: () => Promise<void>;
  onMessage: (msg: string, isError?: boolean) => void;
}

export const InvoicingView: React.FC<Props> = ({
  token,
  subTab,
  onChangeSubTab,
  invoices,
  partners,
  accounts,
  journals,
  debugLevel,
  onRefresh,
  onMessage
}) => {
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<InvoiceDto | null>(null);
  const [busy, setBusy] = useState(false);

  const [partnerId, setPartnerId] = useState('');
  const [invoiceType, setInvoiceType] = useState<'OUT_INVOICE' | 'IN_INVOICE'>('OUT_INVOICE');
  const [invoiceDate, setInvoiceDate] = useState(new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
  const [subtotal, setSubtotal] = useState(10_000_000);
  const [taxRate, setTaxRate] = useState(11);
  const [sourceDocument, setSourceDocument] = useState('');

  const selectedInvoice = invoices.find((i) => i.id === selectedId) ?? null;

  const openNew = (type: 'OUT_INVOICE' | 'IN_INVOICE') => {
    setEditing(null);
    setInvoiceType(type);
    const matchingPartners = partners.filter((p) => (type === 'OUT_INVOICE' ? p.isCustomer : p.isSupplier));
    setPartnerId(matchingPartners[0]?.id ?? partners[0]?.id ?? '');
    setInvoiceDate(new Date().toISOString().slice(0, 10));
    setDueDate(new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
    setSubtotal(10_000_000);
    setTaxRate(11);
    setSourceDocument('');
    setModalOpen(true);
  };

  const openEdit = (inv: InvoiceDto) => {
    setEditing(inv);
    setInvoiceType(inv.invoiceType as 'OUT_INVOICE' | 'IN_INVOICE');
    setPartnerId(inv.partnerId);
    setInvoiceDate(inv.invoiceDate);
    setDueDate(inv.dueDate);
    setSubtotal(inv.subtotal);
    setTaxRate(inv.subtotal > 0 ? Math.round((inv.taxAmount / inv.subtotal) * 100) : 11);
    setSourceDocument(inv.sourceDocument ?? '');
    setModalOpen(true);
  };

  const handleSave = async () => {
    setBusy(true);
    try {
      const payload = { partnerId, invoiceType, invoiceDate, dueDate, subtotal, taxRatePercent: taxRate, sourceDocument };
      if (editing) {
        await apiFetch(`/api/invoicing/invoices/${editing.id}`, token, {
          method: 'PUT',
          body: JSON.stringify(payload)
        });
        onMessage(`Faktur ${editing.invoiceNumber} diperbarui.`);
      } else {
        await apiFetch('/api/invoicing/invoices', token, {
          method: 'POST',
          body: JSON.stringify(payload)
        });
        onMessage('Faktur / Bill baru berhasil dibuat.');
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal menyimpan faktur.', true);
    } finally {
      setBusy(false);
    }
  };

  const handleAction = async (id: string, action: 'post' | 'pay' | 'cancel') => {
    setBusy(true);
    try {
      await apiFetch(`/api/invoicing/invoices/${id}/${action}`, token, { method: 'POST' });
      await onRefresh();
      onMessage(
        action === 'post'
          ? 'Faktur di-posting & jurnal terbentuk.'
          : action === 'pay'
          ? 'Pembayaran dicatat (Status: PAID).'
          : 'Faktur dibatalkan.'
      );
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Aksi gagal.', true);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBusy(true);
    try {
      await apiFetch(`/api/invoicing/invoices/${id}`, token, { method: 'DELETE' });
      if (selectedId === id) setSelectedId(null);
      await onRefresh();
      onMessage('Faktur berhasil dihapus.');
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal menghapus faktur.', true);
    } finally {
      setBusy(false);
    }
  };

  const handleSafeCsvExport = async () => {
    try {
      const res = await fetch('/api/invoicing/export/journals.csv', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Ekspor CSV gagal');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'saka-invoicing-journals.csv';
      a.click();
      URL.revokeObjectURL(url);
      onMessage('Ekspor CSV aman selesai.');
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Ekspor gagal.', true);
    }
  };

  const filteredInvoices = invoices.filter((i) => {
    if (subTab === 'customer' && i.invoiceType !== 'OUT_INVOICE') return false;
    if (subTab === 'vendor' && i.invoiceType !== 'IN_INVOICE') return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return i.invoiceNumber.toLowerCase().includes(q) || i.partnerName.toLowerCase().includes(q);
    }
    return true;
  });

  const statusStepIndex = (st: string) =>
    st === 'DRAFT' ? 0 : st === 'POSTED' ? 1 : st === 'PAID' ? 2 : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-700/30">
        <Space wrap>
          <Button
            size="small"
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => openNew(subTab === 'vendor' ? 'IN_INVOICE' : 'OUT_INVOICE')}
          >
            New {subTab === 'vendor' ? 'Vendor Bill' : 'Invoice'}
          </Button>
          <span className="text-base font-bold">
            Invoicing (SAKA Core — Free)
          </span>
          {debugLevel !== 'off' && <Tag color="geekblue" className="font-mono text-[10px]">model: commercial.invoices</Tag>}
        </Space>

        <Space wrap size="small">
          {(subTab === 'customer' || subTab === 'vendor') && (
            <Input.Search
              allowClear
              size="small"
              placeholder="Search invoices..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ width: 200 }}
            />
          )}
          <Button size="small" type={subTab === 'customer' ? 'primary' : 'default'} onClick={() => { setSelectedId(null); onChangeSubTab('customer'); }}>
            Customer Invoices
          </Button>
          <Button size="small" type={subTab === 'vendor' ? 'primary' : 'default'} onClick={() => { setSelectedId(null); onChangeSubTab('vendor'); }}>
            Vendor Bills
          </Button>
          <Button size="small" type={subTab === 'journals' ? 'primary' : 'default'} onClick={() => { setSelectedId(null); onChangeSubTab('journals'); }}>
            Journals ({journals.length})
          </Button>
          <Button size="small" type={subTab === 'coa' ? 'primary' : 'default'} onClick={() => { setSelectedId(null); onChangeSubTab('coa'); }}>
            COA
          </Button>
          <Button size="small" icon={<DownloadOutlined />} onClick={handleSafeCsvExport}>
            CSV Aman
          </Button>
        </Space>
      </div>

      {(subTab === 'customer' || subTab === 'vendor') && !selectedInvoice && (
        <Table
          size="small"
          rowKey="id"
          dataSource={filteredInvoices}
          onRow={(record) => ({ onClick: () => setSelectedId(record.id), className: 'cursor-pointer' })}
          columns={[
            { title: 'Number', dataIndex: 'invoiceNumber', render: (v) => <span className="font-mono font-bold text-indigo-400">{v}</span> },
            { title: subTab === 'vendor' ? 'Vendor' : 'Customer', dataIndex: 'partnerName' },
            { title: 'Date', dataIndex: 'invoiceDate', render: (v) => <span className="font-mono">{v}</span> },
            { title: 'Due Date', dataIndex: 'dueDate', render: (v) => <span className="font-mono">{v}</span> },
            { title: 'Source', dataIndex: 'sourceDocument', render: (v) => <span className="font-mono text-xs">{v || '-'}</span> },
            { title: 'Total', dataIndex: 'grandTotal', align: 'right', render: (v) => <span className="font-mono tabular-nums font-bold">Rp {formatIDR(v)}</span> },
            {
              title: 'Status',
              dataIndex: 'status',
              render: (v) => <Tag color={v === 'PAID' ? 'green' : v === 'POSTED' ? 'blue' : v === 'CANCELLED' ? 'red' : 'default'}>{v}</Tag>
            },
            {
              title: 'Actions',
              align: 'right',
              render: (_, row) => (
                <Space size="small" onClick={(e) => e.stopPropagation()}>
                  {row.status === 'DRAFT' && (
                    <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(row)} />
                  )}
                  {(row.status === 'DRAFT' || row.status === 'CANCELLED') && (
                    <Popconfirm title="Hapus faktur ini?" onConfirm={() => handleDelete(row.id)}>
                      <Button size="small" danger icon={<DeleteOutlined />} />
                    </Popconfirm>
                  )}
                </Space>
              )
            }
          ]}
        />
      )}

      {(subTab === 'customer' || subTab === 'vendor') && selectedInvoice && (
        <Card
          size="small"
          title={
            <Space>
              <Button size="small" onClick={() => setSelectedId(null)}>← Back to List</Button>
              <span className="font-mono font-bold">{selectedInvoice.invoiceNumber}</span>
              <Tag color={selectedInvoice.status === 'PAID' ? 'green' : selectedInvoice.status === 'POSTED' ? 'blue' : 'default'}>
                {selectedInvoice.status}
              </Tag>
            </Space>
          }
          extra={
            <Space>
              {selectedInvoice.status === 'DRAFT' && (
                <>
                  <Button size="small" type="primary" icon={<CheckOutlined />} loading={busy} onClick={() => handleAction(selectedInvoice.id, 'post')}>
                    Post
                  </Button>
                  <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(selectedInvoice)}>
                    Edit
                  </Button>
                </>
              )}
              {selectedInvoice.status === 'POSTED' && (
                <Button size="small" type="primary" icon={<DollarOutlined />} loading={busy} onClick={() => handleAction(selectedInvoice.id, 'pay')}>
                  Register Payment
                </Button>
              )}
              {selectedInvoice.status !== 'PAID' && selectedInvoice.status !== 'CANCELLED' && (
                <Button size="small" icon={<CloseOutlined />} loading={busy} onClick={() => handleAction(selectedInvoice.id, 'cancel')}>
                  Cancel
                </Button>
              )}
              {(selectedInvoice.status === 'DRAFT' || selectedInvoice.status === 'CANCELLED') && (
                <Popconfirm title="Hapus faktur ini?" onConfirm={() => handleDelete(selectedInvoice.id)}>
                  <Button size="small" danger icon={<DeleteOutlined />}>Delete</Button>
                </Popconfirm>
              )}
            </Space>
          }
        >
          <div className="mb-5 max-w-md">
            <Steps
              size="small"
              current={statusStepIndex(selectedInvoice.status)}
              items={[{ title: 'Draft' }, { title: 'Posted' }, { title: 'Paid' }]}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div>
              <div className="text-slate-400">Partner</div>
              <div className="font-bold text-sm">{selectedInvoice.partnerName}</div>
            </div>
            <div>
              <div className="text-slate-400">Invoice Date / Due Date</div>
              <div className="font-mono">{selectedInvoice.invoiceDate} → {selectedInvoice.dueDate}</div>
            </div>
            <div>
              <div className="text-slate-400">Subtotal / PPN / Grand Total</div>
              <div className="font-mono tabular-nums font-bold text-sm text-indigo-400">
                Rp {formatIDR(selectedInvoice.subtotal)} + Rp {formatIDR(selectedInvoice.taxAmount)} = Rp {formatIDR(selectedInvoice.grandTotal)}
              </div>
            </div>
          </div>
        </Card>
      )}

      {subTab === 'journals' && (
        <div className="space-y-3">
          {journals.map((j) => (
            <Card
              key={j.id}
              size="small"
              title={<span className="font-mono font-bold">{j.journalNumber} ({j.postingDate})</span>}
              extra={<Tag color={j.status === 'POSTED' ? 'green' : 'default'}>{j.status}</Tag>}
            >
              {j.description && <p className="text-xs text-slate-400 mb-2">{j.description}</p>}
              {j.lines.map((l) => {
                const acc = accounts.find((a) => a.id === l.accountId);
                return (
                  <div key={l.id} className="grid grid-cols-12 text-xs py-1 border-t border-slate-700/20">
                    <div className="col-span-6">
                      <span className="font-mono text-indigo-400 mr-2">{acc?.code}</span>
                      {acc?.name}
                    </div>
                    <div className="col-span-3 text-right font-mono tabular-nums">
                      {l.debit > 0 ? `Rp ${formatIDR(l.debit)}` : '-'}
                    </div>
                    <div className="col-span-3 text-right font-mono tabular-nums">
                      {l.credit > 0 ? `Rp ${formatIDR(l.credit)}` : '-'}
                    </div>
                  </div>
                );
              })}
            </Card>
          ))}
        </div>
      )}

      {subTab === 'coa' && (
        <Table
          size="small"
          rowKey="id"
          dataSource={accounts}
          columns={[
            { title: 'Code', dataIndex: 'code', render: (v) => <span className="font-mono font-bold">{v}</span> },
            { title: 'Name', dataIndex: 'name' },
            { title: 'Type', dataIndex: 'accountType', render: (v) => <Tag>{v}</Tag> }
          ]}
        />
      )}

      <Modal
        title={editing ? `Edit ${editing.invoiceNumber}` : `Buat ${invoiceType === 'OUT_INVOICE' ? 'Customer Invoice' : 'Vendor Bill'}`}
        open={modalOpen}
        confirmLoading={busy}
        onCancel={() => setModalOpen(false)}
        onOk={handleSave}
      >
        <Form layout="vertical" className="mt-3">
          <Form.Item label="Partner">
            <Select
              value={partnerId}
              onChange={setPartnerId}
              options={partners.map((p) => ({ value: p.id, label: `${p.code} — ${p.name}` }))}
            />
          </Form.Item>
          <div className="grid grid-cols-2 gap-3">
            <Form.Item label="Invoice Date">
              <Input type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} />
            </Form.Item>
            <Form.Item label="Due Date">
              <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </Form.Item>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Form.Item label="Subtotal (IDR)">
              <InputNumber className="w-full" min={1} value={subtotal} onChange={(v) => setSubtotal(Number(v ?? 0))} />
            </Form.Item>
            <Form.Item label="PPN (%)">
              <InputNumber className="w-full" min={0} max={20} value={taxRate} onChange={(v) => setTaxRate(Number(v ?? 0))} />
            </Form.Item>
          </div>
          <Form.Item label="Source Document (Opsional)">
            <Input value={sourceDocument} onChange={(e) => setSourceDocument(e.target.value)} placeholder="SO/2026/12/0001" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};
