using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Saka.Core.Infrastructure.Persistence;
using Saka.Modules.Accounting.Domain;
using Saka.Modules.Accounting.Services;
using Xunit;

namespace Saka.Core.Tests;

public sealed class ManufacturingTests : IAsyncLifetime
{
    private SqliteConnection _conn = null!;
    private SakaDbContext _db = null!;
    private static readonly Guid Company = DatabaseSeeder.DefaultCompanyId;
    private Guid _wh, _inv;
    private Item _pc = null!, _ssd = null!, _ram = null!, _screws = null!;
    private Workcenter _assembly = null!;
    private Bom _bom = null!;

    public async Task InitializeAsync()
    {
        _conn = new SqliteConnection("DataSource=:memory:");
        _conn.Open();
        _db = new SakaDbContext(new DbContextOptionsBuilder<SakaDbContext>().UseSqlite(_conn).Options);
        _db.Database.EnsureCreated();
        Environment.SetEnvironmentVariable("SAKA_SUPERADMIN_PASSWORD", "Test-SuperAdmin-Pass!");
        await DatabaseSeeder.SeedAsync(_db);
        await ManufacturingModels.EnsureDefaultsAsync(_db, Company);
        _wh = await _db.Warehouses.Where(w => w.CompanyId == Company).OrderBy(w => w.Code).Select(w => w.Id).FirstAsync();
        _inv = await _db.ChartOfAccounts.Where(a => a.CompanyId == Company && a.Code == "1104-01").Select(a => a.Id).FirstAsync();

        Item New(string sku, string name, string type = "STORABLE", decimal cost = 0) =>
            new() { CompanyId = Company, Sku = sku, Name = name, ItemType = type, StandardCost = cost, InventoryAccountId = _inv };
        _pc = New("MRP-PC", "PC Rakitan");
        _ssd = New("MRP-SSD", "SSD 1TB");
        _ram = New("MRP-RAM", "RAM 16GB");
        _screws = New("MRP-SCR", "Baut (consumable)", "CONSUMABLE", 1_000m);
        _db.Items.AddRange(_pc, _ssd, _ram, _screws);
        _assembly = new Workcenter { CompanyId = Company, Name = "Perakitan", Code = "ASM", CostsHour = 120_000m, TimeStart = 10m, TimeStop = 5m };
        _db.Set<Workcenter>().Add(_assembly);
        _bom = new Bom { CompanyId = Company, ProductId = _pc.Id, ProductQty = 1m };
        _bom.Lines.Add(new BomLine { CompanyId = Company, ProductId = _ssd.Id, ProductQty = 1m });
        _bom.Lines.Add(new BomLine { CompanyId = Company, ProductId = _ram.Id, ProductQty = 2m });
        _bom.Lines.Add(new BomLine { CompanyId = Company, ProductId = _screws.Id, ProductQty = 4m });
        _bom.Operations.Add(new BomOperation { CompanyId = Company, Name = "Rakit", WorkcenterId = _assembly.Id, TimeCycleManual = 30m, Sequence = 1 });
        _bom.Operations.Add(new BomOperation { CompanyId = Company, Name = "Uji", WorkcenterId = _assembly.Id, TimeCycleManual = 15m, Sequence = 2 });
        _db.Set<Bom>().Add(_bom);
        await _db.SaveChangesAsync();
    }

    public async Task DisposeAsync()
    {
        await _db.DisposeAsync();
        await _conn.DisposeAsync();
    }

    private async Task StockAsync(Item item, decimal qty, decimal cost)
    {
        var sb = new StockBalance(Company, _wh, item.Id, 0m, cost);
        sb.ReceiveStock(qty, cost);
        _db.StockBalances.Add(sb);
        await _db.SaveChangesAsync();
    }

    private async Task<Production> NewMoAsync(decimal qty)
    {
        var mo = new Production { CompanyId = Company, ProductId = _pc.Id, ProductQty = qty, WarehouseId = _wh };
        _db.Set<Production>().Add(mo);
        await _db.SaveChangesAsync();
        return mo;
    }

    private decimal Qty(Item i) => _db.StockBalances.Where(s => s.ItemId == i.Id && s.WarehouseId == _wh).Select(s => s.QtyOnHand).FirstOrDefault();

