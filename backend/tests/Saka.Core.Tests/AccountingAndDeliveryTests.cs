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
}
