using System.Text.RegularExpressions;

namespace Saka.Modules.AiChat;

/// <summary>
/// SAKA-AI built-in assistant: works without any external LLM.
/// Handles small talk, help, and "how do I…" guides; ERP numbers come from the report engine.
/// </summary>
public static partial class SakaAssistant
{
    public sealed record Reply(string Text, bool IsSmallTalk);

    private static bool Any(string q, params string[] words) =>
        words.Any(w => Regex.IsMatch(q, $@"(^|[^\p{{L}}]){Regex.Escape(w)}([^\p{{L}}]|$)"));

    private static readonly (string[] Keys, string Title, string[] Steps)[] Guides =
    [
        (["quotation", "penawaran", "sales order", "so baru", "jual"], "membuat Quotation / Sales Order",
            ["Buka aplikasi **Sales** → klik **New**.", "Pilih **Customer** dan gudang, lalu tambah baris produk & qty.", "Draft tersimpan otomatis. Klik **Confirm** untuk menjadi Sales Order.", "Setelah dikirim (Delivery), menu **To Invoice** menampilkan order yang siap ditagih."]),
        (["invoice", "faktur", "tagihan pelanggan"], "membuat Invoice",
            ["Dari Sales Order yang sudah dikirim klik **Create Invoice**, atau buka **Invoicing → New**.", "Isi customer, tanggal, subtotal & PPN.", "Klik **Post**, lalu **Register Payment** saat pelanggan membayar.", "Tombol **Print** mencetak invoice A4 / Save as PDF."]),
        (["purchase", "pembelian", "rfq", "po baru", "beli"], "membuat Purchase Order",
            ["Buka **Purchase** → **New** (RFQ).", "Pilih **Vendor**, gudang tujuan, dan produk.", "Klik **Confirm Order**, lalu **Receive Products** saat barang datang."]),
        (["stok", "stock", "persediaan", "adjustment", "opname"], "mengecek & menyesuaikan stok",
            ["Buka **Inventory → Products** untuk saldo per gudang (filter *Stok Menipis*).", "Klik **Update Qty** untuk stock adjustment.", "**Moves History** menampilkan semua mutasi masuk/keluar."]),
        (["jurnal", "journal", "akuntansi", "coa", "akun"], "membuat Journal Entry",
            ["Buka **Accounting → Journal Entries → New**.", "Isi baris debit & kredit sampai seimbang.", "Centang **Post langsung** atau klik **Post** pada draft. Klik akun untuk melihat General Ledger."]),
        (["lampiran", "attachment", "upload", "file"], "melampirkan file",
            ["Buka dokumen (SO / PO / Invoice).", "Klik tombol **📎 Lampiran** di bar atas.", "Tarik file ke kotak upload (maks 25 MB per file)."]),
        (["print", "cetak", "pdf"], "mencetak dokumen",
            ["Di form dokumen klik **Print**, atau centang beberapa baris di list → **Actions → Print**.", "Di dialog browser pilih **Save as PDF** untuk menyimpan.", "Untuk mencetak daftar: ikon ⚙ di judul list → **Print daftar**."]),
        (["modul", "module", "install", "aplikasi", "apps"], "menginstal modul",
            ["Buka **SAKA Apps** dari Home.", "Cari modul lalu klik **Install** (modul Prime butuh lisensi).", "Modul langsung muncul di Home tanpa restart."]),
        (["user", "pengguna", "akses", "hak akses", "password"], "mengatur user & hak akses",
            ["Buka **Settings → Users & Companies**.", "Tambah user, pilih Access Group (Sales, Purchase, Accountant, dll).", "Aktifkan **?debug=1** untuk menu Technical."]),
        (["pivot", "grafik", "graph", "chart", "analisis"], "membuat analisis Pivot / Graph",
            ["Buka list mana pun (Sales, Purchase, Invoicing…).", "Klik ikon **Pivot** atau **Graph** di kanan atas.", "Pilih Measure, Baris/Kolom; klik sel untuk drill-down ke record."])
    ];

    /// <summary>Returns a conversational reply, or null when the message is a data question for the report engine.</summary>
    public static Reply? TryReply(string message, string companyName, bool hasDataIntent)
    {
        var q = message.Trim().ToLowerInvariant();
        var greeting = Any(q, "halo", "hallo", "hai", "hi", "hello", "hey", "pagi", "siang", "sore", "malam", "assalamualaikum", "permisi");
        var thanks = Any(q, "terima kasih", "makasih", "thanks", "thank you", "thx", "mantap", "oke", "ok", "sip");
        var identity = Any(q, "siapa kamu", "kamu siapa", "who are you", "namamu", "nama kamu");
        var help = Any(q, "bantu", "bantuan", "help", "bisa apa", "fitur", "kemampuan", "apa saja");
        var howTo = Any(q, "cara", "bagaimana", "gimana", "how to", "langkah", "tutorial");
        var bye = Any(q, "bye", "dadah", "sampai jumpa");

        if (howTo)
        {
            var guide = Guides.FirstOrDefault(g => g.Keys.Any(k => q.Contains(k)));
            if (guide.Title is not null)
                return new($"Berikut cara **{guide.Title}** di SAKA ERP:\n" +
                           string.Join("\n", guide.Steps.Select((s, i) => $"{i + 1}. {s}")) +
                           "\n\nAda langkah lain yang ingin dijelaskan?", true);
        }

        if (hasDataIntent) return null;

        if (identity)
            return new($"Saya **SAKA-AI**, asisten bawaan SAKA ERP untuk **{companyName}**. Saya bisa menjawab pertanyaan laporan (penjualan, pembelian, stok, piutang, laba rugi, kas) langsung dari data ERP, dan memandu cara memakai aplikasi. Saya berjalan tanpa model eksternal; admin bisa menghubungkan model seperti OpenRouter/OpenAI/Claude di **Settings → SAKA-AI** untuk jawaban yang lebih luwes.", true);
        if (bye) return new("Sampai jumpa! Panggil saya kapan saja lewat tombol **AI Chat**. 👋", true);
        if (thanks && !help) return new("Sama-sama! 🙌 Ada lagi yang ingin dicek? Misalnya **laba bersih tahun ini** atau **faktur yang belum dibayar**.", true);
        if (greeting || help)
            return new(
                $"{(greeting ? "Halo! 👋 " : "")}Saya **SAKA-AI**, siap membantu di **{companyName}**. Beberapa hal yang bisa Anda tanyakan:\n" +
                "• **Laporan keuangan** — pendapatan, HPP, laba bersih, kas & bank tahun ini\n" +
                "• **Penjualan** — total Sales Order, order *To Invoice*\n" +
                "• **Pembelian** — PO & penerimaan barang\n" +
                "• **Stok** — saldo gudang, nilai persediaan, stok menipis\n" +
                "• **Invoice** — piutang belum lunas & tagihan vendor\n" +
                "• **Cara pakai** — mis. *cara membuat invoice*, *cara cetak PDF*, *cara install modul*\n\n" +
                "Silakan ketik pertanyaan Anda.", true);

        return null;
    }

    /// <summary>Natural intro for report answers in built-in mode.</summary>
    public static string Intro(string message, bool generalSummary) =>
        generalSummary
            ? "Saya belum menemukan topik spesifik di pertanyaan Anda, jadi berikut **ringkasan umum** kondisi bisnis saat ini:"
            : Any(message.ToLowerInvariant(), "halo", "hallo", "hai", "hi", "pagi", "siang", "sore", "malam")
                ? "Halo! Berikut data yang Anda minta:"
                : "Berikut hasilnya, dihitung langsung dari data ERP:";
}
