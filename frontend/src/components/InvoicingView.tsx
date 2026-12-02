import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Button,
  Drawer,
  Input,
  InputNumber,
  Popconfirm,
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
  PrinterOutlined
} from '@ant-design/icons';
import { printDocuments } from '../printReport';
import { AttachmentsButton } from './AttachmentsButton';
import { invoiceDoc, journalDoc } from '../printTemplates';
import { apiFetch, formatIDR } from '../api';
import { ChartOfAccount, DebugLevel, InvoiceDto, JournalEntryDto, Partner } from '../types';
import { PendingRecord, useActiveRecord } from '../openRecord';
import { RecordBreadcrumbs } from './RecordBreadcrumbs';
import { Many2OneField, Many2OneValue, ReferenceLink } from './Many2OneLink';
import { modelFromReference } from '../openRecord';
import { SakaListView } from './SakaViewEngine';
import {
  AutosaveStatus,
  SakaAutosaveControls,
  SakaChatterStrip,
  SakaDebugWrap,
  SakaFieldLabel,
  SakaStatusbar
} from './SakaFormKit';

export type InvoicingSubTab = 'customer' | 'vendor' | 'journals' | 'coa';

interface Props {
  token: string;
  /** Open this record's form (from openRecord / many2one links). */
  openRecord?: PendingRecord | null;
  subTab: InvoicingSubTab;
  onChangeSubTab: (t: InvoicingSubTab) => void;
  invoices: InvoiceDto[];
  partners: Partner[];
  accounts: ChartOfAccount[];
  journals: JournalEntryDto[];
  debugLevel: DebugLevel;
  onRefresh: () => Promise<void>;
  onMessage: (msg: string, isError?: boolean) => void;
}

