using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Saka.Core.Infrastructure.Persistence;
using Saka.Modules.Accounting.Domain;
using Saka.Modules.Accounting.Services;
using Xunit;

namespace Saka.Core.Tests;

public sealed class AccountingAndDeliveryTests
{
    private static SakaDbContext CreateSqliteDb(out SqliteConnection conn)
    {
        conn = new SqliteConnection("DataSource=:memory:");
        conn.Open();
        var options = new DbContextOptionsBuilder<SakaDbContext>().UseSqlite(conn).Options;
        var db = new SakaDbContext(options);
        db.Database.EnsureCreated();
        return db;
    }

    [Fact]
    public void JournalEntry_ThrowsWhenUnbalanced()
    {
        var j = new JournalEntry(Guid.CreateVersion7(), Guid.CreateVersion7(), "JRN-001", new DateOnly(2026, 12, 1), "REF-1");
        j.AddLine(Guid.CreateVersion7(), 1000m, 0m, "Debit");
        j.AddLine(Guid.CreateVersion7(), 0m, 900m, "Credit");

        var ex = Assert.Throws<InvalidOperationException>(() => j.Post());
        Assert.Contains("tidak seimbang", ex.Message);
    }

    [Fact]
    public async Task DeliveryPostingService_DeductsStock_WritesLedger_AndPostsBalancedCogsJournal()
    {
        using var db = CreateSqliteDb(out var conn);
        await using var _ = conn;

        await DatabaseSeeder.SeedAsync(db);
        var doEntity = await db.DeliveryOrders.Include(d => d.Items).FirstAsync();
        var svc = new DeliveryPostingService(db);

        var journal = await svc.PostDeliveryOrderAsync(DatabaseSeeder.DefaultCompanyId, doEntity.Id, Guid.CreateVersion7());

        Assert.Equal(JournalStatus.Posted, journal.Status);
        Assert.Equal(journal.TotalDebit, journal.TotalCredit);
        Assert.Equal(5m * 11_500_000m + 5m * 3_200_000m, journal.TotalDebit);

        var laptopStock = await db.StockBalances.FirstAsync(s => s.ItemId == Guid.Parse("01930000-0000-7000-8000-000000000401"));
        Assert.Equal(20m, laptopStock.QtyOnHand);
        Assert.Equal(2, laptopStock.RowVersion);

        var ledgerOut = await db.StockLedgers.FirstOrDefaultAsync(l => l.ReferenceType == "DELIVERY_ORDER" && l.ItemId == laptopStock.ItemId);
        Assert.NotNull(ledgerOut);
        Assert.Equal(5m, ledgerOut!.QtyOut);
        Assert.Equal(20m, ledgerOut.BalanceQty);
    }

    [Fact]
    public async Task ReceiptPostingService_IncreasesStock_AndRecalculatesAverageCost()
    {
        using var db = CreateSqliteDb(out var conn);
        await using var _ = conn;

        await DatabaseSeeder.SeedAsync(db);
        var receipt = await db.GoodsReceipts.Include(r => r.Items).FirstAsync();
        receipt.Items[0].UnitCost = 2_000_000m; // Existing: 18 @ 1.8M; Incoming: 20 @ 2.0M
        await db.SaveChangesAsync();

        var svc = new ReceiptPostingService(db);
        var journal = await svc.PostGoodsReceiptAsync(DatabaseSeeder.DefaultCompanyId, receipt.Id, Guid.CreateVersion7());

        Assert.Equal(JournalStatus.Posted, journal.Status);
        Assert.Equal(40_000_000m, journal.TotalDebit);

        var routerStock = await db.StockBalances.FirstAsync(s => s.ItemId == Guid.Parse("01930000-0000-7000-8000-000000000403"));
        Assert.Equal(38m, routerStock.QtyOnHand);
        decimal expectedAvg = Math.Round((18m * 1_800_000m + 20m * 2_000_000m) / 38m, 4);
        Assert.Equal(expectedAvg, routerStock.AverageCost);
    }