    [Fact]
    public async Task ManufacturingOrder_ConsumesComponents_AndValuesFinishedGoods()
    {
        Assert.Equal("PC Rakitan", _bom.Name);
        var mo = await NewMoAsync(2m);
        var msg = await ManufacturingService.ConfirmAsync(_db, Company, mo.Id, default);
        Assert.StartsWith("MO/", mo.Name);
        Assert.Contains("Komponen kurang", msg);
        Assert.Equal("WAITING", mo.ReservationState);
        Assert.Equal(3, mo.Components.Count);
        Assert.Equal(4m, mo.Components.Single(c => c.ProductId == _ram.Id).QtyDemand);
        var wos = mo.Workorders.OrderBy(w => w.Sequence).ToList();
        Assert.Equal(new[] { "READY", "PENDING" }, wos.Select(w => w.State));
        Assert.Equal(10m + 5m + 2 * 30m, wos[0].DurationExpected); // setup + cleanup + 2 cycles
        Assert.Equal(wos[0].DatePlannedFinished, wos[1].DatePlannedStart);

        await StockAsync(_ssd, 5m, 1_000_000m);
        await StockAsync(_ram, 10m, 500_000m);
        Assert.Contains("tersedia", await ManufacturingService.CheckAvailabilityAsync(_db, Company, mo.Id, default));
        Assert.Equal("ASSIGNED", mo.ReservationState);

        await ManufacturingService.StartWorkorderAsync(_db, Company, Guid.Empty, wos[0].Id, default);
        Assert.Equal("PROGRESS", mo.State);
        await Assert.ThrowsAsync<InvalidOperationException>(() => ManufacturingService.StartWorkorderAsync(_db, Company, Guid.Empty, wos[0].Id, default));
        await ManufacturingService.FinishWorkorderAsync(_db, Company, Guid.Empty, wos[0].Id, default);
        Assert.Equal("READY", wos[1].State);
        await ManufacturingService.FinishWorkorderAsync(_db, Company, Guid.Empty, wos[1].Id, default);
        Assert.Equal("TO_CLOSE", mo.State);

        await ManufacturingService.MarkDoneAsync(_db, Company, Guid.Empty, mo.Id, default);
        Assert.Equal("DONE", mo.State);
        Assert.Equal(3m, Qty(_ssd));
        Assert.Equal(6m, Qty(_ram));
        Assert.Equal(2m, Qty(_pc));

        // operation time: started WO had ~0 minutes tracked → at least the expected duration of WO 2 is costed
        Assert.True(mo.OperationCost >= Math.Round(wos[1].DurationExpected / 60m * 120_000m, 2));
        var components = 2 * 1_000_000m + 4 * 500_000m + 8 * 1_000m;
        Assert.Equal(components, mo.ComponentCost);
        var total = mo.ComponentCost + mo.OperationCost;
        var pcCost = _db.StockBalances.Single(s => s.ItemId == _pc.Id).AverageCost;
        Assert.Equal(Math.Round(total / 2m, 4), pcCost);

        var je = await _db.JournalEntries.Include(j => j.Lines).SingleAsync(j => j.Id == mo.JournalEntryId);
        Assert.Equal(JournalStatus.Posted, je.Status);
        Assert.Equal(je.TotalDebit, je.TotalCredit);
        Assert.Equal(total, je.TotalDebit);
        var overhead = await _db.ChartOfAccounts.SingleAsync(a => a.CompanyId == Company && a.Code == MrpSettings.DefaultOverheadAccount);
        Assert.Equal(mo.OperationCost + 8_000m, je.Lines.Where(l => l.AccountId == overhead.Id).Sum(l => l.Credit));

        // inventory account moves by exactly the stock value created (components out, finished goods in at total cost)
        var invNet = je.Lines.Where(l => l.AccountId == _inv).Sum(l => l.Debit - l.Credit);
        Assert.Equal(total - (components - 8_000m), invNet);
        await Assert.ThrowsAsync<InvalidOperationException>(() => ManufacturingService.MarkDoneAsync(_db, Company, Guid.Empty, mo.Id, default));
    }

    [Fact]
    public async Task MarkDone_WithoutStock_FailsAndChangesNothing()
    {
        var mo = await NewMoAsync(1m);
        await ManufacturingService.ConfirmAsync(_db, Company, mo.Id, default);
        var ex = await Assert.ThrowsAsync<InvalidOperationException>(() => ManufacturingService.MarkDoneAsync(_db, Company, Guid.Empty, mo.Id, default));
        Assert.Contains("tidak cukup", ex.Message);
        _db.ChangeTracker.Clear();
        Assert.Equal("CONFIRMED", (await _db.Set<Production>().SingleAsync(p => p.Id == mo.Id)).State);
        Assert.False(await _db.JournalEntries.AnyAsync(j => j.ReferenceDoc == mo.Name));
    }