export const InvoicingView: React.FC<Props> = ({
  token,
  openRecord: openRecordReq,
  subTab,
  invoices,
  partners,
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
    setIsCreatingNew(false);
    setSelectedId(openRecordReq.id || null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openRecordReq?.nonce]);
  const [busy, setBusy] = useState(false);

  const [partnerId, setPartnerId] = useState('');
  const [invoiceType, setInvoiceType] = useState<'OUT_INVOICE' | 'IN_INVOICE'>('OUT_INVOICE');
  const [invoiceDate, setInvoiceDate] = useState(new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
  const [subtotal, setSubtotal] = useState(10_000_000);
  const [taxRate, setTaxRate] = useState(11);
  const [sourceDocument, setSourceDocument] = useState('');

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
  const inFormView = (subTab === 'customer' || subTab === 'vendor') && (isCreatingNew || selectedInvoice !== null);
  useActiveRecord(inFormView ? selectedInvoice ? { model: 'account.move', id: selectedInvoice.id, label: selectedInvoice.invoiceNumber, listLabel: selectedInvoice.invoiceType === 'IN_INVOICE' ? 'Vendor Bills' : 'Customer Invoices' } : null : null);
  const isEditable = isCreatingNew || selectedInvoice?.status === 'DRAFT';

  const makeSnapshot = useCallback(
    (pId: string, iType: string, iDate: string, dDate: string, sub: number, rate: number, src: string) =>
      JSON.stringify({
        partnerId: pId,
        invoiceType: iType,
        invoiceDate: iDate,
        dueDate: dDate,
        subtotal: sub,
        taxRatePercent: rate,
        sourceDocument: src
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
      setInvoiceType(selectedInvoice.invoiceType as 'OUT_INVOICE' | 'IN_INVOICE');
      setPartnerId(selectedInvoice.partnerId);
      setInvoiceDate(selectedInvoice.invoiceDate);
      setDueDate(selectedInvoice.dueDate);
      setSubtotal(selectedInvoice.subtotal);
      setTaxRate(derivedRate);
      setSourceDocument(selectedInvoice.sourceDocument ?? '');
      loadedFormKeyRef.current = key;
      lastPersistedSnapshotRef.current = makeSnapshot(
        selectedInvoice.partnerId,
        selectedInvoice.invoiceType,
        selectedInvoice.invoiceDate,
        selectedInvoice.dueDate,
        selectedInvoice.subtotal,
        derivedRate,
        selectedInvoice.sourceDocument ?? ''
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
      if (!partnerId || subtotal <= 0) {
        if (!silent) onMessage('Pilih partner dan masukkan subtotal > 0.', true);
        return selectedInvoice?.id ?? null;
      }

      const payloadObj = {
        partnerId,
        invoiceType,
        invoiceDate,
        dueDate,
        subtotal,
        taxRatePercent: taxRate,
        sourceDocument
      };
      const snapshot = JSON.stringify(payloadObj);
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
      subtotal,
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

  const openNewInline = (type: 'OUT_INVOICE' | 'IN_INVOICE') => {
    clearPendingTimer();
    setSelectedId(null);
    setIsCreatingNew(true);
    loadedFormKeyRef.current = 'new';
    lastPersistedSnapshotRef.current = '';
    setInvoiceType(type);
    const matchingPartners = partners.filter((p) => (type === 'OUT_INVOICE' ? p.isCustomer : p.isSupplier));
    setPartnerId(matchingPartners[0]?.id ?? partners[0]?.id ?? '');
    setInvoiceDate(new Date().toISOString().slice(0, 10));
    setDueDate(new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
    setSubtotal(10_000_000);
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
      setDirtyVersion(0);
      setSaveStatus('idle');
    }
  };

  const handleAction = async (action: 'post' | 'pay' | 'cancel') => {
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
          : 'Faktur dibatalkan.'
      );
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Aksi gagal.', true);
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

  const liveTaxAmount = Math.round(subtotal * (taxRate / 100));
  const liveGrandTotal = subtotal + liveTaxAmount;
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
              onClick={() => openNewInline(subTab === 'vendor' ? 'IN_INVOICE' : 'OUT_INVOICE')}
            >
              New {subTab === 'vendor' ? 'Vendor Bill' : 'Invoice'}
            </Button>
          ) : (
            <RecordBreadcrumbs rootLabel={subTab === 'vendor' ? 'Vendor Bills' : 'Customer Invoices'} onRoot={() => void handleBackToList()} current={selectedInvoice?.invoiceNumber ?? 'New Draft'} />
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
            <Button size="small" shape="round" icon={<PrinterOutlined />} onClick={() => printDocuments([invoiceDoc(selectedInvoice)])}>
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

      {(subTab === 'customer' || subTab === 'vendor') && !inFormView && (
        <SakaListView<InvoiceDto>
          key={subTab}
          viewId={`invoicing-${subTab}`}
          printDoc={invoiceDoc}
          title={subTab === 'vendor' ? 'Vendor Bills' : 'Customer Invoices'}
          records={invoices.filter((i) => i.invoiceType === (subTab === 'vendor' ? 'IN_INVOICE' : 'OUT_INVOICE'))}
          rowKey={(i) => i.id}
          onNew={() => openNewInline(subTab === 'vendor' ? 'IN_INVOICE' : 'OUT_INVOICE')}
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
            { key: 'partner', label: subTab === 'vendor' ? 'Vendor' : 'Customer', value: (i) => i.partnerName },
            { key: 'source', label: 'Source Document', value: (i) => i.sourceDocument }
          ]}
          filters={[
            { key: 'draft', label: 'Draft', group: 'state', predicate: (i) => i.status === 'DRAFT' },
            { key: 'posted', label: 'Posted', group: 'state', predicate: (i) => i.status === 'POSTED' },
            { key: 'cancelled', label: 'Cancelled', group: 'state', predicate: (i) => i.status === 'CANCELLED' },
            { key: 'unpaid', label: 'Not Paid', group: 'pay', predicate: (i) => i.status === 'POSTED' },
            { key: 'paid', label: 'Paid', group: 'pay', predicate: (i) => i.status === 'PAID' },
            { key: 'overdue', label: 'Overdue', group: 'due', predicate: (i) => i.status === 'POSTED' && i.dueDate < new Date().toISOString().slice(0, 10) }
          ]}
          groupBys={[
            { key: 'status', label: 'Status', value: (i) => i.status },
            { key: 'partner', label: subTab === 'vendor' ? 'Vendor' : 'Customer', value: (i) => i.partnerName },
            { key: 'month', label: 'Invoice Date: Bulan', value: (i) => new Date(i.invoiceDate).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' }) },
            { key: 'due', label: 'Due Date', value: (i) => i.dueDate }
          ]}
          columns={[
            { key: 'number', title: 'Number', value: (i) => i.invoiceNumber, render: (i) => <span className="font-mono font-bold text-[#00A1FF]">{i.invoiceNumber}</span> },
            { key: 'partner', title: subTab === 'vendor' ? 'Vendor' : 'Customer', value: (i) => i.partnerName, render: (i) => <span className="font-medium">{i.partnerName}</span> },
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
                <Tag className="m-0 rounded-full" color={i.status === 'PAID' ? 'green' : i.status === 'POSTED' ? 'blue' : i.status === 'CANCELLED' ? 'red' : 'default'}>
                  {i.status === 'POSTED' ? 'Not Paid' : i.status === 'PAID' ? 'Paid' : i.status}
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
              {selectedInvoice?.status === 'POSTED' && (
                <Button size="small" type="primary" shape="round" icon={<DollarOutlined />} loading={busy} onClick={() => void handleAction('pay')}>
                  Register Payment
                </Button>
              )}
              {selectedInvoice && selectedInvoice.status !== 'PAID' && selectedInvoice.status !== 'CANCELLED' && (
                <Button size="small" shape="round" icon={<CloseOutlined />} loading={busy} onClick={() => void handleAction('cancel')}>
                  Cancel
                </Button>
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
                {invoiceType === 'IN_INVOICE' ? 'Vendor Bill' : 'Customer Invoice'}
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
                  {selectedInvoice ? selectedInvoice.invoiceNumber : `New ${invoiceType === 'IN_INVOICE' ? 'Vendor Bill' : 'Customer Invoice'}`}
                </h2>
              </SakaDebugWrap>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-3">
                <div className="space-y-1">
                  <SakaFieldLabel
                    label={invoiceType === 'IN_INVOICE' ? 'Vendor' : 'Customer'}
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
                    disabled={!isEditable}
                    value={subtotal}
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

            {selectedInvoice && (selectedInvoice.lines?.length ?? 0) > 0 && (
              <div>
                <div className="text-[13px] font-semibold text-[#00A1FF] border-b-2 border-[#00A1FF] inline-block pb-1 mb-2">
                  Invoice Lines{debugLevel !== 'off' && <span className="ml-1 font-mono text-[10px]">(invoice_line_ids)</span>}
                </div>
                <div className="overflow-x-auto rounded-lg border border-[#E0E6EB] dark:border-slate-700">
                  <table className="w-full text-[13px]">
                    <thead className="bg-[#F6F9FC] dark:bg-slate-800/60 text-[#5A6A85] dark:text-slate-400">
                      <tr>
                        <th className="text-left font-semibold px-3 py-2">Product / Label</th>
                        <th className="text-right font-semibold px-3 py-2">Quantity</th>
                        <th className="text-right font-semibold px-3 py-2">Unit Price</th>
                        <th className="text-right font-semibold px-3 py-2">Taxes</th>
                        <th className="text-right font-semibold px-3 py-2">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedInvoice.lines!.map((l) => (
                        <tr key={l.id} className="border-t border-[#EEF2F6] dark:border-slate-700/60">
                          <td className="px-3 py-2">
                            {l.itemId ? <Many2OneValue model="product.product" id={l.itemId}>{l.description}</Many2OneValue> : l.description}
                          </td>
                          <td className="px-3 py-2 text-right font-mono">{Number(l.qty).toLocaleString('id-ID')} {l.uom ?? ''}</td>
                          <td className="px-3 py-2 text-right font-mono">Rp {formatIDR(l.unitPrice)}</td>
                          <td className="px-3 py-2 text-right">{l.taxRate ? <Tag className="m-0">PPN {Number(l.taxRate.toFixed(2))}%</Tag> : '-'}</td>
                          <td className="px-3 py-2 text-right font-mono font-semibold">Rp {formatIDR(l.subtotal)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="flex justify-end">
              <div className="w-80 p-4 rounded-xl border border-[#E0E6EB] dark:border-slate-700 bg-[#F8FAFD] dark:bg-slate-800/50 font-mono tabular-nums text-xs space-y-1.5">
                <div className="flex justify-between items-center">
                  <SakaFieldLabel label="Untaxed Amount:" model="account.move" field="amount_untaxed" type="monetary" readonly debugLevel={debugLevel} />
                  <span>Rp {formatIDR(subtotal)}</span>
                </div>
                <div className="flex justify-between items-center">
                  <SakaFieldLabel label={`PPN (${taxRate}%):`} model="account.move" field="amount_tax" type="monetary" dbTable="commercial.invoices" dbColumn="tax_amount" readonly debugLevel={debugLevel} />
                  <span>Rp {formatIDR(liveTaxAmount)}</span>
                </div>
                <div className="flex justify-between items-center font-bold text-sm pt-2 border-t border-[#E0E6EB] dark:border-slate-700">
                  <SakaFieldLabel label="Grand Total:" model="account.move" field="amount_total" type="monetary" dbTable="commercial.invoices" dbColumn="grand_total" readonly debugLevel={debugLevel} />
                  <span className="text-[#00A1FF]">Rp {formatIDR(liveGrandTotal)}</span>
                </div>
              </div>
            </div>
          </div>

          <SakaChatterStrip
            docNumber={selectedInvoice?.invoiceNumber ?? 'New Draft'}
            subtitle={`Document status: ${activeStatus} · Auto-journal on Post & Payment`}
          />
        </div>
      )}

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
