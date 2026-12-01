import React, { useState } from 'react';
import {
  Button,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag
} from 'antd';
import { DeleteOutlined, EditOutlined, HistoryOutlined, PlusOutlined, SwapOutlined } from '@ant-design/icons';
import { apiFetch, formatIDR } from '../api';
import { DebugLevel, StockBalanceRow, StockLedgerRow, Warehouse } from '../types';

interface Props {
  token: string;
  balances: StockBalanceRow[];
  ledgers: StockLedgerRow[];
  warehouses: Warehouse[];
  debugLevel: DebugLevel;
  onRefresh: () => Promise<void>;
  onMessage: (msg: string, isError?: boolean) => void;
}

export const InventoryView: React.FC<Props> = ({
  token,
  balances,
  ledgers,
  warehouses,
  debugLevel,
  onRefresh,
  onMessage
}) => {
  const [tab, setTab] = useState<'balances' | 'ledgers'>('balances');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [adjustTarget, setAdjustTarget] = useState<StockBalanceRow | null>(null);
  const [deltaQty, setDeltaQty] = useState(0);
  const [reason, setReason] = useState('Stock Opname');
  const [busy, setBusy] = useState(false);

  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [itemType, setItemType] = useState('STORABLE');
  const [uom, setUom] = useState('PCS');
  const [standardCost, setStandardCost] = useState(0);
  const [salesPrice, setSalesPrice] = useState(0);

  const openNew = () => {
    setEditingItemId(null);
    setSku('');
    setName('');
    setItemType('STORABLE');
    setUom('PCS');
    setStandardCost(0);
    setSalesPrice(0);
    setModalOpen(true);
  };

  const openEdit = (row: StockBalanceRow) => {
    setEditingItemId(row.itemId);
    setSku(row.sku);
    setName(row.itemName);
    setItemType(row.itemType || 'STORABLE');
    setUom(row.uom);
    setStandardCost(row.standardCost);
    setSalesPrice(row.salesPrice);
    setModalOpen(true);
  };

  const handleSaveItem = async () => {
    setBusy(true);
    try {
      const payload = { sku, name, itemType, uom, standardCost, salesPrice };
      if (editingItemId) {
        await apiFetch(`/api/inventory/items/${editingItemId}`, token, {
          method: 'PUT',
          body: JSON.stringify(payload)
        });
        onMessage(`Produk ${sku} diperbarui.`);
      } else {
        await apiFetch('/api/inventory/items', token, {
          method: 'POST',
          body: JSON.stringify(payload)
        });
        onMessage(`Produk ${sku} ditambahkan.`);
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal menyimpan produk.', true);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteItem = async (itemId: string) => {
    setBusy(true);
    try {
      await apiFetch(`/api/inventory/items/${itemId}`, token, { method: 'DELETE' });
      await onRefresh();
      onMessage('Produk berhasil dihapus.');
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal menghapus produk.', true);
    } finally {
      setBusy(false);
    }
  };

  const handleAdjust = async () => {
    if (!adjustTarget || deltaQty === 0) return;
    setBusy(true);
    try {
      await apiFetch('/api/inventory/adjust', token, {
        method: 'POST',
        body: JSON.stringify({
          warehouseId: adjustTarget.warehouseId || warehouses[0]?.id,
          itemId: adjustTarget.itemId,
          deltaQty,
          unitCost: adjustTarget.averageCost,
          reason
        })
      });
      setAdjustTarget(null);
      setDeltaQty(0);
      await onRefresh();
      onMessage('Penyesuaian stok berhasil disimpan.');
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal menyesuaikan stok.', true);
    } finally {
      setBusy(false);
    }
  };

  const filteredBalances = balances.filter((b) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return b.sku.toLowerCase().includes(q) || b.itemName.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-700/30">
        <Space wrap>
          <Button size="small" type="primary" icon={<PlusOutlined />} onClick={openNew}>
            New Product
          </Button>
          <span className="text-base font-bold">Inventory &amp; Stock Ledger</span>
          {debugLevel !== 'off' && <Tag color="geekblue" className="font-mono text-[10px]">model: inventory.stock_balances</Tag>}
        </Space>

        <Space wrap size="small">
          <Input.Search
            allowClear
            size="small"
            placeholder="Search SKU or name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ width: 200 }}
          />
          <Button size="small" type={tab === 'balances' ? 'primary' : 'default'} onClick={() => setTab('balances')}>
            Stock Balances ({balances.length})
          </Button>
          <Button size="small" icon={<HistoryOutlined />} type={tab === 'ledgers' ? 'primary' : 'default'} onClick={() => setTab('ledgers')}>
            Stock Moves ({ledgers.length})
          </Button>
        </Space>
      </div>

      {tab === 'balances' ? (
        <Table
          size="small"
          rowKey="id"
          dataSource={filteredBalances}
          columns={[
            { title: 'SKU', dataIndex: 'sku', render: (v) => <span className="font-mono font-bold text-indigo-400">{v}</span> },
            { title: 'Product Name', dataIndex: 'itemName' },
            { title: 'Warehouse', dataIndex: 'warehouseName' },
            { title: 'On Hand', dataIndex: 'qtyOnHand', align: 'right', render: (v, r) => <span className="font-mono tabular-nums font-bold text-emerald-400">{v} {r.uom}</span> },
            { title: 'Avg Cost', dataIndex: 'averageCost', align: 'right', render: (v) => <span className="font-mono tabular-nums">Rp {formatIDR(v)}</span> },
            { title: 'Sales Price', dataIndex: 'salesPrice', align: 'right', render: (v) => <span className="font-mono tabular-nums">Rp {formatIDR(v)}</span> },
            { title: 'Value', dataIndex: 'stockValue', align: 'right', render: (v) => <span className="font-mono tabular-nums font-bold">Rp {formatIDR(v)}</span> },
            {
              title: 'Actions',
              align: 'right',
              render: (_, row) => (
                <Space size="small">
                  <Button size="small" icon={<SwapOutlined />} onClick={() => { setAdjustTarget(row); setDeltaQty(1); }}>
                    Adjust
                  </Button>
                  <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(row)} />
                  <Popconfirm title={`Hapus produk ${row.sku}?`} onConfirm={() => handleDeleteItem(row.itemId)}>
                    <Button size="small" danger icon={<DeleteOutlined />} />
                  </Popconfirm>
                </Space>
              )
            }
          ]}
        />
      ) : (
        <Table
          size="small"
          rowKey="id"
          dataSource={ledgers}
          columns={[
            { title: 'Reference', dataIndex: 'referenceNo', render: (v) => <span className="font-mono font-bold">{v}</span> },
            { title: 'Type', dataIndex: 'referenceType', render: (v) => <Tag>{v}</Tag> },
            { title: 'SKU', dataIndex: 'sku', render: (v) => <span className="font-mono text-indigo-400">{v}</span> },
            { title: 'Product', dataIndex: 'itemName' },
            { title: 'In', dataIndex: 'qtyIn', align: 'right', render: (v) => <span className="font-mono text-emerald-400">{v > 0 ? `+${v}` : '-'}</span> },
            { title: 'Out', dataIndex: 'qtyOut', align: 'right', render: (v) => <span className="font-mono text-red-400">{v > 0 ? `-${v}` : '-'}</span> },
            { title: 'Balance', dataIndex: 'balanceQty', align: 'right', render: (v) => <span className="font-mono font-bold">{v}</span> }
          ]}
        />
      )}

      <Modal
        title={editingItemId ? `Edit Produk ${sku}` : 'Produk / SKU Baru'}
        open={modalOpen}
        confirmLoading={busy}
        onCancel={() => setModalOpen(false)}
        onOk={handleSaveItem}
      >
        <Form layout="vertical" className="mt-3">
          <div className="grid grid-cols-2 gap-3">
            <Form.Item label="SKU" required>
              <Input value={sku} onChange={(e) => setSku(e.target.value)} placeholder="SKU-099" />
            </Form.Item>
            <Form.Item label="Satuan (UoM)">
              <Select value={uom} onChange={setUom} options={[{ value: 'PCS' }, { value: 'UNIT' }, { value: 'BOX' }, { value: 'KG' }]} />
            </Form.Item>
          </div>
          <Form.Item label="Nama Produk" required>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </Form.Item>
          <div className="grid grid-cols-2 gap-3">
            <Form.Item label="Standard Cost (IDR)">
              <InputNumber className="w-full" min={0} value={standardCost} onChange={(v) => setStandardCost(Number(v ?? 0))} />
            </Form.Item>
            <Form.Item label="Sales Price (IDR)">
              <InputNumber className="w-full" min={0} value={salesPrice} onChange={(v) => setSalesPrice(Number(v ?? 0))} />
            </Form.Item>
          </div>
        </Form>
      </Modal>

      <Modal
        title={`Penyesuaian Stok: ${adjustTarget?.sku} (${adjustTarget?.itemName})`}
        open={adjustTarget !== null}
        confirmLoading={busy}
        onCancel={() => setAdjustTarget(null)}
        onOk={handleAdjust}
      >
        <Form layout="vertical" className="mt-3">
          <Form.Item label="Perubahan Kuantitas (+ tambah / - kurang)">
            <InputNumber className="w-full" value={deltaQty} onChange={(v) => setDeltaQty(Number(v ?? 0))} />
          </Form.Item>
          <Form.Item label="Alasan">
            <Input value={reason} onChange={(e) => setReason(e.target.value)} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};
