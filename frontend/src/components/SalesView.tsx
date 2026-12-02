import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { appSettingNumber } from '../appSettings';
import { openReport } from '../reports';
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
  CheckOutlined,
  CloseOutlined,
  DeleteOutlined,
  FileTextOutlined,
  PlusOutlined,
  TruckOutlined,
  PrinterOutlined,
  UndoOutlined
} from '@ant-design/icons';

import { AttachmentsButton } from './AttachmentsButton';
import { salesOrderDoc } from '../printTemplates';
import { apiFetch, formatIDR } from '../api';
import { DebugLevel, Item, Partner, SalesOrderDto, Warehouse } from '../types';
import { PendingRecord, useActiveRecord } from '../openRecord';
import { RecordBreadcrumbs } from './RecordBreadcrumbs';
import { RecordChatter } from './RecordChatter';
import { Many2OneField, Many2OneValue } from './Many2OneLink';
import { openRecord as goToRecord } from '../openRecord';
import { SakaListView } from './SakaViewEngine';
import { SalesAnalysisView, SalesReportMode } from './ReportsViews';
import {
  AutosaveStatus,
  SakaAutosaveControls,
  SakaDebugWrap,
  SakaFieldLabel,
  SakaSmartButton,
  SakaStatusbar
} from './SakaFormKit';

export type SalesSubTab =
  | 'quotations'
  | 'orders'
  | 'to-invoice'
  | 'upsell'
  | 'report'
  | 'report-salesperson'
  | 'report-product'
  | 'report-customer';

const SALES_TITLES: Partial<Record<SalesSubTab, string>> = {
  quotations: 'Quotations',
  orders: 'Sales Orders',
  'to-invoice': 'Orders to Invoice',
  upsell: 'Orders to Upsell'
};

