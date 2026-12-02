import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { appSettingNumber } from '../appSettings';
import { openReport } from '../reports';
import {
  Button,
  Card,
  Input,
  InputNumber,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag
} from 'antd';
import {
  CheckOutlined,
  CloseOutlined,
  DeleteOutlined,
  InboxOutlined,
  PlusOutlined,
  SplitCellsOutlined,
  PrinterOutlined,
  UndoOutlined,
  FileTextOutlined as BillIcon
} from '@ant-design/icons';

import { AttachmentsButton } from './AttachmentsButton';
import { purchaseOrderDoc } from '../printTemplates';
import { apiFetch, formatIDR } from '../api';
import { DebugLevel, Item, Partner, PurchaseOrderDto, Warehouse } from '../types';
import { PendingRecord, useActiveRecord, openRecord as goToRecord } from '../openRecord';
import { RecordBreadcrumbs } from './RecordBreadcrumbs';
import { RecordChatter } from './RecordChatter';
import { Many2OneField, Many2OneValue } from './Many2OneLink';
import { SakaListView } from './SakaViewEngine';
import { PurchaseAnalysisView } from './ReportsViews';
import {
  AutosaveStatus,
  SakaAutosaveControls,
  SakaDebugWrap,
  SakaFieldLabel,
  SakaSmartButton,
  SakaStatusbar
} from './SakaFormKit';

export type PurchaseSubTab = 'rfq' | 'orders' | 'report';

interface Props {
  token: string;
  subTab?: PurchaseSubTab;
  /** Open this record's form (from openRecord / many2one links). */
  openRecord?: PendingRecord | null;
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
  subTab = 'rfq',
  openRecord: openRecordReq,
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
  useActiveRecord(inFormView ? selected ? { model: 'purchase.order', id: selected.id, label: selected.orderNumber, listLabel: 'Requests for Quotation' } : null : null);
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

