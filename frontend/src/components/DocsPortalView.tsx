import React, { useMemo, useState } from 'react';
import { Alert, Button, Card, Input, Space, Table, Tag } from 'antd';
import {
  ArrowLeftOutlined,
  BookOutlined,
  BugOutlined,
  CloudServerOutlined,
  CodeOutlined,
  DatabaseOutlined,
  HomeOutlined,
  LeftOutlined,
  RightOutlined,
  RobotOutlined,
  SafetyCertificateOutlined,
  SearchOutlined,
  SettingOutlined
} from '@ant-design/icons';

export const SAKA_VERSION = 'SAKABETA0.1';

interface DocArticle {
  id: string;
  section: 'user' | 'developer' | 'admin' | 'security';
  sectionLabel: string;
  title: string;
  /** Short reference shown under the title (module / area). */
  ref: string;
  summary: string;
  highlights: string[];
  sections: {
    heading: string;
    body: string;
    code?: string;
    table?: { columns: string[]; rows: Record<string, string>[] };
    note?: string;
  }[];
}

const T = (columns: string[], rows: string[][]) => ({
  columns,
  rows: rows.map((r) => Object.fromEntries(columns.map((c, i) => [c, r[i] ?? ''])))
});

const DOC_ARTICLES: DocArticle[] = [
  // ============================== GETTING STARTED / USER ==============================
  {
    id: 'release-notes',
    section: 'user',
    sectionLabel: 'Mulai',
    title: 'Mulai Menggunakan SAKA ERP',
    ref: 'SAKABETA0.1 · Ringkasan',
    summary:
      'SAKA ERP adalah sistem ERP berbasis web untuk penjualan, pembelian, stok, faktur, dan akuntansi. Halaman ini menjelaskan cara masuk, berpindah aplikasi, dan istilah dasar yang dipakai di seluruh dokumentasi.',
    highlights: [
      'Dua edisi: SAKA Core (gratis) dan SAKA Prime (berlisensi)',
      'Semua data otomatis tersimpan (autosave) — tidak ada tombol Edit terpisah',
      'Tekan Ctrl+K di mana saja untuk mencari aplikasi, menu, atau perintah'
    ],
    sections: [
      {
        heading: '1. Masuk & halaman Home',
        body: 'Buka alamat SAKA ERP di browser, lalu masuk dengan email dan password yang diberikan admin. Setelah masuk, halaman Home menampilkan ikon semua aplikasi yang sudah diinstal. Arahkan kursor ke ikon untuk melihat namanya, klik untuk membuka, dan seret ikon untuk mengubah urutan (urutan disimpan di browser Anda).'
      },
      {
        heading: '2. Navigasi di dalam aplikasi',
        body: 'Setiap aplikasi punya bar menu di bawah header. Menu berisi dropdown (misalnya Orders, Configuration) yang dikelompokkan per bagian. Tombol 9 titik di kiri atas selalu membawa Anda kembali ke Home. Ikon AI Chat di header membuka SAKA-AI dari halaman mana pun.'
      },
      {
        heading: '3. Edisi & aplikasi',
        body: 'Aplikasi Core bisa dipakai tanpa lisensi. Aplikasi Prime membutuhkan plugin SAKA Prime dan file lisensi saka-prime.lic yang valid.',
        table: T(
          ['Edisi', 'Aplikasi', 'Lisensi'],
          [
            ['SAKA Core', 'Sales, Purchase, Inventory, Invoicing, Contacts, SAKA AI Chat, Apps, Settings', 'Gratis'],
            ['SAKA Prime', 'Accounting lengkap, Manufacturing, Consolidation, Studio, Insight BI, Coretax & Bank H2H, Helpdesk & Sign', 'saka-prime.lic (RSA-SHA256)'],
            ['Add-on', 'MinIO Storage, Ekspedisi (JNE/J&T/SiCepat), POS dasar', 'Sesuai manifest add-on']
          ]
        )
      },
      {
        heading: '4. Istilah yang sering dipakai',
        body: 'Istilah berikut muncul di seluruh aplikasi:',
        table: T(
          ['Istilah', 'Arti'],
          [
            ['Record', 'Satu data, misalnya satu Sales Order atau satu kontak'],
            ['List / Kanban / Pivot / Graph', 'Cara menampilkan kumpulan record (tabel, kartu, tabel analisis, grafik)'],
            ['Form', 'Halaman detail satu record; perubahan tersimpan otomatis'],
            ['Many2one (→)', 'Field yang menunjuk ke record lain, misalnya Customer pada SO. Klik → untuk membuka record tujuan'],
            ['Debug mode', 'Tambahkan ?debug=1 di URL untuk menampilkan informasi teknis dan menu Technical']
          ]
        )
      }
    ]
  },
  {
    id: 'user-views',
    section: 'user',
    sectionLabel: 'Panduan Pengguna',
    title: 'Mencari, Memfilter & Menganalisis Data',
    ref: 'Semua aplikasi · List, Kanban, Pivot, Graph',
    summary:
      'Semua daftar di SAKA memakai panel kontrol yang sama: kotak pencarian, Filters, Group By, pengalih tampilan, Actions, Export, dan Print.',
    highlights: ['Ketik lalu pilih “Search <field> for: …”', 'Filter dalam satu grup = ATAU, antar grup = DAN', 'Pivot & Graph: klik angka untuk melihat record di baliknya'],
    sections: [
      {
        heading: 'Pencarian',
        body: 'Ketik kata kunci di kotak pencarian, lalu pilih field yang ingin dicari (misalnya Customer atau Product). Hasilnya menjadi “chip” yang bisa dihapus dengan tanda × atau tombol Backspace. Beberapa chip bisa dipakai sekaligus.'
      },
      {
        heading: 'Filters, Group By & Favorites',
        body: 'Klik panah di ujung kotak pencarian. Filters menyaring data (misalnya “To Invoice”, “Bulan ini”). Group By mengelompokkan data, bisa bertingkat, lengkap dengan subtotal. Favorites → “Reset” mengembalikan tampilan awal.'
      },
      {
        heading: 'Tampilan',
        body: 'Gunakan tombol di kanan atas untuk berpindah tampilan. Pilihan terakhir diingat per daftar.',
        table: T(
          ['Tampilan', 'Gunanya'],
          [
            ['List', 'Tabel dengan sort kolom, total, kolom opsional, centang untuk Actions'],
            ['Kanban', 'Kartu per status, dengan progress nilai per kolom'],
            ['Pivot', 'Tabel silang: pilih Measure, Baris, Kolom; tombol tukar; Download CSV; klik sel untuk drill-down'],
            ['Graph', 'Grafik Bar (bisa ditumpuk), Line, atau Pie; klik batang untuk drill-down']
          ]
        )
      },
      {
        heading: 'Actions, Export & Print',
        body: 'Centang beberapa baris lalu buka Actions untuk Export CSV, Print dokumen, atau aksi khusus aplikasi (misalnya Create Invoices). Print membuka preview laporan di tab baru; tekan “Print / Save PDF” di toolbar untuk mencetak atau menyimpan PDF. Ikon ⚙ di sebelah judul daftar berisi “Print daftar” untuk mencetak seluruh daftar sesuai filter dan grup yang aktif.'
      },
      {
        heading: 'Lampiran',
        body: 'Di form SO, PO, dan Invoice, klik tombol 📎 Lampiran. Tarik file ke kotak upload (maks 25 MB per file). Klik nama file untuk preview PDF, gambar, atau teks; dari preview Anda bisa membuka di tab baru, mencetak, atau mengunduh.'
      }
    ]
  },
  {
    id: 'user-sales-purchase',
    section: 'user',
    sectionLabel: 'Panduan Pengguna',
    title: 'Sales, Purchase & Inventory',
    ref: 'Aplikasi sales · purchase · inventory',
    summary: 'Alur penjualan dari penawaran sampai faktur, alur pembelian sampai penerimaan barang, dan cara stok ikut bergerak.',
    highlights: ['Quotation → Sales Order → Delivery → Invoice', 'RFQ → Purchase Order → Receipt', 'Stok & jurnal HPP dibuat otomatis'],
    sections: [
      {
        heading: 'Alur penjualan',
        body: 'Sales → New membuat Quotation. Pilih Customer, gudang, dan produk; data tersimpan otomatis. Confirm mengubahnya menjadi Sales Order dan menyiapkan Delivery. Setelah barang dikirim, order muncul di menu To Invoice; gunakan Create Invoice (satu order) atau Actions → Create Invoices (banyak order).',
        table: T(
          ['Status', 'Arti', 'Langkah berikutnya'],
          [
            ['Quotation', 'Penawaran, masih bisa diubah', 'Confirm'],
            ['Sales Order', 'Pesanan disetujui', 'Kirim barang (Delivery)'],
            ['Delivered', 'Barang sudah dikirim, stok berkurang', 'Create Invoice'],
            ['Invoiced', 'Faktur sudah dibuat', 'Pembayaran di Invoicing']
          ]
        )
      },
      {
        heading: 'Alur pembelian',
        body: 'Purchase → New membuat RFQ (permintaan penawaran). Confirm Order menjadikannya Purchase Order. Saat barang datang klik Receive Products; stok bertambah dan nilai persediaan diperbarui. Tombol Vendor Proforma Split menampilkan form dan dokumen vendor berdampingan.'
      },
      {
        heading: 'Inventory',
        body: 'Inventory → Products menampilkan saldo per gudang, nilai stok, dan filter Stok Menipis (≤ 10). Form produk punya tab General Information (tipe, kategori, barcode, pajak), Sales (kebijakan faktur, deskripsi penjualan), Purchase (vendor utama, lead time, minimum beli), Inventory (berat, volume, tracking lot/serial, reorder min/max), Accounting (akun pendapatan/biaya, metode costing) dan Internal Notes; semua tersimpan otomatis. Tab Sales/Purchase hanya muncul jika Can be Sold/Can be Purchased dicentang. Tombol Update Quantity (atau smart button On Hand) dipakai untuk penyesuaian stok; smart button In / Out membuka Moves History. Kategori produk diatur di Inventory → Configuration → Product Categories. Pada form dokumen, nama record many2one (mis. Customer) bisa diklik langsung untuk membuka record tersebut.'
      },
      {
        heading: 'Berpindah antar dokumen',
        body: 'Tombol → di samping Customer/Vendor membuka kontak tersebut. Smart button Invoice di Sales Order membuka fakturnya. Source Document di faktur (misalnya SO/2026/12/0001) juga bisa diklik.'
      }
    ]
  },
  {
    id: 'user-invoicing-vs-accounting',
    section: 'user',
    sectionLabel: 'Panduan Pengguna',
    title: 'Invoicing & Accounting',
    ref: 'Aplikasi invoicing (Core) · accounting (Prime)',
    summary: 'Invoicing mengelola faktur pelanggan, tagihan vendor, dan pembayaran. Accounting (Prime) menambahkan dashboard, neraca, buku besar, dan jurnal manual.',
    highlights: ['Faktur → Post → Register Payment', 'Klik akun COA untuk melihat buku besar', 'Jurnal manual wajib seimbang (debit = kredit)'],
    sections: [
      {
        heading: 'Faktur & tagihan',
        body: 'Invoicing → Customers → Invoices untuk faktur penjualan, Vendors → Bills untuk tagihan pemasok. Isi partner, tanggal, subtotal, dan PPN, lalu Post. Register Payment mencatat pembayaran sehingga status menjadi Paid. Print membuat dokumen faktur A4.'
      },
      {
        heading: 'Jurnal & Chart of Accounts',
        body: 'Accounting → Journal Entries menampilkan semua jurnal. Klik jurnal untuk melihat baris debit/kredit, klik nama akun untuk membuka buku besar (General Ledger) dengan saldo berjalan. Configuration → Chart of Accounts berisi daftar akun.'
      },
      {
        heading: 'Fitur Accounting (Prime)',
        body: 'Dashboard per jurnal, Balance Sheet (bisa menyertakan draft), General Ledger per akun, dan form Journal Entry manual. Tombol Save pada jurnal manual hanya aktif jika total debit sama dengan total kredit.'
      }
    ]
  },
  {
    id: 'user-contacts',
    section: 'user',
    sectionLabel: 'Panduan Pengguna',
    title: 'Contacts: Pelanggan, Vendor, Tag & Rekening',
    ref: 'Aplikasi crm (Contacts)',
    summary: 'Satu tempat untuk data pelanggan dan vendor, termasuk credit limit, termin pembayaran, NPWP, tag, dan rekening bank.',
    highlights: ['Kode partner harus unik', 'Contact Tags & Bank Accounts di menu Configuration', 'Archive menyembunyikan kontak tanpa menghapusnya'],
    sections: [
      {
        heading: 'Mengelola kontak',
        body: 'Contacts menampilkan kartu kontak. Klik kartu untuk membuka form, atau New untuk menambah. Centang “Is Customer” dan/atau “Is Vendor” agar kontak muncul di Sales atau Purchase.'
      },
      {
        heading: 'Tag & rekening bank',
        body: 'Configuration → Contact Tags untuk membuat tag (misalnya VIP, Distributor). Configuration → Bank Accounts untuk rekening bank per kontak. Kontak yang masih dipakai dokumen lain tidak bisa dihapus — gunakan Archive.'
      }
    ]
  },
  {
    id: 'user-ai-chat',
    section: 'user',
    sectionLabel: 'Panduan Pengguna',
    title: 'SAKA-AI: Tanya Jawab Data ERP',
    ref: 'Aplikasi ai-chat',
    summary:
      'SAKA-AI menjawab pertanyaan tentang data perusahaan (penjualan, pembelian, stok, piutang, laba rugi, kas) dan memandu cara memakai aplikasi. Bisa dipakai tanpa model AI eksternal.',
    highlights: ['Mode bawaan: tanpa API key', 'Mode model: OpenRouter, OpenAI, Anthropic, atau server sendiri', 'Angka selalu dihitung dari data ERP live'],
    sections: [
      {
        heading: 'Contoh pertanyaan',
        body: 'Ketik pertanyaan di kotak bawah lalu tekan Enter (Shift+Enter untuk baris baru).',
        table: T(
          ['Pertanyaan', 'Hasil'],
          [
            ['Laporan keuangan tahun ini: pendapatan, laba bersih & kas?', 'Ringkasan laba rugi & neraca + tabel'],
            ['Faktur belum lunas & tagihan vendor', 'Piutang, faktur lunas, tagihan vendor'],
            ['Cek stok gudang & persediaan menipis', 'Saldo per SKU & nilai persediaan'],
            ['Cara membuat invoice', 'Panduan langkah demi langkah']
          ]
        )
      },
      {
        heading: 'Mode SAKA-AI bawaan vs model AI',
        body: 'Tanpa API key, SAKA-AI bawaan menjawab sapaan, panduan, dan laporan dari data ERP. Dengan model AI (Settings → General Settings → SAKA-AI), jawabannya lebih luwes, tetap memakai data ERP sebagai sumber angka. Jika model tidak dapat dihubungi, jawaban otomatis kembali ke mode bawaan.'
      },
      {
        heading: 'Hak akses',
        body: 'SAKA-AI hanya menampilkan data yang boleh dilihat user. Bagian yang tidak diizinkan ditandai 🔒.'
      }
    ]
  },

  // ============================== ADMINISTRATION ==============================
  {
    id: 'admin-db-rbac',
    section: 'admin',
    sectionLabel: 'Administrasi',
    title: 'Settings, Users, Hak Akses & Database',
    ref: 'Aplikasi settings',
    summary: 'Cara mengatur perusahaan, user, grup hak akses, SAKA-AI, storage lampiran, dan database.',
    highlights: ['General Settings: SAKA-AI & Storage', 'Users & Companies: user, perusahaan, grup', 'Database Manager: /web/database/manager'],
    sections: [
      {
        heading: 'Struktur menu Settings',
        body: 'Menu Settings terdiri dari:',
        table: T(
          ['Menu', 'Isi'],
          [
            ['General Settings → SAKA-AI', 'Mode asisten, provider & model AI, API key (disimpan terenkripsi), uji koneksi'],
            ['General Settings → Storage', 'Lokasi penyimpanan lampiran (lokal atau MinIO/S3 bila add-on terpasang)'],
            ['General Settings → Developer Tools & License', 'Debug mode dan status lisensi Prime'],
            ['Users & Companies', 'Users, Companies, Groups (hak akses per model)'],
            ['Translations', 'Bahasa (dalam pengembangan)'],
            ['Database Manager', 'Buat, backup, duplikat, dan pilih database'],
            ['Technical (debug)', 'Menu Items, Models, System Parameters, Audit Logs, dll.']
          ]
        )
      },
      {
        heading: 'User & grup',
        body: 'Setiap user punya satu atau lebih grup. Grup menentukan izin per model (baca, tulis, buat, hapus), misalnya sales.order.read. Menu dan aplikasi yang tidak diizinkan otomatis tersembunyi.'
      },
      {
        heading: 'Database Manager',
        body: 'Buka /web/database/manager. Semua aksi membutuhkan master password (SAKA_DB_MASTER_PASSWORD di file .env server). Database baru bisa diisi data demo untuk uji coba.'
      },
      {
        heading: 'Konfigurasi server (.env)',
        body: 'Rahasia dan pengaturan awal disimpan di file .env (tidak ikut ke repository).',
        code: `SAKA_DB_MASTER_PASSWORD=...
SAKA_SUPERADMIN_EMAIL=...
SAKA_SUPERADMIN_PASSWORD=...
# SAKA-AI: saka (bawaan) | openrouter | openai | anthropic | custom
SAKA_AI_PROVIDER=openrouter
SAKA_AI_MODEL=openrouter/free
SAKA_AI_API_KEY=...
# Lampiran (opsional, add-on MinIO)
SAKA_MINIO_ENDPOINT=minio.example.com:9000
SAKA_MINIO_BUCKET=saka-attachments
SAKA_FILESTORE_PATH=/var/lib/saka/filestore`,
        note: 'Pengaturan yang disimpan dari menu Settings (per perusahaan) menggantikan nilai .env.'
      }
    ]
  },
  {
    id: 'admin-apps-addons',
    section: 'admin',
    sectionLabel: 'Administrasi',
    title: 'Apps & Add-on',
    ref: 'Aplikasi addons · folder addons/',
    summary: 'Menginstal aplikasi dan add-on, serta cara add-on menambahkan menu dan pengaturan sendiri.',
    highlights: ['Install/uninstall dari SAKA Apps tanpa restart', 'Add-on dideskripsikan oleh saka-addon.json', 'Add-on bisa menambah menu'],
    sections: [
      {
        heading: 'Menginstal',
        body: 'Buka Apps dari Home, cari aplikasi atau add-on, lalu klik Install. Aplikasi Prime hanya bisa diinstal jika plugin dan lisensi Prime aktif. Setelah diinstal, ikon dan menunya langsung muncul.'
      },
      {
        heading: 'Add-on MinIO / S3 Storage',
        body: 'Setelah add-on saka.addon.storage-minio diinstal, isi Endpoint, Access Key, Secret Key, Bucket, dan SSL di Settings → General Settings → Storage, lalu klik Test. Jika MinIO tidak dapat dihubungi, lampiran sementara disimpan di filestore lokal dan koneksi dicoba ulang setiap 5 menit.'
      },
      {
        heading: 'Struktur manifest add-on',
        body: 'Setiap add-on berada di folder addons/<id>/ dengan file saka-addon.json:',
        code: `{
  "id": "saka.addon.storage-minio",
  "name": "MinIO / S3 Attachment Storage",
  "version": "1.0.0",
  "requiredEdition": "CORE",
  "category": "Technical",
  "dependencies": ["saka.core.attachments"],
  "permissions": ["apps.manage"],
  "menus": [
    { "xmlId": "storage_minio.menu_settings", "parent": "base.menu_general_settings",
      "name": "Object Storage (MinIO / S3)", "sequence": 3,
      "action": "settings:storage", "permission": "apps.manage" }
  ]
}`
      }
    ]
  },
  {
    id: 'admin-menus-technical',
    section: 'admin',
    sectionLabel: 'Administrasi',
    title: 'Menu & Technical Settings',
    ref: 'Settings → Technical (debug=1)',
    summary: 'Semua menu disimpan sebagai data (ir.ui.menu) sehingga bisa diubah dari aplikasi. Menu Technical berisi alat untuk admin dan developer.',
    highlights: ['Aktifkan dengan ?debug=1', 'Ubah nama, urutan, atau nonaktifkan menu', 'Perubahan tidak tertimpa saat update'],
    sections: [
      {
        heading: 'Membuka menu Technical',
        body: 'Tambahkan ?debug=1 di URL (misalnya https://saka.example.com/?debug=1), buka Settings, lalu pilih Technical. Isinya dikelompokkan: Discuss, Activities, Email, Phone/SMS, Actions, IAP, User Interface, Database Structure, Automation, Reporting, Sequences & Identifiers, Parameters, Security, Privacy, Resource, Calendar.'
      },
      {
        heading: 'Yang sudah bisa dipakai',
        body: 'Menu lain sudah terdaftar dan menampilkan halaman “belum tersedia” sampai fiturnya selesai.',
        table: T(
          ['Menu', 'Fungsi'],
          [
            ['User Interface → Menu Items', 'Daftar & form semua menu: nama, parent, urutan, aksi, izin, debug-only, aktif, dan tab Submenus'],
            ['Database Structure → Models / Fields', 'Semua model data beserta field, tipe, dan relasinya; list & form generik untuk setiap model'],
            ['Database Structure → Attachments', 'Pengaturan storage lampiran'],
            ['Email → Email Templates', 'Template email per dokumen (SO, PO, Faktur, Kontak) dengan placeholder {{ object.field }} dan tombol Preview'],
            ['Actions → Scheduled Actions', 'Tugas terjadwal: Heartbeat, Low Stock Report, Overdue Invoices, Audit Log Cleanup; interval, jadwal berikutnya, hasil terakhir, tombol Run Manually'],
            ['Sequences & Identifiers → Sequences', 'Penomoran dokumen: prefix ({yyyy} {MM}), jumlah digit, reset bulanan/tahunan'],
            ['Parameters → System Parameters', 'Pasangan key/value sistem (misalnya web.base.url)'],
            ['Security → Access Rights / Audit Logs', 'Grup hak akses dan jejak audit semua perubahan']
          ]
        )
      },
      {
        heading: 'Scheduled Actions',
        body: 'Scheduler server mengecek setiap 30 detik dan menjalankan tugas yang sudah jatuh tempo, urut berdasarkan Priority. Pilih Job dari daftar, atur “Execute Every” dan satuannya, lalu aktifkan. Remaining Calls = -1 berarti tanpa batas; jika berisi angka, tugas berhenti sendiri setelah dijalankan sebanyak itu. Tombol Run Manually menjalankan tugas saat itu juga tanpa menggeser jadwal. Hasil terakhir tampil di field Last Result dan dicatat di Audit Logs.',
        table: T(
          ['Job', 'Fungsi', 'Arguments'],
          [
            ['System Heartbeat', 'Mencatat waktu scheduler terakhir aktif (System Parameter saka.cron.heartbeat)', '—'],
            ['Low Stock Report', 'Daftar SKU dengan stok ≤ batas', 'Batas stok, default 10'],
            ['Overdue Invoices Report', 'Jumlah & total faktur pelanggan yang lewat jatuh tempo', '—'],
            ['Audit Log Cleanup', 'Menghapus audit log lama (nonaktif secara default)', 'Umur hari, default 365, minimum 30']
          ]
        )
      },
      {
        heading: 'Email Templates',
        body: 'Setiap template berlaku untuk satu jenis dokumen (Applies to). Subject, To, Cc, dan Body bisa berisi placeholder yang diganti dengan data record. Klik Preview, lalu pilih record untuk melihat hasil email. Nilai otomatis diformat (Rupiah, tanggal Indonesia, label status) dan di-escape. Placeholder yang salah tampil kosong dan muncul sebagai peringatan di Preview.',
        table: T(
          ['Placeholder', 'Hasil'],
          [
            ['{{ object.order_number }}', 'Nomor dokumen, mis. SO/2026/12/0002'],
            ['{{ object.partner_id.name }} / .email', 'Nama / email pelanggan (mengikuti relasi many2one)'],
            ['{{ object.grand_total }}', 'Rp 53.200.000'],
            ["{{ object.source_document || '-' }}", 'Nilai, atau teks pengganti jika kosong'],
            ['{{ company.name }} · {{ ctx.today }}', 'Nama perusahaan · tanggal hari ini']
          ]
        )
      },
      {
        heading: 'Mengubah menu',
        body: 'Buka Menu Items, cari menu, lalu ubah Name, Sequence, Parent, Required Permission, Debug Mode Only, atau Active. Menu bawaan memiliki External ID (misalnya base.menu_custom); saat aplikasi diperbarui, hanya menu yang belum ada yang ditambahkan, jadi perubahan Anda tetap tersimpan.'
      }
    ]
  },

  // ============================== DEVELOPER ==============================
  {
    id: 'dev-architecture',
    section: 'developer',
    sectionLabel: 'Developer',
    title: 'Arsitektur SAKA ERP',
    ref: 'saka-core · saka-prime',
    summary: 'Struktur repository, teknologi, modul backend, dan cara database diperbarui.',
    highlights: ['.NET 9 Minimal API + EF Core (SQLite / PostgreSQL)', 'React 18 + TypeScript + Vite + Tailwind + antd', 'Modul = ISakaModule; Prime dimuat sebagai plugin'],
    sections: [
      {
        heading: 'Repository',
        body: 'saka-core berisi edisi Core (open source). saka-prime berisi modul Prime yang dimuat sebagai plugin DLL dan dilindungi lisensi. Add-on berada di folder addons/.',
        table: T(
          ['Folder', 'Isi'],
          [
            ['backend/src/Saka.Core.Api', 'Host API, middleware keamanan, Database Manager, endpoint apps & menu'],
            ['backend/src/Saka.SharedKernel', 'Kontrak modul, keamanan, lisensi, ORM (Orm/)'],
            ['backend/src/Saka.Core.Infrastructure', 'EF Core DbContext, entity, seeder, SchemaUpgrader, MenuCatalog'],
            ['backend/src/Modules/*', 'Identity, Inventory, Accounting, Commercial, AiChat, Attachments, Base (ORM API)'],
            ['frontend/src', 'Web client React; komponen di components/, ORM client di orm.ts']
          ]
        )
      },
      {
        heading: 'Upgrade database',
        body: 'Database dibuat dengan EnsureCreated. Setiap kali server start, SchemaUpgrader membandingkan model dengan database dan hanya menambahkan tabel/kolom yang belum ada (tidak pernah menghapus). Kolom NOT NULL baru mendapat nilai default dari inisialisasi entity.'
      },
      {
        heading: 'Menjalankan',
        body: 'Backend menyajikan hasil build frontend dari wwwroot.',
        code: `cd frontend && npm run build && cp -r dist/* ../backend/src/Saka.Core.Api/wwwroot/
cd ../backend && dotnet run --project src/Saka.Core.Api --urls http://localhost:5080
dotnet test tests/Saka.Core.Tests`
      }
    ]
  },
  {
    id: 'dev-orm',
    section: 'developer',
    sectionLabel: 'Developer',
    title: 'SAKA ORM: Model, Field & API',
    ref: 'Saka.SharedKernel.Orm · /api/orm',
    summary: 'Deklarasikan model dan field dengan atribut C#; SAKA menyediakan API generik untuk mencari, membaca, mengelompokkan, membuat, mengubah, dan menghapus data.',
    highlights: ['[SakaModel] + atribut field', 'Domain filter berbasis JSON', 'Hooks: OnChange, Constrains, BeforeUnlink'],
    sections: [
      {
        heading: 'Mendeklarasikan model',
        body: 'Tambahkan atribut pada entity EF Core. Properti tanpa atribut otomatis dikenali dari tipe C#-nya.',
        code: `[SakaModel("sale.order", "Sales Order", RecName = nameof(OrderNumber),
    ReadPermission = "sales.order.read", WritePermission = "sales.order.write")]
public sealed class SalesOrder
{
    public Guid Id { get; set; }
    public Guid CompanyId { get; set; }          // filter multi-company otomatis
    [Many2One("res.partner", "Customer", Required = true)]
    public Guid PartnerId { get; set; }
    [Selection("Status", "DRAFT:Quotation", "CONFIRMED:Sales Order")]
    public string Status { get; set; } = "DRAFT";
    [Monetary("Total", Readonly = true)]
    public decimal GrandTotal { get; set; }
    [One2Many("sale.order.line", nameof(SalesOrderLine.SalesOrderId), "Order Lines")]
    public List<SalesOrderLine> Lines { get; set; } = [];
}`
      },
      {
        heading: 'Tipe field',
        body: 'Tipe yang tersedia:',
        table: T(
          ['Atribut', 'Tipe C#', 'Keterangan'],
          [
            ['[Char] / [Text]', 'string', 'Teks pendek / panjang'],
            ['[Integer] / [Float] / [Monetary]', 'int · decimal', 'Angka; Monetary ditampilkan sebagai Rupiah'],
            ['[Boolean] / [Date] / [Datetime]', 'bool · DateOnly · DateTimeOffset', ''],
            ['[Selection]', 'string / enum', 'Pilihan "KEY:Label"'],
            ['[Many2One]', 'Guid / Guid?', 'Relasi ke satu record'],
            ['[One2Many]', 'List<T>', 'Baris anak dengan foreign key balik'],
            ['[Many2Many]', 'List<T>', 'Relasi banyak-ke-banyak lewat tabel relasi']
          ]
        )
      },
      {
        heading: 'Endpoint API',
        body: 'Semua endpoint membutuhkan login dan otomatis dibatasi ke perusahaan user.',
        table: T(
          ['Endpoint', 'Fungsi'],
          [
            ['GET /api/orm/models', 'Daftar model'],
            ['GET /api/orm/{model}/fields_get', 'Definisi field'],
            ['GET /api/orm/{model}/name_search?name=', 'Pencarian nama untuk dropdown'],
            ['POST /api/orm/{model}/search_read', '{ domain, fields, limit, offset, order }'],
            ['POST /api/orm/{model}/read_group', '{ domain, groupby, fields } — total per grup'],
            ['POST /api/orm/{model}/create | write | unlink', 'Ubah data (hanya model dengan AllowGenericWrite)'],
            ['POST /api/orm/{model}/copy | action_archive', 'Duplikat / arsipkan']
          ]
        )
      },
      {
        heading: 'Domain filter',
        body: 'Domain adalah array kondisi [field, operator, nilai]. Operator awalan "|" (atau), "&" (dan), "!" (tidak). Path relasi didukung, misalnya partner_id.name.',
        code: `["|", ["status", "=", "CONFIRMED"], ["partner_id.name", "ilike", "garuda"]]
[["grand_total", ">", 50000000], ["order_date", ">=", "2026-01-01"]]`,
        note: 'Dokumentasi lengkap (perintah one2many/many2many, hooks, archive, copy): docs/ORM.md di repository.'
      }
    ]
  },
  {
    id: 'dev-debug-fields',
    section: 'developer',
    sectionLabel: 'Developer',
    title: 'Komponen UI & Developer Mode',
    ref: 'frontend/src/components',
    summary: 'Komponen siap pakai untuk membuat layar baru yang konsisten: daftar, label field dengan inspector, field relasi, lampiran, dan print.',
    highlights: ['SakaListView: list/kanban/pivot/graph', 'SakaFieldLabel: label + inspector saat ?debug=1', 'printDocuments(): laporan di tab baru'],
    sections: [
      {
        heading: 'Daftar data (SakaListView)',
        body: 'Satu komponen untuk panel kontrol, list, kanban, pivot, dan graph.',
        code: `<SakaListView<SalesOrderDto>
  viewId="sales-orders" title="Quotations" records={orders} rowKey={(o) => o.id}
  columns={[{ key: 'total', title: 'Total', sum: true, value: (o) => o.grandTotal }]}
  searchFields={[{ key: 'customer', label: 'Customer', value: (o) => o.partnerName }]}
  groupBys={[{ key: 'stage', label: 'Status', value: (o) => o.status }]}
  printDoc={salesOrderDoc}
  onOpen={(o) => setSelectedId(o.id)}
/>`
      },
      {
        heading: 'Label field (SakaFieldLabel)',
        body: 'Saat ?debug=1 aktif, label menampilkan nama field teknis dan tooltip berisi model, tipe, relasi, tabel, dan kolom database.',
        code: `<SakaFieldLabel
  label="Customer" model="sale.order" field="partner_id"
  type="many2one" relation="res.partner"
  dbTable="commercial.sales_orders" dbColumn="partner_id"
  required debugLevel={debugLevel}
/>`
      },
      {
        heading: 'Relasi, lampiran & print',
        body: 'Many2OneField menambahkan tombol → di samping dropdown relasi. AttachmentsButton menambahkan lampiran ke record mana pun (model + id). printDocuments(docs) membuka preview laporan di tab baru.',
        code: `<Many2OneField model="res.partner" id={partnerId} label="Customer">
  <Select ... />
</Many2OneField>
<AttachmentsButton token={token} model="sale.order" resId={order.id} />
printDocuments([salesOrderDoc(order)]);`
      },
      {
        heading: 'Pemetaan field ke database',
        body: 'Contoh field yang tampil di Developer Mode:',
        table: T(
          ['Model', 'Field', 'Tipe', 'Tabel.kolom'],
          [
            ['sale.order', 'partner_id', 'many2one', 'commercial.sales_orders.partner_id'],
            ['purchase.order', 'partner_id', 'many2one', 'commercial.purchase_orders.partner_id'],
            ['account.move', 'amount_untaxed', 'monetary', 'commercial.invoices.subtotal'],
            ['res.partner', 'credit_limit', 'monetary', 'commercial.partners.credit_limit']
          ]
        )
      }
    ]
  },

  // ============================== SECURITY ==============================
  {
    id: 'security-cve',
    section: 'security',
    sectionLabel: 'Keamanan',
    title: 'Keamanan & Pelaporan Celah',
    ref: 'SecurityMiddleware · Security Policy',
    summary: 'Lapisan keamanan bawaan SAKA dan cara melaporkan celah keamanan.',
    highlights: ['Rahasia di .env dan terenkripsi di server', 'Izin per model & data per perusahaan', 'Audit log untuk setiap perubahan'],
    sections: [
      {
        heading: 'Perlindungan bawaan',
        body: 'Ringkasan lapisan keamanan:',
        table: T(
          ['Area', 'Perlindungan'],
          [
            ['Login', 'Password di-hash, JWT berumur terbatas'],
            ['Data', 'Setiap query difilter ke perusahaan user; izin dicek per model'],
            ['Rahasia', 'API key AI & secret MinIO dienkripsi (Data Protection), tidak pernah dikirim ke browser'],
            ['Browser', 'CSP, X-Frame-Options DENY, nosniff; preview lampiran hanya PDF/gambar/teks'],
            ['Export', 'CSV dilindungi dari formula injection'],
            ['Jejak', 'Create/write/delete lewat ORM tercatat di Audit Logs']
          ]
        )
      },
      {
        heading: 'Melaporkan celah',
        body: 'Kirim laporan secara privat ke tim SAKA beserta langkah reproduksi dan dampaknya. Daftar temuan yang tidak dianggap celah (non-qualifying) ada di Settings → Security Policy.'
      }
    ]
  }
];

