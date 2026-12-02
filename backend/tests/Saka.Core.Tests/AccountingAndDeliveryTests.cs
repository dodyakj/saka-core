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
}
