# SAKA Core — Open-Source Enterprise Resource Planning (Web-Based)

> **"The Pillar of Modern Enterprise"**  
> Sistem ERP modern **web-based** berbasis **C# (.NET 9)**, **PostgreSQL 16+**, dan **React + TypeScript + Tailwind CSS**.

**SAKA Core** adalah edisi *open-source* (setara *Odoo Community Edition*) yang berdiri pada repository terpisah dari **SAKA Prime** (*Enterprise Edition*, setara *Odoo Enterprise Edition*).

---

## Fitur Utama SAKA Core (Gratis / Open Edition)

- **Sales & CRM:** Quotation, Sales Order (`SO`), Surat Jalan (`Delivery Order`), dan Faktur Penjualan (`OUT_INVOICE`).
- **Purchase:** Request for Quotation (`RFQ`), Purchase Order (`PO`), Penerimaan Barang (`Goods Receipt`), dan Vendor Bill (`IN_INVOICE`).
- **Inventory & Multi-Gudang:** Saldo stok *real-time* dengan *Optimistic Concurrency* (`RowVersion`), *Immutable Stock Ledger*, dan metode costing `AVERAGE` / `FIFO`.
- **Invoicing & Basic Accounting:** Chart of Accounts (COA), `JournalEntry` dengan validasi keseimbangan `Debit == Credit`, serta *Auto-Jurnal HPP & Persediaan* secara atomik saat posting Surat Jalan / Penerimaan Barang.
- **Identity & Multi-Tenancy:** Isolasi perusahaan (`CompanyId`), cabang (`BranchId`), dan RBAC berbasis izin (*server-side permission guards*).
- **SAKA App Store & Add-ons:** Pemuatan add-on berbasis `saka-addon.json` dan pratinjau modul **SAKA Prime** (*Seamless Upsell UX*).
- **Calm Enterprise Web UI:** Global Command Palette (`Ctrl + K`), Keyboard-First Data Grid (`Tab`/`Enter`, `Alt + N`, `Ctrl + S`), dan Smart Split-View Document.

---

## Menjalankan Layanan (Web-Based ERP)

### Opsi 1: Jalankan Langsung (Backend .NET 9 + Web UI)

1. Build & jalankan backend API (port `5080`):
   ```bash
   cd backend
   dotnet restore
   dotnet run --project src/Saka.Core.Api
   ```
2. Jalankan frontend Web UI (development mode di `http://localhost:5173`):
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
   Atau build frontend (`npm run build`) lalu salin ke `backend/src/Saka.Core.Api/wwwroot` agar langsung diakses di `http://localhost:5080` dari satu server!

### Opsi 2: Menggunakan Docker Compose (PostgreSQL 16 + Redis + API + Web)

```bash
docker compose up --build
```

---

## Keamanan & Pelaporan CVE

Lihat [SECURITY.md](./SECURITY.md) untuk rincian arsitektur keamanan (*Defense-in-Depth*), penanganan CVE, serta klasifikasi laporan **Non-Qualifying Vulnerabilities**.
