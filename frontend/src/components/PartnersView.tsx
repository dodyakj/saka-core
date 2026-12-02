import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Button,
  Checkbox,
  Input,
  InputNumber,
  Popconfirm,
  Space,
  Tag
} from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { apiFetch, formatIDR } from '../api';
import { DebugLevel, Partner } from '../types';
import { PendingRecord, useActiveRecord } from '../openRecord';
import { RecordBreadcrumbs } from './RecordBreadcrumbs';
import { RecordChatter } from './RecordChatter';
import { SakaListView } from './SakaViewEngine';
import {
  AutosaveStatus,
  SakaAutosaveControls,
  SakaDebugWrap,
  SakaFieldLabel
} from './SakaFormKit';

interface Props {
  token: string;
  /** Open this record's form (from openRecord / many2one links). */
  openRecord?: PendingRecord | null;
  partners: Partner[];
  debugLevel: DebugLevel;
  onRefresh: () => Promise<void>;
  onMessage: (msg: string, isError?: boolean) => void;
}

export const PartnersView: React.FC<Props> = ({ token, openRecord: openRecordReq, partners, debugLevel, onRefresh, onMessage }) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  useEffect(() => {
    if (!openRecordReq) return;
    setIsCreatingNew(false);
    setSelectedId(openRecordReq.id || null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openRecordReq?.nonce]);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [isCustomer, setIsCustomer] = useState(true);
  const [isSupplier, setIsSupplier] = useState(false);
  const [creditLimit, setCreditLimit] = useState(100_000_000);
  const [paymentTermsDays, setPaymentTermsDays] = useState(30);

  const [saveStatus, setSaveStatus] = useState<AutosaveStatus>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [dirtyVersion, setDirtyVersion] = useState(0);

  const autosaveTimerRef = useRef<number | null>(null);
  const loadedFormKeyRef = useRef<string | null>(null);
  const lastPersistedSnapshotRef = useRef<string>('');

  const selected = useMemo(
    () => partners.find((p) => p.id === selectedId) ?? null,
    [partners, selectedId]
  );
  const inFormView = isCreatingNew || selected !== null;
  useActiveRecord(inFormView ? selected ? { model: 'res.partner', id: selected.id, label: selected.name, listLabel: 'Contacts' } : null : null);

  useEffect(() => {
    if (isCreatingNew) return;
    if (!selected) {
      loadedFormKeyRef.current = null;
      return;
    }

    if (loadedFormKeyRef.current !== selected.id || dirtyVersion === 0) {
      setCode(selected.code);
      setName(selected.name);
      setEmail(selected.email ?? '');
      setPhone(selected.phone ?? '');
      setIsCustomer(selected.isCustomer);
      setIsSupplier(selected.isSupplier);
      setCreditLimit(selected.creditLimit);
      setPaymentTermsDays(selected.paymentTermsDays);
      loadedFormKeyRef.current = selected.id;
      lastPersistedSnapshotRef.current = JSON.stringify({
        code: selected.code,
        name: selected.name,
        email: selected.email ?? '',
        phone: selected.phone ?? '',
        isCustomer: selected.isCustomer,
        isSupplier: selected.isSupplier,
        creditLimit: selected.creditLimit,
        paymentTermsDays: selected.paymentTermsDays
      });
      if (dirtyVersion === 0 && saveStatus !== 'saved') {
        setSaveStatus('idle');
      }
    }
  }, [selected, isCreatingNew, dirtyVersion, saveStatus]);

  const clearPendingTimer = () => {
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
  };

  const flushSave = useCallback(
    async (silent = true) => {
      clearPendingTimer();
      if (!code.trim() || !name.trim()) {
        if (!silent) onMessage('Code dan Name wajib diisi untuk menyimpan Contact.', true);
        return;
      }

      const payloadObj = {
        code: code.trim(),
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        isCustomer,
        isSupplier,
        creditLimit,
        paymentTermsDays
      };
      const snapshot = JSON.stringify(payloadObj);
      if (!isCreatingNew && selected && snapshot === lastPersistedSnapshotRef.current) {
        setDirtyVersion(0);
        setSaveStatus('saved');
        return;
      }

      setSaveStatus('saving');
      try {
        if (isCreatingNew) {
          const created = await apiFetch<{ id: string }>('/api/partners', token, {
            method: 'POST',
            body: JSON.stringify(payloadObj)
          });
          lastPersistedSnapshotRef.current = snapshot;
          loadedFormKeyRef.current = created.id;
          setSelectedId(created.id);
          setIsCreatingNew(false);
          if (!silent) onMessage(`Partner ${name} ditambahkan.`);
        } else if (selected) {
          await apiFetch(`/api/partners/${selected.id}`, token, {
            method: 'PUT',
            body: JSON.stringify(payloadObj)
          });
          lastPersistedSnapshotRef.current = snapshot;
          if (!silent) onMessage(`Partner ${name} diperbarui.`);
        }
        setDirtyVersion(0);
        setSaveStatus('saved');
        setLastSavedAt(new Date().toLocaleTimeString('id-ID', { hour12: false }));
        await onRefresh();
      } catch (err) {
        setSaveStatus('error');
        onMessage(err instanceof Error ? err.message : 'Gagal menyimpan partner.', true);
      }
    },
    [code, name, email, phone, isCustomer, isSupplier, creditLimit, paymentTermsDays, isCreatingNew, selected, token, onRefresh, onMessage]
  );

  useEffect(() => {
    if (!inFormView || dirtyVersion === 0) return;
    if (!code.trim() || !name.trim()) return;
    clearPendingTimer();
    autosaveTimerRef.current = window.setTimeout(() => {
      void flushSave(true);
    }, 650);
    return () => clearPendingTimer();
  }, [dirtyVersion, inFormView, code, name, flushSave]);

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
    setSelectedId(null);
    setIsCreatingNew(true);
    loadedFormKeyRef.current = 'new';
    lastPersistedSnapshotRef.current = '';
    setCode('');
    setName('');
    setEmail('');
    setPhone('');
    setIsCustomer(true);
    setIsSupplier(false);
    setCreditLimit(100_000_000);
    setPaymentTermsDays(30);
    setDirtyVersion(0);
    setSaveStatus('idle');
    setLastSavedAt(null);
  };

  const handleBackToList = async () => {
    if (dirtyVersion > 0 && code.trim() && name.trim()) {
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
      setCode(selected.code);
      setName(selected.name);
      setEmail(selected.email ?? '');
      setPhone(selected.phone ?? '');
      setIsCustomer(selected.isCustomer);
      setIsSupplier(selected.isSupplier);
      setCreditLimit(selected.creditLimit);
      setPaymentTermsDays(selected.paymentTermsDays);
      setDirtyVersion(0);
      setSaveStatus('idle');
    }
  };

  const handleDelete = async (id: string) => {
    clearPendingTimer();
    try {
      await apiFetch(`/api/partners/${id}`, token, { method: 'DELETE' });
      if (selectedId === id) {
        setSelectedId(null);
        setIsCreatingNew(false);
      }
      await onRefresh();
      onMessage('Partner berhasil dihapus.');
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal menghapus partner.', true);
    }
  };

  const openRecord = (p: Partner) => {
    setIsCreatingNew(false);
    setDirtyVersion(0);
    setSaveStatus('idle');
    setSelectedId(p.id);
  };

  if (!inFormView) {
    return (
      <SakaListView<Partner>
        viewId="contacts"
        title="Contacts"
        records={partners}
        rowKey={(p) => p.id}
        onNew={openNewInline}
        onOpen={openRecord}
        defaultView="kanban"
        debugTag={debugLevel !== 'off' ? <Tag color="geekblue" className="font-mono text-[10px]">model: res.partner</Tag> : undefined}
        searchFields={[
          { key: 'name', label: 'Name', value: (p) => p.name },
          { key: 'code', label: 'Code', value: (p) => p.code },
          { key: 'email', label: 'Email', value: (p) => p.email },
          { key: 'phone', label: 'Phone', value: (p) => p.phone }
        ]}
        filters={[
          { key: 'customer', label: 'Customers', group: 'role', predicate: (p) => p.isCustomer },
          { key: 'vendor', label: 'Vendors', group: 'role', predicate: (p) => p.isSupplier },
          { key: 'has_email', label: 'Punya Email', group: 'contact', predicate: (p) => !!p.email },
          { key: 'no_email', label: 'Tanpa Email', group: 'contact', predicate: (p) => !p.email }
        ]}
        groupBys={[
          { key: 'role', label: 'Tipe', value: (p) => (p.isCustomer && p.isSupplier ? 'Customer & Vendor' : p.isCustomer ? 'Customer' : p.isSupplier ? 'Vendor' : 'Lainnya') },
          { key: 'terms', label: 'Payment Terms', value: (p) => `${p.paymentTermsDays} hari` }
        ]}
        columns={[
          { key: 'code', title: 'Code', value: (p) => p.code, render: (p) => <span className="font-mono font-bold text-[#00A1FF]">{p.code}</span> },
          { key: 'name', title: 'Name', value: (p) => p.name, render: (p) => <span className="font-medium">{p.name}</span> },
          {
            key: 'type',
            title: 'Type',
            sortable: false,
            render: (p) => (
              <Space size={4}>
                {p.isCustomer && <Tag color="blue" className="m-0">Customer</Tag>}
                {p.isSupplier && <Tag color="gold" className="m-0">Vendor</Tag>}
              </Space>
            )
          },
          { key: 'email', title: 'Email', value: (p) => p.email ?? '' },
          { key: 'phone', title: 'Phone', value: (p) => p.phone ?? '', optional: 'hide' },
          { key: 'credit', title: 'Credit Limit', align: 'right', sum: true, value: (p) => p.creditLimit, render: (p) => <span className="font-mono">Rp {formatIDR(p.creditLimit)}</span>, formatSum: (n) => `Rp ${formatIDR(n)}` },
          { key: 'terms', title: 'Terms', align: 'right', value: (p) => p.paymentTermsDays, render: (p) => `${p.paymentTermsDays} Days` }
        ]}
        kanbanCard={(p) => (
          <div className="flex gap-3">
            <div className="w-11 h-11 shrink-0 rounded-xl bg-gradient-to-br from-[#00A1FF] to-[#8965E5] text-white font-bold flex items-center justify-center">
              {p.name.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 space-y-0.5">
              <div className="font-semibold text-[13px] truncate">{p.name}</div>
              <div className="text-[11px] text-[#5A6A85] font-mono">{p.code}</div>
              {p.email && <div className="text-[11px] text-[#5A6A85] truncate">{p.email}</div>}
              <Space size={4} className="pt-1">
                {p.isCustomer && <Tag color="blue" className="m-0 text-[10px]">Customer</Tag>}
                {p.isSupplier && <Tag color="gold" className="m-0 text-[10px]">Vendor</Tag>}
              </Space>
            </div>
          </div>
        )}
        actions={[
          {
            key: 'delete',
            label: 'Delete',
            danger: true,
            confirm: 'Hapus {n} partner terpilih?',
            onClick: async (rows) => {
              for (const r of rows) await handleDelete(r.id);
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
              New Contact
            </Button>
          ) : (
            <RecordBreadcrumbs rootLabel={'Contacts'} onRoot={() => void handleBackToList()} current={selected?.name ?? 'New Contact'} />
          )}
          {!inFormView && (
            <span className="text-sm font-bold text-[#111C2D] dark:text-slate-100">{'CRM & Contacts (Customers / Vendors)'}</span>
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
          {debugLevel !== 'off' && <Tag color="geekblue" className="font-mono text-[10px]">model: res.partner (commercial.partners)</Tag>}
        </Space>

      </div>

      {(
        <div className="max-w-4xl mx-auto">
          <div className="saka-form-sheet p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E0E6EB] dark:border-slate-700/60 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#00A1FF] to-[#8965E5] text-white font-bold text-lg flex items-center justify-center shadow-xs">
                  {(name || 'C').charAt(0).toUpperCase()}
                </div>
                <div>
                  <SakaDebugWrap
                    model="res.partner"
                    field="name"
                    type="char"
                    dbTable="commercial.partners"
                    dbColumn="name"
                    debugLevel={debugLevel}
                  >
                    <h2 className="text-xl font-bold text-[#111C2D] dark:text-white m-0">
                      {selected ? selected.name : 'New Contact'}
                    </h2>
                  </SakaDebugWrap>
                  <div className="text-xs font-mono text-[#5A6A85] dark:text-slate-400">{code || 'Kode belum diisi'}</div>
                </div>
              </div>
              {selected && (
                <Popconfirm title={`Hapus partner ${selected.name}?`} onConfirm={() => void handleDelete(selected.id)}>
                  <Button size="small" danger shape="round" icon={<DeleteOutlined />}>Delete</Button>
                </Popconfirm>
              )}
            </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1">
              <SakaFieldLabel
                label="Code"
                model="res.partner"
                field="ref"
                type="char"
                dbTable="commercial.partners"
                dbColumn="code"
                required
                debugLevel={debugLevel}
              />
              <Input
                value={code}
                placeholder="CUST-003"
                onChange={(e) => { setCode(e.target.value); markDirty(); }}
              />
            </div>

            <div className="space-y-1">
              <SakaFieldLabel
                label="Name"
                model="res.partner"
                field="name"
                type="char"
                dbTable="commercial.partners"
                dbColumn="name"
                required
                debugLevel={debugLevel}
              />
              <Input
                value={name}
                placeholder="PT Mitra Abadi"
                onChange={(e) => { setName(e.target.value); markDirty(); }}
              />
            </div>

            <div className="space-y-1">
              <SakaFieldLabel
                label="Email"
                model="res.partner"
                field="email"
                type="char"
                dbTable="commercial.partners"
                dbColumn="email"
                debugLevel={debugLevel}
              />
              <Input
                value={email}
                onChange={(e) => { setEmail(e.target.value); markDirty(); }}
              />
            </div>

            <div className="space-y-1">
              <SakaFieldLabel
                label="Phone"
                model="res.partner"
                field="phone"
                type="char"
                dbTable="commercial.partners"
                dbColumn="phone"
                debugLevel={debugLevel}
              />
              <Input
                value={phone}
                onChange={(e) => { setPhone(e.target.value); markDirty(); }}
              />
            </div>

            <div className="space-y-1">
              <SakaFieldLabel
                label="Credit Limit (IDR)"
                model="res.partner"
                field="credit_limit"
                type="monetary"
                dbTable="commercial.partners"
                dbColumn="credit_limit"
                debugLevel={debugLevel}
              />
              <InputNumber
                className="w-full font-mono"
                min={0}
                value={creditLimit}
                formatter={(val) => `${val ?? ''}`.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}
                parser={(val) => Number((val ?? '').replace(/\./g, '').replace(/[^\d-]/g, '') || 0)}
                onChange={(v) => { setCreditLimit(Number(v ?? 0)); markDirty(); }}
              />
            </div>

            <div className="space-y-1">
              <SakaFieldLabel
                label="Payment Terms (Days)"
                model="res.partner"
                field="property_payment_term_id"
                type="integer"
                dbTable="commercial.partners"
                dbColumn="payment_terms_days"
                debugLevel={debugLevel}
              />
              <InputNumber
                className="w-full font-mono"
                min={1}
                value={paymentTermsDays}
                onChange={(v) => { setPaymentTermsDays(Number(v ?? 30)); markDirty(); }}
              />
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-700/30 flex flex-wrap gap-6">
            <div className="space-y-1">
              <SakaFieldLabel
                label="Is Customer"
                model="res.partner"
                field="customer_rank"
                type="boolean"
                dbTable="commercial.partners"
                dbColumn="is_customer"
                debugLevel={debugLevel}
              />
              <div>
                <Checkbox checked={isCustomer} onChange={(e) => { setIsCustomer(e.target.checked); markDirty(); }}>
                  Customer
                </Checkbox>
              </div>
            </div>
            <div className="space-y-1">
              <SakaFieldLabel
                label="Is Vendor"
                model="res.partner"
                field="supplier_rank"
                type="boolean"
                dbTable="commercial.partners"
                dbColumn="is_supplier"
                debugLevel={debugLevel}
              />
              <div>
                <Checkbox checked={isSupplier} onChange={(e) => { setIsSupplier(e.target.checked); markDirty(); }}>
                  Vendor
                </Checkbox>
              </div>
            </div>
          </div>
          </div>
          <RecordChatter token={token} model="res.partner" resId={selected?.id} reloadKey={selected} />
        </div>
      )}
    </div>
  );
};
