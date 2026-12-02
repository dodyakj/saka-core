using Microsoft.EntityFrameworkCore;
using Saka.Core.Infrastructure.Persistence;
using Saka.Modules.Accounting.Domain;

namespace Saka.Modules.Accounting.Services;

/// <summary>
/// Demo data for a realistic company year: a full chart of accounts, four warehouses, more products and partners,
/// and twelve months of purchases, receipts, sales, deliveries, internal transfers, invoices, bills, payments,
/// customer returns with credit notes, operating expenses, loan instalments and depreciation.
/// Everything goes through the same services the app uses, so stock, journals, receivables and payables agree
/// and the balance sheet balances. Deterministic (fixed random seed).
/// </summary>
public static class DemoYearGenerator
{
    private sealed record Acc(string Code, string Name, string Type, bool Reconcilable = false);

    private static readonly Acc[] Accounts =
    [
        new("1101-02", "Kas Kecil", "ASSET", true),
        new("1102-01", "Bank BCA", "ASSET", true),
        new("1102-02", "Bank Mandiri", "ASSET", true),
        new("1105-01", "PPN Masukan", "ASSET"),
        new("1106-01", "Uang Muka Pembelian", "ASSET"),
        new("1107-01", "Sewa Dibayar Dimuka", "ASSET"),
        new("1201-01", "Peralatan Kantor & Komputer", "ASSET"),
        new("1201-02", "Kendaraan Operasional", "ASSET"),
        new("1202-01", "Akumulasi Penyusutan Peralatan", "ASSET"),
        new("1202-02", "Akumulasi Penyusutan Kendaraan", "ASSET"),
        new("2102-01", "Penerimaan Barang Belum Difaktur", "LIABILITY"),
        new("2104-01", "Hutang Gaji", "LIABILITY"),
        new("2105-01", "Hutang PPh 21", "LIABILITY"),
        new("2106-01", "Hutang Bank (Kredit Modal Kerja)", "LIABILITY"),
        new("2107-01", "Biaya Masih Harus Dibayar", "LIABILITY"),
        new("3102-01", "Laba Ditahan", "EQUITY"),
        new("4102-01", "Retur & Potongan Penjualan", "REVENUE"),
        new("4201-01", "Pendapatan Jasa Instalasi", "REVENUE"),
        new("4301-01", "Pendapatan Bunga Bank", "REVENUE"),
        new("4302-01", "Pendapatan Lain-lain", "REVENUE"),
        new("5102-01", "Selisih Persediaan", "EXPENSE"),
        new("6101-01", "Beban Gaji & Tunjangan", "EXPENSE"),
        new("6102-01", "Beban Sewa Kantor & Gudang", "EXPENSE"),
        new("6103-01", "Beban Listrik & Air", "EXPENSE"),
        new("6104-01", "Beban Internet & Telepon", "EXPENSE"),
        new("6105-01", "Beban Transportasi & Pengiriman", "EXPENSE"),
        new("6106-01", "Beban Pemasaran & Iklan", "EXPENSE"),
        new("6107-01", "Beban Alat Tulis Kantor", "EXPENSE"),
        new("6108-01", "Beban Penyusutan", "EXPENSE"),
        new("6109-01", "Beban Administrasi Bank", "EXPENSE"),
        new("6110-01", "Beban Asuransi", "EXPENSE"),
        new("6111-01", "Beban Perjalanan Dinas", "EXPENSE"),
        new("6201-01", "Beban Bunga Pinjaman", "EXPENSE")
    ];

    private sealed record ProductDef(string Sku, string Name, string Type, string Uom, decimal Cost, decimal Price);

