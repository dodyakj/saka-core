import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { openReport } from '../reports';
import {
  Button,
  Drawer,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Radio,
  Select,
  Space,
  Tag
} from 'antd';
import {
  CheckOutlined,
  CloseOutlined,
  DeleteOutlined,
  DollarOutlined,
  DownloadOutlined,
  PlusOutlined,
  PrinterOutlined,
  UndoOutlined
} from '@ant-design/icons';

import { AttachmentsButton } from './AttachmentsButton';
import { invoiceDoc, journalDoc } from '../printTemplates';
import { apiFetch, formatIDR } from '../api';
import { ChartOfAccount, DebugLevel, InvoiceDto, Item, JournalEntryDto, Partner } from '../types';
import { PendingRecord, useActiveRecord, openRecord as goToRecord } from '../openRecord';
import { RecordBreadcrumbs } from './RecordBreadcrumbs';
import { RecordChatter } from './RecordChatter';
import { Many2OneField, RecordLink, ReferenceLink } from './Many2OneLink';
import { EditLine, InvoiceLinesEditor, lineTotal } from './InvoiceLinesEditor';
import { modelFromReference } from '../openRecord';
import { SakaListView } from './SakaViewEngine';
import { InvoiceAnalysisView, InvoicingDashboard, JournalItemsView } from './ReportsViews';
import {
  AutosaveStatus,
  SakaAutosaveControls,
  SakaDebugWrap,
  SakaFieldLabel,
  SakaStatusbar
} from './SakaFormKit';

export type InvoicingSubTab =
  | 'dashboard'
  | 'customer'
  | 'customer_refund'
  | 'vendor'
  | 'vendor_refund'
  | 'payments_in'
  | 'payments_out'
  | 'journals'
  | 'journal_items'
  | 'analysis'
  | 'coa';
export type MoveType = 'OUT_INVOICE' | 'IN_INVOICE' | 'OUT_REFUND' | 'IN_REFUND';
/** list (menu) → document type */
export const TAB_TYPE: Partial<Record<InvoicingSubTab, MoveType>> = {
  customer: 'OUT_INVOICE',
  vendor: 'IN_INVOICE',
  customer_refund: 'OUT_REFUND',
  vendor_refund: 'IN_REFUND'
};
export const TYPE_TAB: Record<string, InvoicingSubTab> = { OUT_INVOICE: 'customer', IN_INVOICE: 'vendor', OUT_REFUND: 'customer_refund', IN_REFUND: 'vendor_refund' };
const TYPE_LIST: Record<MoveType, string> = { OUT_INVOICE: 'Customer Invoices', IN_INVOICE: 'Vendor Bills', OUT_REFUND: 'Credit Notes', IN_REFUND: 'Vendor Refunds' };
const TYPE_ONE: Record<MoveType, string> = { OUT_INVOICE: 'Customer Invoice', IN_INVOICE: 'Vendor Bill', OUT_REFUND: 'Credit Note', IN_REFUND: 'Vendor Refund' };
const PAY_STATE: Record<string, { label: string; color: string }> = {
  not_paid: { label: 'Not Paid', color: 'red' },
  partial: { label: 'Partially Paid', color: 'orange' },
  paid: { label: 'Paid', color: 'green' },
  reversed: { label: 'Reversed', color: 'purple' }
};

interface Props {
  token: string;
  /** Open this record's form (from openRecord / many2one links). */
  openRecord?: PendingRecord | null;
  subTab: InvoicingSubTab;
  onChangeSubTab: (t: InvoicingSubTab) => void;
  invoices: InvoiceDto[];
  partners: Partner[];
  items: Item[];
  accounts: ChartOfAccount[];
  journals: JournalEntryDto[];
  debugLevel: DebugLevel;
  onRefresh: () => Promise<void>;
  onMessage: (msg: string, isError?: boolean) => void;
}

interface PaymentRow {
  id: string;
  number: string;
  paymentType: 'inbound' | 'outbound';
  partnerId: string;
  partnerName: string;
  invoiceId: string;
  invoiceNumber: string;
  invoiceType: string;
  amount: number;
  paymentDate: string;
  memo?: string | null;
  status: string;
  journalName: string;
}