  const handleCreateBill = async (orderId: string) => {
    setBusy(true);
    try {
      const bill = await apiFetch<{ id: string; invoiceNumber: string; invoiceType: string }>(`/api/purchase/orders/${orderId}/create-bill`, token, { method: 'POST' });
      await onRefresh();
      onMessage(`${bill.invoiceType === 'IN_REFUND' ? 'Refund' : 'Bill'} draft ${bill.invoiceNumber} dibuat. Periksa lalu Post.`);
      goToRecord('account.move', bill.id);
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal membuat bill.', true);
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

  const handleResetDraft = async (id: string) => {
    setBusy(true);
    try {
      await apiFetch(`/api/purchase/orders/${id}/reset-draft`, token, { method: 'POST' });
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

  const liveSubtotal = gridLines.reduce((acc, l) => acc + (Number(l.qty) || 0) * (Number(l.unitAmount) || 0), 0);
  const purchaseTax = appSettingNumber('purchase.tax_rate');
  const liveTax = Math.round((liveSubtotal * purchaseTax) / 100);
  const liveGrandTotal = liveSubtotal + liveTax;
  const activeStatus = selected?.status ?? 'DRAFT';
  const partnerName = partners.find((p) => p.id === partnerId)?.name ?? selected?.partnerName ?? '-';

  const openRecord = (o: PurchaseOrderDto) => {
    setIsCreatingNew(false);
    setDirtyVersion(0);
    setSaveStatus('idle');
    setSelectedId(o.id);
  };
  const stageLabel = (o: PurchaseOrderDto) =>
    o.status === 'DRAFT' ? 'RFQ' : o.status === 'CONFIRMED' ? 'Purchase Order' : o.status === 'RECEIVED' ? 'Received' : o.status === 'CANCELLED' ? 'Cancelled' : o.status;
  const monthOf = (d: string) => new Date(d).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });

  if (!inFormView && subTab === 'report') return <PurchaseAnalysisView orders={orders} onOpenOrder={(id) => goToRecord('purchase.order', id)} />;

  if (!inFormView) {
    return (
      <SakaListView<PurchaseOrderDto>
        key={subTab}
        viewId="purchase-orders"
        printDoc={purchaseOrderDoc}
        printReport={{ model: 'purchase.order' }}
        title={subTab === 'orders' ? 'Purchase Orders' : 'Requests for Quotation'}
        records={orders}
        rowKey={(o) => o.id}
        onNew={openNewInline}
        onOpen={openRecord}
        kanbanGroupBy="stage"
        debugTag={debugLevel !== 'off' ? <Tag color="geekblue" className="font-mono text-[10px]">model: purchase.order</Tag> : undefined}
        searchFields={[
          { key: 'number', label: 'Reference', value: (o) => o.orderNumber },
          { key: 'vendor', label: 'Vendor', value: (o) => o.partnerName },
          { key: 'product', label: 'Product', value: (o) => o.lines.map((l) => `${l.sku} ${l.itemName}`).join(' ') }
        ]}
        filters={[
          { key: 'rfq', label: 'RFQs', group: 'state', predicate: (o) => o.status === 'DRAFT' || o.status === 'SENT' },
          { key: 'po', label: 'Purchase Orders', group: 'state', predicate: (o) => o.status === 'CONFIRMED' || o.status === 'RECEIVED', defaultOn: subTab === 'orders' },
          { key: 'cancelled', label: 'Cancelled', group: 'state', predicate: (o) => o.status === 'CANCELLED' },
          { key: 'to_receive', label: 'Waiting Receipt', group: 'receipt', predicate: (o) => o.status === 'CONFIRMED' && o.goodsReceipt?.status !== 'POSTED' },
          { key: 'received', label: 'Received', group: 'receipt', predicate: (o) => o.goodsReceipt?.status === 'POSTED' },
          { key: 'this_month', label: 'Bulan ini', group: 'date', predicate: (o) => o.orderDate.slice(0, 7) === new Date().toISOString().slice(0, 7) }
        ]}
        groupBys={[
          { key: 'stage', label: 'Status', value: stageLabel },
          { key: 'vendor', label: 'Vendor', value: (o) => o.partnerName },
          { key: 'month', label: 'Order Date: Bulan', value: (o) => monthOf(o.orderDate) }
        ]}
        columns={[
          { key: 'number', title: 'Reference', value: (o) => o.orderNumber, render: (o) => <span className="font-mono font-bold text-[#00A1FF]">{o.orderNumber}</span> },
          { key: 'date', title: 'Order Date', value: (o) => o.orderDate, render: (o) => <span className="font-mono">{o.orderDate}</span> },
          { key: 'vendor', title: 'Vendor', value: (o) => o.partnerName, render: (o) => <span className="font-medium">{o.partnerName}</span> },
          { key: 'untaxed', title: 'Untaxed', align: 'right', optional: 'hide', sum: true, value: (o) => o.subtotal, render: (o) => <span className="font-mono">Rp {formatIDR(o.subtotal)}</span>, formatSum: (n) => `Rp ${formatIDR(n)}` },
          { key: 'total', title: 'Total', align: 'right', sum: true, value: (o) => o.grandTotal, render: (o) => <span className="font-mono font-bold">Rp {formatIDR(o.grandTotal)}</span>, formatSum: (n) => `Rp ${formatIDR(n)}` },
          { key: 'status', title: 'Status', value: (o) => o.status, render: (o) => <Tag color={STATUS_COLOR[o.status] ?? 'default'} className="m-0 rounded-full">{stageLabel(o)}</Tag> },
          {
            key: 'billing',
            title: 'Billing Status',
            value: (o) => o.billStatus ?? '',
            render: (o) =>
              o.billStatus === 'TO_INVOICE' ? (
                <Tag color="orange" className="m-0">Waiting Bills</Tag>
              ) : o.billStatus === 'INVOICED' ? (
                <Tag color="green" className="m-0">Fully Billed</Tag>
              ) : (
                <span className="text-[#5A6A85] text-xs">—</span>
              )
          },
          {
            key: 'receipt',
            title: 'Receipt',
            value: (o) => o.goodsReceipt?.number ?? '',
            render: (o) =>
              o.goodsReceipt ? (
                <Tag color={o.goodsReceipt.status === 'POSTED' ? 'green' : 'blue'} className="m-0">{o.goodsReceipt.number}</Tag>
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
              {o.goodsReceipt && <Tag color={o.goodsReceipt.status === 'POSTED' ? 'green' : 'blue'} className="m-0 text-[10px]">{o.goodsReceipt.number}</Tag>}
            </div>
          </div>
        )}
        actions={[
          {
            key: 'delete',
            label: 'Delete (Draft / Cancelled)',
            danger: true,
            confirm: 'Hapus RFQ Draft/Cancelled dari {n} terpilih?',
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
      <div className="mm-card bg-white dark:bg-[#1A2537] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <Space wrap>
          {!inFormView ? (
            <Button size="small" type="primary" shape="round" icon={<PlusOutlined />} onClick={openNewInline}>
              New RFQ
            </Button>
          ) : (
            <RecordBreadcrumbs rootLabel={'Requests for Quotation'} onRoot={() => void handleBackToList()} current={selected?.orderNumber ?? 'New RFQ'} />
          )}
          {!inFormView && (
            <span className="text-sm font-bold text-[#111C2D] dark:text-slate-100">{'Requests for Quotation & Purchase Orders'}</span>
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
            <Button size="small" shape="round" icon={<PrinterOutlined />} onClick={() => void openReport('purchase.order', [selected.id])}>
              Print
            </Button>
          )}
          {inFormView && selected && (
            <AttachmentsButton token={token} model="purchase.order" resId={selected.id} title={selected.orderNumber} onMessage={onMessage} />
          )}
          {debugLevel !== 'off' && <Tag color="geekblue" className="font-mono text-[10px]">model: purchase.order (commercial.purchase_orders)</Tag>}
        </Space>

        <Space wrap size="small">
            <Button
              size="small"
              shape="round"
              icon={<SplitCellsOutlined />}
              type={splitView ? 'primary' : 'default'}
              onClick={() => setSplitView((v) => !v)}
            >
              Vendor Proforma Split
            </Button>
        </Space>
      </div>

      {inFormView && (
        <div className={splitView ? 'grid grid-cols-1 lg:grid-cols-12 gap-4' : 'max-w-5xl mx-auto space-y-3'}>
          {splitView && (
            <div className="lg:col-span-5">
              <Card size="small" className="mm-card" title="Live Vendor Proforma Preview">
                <div className="p-4 bg-white text-slate-900 rounded-xl border border-[#E0E6EB] text-xs space-y-3 font-mono">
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
                    <span>GRAND TOTAL (incl. {purchaseTax}% PPN)</span>
                    <span>Rp {formatIDR(liveGrandTotal)}</span>
                  </div>
                </div>
              </Card>
            </div>
          )}

          <div className={splitView ? 'lg:col-span-7 space-y-3' : 'space-y-3'}>
            <div className="saka-form-header">
              <Space wrap>
                {activeStatus === 'DRAFT' && (
                  <Button size="small" type="primary" shape="round" icon={<CheckOutlined />} loading={busy} onClick={() => void handleConfirmPo()}>
                    Confirm Order
                  </Button>
                )}
                {selected?.goodsReceipt && selected.goodsReceipt.status === 'DRAFT' && selected.status !== 'CANCELLED' && (
                  <Button size="small" type="primary" shape="round" icon={<InboxOutlined />} loading={busy} onClick={() => goToRecord('stock.picking.in', selected.goodsReceipt!.id)}>
                    Receive Products
                  </Button>
                )}
                {selected?.billStatus === 'TO_INVOICE' && (
                  <Button size="small" type="primary" shape="round" icon={<BillIcon />} loading={busy} onClick={() => void handleCreateBill(selected.id)}>
                    Create Bill
                  </Button>
                )}
                {selected && selected.status !== 'RECEIVED' && selected.status !== 'CANCELLED' && (
                  <Button size="small" shape="round" icon={<CloseOutlined />} loading={busy} onClick={() => void handleCancel(selected.id)}>
                    Cancel
                  </Button>
                )}
                {selected?.status === 'CANCELLED' && (
                  <Button size="small" shape="round" icon={<UndoOutlined />} loading={busy} onClick={() => void handleResetDraft(selected.id)}>
                    Reset to Draft
                  </Button>
                )}
                {selected && (selected.status === 'DRAFT' || selected.status === 'CANCELLED') && (
                  <Popconfirm title={`Hapus ${selected.orderNumber}?`} onConfirm={() => void handleDelete(selected.id)}>
                    <Button size="small" danger shape="round" icon={<DeleteOutlined />}>Delete</Button>
                  </Popconfirm>
                )}
              </Space>

              <SakaDebugWrap
                model="purchase.order"
                field="state"
                type="selection"
                dbTable="commercial.purchase_orders"
                dbColumn="status"
                debugLevel={debugLevel}
              >
                <SakaStatusbar
                  current={activeStatus}
                  stages={[
                    { key: 'DRAFT', label: 'RFQ' },
                    { key: 'CONFIRMED', label: 'Purchase Order' },
                    { key: 'RECEIVED', label: 'Received' }
                  ]}
                />
              </SakaDebugWrap>
            </div>

            <div className="saka-form-sheet p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E0E6EB] dark:border-slate-700/60 pb-4">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5A6A85] dark:text-slate-400">
                    Request for Quotation
                  </div>
                  <SakaDebugWrap
                    model="purchase.order"
                    field="name"
                    type="char"
                    dbTable="commercial.purchase_orders"
                    dbColumn="order_number"
                    debugLevel={debugLevel}
                  >
                    <h2 className="text-2xl font-bold font-mono text-[#111C2D] dark:text-white m-0">
                      {selected?.orderNumber ?? 'New RFQ'}
                    </h2>
                  </SakaDebugWrap>
                </div>

                <div className="flex flex-wrap gap-2">
                  {selected?.goodsReceipt && (
                    <SakaSmartButton
                      icon={<InboxOutlined />}
                      value={(selected.receiptCount ?? 1) > 1 ? selected.receiptCount! : selected.goodsReceipt.number}
                      label={(selected.receiptCount ?? 1) > 1 ? 'Receipt' : `Receipt (${selected.goodsReceipt.status === 'POSTED' ? 'Done' : 'Ready'})`}
                      tone="success"
                      onClick={() => goToRecord('stock.picking.in', selected.goodsReceipt!.id)}
                    />
                  )}
                  {selected?.linkedBill && (
                    <SakaSmartButton
                      icon={<BillIcon />}
                      value={(selected.billCount ?? 1) > 1 ? selected.billCount! : selected.linkedBill.invoiceNumber}
                      label={(selected.billCount ?? 1) > 1 ? 'Vendor Bills' : `Vendor Bill (${selected.linkedBill.status})`}
                      tone="purple"
                      onClick={() => goToRecord('account.move', selected.linkedBill!.id)}
                    />
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-3">
                  <div className="space-y-1">
                    <SakaFieldLabel
                      label="Vendor"
                      model="purchase.order"
                      field="partner_id"
                      type="many2one"
                      relation="res.partner"
                      dbTable="commercial.purchase_orders"
                      dbColumn="partner_id"
                      required
                      readonly={!isEditable}
                      debugLevel={debugLevel}
                    />
                    <Many2OneField model="res.partner" id={partnerId} label="Vendor">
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
                    </Many2OneField>
                  </div>

                  <div className="space-y-1">
                    <SakaFieldLabel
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
                </div>

                <div className="space-y-3">
                  <div className="space-y-1">
                    <SakaFieldLabel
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
              </div>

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
                    render: (_, r) => <span className="font-mono font-bold text-[#00A1FF]">{items.find((i) => i.id === r.itemId)?.sku ?? '-'}</span>
                  },
                  {
                    title: (
                      <SakaFieldLabel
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
                        <Many2OneField model="product.product" id={r.itemId} label="Product">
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
                        </Many2OneField>
                      ) : (
                        <Many2OneValue model="product.product" id={r.itemId}>{items.find((i) => i.id === r.itemId)?.name ?? r.itemId}</Many2OneValue>
                      )
                  },
                  {
                    title: (
                      <SakaFieldLabel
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
                      <SakaFieldLabel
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
                        model="purchase.order.line"
                        field="price_subtotal"
                        type="monetary (computed)"
                        dbTable="commercial.purchase_order_lines"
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
                <div>
                  <Button size="small" type="link" icon={<PlusOutlined />} onClick={addLine}>
                    Add a line (Alt+N)
                  </Button>
                </div>
              )}

              <div className="flex justify-end">
                <div className="w-80 p-4 rounded-xl border border-[#E0E6EB] dark:border-slate-700 bg-[#F8FAFD] dark:bg-slate-800/50 font-mono tabular-nums text-xs space-y-1.5">
                  <div className="flex justify-between items-center">
                    <SakaFieldLabel label="Untaxed:" model="purchase.order" field="amount_untaxed" type="monetary" dbTable="commercial.purchase_orders" dbColumn="subtotal" readonly debugLevel={debugLevel} />
                    <span>Rp {formatIDR(liveSubtotal)}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <SakaFieldLabel label={`PPN Masukan (${purchaseTax}%):`} model="purchase.order" field="amount_tax" type="monetary" dbTable="commercial.purchase_orders" dbColumn="tax_amount" readonly debugLevel={debugLevel} />
                    <span>Rp {formatIDR(liveTax)}</span>
                  </div>
                  <div className="flex justify-between items-center font-bold text-sm pt-2 border-t border-[#E0E6EB] dark:border-slate-700">
                    <SakaFieldLabel label="Total:" model="purchase.order" field="amount_total" type="monetary" dbTable="commercial.purchase_orders" dbColumn="grand_total" readonly debugLevel={debugLevel} />
                    <span className="text-[#00A1FF]">Rp {formatIDR(liveGrandTotal)}</span>
                  </div>
                </div>
              </div>
            </div>

            <RecordChatter token={token} model="purchase.order" resId={selected?.id} reloadKey={selected} />
          </div>
        </div>
      )}
    </div>
  );
};
