import React, { useEffect, useRef, useState } from 'react';
import { Button, Input } from 'antd';
import { DeleteOutlined, PictureOutlined, SaveOutlined } from '@ant-design/icons';
import { apiFetch } from '../api';
import { getBranding, loadBranding, onBranding, safeImage } from '../branding';

const MAX_BG_PX = 1920;

/** Scales an image to max 1920 px and encodes it as JPEG (keeps the stored background small). */
const readBackground = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) return reject(new Error('Background harus PNG, JPEG, atau WebP.'));
    if (file.size > 15 * 1024 * 1024) return reject(new Error('File maksimal 15 MB.'));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, MAX_BG_PX / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      let q = 0.85;
      let out = c.toDataURL('image/jpeg', q);
      while (out.length > 2_700_000 && q > 0.4) out = c.toDataURL('image/jpeg', (q -= 0.15));
      if (out.length > 2_700_000) return reject(new Error('Gambar terlalu besar.'));
      resolve(out);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Gambar tidak bisa dibaca.'));
    };
    img.src = url;
  });

/** Settings → Branding: app title (tab + login), login background. The favicon follows the company logo. */
export const BrandingSettings: React.FC<{ token: string; canEdit: boolean; onMessage: (m: string, e?: boolean) => void }> = ({ token, canEdit, onMessage }) => {
  const [brand, setBrand] = useState(getBranding());
  const [title, setTitle] = useState(brand.title);
  const [bg, setBg] = useState<string | null>(brand.loginBackground);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const off = onBranding((b) => {
      setBrand(b);
      setTitle(b.title);
      setBg(b.loginBackground);
    });
    void loadBranding();
    return () => {
      off();
    };
  }, []);

  const dirty = title !== brand.title || bg !== brand.loginBackground;
  const save = async () => {
    setSaving(true);
    try {
      await apiFetch('/api/branding', token, {
        method: 'PUT',
        body: JSON.stringify({ title, loginBackground: bg === brand.loginBackground ? null : bg ?? '' })
      });
      await loadBranding();
      onMessage('Branding disimpan.');
    } catch (e) {
      onMessage(e instanceof Error ? e.message : 'Gagal menyimpan branding.', true);
    } finally {
      setSaving(false);
    }
  };
  const preview = safeImage(bg);
  const logo = safeImage(brand.logo);

  return (
    <>
      <div className="saka-setting">
        <div className="saka-setting-title">Judul Aplikasi</div>
        <div className="saka-setting-help">Tampil di tab browser dan halaman login</div>
        <Input variant="underlined" className="mt-1 max-w-sm" maxLength={60} disabled={!canEdit} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="SAKA ERP" />
        <div className="saka-setting-help mt-3 flex items-center gap-2">
          <span>Favicon & logo login:</span>
          {logo ? <img src={logo} alt="" className="h-6 max-w-[80px] object-contain border border-[#E5EAEF] rounded bg-white p-0.5" /> : <span className="italic">belum ada logo</span>}
          <span>— diambil dari logo perusahaan (Companies → Update Info).</span>
        </div>
      </div>
      <div className="saka-setting">
        <div className="saka-setting-title">Background Halaman Login</div>
        <div className="saka-setting-help">Gambar wallpaper di belakang form login (otomatis diperkecil)</div>
        <div className="mt-2 flex items-center gap-3">
          <div
            className="w-40 h-24 rounded-md border border-[#E5EAEF] dark:border-slate-700 bg-[#F3F5F8] bg-cover bg-center flex items-center justify-center text-[11px] text-[#6B7280]"
            style={preview ? { backgroundImage: `url("${preview}")` } : undefined}
          >
            {!preview && 'Default'}
          </div>
          {canEdit && (
            <div className="flex flex-col gap-1.5">
              <Button size="small" icon={<PictureOutlined />} onClick={() => fileRef.current?.click()}>
                Pilih gambar
              </Button>
              {preview && (
                <Button size="small" danger icon={<DeleteOutlined />} onClick={() => setBg(null)}>
                  Hapus
                </Button>
              )}
            </div>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              try {
                setBg(await readBackground(f));
              } catch (err) {
                onMessage(err instanceof Error ? err.message : 'Gagal membaca gambar.', true);
              }
            }}
          />
        </div>
        {canEdit && (
          <Button className="mt-3" size="small" type="primary" icon={<SaveOutlined />} disabled={!dirty} loading={saving} onClick={() => void save()}>
            Simpan Branding
          </Button>
        )}
      </div>
    </>
  );
};