    private static readonly ProductDef[] Products =
    [
        new("SKU-040", "Laptop Ultrabook 13", "STORABLE", "PCS", 9_800_000, 13_200_000),
        new("SKU-041", "PC Desktop Office i5", "STORABLE", "UNIT", 7_200_000, 9_600_000),
        new("SKU-042", "Printer Laser Multifungsi", "STORABLE", "UNIT", 3_900_000, 5_250_000),
        new("SKU-043", "UPS 1500VA", "STORABLE", "UNIT", 1_650_000, 2_350_000),
        new("SKU-044", "Access Point WiFi 6", "STORABLE", "PCS", 1_350_000, 1_990_000),
        new("SKU-045", "Kabel UTP Cat6 (roll 305m)", "STORABLE", "ROLL", 1_100_000, 1_550_000),
        new("SKU-046", "SSD NVMe 1TB", "STORABLE", "PCS", 1_150_000, 1_650_000),
        new("SKU-047", "RAM DDR5 16GB", "STORABLE", "PCS", 780_000, 1_150_000),
        new("SKU-048", "Keyboard & Mouse Wireless", "STORABLE", "SET", 320_000, 495_000),
        new("SKU-049", "Webcam Full HD", "STORABLE", "PCS", 450_000, 690_000),
        new("SKU-050", "Server Rack 1U Xeon", "STORABLE", "UNIT", 38_000_000, 49_500_000),
        new("SKU-051", "NAS 4-Bay 16TB", "STORABLE", "UNIT", 12_500_000, 16_800_000),
        new("SRV-001", "Jasa Instalasi Jaringan", "SERVICE", "JAM", 0, 450_000),
        new("SRV-002", "Kontrak Maintenance IT (bulanan)", "SERVICE", "BULAN", 0, 3_500_000)
    ];

    private static readonly (string Code, string Name, string Email, int Terms, decimal Limit)[] Customers =
    [
        ("CUST-003", "PT Sinar Mas Logistik", "ap@sinarmaslog.example", 30, 400_000_000),
        ("CUST-004", "PT Bank Perkreditan Rakyat Sejahtera", "it@bprsejahtera.example", 30, 300_000_000),
        ("CUST-005", "RS Medika Utama", "pengadaan@rsmedika.example", 45, 500_000_000),
        ("CUST-006", "Universitas Teknologi Nusantara", "keuangan@utn.example", 60, 600_000_000),
        ("CUST-007", "CV Kreatif Media Bandung", "admin@kreatifmedia.example", 14, 100_000_000),
        ("CUST-008", "PT Surya Retail Indonesia", "purchasing@suryaretail.example", 30, 350_000_000),
        ("CUST-009", "Hotel Grand Pelangi Surabaya", "accounting@grandpelangi.example", 30, 250_000_000),
        ("CUST-010", "PT Agro Makmur Sentosa", "finance@agromakmur.example", 30, 200_000_000),
        ("CUST-011", "Koperasi Karyawan Mitra", "kopkar@mitra.example", 14, 80_000_000),
        ("CUST-012", "PT Konsultan Prima Solusi", "office@primasolusi.example", 30, 150_000_000)
    ];

    private static readonly (string Code, string Name, string Email, int Terms)[] Vendors =
    [
        ("SUPP-003", "PT Global Komputindo", "sales@globalkomp.example", 30),
        ("SUPP-004", "PT Mitra Jaringan Indonesia", "order@mitrajaringan.example", 30),
        ("SUPP-005", "CV Sumber Elektronik", "penjualan@sumberelektronik.example", 14),
        ("SUPP-006", "PT Data Storage Asia", "sales@datastorage.example", 45)
    ];

