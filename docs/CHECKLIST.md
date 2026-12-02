# SAKA ERP — Checklist Fitur: Dev ⇄ QA ⇄ Test ⇄ Build/Release

Status per 2026-12-01 (SAKABETA0.1). Daftar lengkap modul/fitur yang akan dibuat: `docs/ROADMAP.md` (Core) dan `saka-prime/docs/ROADMAP.md` (Prime).

**Alur:** setiap fitur bergerak kiri → kanan. Kalau QA/Test gagal, fitur kembali ke **Dev** (⇄).

| Kolom | Artinya selesai bila… |
|---|---|
| **Dev** | Kode backend + frontend ada dan bisa dipakai dari UI (bukan sekadar tampilan statis) |
| **QA** | Dicek manual di browser: klik, isi form, simpan, data benar (light & dark mode) |
| **Test** | Ada tes otomatis: `dotnet test` (backend) dan/atau E2E Playwright (UI) |
| **Release** | Masuk build `npm run build` + backend di-restart, live di `saka.inkraf.com`, di-tag git |

Legenda: ✅ selesai · 🟡 parsial · ⬜ belum · 🔁 gagal, balik ke Dev

> Catatan Release: frontend terbaru sudah di-copy ke `wwwroot` (live via tunnel), tapi **backend belum di-restart** dan belum ada tag rilis → kolom Release semua masih ⬜/🟡.

---

## 0. UI / UX & Platform

