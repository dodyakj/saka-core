using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Saka.Core.Infrastructure.Persistence;
using Saka.SharedKernel.Security;

namespace Saka.Modules.AiChat;

/// <summary>
/// Analysis tables for the AI copilot: rankings, trends, margins, aging and stock cover computed from live data,
/// so questions like "produk apa yang paling laku?" or "customer mana yang paling lama bayar?" can be answered.
/// Only data the user may read is included (same permissions as the screens).
/// </summary>
internal static class AiAnalytics
{
    private static readonly CultureInfo Id = CultureInfo.GetCultureInfo("id-ID");
    private static string Rp(decimal v) => "Rp " + v.ToString("#,0", Id);
    private static string N(decimal v) => v.ToString("#,0.##", Id);
    private static readonly string[] Sold = ["CONFIRMED", "DELIVERED"];
    private static readonly string[] Bought = ["CONFIRMED", "RECEIVED"];

    /// <summary>Words that ask for analysis rather than a plain report.</summary>
    public static bool IsAnalysisQuestion(string q) =>
        new[] { "laku", "laris", "terbanyak", "terbesar", "terkecil", "tertinggi", "terendah", "paling", "top", "best", "ranking", "peringkat",
                "analis", "tren", "trend", "margin", "untung", "profit", "perbandingan", "bandingkan", "bulan", "per customer", "per produk",
                "per vendor", "umur piutang", "aging", "jatuh tempo", "telat", "lambat bayar", "perputaran", "tidak bergerak", "slow", "habis", "restock", "reorder" }
            .Any(q.Contains);