    public static async Task GenerateAsync(SakaDbContext db, Guid companyId, CancellationToken ct = default)
    {
        if (await db.ConfigParameters.AnyAsync(p => p.Key == $"{companyId:N}|demo.year", ct)) return;
        var rnd = new Random(2026);
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var start = new DateOnly(today.Year, today.Month, 1).AddMonths(-11);
        var company = await db.Companies.FirstAsync(c => c.Id == companyId, ct);
        var branch = await db.Branches.FirstAsync(b => b.CompanyId == companyId, ct);
        // books of the small base demo first (journal + settlement of its paid invoice)
        await InvoiceBackfill.RunAsync(db, companyId, ct);
        var invoicing = new InvoicingService(db);
        var transfers = new TransferService(db, new DeliveryPostingService(db), new ReceiptPostingService(db));
        Guid user = Guid.Empty;

        // ---------------------------------------------------------------- chart of accounts
        var acc = await db.ChartOfAccounts.Where(a => a.CompanyId == companyId).ToDictionaryAsync(a => a.Code, a => a.Id, ct);
        foreach (var a in Accounts.Where(a => !acc.ContainsKey(a.Code)))
        {
            var row = new ChartOfAccount { CompanyId = companyId, Code = a.Code, Name = a.Name, AccountType = a.Type, IsReconcilable = a.Reconcilable };
            db.ChartOfAccounts.Add(row);
            acc[a.Code] = row.Id;
        }
        var cash = acc["1101-01"]; var bca = acc["1102-01"]; var mandiri = acc["1102-02"];
        var inventoryAcc = acc["1104-01"]; var cogsAcc = acc["5101-01"]; var grni = acc["2102-01"];

        // ---------------------------------------------------------------- warehouses
        var whMain = await db.Warehouses.FirstAsync(w => w.CompanyId == companyId, ct);
        var warehouses = new List<Warehouse> { whMain };
        foreach (var (code, name) in new[] { ("WH-JKT-02", "Gudang Transit Cikarang"), ("WH-SBY-01", "Gudang Cabang Surabaya"), ("WH-BDG-01", "Gudang Cabang Bandung") })
        {
            var w = new Warehouse { CompanyId = companyId, BranchId = branch.Id, Code = code, Name = name };
            db.Warehouses.Add(w);
            warehouses.Add(w);
        }

        // ---------------------------------------------------------------- products & partners
        foreach (var p in Products)
            db.Items.Add(new Item
            {
                CompanyId = companyId, Sku = p.Sku, Name = p.Name, ItemType = p.Type, Uom = p.Uom, StandardCost = p.Cost, SalesPrice = p.Price,
                InventoryAccountId = inventoryAcc, CogsAccountId = cogsAcc, InvoicePolicy = p.Type == "SERVICE" ? "order" : "delivery"
            });
        foreach (var c in Customers)
            db.Partners.Add(new Partner { CompanyId = companyId, Code = c.Code, Name = c.Name, Email = c.Email, IsCustomer = true, PaymentTermsDays = c.Terms, CreditLimit = c.Limit });
        foreach (var v in Vendors)
            db.Partners.Add(new Partner { CompanyId = companyId, Code = v.Code, Name = v.Name, Email = v.Email, IsSupplier = true, PaymentTermsDays = v.Terms, CreditLimit = 1_000_000_000 });
        await db.SaveChangesAsync(ct);

        // goods are invoiced on delivered quantities (returns then become credit notes)
        foreach (var it in await db.Items.Where(i => i.CompanyId == companyId && i.ItemType != "SERVICE").ToListAsync(ct)) it.InvoicePolicy = "delivery";
        var items = await db.Items.Where(i => i.CompanyId == companyId).ToListAsync(ct);
        var goods = items.Where(i => i.ItemType != "SERVICE").ToList();
        var services = items.Where(i => i.ItemType == "SERVICE").ToList();
        var customers = await db.Partners.Where(p => p.CompanyId == companyId && p.IsCustomer).ToListAsync(ct);
        var vendors = await db.Partners.Where(p => p.CompanyId == companyId && p.IsSupplier).ToListAsync(ct);
        await db.SaveChangesAsync(ct);

        // ---------------------------------------------------------------- opening balances (day before the year)
        var openDate = start.AddDays(-1);
        await JournalAsync(db, companyId, branch.Id, "JRN-OPEN-DEMO", openDate, "Saldo awal tahun (demo)",
        [
            (bca, 2_500_000_000m, 0, "Saldo awal Bank BCA"),
            (mandiri, 750_000_000m, 0, "Saldo awal Bank Mandiri"),
            (acc["1101-02"], 15_000_000m, 0, "Saldo awal Kas Kecil"),
            (acc["1201-01"], 350_000_000m, 0, "Peralatan kantor & komputer"),
            (acc["1201-02"], 600_000_000m, 0, "Kendaraan operasional"),
            (acc["2106-01"], 0, 800_000_000m, "Kredit modal kerja Bank BCA"),
            (acc["3102-01"], 0, 415_000_000m, "Laba ditahan tahun lalu"),
            (acc["3101-01"], 0, 3_000_000_000m, "Modal disetor")
        ], ct);

        // ---------------------------------------------------------------- twelve months
        var openDeliveries = new List<Guid>();
        var prevPph = 0m;
        for (var m = 0; m < 12; m++)
        {
            var month = start.AddMonths(m);
            var days = DateTime.DaysInMonth(month.Year, month.Month);
            var last = m == 11;
            DateOnly Day(int from, int to) => month.AddDays(Math.Min(days - 1, rnd.Next(from, to + 1) - 1));
            var cutoff = last ? today : month.AddDays(days - 1);
            DateOnly Clamp(DateOnly d) => d > cutoff ? cutoff : d;

            // purchases → receipts → bills → payments
            for (var i = 0; i < 3; i++)
            {
                var date = Clamp(Day(1 + i * 7, 6 + i * 7));
                var vendor = vendors[rnd.Next(vendors.Count)];
                var wh = rnd.Next(10) < 6 ? whMain : warehouses[1 + rnd.Next(warehouses.Count - 1)];
                // buy what runs low (company-wide stock), sized to ~Rp 40–120 jt per line
                var onHand = (await db.StockBalances.Where(b => b.CompanyId == companyId).ToListAsync(ct)).GroupBy(b => b.ItemId).ToDictionary(g => g.Key, g => g.Sum(b => b.QtyOnHand));
                var picks = goods.OrderBy(p => onHand.GetValueOrDefault(p.Id) * p.StandardCost).ThenBy(_ => rnd.Next()).Skip(i * 3).Take(rnd.Next(2, 4)).ToList();
                if (picks.Count == 0) continue;
                var po = await PurchaseAsync(db, companyId, branch.Id, vendor, wh, date,
                    picks.Select(p => (p, Math.Clamp(Math.Round((40_000_000m + rnd.Next(0, 80) * 1_000_000m) / p.StandardCost), 2m, 40m),
                        Thousand(p.StandardCost * (0.96m + (decimal)rnd.NextDouble() * 0.08m)))).ToList(), grni, ct);
                if (last && i == 2) continue; // newest PO still waiting for the goods
                var receipt = await db.GoodsReceipts.FirstAsync(r => r.PurchaseOrderId == po.Id, ct);
                var recvDate = Clamp(date.AddDays(rnd.Next(2, 6)));
                await transfers.ValidateAsync(companyId, TransferKind.In, receipt.Id, null, user, ct);
                await BackdatePickingAsync(db, receipt.Number, receipt.JournalEntryId, recvDate, ct);
                receipt.DoneAt = At(recvDate, 10);
                receipt.ReceiptDate = recvDate;
                var bill = await invoicing.CreateFromPurchaseAsync(companyId, branch.Id, po.Id, ct, Clamp(recvDate.AddDays(rnd.Next(1, 4))));
                bill.DueDate = bill.InvoiceDate.AddDays(vendor.PaymentTermsDays);
                bill.Ref = $"INV-{vendor.Code}-{rnd.Next(1000, 9999)}";
                await db.SaveChangesAsync(ct);
                await invoicing.PostAsync(companyId, bill.Id, user, ct);
                var payDate = bill.DueDate.AddDays(rnd.Next(-5, 3));
                if (payDate <= today && payDate >= bill.InvoiceDate)
                    await invoicing.RegisterPaymentAsync(companyId, bill.Id, null, payDate, rnd.Next(3) == 0 ? mandiri : bca, null, user, ct);
                db.ChangeTracker.Clear();
            }

            // stock to the branches
            foreach (var target in warehouses.Skip(2))
            {
                var avail = await db.StockBalances.Where(s => s.CompanyId == companyId && s.WarehouseId == whMain.Id && s.QtyOnHand >= 10).ToListAsync(ct);
                if (avail.Count == 0) continue;
                var date = Clamp(Day(8, 12));
                var t = new InternalTransfer
                {
                    CompanyId = companyId, SourceWarehouseId = whMain.Id, DestWarehouseId = target.Id, ScheduledDate = date,
                    Number = await SequenceService.NextAsync(db, companyId, "stock.picking.internal", date, n => db.InternalTransfers.AnyAsync(x => x.CompanyId == companyId && x.Number == n, ct), ct),
                    Origin = "Replenishment cabang"
                };
                foreach (var b in avail.OrderBy(_ => rnd.Next()).Take(3))
                    t.Items.Add(new InternalTransferLine { InternalTransferId = t.Id, ItemId = b.ItemId, ItemName = items.First(x => x.Id == b.ItemId).Name, Qty = Math.Floor(b.QtyOnHand / 3) });
                db.InternalTransfers.Add(t);
                await db.SaveChangesAsync(ct);
                await transfers.ValidateAsync(companyId, TransferKind.Internal, t.Id, null, user, ct);
                await BackdatePickingAsync(db, t.Number, null, date, ct);
                t.DoneAt = At(date, 14);
            }

            // sales → deliveries → invoices → payments
            var salesCount = 14 + rnd.Next(5);
            for (var i = 0; i < salesCount; i++)
            {
                var date = Clamp(Day(1 + i * 28 / salesCount, 3 + i * 28 / salesCount));
                var customer = customers[rnd.Next(customers.Count)];
                var wh = warehouses[rnd.Next(10) < 6 ? 0 : 1 + rnd.Next(warehouses.Count - 1)];
                var stock = await db.StockBalances.Where(s => s.CompanyId == companyId && s.WarehouseId == wh.Id && s.QtyOnHand >= 2).ToListAsync(ct);
                var lines = stock.OrderBy(_ => rnd.Next()).Take(rnd.Next(1, 4))
                    .Select(s => (Item: items.First(x => x.Id == s.ItemId), s.QtyOnHand))
                    // ~Rp 10–60 jt per line, within the stock of that warehouse
                    .Select(x => (x.Item, Qty: Math.Clamp(Math.Round((15_000_000m + rnd.Next(0, 65) * 1_000_000m) / Math.Max(x.Item.SalesPrice, 1m)), 1m, Math.Floor(x.QtyOnHand * 0.6m))))
                    .Where(x => x.Qty >= 1)
                    .ToList();
                if (rnd.Next(4) == 0) lines.Add((services[rnd.Next(services.Count)], rnd.Next(2, 9)));
                if (lines.Count == 0) continue;
                bool quotation = last && i >= salesCount - 2;
                var so = await SaleAsync(db, companyId, branch.Id, customer, wh, date, lines, quotation, ct);
                if (quotation) continue;
                var delivery = await db.DeliveryOrders.FirstOrDefaultAsync(d => d.SalesOrderId == so.Id, ct);
                if (delivery is not null)
                {
                    if (last && i >= salesCount - 4) { openDeliveries.Add(delivery.Id); continue; } // still to ship
                    var shipDate = Clamp(date.AddDays(rnd.Next(1, 5)));
                    await transfers.ValidateAsync(companyId, TransferKind.Out, delivery.Id, null, user, ct);
                    await BackdatePickingAsync(db, delivery.Number, delivery.JournalEntryId, shipDate, ct);
                    delivery.DoneAt = At(shipDate, 9);
                    delivery.DeliveryDate = shipDate;
                    await db.SaveChangesAsync(ct);
                }
                var invDate = Clamp((delivery?.DeliveryDate ?? date).AddDays(rnd.Next(0, 3)));
                var inv = await invoicing.CreateFromSaleAsync(companyId, branch.Id, so.Id, ct, invDate);
                inv.DueDate = inv.InvoiceDate.AddDays(customer.PaymentTermsDays);
                await db.SaveChangesAsync(ct);
                await invoicing.PostAsync(companyId, inv.Id, user, ct);

                // most customers pay around the due date; some pay in two parts, a few are late
                var behaviour = rnd.Next(10);
                var payDate = inv.DueDate.AddDays(behaviour < 6 ? rnd.Next(-10, 3) : behaviour < 8 ? rnd.Next(10, 40) : rnd.Next(45, 120));
                if (payDate > today) continue;
                if (behaviour == 7)
                {
                    await invoicing.RegisterPaymentAsync(companyId, inv.Id, Thousand(inv.GrandTotal / 2), payDate, bca, "Termin 1", user, ct);
                    var second = payDate.AddDays(30);
                    if (second <= today) await invoicing.RegisterPaymentAsync(companyId, inv.Id, null, second, bca, "Pelunasan", user, ct);
                }
                else await invoicing.RegisterPaymentAsync(companyId, inv.Id, null, payDate, rnd.Next(4) == 0 ? mandiri : bca, null, user, ct);

                // a customer return with a credit note now and then
                if (delivery is not null && (m == 4 || m == 8) && i == 0)
                {
                    var line = delivery.Items.First();
                    var (_, retId) = await transfers.CreateReturnAsync(companyId, TransferKind.Out, delivery.Id, [new ReturnLine(line.ItemId, 1)], ct);
                    var ret = await db.GoodsReceipts.FirstAsync(r => r.Id == retId, ct);
                    var retDate = Clamp(delivery.DeliveryDate.AddDays(7));
                    ret.ReceiptDate = retDate;
                    ret.Number = await SequenceService.NextAsync(db, companyId, "stock.picking.in", retDate, n => db.GoodsReceipts.AnyAsync(x => x.CompanyId == companyId && x.Number == n, ct), ct);
                    ret.Notes = "Unit cacat dari pabrik, diganti credit note";
                    await db.SaveChangesAsync(ct);
                    await transfers.ValidateAsync(companyId, TransferKind.In, retId, null, user, ct);
                    await BackdatePickingAsync(db, ret.Number, ret.JournalEntryId, retDate, ct);
                    ret.DoneAt = At(retDate, 11);
                    var cn = await invoicing.CreateFromSaleAsync(companyId, branch.Id, so.Id, ct, retDate);
                    cn.Ref = "Retur barang cacat";
                    cn.DueDate = retDate;
                    await db.SaveChangesAsync(ct);
                    await invoicing.PostAsync(companyId, cn.Id, user, ct);
                    if (cn.AmountResidual > 0) await invoicing.RegisterPaymentAsync(companyId, cn.Id, null, retDate.AddDays(3) > today ? today : retDate.AddDays(3), bca, "Refund ke customer", user, ct);
                }
                db.ChangeTracker.Clear();
            }

            // VAT for the previous month: output − input tax, the rest paid to the tax office (or carried forward)
            if (m > 0 && OnDay(15) <= today)
            {
                var prevEnd = month.AddDays(-1);
                var taxLines = await db.JournalEntries.Where(j => j.PostingDate <= prevEnd && j.Status == JournalStatus.Posted).SelectMany(j => j.Lines)
                    .Where(l => l.AccountId == acc["2103-01"] || l.AccountId == acc["1105-01"]).Select(l => new { l.AccountId, l.Debit, l.Credit }).ToListAsync(ct);
                var output = taxLines.Where(l => l.AccountId == acc["2103-01"]).Sum(l => l.Credit - l.Debit);
                var input = taxLines.Where(l => l.AccountId == acc["1105-01"]).Sum(l => l.Debit - l.Credit);
                if (output > 0 && input > 0)
                {
                    var offset = Math.Min(output, input);
                    var lines = new List<(Guid, decimal, decimal, string)> { (acc["2103-01"], offset, 0, "PPN keluaran dikompensasi"), (acc["1105-01"], 0, offset, "PPN masukan dikreditkan") };
                    if (output > input) lines.AddRange([(acc["2103-01"], output - input, 0, "PPN kurang bayar"), (bca, 0, output - input, "Setor PPN")]);
                    await JournalAsync(db, companyId, branch.Id, $"JRN-PPN-{prevEnd:yyyyMM}", OnDay(15), $"SPT Masa PPN {prevEnd:MMMM yyyy}", lines, ct);
                }
            }

            // operating expenses, loan, depreciation, interest
            var eom = month.AddDays(days - 1);
            DateOnly OnDay(int d) => month.AddDays(Math.Min(d, days) - 1); // future dates are skipped
            var salaries = 62_000_000m + rnd.Next(0, 6) * 1_000_000m;
            var pph = Thousand(salaries * 0.05m);
            await JournalAsync(db, companyId, branch.Id, $"JRN-GAJI-{month:yyyyMM}", OnDay(25), $"Gaji karyawan {month:MMMM yyyy}",
                [(acc["6101-01"], salaries, 0, "Gaji & tunjangan"), (acc["2105-01"], 0, pph, "PPh 21 dipotong"), (bca, 0, salaries - pph, "Transfer gaji")], ct);
            if (prevPph > 0)
                await JournalAsync(db, companyId, branch.Id, $"JRN-PPH-{month:yyyyMM}", OnDay(10), "Setor PPh 21 bulan lalu",
                    [(acc["2105-01"], prevPph, 0, "Setor PPh 21"), (bca, 0, prevPph, "Pembayaran pajak")], ct);
            prevPph = OnDay(25) <= today ? pph : 0;
            await JournalAsync(db, companyId, branch.Id, $"JRN-OPEX-{month:yyyyMM}", OnDay(5), $"Biaya operasional {month:MMMM yyyy}",
            [
                (acc["6102-01"], 27_500_000m, 0, "Sewa kantor & gudang"),
                (acc["6103-01"], 4_200_000m + rnd.Next(0, 18) * 100_000m, 0, "Listrik & air"),
                (acc["6104-01"], 2_650_000m, 0, "Internet & telepon"),
                (acc["6105-01"], 3_000_000m + rnd.Next(0, 60) * 100_000m, 0, "Ekspedisi & BBM"),
                (acc["6106-01"], 5_000_000m + rnd.Next(0, 100) * 100_000m, 0, "Iklan digital & pameran"),
                (acc["6107-01"], 900_000m + rnd.Next(0, 12) * 100_000m, 0, "ATK"),
                (acc["6110-01"], 3_100_000m, 0, "Premi asuransi"),
                (acc["6111-01"], rnd.Next(0, 3) * 2_500_000m + 500_000m, 0, "Perjalanan dinas"),
                (bca, 0, 0, "auto"),
            ], ct);
            await JournalAsync(db, companyId, branch.Id, $"JRN-LOAN-{month:yyyyMM}", OnDay(15), "Angsuran kredit modal kerja",
                [(acc["2106-01"], 25_000_000m, 0, "Angsuran pokok"), (acc["6201-01"], 6_400_000m, 0, "Bunga pinjaman"), (bca, 0, 31_400_000m, "Debet rekening")], ct);
            await JournalAsync(db, companyId, branch.Id, $"JRN-BANK-{month:yyyyMM}", eom, "Bunga & biaya administrasi bank",
                [(bca, 1_150_000m, 0, "Bunga jasa giro"), (acc["4301-01"], 0, 1_150_000m, "Pendapatan bunga"), (acc["6109-01"], 185_000m, 0, "Biaya admin"), (bca, 0, 185_000m, "Biaya admin")], ct);
            await JournalAsync(db, companyId, branch.Id, $"JRN-DEP-{month:yyyyMM}", eom, "Penyusutan aset tetap",
                [(acc["6108-01"], 13_541_667m, 0, "Penyusutan bulanan"), (acc["1202-01"], 0, 7_291_667m, "Peralatan (48 bln)"), (acc["1202-02"], 0, 6_250_000m, "Kendaraan (96 bln)")], ct);
            await JournalAsync(db, companyId, branch.Id, $"JRN-PETTY-{month:yyyyMM}", OnDay(2), "Isi ulang kas kecil",
                [(acc["1101-02"], 5_000_000m, 0, "Isi kas kecil"), (bca, 0, 5_000_000m, "Tarik tunai"), (acc["6107-01"], 4_200_000m, 0, "Pengeluaran kas kecil"), (acc["1101-02"], 0, 4_200_000m, "Kas kecil terpakai")], ct);

            // everything of the month is saved; a growing change tracker would slow every later save down
            db.ChangeTracker.Clear();
        }

        db.ConfigParameters.Add(new ConfigParameter { Key = $"{companyId:N}|demo.year", Value = $"{start:yyyy-MM}..{today:yyyy-MM}" });
        await db.SaveChangesAsync(ct);
    }

