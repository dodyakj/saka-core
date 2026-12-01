import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Button,
  Checkbox,
  Input,
  InputNumber,
  Popconfirm,
  Space,
  Table,
  Tag
} from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { apiFetch, formatIDR } from '../api';
import { DebugLevel, Partner } from '../types';
import {
  AutosaveStatus,
  OdooAutosaveControls,
  OdooDebugWrap,
  OdooFieldLabel
} from './OdooFormKit';

interface Props {
  token: string;
  partners: Partner[];
  debugLevel: DebugLevel;
  onRefresh: () => Promise<void>;
  onMessage: (msg: string, isError?: boolean) => void;
}

export const PartnersView: React.FC<Props> = ({ token, partners, debugLevel, onRefresh, onMessage }) => {
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<'ALL' | 'CUSTOMER' | 'SUPPLIER'>('ALL');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isCreatingNew, setIsCreatingNew] = useState(false);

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

  const filtered = partners.filter((p) => {
    if (filterType === 'CUSTOMER' && !p.isCustomer) return false;
    if (filterType === 'SUPPLIER' && !p.isSupplier) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q);
    }
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="mm-card bg-white dark:bg-[#1A2537] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <Space wrap>
          {!inFormView ? (
            <Button size="small" type="primary" shape="round" icon={<PlusOutlined />} onClick={openNewInline}>
              New Contact
            </Button>
          ) : (
            <Button size="small" shape="round" onClick={() => void handleBackToList()}>
              Contacts
            </Button>
          )}
          <span className="text-sm font-bold text-[#111C2D] dark:text-slate-100">
            {inFormView ? `/ ${selected?.name ?? 'New Contact'}` : 'CRM & Contacts (Customers / Vendors)'}
          </span>
          {inFormView && (
            <OdooAutosaveControls
              status={saveStatus}
              lastSavedAt={lastSavedAt}
              isNewDraft={isCreatingNew}
              onSaveNow={() => void flushSave(false)}
              onDiscard={handleDiscard}
            />
          )}
          {debugLevel !== 'off' && <Tag color="geekblue" className="font-mono text-[10px]">model: res.partner (commercial.partners)</Tag>}
        </Space>

        {!inFormView && (
          <Space wrap size="small">
            <Input.Search
              allowClear
              size="small"
              placeholder="Search partner..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ width: 200 }}
            />
            <Button size="small" shape="round" type={filterType === 'ALL' ? 'primary' : 'default'} onClick={() => setFilterType('ALL')}>
              All
            </Button>
            <Button size="small" shape="round" type={filterType === 'CUSTOMER' ? 'primary' : 'default'} onClick={() => setFilterType('CUSTOMER')}>
              Customers
            </Button>
            <Button size="small" shape="round" type={filterType === 'SUPPLIER' ? 'primary' : 'default'} onClick={() => setFilterType('SUPPLIER')}>
              Vendors
            </Button>
          </Space>
        )}
      </div>

      {!inFormView ? (
        <div className="mm-card bg-white dark:bg-[#1A2537] overflow-hidden">
          <Table
            size="small"
            rowKey="id"
            dataSource={filtered}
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
              { title: 'Code', dataIndex: 'code', render: (v) => <span className="font-mono font-bold text-[#00A1FF]">{v}</span> },
              { title: 'Name', dataIndex: 'name', render: (v) => <span className="font-medium">{v}</span> },
              {
                title: 'Type',
                render: (_, p) => (
                  <Space size={4}>
                    {p.isCustomer && <Tag color="blue">Customer</Tag>}
                    {p.isSupplier && <Tag color="gold">Vendor</Tag>}
                  </Space>
                )
              },
              { title: 'Email', dataIndex: 'email' },
              { title: 'Credit Limit', dataIndex: 'creditLimit', align: 'right', render: (v) => <span className="font-mono tabular-nums">Rp {formatIDR(v)}</span> },
              { title: 'Terms', dataIndex: 'paymentTermsDays', align: 'right', render: (v) => `${v} Days` },
              {
                title: 'Actions',
                align: 'right',
                render: (_, row) => (
                  <Space size="small" onClick={(e) => e.stopPropagation()}>
                    <Popconfirm title={`Hapus partner ${row.name}?`} onConfirm={() => void handleDelete(row.id)}>
                      <Button size="small" danger icon={<DeleteOutlined />} />
                    </Popconfirm>
                  </Space>
                )
              }
            ]}
          />
        </div>
      ) : (
        <div className="max-w-4xl mx-auto">
          <div className="odoo-form-sheet p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E0E6EB] dark:border-slate-700/60 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#00A1FF] to-[#8965E5] text-white font-bold text-lg flex items-center justify-center shadow-xs">
                  {(name || 'C').charAt(0).toUpperCase()}
                </div>
                <div>
                  <OdooDebugWrap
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
                  </OdooDebugWrap>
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
              <OdooFieldLabel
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
              <OdooFieldLabel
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
              <OdooFieldLabel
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
              <OdooFieldLabel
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
              <OdooFieldLabel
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
              <OdooFieldLabel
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
              <OdooFieldLabel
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
              <OdooFieldLabel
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
        </div>
      )}
    </div>
  );
};
