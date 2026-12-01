import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  DollarOutlined,
  DownloadOutlined,
  PlusOutlined
} from '@ant-design/icons';
import { apiFetch, formatIDR } from '../api';
import { ChartOfAccount, DebugLevel, InvoiceDto, JournalEntryDto, Partner } from '../types';
import {
  AutosaveStatus,
  OdooAutosaveControls,
  OdooChatterStrip,
  OdooDebugWrap,
  OdooFieldLabel,
  OdooStatusbar
} from './OdooFormKit';

export type InvoicingSubTab = 'customer' | 'vendor' | 'journals' | 'coa';

interface Props {
  token: string;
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
  subTab,
  onChangeSubTab,
  invoices,
  partners,
  accounts,
  journals,
  debugLevel,
  onRefresh,
  onMessage
}) => {
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isCreatingNew, setIsCreatingNew] = useState(false);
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

  const filteredInvoices = invoices.filter((i) => {
    if (subTab === 'customer' && i.invoiceType !== 'OUT_INVOICE') return false;
    if (subTab === 'vendor' && i.invoiceType !== 'IN_INVOICE') return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return i.invoiceNumber.toLowerCase().includes(q) || i.partnerName.toLowerCase().includes(q);
    }
    return true;
  });

  const liveTaxAmount = Math.round(subtotal * (taxRate / 100));
  const liveGrandTotal = subtotal + liveTaxAmount;
  const activeStatus = selectedInvoice?.status ?? 'DRAFT';

  return (
    <div className="space-y-4">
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
            <Button size="small" shape="round" onClick={() => void handleBackToList()}>
              {subTab === 'vendor' ? 'Vendor Bills' : 'Customer Invoices'}
            </Button>
          )}
          <span className="text-sm font-bold text-[#111C2D] dark:text-slate-100">
            {inFormView ? `/ ${selectedInvoice?.invoiceNumber ?? 'New Draft'}` : 'Invoicing (SAKA Core — Free)'}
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
          {debugLevel !== 'off' && <Tag color="geekblue" className="font-mono text-[10px]">model: account.move (commercial.invoices)</Tag>}
        </Space>

        <Space wrap size="small">
          {(subTab === 'customer' || subTab === 'vendor') && !inFormView && (
            <Input.Search
              allowClear
              size="small"
              placeholder="Search invoices..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ width: 200 }}
            />
          )}
          <Button size="small" shape="round" type={subTab === 'customer' ? 'primary' : 'default'} onClick={() => { void handleBackToList(); onChangeSubTab('customer'); }}>
            Invoices
          </Button>
          <Button size="small" shape="round" type={subTab === 'vendor' ? 'primary' : 'default'} onClick={() => { void handleBackToList(); onChangeSubTab('vendor'); }}>
            Vendor Bills
          </Button>
          <Button size="small" shape="round" type={subTab === 'journals' ? 'primary' : 'default'} onClick={() => { void handleBackToList(); onChangeSubTab('journals'); }}>
            Journals ({journals.length})
          </Button>
          <Button size="small" shape="round" type={subTab === 'coa' ? 'primary' : 'default'} onClick={() => { void handleBackToList(); onChangeSubTab('coa'); }}>
            COA
          </Button>
          <Button size="small" shape="round" icon={<DownloadOutlined />} onClick={handleSafeCsvExport}>
            CSV Aman
          </Button>
        </Space>
      </div>

      {(subTab === 'customer' || subTab === 'vendor') && !inFormView && (
        <div className="mm-card bg-white dark:bg-[#1A2537] overflow-hidden">
          <Table
            size="small"
            rowKey="id"
            dataSource={filteredInvoices}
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
              { title: 'Number', dataIndex: 'invoiceNumber', render: (v) => <span className="font-mono font-bold text-[#00A1FF]">{v}</span> },
              { title: subTab === 'vendor' ? 'Vendor' : 'Customer', dataIndex: 'partnerName', render: (v) => <span className="font-medium">{v}</span> },
              { title: 'Date', dataIndex: 'invoiceDate', render: (v) => <span className="font-mono">{v}</span> },
              { title: 'Due Date', dataIndex: 'dueDate', render: (v) => <span className="font-mono">{v}</span> },
              { title: 'Source', dataIndex: 'sourceDocument', render: (v) => <span className="font-mono text-xs">{v || '-'}</span> },
              { title: 'Total', dataIndex: 'grandTotal', align: 'right', render: (v) => <span className="font-mono tabular-nums font-bold">Rp {formatIDR(v)}</span> },
              {
                title: 'Status',
                dataIndex: 'status',
                render: (v) => <Tag color={v === 'PAID' ? 'green' : v === 'POSTED' ? 'blue' : v === 'CANCELLED' ? 'red' : 'default'}>{v}</Tag>
              },
              {
                title: 'Actions',
                align: 'right',
                render: (_, row) => (
                  <Space size="small" onClick={(e) => e.stopPropagation()}>
                    {(row.status === 'DRAFT' || row.status === 'CANCELLED') && (
                      <Popconfirm title="Hapus faktur ini?" onConfirm={() => void handleDelete(row.id)}>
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

      {inFormView && (
        <div className="max-w-5xl mx-auto space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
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

            <OdooDebugWrap
              model="account.move"
              field="state"
              type="selection"
              dbTable="commercial.invoices"
              dbColumn="status"
              debugLevel={debugLevel}
            >
              <OdooStatusbar
                current={activeStatus}
                stages={[
                  { key: 'DRAFT', label: 'Draft' },
                  { key: 'POSTED', label: 'Posted' },
                  { key: 'PAID', label: 'Paid' }
                ]}
              />
            </OdooDebugWrap>
          </div>

          <div className="odoo-form-sheet p-6 space-y-5">
            <div className="border-b border-[#E0E6EB] dark:border-slate-700/60 pb-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5A6A85] dark:text-slate-400">
                {invoiceType === 'IN_INVOICE' ? 'Vendor Bill' : 'Customer Invoice'}
              </div>
              <OdooDebugWrap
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
              </OdooDebugWrap>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-3">
                <div className="space-y-1">
                  <OdooFieldLabel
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
                </div>

                <div className="space-y-1">
                  <OdooFieldLabel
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
                  <OdooFieldLabel
                    label="Source Document"
                    model="account.move"
                    field="invoice_origin"
                    type="char"
                    dbTable="commercial.invoices"
                    dbColumn="source_document"
                    readonly={!isEditable}
                    debugLevel={debugLevel}
                  />
                  <Input
                    disabled={!isEditable}
                    value={sourceDocument}
                    placeholder="SO/2026/12/0001"
                    onChange={(e) => {
                      setSourceDocument(e.target.value);
                      markDirty();
                    }}
                  />
                </div>
              </div>

              <div className="space-y-3">
                <div className="space-y-1">
                  <OdooFieldLabel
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
                  <OdooFieldLabel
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
                  <OdooFieldLabel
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

            <div className="flex justify-end">
              <div className="w-80 p-4 rounded-xl border border-[#E0E6EB] dark:border-slate-700 bg-[#F8FAFD] dark:bg-slate-800/50 font-mono tabular-nums text-xs space-y-1.5">
                <div className="flex justify-between items-center">
                  <OdooFieldLabel label="Untaxed Amount:" model="account.move" field="amount_untaxed" type="monetary" readonly debugLevel={debugLevel} />
                  <span>Rp {formatIDR(subtotal)}</span>
                </div>
                <div className="flex justify-between items-center">
                  <OdooFieldLabel label={`PPN (${taxRate}%):`} model="account.move" field="amount_tax" type="monetary" dbTable="commercial.invoices" dbColumn="tax_amount" readonly debugLevel={debugLevel} />
                  <span>Rp {formatIDR(liveTaxAmount)}</span>
                </div>
                <div className="flex justify-between items-center font-bold text-sm pt-2 border-t border-[#E0E6EB] dark:border-slate-700">
                  <OdooFieldLabel label="Grand Total:" model="account.move" field="amount_total" type="monetary" dbTable="commercial.invoices" dbColumn="grand_total" readonly debugLevel={debugLevel} />
                  <span className="text-[#00A1FF]">Rp {formatIDR(liveGrandTotal)}</span>
                </div>
              </div>
            </div>
          </div>

          <OdooChatterStrip
            docNumber={selectedInvoice?.invoiceNumber ?? 'New Draft'}
            subtitle={`Document status: ${activeStatus} · Auto-journal on Post & Payment`}
          />
        </div>
      )}

      {subTab === 'journals' && (
        <div className="space-y-3">
          {journals.map((j) => (
            <Card
              key={j.id}
              size="small"
              className="mm-card"
              title={<span className="font-mono font-bold">{j.journalNumber} ({j.postingDate})</span>}
              extra={<Tag color={j.status === 'POSTED' ? 'green' : 'default'}>{j.status}</Tag>}
            >
              {j.description && <p className="text-xs text-[#5A6A85] dark:text-slate-400 mb-2">{j.description}</p>}
              {j.lines.map((l) => {
                const acc = accounts.find((a) => a.id === l.accountId);
                return (
                  <div key={l.id} className="grid grid-cols-12 text-xs py-1.5 border-t border-[#E0E6EB] dark:border-slate-700/40">
                    <div className="col-span-6">
                      <span className="font-mono text-[#00A1FF] font-semibold mr-2">{acc?.code}</span>
                      {acc?.name}
                    </div>
                    <div className="col-span-3 text-right font-mono tabular-nums">
                      {l.debit > 0 ? `Rp ${formatIDR(l.debit)}` : '-'}
                    </div>
                    <div className="col-span-3 text-right font-mono tabular-nums">
                      {l.credit > 0 ? `Rp ${formatIDR(l.credit)}` : '-'}
                    </div>
                  </div>
                );
              })}
            </Card>
          ))}
        </div>
      )}

      {subTab === 'coa' && (
        <div className="mm-card bg-white dark:bg-[#1A2537] overflow-hidden">
          <Table
            size="small"
            rowKey="id"
            dataSource={accounts}
            columns={[
              { title: 'Code', dataIndex: 'code', render: (v) => <span className="font-mono font-bold text-[#00A1FF]">{v}</span> },
              { title: 'Name', dataIndex: 'name' },
              { title: 'Type', dataIndex: 'accountType', render: (v) => <Tag>{v}</Tag> }
            ]}
          />
        </div>
      )}
    </div>
  );
};