    // ------------------------------------------------------------------ helpers

    private static decimal Thousand(decimal v) => Math.Round(v / 1000m) * 1000m;
    private static DateTimeOffset At(DateOnly d, int hour) => new(d.ToDateTime(new TimeOnly(hour, 0)), TimeSpan.Zero);

    /// <summary>Posted manual journal; a line with account amount 0/0 and label "auto" takes the balancing credit.</summary>
    private static async Task JournalAsync(SakaDbContext db, Guid companyId, Guid branchId, string number, DateOnly date, string description,
        List<(Guid Account, decimal Debit, decimal Credit, string Label)> lines, CancellationToken ct)
    {
        if (date > DateOnly.FromDateTime(DateTime.UtcNow)) return;
        var debit = lines.Sum(l => l.Debit);
        var credit = lines.Sum(l => l.Credit);
        var j = new JournalEntry(companyId, branchId, number, date, number, null, description);
        foreach (var (a, d, c, label) in lines)
        {
            if (label == "auto") { if (debit - credit > 0) j.AddLine(a, 0, debit - credit, "Pembayaran bank"); continue; }
            if (d == 0 && c == 0) continue;
            j.AddLine(a, d, c, label);
        }
        j.Post();
        db.JournalEntries.Add(j);
        await db.SaveChangesAsync(ct);
    }