    [Fact]
    public async Task Transfers_PartialValidate_Backorder_Return_AndInternalTransfer()
    {
        using var db = CreateSqliteDb(out var conn);
        await using var _ = conn;
        await DatabaseSeeder.SeedAsync(db);
        var company = DatabaseSeeder.DefaultCompanyId;
        var user = Guid.CreateVersion7();
        var svc = new TransferService(db, new DeliveryPostingService(db), new ReceiptPostingService(db));
        var laptop = Guid.Parse("01930000-0000-7000-8000-000000000401");

        var delivery = await db.DeliveryOrders.Include(d => d.Items).FirstAsync();
        var so = await db.SalesOrders.FirstAsync(o => o.Id == delivery.SalesOrderId);
        var laptopLine = delivery.Items.Single(l => l.ItemId == laptop);
        await svc.SetQuantitiesAsync(company, TransferKind.Out, delivery.Id, [new TransferQty(laptopLine.Id, 3m)], default);

        // partial without a decision → asks about the backorder
        await Assert.ThrowsAsync<BackorderDecisionRequired>(() => svc.ValidateAsync(company, TransferKind.Out, delivery.Id, null, user, default));

        var backorderId = await svc.ValidateAsync(company, TransferKind.Out, delivery.Id, true, user, default);
        Assert.NotNull(backorderId);
        var bo = await db.DeliveryOrders.Include(d => d.Items).FirstAsync(d => d.Id == backorderId);
        Assert.Equal(delivery.Id, bo.BackorderOfId);
        Assert.Equal(2m, bo.Items.Single(l => l.ItemId == laptop).Qty);
        Assert.Equal(delivery.Items.Count, bo.Items.Count); // the untouched line moved to the backorder in full
        Assert.Equal(22m, (await db.StockBalances.FirstAsync(s => s.ItemId == laptop && s.WarehouseId == delivery.WarehouseId)).QtyOnHand);
        await db.Entry(so).ReloadAsync();
        Assert.NotEqual("DELIVERED", so.Status); // backorder still open

        await svc.ValidateAsync(company, TransferKind.Out, bo.Id, null, user, default);
        await db.Entry(so).ReloadAsync();
        Assert.Equal("DELIVERED", so.Status);
        Assert.Equal(20m, (await db.StockBalances.FirstAsync(s => s.ItemId == laptop && s.WarehouseId == delivery.WarehouseId)).QtyOnHand);

        // return 1 laptop of the first delivery → receipt back into stock, credit HPP
        var (kind, retId) = await svc.CreateReturnAsync(company, TransferKind.Out, delivery.Id, [new ReturnLine(laptop, 1m)], default);
        Assert.Equal(TransferKind.In, kind);
        await Assert.ThrowsAsync<InvalidOperationException>(() => svc.CreateReturnAsync(company, TransferKind.Out, delivery.Id, [new ReturnLine(laptop, 3m)], default));
        await svc.ValidateAsync(company, TransferKind.In, retId, null, user, default);
        Assert.Equal(21m, (await db.StockBalances.FirstAsync(s => s.ItemId == laptop && s.WarehouseId == delivery.WarehouseId)).QtyOnHand);
        var ret = await db.GoodsReceipts.FirstAsync(r => r.Id == retId);
        var retJournal = await db.JournalEntries.Include(j => j.Lines).FirstAsync(j => j.Id == ret.JournalEntryId);
        Assert.Contains(retJournal.Lines, l => l.AccountId == laptopLine.CogsAccountId && l.Credit > 0);

        // internal transfer to a second warehouse at average cost, no journal
        var wh1 = await db.Warehouses.FirstAsync(w => w.Id == delivery.WarehouseId);
        var wh2 = new Warehouse { CompanyId = company, BranchId = wh1.BranchId, Code = "WH2", Name = "Gudang 2" };
        db.Warehouses.Add(wh2);
        var t = new InternalTransfer { CompanyId = company, SourceWarehouseId = wh1.Id, DestWarehouseId = wh2.Id, Number = "INT/TEST/0001", ScheduledDate = new DateOnly(2026, 12, 1) };
        t.Items.Add(new InternalTransferLine { InternalTransferId = t.Id, ItemId = laptop, ItemName = "Laptop", Qty = 4m });
        db.InternalTransfers.Add(t);
        await db.SaveChangesAsync();
        var journals = await db.JournalEntries.CountAsync();
        await svc.ValidateAsync(company, TransferKind.Internal, t.Id, null, user, default);
        Assert.Equal(17m, (await db.StockBalances.FirstAsync(s => s.ItemId == laptop && s.WarehouseId == wh1.Id)).QtyOnHand);
        Assert.Equal(4m, (await db.StockBalances.FirstAsync(s => s.ItemId == laptop && s.WarehouseId == wh2.Id)).QtyOnHand);
        Assert.Equal(journals, await db.JournalEntries.CountAsync());
        Assert.Equal(2, await db.StockLedgers.CountAsync(l => l.ReferenceNo == "INT/TEST/0001"));
    }