interface Props {
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
  onBackToApp: () => void;
  appActionLabel?: string;
}

export const DocsPortalView: React.FC<Props> = ({
  darkMode = true,
  onToggleDarkMode,
  onBackToApp,
  appActionLabel = 'Open SAKA ERP App'
}) => {
  const [selectedArticleId, setSelectedArticleId] = useState<string>('index');
  const [search, setSearch] = useState('');

  const filteredArticles = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return DOC_ARTICLES;
    return DOC_ARTICLES.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        a.summary.toLowerCase().includes(q) ||
        a.ref.toLowerCase().includes(q) ||
        a.highlights.some((h) => h.toLowerCase().includes(q)) ||
        a.sections.some(
          (s) =>
            s.heading.toLowerCase().includes(q) ||
            s.body.toLowerCase().includes(q) ||
            (s.code ?? '').toLowerCase().includes(q)
        )
    );
  }, [search]);

  const activeArticle =
    selectedArticleId === 'index'
      ? null
      : DOC_ARTICLES.find((a) => a.id === selectedArticleId) ?? null;

  const activeIdx = activeArticle ? DOC_ARTICLES.findIndex((a) => a.id === activeArticle.id) : -1;

  const sectionGroups: { key: DocArticle['section']; title: string; icon: React.ReactNode; badge: string }[] = [
    { key: 'user', title: 'Panduan Pengguna', icon: <BookOutlined className="text-pink-400" />, badge: 'Aplikasi' },
    { key: 'developer', title: 'Developer', icon: <CodeOutlined className="text-cyan-400" />, badge: 'ORM & UI' },
    { key: 'admin', title: 'Administrasi', icon: <SettingOutlined className="text-amber-400" />, badge: 'Settings' },
    { key: 'security', title: 'Keamanan', icon: <SafetyCertificateOutlined className="text-emerald-400" />, badge: 'Policy' }
  ];

  return (
    <div
      className={`min-h-screen flex flex-col ${
        darkMode ? 'bg-[#171923] text-slate-100' : 'bg-slate-50 text-slate-900'
      }`}
    >
      {/* Top navigation bar */}
      <header
        className={`sticky top-0 z-30 border-b px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 ${
          darkMode ? 'bg-[#1f232e] border-slate-700/80' : 'bg-white border-slate-200 shadow-sm'
        }`}
      >
        <div className="flex items-center gap-3">
          <button
            onClick={() => setSelectedArticleId('index')}
            className="flex items-center gap-2 font-bold text-sm hover:opacity-85"
          >
            <span className="w-7 h-7 rounded-lg bg-[#714B67] text-white flex items-center justify-center font-bold">
              S
            </span>
            <span>SAKA Documentation</span>
          </button>

          <Tag color="purple" className="font-mono text-[11px] font-bold m-0">
            {SAKA_VERSION}
          </Tag>
          <span className="hidden md:inline text-[11px] text-slate-400 font-mono">
            /documentation/{SAKA_VERSION}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Input
            allowClear
            size="small"
            prefix={<SearchOutlined className="text-slate-400" />}
            placeholder="Search documentation, models, fields..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ width: 260 }}
          />
          {onToggleDarkMode && (
            <Button size="small" onClick={onToggleDarkMode}>
              {darkMode ? 'Light' : 'Dark'}
            </Button>
          )}
          <Button size="small" type="primary" icon={<ArrowLeftOutlined />} onClick={onBackToApp}>
            {appActionLabel}
          </Button>
        </div>
      </header>

      <div className="max-w-[1400px] w-full mx-auto flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 p-5">
        {/* Left Navigation Sidebar */}
        <aside className="lg:col-span-3 space-y-4">
          <Card size="small" className={darkMode ? 'bg-[#1f232e] border-slate-700/80' : ''}>
            <div className="space-y-3">
              <button
                onClick={() => setSelectedArticleId('index')}
                className={`w-full text-left px-2.5 py-1.5 rounded text-xs font-semibold flex items-center gap-2 ${
                  selectedArticleId === 'index'
                    ? 'bg-[#714B67]/25 text-purple-300 border border-[#714B67]/50'
                    : 'hover:bg-slate-700/20'
                }`}
              >
                <HomeOutlined />
                <span>Documentation Home ({SAKA_VERSION})</span>
              </button>

              {sectionGroups.map((grp) => {
                const itemsInGroup = filteredArticles.filter((a) => a.section === grp.key);
                if (itemsInGroup.length === 0) return null;
                return (
                  <div key={grp.key} className="space-y-1">
                    <div className="px-2 pt-2 text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                      {grp.icon}
                      <span>{grp.title}</span>
                    </div>
                    {itemsInGroup.map((art) => (
                      <button
                        key={art.id}
                        onClick={() => setSelectedArticleId(art.id)}
                        className={`w-full text-left px-3 py-1.5 rounded text-xs transition ${
                          selectedArticleId === art.id
                            ? 'bg-indigo-500/20 text-indigo-300 font-semibold border-l-2 border-indigo-400'
                            : 'text-slate-400 hover:text-slate-200 hover:bg-slate-700/20'
                        }`}
                      >
                        {art.title}
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>
          </Card>
        </aside>

        {/* Main Documentation Content Area */}
        <main className="lg:col-span-9 space-y-5">
          {!activeArticle ? (
            <>
              <Card
                className={`border-indigo-500/30 ${
                  darkMode ? 'bg-gradient-to-br from-[#231f33] via-[#1f232e] to-[#1a2234]' : ''
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-2 max-w-2xl">
                    <Space wrap>
                      <Tag color="magenta" className="font-mono font-bold">{SAKA_VERSION}</Tag>
                      <Tag color="blue">Panduan Resmi</Tag>
                      <Tag color="green">Core + Prime</Tag>
                    </Space>
                    <h1 className="text-2xl font-bold tracking-tight m-0">
                      SAKA ERP Documentation Hub
                    </h1>
                    <p className="text-sm text-slate-400 m-0">
                      Panduan untuk pengguna, administrator, dan developer <strong>SAKA ERP ({SAKA_VERSION})</strong>: mulai dari cara memakai aplikasi sehari-hari, pengaturan sistem, sampai cara membangun modul baru.
                    </p>
                  </div>
                  <Space wrap>
                    <Button type="primary" onClick={() => setSelectedArticleId('release-notes')}>
                      Mulai di sini
                    </Button>
                    <Button icon={<BugOutlined />} onClick={() => setSelectedArticleId('dev-debug-fields')}>
                      Komponen & Developer Mode
                    </Button>
                    <Button icon={<RobotOutlined />} onClick={() => setSelectedArticleId('user-ai-chat')}>
                      Panduan SAKA-AI
                    </Button>
                  </Space>
                </div>
              </Card>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {sectionGroups.map((grp) => {
                  const groupArticles = filteredArticles.filter((a) => a.section === grp.key);
                  return (
                    <Card
                      key={grp.key}
                      size="small"
                      title={
                        <Space>
                          {grp.icon}
                          <span>{grp.title}</span>
                          <Tag className="text-[10px]">{grp.badge}</Tag>
                        </Space>
                      }
                    >
                      <div className="space-y-2.5">
                        {groupArticles.map((art) => (
                          <div
                            key={art.id}
                            onClick={() => setSelectedArticleId(art.id)}
                            className="p-2.5 rounded-lg border border-slate-700/40 hover:border-indigo-400/60 cursor-pointer transition"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-sm text-indigo-400">{art.title}</span>
                              <RightOutlined className="text-[10px] text-slate-400" />
                            </div>
                            <div className="text-[11px] font-mono text-slate-400 mt-0.5">{art.ref}</div>
                            <p className="text-xs text-slate-400 mt-1 mb-0 line-clamp-2">{art.summary}</p>
                          </div>
                        ))}
                      </div>
                    </Card>
                  );
                })}
              </div>

              <Card size="small" title="Quick Feature & Infrastructure Shortcuts">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="p-3 rounded border border-slate-700/40 space-y-1">
                    <div className="font-bold flex items-center gap-1.5">
                      <DatabaseOutlined className="text-indigo-400" /> Database Manager
                    </div>
                    <div className="font-mono text-slate-400">/web/database/manager</div>
                    <div className="text-slate-400">Create Clean DB or Load Demo Data, Backup .db, Duplicate, Select.</div>
                  </div>
                  <div className="p-3 rounded border border-slate-700/40 space-y-1">
                    <div className="font-bold flex items-center gap-1.5">
                      <BugOutlined className="text-amber-400" /> Developer Mode URLs
                    </div>
                    <div className="font-mono text-slate-400">?debug=1 | ?debug=assets | ?debug=tests</div>
                    <div className="text-slate-400">Hover any field label to view Model, DB Column, Type &amp; Relation.</div>
                  </div>
                  <div className="p-3 rounded border border-slate-700/40 space-y-1">
                    <div className="font-bold flex items-center gap-1.5">
                      <CloudServerOutlined className="text-emerald-400" /> Live Report AI Endpoint
                    </div>
                    <div className="font-mono text-slate-400">POST /api/ai/chat</div>
                    <div className="text-slate-400">Tenant-isolated KPI + Table reporting engine in SAKA AI Chat.</div>
                  </div>
                </div>
              </Card>
            </>
          ) : (
            <Card>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b border-slate-700/40 text-xs">
                <Space wrap>
                  <button
                    onClick={() => setSelectedArticleId('index')}
                    className="text-indigo-400 hover:underline"
                  >
                    Documentation ({SAKA_VERSION})
                  </button>
                  <span>/</span>
                  <span className="text-slate-400">{activeArticle.sectionLabel}</span>
                  <span>/</span>
                  <span className="font-semibold">{activeArticle.title}</span>
                </Space>
                <Tag color="blue" className="font-mono text-[10px]">{activeArticle.ref}</Tag>
              </div>

              <div className="space-y-5">
                <div>
                  <h1 className="text-xl font-bold mb-2">{activeArticle.title}</h1>
                  <p className="text-sm text-slate-400 leading-relaxed">{activeArticle.summary}</p>
                </div>

                <Card size="small" title="Key Highlights">
                  <ul className="list-disc pl-5 space-y-1 text-xs m-0">
                    {activeArticle.highlights.map((h) => (
                      <li key={h}>{h}</li>
                    ))}
                  </ul>
                </Card>

                {activeArticle.sections.map((sec) => (
                  <div key={sec.heading} className="space-y-2.5 pt-2">
                    <h2 className="text-base font-bold border-b border-slate-700/30 pb-1">
                      {sec.heading}
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-300 leading-relaxed m-0">
                      {sec.body}
                    </p>
                    {sec.note && <Alert type="info" showIcon message={sec.note} />}
                    {sec.table && (
                      <Table
                        size="small"
                        pagination={false}
                        scroll={{ x: true }}
                        rowKey={(_, idx) => `${sec.heading}-${idx}`}
                        dataSource={sec.table.rows}
                        columns={sec.table.columns.map((c) => ({
                          title: c,
                          dataIndex: c,
                          key: c,
                          render: (val: string) => <span className="font-mono text-xs">{val}</span>
                        }))}
                      />
                    )}
                    {sec.code && (
                      <pre className="p-3 rounded-lg bg-slate-950 text-slate-200 border border-slate-800 text-xs font-mono overflow-x-auto m-0">
                        {sec.code}
                      </pre>
                    )}
                  </div>
                ))}

                <div className="pt-4 border-t border-slate-700/40 flex items-center justify-between gap-3">
                  <Button
                    size="small"
                    icon={<LeftOutlined />}
                    onClick={() =>
                      setSelectedArticleId(
                        activeIdx > 0 ? DOC_ARTICLES[activeIdx - 1].id : 'index'
                      )
                    }
                  >
                    {activeIdx > 0 ? DOC_ARTICLES[activeIdx - 1].title : 'Back to Index'}
                  </Button>
                  {activeIdx >= 0 && activeIdx < DOC_ARTICLES.length - 1 && (
                    <Button
                      size="small"
                      type="primary"
                      onClick={() => setSelectedArticleId(DOC_ARTICLES[activeIdx + 1].id)}
                    >
                      {DOC_ARTICLES[activeIdx + 1].title} <RightOutlined />
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          )}
        </main>
      </div>
    </div>
  );
};
