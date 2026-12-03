import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { appSettingNumber } from '../appSettings';
import {
  Button,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Space,
  Tag
} from 'antd';
import { DeleteOutlined, HistoryOutlined, InboxOutlined, PlusOutlined, SwapOutlined } from '@ant-design/icons';
import { ProductTabs } from './ProductTabs';
import { InventoryOverview, MODEL_KIND, TransferSection, TransfersView } from './TransfersView';
import { RecordChatter } from './RecordChatter';
import { PendingRecord, useActiveRecord } from '../openRecord';
import { RecordBreadcrumbs } from './RecordBreadcrumbs';
import { apiFetch, formatIDR } from '../api';
import { orm } from '../orm';
import { DebugLevel, StockBalanceRow, StockLedgerRow, Warehouse } from '../types';
import { SakaListView } from './SakaViewEngine';
import {
  AutosaveStatus,
  SakaAutosaveControls,
  SakaDebugWrap,
  SakaFieldLabel,
  SakaSmartButton
} from './SakaFormKit';

export type InventorySection = 'overview' | TransferSection | 'products' | 'moves' | 'physical' | 'locations' | 'moves-analysis';

interface Props {
  token: string;
  section: InventorySection;
  onSection: (s: InventorySection, quickFilter?: string | null) => void;
  quickFilter?: string | null;
  balances: StockBalanceRow[];
  ledgers: StockLedgerRow[];
  warehouses: Warehouse[];
  debugLevel: DebugLevel;
  onRefresh: () => Promise<void>;
  onMessage: (msg: string, isError?: boolean) => void;
  openRecord?: PendingRecord | null;
}

/** Inventory app: Overview, transfers (receipts / deliveries / internal), products & stock, moves history. */
export const InventoryView: React.FC<Props> = (props) => {
  const { section, onSection, quickFilter, token, warehouses, onMessage, onRefresh, openRecord } = props;
  if (section === 'overview') return <InventoryOverview token={token} onOpen={(k, f) => onSection(k, f ?? null)} />;
  if (section === 'in' || section === 'out' || section === 'internal' || section === 'all')
    return (
      <TransfersView
        token={token}
        section={section}
        quickFilter={quickFilter}
        warehouses={warehouses}
        openRecord={openRecord && MODEL_KIND[openRecord.model] ? openRecord : null}
        onMessage={onMessage}
        onStockChanged={() => void onRefresh()}
      />
    );
  return <ProductsStockView {...props} />;
};

