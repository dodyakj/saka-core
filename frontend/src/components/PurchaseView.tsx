import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Button,
  Card,
  Input,
  InputNumber,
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
  InboxOutlined,
  PlusOutlined,
  SplitCellsOutlined
} from '@ant-design/icons';
import { apiFetch, formatIDR } from '../api';
import { DebugLevel, Item, Partner, PurchaseOrderDto, Warehouse } from '../types';
import {
  AutosaveStatus,
  OdooAutosaveControls,
  OdooDebugWrap,
  OdooFieldLabel
} from './OdooFormKit';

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

interface DraftLine {
  rowKey: string;
  itemId: string;
  qty: number;
  unitAmount: number;
}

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
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [splitView, setSplitView] = useState(false);
  const [busy, setBusy] = useState(false);

  const suppliers = useMemo(() => partners.filter((p) => p.isSupplier), [partners]);
  const [partnerId, setPartnerId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [orderDate, setOrderDate] = useState(new Date().toISOString().slice(0, 10));
  const [gridLines, setGridLines] = useState<DraftLine[]>([]);
  const [saveStatus, setSaveStatus] = useState<AutosaveStatus>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [dirtyVersion, setDirtyVersion] = useState(0);

  const autosaveTimerRef = useRef<number | null>(null);
  const loadedFormKeyRef = useRef<string | null>(null);
  const lastPersistedSnapshotRef = useRef<string>('');

  const selected = useMemo(
    () => orders.find((o) => o.id === selectedId) ?? null,
    [orders, selectedId]
  );
  const inFormView = isCreatingNew || selected !== null;
  const isEditable = isCreatingNew || selected?.status === 'DRAFT';

  const makePayloadSnapshot = useCallback(
    (pId: string, wId: string, dt: string, lines: DraftLine[]) =>
      JSON.stringify({
        partnerId: pId,
        warehouseId: wId,
        orderDate: dt,
        lines: lines.map((l) => ({ itemId: l.itemId, qty: l.qty, unitAmount: l.unitAmount }))
      }),
    []
  );

  useEffect(() => {
    if (isCreatingNew) return;
    if (!selected) {
      loadedFormKeyRef.current = null;
      return;
    }

    const key = `${selected.id}:${selected.status}`;
    if (loadedFormKeyRef.current !== key || dirtyVersion === 0) {
      const nextLines: DraftLine[] = selected.lines.map((l, idx) => ({
        rowKey: l.id || `line-${idx}`,
        itemId: l.itemId,
        qty: l.qty,
        unitAmount: l.unitCost
      }));
      setPartnerId(selected.partnerId);
      setWarehouseId(selected.warehouseId);
      setOrderDate(selected.orderDate);
      setGridLines(nextLines);
      loadedFormKeyRef.current = key;
      lastPersistedSnapshotRef.current = makePayloadSnapshot(
        selected.partnerId,
        selected.warehouseId,
        selected.orderDate,
        nextLines
      );
      if (dirtyVersion === 0 && saveStatus !== 'saved') {
        setSaveStatus('idle');
      }
    }
  }, [selected, isCreatingNew, dirtyVersion, makePayloadSnapshot, saveStatus]);

  const clearPendingTimer = () => {
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
  };

  const flushSave = useCallback(
    async (silent = true): Promise<string | null> => {
      clearPendingTimer();
      if (!isEditable) return selected?.id ?? null;
      if (!partnerId || !warehouseId || gridLines.length === 0) {
        if (!silent) onMessage('Pilih vendor, gudang, dan minimal 1 baris item.', true);
        return selected?.id ?? null;
      }

      const payloadObj = {
        partnerId,
        warehouseId,
        orderDate,
        lines: gridLines.map((l) => ({
          itemId: l.itemId,
          qty: Number(l.qty || 1),
          unitAmount: Number(l.unitAmount || 0)
        }))
      };
      const snapshot = JSON.stringify(payloadObj);
      if (!isCreatingNew && selected && snapshot === lastPersistedSnapshotRef.current) {
        setDirtyVersion(0);
        setSaveStatus('saved');
        return selected.id;
      }

      setSaveStatus('saving');
      try {
        let targetId = selected?.id ?? null;
        if (isCreatingNew) {
          const created = await apiFetch<{ id: string }>('/api/purchase/orders', token, {
            method: 'POST',
            body: JSON.stringify(payloadObj)
          });
          targetId = created.id;
          lastPersistedSnapshotRef.current = snapshot;
          loadedFormKeyRef.current = `${created.id}:DRAFT`;
          setSelectedId(created.id);
          setIsCreatingNew(false);
          if (!silent) onMessage('RFQ / Purchase Order draft dibuat.');
        } else if (selected) {
          await apiFetch(`/api/purchase/orders/${selected.id}`, token, {
            method: 'PUT',
            body: JSON.stringify(payloadObj)
          });
          lastPersistedSnapshotRef.current = snapshot;
          if (!silent) onMessage(`Purchase Order ${selected.orderNumber} disimpan.`);
        }

        setDirtyVersion(0);
        setSaveStatus('saved');
        setLastSavedAt(new Date().toLocaleTimeString('id-ID', { hour12: false }));
        await onRefresh();
        return targetId;
      } catch (err) {
        setSaveStatus('error');
        onMessage(err instanceof Error ? err.message : 'Gagal autosave Purchase Order.', true);
        return null;
      }
    },
    [
      isEditable,
      partnerId,
      warehouseId,
      gridLines,
      orderDate,
      isCreatingNew,
      selected,
      token,
      onRefresh,
      onMessage
    ]
  );

  useEffect(() => {
    if (!inFormView || !isEditable || dirtyVersion === 0) return;
    clearPendingTimer();
    autosaveTimerRef.current = window.setTimeout(() => {
      void flushSave(true);
    }, 650);
    return () => clearPendingTimer();
  }, [dirtyVersion, inFormView, isEditable, flushSave]);

  const markDirty = () => {
    setSaveStatus('dirty');
    setDirtyVersion((v) => v + 1);
  };

  const addLine = useCallback(() => {
    if (!isEditable) return;
    setGridLines((prev) => [
      ...prev,
      {
        rowKey: `new-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        itemId: items[0]?.id ?? '',
        qty: 5,
        unitAmount: items[0]?.standardCost ?? 0
      }
    ]);
    markDirty();
  }, [isEditable, items]);

  useEffect(() => {
    if (!inFormView || !isEditable) return;
    const handler = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        addLine();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void flushSave(false);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [inFormView, isEditable, addLine, flushSave]);

  const openNewInline = () => {
    clearPendingTimer();
    setSelectedId(null);
    setIsCreatingNew(true);
    setSplitView(false);
    loadedFormKeyRef.current = 'new';
    lastPersistedSnapshotRef.current = '';
    setPartnerId(suppliers[0]?.id ?? partners[0]?.id ?? '');
    setWarehouseId(warehouses[0]?.id ?? '');
    setOrderDate(new Date().toISOString().slice(0, 10));
    setGridLines([
      {
        rowKey: `new-${Date.now()}`,
        itemId: items[0]?.id ?? '',
        qty: 5,
        unitAmount: items[0]?.standardCost ?? 0
      }
    ]);
    setDirtyVersion(0);
    setSaveStatus('idle');
    setLastSavedAt(null);
  };

  const handleBackToList = async () => {
    if (dirtyVersion > 0 && isEditable) {
      await flushSave(true);
    }
    clearPendingTimer();
    setSelectedId(null);
    setIsCreatingNew(false);
    setSplitView(false);
    setDirtyVersion(0);
    setSaveStatus('idle');
  };

  const handleDiscard = () => {
    clearPendingTimer();
    if (isCreatingNew) {
      setIsCreatingNew(false);
      setSelectedId(null);
      setDirtyVersion(0);
      setSaveStatus('idle');
      return;
    }
    if (selected) {
      setPartnerId(selected.partnerId);
      setWarehouseId(selected.warehouseId);
      setOrderDate(selected.orderDate);
      setGridLines(
        selected.lines.map((l, idx) => ({
          rowKey: l.id || `line-${idx}`,
          itemId: l.itemId,
          qty: l.qty,
          unitAmount: l.unitCost
        }))
      );
      setDirtyVersion(0);
      setSaveStatus('idle');
    }
  };

  const handleConfirmPo = async () => {
    setBusy(true);
    try {
      let targetId = selected?.id ?? null;
      if (isCreatingNew || dirtyVersion > 0) {
        targetId = await flushSave(true);
      }
      if (!targetId) {
        onMessage('Simpan Purchase Order terlebih dahulu.', true);
        return;
      }
      await apiFetch(`/api/purchase/orders/${targetId}/confirm`, token, { method: 'POST' });
      setDirtyVersion(0);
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
      if (dirtyVersion > 0) await flushSave(true);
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
    clearPendingTimer();
    setBusy(true);
    try {
      await apiFetch(`/api/purchase/orders/${id}`, token, { method: 'DELETE' });
      if (selectedId === id) {
        setSelectedId(null);
        setIsCreatingNew(false);
      }
      await onRefresh();
      onMessage('Purchase Order berhasil dihapus.');
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal menghapus PO.', true);
    } finally {
      setBusy(false);
    }
  };

  const listData = orders.filter((o) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return o.orderNumber.toLowerCase().includes(q) || o.partnerName.toLowerCase().includes(q);
  });

  const liveSubtotal = gridLines.reduce((acc, l) => acc + (Number(l.qty) || 0) * (Number(l.unitAmount) || 0), 0);
  const liveTax = Math.round(liveSubtotal * 0.11);
  const liveGrandTotal = liveSubtotal + liveTax;
  const activeStatus = selected?.status ?? 'DRAFT';
  const partnerName = partners.find((p) => p.id === partnerId)?.name ?? selected?.partnerName ?? '-';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-700/30">
        <Space wrap>
          <Button size="small" type="primary" icon={<PlusOutlined />} onClick={openNewInline}>
            New RFQ
          </Button>
          <span className="text-base font-bold">Requests for Quotation &amp; Purchase Orders</span>
          {debugLevel !== 'off' && <Tag color="geekblue" className="font-mono text-[10px]">model: purchase.order (commercial.purchase_orders)</Tag>}
        </Space>

        <Space wrap size="small">
          <Input.Search
            allowClear
            size="small"
            placeholder="Search PO or vendor..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ width: 210 }}
          />
          {inFormView && (
            <Button
              size="small"
              icon={<SplitCellsOutlined />}
              type={splitView ? 'primary' : 'default'}
              onClick={() => setSplitView((v) => !v)}
            >
              Vendor Preview Split
            </Button>
          )}
        </Space>
      </div>

      {!inFormView ? (
        <Table
          size="small"
          rowKey="id"
          dataSource={listData}
          onRow={(record) => ({
            onClick: () => {
              setIsCreatingNew(false);
              setDirtyVersion(0);
              setSaveStatus('idle');
              setSelectedId(record.id);
            },
            className: 'cursor-pointer'
          })}
          columns={[
            { title: 'Reference', dataIndex: 'orderNumber', render: (v) => <span className="font-mono font-bold text-indigo-400">{v}</span> },
            { title: 'Order Date', dataIndex: 'orderDate', render: (v) => <span className="font-mono">{v}</span> },
            { title: 'Vendor', dataIndex: 'partnerName' },
            { title: 'Total', dataIndex: 'grandTotal', align: 'right', render: (v) => <span className="font-mono tabular-nums font-bold">Rp {formatIDR(v)}</span> },
            { title: 'Status', dataIndex: 'status', render: (v) => <Tag color={STATUS_COLOR[v] ?? 'default'}>{v}</Tag> },
            {
              title: 'Receipt',
              render: (_, row) =>
                row.goodsReceipt ? (
                  <Tag color={row.goodsReceipt.status === 'POSTED' ? 'green' : 'blue'}>{row.goodsReceipt.number}</Tag>
                ) : (
                  '-'
                )
            },
            {
              title: 'Actions',
              align: 'right',
              render: (_, row) => (
                <Space size="small" onClick={(e) => e.stopPropagation()}>
                  {(row.status === 'DRAFT' || row.status === 'CANCELLED') && (
                    <Popconfirm title={`Hapus ${row.orderNumber}?`} onConfirm={() => void handleDelete(row.id)}>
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
              <Card size="small" title="Live Vendor Proforma Preview">
                <div className="p-3 bg-white text-slate-900 rounded border text-xs space-y-3 font-mono">
                  <div className="flex justify-between border-b pb-2">
                    <div>
                      <div className="font-bold text-sm">{partnerName}</div>
                      <div className="text-slate-500">Vendor Proforma</div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold">{selected?.orderNumber ?? 'NEW DRAFT'}</div>
                      <div>{orderDate}</div>
                    </div>
                  </div>
                  {gridLines.map((l) => {
                    const item = items.find((i) => i.id === l.itemId);
                    return (
                      <div key={l.rowKey} className="flex justify-between">
                        <span>{item?.sku ?? '-'} ({l.qty} {item?.uom ?? 'PCS'})</span>
                        <span>Rp {formatIDR(l.qty * l.unitAmount)}</span>
                      </div>
                    );
                  })}
                  <div className="border-t pt-2 flex justify-between font-bold">
                    <span>GRAND TOTAL (incl. 11% PPN)</span>
                    <span>Rp {formatIDR(liveGrandTotal)}</span>
                  </div>
                </div>
              </Card>
            </div>
          )}

          <div className={splitView ? 'lg:col-span-7' : 'lg:col-span-12'}>
            <Card
              size="small"
              title={
                <Space wrap>
                  <Button size="small" onClick={() => void handleBackToList()}>← Back to List</Button>
                  <OdooDebugWrap
                    model="purchase.order"
                    field="name"
                    type="char"
                    dbTable="commercial.purchase_orders"
                    dbColumn="order_number"
                    debugLevel={debugLevel}
                  >
                    <span className="font-mono font-bold">{selected?.orderNumber ?? 'New RFQ'}</span>
                  </OdooDebugWrap>
                  <OdooDebugWrap
                    model="purchase.order"
                    field="state"
                    type="selection"
                    dbTable="commercial.purchase_orders"
                    dbColumn="status"
                    debugLevel={debugLevel}
                  >
                    <Tag color={STATUS_COLOR[activeStatus] ?? 'default'}>{activeStatus}</Tag>
                  </OdooDebugWrap>
                  <OdooAutosaveControls
                    status={saveStatus}
                    lastSavedAt={lastSavedAt}
                    isNewDraft={isCreatingNew}
                    readonly={!isEditable}
                    onSaveNow={() => void flushSave(false)}
                    onDiscard={handleDiscard}
                  />
                </Space>
              }
              extra={
                <Space wrap>
                  {activeStatus === 'DRAFT' && (
                    <Button size="small" type="primary" icon={<CheckOutlined />} loading={busy} onClick={() => void handleConfirmPo()}>
                      Confirm Order
                    </Button>
                  )}
                  {selected?.goodsReceipt && selected.goodsReceipt.status === 'DRAFT' && (
                    <Button size="small" type="primary" icon={<InboxOutlined />} loading={busy} onClick={() => void handlePostReceipt(selected.goodsReceipt!.id)}>
                      Receive Products ({selected.goodsReceipt.number})
                    </Button>
                  )}
                  {selected && selected.status !== 'RECEIVED' && selected.status !== 'CANCELLED' && (
                    <Button size="small" icon={<CloseOutlined />} loading={busy} onClick={() => void handleCancel(selected.id)}>
                      Cancel
                    </Button>
                  )}
                  {selected && (selected.status === 'DRAFT' || selected.status === 'CANCELLED') && (
                    <Popconfirm title={`Hapus ${selected.orderNumber}?`} onConfirm={() => void handleDelete(selected.id)}>
                      <Button size="small" danger icon={<DeleteOutlined />}>Delete</Button>
                    </Popconfirm>
                  )}
                </Space>
              }
            >
              <div className="mb-5 max-w-lg">
                <Steps
                  size="small"
                  current={activeStatus === 'DRAFT' ? 0 : activeStatus === 'CONFIRMED' ? 1 : 2}
                  items={[{ title: 'RFQ (Draft)' }, { title: 'Purchase Order' }, { title: 'Received' }]}
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-5">
                <div className="space-y-1">
                  <OdooFieldLabel
                    label="Vendor"
                    model="purchase.order"
                    field="partner_id"
                    type="many2one"
                    relation="res.partner"
                    dbTable="commercial.purchase_orders"
                    dbColumn="partner_id"
                    required
                    readonly={!isEditable}
                    help="Supplier/Vendor pembelian. Perubahan otomatis disimpan (autosave)."
                    debugLevel={debugLevel}
                  />
                  <Select
                    showSearch
                    optionFilterProp="label"
                    className="w-full"
                    disabled={!isEditable}
                    value={partnerId || undefined}
                    onChange={(v) => {
                      setPartnerId(v);
                      markDirty();
                    }}
                    options={suppliers.map((s) => ({ value: s.id, label: `${s.code} — ${s.name}` }))}
                  />
                </div>

                <div className="space-y-1">
                  <OdooFieldLabel
                    label="Receipt Warehouse"
                    model="purchase.order"
                    field="picking_type_id"
                    type="many2one"
                    relation="stock.warehouse"
                    dbTable="commercial.purchase_orders"
                    dbColumn="warehouse_id"
                    required
                    readonly={!isEditable}
                    debugLevel={debugLevel}
                  />
                  <Select
                    showSearch
                    optionFilterProp="label"
                    className="w-full"
                    disabled={!isEditable}
                    value={warehouseId || undefined}
                    onChange={(v) => {
                      setWarehouseId(v);
                      markDirty();
                    }}
                    options={warehouses.map((w) => ({ value: w.id, label: `${w.code} — ${w.name}` }))}
                  />
                </div>

                <div className="space-y-1">
                  <OdooFieldLabel
                    label="Order Deadline"
                    model="purchase.order"
                    field="date_order"
                    type="date"
                    dbTable="commercial.purchase_orders"
                    dbColumn="order_date"
                    required
                    readonly={!isEditable}
                    debugLevel={debugLevel}
                  />
                  <Input
                    type="date"
                    disabled={!isEditable}
                    value={orderDate}
                    onChange={(e) => {
                      setOrderDate(e.target.value);
                      markDirty();
                    }}
                  />
                </div>
              </div>

              <Table
                size="small"
                pagination={false}
                rowKey="rowKey"
                dataSource={gridLines}
                columns={[
                  {
                    title: (
                      <OdooFieldLabel
                        label="SKU"
                        model="purchase.order.line"
                        field="default_code"
                        type="char (related)"
                        dbTable="inventory.items"
                        dbColumn="sku"
                        readonly
                        debugLevel={debugLevel}
                      />
                    ),
                    width: 110,
                    render: (_, r) => <span className="font-mono font-bold text-indigo-400">{items.find((i) => i.id === r.itemId)?.sku ?? '-'}</span>
                  },
                  {
                    title: (
                      <OdooFieldLabel
                        label="Product"
                        model="purchase.order.line"
                        field="product_id"
                        type="many2one"
                        relation="product.product"
                        dbTable="commercial.purchase_order_lines"
                        dbColumn="item_id"
                        required
                        readonly={!isEditable}
                        debugLevel={debugLevel}
                      />
                    ),
                    render: (_, r, idx) =>
                      isEditable ? (
                        <Select
                          showSearch
                          optionFilterProp="label"
                          className="w-full min-w-[200px]"
                          value={r.itemId}
                          onChange={(val) => {
                            const item = items.find((i) => i.id === val);
                            setGridLines((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, itemId: val, unitAmount: item?.standardCost ?? 0 } : row
                              )
                            );
                            markDirty();
                          }}
                          options={items.map((it) => ({ value: it.id, label: `${it.sku} — ${it.name}` }))}
                        />
                      ) : (
                        <span>{items.find((i) => i.id === r.itemId)?.name ?? r.itemId}</span>
                      )
                  },
                  {
                    title: (
                      <OdooFieldLabel
                        label="Qty"
                        model="purchase.order.line"
                        field="product_qty"
                        type="float"
                        dbTable="commercial.purchase_order_lines"
                        dbColumn="qty"
                        required
                        readonly={!isEditable}
                        debugLevel={debugLevel}
                      />
                    ),
                    width: 120,
                    align: 'right',
                    render: (_, r, idx) =>
                      isEditable ? (
                        <InputNumber
                          size="small"
                          min={1}
                          className="w-24 font-mono"
                          value={r.qty}
                          onChange={(v) => {
                            setGridLines((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, qty: Number(v ?? 1) } : row))
                            );
                            markDirty();
                          }}
                        />
                      ) : (
                        <span className="font-mono tabular-nums">
                          {r.qty} {items.find((i) => i.id === r.itemId)?.uom ?? 'PCS'}
                        </span>
                      )
                  },
                  {
                    title: (
                      <OdooFieldLabel
                        label="Unit Cost"
                        model="purchase.order.line"
                        field="price_unit"
                        type="monetary"
                        dbTable="commercial.purchase_order_lines"
                        dbColumn="unit_cost"
                        required
                        readonly={!isEditable}
                        debugLevel={debugLevel}
                      />
                    ),
                    width: 170,
                    align: 'right',
                    render: (_, r, idx) =>
                      isEditable ? (
                        <InputNumber
                          size="small"
                          min={0}
                          className="w-36 font-mono"
                          value={r.unitAmount}
                          formatter={(val) => `${val ?? ''}`.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}
                          parser={(val) => Number((val ?? '').replace(/\./g, '').replace(/[^\d-]/g, '') || 0)}
                          onChange={(v) => {
                            setGridLines((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, unitAmount: Number(v ?? 0) } : row))
                            );
                            markDirty();
                          }}
                        />
                      ) : (
                        <span className="font-mono tabular-nums">Rp {formatIDR(r.unitAmount)}</span>
                      )
                  },
                  {
                    title: (
                      <OdooFieldLabel
                        label="Subtotal"
                        model="purchase.order.line"
                        field="price_subtotal"
                        type="monetary (computed)"
                        dbTable="commercial.purchase_order_lines"
                        dbColumn="subtotal"
                        readonly
                        debugLevel={debugLevel}
                      />
                    ),
                    width: 150,
                    align: 'right',
                    render: (_, r) => (
                      <span className="font-mono tabular-nums font-bold">
                        Rp {formatIDR((Number(r.qty) || 0) * (Number(r.unitAmount) || 0))}
                      </span>
                    )
                  },
                  ...(isEditable
                    ? [
                        {
                          title: '',
                          width: 48,
                          align: 'right' as const,
                          render: (_: unknown, __: DraftLine, idx: number) =>
                            gridLines.length > 1 ? (
                              <Button
                                size="small"
                                type="text"
                                danger
                                icon={<DeleteOutlined />}
                                onClick={() => {
                                  setGridLines((prev) => prev.filter((_, i) => i !== idx));
                                  markDirty();
                                }}
                              />
                            ) : null
                        }
                      ]
                    : [])
                ]}
              />

              {isEditable && (
                <div className="mt-2">
                  <Button size="small" type="link" icon={<PlusOutlined />} onClick={addLine}>
                    Add a line (Alt+N)
                  </Button>
                </div>
              )}

              <div className="mt-4 flex justify-end">
                <Card size="small" className="w-80 font-mono tabular-nums text-xs">
                  <div className="flex justify-between items-center">
                    <OdooFieldLabel
                      label="Untaxed:"
                      model="purchase.order"
                      field="amount_untaxed"
                      type="monetary"
                      dbTable="commercial.purchase_orders"
                      dbColumn="subtotal"
                      readonly
                      debugLevel={debugLevel}
                    />
                    <span>Rp {formatIDR(liveSubtotal)}</span>
                  </div>
                  <div className="flex justify-between items-center mt-1">
                    <OdooFieldLabel
                      label="PPN Masukan (11%):"
                      model="purchase.order"
                      field="amount_tax"
                      type="monetary"
                      dbTable="commercial.purchase_orders"
                      dbColumn="tax_amount"
                      readonly
                      debugLevel={debugLevel}
                    />
                    <span>Rp {formatIDR(liveTax)}</span>
                  </div>
                  <div className="flex justify-between items-center font-bold text-sm pt-2 mt-2 border-t border-slate-700/30">
                    <OdooFieldLabel
                      label="Total:"
                      model="purchase.order"
                      field="amount_total"
                      type="monetary"
                      dbTable="commercial.purchase_orders"
                      dbColumn="grand_total"
                      readonly
                      debugLevel={debugLevel}
                    />
                    <span className="text-indigo-400">Rp {formatIDR(liveGrandTotal)}</span>
                  </div>
                </Card>
              </div>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
};
