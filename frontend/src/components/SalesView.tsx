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
  Tabs,
  Tag
} from 'antd';
import {
  CheckOutlined,
  CloseOutlined,
  DeleteOutlined,
  FileTextOutlined,
  PlusOutlined,
  TruckOutlined
} from '@ant-design/icons';
import { apiFetch, formatIDR } from '../api';
import { DebugLevel, Item, Partner, SalesOrderDto, Warehouse } from '../types';
import {
  AutosaveStatus,
  OdooAutosaveControls,
  OdooDebugWrap,
  OdooFieldLabel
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

  // Synchronize server record -> inline form state when opening or server status changes cleanly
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

  // Debounced Odoo-style autosave on inline draft edits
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
  const statusIndex = (st: string) => (st === 'DRAFT' ? 0 : st === 'CONFIRMED' ? 1 : st === 'DELIVERED' ? 2 : 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-700/30">
        <Space wrap>
          <Button size="small" type="primary" icon={<PlusOutlined />} onClick={openNewInline}>
            New
          </Button>
          <span className="text-base font-bold">
            {subTab === 'to-invoice' ? 'Orders to Invoice (Sales)' : 'Quotations & Sales Orders'}
          </span>
          {debugLevel !== 'off' && <Tag color="geekblue" className="font-mono text-[10px]">model: sale.order (commercial.sales_orders)</Tag>}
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
            onClick={() => { void handleBackToList(); onChangeSubTab('orders'); }}
          >
            All Orders ({orders.length})
          </Button>
          <Button
            size="small"
            type={subTab === 'to-invoice' ? 'primary' : 'default'}
            onClick={() => { void handleBackToList(); onChangeSubTab('to-invoice'); }}
          >
            To Invoice ({orders.filter((o) => o.invoiceStatus === 'TO_INVOICE' && (o.status === 'CONFIRMED' || o.status === 'DELIVERED')).length})
          </Button>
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
            <Space wrap>
              <Button size="small" onClick={() => void handleBackToList()}>← Back to List</Button>
              <OdooDebugWrap
                model="sale.order"
                field="name"
                type="char"
                dbTable="commercial.sales_orders"
                dbColumn="order_number"
                debugLevel={debugLevel}
              >
                <span className="font-mono font-bold">
                  {selected ? selected.orderNumber : 'New Quotation'}
                </span>
              </OdooDebugWrap>
              <OdooDebugWrap
                model="sale.order"
                field="state"
                type="selection"
                dbTable="commercial.sales_orders"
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
                <Button size="small" type="primary" icon={<CheckOutlined />} loading={busy} onClick={() => void handleConfirm()}>
                  Confirm
                </Button>
              )}
              {selected?.deliveryOrder && selected.deliveryOrder.status === 'DRAFT' && (
                <Button size="small" type="primary" icon={<TruckOutlined />} loading={busy} onClick={() => void handlePostDelivery(selected.deliveryOrder!.id)}>
                  Post Surat Jalan &amp; Auto-Jurnal
                </Button>
              )}
              {selected && (selected.status === 'CONFIRMED' || selected.status === 'DELIVERED') && !selected.linkedInvoice && (
                <Button size="small" icon={<FileTextOutlined />} loading={busy} onClick={() => void handleCreateInvoice(selected.id)}>
                  Create Invoice
                </Button>
              )}
              {selected?.linkedInvoice && onOpenInvoiceInInvoicing && (
                <Button size="small" onClick={onOpenInvoiceInInvoicing}>
                  View Invoice ({selected.linkedInvoice.invoiceNumber})
                </Button>
              )}
              {selected && selected.status !== 'DELIVERED' && selected.status !== 'CANCELLED' && (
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
              current={statusIndex(activeStatus)}
              items={[{ title: 'Quotation (Draft)' }, { title: 'Sales Order (Confirmed)' }, { title: 'Delivered' }]}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-5">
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
                help="Pelanggan tujuan Quotation / Sales Order. Perubahan otomatis tersimpan (autosave)."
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
                label="Warehouse"
                model="sale.order"
                field="warehouse_id"
                type="many2one"
                relation="stock.warehouse"
                dbTable="commercial.sales_orders"
                dbColumn="warehouse_id"
                required
                readonly={!isEditable}
                help="Gudang pengiriman barang (menentukan mutasi Surat Jalan)."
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
                label="Order Date"
                model="sale.order"
                field="date_order"
                type="date"
                dbTable="commercial.sales_orders"
                dbColumn="order_date"
                required
                readonly={!isEditable}
                help="Tanggal order/quotation. Otomatis disimpan setelah diubah."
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
                              relation="product.product.sku"
                              dbTable="inventory.items"
                              dbColumn="sku"
                              readonly
                              debugLevel={debugLevel}
                            />
                          ),
                          width: 110,
                          render: (_, r) => {
                            const item = items.find((i) => i.id === r.itemId);
                            return <span className="font-mono font-bold text-indigo-400">{item?.sku ?? '-'}</span>;
                          }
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
                              model="sale.order.line"
                              field="price_subtotal"
                              type="monetary (computed)"
                              dbTable="commercial.sales_order_lines"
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
                        <div className="flex justify-between items-center mt-1">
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
                        <div className="flex justify-between items-center font-bold text-sm pt-2 mt-2 border-t border-slate-700/30">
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
                          <span className="text-indigo-400">Rp {formatIDR(liveGrandTotal)}</span>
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
                        label="Invoice Status"
                        model="sale.order"
                        field="invoice_status"
                        type="selection"
                        dbTable="commercial.sales_orders"
                        dbColumn="invoice_status"
                        readonly
                        debugLevel={debugLevel}
                      />
                      <div className="font-mono mt-1">{selected?.invoiceStatus ?? 'NO'}</div>
                    </div>
                    <div>
                      <OdooFieldLabel
                        label="Delivery Order"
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
        </Card>
      )}
    </div>
  );
};