    [Fact]
    public async Task Invoicing_DeliveredPolicy_PartialPayment_CreditNote_AndBillClearsReceivedNotBilled()
    {
        using var db = CreateSqliteDb(out var conn);
        await using var _ = conn;
        await DatabaseSeeder.SeedAsync(db);
        var company = DatabaseSeeder.DefaultCompanyId;
        var user = Guid.CreateVersion7();
        var inv = new InvoicingService(db);
        var transfers = new TransferService(db, new DeliveryPostingService(db), new ReceiptPostingService(db));

        var delivery = await db.DeliveryOrders.Include(d => d.Items).FirstAsync();
        var so = await db.SalesOrders.Include(o => o.Lines).FirstAsync(o => o.Id == delivery.SalesOrderId);
        foreach (var it in await db.Items.ToListAsync()) it.InvoicePolicy = "delivery";
        await db.SaveChangesAsync();

        // nothing delivered yet → nothing to invoice
        Assert.Equal("no", (await inv.SaleStatusAsync(company, [so.Id], default))[so.Id].Status);
        await Assert.ThrowsAsync<InvalidOperationException>(() => inv.CreateFromSaleAsync(company, Guid.Empty, so.Id, default));

        // deliver 3 of the first line, everything else goes to a backorder
        var first = delivery.Items[0];
        await transfers.SetQuantitiesAsync(company, TransferKind.Out, delivery.Id, [new TransferQty(first.Id, 3m)], default);
        await transfers.ValidateAsync(company, TransferKind.Out, delivery.Id, true, user, default);
        var st = (await inv.SaleStatusAsync(company, [so.Id], default))[so.Id];
        Assert.Equal("to_invoice", st.Status);
        Assert.Equal(3m, st.Lines.Single(l => l.ItemId == first.ItemId).ToInvoice);

        var invoice = await inv.CreateFromSaleAsync(company, Guid.Empty, so.Id, default);
        Assert.Equal("OUT_INVOICE", invoice.InvoiceType);
        Assert.Equal("DRAFT", invoice.Status);
        var price = so.Lines.Single(l => l.ItemId == first.ItemId).UnitPrice;
        Assert.Equal(3m * price, invoice.Subtotal);
        Assert.Equal("invoiced", (await inv.SaleStatusAsync(company, [so.Id], default))[so.Id].Status);

        var journal = await inv.PostAsync(company, invoice.Id, user, default);
        Assert.Equal(journal.TotalDebit, journal.TotalCredit);
        Assert.Equal(invoice.GrandTotal, invoice.AmountResidual);

        // partial payment, then the rest
        await inv.RegisterPaymentAsync(company, invoice.Id, 1_000_000m, null, null, null, user, default);
        Assert.Equal("partial", invoice.PaymentState);
        Assert.Equal(invoice.GrandTotal - 1_000_000m, invoice.AmountResidual);
        await Assert.ThrowsAsync<InvalidOperationException>(() => inv.RegisterPaymentAsync(company, invoice.Id, invoice.AmountResidual + 1, null, null, null, user, default));
        await Assert.ThrowsAsync<InvalidOperationException>(() => inv.ResetToDraftAsync(company, invoice.Id, user, default));

        // customer returns 1 → one unit to refund → Create Invoice makes a credit note
        var (_, retId) = await transfers.CreateReturnAsync(company, TransferKind.Out, delivery.Id, [new ReturnLine(first.ItemId, 1m)], default);
        await transfers.ValidateAsync(company, TransferKind.In, retId, null, user, default);
        var refund = await inv.CreateFromSaleAsync(company, Guid.Empty, so.Id, default);
        Assert.Equal("OUT_REFUND", refund.InvoiceType);
        Assert.Equal(price, refund.Subtotal);
        var rj = await inv.PostAsync(company, refund.Id, user, default);
        Assert.Equal(rj.TotalDebit, rj.TotalCredit);
        Assert.Equal("invoiced", (await inv.SaleStatusAsync(company, [so.Id], default))[so.Id].Status);

        // full credit note of a posted, unpaid invoice offsets it completely
        var inv2 = new Invoice
        {
            CompanyId = company, BranchId = so.BranchId, PartnerId = so.PartnerId, InvoiceType = "OUT_INVOICE", InvoiceNumber = "INV/TEST/0001",
            InvoiceDate = new DateOnly(2026, 12, 1), DueDate = new DateOnly(2026, 12, 31), Status = "DRAFT", Subtotal = 100m, TaxAmount = 11m, GrandTotal = 111m
        };
        db.Invoices.Add(inv2);
        await db.SaveChangesAsync();
        await inv.PostAsync(company, inv2.Id, user, default);
        var cn = await inv.ReverseAsync(company, inv2.Id, "salah harga", null, post: true, user, default);
        Assert.Equal("PAID", cn.Status);
        Assert.Equal(0m, inv2.AmountResidual);
        Assert.Equal("reversed", inv2.PaymentState);
        // the invoice can only be reset once its credit note is reset
        await Assert.ThrowsAsync<InvalidOperationException>(() => inv.ResetToDraftAsync(company, inv2.Id, user, default));
        await inv.ResetToDraftAsync(company, cn.Id, user, default);
        Assert.Equal(111m, inv2.AmountResidual);

        // purchase: receipt credits "received not billed", the bill clears it
        var receipt = await db.GoodsReceipts.Include(r => r.Items).FirstAsync();
        await transfers.ValidateAsync(company, TransferKind.In, receipt.Id, null, user, default);
        var grni = await db.ChartOfAccounts.FirstAsync(a => a.Code == "2102-01");
        decimal Balance(Guid acc) => db.JournalEntries.Include(j => j.Lines).AsEnumerable().Where(j => j.Status == JournalStatus.Posted)
            .SelectMany(j => j.Lines).Where(l => l.AccountId == acc).Sum(l => l.Debit - l.Credit);
        Assert.True(Balance(grni.Id) < 0);
        var bill = await inv.CreateFromPurchaseAsync(company, Guid.Empty, receipt.PurchaseOrderId, default);
        await inv.PostAsync(company, bill.Id, user, default);
        Assert.Equal(0m, Balance(grni.Id));
    }

