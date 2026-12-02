import React, { useEffect, useRef, useState } from 'react';
import { Button, Input, Select, Tabs, Tooltip } from 'antd';
import { CameraOutlined, DeleteOutlined, SaveOutlined, UndoOutlined } from '@ant-design/icons';
import { apiFetch } from '../api';
import { CompanyDto } from '../types';

type Draft = Omit<CompanyDto, 'id' | 'code' | 'edition'>;
const FIELDS: (keyof Draft)[] = [
  'name', 'taxId', 'baseCurrency', 'street', 'street2', 'city', 'state', 'zip', 'country',
  'phone', 'mobile', 'email', 'website', 'companyRegistry', 'reportFooter', 'logo'
];
const toDraft = (c: CompanyDto): Draft => Object.fromEntries(FIELDS.map((k) => [k, c[k] ?? ''])) as Draft;

const MAX_LOGO_PX = 512;

/** Reads an image file and scales it to max 512 px (PNG/JPEG/WebP only), returning a data URL. */
const readLogo = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) return reject(new Error('Logo harus PNG, JPEG, atau WebP.'));
    if (file.size > 5 * 1024 * 1024) return reject(new Error('File logo maksimal 5 MB.'));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, MAX_LOGO_PX / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      let out = canvas.toDataURL('image/png');
      if (out.length > 380_000) out = canvas.toDataURL('image/jpeg', 0.85);
      if (out.length > 380_000) return reject(new Error('Logo terlalu besar setelah dikompres.'));
      resolve(out);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Gambar tidak bisa dibaca.'));
    };
    img.src = url;
  });