    [Fact]
    public async Task Unbuild_ReturnsComponents_AndKeepsInventoryValue()
    {
        await StockAsync(_ssd, 1m, 1_000_000m);
        await StockAsync(_ram, 2m, 500_000m);
        var mo = await NewMoAsync(1m);
        await ManufacturingService.MarkDoneAsync(_db, Company, Guid.Empty, mo.Id, default); // confirms first
        decimal Value() => _db.StockBalances.Where(s => s.CompanyId == Company).AsEnumerable().Sum(s => s.QtyOnHand * s.AverageCost);
        var before = Value();

        var ub = new Unbuild { CompanyId = Company, ProductId = _pc.Id, ProductionId = mo.Id, ProductQty = 1m };
        _db.Set<Unbuild>().Add(ub);
        await _db.SaveChangesAsync();
        await ManufacturingService.UnbuildAsync(_db, Company, Guid.Empty, ub.Id, default);

        Assert.Equal("DONE", ub.State);
        Assert.StartsWith("UB/", ub.Name);
        Assert.Equal(0m, Qty(_pc));
        Assert.Equal(1m, Qty(_ssd));
        Assert.Equal(2m, Qty(_ram));
        Assert.Equal(Math.Round(before, 0), Math.Round(Value(), 0));
        var je = await _db.JournalEntries.SingleAsync(j => j.Id == ub.JournalEntryId);
        Assert.Equal(je.TotalDebit, je.TotalCredit);
    }

    [Fact]
    public async Task Mps_SuggestsReplenishment_AndReplenishCreatesOrders()
    {
        await StockAsync(_pc, 3m, 2_000_000m);
        var s = new ProductionSchedule { CompanyId = Company, ProductId = _pc.Id, WarehouseId = _wh, ForecastTargetQty = 2m };
        _db.Set<ProductionSchedule>().Add(s);
        await _db.SaveChangesAsync();
        var week2 = ManufacturingService.WeekStart(DateOnly.FromDateTime(DateTime.UtcNow)).AddDays(7);
        await ManufacturingService.SetForecastAsync(_db, Company, s.Id, week2.AddDays(2), 10m, default);

        var (periods, rows) = await ManufacturingService.MpsAsync(_db, Company, default);
        Assert.Equal(12, periods.Count);
        var cells = rows.Single().Cells;
        Assert.Equal(0m, cells[0].Suggested);           // 3 on hand ≥ 2 safety
        Assert.Equal(10m, cells[1].Forecast);
        Assert.Equal(9m, cells[1].Suggested);           // 3 − 10 → −7, back to 2 safety
        Assert.Equal(2m, cells[1].Projected);

        Assert.Contains("1 MO", await ManufacturingService.ReplenishAsync(_db, Company, s.Id, default));
        var mo = await _db.Set<Production>().SingleAsync(p => p.Origin == "MPS");
        Assert.Equal(9m, mo.ProductQty);
        Assert.Equal("CONFIRMED", mo.State);
        (_, rows) = await ManufacturingService.MpsAsync(_db, Company, default);
        Assert.All(rows.Single().Cells, c => Assert.Equal(0m, c.Suggested));
        Assert.Equal(9m, rows.Single().Cells[1].Incoming);
    }

    [Fact]
    public async Task KitComponents_AreExploded_AndBomPriceIsComputed()
    {
        var kit = new Item { CompanyId = Company, Sku = "MRP-KIT", Name = "Kit Memori", InventoryAccountId = _inv };
        _db.Items.Add(kit);
        var kitBom = new Bom { CompanyId = Company, ProductId = kit.Id, BomType = "PHANTOM", ProductQty = 1m };
        kitBom.Lines.Add(new BomLine { CompanyId = Company, ProductId = _ram.Id, ProductQty = 2m });
        _db.Set<Bom>().Add(kitBom);
        _bom.Lines.Single(l => l.ProductId == _ram.Id).ProductId = kit.Id; // PC = SSD + 2 memory kits (= 4 RAM) + screws
        _ssd.StandardCost = 1_000_000m;
        _ram.StandardCost = 500_000m;
        await _db.SaveChangesAsync();

        var mo = await NewMoAsync(1m);
        await ManufacturingService.ConfirmAsync(_db, Company, mo.Id, default);
        Assert.Equal(4m, mo.Components.Single(c => c.ProductId == _ram.Id).QtyDemand); // bom line qty 2 kits × 2 RAM
        Assert.DoesNotContain(mo.Components, c => c.ProductId == kit.Id);

        await ManufacturingService.ComputeBomPriceAsync(_db, Company, _bom.Id, default);
        var ops = (10m + 5m + 30m) / 60m * 120_000m + (10m + 5m + 15m) / 60m * 120_000m;
        Assert.Equal(1_000_000m + 4 * 500_000m + 4 * 1_000m + ops, _pc.StandardCost);
    }
}