    [Fact]
    public async Task InvoiceBackfill_PostsMissingReceivableJournal_Once()
    {
        using var db = CreateSqliteDb(out var conn);
        await using var _ = conn;
        await DatabaseSeeder.SeedAsync(db);
        var company = DatabaseSeeder.DefaultCompanyId;
        // demo INV/2026/11/0099 is PAID without a journal
        var inv = await db.Invoices.FirstAsync(i => i.InvoiceNumber == "INV/2026/11/0099");
        Assert.Null(inv.JournalEntryId);

        await InvoiceBackfill.RunAsync(db, company);
        await db.Entry(inv).ReloadAsync();
        Assert.NotNull(inv.JournalEntryId);
        var j = await db.JournalEntries.Include(x => x.Lines).FirstAsync(x => x.Id == inv.JournalEntryId);
        Assert.Equal(JournalStatus.Posted, j.Status);
        Assert.Equal(inv.GrandTotal, j.TotalDebit);
        Assert.Equal(j.TotalDebit, j.TotalCredit);

        // it is Paid, so its settlement is booked too: receivable for this invoice nets to zero
        var arId = (await db.ChartOfAccounts.FirstAsync(a => a.Code == "1103-01")).Id;
        var arNet = db.JournalEntries.Include(x => x.Lines).AsEnumerable()
            .Where(x => x.ReferenceDoc == inv.InvoiceNumber && x.Status == JournalStatus.Posted)
            .SelectMany(x => x.Lines).Where(l => l.AccountId == arId).Sum(l => l.Debit - l.Credit);
        Assert.Equal(0m, arNet);
        Assert.Single(await db.Payments.Where(p => p.InvoiceId == inv.Id).ToListAsync());

        var count = await db.JournalEntries.CountAsync();
        await InvoiceBackfill.RunAsync(db, company);
        Assert.Equal(count, await db.JournalEntries.CountAsync());

        // a database repaired by an earlier version (receivable journal present, settlement missing) is completed too
        var pay = await db.Payments.SingleAsync(p => p.InvoiceId == inv.Id);
        db.JournalEntries.Remove(await db.JournalEntries.FirstAsync(x => x.Id == pay.JournalEntryId));
        db.Payments.Remove(pay);
        await db.SaveChangesAsync();
        await InvoiceBackfill.RunAsync(db, company);
        Assert.Single(await db.Payments.Where(p => p.InvoiceId == inv.Id).ToListAsync());
    }

