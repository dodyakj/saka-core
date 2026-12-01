import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Badge, Button, Drawer, Empty, Modal, Popconfirm, Spin, Tag, Tooltip } from 'antd';
import {
  CloudServerOutlined,
  DeleteOutlined,
  DownloadOutlined,
  FileExcelOutlined,
  FileImageOutlined,
  FileOutlined,
  FilePdfOutlined,
  FileWordOutlined,
  EyeOutlined,
  ExportOutlined,
  InboxOutlined,
  PaperClipOutlined,
  PrinterOutlined
} from '@ant-design/icons';
import { apiFetch } from '../api';

interface Attachment {
  id: string;
  name: string;
  size: number;
  contentType: string;
  uploadedAt: string;
  uploadedBy?: string | null;
}

interface StorageInfo {
  backend: 'minio' | 'local';
  location: string;
  fallbackReason?: string | null;
  maxBytes: number;
}

interface Props {
  token: string;
  /** Odoo-style res_model, e.g. sale.order, purchase.order, account.move */
  model: string;
  resId: string;
  title?: string;
  onMessage?: (msg: string, isError?: boolean) => void;
}

/** Whitelisted preview types (never HTML/SVG → no script execution from blob URLs). */
const PREVIEW_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  txt: 'text/plain;charset=utf-8',
  csv: 'text/plain;charset=utf-8',
  log: 'text/plain;charset=utf-8',
  json: 'text/plain;charset=utf-8',
  md: 'text/plain;charset=utf-8'
};
const previewType = (name: string) => PREVIEW_TYPES[name.toLowerCase().split('.').pop() ?? ''];

const fmtSize = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

const iconFor = (a: Attachment) => {
  const n = a.name.toLowerCase();
  if (a.contentType.startsWith('image/')) return <FileImageOutlined className="text-emerald-500" />;
  if (n.endsWith('.pdf')) return <FilePdfOutlined className="text-red-500" />;
  if (/\.(xlsx?|csv)$/.test(n)) return <FileExcelOutlined className="text-green-600" />;
  if (/\.docx?$/.test(n)) return <FileWordOutlined className="text-blue-600" />;
  return <FileOutlined className="text-[#5A6A85]" />;
};