    private static async Task BackdatePickingAsync(SakaDbContext db, string number, Guid? journalId, DateOnly date, CancellationToken ct)
    {
        var when = new DateTimeOffset(date.ToDateTime(new TimeOnly(10, 0)), TimeSpan.Zero);
        foreach (var l in await db.StockLedgers.Where(l => l.ReferenceNo == number).ToListAsync(ct)) l.TransactionDate = when;
        if (journalId is { } jid && await db.JournalEntries.FirstOrDefaultAsync(j => j.Id == jid, ct) is { } j)
            db.Entry(j).Property(nameof(JournalEntry.PostingDate)).CurrentValue = date;
        await db.SaveChangesAsync(ct);
    }

    private static async Task<PurchaseOrder> PurchaseAsync(SakaDbContext db, Guid companyId, Guid branchId, Partner vendor, Warehouse wh, DateOnly date,
        List<(Item Item, decimal Qty, decimal Cost)> lines, Guid grni, CancellationToken ct)
    {
        var po = new PurchaseOrder
        {
            CompanyId = companyId, BranchId = branchId, WarehouseId = wh.Id, PartnerId = vendor.Id, OrderDate = date, Status = "CONFIRMED",
            CreatedAt = new DateTimeOffset(date.ToDateTime(new TimeOnly(9, 0)), TimeSpan.Zero),
            OrderNumber = await SequenceService.NextAsync(db, companyId, "purchase.order", date, n => db.PurchaseOrders.AnyAsync(o => o.CompanyId == companyId && o.OrderNumber == n, ct), ct)
        };
        po.Lines = lines.Select(l => new PurchaseOrderLine { PurchaseOrderId = po.Id, ItemId = l.Item.Id, Qty = l.Qty, UnitCost = l.Cost, Subtotal = l.Qty * l.Cost }).ToList();
        po.Subtotal = po.Lines.Sum(l => l.Subtotal);
        po.TaxAmount = Math.Round(po.Subtotal * 0.11m, 0);
        po.GrandTotal = po.Subtotal + po.TaxAmount;
        db.PurchaseOrders.Add(po);
        var gr = new GoodsReceipt
        {
            CompanyId = companyId, BranchId = branchId, WarehouseId = wh.Id, PurchaseOrderId = po.Id, PartnerId = vendor.Id, Origin = po.OrderNumber,
            ReceiptDate = date.AddDays(3),
            Number = await SequenceService.NextAsync(db, companyId, "stock.picking.in", date, n => db.GoodsReceipts.AnyAsync(r => r.CompanyId == companyId && r.Number == n, ct), ct)
        };
        gr.Items = lines.Select(l => new GoodsReceiptLine
        {
            GoodsReceiptId = gr.Id, ItemId = l.Item.Id, ItemName = l.Item.Name, Qty = l.Qty, UnitCost = l.Cost,
            InventoryAccountId = l.Item.InventoryAccountId, AccruedPayableAccountId = grni
        }).ToList();
        db.GoodsReceipts.Add(gr);
        await db.SaveChangesAsync(ct);
        return po;
    }