export const InvoicingView: React.FC<Props> = ({
  token,
  openRecord: openRecordReq,
  subTab,
  onChangeSubTab,
  invoices,
  partners,
  items,
  accounts,
  journals,
  debugLevel,
  onRefresh,
  onMessage
}) => {
  const [detailJournal, setDetailJournal] = useState<JournalEntryDto | null>(null);
  const [detailAccount, setDetailAccount] = useState<ChartOfAccount | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  useEffect(() => {
    if (!openRecordReq) return;
    if (openRecordReq.model === 'account.account') {
      // link from a many2one (e.g. product accounts) → COA master, account detail
      setDetailAccount(accounts.find((a) => a.id === openRecordReq.id) ?? null);
      return;
    }
    setIsCreatingNew(false);
    setSelectedId(openRecordReq.id || null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openRecordReq?.nonce]);
  const [busy, setBusy] = useState(false);

  const [partnerId, setPartnerId] = useState('');
  const [invoiceType, setInvoiceType] = useState<MoveType>('OUT_INVOICE');
  const isVendorDoc = invoiceType.startsWith('IN_');
  const docTab = TAB_TYPE[subTab];
  const [payOpen, setPayOpen] = useState(false);
  const [payAmount, setPayAmount] = useState(0);
  const [payDate, setPayDate] = useState(new Date().toISOString().slice(0, 10));
  const [payJournal, setPayJournal] = useState<string | undefined>();
  const [payMemo, setPayMemo] = useState('');
  const [journalsForPay, setJournalsForPay] = useState<{ id: string; code: string; name: string }[]>([]);
  const [refundOpen, setRefundOpen] = useState(false);
  const [refundReason, setRefundReason] = useState('');
  const [refundDate, setRefundDate] = useState(new Date().toISOString().slice(0, 10));
  const [refundMode, setRefundMode] = useState<'draft' | 'full'>('draft');
  const [payments, setPayments] = useState<PaymentRow[] | null>(null);
  const [invoiceDate, setInvoiceDate] = useState(new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
  const [subtotal, setSubtotal] = useState(10_000_000);
  const [taxRate, setTaxRate] = useState(11);
  const [sourceDocument, setSourceDocument] = useState('');
  const [lines, setLines] = useState<EditLine[]>([]);
  const effectiveSubtotal = lines.length ? lines.reduce((a, l) => a + lineTotal(l), 0) : subtotal;

  const [saveStatus, setSaveStatus] = useState<AutosaveStatus>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [dirtyVersion, setDirtyVersion] = useState(0);

  const autosaveTimerRef = useRef<number | null>(null);
  const loadedFormKeyRef = useRef<string | null>(null);
  const lastPersistedSnapshotRef = useRef<string>('');

  const selectedInvoice = useMemo(
    () => invoices.find((i) => i.id === selectedId) ?? null,
    [invoices, selectedId]
  );
  const inFormView = !!docTab && (isCreatingNew || selectedInvoice !== null);
  useActiveRecord(inFormView ? selectedInvoice ? { model: 'account.move', id: selectedInvoice.id, label: selectedInvoice.invoiceNumber, listLabel: TYPE_LIST[selectedInvoice.invoiceType as MoveType] ?? 'Invoices' } : null : null);
  const isEditable = isCreatingNew || selectedInvoice?.status === 'DRAFT';

  const makeSnapshot = useCallback(
    (pId: string, iType: string, iDate: string, dDate: string, sub: number, rate: number, src: string, ls: EditLine[]) =>
      JSON.stringify({
        partnerId: pId,
        invoiceType: iType,
        invoiceDate: iDate,
        dueDate: dDate,
        subtotal: sub,
        taxRatePercent: rate,
        sourceDocument: src,
        lines: ls.map(({ itemId, description, qty, unitPrice }) => ({ itemId: itemId || null, description, qty, unitPrice }))
      }),
    []
  );

  useEffect(() => {
    if (isCreatingNew) return;
    if (!selectedInvoice) {
      loadedFormKeyRef.current = null;
      return;
    }

    const key = `${selectedInvoice.id}:${selectedInvoice.status}`;
    if (loadedFormKeyRef.current !== key || dirtyVersion === 0) {
      const derivedRate =
        selectedInvoice.subtotal > 0 ? Math.round((selectedInvoice.taxAmount / selectedInvoice.subtotal) * 100) : 11;
      setInvoiceType(selectedInvoice.invoiceType as MoveType);
      setPartnerId(selectedInvoice.partnerId);
      setInvoiceDate(selectedInvoice.invoiceDate);
      setDueDate(selectedInvoice.dueDate);
      setSubtotal(selectedInvoice.subtotal);
      setTaxRate(derivedRate);
      setSourceDocument(selectedInvoice.sourceDocument ?? '');
      const loadedLines = (selectedInvoice.lines ?? []).map((l) => ({ key: l.id, itemId: l.itemId, description: l.description, qty: l.qty, uom: l.uom, unitPrice: l.unitPrice }));
      setLines(loadedLines);
      loadedFormKeyRef.current = key;
      lastPersistedSnapshotRef.current = makeSnapshot(
        selectedInvoice.partnerId,
        selectedInvoice.invoiceType,
        selectedInvoice.invoiceDate,
        selectedInvoice.dueDate,
        selectedInvoice.subtotal,
        derivedRate,
        selectedInvoice.sourceDocument ?? '',
        loadedLines
      );
      if (dirtyVersion === 0 && saveStatus !== 'saved') {
        setSaveStatus('idle');
      }
    }
  }, [selectedInvoice, isCreatingNew, dirtyVersion, makeSnapshot, saveStatus]);

  const clearPendingTimer = () => {
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
  };

  const flushSave = useCallback(
    async (silent = true): Promise<string | null> => {
      clearPendingTimer();
      if (!isEditable) return selectedInvoice?.id ?? null;
      if (!partnerId || effectiveSubtotal <= 0) {
        if (!silent) onMessage('Pilih partner dan masukkan subtotal > 0.', true);
        return selectedInvoice?.id ?? null;
      }

      const snapshot = makeSnapshot(partnerId, invoiceType, invoiceDate, dueDate, effectiveSubtotal, taxRate, sourceDocument, lines);
      const payloadObj = JSON.parse(snapshot);
      if (!isCreatingNew && selectedInvoice && snapshot === lastPersistedSnapshotRef.current) {
        setDirtyVersion(0);
        setSaveStatus('saved');
        return selectedInvoice.id;
      }

      setSaveStatus('saving');
      try {
        let targetId = selectedInvoice?.id ?? null;
        if (isCreatingNew) {
          const created = await apiFetch<{ id: string }>('/api/invoicing/invoices', token, {
            method: 'POST',
            body: JSON.stringify(payloadObj)
          });
          targetId = created.id;
          lastPersistedSnapshotRef.current = snapshot;
          loadedFormKeyRef.current = `${created.id}:DRAFT`;
          setSelectedId(created.id);
          setIsCreatingNew(false);
          if (!silent) onMessage('Faktur / Bill draft dibuat & tersimpan.');
        } else if (selectedInvoice) {
          await apiFetch(`/api/invoicing/invoices/${selectedInvoice.id}`, token, {
            method: 'PUT',
            body: JSON.stringify(payloadObj)
          });
          lastPersistedSnapshotRef.current = snapshot;
          if (!silent) onMessage(`Faktur ${selectedInvoice.invoiceNumber} disimpan.`);
        }

        setDirtyVersion(0);
        setSaveStatus('saved');
        setLastSavedAt(new Date().toLocaleTimeString('id-ID', { hour12: false }));
        await onRefresh();
        return targetId;
      } catch (err) {
        setSaveStatus('error');
        onMessage(err instanceof Error ? err.message : 'Gagal autosave faktur.', true);
        return null;
      }
    },
    [
      isEditable,
      partnerId,
      effectiveSubtotal,
      lines,
      makeSnapshot,
      invoiceType,
      invoiceDate,
      dueDate,
      taxRate,
      sourceDocument,
      isCreatingNew,
      selectedInvoice,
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

  useEffect(() => {
    if (!inFormView || !isEditable) return;
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void flushSave(false);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [inFormView, isEditable, flushSave]);

  const openNewInline = (type: MoveType) => {
    clearPendingTimer();
    setSelectedId(null);
    setIsCreatingNew(true);
    loadedFormKeyRef.current = 'new';
    lastPersistedSnapshotRef.current = '';
    setInvoiceType(type);
    const matchingPartners = partners.filter((p) => (type.startsWith('OUT_') ? p.isCustomer : p.isSupplier));
    setPartnerId(matchingPartners[0]?.id ?? partners[0]?.id ?? '');
    setInvoiceDate(new Date().toISOString().slice(0, 10));
    setDueDate(new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
    setSubtotal(10_000_000);
    setLines([]);
    setTaxRate(11);
    setSourceDocument('');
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
    if (selectedInvoice) {
      const derivedRate =
        selectedInvoice.subtotal > 0 ? Math.round((selectedInvoice.taxAmount / selectedInvoice.subtotal) * 100) : 11;
      setPartnerId(selectedInvoice.partnerId);
      setInvoiceDate(selectedInvoice.invoiceDate);
      setDueDate(selectedInvoice.dueDate);
      setSubtotal(selectedInvoice.subtotal);
      setTaxRate(derivedRate);
      setSourceDocument(selectedInvoice.sourceDocument ?? '');
      setLines((selectedInvoice.lines ?? []).map((l) => ({ key: l.id, itemId: l.itemId, description: l.description, qty: l.qty, uom: l.uom, unitPrice: l.unitPrice })));
      setDirtyVersion(0);
      setSaveStatus('idle');
    }
  };

  const handleAction = async (action: 'post' | 'pay' | 'cancel' | 'reset-draft') => {
    setBusy(true);
    try {
      let targetId = selectedInvoice?.id ?? null;
      if ((action === 'post' || action === 'cancel') && (isCreatingNew || dirtyVersion > 0)) {
        targetId = await flushSave(true);
      }
      if (!targetId) {
        onMessage('Simpan faktur terlebih dahulu.', true);
        return;
      }
      await apiFetch(`/api/invoicing/invoices/${targetId}/${action}`, token, { method: 'POST' });
      setDirtyVersion(0);
      await onRefresh();
      onMessage(
        action === 'post'
          ? 'Faktur di-posting & jurnal terbentuk.'
          : action === 'pay'
          ? 'Pembayaran dicatat (Status: PAID).'
          : action === 'reset-draft'
          ? 'Faktur dikembalikan ke Draft (jurnal dibalik bila sudah diposting).'
          : 'Faktur dibatalkan.'
      );
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Aksi gagal.', true);
    } finally {
      setBusy(false);
    }
  };

  // ---- payments & credit notes ----
  const openPayment = async () => {
    if (!selectedInvoice) return;
    setPayAmount(Math.round((selectedInvoice.amountResidual ?? selectedInvoice.grandTotal) * 100) / 100);
    setPayDate(new Date().toISOString().slice(0, 10));
    setPayMemo(selectedInvoice.invoiceNumber);
    setPayOpen(true);
    try {
      const js = await apiFetch<{ id: string; code: string; name: string }[]>('/api/invoicing/payment-journals', token);
      setJournalsForPay(js);
      setPayJournal((j) => j ?? js[0]?.id);
    } catch {
      setJournalsForPay([]);
    }
  };

  const submitPayment = async () => {
    if (!selectedInvoice) return;
    setBusy(true);
    try {
      const r = await apiFetch<{ number: string }>(`/api/invoicing/invoices/${selectedInvoice.id}/payments`, token, {
        method: 'POST',
        body: JSON.stringify({ amount: payAmount, paymentDate: payDate, accountId: payJournal ?? null, memo: payMemo })
      });
      setPayOpen(false);
      await onRefresh();
      onMessage(`Pembayaran ${r.number} tercatat.`);
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal mencatat pembayaran.', true);
    } finally {
      setBusy(false);
    }
  };

  const submitRefund = async () => {
    if (!selectedInvoice) return;
    setBusy(true);
    try {
      const r = await apiFetch<{ id: string; invoiceNumber: string }>(`/api/invoicing/invoices/${selectedInvoice.id}/reverse`, token, {
        method: 'POST',
        body: JSON.stringify({ reason: refundReason, date: refundDate, post: refundMode === 'full' })
      });
      setRefundOpen(false);
      await onRefresh();
      onMessage(refundMode === 'full' ? `${r.invoiceNumber} diposting dan mengimbangi faktur.` : `${r.invoiceNumber} dibuat sebagai Draft.`);
      goToRecord('account.move', r.id); // switches to Credit Notes / Refunds and opens it
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal membuat credit note.', true);
    } finally {
      setBusy(false);
    }
  };

  const loadPayments = useCallback(async () => {
    try {
      setPayments(await apiFetch<PaymentRow[]>('/api/invoicing/payments', token));
    } catch {
      setPayments([]);
    }
  }, [token]);
  useEffect(() => {
    if (subTab === 'payments_in' || subTab === 'payments_out') void loadPayments();
  }, [subTab, loadPayments, invoices]);

  const cancelPayment = async (id: string) => {
    setBusy(true);
    try {
      await apiFetch(`/api/invoicing/payments/${id}/cancel`, token, { method: 'POST' });
      await onRefresh();
      await loadPayments();
      onMessage('Pembayaran dibatalkan; tagihan terbuka lagi.');
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal membatalkan pembayaran.', true);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    clearPendingTimer();
    setBusy(true);
    try {
      await apiFetch(`/api/invoicing/invoices/${id}`, token, { method: 'DELETE' });
      if (selectedId === id) {
        setSelectedId(null);
        setIsCreatingNew(false);
      }
      await onRefresh();
      onMessage('Faktur berhasil dihapus.');
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal menghapus faktur.', true);
    } finally {
      setBusy(false);
    }
  };

  const handleSafeCsvExport = async () => {
    try {
      const res = await fetch('/api/invoicing/export/journals.csv', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Ekspor CSV gagal');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'saka-invoicing-journals.csv';
      a.click();
      URL.revokeObjectURL(url);
      onMessage('Ekspor CSV aman selesai.');
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Ekspor gagal.', true);
    }
  };

  const liveTaxAmount = Math.round(effectiveSubtotal * (taxRate / 100));
  const liveGrandTotal = effectiveSubtotal + liveTaxAmount;
  const activeStatus = selectedInvoice?.status ?? 'DRAFT';

  return (
    <div className="space-y-4">
      {inFormView && (
      <div className="mm-card bg-white dark:bg-[#1A2537] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <Space wrap>
          {!inFormView ? (
            <Button
              size="small"
              type="primary"
              shape="round"
              icon={<PlusOutlined />}
              onClick={() => openNewInline(docTab ?? 'OUT_INVOICE')}
            >
              New {TYPE_ONE[docTab ?? 'OUT_INVOICE']}
            </Button>
          ) : (
            <RecordBreadcrumbs rootLabel={TYPE_LIST[docTab ?? 'OUT_INVOICE']} onRoot={() => void handleBackToList()} current={selectedInvoice?.invoiceNumber ?? 'New Draft'} />
          )}
          {!inFormView && (
            <span className="text-sm font-bold text-[#111C2D] dark:text-slate-100">{'Invoicing (SAKA Core — Free)'}</span>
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
          {inFormView && selectedInvoice && (
            <Button size="small" shape="round" icon={<PrinterOutlined />} onClick={() => void openReport('account.move', [selectedInvoice.id])}>
              Print
            </Button>
          )}
          {inFormView && selectedInvoice && (
            <AttachmentsButton token={token} model="account.move" resId={selectedInvoice.id} title={selectedInvoice.invoiceNumber} onMessage={onMessage} />
          )}
          {debugLevel !== 'off' && <Tag color="geekblue" className="font-mono text-[10px]">model: account.move (commercial.invoices)</Tag>}
        </Space>

      </div>
      )}

      {docTab && !inFormView && (
        <SakaListView<InvoiceDto>
          key={subTab}
          viewId={`invoicing-${subTab}`}
          printDoc={invoiceDoc}
          printReport={{ model: 'account.move' }}
          title={TYPE_LIST[docTab]}
          records={invoices.filter((i) => i.invoiceType === docTab)}
          rowKey={(i) => i.id}
          onNew={() => openNewInline(docTab)}
          onOpen={(i) => {
            setIsCreatingNew(false);
            setDirtyVersion(0);
            setSaveStatus('idle');
            setSelectedId(i.id);
          }}
          kanbanGroupBy="status"
          debugTag={debugLevel !== 'off' ? <Tag color="geekblue" className="font-mono text-[10px]">model: account.move</Tag> : undefined}
          searchFields={[
            { key: 'number', label: 'Number', value: (i) => i.invoiceNumber },
            { key: 'partner', label: docTab?.startsWith('IN_') ? 'Vendor' : 'Customer', value: (i) => i.partnerName },
            { key: 'source', label: 'Source Document', value: (i) => i.sourceDocument }
          ]}
          filters={[
            { key: 'draft', label: 'Draft', group: 'state', predicate: (i) => i.status === 'DRAFT' },
            { key: 'posted', label: 'Posted', group: 'state', predicate: (i) => i.status === 'POSTED' },
            { key: 'cancelled', label: 'Cancelled', group: 'state', predicate: (i) => i.status === 'CANCELLED' },
            { key: 'unpaid', label: 'Not Paid', group: 'pay', predicate: (i) => i.status === 'POSTED' && i.paymentState !== 'partial' },
            { key: 'partial', label: 'Partially Paid', group: 'pay', predicate: (i) => i.paymentState === 'partial' },
            { key: 'paid', label: 'Paid', group: 'pay', predicate: (i) => i.status === 'PAID' },
            { key: 'overdue', label: 'Overdue', group: 'due', predicate: (i) => i.status === 'POSTED' && i.dueDate < new Date().toISOString().slice(0, 10) }
          ]}
          groupBys={[
            { key: 'status', label: 'Status', value: (i) => i.status },
            { key: 'partner', label: docTab?.startsWith('IN_') ? 'Vendor' : 'Customer', value: (i) => i.partnerName },
            { key: 'month', label: 'Invoice Date: Bulan', value: (i) => new Date(i.invoiceDate).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' }) },
            { key: 'due', label: 'Due Date', value: (i) => i.dueDate }
          ]}
          columns={[
            { key: 'number', title: 'Number', value: (i) => i.invoiceNumber, render: (i) => <span className="font-mono font-bold text-[#00A1FF]">{i.invoiceNumber}</span> },
            { key: 'partner', title: docTab?.startsWith('IN_') ? 'Vendor' : 'Customer', value: (i) => i.partnerName, render: (i) => <span className="font-medium">{i.partnerName}</span> },
            { key: 'date', title: 'Invoice Date', value: (i) => i.invoiceDate, render: (i) => <span className="font-mono">{i.invoiceDate}</span> },
            {
              key: 'due',
              title: 'Due Date',
              value: (i) => i.dueDate,
              render: (i) => (
                <span className={`font-mono ${i.status === 'POSTED' && i.dueDate < new Date().toISOString().slice(0, 10) ? 'text-red-500 font-semibold' : ''}`}>{i.dueDate}</span>
              )
            },
            { key: 'source', title: 'Source', optional: 'show', value: (i) => i.sourceDocument ?? '', render: (i) => <span className="font-mono text-xs">{i.sourceDocument || '—'}</span> },
            { key: 'untaxed', title: 'Tax Excluded', align: 'right', optional: 'hide', sum: true, value: (i) => i.subtotal, render: (i) => <span className="font-mono">Rp {formatIDR(i.subtotal)}</span>, formatSum: (n) => `Rp ${formatIDR(n)}` },
            { key: 'tax', title: 'Tax', align: 'right', optional: 'hide', sum: true, value: (i) => i.taxAmount, render: (i) => <span className="font-mono">Rp {formatIDR(i.taxAmount)}</span>, formatSum: (n) => `Rp ${formatIDR(n)}` },
            { key: 'total', title: 'Total', align: 'right', sum: true, value: (i) => i.grandTotal, render: (i) => <span className="font-mono font-bold">Rp {formatIDR(i.grandTotal)}</span>, formatSum: (n) => `Rp ${formatIDR(n)}` },
            {
              key: 'status',
              title: 'Status',
              value: (i) => i.status,
              render: (i) => (
                <Tag
                  className="m-0 rounded-full"
                  color={i.status === 'DRAFT' ? 'default' : i.status === 'CANCELLED' ? 'default' : PAY_STATE[i.paymentState ?? 'not_paid']?.color}
                >
                  {i.status === 'DRAFT' ? 'Draft' : i.status === 'CANCELLED' ? 'Cancelled' : PAY_STATE[i.paymentState ?? 'not_paid']?.label}
                </Tag>
              )
            }
          ]}
          kanbanCard={(i) => (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-xs text-[#00A1FF]">{i.invoiceNumber}</span>
                <span className="font-mono font-bold text-xs">Rp {formatIDR(i.grandTotal)}</span>
              </div>
              <div className="text-[13px] font-semibold">{i.partnerName}</div>
              <div className="flex items-center justify-between text-[11px] text-[#5A6A85]">
                <span className="font-mono">Due {i.dueDate}</span>
                <Tag className="m-0 text-[10px]" color={i.status === 'PAID' ? 'green' : i.status === 'POSTED' ? 'blue' : 'default'}>{i.status}</Tag>
              </div>
            </div>
          )}
          actions={[
            {
              key: 'delete',
              label: 'Delete (Draft / Cancelled)',
              danger: true,
              confirm: 'Hapus faktur Draft/Cancelled dari {n} terpilih?',
              onClick: async (rows) => {
                for (const r of rows.filter((x) => x.status === 'DRAFT' || x.status === 'CANCELLED')) await handleDelete(r.id);
              }
            }
          ]}
        />
      )}

      {inFormView && (
        <div className="max-w-5xl mx-auto space-y-3">
          <div className="saka-form-header">
            <Space wrap>
              {activeStatus === 'DRAFT' && (
                <Button size="small" type="primary" shape="round" icon={<CheckOutlined />} loading={busy} onClick={() => void handleAction('post')}>
                  Post
                </Button>
              )}
              {selectedInvoice?.status === 'POSTED' && (selectedInvoice.amountResidual ?? selectedInvoice.grandTotal) > 0 && (
                <Button size="small" type="primary" shape="round" icon={<DollarOutlined />} loading={busy} onClick={() => void openPayment()}>
                  Register Payment
                </Button>
              )}
              {selectedInvoice && (selectedInvoice.status === 'POSTED' || selectedInvoice.status === 'PAID') && !selectedInvoice.invoiceType.endsWith('REFUND') && (
                <Button
                  size="small"
                  shape="round"
                  icon={<UndoOutlined />}
                  onClick={() => {
                    setRefundReason('');
                    setRefundDate(new Date().toISOString().slice(0, 10));
                    setRefundMode(selectedInvoice.status === 'POSTED' && selectedInvoice.paymentState === 'not_paid' ? 'full' : 'draft');
                    setRefundOpen(true);
                  }}
                >
                  {selectedInvoice.invoiceType === 'IN_INVOICE' ? 'Add Refund' : 'Add Credit Note'}
                </Button>
              )}
              {selectedInvoice && selectedInvoice.status !== 'PAID' && selectedInvoice.status !== 'CANCELLED' && (
                <Button size="small" shape="round" icon={<CloseOutlined />} loading={busy} onClick={() => void handleAction('cancel')}>
                  Cancel
                </Button>
              )}
              {selectedInvoice && (selectedInvoice.status === 'POSTED' || selectedInvoice.status === 'CANCELLED') && (
                <Popconfirm
                  title="Kembalikan ke Draft?"
                  description={selectedInvoice.status === 'POSTED' ? 'Jurnal faktur akan dibalik otomatis.' : undefined}
                  onConfirm={() => void handleAction('reset-draft')}
                >
                  <Button size="small" shape="round" icon={<UndoOutlined />} loading={busy}>
                    Reset to Draft
                  </Button>
                </Popconfirm>
              )}
              {selectedInvoice && (selectedInvoice.status === 'DRAFT' || selectedInvoice.status === 'CANCELLED') && (
                <Popconfirm title="Hapus faktur ini?" onConfirm={() => void handleDelete(selectedInvoice.id)}>
                  <Button size="small" danger shape="round" icon={<DeleteOutlined />}>Delete</Button>
                </Popconfirm>
              )}
            </Space>

            <SakaDebugWrap
              model="account.move"
              field="state"
              type="selection"
              dbTable="commercial.invoices"
              dbColumn="status"
              debugLevel={debugLevel}
            >
              <SakaStatusbar
                current={activeStatus}
                stages={[
                  { key: 'DRAFT', label: 'Draft' },
                  { key: 'POSTED', label: 'Posted' },
                  { key: 'PAID', label: 'Paid' }
                ]}
              />
            </SakaDebugWrap>
          </div>

          <div className="saka-form-sheet p-6 space-y-5">
            <div className="border-b border-[#E0E6EB] dark:border-slate-700/60 pb-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5A6A85] dark:text-slate-400">
                {TYPE_ONE[invoiceType]}
              </div>
              <SakaDebugWrap
                model="account.move"
                field="name"
                type="char"
                dbTable="commercial.invoices"
                dbColumn="invoice_number"
                debugLevel={debugLevel}
              >
                <h2 className="text-2xl font-bold font-mono text-[#111C2D] dark:text-white m-0">
                  {selectedInvoice ? selectedInvoice.invoiceNumber : `New ${TYPE_ONE[invoiceType]}`}
                </h2>
              </SakaDebugWrap>
              {selectedInvoice && (selectedInvoice.status === 'POSTED' || selectedInvoice.status === 'PAID') && (
                <Tag className="mt-2" color={PAY_STATE[selectedInvoice.paymentState ?? 'not_paid']?.color}>
                  {PAY_STATE[selectedInvoice.paymentState ?? 'not_paid']?.label}
                </Tag>
              )}
              {selectedInvoice?.reversedEntryId && (
                <div className="mt-2 text-[13px] text-[#5A6A85]">
                  Reversal of{' '}
                  <RecordLink onOpen={() => goToRecord('account.move', selectedInvoice.reversedEntryId!)}>
                    {selectedInvoice.reversedEntryNumber ?? 'invoice'}
                  </RecordLink>
                  {selectedInvoice.ref ? ` — ${selectedInvoice.ref}` : ''}
                </div>
              )}
              {(selectedInvoice?.creditNotes?.length ?? 0) > 0 && (
                <div className="mt-1 text-[13px] text-[#5A6A85] flex flex-wrap gap-2">
                  Credit notes:
                  {selectedInvoice!.creditNotes!.map((c) => (
                    <RecordLink key={c.id} onOpen={() => goToRecord('account.move', c.id)}>
                      {c.invoiceNumber} ({c.status})
                    </RecordLink>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-3">
                <div className="space-y-1">
                  <SakaFieldLabel
                    label={isVendorDoc ? 'Vendor' : 'Customer'}
                    model="account.move"
                    field="partner_id"
                    type="many2one"
                    relation="res.partner"
                    dbTable="commercial.invoices"
                    dbColumn="partner_id"
                    required
                    readonly={!isEditable}
                    debugLevel={debugLevel}
                  />
                  <Many2OneField model="res.partner" id={partnerId} label="Partner">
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
                      options={partners.map((p) => ({ value: p.id, label: `${p.code} — ${p.name}` }))}
                    />
                  </Many2OneField>
                </div>

                <div className="space-y-1">
                  <SakaFieldLabel
                    label="Untaxed Subtotal (IDR)"
                    model="account.move"
                    field="amount_untaxed"
                    type="monetary"
                    dbTable="commercial.invoices"
                    dbColumn="subtotal"
                    required
                    readonly={!isEditable}
                    debugLevel={debugLevel}
                  />
                  <InputNumber
                    className="w-full font-mono"
                    min={1}
                    disabled={!isEditable || lines.length > 0}
                    title={lines.length > 0 ? 'Dihitung dari Invoice Lines' : undefined}
                    value={effectiveSubtotal}
                    formatter={(val) => `${val ?? ''}`.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}
                    parser={(val) => Number((val ?? '').replace(/\./g, '').replace(/[^\d-]/g, '') || 0)}
                    onChange={(v) => {
                      setSubtotal(Number(v ?? 0));
                      markDirty();
                    }}
                  />
                </div>

                <div className="space-y-1">
                  <SakaFieldLabel
                    label="Source Document"
                    model="account.move"
                    field="invoice_origin"
                    type="char"
                    dbTable="commercial.invoices"
                    dbColumn="source_document"
                    readonly={!isEditable}
                    debugLevel={debugLevel}
                  />
                  {!isEditable && sourceDocument ? (
                    <div className="saka-m2o-readonly">
                      <ReferenceLink token={token} reference={sourceDocument} onMessage={onMessage} />
                      {!modelFromReference(sourceDocument) && sourceDocument}
                    </div>
                  ) : (
                  <div className="flex flex-col gap-1">
                    <Input
                      disabled={!isEditable}
                      value={sourceDocument}
                      placeholder="SO/2026/12/0001"
                      onChange={(e) => {
                        setSourceDocument(e.target.value);
                        markDirty();
                      }}
                    />
                    <span className="text-[12px]"><ReferenceLink token={token} reference={sourceDocument} onMessage={onMessage} /></span>
                  </div>
                  )}
                </div>
              </div>

              <div className="space-y-3">
                <div className="space-y-1">
                  <SakaFieldLabel
                    label="Invoice / Bill Date"
                    model="account.move"
                    field="invoice_date"
                    type="date"
                    dbTable="commercial.invoices"
                    dbColumn="invoice_date"
                    required
                    readonly={!isEditable}
                    debugLevel={debugLevel}
                  />
                  <Input
                    type="date"
                    disabled={!isEditable}
                    value={invoiceDate}
                    onChange={(e) => {
                      setInvoiceDate(e.target.value);
                      markDirty();
                    }}
                  />
                </div>

                <div className="space-y-1">
                  <SakaFieldLabel
                    label="Due Date"
                    model="account.move"
                    field="invoice_date_due"
                    type="date"
                    dbTable="commercial.invoices"
                    dbColumn="due_date"
                    required
                    readonly={!isEditable}
                    debugLevel={debugLevel}
                  />
                  <Input
                    type="date"
                    disabled={!isEditable}
                    value={dueDate}
                    onChange={(e) => {
                      setDueDate(e.target.value);
                      markDirty();
                    }}
                  />
                </div>

                <div className="space-y-1">
                  <SakaFieldLabel
                    label="PPN (%)"
                    model="account.move"
                    field="tax_rate"
                    type="float"
                    dbTable="commercial.invoices"
                    dbColumn="tax_amount"
                    readonly={!isEditable}
                    debugLevel={debugLevel}
                  />
                  <InputNumber
                    className="w-full font-mono"
                    min={0}
                    max={20}
                    disabled={!isEditable}
                    value={taxRate}
                    onChange={(v) => {
                      setTaxRate(Number(v ?? 0));
                      markDirty();
                    }}
                  />
                </div>
              </div>
            </div>

            <InvoiceLinesEditor
              lines={lines}
              items={items}
              editable={isEditable}
              vendor={isVendorDoc}
              taxRate={taxRate}
              debug={debugLevel !== 'off'}
              onChange={(ls) => {
                setLines(ls);
                markDirty();
              }}
            />

            <div className="flex justify-end">
              <div className="w-80 p-4 rounded-xl border border-[#E0E6EB] dark:border-slate-700 bg-[#F8FAFD] dark:bg-slate-800/50 font-mono tabular-nums text-xs space-y-1.5">
                <div className="flex justify-between items-center">
                  <SakaFieldLabel label="Untaxed Amount:" model="account.move" field="amount_untaxed" type="monetary" readonly debugLevel={debugLevel} />
                  <span>Rp {formatIDR(effectiveSubtotal)}</span>
                </div>
                <div className="flex justify-between items-center">
                  <SakaFieldLabel label={`PPN (${taxRate}%):`} model="account.move" field="amount_tax" type="monetary" dbTable="commercial.invoices" dbColumn="tax_amount" readonly debugLevel={debugLevel} />
                  <span>Rp {formatIDR(liveTaxAmount)}</span>
                </div>
                <div className="flex justify-between items-center font-bold text-sm pt-2 border-t border-[#E0E6EB] dark:border-slate-700">
                  <SakaFieldLabel label="Grand Total:" model="account.move" field="amount_total" type="monetary" dbTable="commercial.invoices" dbColumn="grand_total" readonly debugLevel={debugLevel} />
                  <span className="text-[#00A1FF]">Rp {formatIDR(liveGrandTotal)}</span>
                </div>
                {selectedInvoice?.payments?.map((p) => (
                  <div key={p.id} className="flex justify-between items-center italic text-[#5A6A85]">
                    <span>Paid on {p.paymentDate}</span>
                    <span>Rp {formatIDR(p.amount)}</span>
                  </div>
                ))}
                {selectedInvoice && (selectedInvoice.status === 'POSTED' || selectedInvoice.status === 'PAID') && (
                  <>
                    {(selectedInvoice.creditNotes ?? []).filter((c) => (c.applied ?? 0) > 0).map((c) => (
                      <div key={c.id} className="flex justify-between items-center italic text-[#5A6A85]">
                        <span>Reversed by {c.invoiceNumber}</span>
                        <span>Rp {formatIDR(c.applied ?? 0)}</span>
                      </div>
                    ))}
                    <div className="flex justify-between items-center font-bold text-sm pt-2 border-t border-[#E0E6EB] dark:border-slate-700">
                      <span>Amount Due:</span>
                      <span className={(selectedInvoice.amountResidual ?? 0) > 0 ? 'text-rose-600' : 'text-[#00A994]'}>Rp {formatIDR(selectedInvoice.amountResidual ?? 0)}</span>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          <RecordChatter token={token} model="account.move" resId={selectedInvoice?.id} reloadKey={selectedInvoice} />
        </div>
      )}

      {(subTab === 'payments_in' || subTab === 'payments_out') && (
        <SakaListView<PaymentRow>
          key={subTab}
          viewId={`invoicing-${subTab}`}
          title={subTab === 'payments_in' ? 'Customer Payments' : 'Vendor Payments'}
          records={(payments ?? []).filter((p) => (subTab === 'payments_in' ? p.invoiceType.startsWith('OUT_') : p.invoiceType.startsWith('IN_')))}
          rowKey={(p) => p.id}
          onOpen={(p) => goToRecord('account.move', p.invoiceId)}
          searchFields={[
            { key: 'number', label: 'Number', value: (p) => p.number },
            { key: 'partner', label: 'Partner', value: (p) => p.partnerName },
            { key: 'invoice', label: 'Invoice', value: (p) => p.invoiceNumber }
          ]}
          filters={[
            { key: 'posted', label: 'Posted', group: 'state', predicate: (p) => p.status === 'POSTED' },
            { key: 'cancelled', label: 'Cancelled', group: 'state', predicate: (p) => p.status === 'CANCELLED' },
            { key: 'in', label: 'Receive', group: 'dir', predicate: (p) => p.paymentType === 'inbound' },
            { key: 'out', label: 'Send', group: 'dir', predicate: (p) => p.paymentType === 'outbound' }
          ]}
          groupBys={[
            { key: 'partner', label: 'Partner', value: (p) => p.partnerName },
            { key: 'journal', label: 'Journal', value: (p) => p.journalName }
          ]}
          columns={[
            { key: 'date', title: 'Date', value: (p) => p.paymentDate },
            { key: 'number', title: 'Number', value: (p) => p.number, render: (p) => <span className="font-mono font-semibold">{p.number}</span> },
            { key: 'journal', title: 'Journal', value: (p) => p.journalName },
            { key: 'partner', title: 'Partner', value: (p) => p.partnerName },
            { key: 'invoice', title: 'Invoice', value: (p) => p.invoiceNumber },
            { key: 'type', title: 'Type', value: (p) => (p.paymentType === 'inbound' ? 'Receive' : 'Send'), optional: 'hide' },
            {
              key: 'amount',
              title: 'Amount',
              align: 'right',
              sum: true,
              value: (p) => (p.status === 'CANCELLED' ? 0 : p.amount),
              render: (p) => <span className={`font-mono ${p.status === 'CANCELLED' ? 'line-through text-[#9CA3AF]' : ''}`}>Rp {formatIDR(p.amount)}</span>,
              formatSum: (n) => `Rp ${formatIDR(n)}`
            },
            {
              key: 'status',
              title: 'Status',
              value: (p) => p.status,
              render: (p) => <Tag className="m-0 rounded-full" color={p.status === 'POSTED' ? 'green' : 'default'}>{p.status === 'POSTED' ? 'Posted' : 'Cancelled'}</Tag>
            }
          ]}
          actions={[
            {
              key: 'cancel',
              label: 'Cancel payment',
              danger: true,
              confirm: 'Batalkan {n} pembayaran? Jurnalnya dibalik dan tagihan terbuka lagi.',
              onClick: async (rows) => {
                for (const r of rows.filter((x) => x.status === 'POSTED')) await cancelPayment(r.id);
              }
            }
          ]}
        />
      )}

      <Modal
        open={payOpen}
        title="Register Payment"
        okText="Create Payment"
        confirmLoading={busy}
        onOk={() => void submitPayment()}
        onCancel={() => setPayOpen(false)}
      >
        <div className="space-y-3 text-[13px]">
          <div className="grid grid-cols-[130px_1fr] items-center gap-3">
            <span className="font-semibold">Journal</span>
            <Select
              value={payJournal}
              onChange={setPayJournal}
              options={journalsForPay.map((j) => ({ value: j.id, label: `${j.code} ${j.name}` }))}
              placeholder="Kas / Bank"
            />
            <span className="font-semibold">Amount</span>
            <InputNumber
              className="w-full"
              min={0}
              max={selectedInvoice?.amountResidual ?? undefined}
              value={payAmount}
              formatter={(v) => `Rp ${Number(v ?? 0).toLocaleString('id-ID')}`}
              parser={(v) => Number((v ?? '').replace(/[^0-9,]/g, '').replace(',', '.'))}
              onChange={(v) => setPayAmount(Number(v ?? 0))}
            />
            <span className="font-semibold">Payment Date</span>
            <Input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} />
            <span className="font-semibold">Memo</span>
            <Input value={payMemo} maxLength={200} onChange={(e) => setPayMemo(e.target.value)} />
          </div>
          {selectedInvoice && payAmount < (selectedInvoice.amountResidual ?? 0) && payAmount > 0 && (
            <div className="text-[12px] text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
              Pembayaran sebagian: sisa Rp {formatIDR((selectedInvoice.amountResidual ?? 0) - payAmount)} tetap terbuka.
            </div>
          )}
        </div>
      </Modal>

      <Modal
        open={refundOpen}
        title={selectedInvoice?.invoiceType === 'IN_INVOICE' ? 'Add Refund' : 'Add Credit Note'}
        okText="Reverse"
        confirmLoading={busy}
        onOk={() => void submitRefund()}
        onCancel={() => setRefundOpen(false)}
      >
        <div className="space-y-3 text-[13px]">
          <Radio.Group value={refundMode} onChange={(e) => setRefundMode(e.target.value)} className="flex flex-col gap-1">
            <Radio value="draft">
              <b>Partial Refund</b> — buat draft credit note yang bisa diedit sebelum diposting
            </Radio>
            <Radio value="full" disabled={selectedInvoice?.status !== 'POSTED'}>
              <b>Full Refund</b> — posting langsung dan imbangi sisa tagihan faktur ini
            </Radio>
          </Radio.Group>
          <div className="grid grid-cols-[130px_1fr] items-center gap-3">
            <span className="font-semibold">Reason</span>
            <Input value={refundReason} maxLength={200} placeholder="mis. barang retur, salah harga" onChange={(e) => setRefundReason(e.target.value)} />
            <span className="font-semibold">Reversal Date</span>
            <Input type="date" value={refundDate} onChange={(e) => setRefundDate(e.target.value)} />
          </div>
        </div>
      </Modal>

      {subTab === 'dashboard' && !inFormView && <InvoicingDashboard invoices={invoices} onOpenTab={(t) => onChangeSubTab(t as InvoicingSubTab)} />}
      {subTab === 'analysis' && !inFormView && <InvoiceAnalysisView invoices={invoices} onOpen={(i) => goToRecord('account.move', i.id)} />}
      {subTab === 'journal_items' && <JournalItemsView journals={journals} accounts={accounts} />}

      {subTab === 'journals' && (
        <SakaListView<JournalEntryDto>
          viewId="invoicing-journals"
          printDoc={(j) => journalDoc(j, accounts)}
          title="Journal Entries"
          records={journals}
          rowKey={(j) => j.id}
          onOpen={setDetailJournal}
          extraButtons={
            <Button size="small" icon={<DownloadOutlined />} onClick={handleSafeCsvExport}>
              CSV Aman
            </Button>
          }
          searchFields={[
            { key: 'number', label: 'Number', value: (j) => j.journalNumber },
            { key: 'ref', label: 'Reference', value: (j) => j.referenceDoc },
            { key: 'label', label: 'Label', value: (j) => j.description }
          ]}
          filters={[
            { key: 'posted', label: 'Posted', group: 'state', predicate: (j) => j.status === 'POSTED' },
            { key: 'draft', label: 'Draft', group: 'state', predicate: (j) => j.status !== 'POSTED' }
          ]}
          groupBys={[
            { key: 'status', label: 'Status', value: (j) => j.status },
            { key: 'date', label: 'Date', value: (j) => j.postingDate },
            { key: 'prefix', label: 'Journal', value: (j) => j.journalNumber.split(/[-/]/)[0] }
          ]}
          columns={[
            { key: 'date', title: 'Date', value: (j) => j.postingDate, render: (j) => <span className="font-mono">{j.postingDate}</span> },
            { key: 'number', title: 'Number', value: (j) => j.journalNumber, render: (j) => <span className="font-mono font-bold text-[#00A1FF]">{j.journalNumber}</span> },
            { key: 'ref', title: 'Reference', value: (j) => j.referenceDoc ?? '', render: (j) => <span className="font-mono text-xs">{j.referenceDoc || '—'}</span> },
            { key: 'label', title: 'Label', value: (j) => j.description ?? '' },
            { key: 'total', title: 'Total', align: 'right', sum: true, value: (j) => j.totalDebit, render: (j) => <span className="font-mono font-bold">Rp {formatIDR(j.totalDebit)}</span>, formatSum: (n) => `Rp ${formatIDR(n)}` },
            { key: 'status', title: 'Status', value: (j) => j.status, render: (j) => <Tag className="m-0 rounded-full" color={j.status === 'POSTED' ? 'green' : 'default'}>{j.status}</Tag> }
          ]}
        />
      )}

      {subTab === 'coa' && (
        <SakaListView<ChartOfAccount>
          viewId="invoicing-coa"
          title="Chart of Accounts"
          records={accounts}
          rowKey={(a) => a.id}
          onOpen={setDetailAccount}
          searchFields={[
            { key: 'code', label: 'Code', value: (a) => a.code },
            { key: 'name', label: 'Account Name', value: (a) => a.name }
          ]}
          filters={['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE'].map((t) => ({ key: t, label: t.charAt(0) + t.slice(1).toLowerCase(), group: 'type', predicate: (a: ChartOfAccount) => a.accountType === t }))}
          groupBys={[{ key: 'type', label: 'Account Type', value: (a) => a.accountType }]}
          columns={[
            { key: 'code', title: 'Code', value: (a) => a.code, render: (a) => <span className="font-mono font-bold text-[#00A1FF]">{a.code}</span> },
            { key: 'name', title: 'Account Name', value: (a) => a.name },
            { key: 'type', title: 'Type', value: (a) => a.accountType, render: (a) => <Tag className="m-0">{a.accountType}</Tag> },
            { key: 'rec', title: 'Allow Reconciliation', value: (a) => (a.isReconcilable ? 'Yes' : 'No') }
          ]}
        />
      )}

      <Drawer
        title={detailJournal ? `${detailJournal.journalNumber} · ${detailJournal.postingDate}` : ''}
        width={680}
        open={!!detailJournal}
        onClose={() => setDetailJournal(null)}
      >
        {detailJournal && (
          <div className="space-y-3 text-[13px]">
            <div className="flex flex-wrap gap-2">
              <Tag color={detailJournal.status === 'POSTED' ? 'green' : 'default'}>{detailJournal.status}</Tag>
              {detailJournal.referenceDoc && <Tag>Ref: {detailJournal.referenceDoc}</Tag>}
            </div>
            {detailJournal.description && <p className="text-[#5A6A85] m-0">{detailJournal.description}</p>}
            <table className="w-full">
              <thead>
                <tr className="border-b text-left text-[#5A6A85]">
                  <th className="py-2">Account</th>
                  <th className="py-2">Label</th>
                  <th className="py-2 text-right">Debit</th>
                  <th className="py-2 text-right">Credit</th>
                </tr>
              </thead>
              <tbody>
                {detailJournal.lines.map((l) => {
                  const acc = accounts.find((x) => x.id === l.accountId);
                  return (
                    <tr key={l.id} className="saka-row border-b border-[#EEF2F6] dark:border-slate-700/40">
                      <td className="py-2">
                        <button type="button" className="text-left hover:underline" onClick={() => acc && setDetailAccount(acc)}>
                          <span className="font-mono text-[#00A1FF] mr-1.5">{acc?.code}</span>
                          {acc?.name}
                        </button>
                      </td>
                      <td className="py-2 text-[#5A6A85]">{l.description || '—'}</td>
                      <td className="py-2 text-right font-mono">{l.debit ? formatIDR(l.debit) : '—'}</td>
                      <td className="py-2 text-right font-mono">{l.credit ? formatIDR(l.credit) : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="font-bold">
                  <td colSpan={2} className="py-2">Total</td>
                  <td className="py-2 text-right font-mono">{formatIDR(detailJournal.totalDebit)}</td>
                  <td className="py-2 text-right font-mono">{formatIDR(detailJournal.totalCredit)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Drawer>

      <Drawer
        title={detailAccount ? `${detailAccount.code} ${detailAccount.name}` : ''}
        width={720}
        open={!!detailAccount}
        onClose={() => setDetailAccount(null)}
      >
        {detailAccount && (() => {
          let running = 0;
          const rows = journals
            .flatMap((j) => j.lines.filter((l) => l.accountId === detailAccount.id).map((l) => ({ j, l })))
            .sort((x, y) => x.j.postingDate.localeCompare(y.j.postingDate))
            .map((r) => {
              running += r.l.debit - r.l.credit;
              return { ...r, balance: running };
            });
          return (
            <div className="space-y-3 text-[13px]">
              <div className="flex gap-2">
                <Tag>{detailAccount.accountType}</Tag>
                <Tag color="blue">Saldo: Rp {formatIDR(running)}</Tag>
              </div>
              <table className="w-full">
                <thead>
                  <tr className="border-b text-left text-[#5A6A85]">
                    <th className="py-2">Date</th>
                    <th className="py-2">Journal</th>
                    <th className="py-2">Label</th>
                    <th className="py-2 text-right">Debit</th>
                    <th className="py-2 text-right">Credit</th>
                    <th className="py-2 text-right">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 && (
                    <tr><td colSpan={6} className="py-8 text-center text-[#5A6A85]">Belum ada mutasi.</td></tr>
                  )}
                  {rows.map(({ j, l, balance }) => (
                    <tr key={l.id} className="saka-row border-b border-[#EEF2F6] dark:border-slate-700/40 cursor-pointer hover:bg-[#00A1FF]/5" onClick={() => { setDetailAccount(null); setDetailJournal(j); }}>
                      <td className="py-2 font-mono">{j.postingDate}</td>
                      <td className="py-2 font-mono text-[#00A1FF]">{j.journalNumber}</td>
                      <td className="py-2 text-[#5A6A85]">{l.description || j.description || '—'}</td>
                      <td className="py-2 text-right font-mono">{l.debit ? formatIDR(l.debit) : '—'}</td>
                      <td className="py-2 text-right font-mono">{l.credit ? formatIDR(l.credit) : '—'}</td>
                      <td className="py-2 text-right font-mono font-bold">{formatIDR(balance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })()}
      </Drawer>
    </div>
  );
};