interface Props {
  token: string;
  /** Open this record's form (from openRecord / many2one links). */
  openRecord?: PendingRecord | null;
  subTab: SalesSubTab;
  onChangeSubTab: (t: SalesSubTab) => void;
  orders: SalesOrderDto[];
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
  openRecord: openRecordReq,
  subTab,
  orders,
  partners,
  items,
  warehouses,
  debugLevel,
  onRefresh,
  onMessage
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  useEffect(() => {
    if (!openRecordReq) return;
    setIsCreatingNew(false);
    setSelectedId(openRecordReq.id || null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openRecordReq?.nonce]);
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
  useActiveRecord(inFormView ? selected ? { model: 'sale.order', id: selected.id, label: selected.orderNumber, listLabel: 'Quotations' } : null : null);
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

  const handleCreateInvoice = async (orderId: string, open = false) => {
    setBusy(true);
    try {
      const inv = await apiFetch<{ id: string; invoiceNumber: string; invoiceType: string }>(`/api/sales/orders/${orderId}/create-invoice`, token, { method: 'POST' });
      await onRefresh();
      onMessage(`${inv.invoiceType === 'OUT_REFUND' ? 'Credit note' : 'Invoice'} draft ${inv.invoiceNumber} dibuat. Periksa lalu Post.`);
      if (open) goToRecord('account.move', inv.id);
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

  const handleResetDraft = async (id: string) => {
    setBusy(true);
    try {
      await apiFetch(`/api/sales/orders/${id}/reset-draft`, token, { method: 'POST' });
      await onRefresh();
      onMessage('Dokumen dikembalikan ke status awal.');
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal mereset dokumen.', true);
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

  const liveSubtotal = gridLines.reduce((acc, l) => acc + (Number(l.qty) || 0) * (Number(l.unitAmount) || 0), 0);
  const saleTax = appSettingNumber('sale.tax_rate');
  const liveTax = Math.round((liveSubtotal * saleTax) / 100);
  const liveGrandTotal = liveSubtotal + liveTax;
  const activeStatus = selected?.status ?? 'DRAFT';

  const openRecord = (o: SalesOrderDto) => {
    setIsCreatingNew(false);
    setDirtyVersion(0);
    setSaveStatus('idle');
    setSelectedId(o.id);
  };
  const stageLabel = (o: SalesOrderDto) =>
    o.status === 'DRAFT' ? 'Quotation' : o.status === 'CONFIRMED' ? 'Sales Order' : o.status === 'DELIVERED' ? 'Delivered' : o.status === 'CANCELLED' ? 'Cancelled' : o.status;
  const isToInvoice = (o: SalesOrderDto) =>
    o.invoiceStatus === 'TO_INVOICE' && (o.status === 'CONFIRMED' || o.status === 'DELIVERED');
  const INVOICE_STATUS: Record<string, string> = { TO_INVOICE: 'To Invoice', INVOICED: 'Fully Invoiced', NOTHING: 'Nothing to Invoice' };
  const monthOf = (d: string) => new Date(d).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });

  const isUpsell = (o: SalesOrderDto) =>
    (o.status === 'CONFIRMED' || o.status === 'DELIVERED') && o.lines.some((l) => (l.qtyDelivered ?? 0) > l.qty);

  if (!inFormView && subTab.startsWith('report')) {
    return <SalesAnalysisView orders={orders} mode={subTab as SalesReportMode} onOpenOrder={(id) => goToRecord('sale.order', id)} />;
  }

  if (!inFormView) {
    return (
      <SakaListView<SalesOrderDto>
        key={subTab}
        viewId="sales-orders"
        printDoc={salesOrderDoc}
        printReport={{ model: 'sale.order' }}
        title={SALES_TITLES[subTab] ?? 'Quotations & Orders'}
        records={orders}
        rowKey={(o) => o.id}
        onNew={openNewInline}
        onOpen={openRecord}
        kanbanGroupBy="stage"
        debugTag={debugLevel !== 'off' ? <Tag color="geekblue" className="font-mono text-[10px]">model: sale.order</Tag> : undefined}
        searchFields={[
          { key: 'number', label: 'Order', value: (o) => o.orderNumber },
          { key: 'customer', label: 'Customer', value: (o) => o.partnerName },
          { key: 'product', label: 'Product', value: (o) => o.lines.map((l) => `${l.sku} ${l.itemName}`).join(' ') }
        ]}
        filters={[
          { key: 'quotations', label: 'Quotations', group: 'state', predicate: (o) => o.status === 'DRAFT' || o.status === 'SENT', defaultOn: subTab === 'quotations' },
          { key: 'orders', label: 'Sales Orders', group: 'state', predicate: (o) => o.status === 'CONFIRMED' || o.status === 'DELIVERED', defaultOn: subTab === 'orders' },
          { key: 'cancelled', label: 'Cancelled', group: 'state', predicate: (o) => o.status === 'CANCELLED' },
          { key: 'to_invoice', label: 'To Invoice', group: 'invoice', predicate: isToInvoice, defaultOn: subTab === 'to-invoice' },
          { key: 'invoiced', label: 'Fully Invoiced', group: 'invoice', predicate: (o) => o.invoiceStatus === 'INVOICED' },
          { key: 'upselling', label: 'Upselling Opportunity', group: 'invoice', predicate: isUpsell, defaultOn: subTab === 'upsell' },
          { key: 'this_month', label: 'Bulan ini', group: 'date', predicate: (o) => o.orderDate.slice(0, 7) === new Date().toISOString().slice(0, 7) }
        ]}
        groupBys={[
          { key: 'stage', label: 'Status', value: stageLabel },
          { key: 'customer', label: 'Customer', value: (o) => o.partnerName },
          { key: 'salesperson', label: 'Salesperson', value: (o) => o.salespersonName ?? '—' },
          { key: 'month', label: 'Order Date: Bulan', value: (o) => monthOf(o.orderDate) },
          { key: 'invoice', label: 'Invoice Status', value: (o) => INVOICE_STATUS[o.invoiceStatus ?? 'NOTHING'] ?? 'Nothing to Invoice' }
        ]}
        columns={[
          { key: 'number', title: 'Number', value: (o) => o.orderNumber, render: (o) => <span className="font-mono font-bold text-[#00A1FF]">{o.orderNumber}</span> },
          { key: 'date', title: 'Order Date', value: (o) => o.orderDate, render: (o) => <span className="font-mono">{o.orderDate}</span> },
          { key: 'customer', title: 'Customer', value: (o) => o.partnerName, render: (o) => <span className="font-medium">{o.partnerName}</span> },
          { key: 'untaxed', title: 'Untaxed', align: 'right', optional: 'hide', sum: true, value: (o) => o.subtotal, render: (o) => <span className="font-mono">Rp {formatIDR(o.subtotal)}</span>, formatSum: (n) => `Rp ${formatIDR(n)}` },
          { key: 'total', title: 'Total', align: 'right', sum: true, value: (o) => o.grandTotal, render: (o) => <span className="font-mono font-bold">Rp {formatIDR(o.grandTotal)}</span>, formatSum: (n) => `Rp ${formatIDR(n)}` },
          { key: 'status', title: 'Status', value: (o) => o.status, render: (o) => <Tag color={STATUS_COLOR[o.status] ?? 'default'} className="m-0 rounded-full">{stageLabel(o)}</Tag> },
          {
            key: 'invoice',
            title: 'Invoice Status',
            value: (o) => INVOICE_STATUS[o.invoiceStatus ?? 'NOTHING'] ?? '',
            render: (o) =>
              isToInvoice(o) ? (
                <Tag color="orange" className="m-0">To Invoice</Tag>
              ) : o.invoiceStatus === 'INVOICED' ? (
                <Tag color="green" className="m-0">Fully Invoiced</Tag>
              ) : (
                <span className="text-[#5A6A85] text-xs">—</span>
              )
          }
        ]}
        kanbanCard={(o) => (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-mono font-bold text-xs text-[#00A1FF]">{o.orderNumber}</span>
              <span className="font-mono font-bold text-xs tabular-nums">Rp {formatIDR(o.grandTotal)}</span>
            </div>
            <div className="text-[13px] font-semibold">{o.partnerName}</div>
            <div className="flex items-center justify-between text-[11px] text-[#5A6A85]">
              <span className="font-mono">{o.orderDate}</span>
              {isToInvoice(o) ? (
                <Tag color="orange" className="m-0 text-[10px]">To Invoice</Tag>
              ) : o.invoiceStatus === 'INVOICED' ? (
                <Tag color="green" className="m-0 text-[10px]">Invoiced</Tag>
              ) : null}
            </div>
          </div>
        )}
        actions={[
          {
            key: 'invoice',
            label: 'Create Invoices',
            onClick: async (rows) => {
              const eligible = rows.filter(isToInvoice);
              if (!eligible.length) {
                onMessage('Tidak ada order terpilih yang siap ditagih.', true);
                return;
              }
              for (const r of eligible) await handleCreateInvoice(r.id);
            }
          },
          {
            key: 'delete',
            label: 'Delete (Draft / Cancelled)',
            danger: true,
            confirm: 'Hapus order Draft/Cancelled dari {n} terpilih?',
            onClick: async (rows) => {
              for (const r of rows.filter((x) => x.status === 'DRAFT' || x.status === 'CANCELLED')) await handleDelete(r.id);
            }
          }
        ]}
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Standardized Control Panel */}
      <div className="mm-card bg-white dark:bg-[#1A2537] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <Space wrap>
          {!inFormView ? (
            <Button size="small" type="primary" shape="round" icon={<PlusOutlined />} onClick={openNewInline}>
              New
            </Button>
          ) : (
            <RecordBreadcrumbs rootLabel={'Quotations'} onRoot={() => void handleBackToList()} current={selected?.orderNumber ?? 'New Quotation'} />
          )}
          {!inFormView && (
            <span className="text-sm font-bold text-[#111C2D] dark:text-slate-100">{subTab === 'to-invoice'
              ? 'Orders to Invoice'
              : 'Quotations & Sales Orders'}</span>
          )}
          {inFormView && (
            <SakaAutosaveControls
              status={saveStatus}
              lastSavedAt={lastSavedAt}
              isNewDraft={isCreatingNew}
              readonly={!isEditable}
              onSaveNow={() => void flushSave(false)}
              onDiscard={handleDiscard}
            />
          )}
          {inFormView && selected && (
            <Button size="small" shape="round" icon={<PrinterOutlined />} onClick={() => void openReport('sale.order', [selected.id])}>
              Print
            </Button>
          )}
          {inFormView && selected && (
            <AttachmentsButton token={token} model="sale.order" resId={selected.id} title={selected.orderNumber} onMessage={onMessage} />
          )}
          {debugLevel !== 'off' && (
            <Tag color="geekblue" className="font-mono text-[10px]">
              model: sale.order (commercial.sales_orders)
            </Tag>
          )}
        </Space>

      </div>

      {inFormView && (
        <div className="space-y-3 max-w-5xl mx-auto">
          {/* Action Bar + Chevron Statusbar above the Sheet */}
          <div className="saka-form-header">
            <Space wrap>
              {activeStatus === 'DRAFT' && (
                <Button size="small" type="primary" shape="round" icon={<CheckOutlined />} loading={busy} onClick={() => void handleConfirm()}>
                  Confirm
                </Button>
              )}
              {selected && isToInvoice(selected) && (
                <Button size="small" type="primary" shape="round" icon={<FileTextOutlined />} loading={busy} onClick={() => void handleCreateInvoice(selected.id, true)}>
                  Create Invoice
                </Button>
              )}
              {selected && selected.status !== 'DELIVERED' && selected.status !== 'CANCELLED' && (
                <Button size="small" shape="round" icon={<CloseOutlined />} loading={busy} onClick={() => void handleCancel(selected.id)}>
                  Cancel
                </Button>
              )}
              {selected?.status === 'CANCELLED' && (
                <Button size="small" shape="round" icon={<UndoOutlined />} loading={busy} onClick={() => void handleResetDraft(selected.id)}>
                  Set to Quotation
                </Button>
              )}
              {selected && (selected.status === 'DRAFT' || selected.status === 'CANCELLED') && (
                <Popconfirm title={`Hapus ${selected.orderNumber}?`} onConfirm={() => void handleDelete(selected.id)}>
                  <Button size="small" danger shape="round" icon={<DeleteOutlined />}>Delete</Button>
                </Popconfirm>
              )}
            </Space>

            <SakaDebugWrap
              model="sale.order"
              field="state"
              type="selection"
              dbTable="commercial.sales_orders"
              dbColumn="status"
              debugLevel={debugLevel}
            >
              <SakaStatusbar
                current={activeStatus}
                stages={[
                  { key: 'DRAFT', label: 'Quotation' },
                  { key: 'CONFIRMED', label: 'Sales Order' },
                  { key: 'DELIVERED', label: 'Delivered' }
                ]}
              />
            </SakaDebugWrap>
          </div>

          {/* Elevated Form Paper Sheet */}
          <div className="saka-form-sheet p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E0E6EB] dark:border-slate-700/60 pb-4">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5A6A85] dark:text-slate-400">
                  Sales Order
                </div>
                <SakaDebugWrap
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
                </SakaDebugWrap>
              </div>

              {/* Smart Buttons */}
              <div className="flex flex-wrap gap-2">
                {selected?.deliveryOrder && (
                  <SakaSmartButton
                    icon={<TruckOutlined />}
                    value={(selected.deliveryCount ?? 1) > 1 ? selected.deliveryCount! : selected.deliveryOrder.number}
                    label={(selected.deliveryCount ?? 1) > 1 ? 'Delivery' : `Delivery (${selected.deliveryOrder.status === 'POSTED' ? 'Done' : 'Ready'})`}
                    tone="success"
                    onClick={() => goToRecord('stock.picking.out', selected.deliveryOrder!.id)}
                  />
                )}
                {selected?.linkedInvoice && (
                  <SakaSmartButton
                    icon={<FileTextOutlined />}
                    value={(selected.invoiceCount ?? 1) > 1 ? selected.invoiceCount! : selected.linkedInvoice.invoiceNumber}
                    label={(selected.invoiceCount ?? 1) > 1 ? 'Invoices' : `${selected.linkedInvoice.invoiceType === 'OUT_REFUND' ? 'Credit Note' : 'Invoice'} (${selected.linkedInvoice.status})`}
                    onClick={() => goToRecord('account.move', selected.linkedInvoice!.id)}
                    tone="purple"
                  />
                )}
              </div>
            </div>

            {/* Clean 2-Column Form Group */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-3">
                <div className="space-y-1">
                  <SakaFieldLabel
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
                  <Many2OneField model="res.partner" id={partnerId} label="Customer">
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
                  </Many2OneField>
                </div>

                <div className="space-y-1">
                  <SakaFieldLabel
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
                  <SakaFieldLabel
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
                  <SakaFieldLabel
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
                      {INVOICE_STATUS[selected?.invoiceStatus ?? 'NOTHING'] ?? 'Nothing to Invoice'}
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
                              <SakaFieldLabel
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
                              <SakaFieldLabel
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
                                <Many2OneField model="product.product" id={r.itemId} label="Product">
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
                                </Many2OneField>
                              ) : (
                                <Many2OneValue model="product.product" id={r.itemId}>{items.find((i) => i.id === r.itemId)?.name ?? r.itemId}</Many2OneValue>
                              )
                          },
                          {
                            title: (
                              <SakaFieldLabel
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
                          ...(!isEditable && selected && selected.status !== 'DRAFT'
                            ? [
                                {
                                  title: 'Delivered',
                                  width: 95,
                                  align: 'right' as const,
                                  render: (_: unknown, __: unknown, idx: number) => (
                                    <span className="font-mono tabular-nums text-[#5A6A85]">{selected.lines[idx]?.qtyDelivered ?? 0}</span>
                                  )
                                },
                                {
                                  title: 'Invoiced',
                                  width: 95,
                                  align: 'right' as const,
                                  render: (_: unknown, __: unknown, idx: number) => (
                                    <span className="font-mono tabular-nums text-[#5A6A85]">{selected.lines[idx]?.qtyInvoiced ?? 0}</span>
                                  )
                                }
                              ]
                            : []),
                          {
                            title: (
                              <SakaFieldLabel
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
                              <SakaFieldLabel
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
                            <SakaFieldLabel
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
                            <SakaFieldLabel
                              label={`PPN (${saleTax}%):`}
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
                            <SakaFieldLabel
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
                        <SakaFieldLabel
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
                        <SakaFieldLabel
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
                        <SakaFieldLabel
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

          <RecordChatter token={token} model="sale.order" resId={selected?.id} reloadKey={selected} />
        </div>
      )}
    </div>
  );
};
