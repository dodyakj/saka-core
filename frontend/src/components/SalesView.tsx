import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Button,
  Input,
  InputNumber,
  Popconfirm,
  Select,
  Space,
  Table,
  Tabs,
  Tag
} from 'antd';
import {
  AppstoreOutlined,
  CheckOutlined,
  CloseOutlined,
  DeleteOutlined,
  FileTextOutlined,
  PlusOutlined,
  TruckOutlined,
  UnorderedListOutlined
} from '@ant-design/icons';
import { apiFetch, formatIDR } from '../api';
import { DebugLevel, Item, Partner, SalesOrderDto, Warehouse } from '../types';
import {
  AutosaveStatus,
  OdooAutosaveControls,
  OdooChatterStrip,
  OdooDebugWrap,
  OdooFieldLabel,
  OdooSmartButton,
  OdooStatusbar
} from './OdooFormKit';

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

interface DraftLine {
  rowKey: string;
  itemId: string;
  qty: number;
  unitAmount: number;
}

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
  const [viewMode, setViewMode] = useState<'list' | 'kanban'>('list');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [busy, setBusy] = useState(false);

  const customers = useMemo(() => partners.filter((p) => p.isCustomer), [partners]);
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
        unitAmount: l.unitPrice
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
        if (!silent) onMessage('Pilih pelanggan, gudang, dan minimal 1 baris item.', true);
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
          const created = await apiFetch<{ id: string }>('/api/sales/orders', token, {
            method: 'POST',
            body: JSON.stringify(payloadObj)
          });
          targetId = created.id;
          lastPersistedSnapshotRef.current = snapshot;
          loadedFormKeyRef.current = `${created.id}:DRAFT`;
          setSelectedId(created.id);
          setIsCreatingNew(false);
          if (!silent) onMessage('Sales Order draft dibuat & tersimpan.');
        } else if (selected) {
          await apiFetch(`/api/sales/orders/${selected.id}`, token, {
            method: 'PUT',
            body: JSON.stringify(payloadObj)
          });
          lastPersistedSnapshotRef.current = snapshot;
          if (!silent) onMessage(`Sales Order ${selected.orderNumber} disimpan.`);
        }

        setDirtyVersion(0);
        setSaveStatus('saved');
        setLastSavedAt(new Date().toLocaleTimeString('id-ID', { hour12: false }));
        await onRefresh();
        return targetId;
      } catch (err) {
        setSaveStatus('error');
        onMessage(err instanceof Error ? err.message : 'Gagal autosave Sales Order.', true);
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
        qty: 1,
        unitAmount: items[0]?.salesPrice ?? 0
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
    loadedFormKeyRef.current = 'new';
    lastPersistedSnapshotRef.current = '';
    setPartnerId(customers[0]?.id ?? partners[0]?.id ?? '');
    setWarehouseId(warehouses[0]?.id ?? '');
    setOrderDate(new Date().toISOString().slice(0, 10));
    setGridLines([
      {
        rowKey: `new-${Date.now()}`,
        itemId: items[0]?.id ?? '',
        qty: 1,
        unitAmount: items[0]?.salesPrice ?? 0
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
          unitAmount: l.unitPrice
        }))
      );
      setDirtyVersion(0);
      setSaveStatus('idle');
    }
  };

  const handleConfirm = async () => {
    setBusy(true);
    try {
      let targetId = selected?.id ?? null;
      if (isCreatingNew || dirtyVersion > 0) {
        targetId = await flushSave(true);
      }
      if (!targetId) {
        onMessage('Simpan Sales Order terlebih dahulu sebelum konfirmasi.', true);
        return;
      }
      await apiFetch(`/api/sales/orders/${targetId}/confirm`, token, { method: 'POST' });
      setDirtyVersion(0);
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
      if (dirtyVersion > 0) await flushSave(true);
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
    clearPendingTimer();
    setBusy(true);
    try {
      await apiFetch(`/api/sales/orders/${id}`, token, { method: 'DELETE' });
      if (selectedId === id) {
        setSelectedId(null);
        setIsCreatingNew(false);
      }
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

  const liveSubtotal = gridLines.reduce((acc, l) => acc + (Number(l.qty) || 0) * (Number(l.unitAmount) || 0), 0);
  const liveTax = Math.round(liveSubtotal * 0.11);
  const liveGrandTotal = liveSubtotal + liveTax;
  const activeStatus = selected?.status ?? 'DRAFT';

  return (
    <div className="space-y-4">
      {/* Odoo Standardized Control Panel */}
      <div className="mm-card bg-white dark:bg-[#1A2537] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <Space wrap>
          {!inFormView ? (
            <Button size="small" type="primary" shape="round" icon={<PlusOutlined />} onClick={openNewInline}>
              New
            </Button>
          ) : (
            <Button size="small" shape="round" onClick={() => void handleBackToList()}>
              Quotations
            </Button>
          )}
          <span className="text-sm font-bold text-[#111C2D] dark:text-slate-100">
            {inFormView
              ? `/ ${selected?.orderNumber ?? 'New Quotation'}`
              : subTab === 'to-invoice'
              ? 'Orders to Invoice'
              : 'Quotations & Sales Orders'}
          </span>
          {inFormView && (
            <OdooAutosaveControls
              status={saveStatus}
              lastSavedAt={lastSavedAt}
              isNewDraft={isCreatingNew}
              readonly={!isEditable}
              onSaveNow={() => void flushSave(false)}
              onDiscard={handleDiscard}
            />
          )}
          {debugLevel !== 'off' && (
            <Tag color="geekblue" className="font-mono text-[10px]">
              model: sale.order (commercial.sales_orders)
            </Tag>
          )}
        </Space>

        <Space wrap size="small">
          {!inFormView && (
            <>
              <Input.Search
                allowClear
                size="small"
                placeholder="Search SO or customer..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{ width: 210 }}
              />
              <Button
                size="small"
                shape="round"
                type={subTab === 'orders' ? 'primary' : 'default'}
                onClick={() => onChangeSubTab('orders')}
              >
                All ({orders.length})
              </Button>
              <Button
                size="small"
                shape="round"
                type={subTab === 'to-invoice' ? 'primary' : 'default'}
                onClick={() => onChangeSubTab('to-invoice')}
              >
                To Invoice ({orders.filter((o) => o.invoiceStatus === 'TO_INVOICE' && (o.status === 'CONFIRMED' || o.status === 'DELIVERED')).length})
              </Button>
              <div className="inline-flex rounded-full border border-[#E0E6EB] dark:border-slate-700 p-0.5">
                <Button
                  size="small"
                  type={viewMode === 'list' ? 'primary' : 'text'}
                  shape="circle"
                  icon={<UnorderedListOutlined />}
                  onClick={() => setViewMode('list')}
                  title="List View"
                />
                <Button
                  size="small"
                  type={viewMode === 'kanban' ? 'primary' : 'text'}
                  shape="circle"
                  icon={<AppstoreOutlined />}
                  onClick={() => setViewMode('kanban')}
                  title="Kanban View"
                />
              </div>
            </>
          )}
        </Space>
      </div>

      {!inFormView && viewMode === 'list' && (
        <div className="mm-card bg-white dark:bg-[#1A2537] overflow-hidden">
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
              className: 'cursor-pointer hover:bg-[#F8FAFD] dark:hover:bg-slate-800/40'
            })}
            columns={[
              { title: 'Number', dataIndex: 'orderNumber', render: (v) => <span className="font-mono font-bold text-[#00A1FF]">{v}</span> },
              { title: 'Order Date', dataIndex: 'orderDate', render: (v) => <span className="font-mono">{v}</span> },
              { title: 'Customer', dataIndex: 'partnerName', render: (v) => <span className="font-medium">{v}</span> },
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
                    {(row.status === 'CONFIRMED' || row.status === 'DELIVERED') && !row.linkedInvoice && (
                      <Button size="small" type="primary" shape="round" onClick={() => handleCreateInvoice(row.id)}>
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
        </div>
      )}

      {!inFormView && viewMode === 'kanban' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {(['DRAFT', 'CONFIRMED', 'DELIVERED'] as const).map((stage) => {
            const stageOrders = listData.filter((o) => o.status === stage);
            return (
              <div key={stage} className="mm-card bg-white/80 dark:bg-[#1A2537]/80 p-3 space-y-2.5">
                <div className="flex items-center justify-between px-1 pb-2 border-b border-[#E0E6EB] dark:border-slate-700/60">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#5A6A85] dark:text-slate-300">
                    {stage === 'DRAFT' ? 'Quotation (Draft)' : stage === 'CONFIRMED' ? 'Sales Order' : 'Delivered'}
                  </span>
                  <Tag color={STATUS_COLOR[stage]}>{stageOrders.length}</Tag>
                </div>
                {stageOrders.map((ord) => (
                  <div
                    key={ord.id}
                    onClick={() => {
                      setIsCreatingNew(false);
                      setDirtyVersion(0);
                      setSaveStatus('idle');
                      setSelectedId(ord.id);
                    }}
                    className="p-3 rounded-xl bg-white dark:bg-slate-800/80 border border-[#E0E6EB] dark:border-slate-700 hover:border-[#00A1FF] cursor-pointer shadow-xs transition space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-xs text-[#00A1FF]">{ord.orderNumber}</span>
                      <span className="font-mono font-bold text-xs tabular-nums">Rp {formatIDR(ord.grandTotal)}</span>
                    </div>
                    <div className="text-xs font-semibold text-[#111C2D] dark:text-slate-100">{ord.partnerName}</div>
                    <div className="flex items-center justify-between text-[11px] text-[#5A6A85] dark:text-slate-400">
                      <span className="font-mono">{ord.orderDate}</span>
                      {ord.linkedInvoice ? (
                        <Tag color="green" className="m-0 text-[10px]">{ord.linkedInvoice.invoiceNumber}</Tag>
                      ) : ord.status !== 'DRAFT' ? (
                        <Tag color="orange" className="m-0 text-[10px]">{ord.invoiceStatus}</Tag>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}

      {inFormView && (
        <div className="space-y-3 max-w-5xl mx-auto">
          {/* Authentic Odoo Action Bar + Chevron Statusbar above the Sheet */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Space wrap>
              {activeStatus === 'DRAFT' && (
                <Button size="small" type="primary" shape="round" icon={<CheckOutlined />} loading={busy} onClick={() => void handleConfirm()}>
                  Confirm
                </Button>
              )}
              {selected?.deliveryOrder && selected.deliveryOrder.status === 'DRAFT' && (
                <Button size="small" type="primary" shape="round" icon={<TruckOutlined />} loading={busy} onClick={() => void handlePostDelivery(selected.deliveryOrder!.id)}>
                  Post Surat Jalan &amp; Auto-Jurnal
                </Button>
              )}
              {selected && (selected.status === 'CONFIRMED' || selected.status === 'DELIVERED') && !selected.linkedInvoice && (
                <Button size="small" type="primary" shape="round" icon={<FileTextOutlined />} loading={busy} onClick={() => void handleCreateInvoice(selected.id)}>
                  Create Invoice
                </Button>
              )}
              {selected && selected.status !== 'DELIVERED' && selected.status !== 'CANCELLED' && (
                <Button size="small" shape="round" icon={<CloseOutlined />} loading={busy} onClick={() => void handleCancel(selected.id)}>
                  Cancel
                </Button>
              )}
              {selected && (selected.status === 'DRAFT' || selected.status === 'CANCELLED') && (
                <Popconfirm title={`Hapus ${selected.orderNumber}?`} onConfirm={() => void handleDelete(selected.id)}>
                  <Button size="small" danger shape="round" icon={<DeleteOutlined />}>Delete</Button>
                </Popconfirm>
              )}
            </Space>

            <OdooDebugWrap
              model="sale.order"
              field="state"
              type="selection"
              dbTable="commercial.sales_orders"
              dbColumn="status"
              debugLevel={debugLevel}
            >
              <OdooStatusbar
                current={activeStatus}
                stages={[
                  { key: 'DRAFT', label: 'Quotation' },
                  { key: 'CONFIRMED', label: 'Sales Order' },
                  { key: 'DELIVERED', label: 'Delivered' }
                ]}
              />
            </OdooDebugWrap>
          </div>

          {/* Authentic Odoo Elevated Form Paper Sheet */}
          <div className="odoo-form-sheet p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E0E6EB] dark:border-slate-700/60 pb-4">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5A6A85] dark:text-slate-400">
                  Sales Order
                </div>
                <OdooDebugWrap
                  model="sale.order"
                  field="name"
                  type="char"
                  dbTable="commercial.sales_orders"
                  dbColumn="order_number"
                  debugLevel={debugLevel}
                >
                  <h2 className="text-2xl font-bold font-mono text-[#111C2D] dark:text-white m-0">
                    {selected ? selected.orderNumber : 'New Quotation'}
                  </h2>
                </OdooDebugWrap>
              </div>

              {/* Odoo Smart Buttons */}
              <div className="flex flex-wrap gap-2">
                {selected?.deliveryOrder && (
                  <OdooSmartButton
                    icon={<TruckOutlined />}
                    value={selected.deliveryOrder.number}
                    label={`Delivery (${selected.deliveryOrder.status})`}
                    tone="success"
                  />
                )}
                {selected?.linkedInvoice && (
                  <OdooSmartButton
                    icon={<FileTextOutlined />}
                    value={selected.linkedInvoice.invoiceNumber}
                    label={`Invoice (${selected.linkedInvoice.status})`}
                    onClick={onOpenInvoiceInInvoicing}
                    tone="purple"
                  />
                )}
              </div>
            </div>

            {/* Clean 2-Column Odoo Form Group */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-3">
                <div className="space-y-1">
                  <OdooFieldLabel
                    label="Customer"
                    model="sale.order"
                    field="partner_id"
                    type="many2one"
                    relation="res.partner"
                    dbTable="commercial.sales_orders"
                    dbColumn="partner_id"
                    required
                    readonly={!isEditable}
                    help="Pelanggan tujuan Quotation / Sales Order (autosave otomatis)."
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
                    options={customers.map((c) => ({ value: c.id, label: `${c.code} — ${c.name}` }))}
                  />
                </div>

                <div className="space-y-1">
                  <OdooFieldLabel
                    label="Delivery Warehouse"
                    model="sale.order"
                    field="warehouse_id"
                    type="many2one"
                    relation="stock.warehouse"
                    dbTable="commercial.sales_orders"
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
              </div>

              <div className="space-y-3">
                <div className="space-y-1">
                  <OdooFieldLabel
                    label="Order Date"
                    model="sale.order"
                    field="date_order"
                    type="date"
                    dbTable="commercial.sales_orders"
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

                <div className="space-y-1">
                  <OdooFieldLabel
                    label="Invoice Status"
                    model="sale.order"
                    field="invoice_status"
                    type="selection"
                    dbTable="commercial.sales_orders"
                    dbColumn="invoice_status"
                    readonly
                    debugLevel={debugLevel}
                  />
                  <div>
                    <Tag color={selected?.invoiceStatus === 'TO_INVOICE' ? 'orange' : selected?.invoiceStatus === 'INVOICED' ? 'green' : 'default'}>
                      {selected?.invoiceStatus ?? 'NO (Quotation)'}
                    </Tag>
                  </div>
                </div>
              </div>
            </div>

            <Tabs
              items={[
                {
                  key: 'lines',
                  label: debugLevel !== 'off' ? 'Order Lines (order_line)' : 'Order Lines',
                  children: (
                    <>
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
                                model="sale.order.line"
                                field="default_code"
                                type="char (related)"
                                dbTable="inventory.items"
                                dbColumn="sku"
                                readonly
                                debugLevel={debugLevel}
                              />
                            ),
                            width: 110,
                            render: (_, r) => (
                              <span className="font-mono font-bold text-[#00A1FF]">
                                {items.find((i) => i.id === r.itemId)?.sku ?? '-'}
                              </span>
                            )
                          },
                          {
                            title: (
                              <OdooFieldLabel
                                label="Product"
                                model="sale.order.line"
                                field="product_id"
                                type="many2one"
                                relation="product.product"
                                dbTable="commercial.sales_order_lines"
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
                                  className="w-full min-w-[220px]"
                                  value={r.itemId}
                                  onChange={(val) => {
                                    const item = items.find((i) => i.id === val);
                                    setGridLines((prev) =>
                                      prev.map((row, i) =>
                                        i === idx ? { ...row, itemId: val, unitAmount: item?.salesPrice ?? 0 } : row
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
                                model="sale.order.line"
                                field="product_uom_qty"
                                type="float"
                                dbTable="commercial.sales_order_lines"
                                dbColumn="qty"
                                required
                                readonly={!isEditable}
                                debugLevel={debugLevel}
                              />
                            ),
                            width: 115,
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
                                label="Unit Price"
                                model="sale.order.line"
                                field="price_unit"
                                type="monetary"
                                dbTable="commercial.sales_order_lines"
                                dbColumn="unit_price"
                                required
                                readonly={!isEditable}
                                debugLevel={debugLevel}
                              />
                            ),
                            width: 165,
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
                                model="sale.order.line"
                                field="price_subtotal"
                                type="monetary (computed)"
                                dbTable="commercial.sales_order_lines"
                                dbColumn="subtotal"
                                readonly
                                debugLevel={debugLevel}
                              />
                            ),
                            width: 145,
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
                                  width: 44,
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
                        <div className="w-80 p-4 rounded-xl border border-[#E0E6EB] dark:border-slate-700 bg-[#F8FAFD] dark:bg-slate-800/50 font-mono tabular-nums text-xs space-y-1.5">
                          <div className="flex justify-between items-center">
                            <OdooFieldLabel
                              label="Untaxed Amount:"
                              model="sale.order"
                              field="amount_untaxed"
                              type="monetary"
                              dbTable="commercial.sales_orders"
                              dbColumn="subtotal"
                              readonly
                              debugLevel={debugLevel}
                            />
                            <span>Rp {formatIDR(liveSubtotal)}</span>
                          </div>
                          <div className="flex justify-between items-center">
                            <OdooFieldLabel
                              label="PPN (11%):"
                              model="sale.order"
                              field="amount_tax"
                              type="monetary"
                              dbTable="commercial.sales_orders"
                              dbColumn="tax_amount"
                              readonly
                              debugLevel={debugLevel}
                            />
                            <span>Rp {formatIDR(liveTax)}</span>
                          </div>
                          <div className="flex justify-between items-center font-bold text-sm pt-2 border-t border-[#E0E6EB] dark:border-slate-700">
                            <OdooFieldLabel
                              label="Total:"
                              model="sale.order"
                              field="amount_total"
                              type="monetary"
                              dbTable="commercial.sales_orders"
                              dbColumn="grand_total"
                              readonly
                              debugLevel={debugLevel}
                            />
                            <span className="text-[#00A1FF]">Rp {formatIDR(liveGrandTotal)}</span>
                          </div>
                        </div>
                      </div>
                    </>
                  )
                },
                {
                  key: 'info',
                  label: 'Other Info',
                  children: (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                      <div>
                        <OdooFieldLabel
                          label="Order UUID"
                          model="sale.order"
                          field="id"
                          type="uuid"
                          dbTable="commercial.sales_orders"
                          dbColumn="id"
                          readonly
                          debugLevel={debugLevel}
                        />
                        <div className="font-mono mt-1">{selected?.id ?? '(Unsaved New Draft)'}</div>
                      </div>
                      <div>
                        <OdooFieldLabel
                          label="Payment Terms"
                          model="sale.order"
                          field="payment_term_id"
                          type="many2one"
                          readonly
                          debugLevel={debugLevel}
                        />
                        <div className="mt-1">30 Days (Standard Commercial)</div>
                      </div>
                      <div>
                        <OdooFieldLabel
                          label="Delivery Reference"
                          model="sale.order"
                          field="picking_ids"
                          type="one2many"
                          relation="stock.picking"
                          dbTable="commercial.delivery_orders"
                          readonly
                          debugLevel={debugLevel}
                        />
                        <div className="font-mono mt-1">
                          {selected?.deliveryOrder ? `${selected.deliveryOrder.number} (${selected.deliveryOrder.status})` : '-'}
                        </div>
                      </div>
                    </div>
                  )
                }
              ]}
            />
          </div>

          <OdooChatterStrip
            docNumber={selected?.orderNumber ?? 'New Quotation'}
            subtitle={`Document status: ${activeStatus} · Autosave active on Draft`}
          />
        </div>
      )}
    </div>
  );
};