/** Company form: name, logo, address, tax and contact details, report footer. */
export const CompanyForm: React.FC<{
  token: string;
  company: CompanyDto;
  canEdit: boolean;
  onBack: () => void;
  onSaved: (c: CompanyDto) => void;
  onMessage: (m: string, e?: boolean) => void;
}> = ({ token, company, canEdit, onBack, onSaved, onMessage }) => {
  const [draft, setDraft] = useState<Draft>(() => toDraft(company));
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => setDraft(toDraft(company)), [company]);

  const dirty = JSON.stringify(draft) !== JSON.stringify(toDraft(company));
  const set = (k: keyof Draft, v: string) => setDraft((d) => ({ ...d, [k]: v }));
  const ro = !canEdit;

  const save = async () => {
    setSaving(true);
    try {
      const body = { ...draft, logo: draft.logo === (company.logo ?? '') ? null : draft.logo ?? '' };
      const saved = await apiFetch<CompanyDto>(`/api/identity/companies/${company.id}`, token, { method: 'PUT', body: JSON.stringify(body) });
      onMessage('Data perusahaan disimpan.');
      onSaved(saved);
    } catch (e) {
      onMessage(e instanceof Error ? e.message : 'Gagal menyimpan.', true);
    } finally {
      setSaving(false);
    }
  };

  const pickLogo = async (f?: File) => {
    if (!f) return;
    try {
      set('logo', await readLogo(f));
    } catch (e) {
      onMessage(e instanceof Error ? e.message : 'Logo gagal dibaca.', true);
    }
  };

  const row = (label: React.ReactNode, field: React.ReactNode, help?: string) => (
    <div className="saka-o-row">
      <label className="saka-o-label">
        {label}
        {help && <Tooltip title={help}><sup className="text-[#017E84] ml-0.5 cursor-help">?</sup></Tooltip>}
      </label>
      <div className="min-w-0">{field}</div>
    </div>
  );
  const inp = (k: keyof Draft, placeholder?: string, extra?: Partial<React.ComponentProps<typeof Input>>) => (
    <Input variant="underlined" disabled={ro} value={(draft[k] as string) ?? ''} placeholder={placeholder} onChange={(e) => set(k, e.target.value)} {...extra} />
  );

  return (
    <div className="space-y-3">
      <div className="mm-card bg-white dark:bg-[#1A2537] px-4 py-3 flex flex-wrap items-center gap-3">
        <nav className="saka-breadcrumbs">
          <button type="button" className="saka-crumb-link" onClick={onBack}>Companies</button>
          <span className="saka-crumb-sep">/</span>
          <span className="saka-crumb-current">{company.name}</span>
        </nav>
        {canEdit && (
          <>
            <Button size="small" type="primary" icon={<SaveOutlined />} disabled={!dirty} loading={saving} onClick={() => void save()}>
              Save
            </Button>
            {dirty && (
              <Button size="small" icon={<UndoOutlined />} onClick={() => setDraft(toDraft(company))}>
                Discard
              </Button>
            )}
          </>
        )}
        <span className="ml-auto font-mono text-[11px] text-[#5A6A85]">{company.code}</span>
      </div>

      <div className="saka-form-sheet max-w-5xl mx-auto p-6 md:p-8">
        <div className="flex items-start justify-between gap-6">
          <div className="flex-1 min-w-0">
            <div className="text-[13px] font-semibold text-[#2A3547] dark:text-slate-300">Company Name</div>
            <Input
              variant="underlined"
              disabled={ro}
              value={draft.name}
              onChange={(e) => set('name', e.target.value)}
              className="saka-o-title"
              placeholder="e.g. PT Maju Jaya"
            />
          </div>
          <div className="saka-logo-box group" aria-label="Company logo">
            {draft.logo ? <img src={draft.logo} alt="Logo" /> : <span className="text-[13px] font-semibold text-[#714B67]"><CameraOutlined /> Your logo</span>}
            {canEdit && (
              <div className="saka-logo-actions">
                <Tooltip title="Upload logo (PNG/JPEG/WebP)">
                  <Button size="small" shape="circle" icon={<CameraOutlined />} onClick={() => fileRef.current?.click()} />
                </Tooltip>
                {draft.logo && (
                  <Tooltip title="Hapus logo">
                    <Button size="small" shape="circle" danger icon={<DeleteOutlined />} onClick={() => set('logo', '')} />
                  </Tooltip>
                )}
              </div>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                void pickLogo(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </div>
        </div>

        <Tabs
          className="mt-4"
          items={[
            {
              key: 'general',
              label: 'General Information',
              children: (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-12 gap-y-1 pt-2">
                  <div>
                    {row(
                      'Address',
                      <div className="space-y-1">
                        {inp('street', 'Street...')}
                        {inp('street2', 'Street 2...')}
                        <div className="grid grid-cols-[1fr_1fr_90px] gap-2">
                          {inp('city', 'City')}
                          {inp('state', 'State')}
                          {inp('zip', 'ZIP')}
                        </div>
                        {inp('country', 'Country')}
                      </div>
                    )}
                    {row('NPWP', inp('taxId', '00.000.000.0-000.000'), 'Nomor Pokok Wajib Pajak perusahaan; tampil di faktur.')}
                    {row('Company ID', inp('companyRegistry', 'NIB / nomor registrasi'), 'Nomor registrasi perusahaan (mis. NIB).')}
                    {row(
                      'Currency',
                      <Select
                        variant="underlined"
                        disabled={ro}
                        className="w-full"
                        value={draft.baseCurrency || 'IDR'}
                        onChange={(v) => set('baseCurrency', v)}
                        options={['IDR', 'USD', 'SGD', 'EUR', 'JPY', 'CNY', 'MYR'].map((c) => ({ value: c, label: c }))}
                      />
                    )}
                  </div>
                  <div>
                    {row('Phone', inp('phone', '+62 21 ...', { inputMode: 'tel' }))}
                    {row('Mobile', inp('mobile', '+62 8..', { inputMode: 'tel' }))}
                    {row('Email', inp('email', 'info@perusahaan.co.id', { type: 'email' }))}
                    {row('Website', inp('website', 'https://...', { type: 'url' }))}
                  </div>
                </div>
              )
            },
            {
              key: 'report',
              label: 'Report Layout',
              children: (
                <div className="pt-2 max-w-3xl">
                  {row(
                    'Report Footer',
                    <Input.TextArea
                      variant="underlined"
                      disabled={ro}
                      autoSize={{ minRows: 2, maxRows: 5 }}
                      value={draft.reportFooter ?? ''}
                      placeholder="mis. Bank BCA 123-456-789 a.n. PT Maju Jaya Nusantara"
                      onChange={(e) => set('reportFooter', e.target.value)}
                    />,
                    'Teks di bagian bawah setiap laporan / faktur yang dicetak.'
                  )}
                  <div className="text-[12px] text-[#5A6A85] mt-3">
                    Logo, nama, alamat, NPWP, dan kontak di atas otomatis tampil di header Print (Quotation, Sales Order, Invoice, dll.).
                  </div>
                </div>
              )
            }
          ]}
        />
      </div>
    </div>
  );
};