| Fitur | Dev | QA | Test | Release |
|---|:-:|:-:|:-:|:-:|
| Tema MaterialM light/dark | ✅ | ✅ | ⬜ | 🟡 |
| Login tanpa akun demo (kredensial di `.env`) | ✅ | ⬜ | ✅ | ⬜ |
| Home Menu + Search installed apps | ✅ | ✅ | ⬜ | 🟡 |
| Fix blank page setelah login (React #310) | ✅ | ✅ | ⬜ | 🟡 |
| Header: hapus pill nav semua-app, bar *App · submenu* | ✅ | ✅ | ⬜ | 🟡 |
| Sidebar mode: hapus icon rail kiri | ✅ | ⬜ | ⬜ | 🟡 |
| Home: hapus hero welcome + kartu KPI, langsung grid app | ✅ | ✅ | ⬜ | 🟡 |
| Animasi UI (transisi halaman, tile, kartu, tabel) | ✅ | 🟡 | ⬜ | 🟡 |
| Database Manager di URL sendiri `/web/database/manager` | ✅ | ⬜ | ⬜ | ⬜ |
| Master password DB Manager dari `.env` (tidak tampil di UI) | ✅ | ⬜ | ✅ | ⬜ |
| Ctrl+K Command Palette, `?debug=1`, Docs portal | ✅ | 🟡 | ⬜ | 🟡 |
| Breadcrumb (List › Record) + New/Save/Discard seragam | ⬜ | ⬜ | ⬜ | ⬜ |
| **View engine** (`SakaViewEngine.tsx`): search facet + autocomplete, Filters (OR dalam grup, AND antar grup), Group By bertingkat + subtotal, Favorites, pager, List ⇄ Kanban, sort kolom, seleksi + Actions, export CSV aman, kolom opsional | ✅ | ✅ | ⬜ | 🟡 |
| View engine dipakai di Sales, Purchase, Inventory (Products & Moves), Invoicing (Invoices, Bills, Journals, COA), Contacts | ✅ | ✅ | ⬜ | 🟡 |
| Invoicing: klik Journal → drawer detail, klik akun COA → General Ledger | ✅ | ✅ | ⬜ | 🟡 |
| View engine: Pivot (measure, baris/kolom, flip, heatmap, drill-down ke list, CSV) & Graph (bar/stacked, line, pie, klik → drill-down) | ✅ | ✅ | ⬜ | 🟡 |
| View engine: Calendar, Activity | ⬜ | ⬜ | ⬜ | ⬜ |
| Print: dokumen SO/Quotation, PO/RFQ, Invoice/Bill, Journal Entry (A4, multi-record) + Print daftar (filter & grup) | ✅ | ✅ | ⬜ | 🟡 |
| Attachments: upload drag-drop, list, download, hapus; MinIO (`SAKA_MINIO_*`) atau filestore lokal `/tmp/saka-filestore` | ✅ | 🟡 lokal diuji, MinIO belum | ⬜ | 🟡 |
| AI Chat: fix 500 (ORDER BY decimal di SQLite), setting provider/model/API key (OpenRouter free default, OpenAI, Anthropic, custom), test koneksi, riwayat percakapan, fallback rule-based | ✅ | ✅ | ⬜ | 🟡 butuh restart backend |
| Home: ikon ramping, label saat hover, drag-drop urutan (animasi geser, tersimpan per browser) | ✅ | ✅ | ⬜ | ✅ |
| SAKA ORM: atribut field (m2o, o2m, m2m, selection, monetary…), registry 15 model, API fields_get / name_search / name_get / read, filter company + izin | ✅ | ✅ | ⬜ | 🟡 butuh restart backend |
| Many2one klik → buka record (Customer/Vendor/Partner), smart button Invoice, Source Document → SO/PO | ✅ | ✅ (m2o & smart button), 🟡 Source Document butuh backend baru | ⬜ | 🟡 |
| ORM tahap 2: search_read + domain, search_count, read_group (granularitas tanggal), create/write/unlink (validasi required/selection/m2o, hooks, ondelete restrict, audit, all-or-nothing) | ✅ | ✅ 8 unit test + smoke HTTP | ✅ | 🟡 butuh restart backend |
| ORM tahap 3: command x2many (0–6), domain x2many, active/archive, copy(), schema upgrader aditif, model baru Tags (m2m) & Rekening Bank (o2m) | ✅ | ✅ 3 unit test baru (28 total) | ✅ | 🟡 butuh restart backend |
| Settings → Technical → Models (debug=1): list & form generik dari fields_get | ✅ | 🟡 UI tampil; data butuh backend baru | ⬜ | 🟡 |
| Settings → SAKA-AI & Storage; add-on `saka.addon.storage-minio` (MinIO per perusahaan, secret terenkripsi, test koneksi) | ✅ | ✅ API (lokal) · MinIO belum diuji | ⬜ | 🟡 |
| Menu data-driven `ir.ui.menu`: katalog base CE (Settings + Technical lengkap), app CE & EE, menu dari manifest add-on, sync noupdate, filter modul/izin/debug, editor Menu Items + Submenus, System Parameters, Audit Logs | ✅ | ✅ 1 test (29 total) + browser | ✅ | ✅ live di 5080 |
| Preview lampiran (PDF, gambar, teks) di modal + buka di tab baru / print / download; CSP `frame-src blob:` | ✅ | ✅ browser | ⬜ | ✅ |
| Print = report preview di tab baru (halaman A4, toolbar Print / Save PDF) untuk SO, PO, Invoice, Journal, list | ✅ | ✅ browser | ⬜ | ✅ |
| Scheduled Actions (`ir.cron`): runner 30 detik, 4 job bawaan, Run Manually, batas jumlah eksekusi, audit | ✅ | ✅ 1 test (31 total) + browser | ✅ | ✅ |
| Email Templates (`mail.template`): placeholder aman `{{ object.x }}`, escape + sanitasi, 4 template bawaan, Preview di sandbox | ✅ | ✅ 1 test (33 total) + browser | ✅ | ✅ |
| Form produk bertab (General, Sales, Purchase, Inventory, Accounting, Notes) + Product Categories; many2one klik nama record (tanpa panah); header form + statusbar chevron | ✅ | ✅ 1 test + browser | ✅ | ✅ |
| SAKA-AI bawaan tanpa model: sapaan, identitas, bantuan, panduan cara pakai, laporan dengan kalimat natural | ✅ | ✅ | ⬜ | 🟡 |
| Simpan Favorites ke server (per user) | ⬜ | ⬜ | ⬜ | ⬜ |
| Responsif mobile | ⬜ | ⬜ | ⬜ | ⬜ |
| Code-splitting bundle (1,78 MB → < 500 KB/chunk) | ⬜ | ⬜ | ⬜ | ⬜ |
| E2E Playwright suite di CI | ⬜ | ⬜ | ⬜ | ⬜ |

## 1. Sales (Core)

| Fitur | Dev | QA | Test | Release |
|---|:-:|:-:|:-:|:-:|
| Quotation/SO CRUD, confirm, cancel | ✅ | ⬜ | 🟡 | 🟡 |
| Delivery Order post (stok keluar + auto-jurnal HPP) | ✅ | ⬜ | 🟡 | 🟡 |
| Create Invoice dari SO, menu To Invoice | ✅ | ⬜ | 🟡 | 🟡 |
| Price list & diskon | ⬜ | ⬜ | ⬜ | ⬜ |
| Cetak PDF quotation/SO | ⬜ | ⬜ | ⬜ | ⬜ |
| Laporan Sales | ⬜ | ⬜ | ⬜ | ⬜ |

## 2. Purchase (Core)

| Fitur | Dev | QA | Test | Release |
|---|:-:|:-:|:-:|:-:|
| RFQ/PO CRUD, confirm, cancel | ✅ | ⬜ | 🟡 | 🟡 |
| Goods Receipt post (stok masuk) | ✅ | ⬜ | 🟡 | 🟡 |
| Vendor Bill otomatis dari PO | ⬜ | ⬜ | ⬜ | ⬜ |
| Laporan Purchase | ⬜ | ⬜ | ⬜ | ⬜ |

## 3. Inventory (Core)

| Fitur | Dev | QA | Test | Release |
|---|:-:|:-:|:-:|:-:|
| Produk CRUD, stok per gudang, Stock Ledger, Adjustment | ✅ | 🟡 | 🟡 | 🟡 |
| Submenu Overview / Operations (Receipts, Deliveries, Internal, All Transfers) / Products / Reporting | ✅ | ✅ browser | ⬜ | 🟡 |
| Transfers: status Waiting/Ready/Done/Cancelled, Quantity per baris, Validate, Check Availability, cetak slip | ✅ | ✅ API + browser | ✅ 1 test | 🟡 |
| Backorder (Create Backorder / No Backorder); SO/PO baru Delivered/Received setelah semua transfer selesai | ✅ | ✅ API | ✅ | 🟡 |
| Return (reverse transfer): retur pelanggan (kredit HPP) dan retur ke vendor | ✅ | ✅ API | ✅ | 🟡 |
| Transfer antar gudang (Internal Transfer, nilai rata-rata, tanpa jurnal) | ✅ | ⬜ | ✅ | 🟡 |
| SO/PO: smart button Delivery/Receipt membuka transfer; produk jasa tidak dibuatkan transfer | ✅ | ✅ browser | ⬜ | 🟡 |
| Reorder rule / minimum stock | ⬜ | ⬜ | ⬜ | ⬜ |
| Lot / serial number | ⬜ | ⬜ | ⬜ | ⬜ |

## 4. Invoicing (Core)

| Fitur | Dev | QA | Test | Release |
|---|:-:|:-:|:-:|:-:|
| Customer Invoice & Vendor Bill: CRUD, post, pay, cancel | ✅ | ⬜ | 🟡 | 🟡 |
| Create Invoice/Bill dari SO/PO sesuai kebijakan produk (ordered / delivered qty); kolom Delivered & Invoiced; status To Invoice / Fully Invoiced | ✅ | ✅ API | ✅ | 🟡 |
| Credit Note / Vendor Refund (Add Credit Note: partial = draft, full = posting + imbangi faktur); retur barang → Create Invoice jadi credit note | ✅ | ✅ API + browser | ✅ | 🟡 |
| Register Payment sebagian/penuh, Amount Due, status Not Paid / Partially Paid / Paid / Reversed, menu Payments, batal pembayaran | ✅ | ✅ browser | ✅ | 🟡 |
| Jurnal: bill dari PO mengosongkan akun "Penerimaan Barang Belum Difaktur" (2102-01), PPN Masukan (1105-01); cancel faktur posted membalik jurnal | ✅ | ⬜ | ✅ | 🟡 |
| Journal Entries, COA, ekspor CSV aman | ✅ | ⬜ | 🟡 | 🟡 |
| Payment terms & aging piutang/hutang | ⬜ | ⬜ | ⬜ | ⬜ |
| Cetak PDF invoice | ⬜ | ⬜ | ⬜ | ⬜ |

## 5. Accounting (Prime)

| Fitur | Dev | QA | Test | Release |
|---|:-:|:-:|:-:|:-:|
| Dashboard (Sales/Purchases/Bank/Misc) | ✅ | ✅ | ⬜ | 🟡 |
| Balance Sheet + toggle Draft | ✅ | ✅ | ⬜ | 🟡 |
| **Klik akun di COA → drawer General Ledger (saldo berjalan)** | ✅ | ✅ | ⬜ | 🟡 |
| **Klik baris Balance Sheet / akun di Journal → General Ledger** | ✅ | ⬜ | ⬜ | 🟡 |
| **Tombol New → form Journal Entry (debit = credit), Save Draft / Post** | ✅ | 🟡 (form dibuka, belum disimpan) | ⬜ | 🟡 |
| **Tombol Post pada jurnal Draft** | ✅ | ⬜ | ⬜ | 🟡 |
| Klik baris Invoices → buka di Invoicing | ✅ | ⬜ | ⬜ | 🟡 |
| COA: tambah/ubah akun (butuh endpoint backend baru) | ⬜ | ⬜ | ⬜ | ⬜ |
| Laporan Laba Rugi (P&L) detail | ⬜ | ⬜ | ⬜ | ⬜ |
| Rekonsiliasi bank | ⬜ | ⬜ | ⬜ | ⬜ |
| Aset tetap & penyusutan | ⬜ | ⬜ | ⬜ | ⬜ |
| PDF Balance Sheet proper (bukan `window.print`) | ⬜ | ⬜ | ⬜ | ⬜ |

## 6. CRM & Contacts (Core)

| Fitur | Dev | QA | Test | Release |
|---|:-:|:-:|:-:|:-:|
| Partner CRUD | ✅ | ⬜ | 🟡 | 🟡 |
| Pipeline CRM (lead → opportunity, kanban) | ⬜ | ⬜ | ⬜ | ⬜ |
| Aktivitas / follow-up | ⬜ | ⬜ | ⬜ | ⬜ |

## 7. SAKA AI Chat (Core)

| Fitur | Dev | QA | Test | Release |
|---|:-:|:-:|:-:|:-:|
| Chat laporan ERP live | ✅ | ✅ | 🟡 | 🟡 |
| Laporan keuangan YTD: pendapatan, laba, kas | ✅ | ✅ (video demo) | ⬜ | 🟡 |
| Grafik di jawaban + ekspor PDF/Excel | ⬜ | ⬜ | ⬜ | ⬜ |
| Riwayat percakapan tersimpan | ⬜ | ⬜ | ⬜ | ⬜ |

## 8. Settings, SuperAdmin & Apps Store (Core)

| Fitur | Dev | QA | Test | Release |
|---|:-:|:-:|:-:|:-:|
| Users, Access Groups, switch company | ✅ | ⬜ | ✅ | 🟡 |
| Database Manager: create/backup/duplicate/select | ✅ | ⬜ | ✅ | 🟡 |
| Aktivasi lisensi Prime | ✅ | ⬜ | 🟡 | 🟡 |
| Install/uninstall modul | ✅ | ⬜ | ✅ | 🟡 |
| Konfigurasi perusahaan (logo, alamat, pajak) | ⬜ | ⬜ | ⬜ | ⬜ |

## 9. Modul Core yang masih placeholder

| Fitur | Dev | QA | Test | Release |
|---|:-:|:-:|:-:|:-:|
| Point of Sale (kasir, keranjang, bayar, struk, sinkron stok) | ⬜ | ⬜ | ⬜ | ⬜ |
| Project & Discuss (task kanban, timesheet, chat) | ⬜ | ⬜ | ⬜ | ⬜ |
| Employees (karyawan, departemen, jabatan) | ⬜ | ⬜ | ⬜ | ⬜ |

## 10. Add-ons

| Add-on | Dev | QA | Test | Release |
|---|:-:|:-:|:-:|:-:|
| `saka.addon.pos-basic` (Core) | ⬜ | ⬜ | ⬜ | ⬜ |
| `saka.addon.courier-id` — ongkir & resi JNE/J&T/SiCepat (Core) | ⬜ | ⬜ | ⬜ | ⬜ |
| `saka.addon.efaktur-coretax` — NSFP & XML Coretax (Prime) | ⬜ | ⬜ | ⬜ | ⬜ |
| `saka.addon.payroll-id` — PPh 21 TER, BPJS (Prime) | ⬜ | ⬜ | ⬜ | ⬜ |

## 11. Modul SAKA Prime lain

| Modul | Dev | QA | Test | Release |
|---|:-:|:-:|:-:|:-:|
| Manufacturing (MRP II): work order list | 🟡 | ⬜ | ⬜ | 🟡 |
| MRP: BOM bertingkat, MO, quality control | ⬜ | ⬜ | ⬜ | ⬜ |
| Consolidation: trial balance gabungan | 🟡 | ⬜ | ⬜ | 🟡 |
| Consolidation: eliminasi antar-perusahaan | ⬜ | ⬜ | ⬜ | ⬜ |
| SAKA Studio: form builder | ⬜ | ⬜ | ⬜ | ⬜ |
| SAKA Insight: forecast / dashboard builder | 🟡 | ⬜ | ⬜ | 🟡 |
| Coretax & Bank H2H: alur ekspor nyata | ⬜ | ⬜ | ⬜ | ⬜ |
| Helpdesk, Documents & Sign | ⬜ | ⬜ | ⬜ | ⬜ |

## 12. Infrastruktur & Release

| Item | Dev | QA | Test | Release |
|---|:-:|:-:|:-:|:-:|
| Cloudflare Tunnel `saka.inkraf.com` → `localhost:5080` | ✅ | ✅ | — | ✅ |
| `.env` / `.env.example` untuk kredensial | ✅ | ⬜ | ✅ | ⬜ (perlu restart backend) |
| Ganti password SuperAdmin (sempat tampil publik) | ⬜ | ⬜ | — | ⬜ |
| Script build-release (build FE → wwwroot → restart → tag) | ⬜ | ⬜ | ⬜ | ⬜ |
| Video demo AI laporan keuangan (`demo/saka-ai-laporan-keuangan.mp4`) | ✅ | ✅ | — | ✅ |
