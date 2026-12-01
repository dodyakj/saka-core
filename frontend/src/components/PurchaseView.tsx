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
  CloseOutlined,
  DeleteOutlined,
  EditOutlined,
  InboxOutlined,
  PlusOutlined,
  SplitCellsOutlined
} from '@ant-design/icons';
import { apiFetch, formatIDR } from '../api';
import { DebugLevel, Item, Partner, PurchaseOrderDto, Warehouse } from '../types';

interface Props {
  token: string;
  orders: PurchaseOrderDto[];
  partners: Partner[];
  items: Item[];
  warehouses: Warehouse[];
  debugLevel: DebugLevel;
  onRefresh: () => Promise<void>;
  onMessage: (msg: string, isError?: boolean) => void;
}

const STATUS_COLOR: Record<string, string> = {
  DRAFT: 'default',
  CONFIRMED: 'gold',
  RECEIVED: 'green',
  CANCELLED: 'red'
};

export const PurchaseView: React.FC<Props> = ({
  token,
  orders,
  partners,
  items,
  warehouses,
  debugLevel,
  onRefresh,
  onMessage
}) => {
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PurchaseOrderDto | null>(null);
  const [splitView, setSplitView] = useState(false);
  const [busy, setBusy] = useState(false);

  const suppliers = partners.filter((p) => p.isSupplier);
  const [partnerId, setPartnerId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [orderDate, setOrderDate] = useState(new Date().toISOString().slice(0, 10));
  const [gridLines, setGridLines] = useState<{ itemId: string; qty: number; unitAmount: number }[]>([]);

  const selected = orders.find((o) => o.id === selectedId) ?? null;

  const openNew = () => {
    setEditing(null);
    setPartnerId(suppliers[0]?.id ?? partners[0]?.id ?? '');
    setWarehouseId(warehouses[0]?.id ?? '');
    setOrderDate(new Date().toISOString().slice(0, 10));
    setGridLines([{ itemId: items[0]?.id ?? '', qty: 5, unitAmount: items[0]?.standardCost ?? 0 }]);
    setModalOpen(true);
  };

  const openEdit = (ord: PurchaseOrderDto) => {
    setEditing(ord);
    setPartnerId(ord.partnerId);
    setWarehouseId(ord.warehouseId);
    setOrderDate(ord.orderDate);
    setGridLines(ord.lines.map((l) => ({ itemId: l.itemId, qty: l.qty, unitAmount: l.unitCost })));
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!partnerId || !warehouseId || gridLines.length === 0) return;
    setBusy(true);
    try {
      if (editing) {
        await apiFetch(`/api/purchase/orders/${editing.id}`, token, {
          method: 'PUT',
          body: JSON.stringify({ partnerId, warehouseId, orderDate, lines: gridLines })
        });
        onMessage(`Purchase Order ${editing.orderNumber} diperbarui.`);
      } else {
        const created = await apiFetch<{ id: string }>('/api/purchase/orders', token, {
          method: 'POST',
          body: JSON.stringify({ partnerId, warehouseId, orderDate, lines: gridLines })
        });
        setSelectedId(created.id);
        onMessage('Purchase Order berhasil dibuat.');
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal menyimpan PO.', true);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmPo = async (id: string) => {
    setBusy(true);
    try {
      await apiFetch(`/api/purchase/orders/${id}/confirm`, token, { method: 'POST' });
      await onRefresh();
      onMessage('PO dikonfirmasi & Goods Receipt dibuat.');
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal konfirmasi PO.', true);
    } finally {
      setBusy(false);
    }
  };

  const handlePostReceipt = async (receiptId: string) => {
    setBusy(true);
    try {
      const res = await apiFetch<{ message: string; journalNumber: string }>(
        `/api/purchase/receipts/${receiptId}/post`,
        token,
        { method: 'POST' }
      );
      await onRefresh();
      onMessage(`${res.message} (${res.journalNumber})`);
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal posting penerimaan barang.', true);
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async (id: string) => {
    setBusy(true);
    try {
      await apiFetch(`/api/purchase/orders/${id}/cancel`, token, { method: 'POST' });
      await onRefresh();
      onMessage('Purchase Order dibatalkan.');
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal membatalkan PO.', true);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBusy(true);
    try {
      await apiFetch(`/api/purchase/orders/${id}`, token, { method: 'DELETE' });
      if (selectedId === id) setSelectedId(null);
      await onRefresh();
      onMessage('Purchase Order berhasil dihapus.');
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal menghapus PO.', true);
    } finally {
      setBusy(false);
    }
  };

  const listData = orders.filter((o) => {
    if (search.trim()) {
      const q = search.toLowerCase();
      return o.orderNumber.toLowerCase().includes(q) || o.partnerName.toLowerCase().includes(q);
    }
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-700/30">
        <Space wrap>
          <Button size="small" type="primary" icon={<PlusOutlined />} onClick={openNew}>
            New RFQ / PO
          </Button>
          <span className="text-base font-bold">Requests for Quotation &amp; Purchase Orders</span>
          {debugLevel !== 'off' && <Tag color="geekblue" className="font-mono text-[10px]">model: commercial.purchase_orders</Tag>}
        </Space>

        <Space wrap size="small">
          {selected && (
            <Button
              size="small"
              type={splitView ? 'primary' : 'default'}
              icon={<SplitCellsOutlined />}
              onClick={() => setSplitView((v) => !v)}
            >
              {splitView ? 'Close Split-View' : 'Smart Split-View'}
            </Button>
          )}
          <Input.Search
            allowClear
            size="small"
            placeholder="Search PO or vendor..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ width: 220 }}
          />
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
            { title: 'Vendor', dataIndex: 'partnerName' },
            { title: 'Total', dataIndex: 'grandTotal', align: 'right', render: (v) => <span className="font-mono tabular-nums font-bold">Rp {formatIDR(v)}</span> },
            { title: 'Status', dataIndex: 'status', render: (v) => <Tag color={STATUS_COLOR[v] ?? 'default'}>{v}</Tag> },
            {
              title: 'Actions',
              align: 'right',
              render: (_, row) => (
                <Space size="small" onClick={(e) => e.stopPropagation()}>
                  {row.status === 'DRAFT' && (
                    <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(row)} />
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
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {splitView && (
            <div className="lg:col-span-5">
              <Card size="small" title="Smart Split-View: Scan Vendor Quote / Bill">
                <div className="bg-white text-slate-900 rounded-lg p-5 font-mono text-xs space-y-3">
                  <div className="flex justify-between border-b pb-2">
                    <div>
                      <div className="font-bold text-sm">{selected.partnerName}</div>
                      <div className="text-slate-500">Vendor Proforma</div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold">{selected.orderNumber}</div>
                      <div>{selected.orderDate}</div>
                    </div>
                  </div>
                  {selected.lines.map((l) => (
                    <div key={l.id} className="flex justify-between">
                      <span>{l.sku} ({l.qty} {l.uom})</span>
                      <span>Rp {formatIDR(l.subtotal)}</span>
                    </div>
                  ))}
                  <div className="border-t pt-2 flex justify-between font-bold">
                    <span>GRAND TOTAL (incl. 11% PPN)</span>
                    <span>Rp {formatIDR(selected.grandTotal)}</span>
                  </div>
                </div>
              </Card>
            </div>
          )}

          <div className={splitView ? 'lg:col-span-7' : 'lg:col-span-12'}>
            <Card
              size="small"
              title={
                <Space>
                  <Button size="small" onClick={() => { setSelectedId(null); setSplitView(false); }}>← Back to List</Button>
                  <span className="font-mono font-bold">{selected.orderNumber}</span>
                  <Tag color={STATUS_COLOR[selected.status] ?? 'default'}>{selected.status}</Tag>
                </Space>
              }
              extra={
                <Space wrap>
                  {selected.status === 'DRAFT' && (
                    <>
                      <Button size="small" type="primary" icon={<CheckOutlined />} loading={busy} onClick={() => handleConfirmPo(selected.id)}>
                        Confirm Order
                      </Button>
                      <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(selected)}>
                        Edit
                      </Button>
                    </>
                  )}
                  {selected.goodsReceipt && selected.goodsReceipt.status === 'DRAFT' && (
                    <Button size="small" type="primary" icon={<InboxOutlined />} loading={busy} onClick={() => handlePostReceipt(selected.goodsReceipt!.id)}>
                      Receive Products ({selected.goodsReceipt.number})
                    </Button>
                  )}
                  {selected.status !== 'RECEIVED' && selected.status !== 'CANCELLED' && (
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
                  current={selected.status === 'DRAFT' ? 0 : selected.status === 'CONFIRMED' ? 1 : 2}
                  items={[{ title: 'RFQ (Draft)' }, { title: 'Purchase Order' }, { title: 'Received' }]}
                />
              </div>

              <Table
                size="small"
                pagination={false}
                rowKey="id"
                dataSource={selected.lines}
                columns={[
                  { title: 'SKU', dataIndex: 'sku', render: (v) => <span className="font-mono font-bold text-indigo-400">{v}</span> },
                  { title: 'Product', dataIndex: 'itemName' },
                  { title: 'Qty', dataIndex: 'qty', align: 'right', render: (v, r) => <span className="font-mono tabular-nums">{v} {r.uom}</span> },
                  { title: 'Unit Cost', dataIndex: 'unitCost', align: 'right', render: (v) => <span className="font-mono tabular-nums">Rp {formatIDR(v)}</span> },
                  { title: 'Subtotal', dataIndex: 'subtotal', align: 'right', render: (v) => <span className="font-mono tabular-nums font-bold">Rp {formatIDR(v)}</span> }
                ]}
              />

              <div className="mt-4 flex justify-end">
                <Card size="small" className="w-72 font-mono tabular-nums text-xs">
                  <div className="flex justify-between"><span>Subtotal:</span><span>Rp {formatIDR(selected.subtotal)}</span></div>
                  <div className="flex justify-between"><span>PPN Masukan (11%):</span><span>Rp {formatIDR(selected.taxAmount)}</span></div>
                  <div className="flex justify-between font-bold text-sm pt-2 mt-2 border-t border-slate-700/30">
                    <span>Total:</span><span className="text-indigo-400">Rp {formatIDR(selected.grandTotal)}</span>
                  </div>
                </Card>
              </div>
            </Card>
          </div>
        </div>
      )}

      <Modal
        title={editing ? `Edit ${editing.orderNumber}` : 'Create RFQ / Purchase Order'}
        width={760}
        open={modalOpen}
        confirmLoading={busy}
        onCancel={() => setModalOpen(false)}
        onOk={handleSave}
      >
        <Form layout="vertical" className="mt-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <Form.Item label="Vendor">
              <Select
                value={partnerId}
                onChange={setPartnerId}
                options={suppliers.map((s) => ({ value: s.id, label: `${s.code} — ${s.name}` }))}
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
              <span>Products</span>
              <Button
                size="small"
                icon={<PlusOutlined />}
                onClick={() => setGridLines((prev) => [...prev, { itemId: items[0]?.id ?? '', qty: 5, unitAmount: items[0]?.standardCost ?? 0 }])}
              >
                Add Line
              </Button>
            </div>
            {gridLines.map((line, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <div className="col-span-5">
                  <Select
                    className="w-full"
                    value={line.itemId}
                    onChange={(val) => {
                      const item = items.find((i) => i.id === val);
                      setGridLines((prev) => prev.map((r, i) => (i === idx ? { ...r, itemId: val, unitAmount: item?.standardCost ?? 0 } : r)));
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
