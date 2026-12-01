# SAKA Core — Roadmap Menu & Fitur (Padanan Odoo Community 19)

Daftar semua modul ERP yang akan dibuat di **SAKA Core** (gratis / open-source), memakai aplikasi **Odoo Community** sebagai referensi. Modul khusus Enterprise ada di `saka-prime/docs/ROADMAP.md`.

Legenda: `[x]` sudah jalan · `[~]` parsial · `[ ]` belum. Status pipeline per fitur (Dev ⇄ QA ⇄ Test ⇄ Release) dilacak di `docs/CHECKLIST.md`.

Urutan prioritas: **P1** = inti ERP (wajib untuk rilis 1.0) · **P2** = operasional lanjutan · **P3** = pelengkap.

---

## Fondasi (berlaku untuk semua modul)

- [x] Multi-company & cabang, tenant scoping per `CompanyId`
- [x] Users, Access Groups, Model Access Rules
- [x] Apps Store: install / uninstall modul
- [x] Database Manager `/web/database/manager` (create, backup, duplicate, select), master password via `.env`
- [x] Developer mode `?debug=1`, field inspector
- [x] Menu `ir.ui.menu` dari database (CE/EE/add-on), Settings → Technical seperti Odoo; halaman Technical yang belum ada tampil sebagai placeholder
- [ ] Technical: Sequences, Server/Scheduled Actions, Email Templates, Record Rules, Views, Translations
- [~] **P1** View engine seragam ala Odoo — List, Kanban, Pivot (heatmap, drill-down, CSV) & Graph (bar/line/pie) selesai; Calendar belum
- [x] **P1** Control panel: search facet, filter, group by, pager, view switcher, seleksi + actions, export
- [ ] **P1** Favorites tersimpan per user (server-side)
- [ ] **P1** Breadcrumb & New / Save / Discard / Action (archive, duplicate, delete, export, import)
- [ ] **P1** Chatter di setiap dokumen: log note, kirim pesan, followers, activity
- [x] **P1** Attachments (`ir.attachment`): MinIO/S3 via `SAKA_MINIO_*`, fallback filestore lokal; di form SO, PO, Invoice
- [~] **P1** SAKA ORM ala Odoo di C# (`docs/ORM.md`): atribut `[SakaModel]`, Char/Text/Integer/Float/Monetary/Boolean/Date/Datetime/Selection/Many2One/One2Many/Many2Many; API fields_get, name_search, name_get, read, search_read + domain (&, |, !, path many2one), search_count, read_group, create/write/unlink (validasi, hooks onchange/constrains/ondelete, restrict, audit) + command x2many, archive, copy, schema upgrader, view generik di Settings → Technical (debug)
- [x] **P1** Many2one bisa diklik (→) ke record tujuan; smart button Invoice & Source Document membuka record
- [ ] **P1** Import / export CSV-XLSX di semua list view
- [ ] **P1** Record rules (multi-company, own documents)
- [ ] **P2** Activities & scheduled actions (cron)
- [ ] **P2** Sequence per dokumen (konfigurasi prefix & padding)
- [ ] **P2** Multi-currency & kurs
- [ ] **P2** Multi-language (ID / EN)
- [ ] **P2** Email keluar/masuk (template, mail alias)
- [~] **P2** Report engine (QWeb-like, cetak/Save as PDF dari browser): SO/Quotation, PO/RFQ, Invoice/Bill, Journal Entry + Print daftar di semua list view; PDF server-side belum
- [ ] **P3** Portal pelanggan/vendor

---

## 1. Sales — `sale_management` (P1)

**Menu:** Orders (Quotations, Orders, Sales Teams, Customers) · To Invoice (Orders to Invoice, Orders to Upsell) · Products (Products, Pricelists) · Reporting (Sales, Salespersons, Products, Customers) · Configuration

- [x] Quotation → Sales Order (confirm, cancel)
- [x] Delivery Order dari SO
- [x] Create invoice dari SO, menu To Invoice
- [ ] Quotation template & optional products
- [ ] Pricelist & diskon (per pelanggan, per qty, periode)
- [ ] Kirim quotation via email + PDF
- [ ] Down payment / invoice parsial
- [ ] Sales team & target
- [ ] Upsell & reorder
- [ ] Laporan Sales (pivot/graph)

