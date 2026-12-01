# Security Policy & Responsible Disclosure (`SAKA ERP`)

Keamanan data perusahaan dan integritas transaksi keuangan merupakan prioritas utama dalam desain **SAKA Core** dan **SAKA Prime**. Kebijakan ini menjelaskan arsitektur keamanan, prosedur pelaporan kerentanan (*CVE coordination*), serta kategori laporan **Non-Qualifying** yang tidak dianggap sebagai celah keamanan (diselaraskan dengan praktik industri ERP modern).

---

## 1. Model Keamanan SAKA ERP (*Defense-in-Depth*)

1. **Multi-Tenant Company Isolation & Record-Level Security:**
   * Setiap query bisnis difilter berdasarkan `CompanyId` dari klaim identitas yang terautentikasi di server guna mencegah **IDOR** (*Insecure Direct Object Reference*) lintas entitas.
2. **Server-Side Access Control (ACL) & Edition Enforcement:**
   * Semua operasi dibatasi melalui atribut server-side `[RequiresPermission("...")]` dan `[RequiresPrimeEdition("...")]`.
   * Penyembunyian menu di sisi antarmuka web bukan batas keamanan.
3. **Password Hashing & Token Security:**
   * Sandi pengguna di-hash menggunakan **PBKDF2-HMAC-SHA512** (210.000 iterasi + salt acak 16-byte + perbandingan *constant-time*).
   * Token sesi JWT ditandatangani secara kriptografis (`HMAC-SHA256`) dengan verifikasi masa berlaku ketat.
4. **Input Validation, XSS, SQLi, & SSRF Protection:**
   * Seluruh akses basis data menggunakan query terparameterisasi melalui EF Core / Npgsql (mencegah **SQL Injection**).
   * Perlindungan **SSRF** (`SsrfGuard`) memblokir skema lokal (`file://`, `gopher://`), loopback (`127.0.0.1`, `::1`), *cloud metadata* (`169.254.169.254`), dan subnet privat RFC1918 pada integrasi webhook/konektor.
   * Perlindungan ekspor spreadsheet (`SpreadsheetExportSanitizer`) menetralkan karakter awal rumus (`=`, `+`, `-`, `@`) pada CSV/XLSX.
   * Validasi unggahan berkas (`SafeFileUploadValidator`) menolak berkas eksekusi atau payload skrip aktif (`svg`, `html`, `js`) dari pengguna non-administrator.

---

## 2. Melaporkan Kerentanan (*Responsible Disclosure*)

Jika Anda menemukan potensi kerentanan keamanan pada **SAKA Core** atau **SAKA Prime**:

* **Kontak Privat:** Kirim detail temuan ke `security@saka-erp.local` (jangan membuka *public issue* sebelum perbaikan dirilis).
* **Data yang Dibutuhkan:**
  1. Langkah reproduksi lengkap (*steps to reproduce*)
  2. Versi SAKA Core / Prime dan daftar add-on yang aktif
  3. Perilaku yang diharapkan vs. perilaku aktual
  4. *Proof-of-Concept* (PoC) berbasis teks yang jelas
* **SLA Penanganan & CVE:**
  * Verifikasi awal: maksimal **48 jam kerja**.
  * Jika valid dan masuk cakupan (*in-scope*), tim keamanan akan menerbitkan patch perbaikan dan mengoordinasikan **Security Advisory / CVE**.

---

## 3. Non-Qualifying Vulnerabilities *(Do Not Report as CVE)*

Sejalan dengan standar *Responsible Disclosure* pada platform ERP seperti `odoo.com/id_ID/security-report#non-qualifying`, kategori temuan berikut **tidak memenuhi syarat** sebagai kerentanan keamanan / CVE:

1. **Unsupported Browser XSS:** XSS yang hanya berfungsi di browser usang/tidak didukung atau memerlukan penurunan setelan keamanan browser.
2. **Self-XSS:** Serangan yang mengharuskan korban menempelkan dan menjalankan skrip secara manual di konsol developer browser miliknya sendiri.
3. **Administrator "XSS":** Injeksi skrip atau unggahan berkas aktif (`SVG`, `HTML`, `JS`) oleh akun dengan hak **Administrator** (Administrator secara desain memiliki kendali penuh atas sistem).
4. **Rate-Limiting / Brute-Forcing:** Kekurangan pembatasan laju pada komponen yang bekerja sesuai desain (meski tetap dimitigasi pada middleware autentikasi).
5. **User Enumeration:** Kemampuan memverifikasi apakah suatu email/username terdaftar.
6. **File Path Disclosure:** Pengungkapan path berkas server tanpa memungkinkan eksploitasi lanjutan.
7. **Clickjacking & Social Engineering:** Serangan yang bergantung pada rekayasa sosial terhadap pengguna saat sistem berjalan sebagaimana mestinya.
8. **Tabnapping & Phishing:** Manipulasi tab browser atau email palsu.
9. **Logout CSRF:** Memaksa pengguna keluar dari sesi tanpa kombinasi *Login CSRF*.
10. **Open Redirectors:** Pengalihan URL standar sebagai vektor phishing (tetap dibatasi oleh `SafeRedirectValidator`).
11. **Reflected File Downloads:** Teknik pengunduhan yang membutuhkan rekayasa sosial dan jarang praktis di dunia nyata.
12. **CSV/XLSX Formula Injection:** Injeksi formula yang mensyaratkan korban mengabaikan peringatan keamanan aplikasi spreadsheet (meski SAKA tetap melakukan sanitasi ekspor).
13. **Referer Leaks:** Kebocoran parameter melalui header `Referer` ke tautan eksternal.
14. **Physical & Social Attacks:** Serangan yang membutuhkan akses fisik ke perangkat atau manipulasi staf.
15. **Non-Permanent DoS/DDoS:** Serangan kelelahan sumber daya (*resource exhaustion*) sederhana akibat banjir trafik/paket.
16. **Password Policies & Email Verification Bypass:** Preferensi panjang/kompleksitas kata sandi atau alur verifikasi email parsial tanpa *privilege escalation*.
17. **Public Information Disclosure:** Informasi publik yang memang ditujukan untuk konsumsi umum.
18. **Spam-Fighting Policies:** Ketidakhadiran atau kesalahan konfigurasi `DKIM`, `SPF`, atau `DMARC`.
19. **HSTS Configuration & Weak SSL/Ciphers:** Ketiadaan header opsional atau cipher spesifik selama konfigurasi TLS memenuhi standar kompatibilitas modern.
20. **SSRF tanpa Eskalasi:** SSRF yang *tidak* mengakses *protocol handler* lokal (seperti `file://`) dan *tidak* menembus kontrol akses layanan internal/cloud.
21. **Default Access Control Rules:** Masalah pada konfigurasi bawaan ACL atau *record rules* — laporkan sebagai *bug fungsional reguler*, bukan CVE.
22. **Prior Account Takeover Required:** Skenario yang mengharuskan penyerang telah lebih dulu membobol akun SAKA atau email korban.
23. **Outdated Third-Party Library Alerts:** Temuan otomatis pemindai versi library pihak ketiga tanpa *Proof-of-Concept* (PoC) yang membuktikan celah tersebut benar-benar terekspos dan dapat dieksploitasi di SAKA ERP.