    [Fact]
    public async Task DemoYear_BooksBalance_StockMatchesLedger_AndReceivablesMatchInvoices()
    {
        using var db = CreateSqliteDb(out var conn);
        await using var _ = conn;
        await DatabaseSeeder.SeedAsync(db);
        var company = DatabaseSeeder.DefaultCompanyId;
        await DemoYearGenerator.GenerateAsync(db, company);
        await DemoYearGenerator.GenerateAsync(db, company); // idempotent

        Assert.True(await db.ChartOfAccounts.CountAsync(a => a.CompanyId == company) >= 40);
        Assert.Equal(4, await db.Warehouses.CountAsync(w => w.CompanyId == company));
        Assert.True(await db.SalesOrders.CountAsync() > 50);
        Assert.True(await db.Payments.CountAsync() > 30);
        Assert.True(await db.InternalTransfers.CountAsync(t => t.Status == "POSTED") > 10);
        Assert.True(await db.Invoices.AnyAsync(i => i.InvoiceType == "OUT_REFUND" && i.Status != "DRAFT"));
        var months = (await db.JournalEntries.Select(j => j.PostingDate).ToListAsync()).Select(d => d.ToString("yyyy-MM")).Distinct().Count();
        Assert.True(months >= 12);

        var posted = db.JournalEntries.Include(j => j.Lines).AsEnumerable().Where(j => j.Status == JournalStatus.Posted).SelectMany(j => j.Lines).ToList();
        Assert.Equal(posted.Sum(l => l.Debit), posted.Sum(l => l.Credit));

        var accounts = await db.ChartOfAccounts.Where(a => a.CompanyId == company).ToDictionaryAsync(a => a.Id, a => a.Code);
        decimal Bal(string code) => posted.Where(l => accounts.GetValueOrDefault(l.AccountId) == code).Sum(l => l.Debit - l.Credit);

        // inventory account = stock valuation (all warehouses)
        var stockValue = db.StockBalances.AsEnumerable().Where(s => s.CompanyId == company).Sum(s => s.QtyOnHand * s.AverageCost);
        Assert.InRange(Bal("1104-01") - stockValue, -5_000m, 5_000m);
        // no negative stock anywhere
        Assert.DoesNotContain(db.StockBalances.AsEnumerable(), s => s.QtyOnHand < 0);
        // receivables account = open customer invoices − open credit notes (the seeded demo invoice included)
        var open = db.Invoices.AsEnumerable().Where(i => i.CompanyId == company && i.Status == "POSTED" && i.InvoiceType.StartsWith("OUT"))
            .Sum(i => i.InvoiceType == "OUT_REFUND" ? -i.AmountResidual : i.AmountResidual);
        Assert.InRange(Bal("1103-01") - open, -1m, 1m);
    }
}