    public static async Task<List<AiTablePayload>> BuildAsync(SakaDbContext db, ITenantContext tenant, CancellationToken ct)
    {
        var c = tenant.CompanyId;
        var tables = new List<AiTablePayload>();
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var items = await db.Items.AsNoTracking().Where(i => i.CompanyId == c).ToDictionaryAsync(i => i.Id, ct);
        var partners = await db.Partners.AsNoTracking().Where(p => p.CompanyId == c).ToDictionaryAsync(p => p.Id, p => p.Name, ct);
        string Item(Guid id) => items.TryGetValue(id, out var i) ? $"[{i.Sku}] {i.Name}" : "?";
        string Partner(Guid id) => partners.GetValueOrDefault(id, "?");

        bool sales = tenant.HasPermission("sales.order.read");
        bool purchase = tenant.HasPermission("purchase.order.read");
        bool stock = tenant.HasPermission("inventory.stock.read");
        bool invoicing = tenant.HasPermission("invoicing.invoice.read");

        // ---------------------------------------------------------------- sales
        if (sales)
        {
            var orders = await db.SalesOrders.AsNoTracking().Include(o => o.Lines).Where(o => o.CompanyId == c && Sold.Contains(o.Status)).ToListAsync(ct);
            var lines = orders.SelectMany(o => o.Lines.Select(l => (o, l))).ToList();

            tables.Add(Table("Analisa: Produk Terlaris (SO terkonfirmasi, urut qty)", ["Produk", "Qty Terjual", "Omzet (excl. PPN)", "Jumlah SO", "Harga Rata-rata"],
                lines.GroupBy(x => x.l.ItemId)
                    .Select(g => new { g.Key, Qty = g.Sum(x => x.l.Qty), Rev = g.Sum(x => x.l.Subtotal), Orders = g.Select(x => x.o.Id).Distinct().Count() })
                    .OrderByDescending(x => x.Qty).ThenByDescending(x => x.Rev).Take(20)
                    .Select(x => Row(("Produk", Item(x.Key)), ("Qty Terjual", N(x.Qty)), ("Omzet (excl. PPN)", Rp(x.Rev)), ("Jumlah SO", x.Orders.ToString()),
                        ("Harga Rata-rata", Rp(x.Qty == 0 ? 0 : x.Rev / x.Qty))))));

            tables.Add(Table("Analisa: Penjualan per Customer (urut omzet)", ["Customer", "Jumlah SO", "Omzet (incl. PPN)", "Rata-rata per SO", "Order Terakhir"],
                orders.GroupBy(o => o.PartnerId)
                    .Select(g => new { g.Key, Count = g.Count(), Total = g.Sum(o => o.GrandTotal), Last = g.Max(o => o.OrderDate) })
                    .OrderByDescending(x => x.Total).Take(20)
                    .Select(x => Row(("Customer", Partner(x.Key)), ("Jumlah SO", x.Count.ToString()), ("Omzet (incl. PPN)", Rp(x.Total)),
                        ("Rata-rata per SO", Rp(x.Total / x.Count)), ("Order Terakhir", x.Last.ToString("yyyy-MM-dd"))))));

            var from = new DateOnly(today.Year, today.Month, 1).AddMonths(-11);
            tables.Add(Table("Analisa: Tren Penjualan Bulanan (12 bulan)", ["Bulan", "Jumlah SO", "Omzet (excl. PPN)", "Total (incl. PPN)"],
                Enumerable.Range(0, 12).Select(i => from.AddMonths(i)).Select(m =>
                {
                    var inMonth = orders.Where(o => o.OrderDate.Year == m.Year && o.OrderDate.Month == m.Month).ToList();
                    return Row(("Bulan", m.ToString("yyyy-MM")), ("Jumlah SO", inMonth.Count.ToString()), ("Omzet (excl. PPN)", Rp(inMonth.Sum(o => o.Subtotal))),
                        ("Total (incl. PPN)", Rp(inMonth.Sum(o => o.GrandTotal))));
                })));
        }

        // ---------------------------------------------------------------- margin (invoiced revenue vs cost of goods delivered)
        if (sales && stock && invoicing)
        {
            var invs = await db.Invoices.AsNoTracking()
                .Where(i => i.CompanyId == c && (i.InvoiceType == "OUT_INVOICE" || i.InvoiceType == "OUT_REFUND") && (i.Status == "POSTED" || i.Status == "PAID"))
                .Select(i => new { i.Id, i.InvoiceType }).ToListAsync(ct);
            var sign = invs.ToDictionary(i => i.Id, i => i.InvoiceType == "OUT_REFUND" ? -1m : 1m);
            var ids = sign.Keys.ToList();
            var invLines = await db.InvoiceLines.AsNoTracking().Where(l => ids.Contains(l.InvoiceId) && l.ItemId != null).ToListAsync(ct);
            var revenue = invLines.GroupBy(l => l.ItemId!.Value).ToDictionary(g => g.Key, g => (Rev: g.Sum(l => sign[l.InvoiceId] * l.Subtotal), Qty: g.Sum(l => sign[l.InvoiceId] * l.Qty)));
            var ledger = await db.StockLedgers.AsNoTracking().Where(l => l.CompanyId == c && l.ReferenceType == "DELIVERY_ORDER")
                .Select(l => new { l.ItemId, l.QtyOut, l.UnitCost }).ToListAsync(ct);
            var cogs = ledger.GroupBy(l => l.ItemId).ToDictionary(g => g.Key, g => g.Sum(l => l.QtyOut * l.UnitCost));
            tables.Add(Table("Analisa: Margin per Produk (omzet ter-invoice − HPP barang terkirim)", ["Produk", "Qty Ter-invoice", "Omzet", "HPP", "Margin", "Margin %"],
                revenue.Select(kv => new { kv.Key, kv.Value.Rev, kv.Value.Qty, Cogs = cogs.GetValueOrDefault(kv.Key) })
                    .OrderByDescending(x => x.Rev - x.Cogs).Take(20)
                    .Select(x => Row(("Produk", Item(x.Key)), ("Qty Ter-invoice", N(x.Qty)), ("Omzet", Rp(x.Rev)), ("HPP", Rp(x.Cogs)), ("Margin", Rp(x.Rev - x.Cogs)),
                        ("Margin %", x.Rev == 0 ? "-" : (100m * (x.Rev - x.Cogs) / x.Rev).ToString("0.#", Id) + "%")))));
        }

        // ---------------------------------------------------------------- purchase
        if (purchase)
        {
            var pos = await db.PurchaseOrders.AsNoTracking().Include(o => o.Lines).Where(o => o.CompanyId == c && Bought.Contains(o.Status)).ToListAsync(ct);
            tables.Add(Table("Analisa: Pembelian per Vendor (urut nilai)", ["Vendor", "Jumlah PO", "Total (incl. PPN)", "PO Terakhir"],
                pos.GroupBy(o => o.PartnerId).Select(g => new { g.Key, Count = g.Count(), Total = g.Sum(o => o.GrandTotal), Last = g.Max(o => o.OrderDate) })
                    .OrderByDescending(x => x.Total).Take(20)
                    .Select(x => Row(("Vendor", Partner(x.Key)), ("Jumlah PO", x.Count.ToString()), ("Total (incl. PPN)", Rp(x.Total)), ("PO Terakhir", x.Last.ToString("yyyy-MM-dd"))))));
            tables.Add(Table("Analisa: Produk Paling Banyak Dibeli", ["Produk", "Qty Dibeli", "Nilai (excl. PPN)", "Harga Beli Rata-rata"],
                pos.SelectMany(o => o.Lines).GroupBy(l => l.ItemId).Select(g => new { g.Key, Qty = g.Sum(l => l.Qty), Val = g.Sum(l => l.Subtotal) })
                    .OrderByDescending(x => x.Qty).Take(20)
                    .Select(x => Row(("Produk", Item(x.Key)), ("Qty Dibeli", N(x.Qty)), ("Nilai (excl. PPN)", Rp(x.Val)), ("Harga Beli Rata-rata", Rp(x.Qty == 0 ? 0 : x.Val / x.Qty))))));
        }

        // ---------------------------------------------------------------- stock cover
        if (stock)
        {
            var balances = await db.StockBalances.AsNoTracking().Where(s => s.CompanyId == c).ToListAsync(ct);
            var since = DateTimeOffset.UtcNow.AddDays(-90);
            var outs = (await db.StockLedgers.AsNoTracking().Where(l => l.CompanyId == c && l.ReferenceType == "DELIVERY_ORDER")
                    .Select(l => new { l.ItemId, l.QtyOut, l.TransactionDate }).ToListAsync(ct))
                .Where(l => l.TransactionDate >= since).GroupBy(l => l.ItemId).ToDictionary(g => g.Key, g => g.Sum(l => l.QtyOut));
            var low = await CompanySettings.GetDecimalAsync(db, c, CompanySettings.LowStock, ct);
            tables.Add(Table($"Analisa: Stok & Perputaran (terjual 90 hari, batas stok menipis {N(low)})", ["Produk", "On Hand", "Nilai Stok", "Terjual 90 Hari", "Cukup untuk (hari)", "Status"],
                balances.Where(b => items.TryGetValue(b.ItemId, out var it) && it.ItemType != "SERVICE")
                    .GroupBy(b => b.ItemId)
                    .Select(g => new { g.Key, Qty = g.Sum(b => b.QtyOnHand), Val = g.Sum(b => b.QtyOnHand * b.AverageCost), Sold = outs.GetValueOrDefault(g.Key) })
                    .OrderBy(x => x.Sold > 0 ? x.Qty / (x.Sold / 90m) : decimal.MaxValue).ThenByDescending(x => x.Val).Take(25)
                    .Select(x => Row(("Produk", Item(x.Key)), ("On Hand", N(x.Qty)), ("Nilai Stok", Rp(x.Val)), ("Terjual 90 Hari", N(x.Sold)),
                        ("Cukup untuk (hari)", x.Sold > 0 ? N(Math.Round(x.Qty / (x.Sold / 90m))) : "-"),
                        ("Status", x.Qty <= 0 ? "Habis" : x.Qty <= low ? "Menipis" : x.Sold == 0 ? "Tidak bergerak 90 hari" : "Aman")))));
        }

        // ---------------------------------------------------------------- receivables / payables aging
        if (invoicing)
        {
            var open = await db.Invoices.AsNoTracking().Where(i => i.CompanyId == c && i.Status == "POSTED" && i.AmountResidual > 0)
                .Select(i => new { i.PartnerId, i.InvoiceType, i.DueDate, i.AmountResidual }).ToListAsync(ct);
            AiTablePayload Aging(string title, string who, bool customer) => Table(title, [who, "Belum Jatuh Tempo", "1-30 Hari", "31-60 Hari", "61-90 Hari", "> 90 Hari", "Total"],
                open.Where(i => customer ? i.InvoiceType.StartsWith("OUT") : i.InvoiceType.StartsWith("IN"))
                    .GroupBy(i => i.PartnerId)
                    .Select(g =>
                    {
                        decimal Bucket(int from, int to) => g.Where(i => { var d = today.DayNumber - i.DueDate.DayNumber; return d >= from && d <= to; })
                            .Sum(i => i.InvoiceType.EndsWith("REFUND") ? -i.AmountResidual : i.AmountResidual);
                        return new { g.Key, B0 = Bucket(int.MinValue, 0), B1 = Bucket(1, 30), B2 = Bucket(31, 60), B3 = Bucket(61, 90), B4 = Bucket(91, int.MaxValue) };
                    })
                    .OrderByDescending(x => x.B0 + x.B1 + x.B2 + x.B3 + x.B4).Take(20)
                    .Select(x => Row((who, Partner(x.Key)), ("Belum Jatuh Tempo", Rp(x.B0)), ("1-30 Hari", Rp(x.B1)), ("31-60 Hari", Rp(x.B2)), ("61-90 Hari", Rp(x.B3)),
                        ("> 90 Hari", Rp(x.B4)), ("Total", Rp(x.B0 + x.B1 + x.B2 + x.B3 + x.B4)))));
            tables.Add(Aging("Analisa: Umur Piutang per Customer (sisa tagihan)", "Customer", true));
            tables.Add(Aging("Analisa: Umur Hutang per Vendor (sisa tagihan)", "Vendor", false));
        }
        return tables.Where(t => t.Rows.Count > 0).ToList();
    }

    private static AiTablePayload Table(string title, List<string> cols, IEnumerable<Dictionary<string, string>> rows) => new(title, cols, rows.ToList());
    private static Dictionary<string, string> Row(params (string K, string V)[] cells) => cells.ToDictionary(c => c.K, c => c.V);
}