## 2. CRM — `crm` (P1)

**Menu:** Sales (My Pipeline, My Activities, My Quotations, Teams, Customers) · Leads · Reporting (Forecast, Pipeline, Activities) · Configuration (Stages, Tags, Lost Reasons)

- [~] Customers/partners (via Contacts)
- [ ] Lead & opportunity, pipeline kanban per stage
- [ ] Konversi lead → opportunity → quotation
- [ ] Lost reason, tags, prioritas (bintang)
- [ ] Activity planner (call, meeting, email)
- [ ] Forecast pendapatan
- [ ] Lead scoring dasar

## 3. Contacts — `contacts` (P1)

- [x] Partner CRUD (perusahaan & individu)
- [ ] Hierarki perusahaan → kontak
- [x] Tags kontak (many2many) & rekening bank (one2many), NPWP, archive (data model + ORM)
- [ ] Banyak alamat (invoice, delivery)
- [ ] Rekening bank partner, NPWP
- [ ] Tags & kategori

## 4. Purchase — `purchase` (P1)

**Menu:** Orders (RFQs, Purchase Orders, Vendors) · Products · Reporting · Configuration

- [x] RFQ → Purchase Order (confirm, cancel)
- [x] Goods Receipt
- [ ] Vendor bill otomatis dari PO (3-way match: PO · receipt · bill)
- [ ] Vendor pricelist & lead time
- [ ] Kirim RFQ via email + PDF
- [ ] Purchase agreement / blanket order
- [ ] Laporan Purchase

## 5. Inventory — `stock` (P1)

**Menu:** Overview · Operations (Transfers, Receipts, Deliveries, Adjustments, Scrap, Replenishment) · Products (Products, Lots/Serial) · Reporting (Stock, Moves History, Valuation) · Configuration (Warehouses, Locations, Routes, Operation Types)

- [x] Produk, stok per gudang, stock ledger, adjustment
- [ ] Overview dashboard per operation type
- [ ] Lokasi bertingkat di dalam gudang
- [ ] Transfer internal antar gudang/lokasi
- [ ] Routes: 1/2/3-step receipt & delivery
- [ ] Reordering rules (min/max) & replenishment
- [ ] Lot & serial number, expiry date
- [ ] Scrap
- [ ] Inventory valuation (FIFO / Average) + laporan
- [ ] Barcode scan (web)
- [ ] Unit of measure & konversi

## 6. Invoicing — `account` (P1)

**Menu:** Customers (Invoices, Credit Notes, Payments, Customers) · Vendors (Bills, Refunds, Payments, Vendors) · Accounting (Journal Entries, Journal Items) · Reporting (Aged Receivable/Payable, Invoice Analysis) · Configuration (COA, Taxes, Journals, Payment Terms)

- [x] Customer invoice & vendor bill: CRUD, post, pay, cancel
- [x] Journal entries & Chart of Accounts
- [x] Auto-jurnal HPP dari delivery
- [x] Ekspor CSV aman (anti formula injection)
- [ ] Credit note / refund
- [ ] Payment terms & due date otomatis
- [ ] Pajak: PPN 11/12%, PPh, tax group
- [ ] Register payment parsial, rekonsiliasi pembayaran
- [ ] Aged receivable / payable
- [ ] Cetak PDF invoice + kirim email
- [ ] Journals (Sales, Purchase, Bank, Cash, Misc) dapat dikonfigurasi

## 7. Point of Sale — `point_of_sale` (P2)

**Menu:** Dashboard · Orders (Orders, Sessions, Payments, Customers) · Products · Reporting · Configuration (PoS, Payment Methods)

- [ ] Layar kasir: grid produk, kategori, search, barcode
- [ ] Keranjang, diskon, catatan
- [ ] Pembayaran tunai/non-tunai, kembalian, split payment
- [ ] Sesi kasir: buka/tutup, selisih kas
- [ ] Struk thermal (58/80 mm)
- [ ] Sinkron stok & jurnal saat sesi ditutup
- [ ] Mode offline
- [ ] Varian: Restaurant (meja, split bill, kitchen printer)