    private static async Task<SalesOrder> SaleAsync(SakaDbContext db, Guid companyId, Guid branchId, Partner customer, Warehouse wh, DateOnly date,
        List<(Item Item, decimal Qty)> lines, bool quotation, CancellationToken ct)
    {
        var so = new SalesOrder
        {
            CompanyId = companyId, BranchId = branchId, WarehouseId = wh.Id, PartnerId = customer.Id, OrderDate = date, Status = quotation ? "DRAFT" : "CONFIRMED",
            CreatedAt = new DateTimeOffset(date.ToDateTime(new TimeOnly(11, 0)), TimeSpan.Zero),
            OrderNumber = await SequenceService.NextAsync(db, companyId, "sale.order", date, n => db.SalesOrders.AnyAsync(o => o.CompanyId == companyId && o.OrderNumber == n, ct), ct)
        };
        so.Lines = lines.Select(l => new SalesOrderLine { SalesOrderId = so.Id, ItemId = l.Item.Id, Qty = l.Qty, UnitPrice = l.Item.SalesPrice, Subtotal = l.Qty * l.Item.SalesPrice }).ToList();
        so.Subtotal = so.Lines.Sum(l => l.Subtotal);
        so.TaxAmount = Math.Round(so.Subtotal * 0.11m, 0);
        so.GrandTotal = so.Subtotal + so.TaxAmount;
        db.SalesOrders.Add(so);
        var goods = lines.Where(l => l.Item.ItemType != "SERVICE").ToList();
        if (!quotation && goods.Count > 0)
        {
            var d = new DeliveryOrder
            {
                CompanyId = companyId, BranchId = branchId, WarehouseId = wh.Id, SalesOrderId = so.Id, PartnerId = customer.Id, Origin = so.OrderNumber,
                DeliveryDate = date.AddDays(2),
                Number = await SequenceService.NextAsync(db, companyId, "stock.picking.out", date, n => db.DeliveryOrders.AnyAsync(x => x.CompanyId == companyId && x.Number == n, ct), ct)
            };
            d.Items = goods.Select(l => new DeliveryOrderLine
            {
                DeliveryOrderId = d.Id, ItemId = l.Item.Id, ItemName = l.Item.Name, Qty = l.Qty, InventoryAccountId = l.Item.InventoryAccountId, CogsAccountId = l.Item.CogsAccountId
            }).ToList();
            db.DeliveryOrders.Add(d);
        }
        await db.SaveChangesAsync(ct);
        return so;
    }
}
