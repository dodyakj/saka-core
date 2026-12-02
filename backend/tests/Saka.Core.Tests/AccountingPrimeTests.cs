using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Saka.Core.Infrastructure.Persistence;
using Saka.Modules.Accounting.Domain;
using Saka.Modules.Accounting.Services;
using Xunit;

namespace Saka.Core.Tests;

public sealed class AccountingPrimeTests : IAsyncLifetime
{
    private SqliteConnection _conn = null!;
    private SakaDbContext _db = null!;
    private static readonly Guid Company = DatabaseSeeder.DefaultCompanyId;
    private static readonly DateOnly Today = DateOnly.FromDateTime(DateTime.UtcNow);

    public async Task InitializeAsync()
    {
        _conn = new SqliteConnection("DataSource=:memory:");
        _conn.Open();
        _db = new SakaDbContext(new DbContextOptionsBuilder<SakaDbContext>().UseSqlite(_conn).Options);
        _db.Database.EnsureCreated();
        Environment.SetEnvironmentVariable("SAKA_SUPERADMIN_PASSWORD", "Test-SuperAdmin-Pass!");
        await DatabaseSeeder.SeedAsync(_db);
        await AccountingPrimeModels.EnsureDefaultsAsync(_db, Company);
    }

    public async Task DisposeAsync()
    {
        await _db.DisposeAsync();
        await _conn.DisposeAsync();
    }

    private async Task<ChartOfAccount> Acc(string code) => await _db.ChartOfAccounts.FirstAsync(a => a.CompanyId == Company && a.Code == code);

    private async Task PostAsync(DateOnly date, params (string Code, decimal D, decimal C)[] lines)
    {
        var je = new JournalEntry(Company, Guid.Empty, $"MISC/{Guid.NewGuid():N}"[..20], date, "TEST");
        foreach (var (code, d, c) in lines) je.AddLine((await Acc(code)).Id, d, c, "test");
        je.Post();
        _db.JournalEntries.Add(je);
        await _db.SaveChangesAsync();
    }

    private static decimal Val(ReportResult r, string id, int col = 0) => (decimal)Find(r.Lines, id)!.Values[col]!;
    private static ReportLine? Find(IEnumerable<ReportLine> ls, string id)
    {
        foreach (var l in ls)
        {
            if (l.Id == id) return l;
            if (l.Children is { } c && Find(c, id) is { } hit) return hit;
        }
        return null;
    }

    [Fact]
    public async Task Reports_AreBalanced_AndAllCodesRun()
    {
        var jan = new DateOnly(Today.Year, 1, 2);
        await PostAsync(jan, ("1101-01", 5_000_000m, 0), ("3101-01", 0, 5_000_000m));
        await PostAsync(Today, ("1103-01", 2_220_000m, 0), ("4101-01", 0, 2_000_000m), ("2103-01", 0, 220_000m));
        await PostAsync(Today, ("5101-01", 700_000m, 0), ("1104-01", 0, 700_000m));
        var rep = new FinancialReports(_db);
        var yearStart = new DateOnly(Today.Year, 1, 1);

        var tb = (await rep.RunAsync("trial-balance", Company, yearStart, Today, false, default))!;
        var total = tb.Lines.Single(l => l.Id == "total");
        Assert.Equal((decimal)total.Values[1]!, (decimal)total.Values[2]!); // debit == credit

        var bs = (await rep.RunAsync("balance-sheet", Company, null, Today, false, default))!;
        Assert.Equal(Val(bs, "assets"), Val(bs, "liab_equity"));

        var pl = (await rep.RunAsync("profit-loss", Company, yearStart, Today, false, default))!;
        Assert.Equal(Val(bs, "cye"), Val(pl, "net"));
        Assert.True(Val(pl, "net") > 0);

        var cf = (await rep.RunAsync("cash-flow", Company, yearStart, Today, false, default))!;
        var cash = bs.Lines[0].Children![0].Children![0]; // current assets → bank and cash
        Assert.Equal(V(cash), Val(cf, "closing"));

        foreach (var code in FinancialReports.Titles.Keys)
            Assert.NotNull(await rep.RunAsync(code, Company, yearStart, Today, true, default));
        Assert.Null(await rep.RunAsync("nope", Company, null, Today, false, default));
    }

    private static decimal V(ReportLine l) => (decimal)l.Values[0]!;

    [Fact]
    public async Task LockDates_BlockPostingInLockedPeriod_ButNotToday()
    {
        _db.ConfigParameters.Add(new ConfigParameter { Key = LockDates.Param(Company, "fiscalyear_lock_date"), Value = Today.AddDays(-1).ToString("yyyy-MM-dd") });
        await _db.SaveChangesAsync();

        var ex = await Assert.ThrowsAsync<InvalidOperationException>(() => PostAsync(Today.AddDays(-2), ("1101-01", 10m, 0), ("3101-01", 0, 10m)));
        Assert.Contains("terkunci", ex.Message);
        _db.ChangeTracker.Clear();
        await PostAsync(Today, ("1101-01", 10m, 0), ("3101-01", 0, 10m));

        // posting an old draft invoice is refused, paying an already posted one is not
        var inv = await _db.Invoices.FirstAsync(i => i.CompanyId == Company && i.Status == "POSTED");
        inv.InvoiceDate = Today.AddDays(-30);
        _db.Entry(inv).Property(nameof(Invoice.InvoiceDate)).IsModified = false; // date unchanged from the lock's point of view
        inv.Status = "PAID";
        await _db.SaveChangesAsync();
        inv.Status = "CANCELLED";
        await Assert.ThrowsAsync<InvalidOperationException>(() => _db.SaveChangesAsync());
    }

    [Fact]
    public async Task Asset_ConfirmAndDepreciate_PostsBalancedEntriesUpToToday()
    {
        var accum = new ChartOfAccount { CompanyId = Company, Code = "1202-01", Name = "Akumulasi Penyusutan", AccountType = "ASSET" };
        _db.ChartOfAccounts.Add(accum);
        var asset = new AccountAsset
        {
            CompanyId = Company, Name = "Laptop", OriginalValue = 12_000_000m, MethodNumber = 12, MethodPeriod = "1",
            AcquisitionDate = Today.AddMonths(-3), AccountDepreciationId = accum.Id, AccountExpenseId = (await Acc("5101-01")).Id
        };
        _db.Set<AccountAsset>().Add(asset);
        await _db.SaveChangesAsync();

        await AssetService.ConfirmAsync(_db, Company, asset.Id, default);
        var msg = await AssetService.DepreciateAsync(_db, Company, Guid.Empty, Guid.Empty, asset.Id, default);
        Assert.Contains("diposting", msg);
        var board = FinancialReports.Board(asset);
        Assert.Equal(12, board.Count);
        Assert.Equal(12_000_000m, board.Sum(b => b.Amount));
        var due = board.Count(b => b.Date <= Today);
        Assert.Equal(due, asset.PostedCount);
        Assert.Equal(due * 1_000_000m, -await _db.JournalLines.Where(l => l.AccountId == accum.Id).SumAsync(l => l.Debit - l.Credit));
        Assert.Equal("Tidak ada penyusutan yang jatuh tempo.", await AssetService.DepreciateAsync(_db, Company, Guid.Empty, Guid.Empty, asset.Id, default));
    }
}