## 8. Project — `project` (P2)

**Menu:** Projects · My Tasks · Reporting (Tasks Analysis, Burndown) · Configuration (Stages, Tags)

- [ ] Project & task, kanban per stage
- [ ] Assignee, deadline, prioritas, tags
- [ ] Subtask & dependensi
- [ ] Timesheet pada task (lihat modul Timesheets)
- [ ] Milestone
- [ ] Gantt view (Prime)

## 9. Discuss — `mail` (P2)

- [ ] Channel & direct message
- [ ] Mention `@user`, notifikasi
- [ ] Chatter terintegrasi di dokumen
- [ ] Upload lampiran

## 10. Calendar — `calendar` (P2)

- [ ] Event, undangan, reminder
- [ ] View hari / minggu / bulan
- [ ] Sinkron Google / Outlook (P3)

## 11. Employees — `hr` (P2)

**Menu:** Employees · Departments · Reporting · Configuration (Job Positions, Work Locations, Tags)

- [ ] Data karyawan, departemen, jabatan, atasan
- [ ] Org chart
- [ ] Kontrak kerja dasar
- [ ] Dokumen karyawan

## 12. Time Off — `hr_holidays` (P2)

- [ ] Jenis cuti & alokasi
- [ ] Pengajuan & approval
- [ ] Kalender cuti tim

## 13. Attendances — `hr_attendance` (P2)

- [ ] Check-in / check-out (kiosk & web)
- [ ] Laporan jam kerja & lembur

## 14. Recruitment — `hr_recruitment` (P3)

- [ ] Lowongan, pelamar, pipeline kanban
- [ ] Jadwal interview

## 15. Expenses — `hr_expense` (P2)

- [ ] Klaim biaya + foto struk
- [ ] Approval manajer → jurnal & pembayaran

## 16. Timesheets — `hr_timesheet` (P2)

- [ ] Input jam per project/task
- [ ] Laporan per karyawan/proyek

## 17. Fleet — `fleet` (P3)

- [ ] Kendaraan, pengemudi, odometer
- [ ] Servis & biaya

## 18. Maintenance — `maintenance` (P3)

- [ ] Peralatan, tim, permintaan maintenance (kanban)
- [ ] Preventive schedule

## 19. Repairs — `repair` (P3)

- [ ] Order perbaikan, sparepart, invoice

## 20. Website & eCommerce — `website`, `website_sale` (P3)

- [ ] Website builder sederhana
- [ ] Katalog produk, keranjang, checkout
- [ ] Sinkron SO & stok

## 21. Marketing — `mass_mailing`, `event`, `survey` (P3)

- [ ] Email marketing & mailing list
- [ ] Events: tiket, peserta
- [ ] Survey / kuis

## 22. Lunch, Notes/To-Do, Live Chat (P3)

- [ ] To-Do pribadi
- [ ] Live chat website
- [ ] Lunch order

## 23. SAKA AI Chat (khas SAKA, P1)

- [x] Tanya laporan ERP live (sales, stok, invoice, audit)
- [x] Laporan keuangan YTD: pendapatan, laba, kas
- [x] Provider LLM yang bisa diatur: OpenRouter (default `openrouter/free`), OpenAI, Anthropic, custom OpenAI-compatible; API key terenkripsi
- [x] Fallback rule-based bila model tidak tersedia
- [ ] Grafik dalam jawaban, ekspor PDF/Excel
- [ ] Riwayat percakapan
- [ ] Aksi dari chat (buat quotation, cek stok) dengan konfirmasi

## 24. Lokalisasi Indonesia dasar (P1)

- [ ] COA standar PSAK
- [ ] PPN 11/12%, PPh 23
- [ ] Format NPWP / NIK, Rupiah, alamat (provinsi, kota)
- [ ] Bahasa Indonesia penuh

## 25. Add-ons Core

- [ ] `saka.addon.pos-basic` — digabung dengan modul Point of Sale
- [ ] `saka.addon.courier-id` — ongkir & lacak resi JNE / J&T / SiCepat di Delivery Order
