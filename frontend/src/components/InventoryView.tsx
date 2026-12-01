import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  Table,
  Tag
} from 'antd';
import { DeleteOutlined, HistoryOutlined, PlusOutlined, SwapOutlined } from '@ant-design/icons';
import { apiFetch, formatIDR } from '../api';
import { DebugLevel, StockBalanceRow, StockLedgerRow, Warehouse } from '../types';
import {
  AutosaveStatus,
  OdooAutosaveControls,
  OdooDebugWrap,
  OdooFieldLabel
} from './OdooFormKit';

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
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [isCreatingNew, setIsCreatingNew] = useState(false);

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

  const [saveStatus, setSaveStatus] = useState<AutosaveStatus>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [dirtyVersion, setDirtyVersion] = useState(0);

  const autosaveTimerRef = useRef<number | null>(null);
  const loadedFormKeyRef = useRef<string | null>(null);
  const lastPersistedSnapshotRef = useRef<string>('');

  const selectedBalance = useMemo(
    () => balances.find((b) => b.itemId === selectedItemId) ?? null,
    [balances, selectedItemId]
  );
  const inFormView = tab === 'balances' && (isCreatingNew || selectedBalance !== null);

  useEffect(() => {
    if (isCreatingNew) return;
    if (!selectedBalance) {
      loadedFormKeyRef.current = null;
      return;
    }

    if (loadedFormKeyRef.current !== selectedBalance.itemId || dirtyVersion === 0) {
      setSku(selectedBalance.sku);
      setName(selectedBalance.itemName);
      setItemType(selectedBalance.itemType || 'STORABLE');
      setUom(selectedBalance.uom);
      setStandardCost(selectedBalance.standardCost);
      setSalesPrice(selectedBalance.salesPrice);
      loadedFormKeyRef.current = selectedBalance.itemId;
      lastPersistedSnapshotRef.current = JSON.stringify({
        sku: selectedBalance.sku,
        name: selectedBalance.itemName,
        itemType: selectedBalance.itemType || 'STORABLE',
        uom: selectedBalance.uom,
        standardCost: selectedBalance.standardCost,
        salesPrice: selectedBalance.salesPrice
      });
      if (dirtyVersion === 0 && saveStatus !== 'saved') {
        setSaveStatus('idle');
      }
    }
  }, [selectedBalance, isCreatingNew, dirtyVersion, saveStatus]);

  const clearPendingTimer = () => {
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
  };

  const flushSave = useCallback(
    async (silent = true) => {
      clearPendingTimer();
      if (!sku.trim() || !name.trim()) {
        if (!silent) onMessage('SKU dan Nama Produk wajib diisi.', true);
        return;
      }

      const payloadObj = {
        sku: sku.trim(),
        name: name.trim(),
        itemType,
        uom,
        standardCost,
        salesPrice
      };
      const snapshot = JSON.stringify(payloadObj);
      if (!isCreatingNew && selectedBalance && snapshot === lastPersistedSnapshotRef.current) {
        setDirtyVersion(0);
        setSaveStatus('saved');
        return;
      }

      setSaveStatus('saving');
      try {
        if (isCreatingNew) {
          const created = await apiFetch<{ id: string }>('/api/inventory/items', token, {
            method: 'POST',
            body: JSON.stringify(payloadObj)
          });
          lastPersistedSnapshotRef.current = snapshot;
          loadedFormKeyRef.current = created.id;
          setSelectedItemId(created.id);
          setIsCreatingNew(false);
          if (!silent) onMessage(`Produk ${sku} ditambahkan.`);
        } else if (selectedBalance) {
          await apiFetch(`/api/inventory/items/${selectedBalance.itemId}`, token, {
            method: 'PUT',
            body: JSON.stringify(payloadObj)
          });
          lastPersistedSnapshotRef.current = snapshot;
          if (!silent) onMessage(`Produk ${sku} diperbarui.`);
        }
        setDirtyVersion(0);
        setSaveStatus('saved');
        setLastSavedAt(new Date().toLocaleTimeString('id-ID', { hour12: false }));
        await onRefresh();
      } catch (err) {
        setSaveStatus('error');
        onMessage(err instanceof Error ? err.message : 'Gagal menyimpan produk.', true);
      }
    },
    [sku, name, itemType, uom, standardCost, salesPrice, isCreatingNew, selectedBalance, token, onRefresh, onMessage]
  );

  useEffect(() => {
    if (!inFormView || dirtyVersion === 0) return;
    if (!sku.trim() || !name.trim()) return;
    clearPendingTimer();
    autosaveTimerRef.current = window.setTimeout(() => {
      void flushSave(true);
    }, 650);
    return () => clearPendingTimer();
  }, [dirtyVersion, inFormView, sku, name, flushSave]);

  const markDirty = () => {
    setSaveStatus('dirty');
    setDirtyVersion((v) => v + 1);
  };

  useEffect(() => {
    if (!inFormView) return;
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void flushSave(false);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [inFormView, flushSave]);

  const openNewInline = () => {
    clearPendingTimer();
    setTab('balances');
    setSelectedItemId(null);
    setIsCreatingNew(true);
    loadedFormKeyRef.current = 'new';
    lastPersistedSnapshotRef.current = '';
    setSku('');
    setName('');
    setItemType('STORABLE');
    setUom('PCS');
    setStandardCost(0);
    setSalesPrice(0);
    setDirtyVersion(0);
    setSaveStatus('idle');
    setLastSavedAt(null);
  };

  const handleBackToList = async () => {
    if (dirtyVersion > 0 && sku.trim() && name.trim()) {
      await flushSave(true);
    }
    clearPendingTimer();
    setSelectedItemId(null);
    setIsCreatingNew(false);
    setDirtyVersion(0);
    setSaveStatus('idle');
  };

  const handleDiscard = () => {
    clearPendingTimer();
    if (isCreatingNew) {
      setIsCreatingNew(false);
      setSelectedItemId(null);
      setDirtyVersion(0);
      setSaveStatus('idle');
      return;
    }
    if (selectedBalance) {
      setSku(selectedBalance.sku);
      setName(selectedBalance.itemName);
      setItemType(selectedBalance.itemType || 'STORABLE');
      setUom(selectedBalance.uom);
      setStandardCost(selectedBalance.standardCost);
      setSalesPrice(selectedBalance.salesPrice);
      setDirtyVersion(0);
      setSaveStatus('idle');
    }
  };

  const handleDeleteItem = async (itemId: string) => {
    clearPendingTimer();
    setBusy(true);
    try {
      await apiFetch(`/api/inventory/items/${itemId}`, token, { method: 'DELETE' });
      if (selectedItemId === itemId) {
        setSelectedItemId(null);
        setIsCreatingNew(false);
      }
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
          <Button size="small" type="primary" icon={<PlusOutlined />} onClick={openNewInline}>
            New Product
          </Button>
          <span className="text-base font-bold">Inventory &amp; Stock Ledger</span>
          {debugLevel !== 'off' && <Tag color="geekblue" className="font-mono text-[10px]">model: product.template (inventory.items)</Tag>}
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
          <Button size="small" icon={<HistoryOutlined />} type={tab === 'ledgers' ? 'primary' : 'default'} onClick={() => { void handleBackToList(); setTab('ledgers'); }}>
            Stock Moves ({ledgers.length})
          </Button>
        </Space>
      </div>

      {tab === 'balances' && !inFormView && (
        <Table
          size="small"
          rowKey="id"
          dataSource={filteredBalances}
          onRow={(record) => ({
            onClick: () => {
              setIsCreatingNew(false);
              setDirtyVersion(0);
              setSaveStatus('idle');
              setSelectedItemId(record.itemId);
            },
            className: 'cursor-pointer'
          })}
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
                <Space size="small" onClick={(e) => e.stopPropagation()}>
                  <Button size="small" icon={<SwapOutlined />} onClick={() => { setAdjustTarget(row); setDeltaQty(1); }}>
                    Adjust
                  </Button>
                  <Popconfirm title={`Hapus produk ${row.sku}?`} onConfirm={() => void handleDeleteItem(row.itemId)}>
                    <Button size="small" danger icon={<DeleteOutlined />} />
                  </Popconfirm>
                </Space>
              )
            }
          ]}
        />
      )}

      {tab === 'balances' && inFormView && (
        <Card
          size="small"
          title={
            <Space wrap>
              <Button size="small" onClick={() => void handleBackToList()}>← Back to List</Button>
              <OdooDebugWrap
                model="product.template"
                field="default_code"
                type="char"
                dbTable="inventory.items"
                dbColumn="sku"
                debugLevel={debugLevel}
              >
                <span className="font-mono font-bold">{selectedBalance ? `${selectedBalance.sku} — ${selectedBalance.itemName}` : 'New Product'}</span>
              </OdooDebugWrap>
              <OdooAutosaveControls
                status={saveStatus}
                lastSavedAt={lastSavedAt}
                isNewDraft={isCreatingNew}
                onSaveNow={() => void flushSave(false)}
                onDiscard={handleDiscard}
              />
            </Space>
          }
          extra={
            selectedBalance && (
              <Space>
                <Button size="small" icon={<SwapOutlined />} onClick={() => { setAdjustTarget(selectedBalance); setDeltaQty(1); }}>
                  Update Qty ({selectedBalance.qtyOnHand} {selectedBalance.uom})
                </Button>
                <Popconfirm title={`Hapus produk ${selectedBalance.sku}?`} onConfirm={() => void handleDeleteItem(selectedBalance.itemId)}>
                  <Button size="small" danger icon={<DeleteOutlined />}>Delete</Button>
                </Popconfirm>
              </Space>
            )
          }
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1">
              <OdooFieldLabel
                label="SKU / Internal Reference"
                model="product.template"
                field="default_code"
                type="char"
                dbTable="inventory.items"
                dbColumn="sku"
                required
                debugLevel={debugLevel}
              />
              <Input
                value={sku}
                placeholder="SKU-099"
                onChange={(e) => { setSku(e.target.value); markDirty(); }}
              />
            </div>

            <div className="space-y-1 md:col-span-2">
              <OdooFieldLabel
                label="Product Name"
                model="product.template"
                field="name"
                type="char"
                dbTable="inventory.items"
                dbColumn="name"
                required
                debugLevel={debugLevel}
              />
              <Input
                value={name}
                onChange={(e) => { setName(e.target.value); markDirty(); }}
              />
            </div>

            <div className="space-y-1">
              <OdooFieldLabel
                label="Unit of Measure (UoM)"
                model="product.template"
                field="uom_id"
                type="selection"
                dbTable="inventory.items"
                dbColumn="uom"
                debugLevel={debugLevel}
              />
              <Select
                className="w-full"
                value={uom}
                onChange={(v) => { setUom(v); markDirty(); }}
                options={[{ value: 'PCS' }, { value: 'UNIT' }, { value: 'BOX' }, { value: 'KG' }]}
              />
            </div>

            <div className="space-y-1">
              <OdooFieldLabel
                label="Cost (IDR)"
                model="product.template"
                field="standard_price"
                type="monetary"
                dbTable="inventory.items"
                dbColumn="standard_cost"
                debugLevel={debugLevel}
              />
              <InputNumber
                className="w-full font-mono"
                min={0}
                value={standardCost}
                formatter={(val) => `${val ?? ''}`.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}
                parser={(val) => Number((val ?? '').replace(/\./g, '').replace(/[^\d-]/g, '') || 0)}
                onChange={(v) => { setStandardCost(Number(v ?? 0)); markDirty(); }}
              />
            </div>

            <div className="space-y-1">
              <OdooFieldLabel
                label="Sales Price (IDR)"
                model="product.template"
                field="list_price"
                type="monetary"
                dbTable="inventory.items"
                dbColumn="sales_price"
                debugLevel={debugLevel}
              />
              <InputNumber
                className="w-full font-mono"
                min={0}
                value={salesPrice}
                formatter={(val) => `${val ?? ''}`.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}
                parser={(val) => Number((val ?? '').replace(/\./g, '').replace(/[^\d-]/g, '') || 0)}
                onChange={(v) => { setSalesPrice(Number(v ?? 0)); markDirty(); }}
              />
            </div>
          </div>
        </Card>
      )}

      {tab === 'ledgers' && (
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
        title={`Penyesuaian Stok: ${adjustTarget?.sku} (${adjustTarget?.itemName})`}
        open={adjustTarget !== null}
        confirmLoading={busy}
        onCancel={() => setAdjustTarget(null)}
        onOk={handleAdjust}
      >
        <Form layout="vertical" className="mt-3">
          <Form.Item
            label={
              <OdooFieldLabel
                label="Perubahan Kuantitas (+ tambah / - kurang)"
                model="stock.quant"
                field="inventory_diff_quantity"
                type="float"
                dbTable="inventory.stock_balances"
                dbColumn="qty_on_hand"
                debugLevel={debugLevel}
              />
            }
          >
            <InputNumber className="w-full" value={deltaQty} onChange={(v) => setDeltaQty(Number(v ?? 0))} />
          </Form.Item>
          <Form.Item
            label={
              <OdooFieldLabel
                label="Alasan"
                model="stock.move"
                field="reference"
                type="char"
                dbTable="inventory.stock_ledgers"
                dbColumn="reference_no"
                debugLevel={debugLevel}
              />
            }
          >
            <Input value={reason} onChange={(e) => setReason(e.target.value)} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};