const ProductsStockView: React.FC<Props> = ({
  token,
  section,
  onSection,
  balances,
  ledgers,
  warehouses,
  debugLevel,
  onRefresh,
  onMessage,
  openRecord
}) => {
  const tab: 'balances' | 'ledgers' = section === 'moves' || section === 'moves-analysis' ? 'ledgers' : 'balances';
  const setTab = (t: 'balances' | 'ledgers') => onSection(t === 'ledgers' ? 'moves' : 'products');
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
  // units come from the uom.uom master (Inventory ▸ Configuration ▸ UoM)
  const [uomOptions, setUomOptions] = useState<{ value: string }[]>([]);
  useEffect(() => {
    orm(token).nameSearch('uom.uom', '', 200)
      .then((r) => setUomOptions(r.map((u) => ({ value: u.display_name }))))
      .catch(() => setUomOptions([]));
  }, [token]);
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
  useActiveRecord(inFormView ? selectedBalance ? { model: 'product.product', id: selectedBalance.itemId, label: selectedBalance.sku, listLabel: 'Products' } : null : null);

  // internal link from another document (e.g. Product on a sales order line)
  useEffect(() => {
    if (!openRecord || openRecord.model !== 'product.product') return;
    setTab('balances');
    setIsCreatingNew(false);
    setSelectedItemId(openRecord.id || null);
    setDirtyVersion(0);
  }, [openRecord]);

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
            body: JSON.stringify({ ...payloadObj, itemType: '' }) // product type is edited in the General tab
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

  const tabSwitcher = (
    <div className="flex rounded-lg border border-[#D5DDE6] dark:border-slate-600 overflow-hidden text-[12px]">
      <button type="button" onClick={() => setTab('balances')} className={`px-3 h-8 transition ${tab === 'balances' ? 'bg-[#714B67] text-white' : 'text-[#5A6A85] hover:bg-slate-500/10'}`}>
        Products
      </button>
      <button type="button" onClick={() => { void handleBackToList(); setTab('ledgers'); }} className={`px-3 h-8 transition flex items-center gap-1 ${tab === 'ledgers' ? 'bg-[#714B67] text-white' : 'text-[#5A6A85] hover:bg-slate-500/10'}`}>
        <HistoryOutlined /> Moves History
      </button>
    </div>
  );

  return (
    <div className="space-y-4">
      {inFormView && (
      <div className="mm-card bg-white dark:bg-[#1A2537] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <Space wrap>
          {!inFormView ? (
            <Button size="small" type="primary" shape="round" icon={<PlusOutlined />} onClick={openNewInline}>
              New Product
            </Button>
          ) : (
            <RecordBreadcrumbs rootLabel={'Products'} onRoot={() => void handleBackToList()} current={selectedBalance?.sku ?? 'New Product'} />
          )}
          {!inFormView && (
            <span className="text-sm font-bold text-[#111C2D] dark:text-slate-100">{'Inventory & Stock Ledger'}</span>
          )}
          {inFormView && (
            <SakaAutosaveControls
              status={saveStatus}
              lastSavedAt={lastSavedAt}
              isNewDraft={isCreatingNew}
              onSaveNow={() => void flushSave(false)}
              onDiscard={handleDiscard}
            />
          )}
          {debugLevel !== 'off' && <Tag color="geekblue" className="font-mono text-[10px]">model: product.template (inventory.items)</Tag>}
        </Space>

      </div>
      )}

      {tab === 'balances' && !inFormView && (
        <SakaListView<StockBalanceRow>
          key={section}
          viewId={section === 'products' ? 'inventory-products' : `inventory-${section}`}
          title={section === 'physical' ? 'Physical Inventory' : section === 'locations' ? 'Locations' : 'Products'}
          defaultGroupBy={section === 'locations' ? ['warehouse'] : undefined}
          records={balances}
          rowKey={(b) => b.id}
          onNew={openNewInline}
          onOpen={(b) => {
            setIsCreatingNew(false);
            setDirtyVersion(0);
            setSaveStatus('idle');
            setSelectedItemId(b.itemId);
          }}
          extraButtons={tabSwitcher}
          debugTag={debugLevel !== 'off' ? <Tag color="geekblue" className="font-mono text-[10px]">model: product.template</Tag> : undefined}
          searchFields={[
            { key: 'name', label: 'Product', value: (b) => `${b.sku} ${b.itemName}` },
            { key: 'warehouse', label: 'Warehouse', value: (b) => b.warehouseName }
          ]}
          filters={[
            { key: 'storable', label: 'Storable', group: 'type', predicate: (b) => b.itemType === 'STORABLE', defaultOn: section === 'physical' || section === 'locations' },
            { key: 'consumable', label: 'Consumable', group: 'type', predicate: (b) => b.itemType === 'CONSUMABLE' },
            { key: 'service', label: 'Service', group: 'type', predicate: (b) => b.itemType === 'SERVICE' },
            { key: 'in_stock', label: 'In Stock', group: 'stock', predicate: (b) => b.qtyOnHand > 0 },
            { key: 'low_stock', label: `Stok menipis (≤ ${appSettingNumber('stock.low_stock_threshold')})`, group: 'stock', predicate: (b) => b.qtyOnHand > 0 && b.qtyOnHand <= appSettingNumber('stock.low_stock_threshold') },
            { key: 'no_stock', label: 'Out of Stock', group: 'stock', predicate: (b) => b.qtyOnHand <= 0 }
          ]}
          groupBys={[
            { key: 'warehouse', label: 'Warehouse', value: (b) => b.warehouseName },
            { key: 'type', label: 'Product Type', value: (b) => b.itemType },
            { key: 'uom', label: 'Unit of Measure', value: (b) => b.uom }
          ]}
          columns={[
            { key: 'sku', title: 'SKU', value: (b) => b.sku, render: (b) => <span className="font-mono font-bold text-[#00A1FF]">{b.sku}</span> },
            { key: 'name', title: 'Product Name', value: (b) => b.itemName, render: (b) => <span className="font-medium">{b.itemName}</span> },
            { key: 'warehouse', title: 'Warehouse', value: (b) => b.warehouseName },
            { key: 'onhand', title: 'On Hand', align: 'right', sum: true, value: (b) => b.qtyOnHand, render: (b) => <span className={`font-mono font-bold ${b.qtyOnHand <= appSettingNumber('stock.low_stock_threshold') ? 'text-amber-500' : 'text-[#00A994]'}`}>{b.qtyOnHand} {b.uom}</span> },
            { key: 'reserved', title: 'Reserved', align: 'right', optional: 'hide', value: (b) => b.qtyReserved },
            { key: 'avg', title: 'Avg Cost', align: 'right', value: (b) => b.averageCost, render: (b) => <span className="font-mono">Rp {formatIDR(b.averageCost)}</span> },
            { key: 'price', title: 'Sales Price', align: 'right', value: (b) => b.salesPrice, render: (b) => <span className="font-mono">Rp {formatIDR(b.salesPrice)}</span> },
            { key: 'value', title: 'Value', align: 'right', sum: true, value: (b) => b.stockValue, render: (b) => <span className="font-mono font-bold">Rp {formatIDR(b.stockValue)}</span>, formatSum: (n) => `Rp ${formatIDR(n)}` },
            {
              key: 'adjust',
              title: '',
              sortable: false,
              align: 'right',
              render: (b) => (
                <span onClick={(e) => e.stopPropagation()}>
                  <Button size="small" shape="round" icon={<SwapOutlined />} onClick={() => { setAdjustTarget(b); setDeltaQty(1); }}>
                    Update Qty
                  </Button>
                </span>
              )
            }
          ]}
          kanbanCard={(b) => (
            <div className="flex gap-3">
              <div className="w-12 h-12 shrink-0 rounded-xl bg-gradient-to-br from-[#FFB900] to-orange-500 text-white font-bold flex items-center justify-center text-xs">
                {b.sku.replace('SKU-', '')}
              </div>
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="font-semibold text-[13px] truncate">{b.itemName}</div>
                <div className="text-[11px] text-[#5A6A85] font-mono">[{b.sku}]</div>
                <div className="text-[12px]">Rp {formatIDR(b.salesPrice)}</div>
                <div className={`text-[11px] font-semibold ${b.qtyOnHand <= appSettingNumber('stock.low_stock_threshold') ? 'text-amber-500' : 'text-[#00A994]'}`}>
                  On hand: {b.qtyOnHand} {b.uom}
                </div>
              </div>
            </div>
          )}
          actions={[
            {
              key: 'delete',
              label: 'Delete',
              danger: true,
              confirm: 'Hapus {n} produk terpilih?',
              onClick: async (rows) => {
                for (const r of rows) await handleDeleteItem(r.itemId);
              }
            }
          ]}
        />
      )}

      {tab === 'balances' && inFormView && (
        <div className="max-w-5xl mx-auto">
          <div className="saka-form-header">
            <Space wrap>
              {selectedBalance && (
                <Button size="small" type="primary" shape="round" icon={<SwapOutlined />} onClick={() => { setAdjustTarget(selectedBalance); setDeltaQty(1); }}>
                  Update Quantity
                </Button>
              )}
              {selectedBalance && (
                <Popconfirm title={`Hapus produk ${selectedBalance.sku}?`} onConfirm={() => void handleDeleteItem(selectedBalance.itemId)}>
                  <Button size="small" danger shape="round" icon={<DeleteOutlined />}>Delete</Button>
                </Popconfirm>
              )}
            </Space>
            {selectedBalance && (
              <span className="text-[12px] text-[#5A6A85] dark:text-slate-400">
                Cost: <span className="font-mono font-semibold text-[#2A3547] dark:text-slate-200">{formatIDR(selectedBalance.standardCost)}</span>
              </span>
            )}
          </div>
          <div className="saka-form-sheet p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E0E6EB] dark:border-slate-700/60 pb-4">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5A6A85] dark:text-slate-400">
                  Product / SKU
                </div>
                <SakaDebugWrap
                  model="product.template"
                  field="default_code"
                  type="char"
                  dbTable="inventory.items"
                  dbColumn="sku"
                  debugLevel={debugLevel}
                >
                  <h2 className="text-xl font-bold font-mono text-[#111C2D] dark:text-white m-0">
                    {selectedBalance ? `${selectedBalance.sku} — ${selectedBalance.itemName}` : 'New Product'}
                  </h2>
                </SakaDebugWrap>
              </div>
              {selectedBalance && (
                <div className="flex flex-wrap gap-2">
                  <SakaSmartButton
                    icon={<InboxOutlined />}
                    value={`${selectedBalance.qtyOnHand} ${selectedBalance.uom}`}
                    label="On Hand"
                    onClick={() => { setAdjustTarget(selectedBalance); setDeltaQty(1); }}
                  />
                  <SakaSmartButton
                    icon={<HistoryOutlined />}
                    value={ledgers.filter((l) => l.sku === selectedBalance.sku).length}
                    label="In / Out"
                    tone="purple"
                    onClick={() => setTab('ledgers')}
                  />
                </div>
              )}
            </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1">
              <SakaFieldLabel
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
              <SakaFieldLabel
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
              <SakaFieldLabel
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
                showSearch
                options={uom && !uomOptions.some((o) => o.value.toUpperCase() === uom.toUpperCase()) ? [{ value: uom }, ...uomOptions] : uomOptions}
              />
            </div>

            <div className="space-y-1">
              <SakaFieldLabel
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
              <SakaFieldLabel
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
          {selectedBalance ? (
            <>
              <ProductTabs token={token} productId={selectedBalance.itemId} debugLevel={debugLevel} onMessage={onMessage} />
              <RecordChatter token={token} model="product.product" resId={selectedBalance.itemId} reloadKey={selectedBalance} />
            </>
          ) : (
            <div className="text-[12px] text-[#5A6A85] italic">Isi SKU dan nama — setelah tersimpan, tab Sales, Purchase, Inventory dan Accounting muncul di sini.</div>
          )}
          </div>
        </div>
      )}

      {tab === 'ledgers' && (
        <SakaListView<StockLedgerRow>
          key={section}
          viewId={section === 'moves-analysis' ? 'inventory-moves-analysis' : 'inventory-moves'}
          title={section === 'moves-analysis' ? 'Moves Analysis' : 'Moves History'}
          defaultView={section === 'moves-analysis' ? 'graph' : 'list'}
          defaultGroupBy={section === 'moves-analysis' ? ['type'] : undefined}
          records={ledgers}
          rowKey={(l) => l.id}
          extraButtons={tabSwitcher}
          searchFields={[
            { key: 'ref', label: 'Reference', value: (l) => l.referenceNo },
            { key: 'product', label: 'Product', value: (l) => `${l.sku} ${l.itemName}` }
          ]}
          filters={[
            { key: 'incoming', label: 'Incoming', group: 'dir', predicate: (l) => l.qtyIn > 0 },
            { key: 'outgoing', label: 'Outgoing', group: 'dir', predicate: (l) => l.qtyOut > 0 }
          ]}
          groupBys={[
            { key: 'type', label: 'Operation Type', value: (l) => l.referenceType },
            { key: 'product', label: 'Product', value: (l) => l.itemName },
            { key: 'warehouse', label: 'Warehouse', value: (l) => l.warehouseName }
          ]}
          columns={[
            { key: 'date', title: 'Date', value: (l) => l.transactionDate, render: (l) => <span className="font-mono text-xs">{l.transactionDate.slice(0, 16).replace('T', ' ')}</span> },
            { key: 'ref', title: 'Reference', value: (l) => l.referenceNo, render: (l) => <span className="font-mono font-bold text-[#00A1FF]">{l.referenceNo}</span> },
            { key: 'type', title: 'Type', value: (l) => l.referenceType, render: (l) => <Tag className="m-0">{l.referenceType}</Tag> },
            { key: 'product', title: 'Product', value: (l) => l.itemName, render: (l) => <span><span className="font-mono text-xs mr-1">[{l.sku}]</span>{l.itemName}</span> },
            { key: 'in', title: 'In', align: 'right', sum: true, value: (l) => l.qtyIn, render: (l) => <span className="font-mono text-[#00A994] font-semibold">{l.qtyIn > 0 ? `+${l.qtyIn}` : '-'}</span> },
            { key: 'out', title: 'Out', align: 'right', sum: true, value: (l) => l.qtyOut, render: (l) => <span className="font-mono text-[#FF6692] font-semibold">{l.qtyOut > 0 ? `-${l.qtyOut}` : '-'}</span> },
            { key: 'balance', title: 'Balance', align: 'right', value: (l) => l.balanceQty, render: (l) => <span className="font-mono font-bold">{l.balanceQty}</span> }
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
              <SakaFieldLabel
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
              <SakaFieldLabel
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