/** Paperclip button (Odoo chatter style) + drawer with drag-drop upload. */
export const AttachmentsButton: React.FC<Props> = ({ token, model, resId, title, onMessage }) => {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Attachment[]>([]);
  const [storage, setStorage] = useState<StorageInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const qs = `model=${encodeURIComponent(model)}&resId=${encodeURIComponent(resId)}`;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await apiFetch<Attachment[]>(`/api/attachments?${qs}`, token));
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [qs, token]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (open && !storage) apiFetch<StorageInfo>('/api/attachments/storage', token).then(setStorage).catch(() => undefined);
  }, [open, storage, token]);

  const upload = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (!list.length) return;
    const max = storage?.maxBytes ?? 25 * 1024 * 1024;
    const tooBig = list.find((f) => f.size > max);
    if (tooBig) {
      onMessage?.(`${tooBig.name} melebihi batas ${fmtSize(max)}.`, true);
      return;
    }
    const fd = new FormData();
    fd.append('model', model);
    fd.append('resId', resId);
    list.slice(0, 10).forEach((f) => fd.append('file', f, f.name));
    setUploading(true);
    try {
      const res = await fetch('/api/attachments', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: fd });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      onMessage?.(`${list.length} file terlampir.`);
      await load();
    } catch (e) {
      onMessage?.(e instanceof Error ? e.message : 'Upload gagal.', true);
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const [preview, setPreview] = useState<{ att: Attachment; url: string; type: string; text?: string } | null>(null);
  const [previewing, setPreviewing] = useState<string | null>(null);

  const fetchBlob = async (a: Attachment, type?: string) => {
    const res = await fetch(`/api/attachments/${a.id}/download?${qs}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const raw = await res.blob();
    return type ? new Blob([raw], { type }) : raw;
  };

  const openPreview = async (a: Attachment) => {
    const type = previewType(a.name);
    if (!type) return void download(a);
    setPreviewing(a.id);
    try {
      const blob = await fetchBlob(a, type);
      setPreview({ att: a, url: URL.createObjectURL(blob), type, text: type.startsWith('text/') ? (await blob.text()).slice(0, 200_000) : undefined });
    } catch (e) {
      onMessage?.(e instanceof Error ? e.message : 'Preview gagal.', true);
    } finally {
      setPreviewing(null);
    }
  };

  const closePreview = () => {
    if (preview) setTimeout(() => URL.revokeObjectURL(preview.url), 60_000);
    setPreview(null);
  };

  const openInNewTab = (print = false) => {
    if (!preview) return;
    const w = window.open(preview.url, '_blank');
    if (!w) return onMessage?.('Pop-up diblokir browser. Izinkan pop-up untuk situs ini.', true);
    if (print && !preview.type.includes('pdf')) w.addEventListener('load', () => w.print(), { once: true });
  };

  const download = async (a: Attachment) => {
    try {
      const url = URL.createObjectURL(await fetchBlob(a));
      const link = document.createElement('a');
      link.href = url;
      link.download = a.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      onMessage?.(e instanceof Error ? e.message : 'Download gagal.', true);
    }
  };

  const remove = async (a: Attachment) => {
    try {
      await apiFetch(`/api/attachments/${a.id}?${qs}`, token, { method: 'DELETE' });
      setItems((xs) => xs.filter((x) => x.id !== a.id));
    } catch (e) {
      onMessage?.(e instanceof Error ? e.message : 'Hapus gagal.', true);
    }
  };

  return (
    <>
      <Tooltip title="Attachments">
        <Badge count={items.length} size="small" offset={[-4, 4]} color="#00A1FF">
          <Button size="small" shape="round" icon={<PaperClipOutlined />} onClick={() => setOpen(true)}>
            {items.length ? '' : 'Lampiran'}
          </Button>
        </Badge>
      </Tooltip>
      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        width={460}
        title={
          <span className="flex items-center gap-2">
            <PaperClipOutlined className="text-[#00A1FF]" /> Lampiran {title ? <span className="font-mono text-[12px] text-[#5A6A85]">{title}</span> : null}
          </span>
        }
      >
        <div className="space-y-4">
          <div
            role="button"
            tabIndex={0}
            onClick={() => inputRef.current?.click()}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && inputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              void upload(e.dataTransfer.files);
            }}
            className={`rounded-xl border-2 border-dashed p-6 text-center cursor-pointer transition ${
              dragOver ? 'border-[#00A1FF] bg-[#00A1FF]/10' : 'border-[#D5DDE6] dark:border-slate-600 hover:border-[#00A1FF] hover:bg-[#00A1FF]/5'
            }`}
          >
            {uploading ? (
              <Spin />
            ) : (
              <>
                <InboxOutlined className="text-3xl text-[#00A1FF]" />
                <div className="mt-2 text-[13px] font-medium text-[#111C2D] dark:text-white">Tarik file ke sini atau klik untuk memilih</div>
                <div className="text-[11px] text-[#5A6A85]">Maks {fmtSize(storage?.maxBytes ?? 25 * 1024 * 1024)} per file · hingga 10 file</div>
              </>
            )}
            <input ref={inputRef} type="file" multiple hidden onChange={(e) => e.target.files && void upload(e.target.files)} />
          </div>

          {loading ? (
            <div className="py-6 text-center">
              <Spin />
            </div>
          ) : items.length === 0 ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Belum ada lampiran" />
          ) : (
            <ul className="space-y-2">
              {items.map((a) => (
                <li
                  key={a.id}
                  className="saka-chat-in group flex items-center gap-3 rounded-xl border border-[#E0E6EB] dark:border-slate-700 px-3 py-2 hover:border-[#00A1FF]/50 transition"
                >
                  <span className="text-xl">{iconFor(a)}</span>
                  <button type="button" onClick={() => void openPreview(a)} className="min-w-0 flex-1 text-left" title={previewType(a.name) ? 'Preview' : 'Download'}>
                    <div className="truncate text-[13px] font-medium text-[#111C2D] dark:text-white hover:text-[#00A1FF]">{a.name}</div>
                    <div className="text-[11px] text-[#5A6A85]">
                      {fmtSize(a.size)} · {new Date(a.uploadedAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}
                    </div>
                  </button>
                  {previewType(a.name) && (
                    <Tooltip title="Preview">
                      <Button type="text" size="small" icon={<EyeOutlined />} loading={previewing === a.id} onClick={() => void openPreview(a)} />
                    </Tooltip>
                  )}
                  <Tooltip title="Download">
                    <Button type="text" size="small" icon={<DownloadOutlined />} onClick={() => void download(a)} />
                  </Tooltip>
                  <Popconfirm title={`Hapus ${a.name}?`} onConfirm={() => void remove(a)} okText="Hapus" okButtonProps={{ danger: true }}>
                    <Button type="text" size="small" danger icon={<DeleteOutlined />} />
                  </Popconfirm>
                </li>
              ))}
            </ul>
          )}

          {storage && (
            <div className="flex items-center gap-2 text-[11px] text-[#5A6A85] pt-2 border-t border-[#EEF2F6] dark:border-slate-700/60">
              <CloudServerOutlined />
              Storage:
              <Tag color={storage.backend === 'minio' ? 'green' : 'default'} className="m-0">
                {storage.backend === 'minio' ? `MinIO · ${storage.location}` : 'Filestore lokal'}
              </Tag>
              {storage.fallbackReason && (
                <Tooltip title={storage.fallbackReason}>
                  <span className="underline decoration-dotted cursor-help">kenapa?</span>
                </Tooltip>
              )}
            </div>
          )}
        </div>
      </Drawer>
      <Modal
        open={!!preview}
        onCancel={closePreview}
        width="min(1100px, 94vw)"
        centered
        destroyOnHidden
        title={
          <span className="flex items-center gap-2 pr-8">
            {preview && iconFor(preview.att)}
            <span className="truncate">{preview?.att.name}</span>
            <span className="text-[11px] font-normal text-[#5A6A85]">{preview && fmtSize(preview.att.size)}</span>
          </span>
        }
        footer={
          <div className="flex justify-end gap-2">
            <Button icon={<ExportOutlined />} onClick={() => openInNewTab(false)}>
              Buka di tab baru
            </Button>
            <Button icon={<PrinterOutlined />} onClick={() => openInNewTab(true)}>
              Print
            </Button>
            <Button type="primary" icon={<DownloadOutlined />} onClick={() => preview && void download(preview.att)}>
              Download
            </Button>
          </div>
        }
      >
        {preview && (
          <div className="h-[72vh] rounded-lg overflow-hidden bg-[#525659] flex items-center justify-center">
            {preview.type === 'application/pdf' ? (
              <iframe title={preview.att.name} src={preview.url} className="w-full h-full border-0 bg-white" />
            ) : preview.type.startsWith('image/') ? (
              <img src={preview.url} alt={preview.att.name} className="max-w-full max-h-full object-contain" />
            ) : (
              <pre className="w-full h-full overflow-auto m-0 p-4 bg-white dark:bg-[#111827] text-[12px] font-mono whitespace-pre-wrap">{preview.text}</pre>
            )}
          </div>
        )}
      </Modal>
    </>
  );
};
