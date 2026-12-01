import React, { useEffect, useState } from 'react';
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
  Tabs,
  Tag
} from 'antd';
import {
  CheckOutlined,
  CloseOutlined,
  DeleteOutlined,
  EditOutlined,
  FileTextOutlined,
  PlusOutlined,
  TruckOutlined
} from '@ant-design/icons';
import { apiFetch, formatIDR } from '../api';
import { DebugLevel, Item, Partner, SalesOrderDto, Warehouse } from '../types';

export type SalesSubTab = 'orders' | 'to-invoice';

interface Props {
  token: string;
  subTab: SalesSubTab;
  onChangeSubTab: (t: SalesSubTab) => void;
  orders: SalesOrderDto[];
  partners: Partner[];
  items: Item[];
  warehouses: Warehouse[];
  debugLevel: DebugLevel;
  onRefresh: () => Promise<void>;
  onOpenInvoiceInInvoicing?: () => void;
  onMessage: (msg: string, isError?: boolean) => void;
}

const STATUS_COLOR: Record<string, string> = {
  DRAFT: 'default',
  CONFIRMED: 'gold',
  DELIVERED: 'green',
  CANCELLED: 'red'
};

export const SalesView: React.FC<Props> = ({
  token,
  subTab,
  onChangeSubTab,
  orders,
  partners,
  items,
  warehouses,
  debugLevel,
  onRefresh,
  onOpenInvoiceInInvoicing,
  onMessage
}) => {
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SalesOrderDto | null>(null);
  const [busy, setBusy] = useState(false);

  const customers = partners.filter((p) => p.isCustomer);
  const [partnerId, setPartnerId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [orderDate, setOrderDate] = useState(new Date().toISOString().slice(0, 10));
  const [gridLines, setGridLines] = useState<{ itemId: string; qty: number; unitAmount: number }[]>([]);

  const selected = orders.find((o) => o.id === selectedId) ?? null;

  useEffect(() => {
    if (!modalOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        addLine();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleSave();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  });

  const openNew = () => {
    setEditing(null);
    setPartnerId(customers[0]?.id ?? partners[0]?.id ?? '');
    setWarehouseId(warehouses[0]?.id ?? '');
    setOrderDate(new Date().toISOString().slice(0, 10));
    setGridLines([{ itemId: items[0]?.id ?? '', qty: 1, unitAmount: items[0]?.salesPrice ?? 0 }]);
    setModalOpen(true);
  };

  const openEdit = (ord: SalesOrderDto) => {
    setEditing(ord);
    setPartnerId(ord.partnerId);
    setWarehouseId(ord.warehouseId);
    setOrderDate(ord.orderDate);
    setGridLines(
      ord.lines.map((l) => ({ itemId: l.itemId, qty: l.qty, unitAmount: l.unitPrice }))
    );
    setModalOpen(true);
  };

  const addLine = () => {
    setGridLines((prev) => [
      ...prev,
      { itemId: items[0]?.id ?? '', qty: 1, unitAmount: items[0]?.salesPrice ?? 0 }
    ]);
  };

  const handleSave = async () => {
    if (!partnerId || !warehouseId || gridLines.length === 0) {
      onMessage('Pilih pelanggan, gudang, dan minimal 1 baris item.', true);
      return;
    }
    setBusy(true);
    try {
      if (editing) {
        await apiFetch(`/api/sales/orders/${editing.id}`, token, {
          method: 'PUT',
          body: JSON.stringify({ partnerId, warehouseId, orderDate, lines: gridLines })
        });
        onMessage(`Sales Order ${editing.orderNumber} diperbarui.`);
      } else {
        const created = await apiFetch<{ id: string }>('/api/sales/orders', token, {
          method: 'POST',
          body: JSON.stringify({ partnerId, warehouseId, orderDate, lines: gridLines })
        });
        setSelectedId(created.id);
        onMessage('Sales Order baru berhasil dibuat.');
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal menyimpan Sales Order.', true);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = async (id: string) => {
    setBusy(true);
    try {
      await apiFetch(`/api/sales/orders/${id}/confirm`, token, { method: 'POST' });
      await onRefresh();
      onMessage('Sales Order dikonfirmasi & Surat Jalan dibuat.');
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal konfirmasi SO.', true);
    } finally {
      setBusy(false);
    }
  };

  const handlePostDelivery = async (deliveryId: string) => {
    setBusy(true);
    try {
      const res = await apiFetch<{ message: string; journalNumber: string }>(
        `/api/sales/deliveries/${deliveryId}/post`,
        token,
        { method: 'POST' }
      );
      await onRefresh();
      onMessage(`${res.message} (${res.journalNumber})`);
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal posting surat jalan.', true);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateInvoice = async (orderId: string) => {
    setBusy(true);
    try {
      await apiFetch(`/api/sales/orders/${orderId}/create-invoice`, token, { method: 'POST' });
      await onRefresh();
      onMessage('Customer Invoice berhasil diterbitkan dari Sales Order.');
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal menerbitkan faktur.', true);
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async (id: string) => {
    setBusy(true);
    try {
      await apiFetch(`/api/sales/orders/${id}/cancel`, token, { method: 'POST' });
      await onRefresh();
      onMessage('Sales Order dibatalkan.');
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal membatalkan SO.', true);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBusy(true);
    try {
      await apiFetch(`/api/sales/orders/${id}`, token, { method: 'DELETE' });
      if (selectedId === id) setSelectedId(null);
      await onRefresh();
      onMessage('Sales Order berhasil dihapus.');
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal menghapus SO.', true);
    } finally {
      setBusy(false);
    }
  };

  const listData = orders.filter((o) => {
    if (subTab === 'to-invoice' && o.invoiceStatus !== 'TO_INVOICE') return false;
    if (subTab === 'to-invoice' && (o.status === 'DRAFT' || o.status === 'CANCELLED')) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return o.orderNumber.toLowerCase().includes(q) || o.partnerName.toLowerCase().includes(q);
    }
    return true;
  });

  const statusIndex = (st: string) => (st === 'DRAFT' ? 0 : st === 'CONFIRMED' ? 1 : st === 'DELIVERED' ? 2 : 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-700/30">
        <Space wrap>
          <Button size="small" type="primary" icon={<PlusOutlined />} onClick={openNew}>
            New
          </Button>
          <span className="text-base font-bold">
            {subTab === 'to-invoice' ? 'Orders to Invoice (Sales)' : 'Quotations & Sales Orders'}
          </span>
          {debugLevel !== 'off' && <Tag color="geekblue" className="font-mono text-[10px]">model: commercial.sales_orders</Tag>}
        </Space>

        <Space wrap size="small">
          <Input.Search
            allowClear
            size="small"
            placeholder="Search SO or customer..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ width: 220 }}
          />
          <Button
            size="small"
            type={subTab === 'orders' ? 'primary' : 'default'}
            onClick={() => { setSelectedId(null); onChangeSubTab('orders'); }}
          >
            All Orders ({orders.length})
          </Button>
          <Button
            size="small"
            type={subTab === 'to-invoice' ? 'primary' : 'default'}
            onClick={() => { setSelectedId(null); onChangeSubTab('to-invoice'); }}
          >
            To Invoice ({orders.filter((o) => o.invoiceStatus === 'TO_INVOICE' && (o.status === 'CONFIRMED' || o.status === 'DELIVERED')).length})
          </Button>
        </Space>
      </div>

      {!selected ? (
        <Table
          size="small"
          rowKey="id"
          dataSource={listData}
          onRow={(record) => ({ onClick: () => setSelectedId(record.id), className: 'cursor-pointer' })}
          columns={[
            { title: 'Number', dataIndex: 'orderNumber', render: (v) => <span className="font-mono font-bold text-indigo-400">{v}</span> },
            { title: 'Order Date', dataIndex: 'orderDate', render: (v) => <span className="font-mono">{v}</span> },
            { title: 'Customer', dataIndex: 'partnerName' },
            { title: 'Total', dataIndex: 'grandTotal', align: 'right', render: (v) => <span className="font-mono tabular-nums font-bold">Rp {formatIDR(v)}</span> },
            { title: 'Status', dataIndex: 'status', render: (v) => <Tag color={STATUS_COLOR[v] ?? 'default'}>{v}</Tag> },
            {
              title: 'Invoice Status',
              dataIndex: 'invoiceStatus',
              render: (v, row) =>
                row.linkedInvoice ? (
                  <Tag color="green">{row.linkedInvoice.invoiceNumber}</Tag>
                ) : (
                  <Tag color={v === 'TO_INVOICE' && row.status !== 'DRAFT' ? 'orange' : 'default'}>
                    {row.status === 'DRAFT' ? 'Quotation' : v}
                  </Tag>
                )
            },
            {
              title: 'Actions',
              align: 'right',
              render: (_, row) => (
                <Space size="small" onClick={(e) => e.stopPropagation()}>
                  {row.status === 'DRAFT' && (
                    <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(row)} />
                  )}
                  {(row.status === 'CONFIRMED' || row.status === 'DELIVERED') && !row.linkedInvoice && (
                    <Button size="small" type="primary" onClick={() => handleCreateInvoice(row.id)}>
                      Create Invoice
                    </Button>
                  )}
                  {(row.status === 'DRAFT' || row.status === 'CANCELLED') && (
                    <Popconfirm title={`Hapus ${row.orderNumber}?`} onConfirm={() => handleDelete(row.id)}>
                      <Button size="small" danger icon={<DeleteOutlined />} />
                    </Popconfirm>
                  )}
                </Space>
              )
            }
          ]}
        />
      ) : (
        <Card
          size="small"
          title={
            <Space>
              <Button size="small" onClick={() => setSelectedId(null)}>← Back to List</Button>
              <span className="font-mono font-bold">{selected.orderNumber}</span>
              <Tag color={STATUS_COLOR[selected.status] ?? 'default'}>{selected.status}</Tag>
            </Space>
          }
          extra={
            <Space wrap>
              {selected.status === 'DRAFT' && (
                <>
                  <Button size="small" type="primary" icon={<CheckOutlined />} loading={busy} onClick={() => handleConfirm(selected.id)}>
                    Confirm
                  </Button>
                  <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(selected)}>
                    Edit
                  </Button>
                </>
              )}
              {selected.deliveryOrder && selected.deliveryOrder.status === 'DRAFT' && (
                <Button size="small" type="primary" icon={<TruckOutlined />} loading={busy} onClick={() => handlePostDelivery(selected.deliveryOrder!.id)}>
                  Post Surat Jalan &amp; Auto-Jurnal
                </Button>
              )}
              {(selected.status === 'CONFIRMED' || selected.status === 'DELIVERED') && !selected.linkedInvoice && (
                <Button size="small" icon={<FileTextOutlined />} loading={busy} onClick={() => handleCreateInvoice(selected.id)}>
                  Create Invoice
                </Button>
              )}
              {selected.linkedInvoice && onOpenInvoiceInInvoicing && (
                <Button size="small" onClick={onOpenInvoiceInInvoicing}>
                  View Invoice ({selected.linkedInvoice.invoiceNumber})
                </Button>
              )}
              {selected.status !== 'DELIVERED' && selected.status !== 'CANCELLED' && (
                <Button size="small" icon={<CloseOutlined />} loading={busy} onClick={() => handleCancel(selected.id)}>
                  Cancel
                </Button>
              )}
              {(selected.status === 'DRAFT' || selected.status === 'CANCELLED') && (
                <Popconfirm title={`Hapus ${selected.orderNumber}?`} onConfirm={() => handleDelete(selected.id)}>
                  <Button size="small" danger icon={<DeleteOutlined />}>Delete</Button>
                </Popconfirm>
              )}
            </Space>
          }
        >
          <div className="mb-5 max-w-lg">
            <Steps
              size="small"
              current={statusIndex(selected.status)}
              items={[{ title: 'Quotation (Draft)' }, { title: 'Sales Order (Confirmed)' }, { title: 'Delivered' }]}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs mb-4">
            <div>
              <div className="text-slate-400">Customer</div>
              <div className="font-bold text-sm">{selected.partnerName}</div>
            </div>
            <div>
              <div className="text-slate-400">Order Date</div>
              <div className="font-mono">{selected.orderDate}</div>
            </div>
            <div>
              <div className="text-slate-400">Delivery Order</div>
              <div className="font-mono">{selected.deliveryOrder ? `${selected.deliveryOrder.number} (${selected.deliveryOrder.status})` : '-'}</div>
            </div>
          </div>

          <Tabs
            items={[
              {
                key: 'lines',
                label: 'Order Lines',
                children: (
                  <>
                    <Table
                      size="small"
                      pagination={false}
                      rowKey="id"
                      dataSource={selected.lines}
                      columns={[
                        { title: 'SKU', dataIndex: 'sku', render: (v) => <span className="font-mono font-bold text-indigo-400">{v}</span> },
                        { title: 'Product', dataIndex: 'itemName' },
                        { title: 'Qty', dataIndex: 'qty', align: 'right', render: (v, r) => <span className="font-mono tabular-nums">{v} {r.uom}</span> },
                        { title: 'Unit Price', dataIndex: 'unitPrice', align: 'right', render: (v) => <span className="font-mono tabular-nums">Rp {formatIDR(v)}</span> },
                        { title: 'Subtotal', dataIndex: 'subtotal', align: 'right', render: (v) => <span className="font-mono tabular-nums font-bold">Rp {formatIDR(v)}</span> }
                      ]}
                    />
                    <div className="mt-4 flex justify-end">
                      <Card size="small" className="w-72 font-mono tabular-nums text-xs">
                        <div className="flex justify-between"><span>Untaxed Amount:</span><span>Rp {formatIDR(selected.subtotal)}</span></div>
                        <div className="flex justify-between"><span>PPN (11%):</span><span>Rp {formatIDR(selected.taxAmount)}</span></div>
                        <div className="flex justify-between font-bold text-sm pt-2 mt-2 border-t border-slate-700/30">
                          <span>Total:</span><span className="text-indigo-400">Rp {formatIDR(selected.grandTotal)}</span>
                        </div>
                      </Card>
                    </div>
                  </>
                )
              },
              {
                key: 'info',
                label: 'Other Info',
                children: (
                  <div className="text-xs font-mono space-y-1">
                    <div>Order ID: {selected.id}</div>
                    <div>Invoice Status: {selected.invoiceStatus}</div>
                  </div>
                )
              }
            ]}
          />
        </Card>
      )}

      <Modal
        title={editing ? `Edit ${editing.orderNumber}` : 'Create Quotation / Sales Order'}
        width={760}
        open={modalOpen}
        confirmLoading={busy}
        onCancel={() => setModalOpen(false)}
        onOk={handleSave}
        okText="Save (Ctrl+S)"
      >
        <Form layout="vertical" className="mt-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <Form.Item label="Customer">
              <Select
                value={partnerId}
                onChange={setPartnerId}
                options={customers.map((c) => ({ value: c.id, label: `${c.code} — ${c.name}` }))}
              />
            </Form.Item>
            <Form.Item label="Warehouse">
              <Select
                value={warehouseId}
                onChange={setWarehouseId}
                options={warehouses.map((w) => ({ value: w.id, label: `${w.code} — ${w.name}` }))}
              />
            </Form.Item>
            <Form.Item label="Order Date">
              <Input type="date" value={orderDate} onChange={(e) => setOrderDate(e.target.value)} />
            </Form.Item>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span>Order Lines (Alt+N tambah baris)</span>
              <Button size="small" icon={<PlusOutlined />} onClick={addLine}>Add Line</Button>
            </div>
            {gridLines.map((line, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <div className="col-span-5">
                  <Select
                    className="w-full"
                    value={line.itemId}
                    onChange={(val) => {
                      const item = items.find((i) => i.id === val);
                      setGridLines((prev) => prev.map((r, i) => (i === idx ? { ...r, itemId: val, unitAmount: item?.salesPrice ?? 0 } : r)));
                    }}
                    options={items.map((it) => ({ value: it.id, label: `${it.sku} — ${it.name}` }))}
                  />
                </div>
                <div className="col-span-2">
                  <InputNumber
                    className="w-full"
                    min={1}
                    value={line.qty}
                    onChange={(v) => setGridLines((prev) => prev.map((r, i) => (i === idx ? { ...r, qty: Number(v ?? 1) } : r)))}
                  />
                </div>
                <div className="col-span-4">
                  <InputNumber
                    className="w-full"
                    min={0}
                    value={line.unitAmount}
                    onChange={(v) => setGridLines((prev) => prev.map((r, i) => (i === idx ? { ...r, unitAmount: Number(v ?? 0) } : r)))}
                  />
                </div>
                <div className="col-span-1 text-right">
                  {gridLines.length > 1 && (
                    <Button size="small" danger icon={<DeleteOutlined />} onClick={() => setGridLines((prev) => prev.filter((_, i) => i !== idx))} />
                  )}
                </div>
              </div>
            ))}
          </div>
        </Form>
      </Modal>
    </div>
  );
};
