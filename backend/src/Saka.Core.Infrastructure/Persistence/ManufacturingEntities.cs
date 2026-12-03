using Microsoft.EntityFrameworkCore;
using Saka.SharedKernel.Orm;

namespace Saka.Core.Infrastructure.Persistence;

// ==========================================
// Manufacturing (SAKA Prime): bills of materials, work centers, manufacturing / work / unbuild
// orders, time tracking (OEE) and the master production schedule.
// Records are edited through the generic list/form; state changes, stock moves and journal entries
// go through ManufacturingService (/api/mrp/...).
// ==========================================

internal static class MrpPerm
{
    public const string R = "inventory.stock.read", W = "inventory.stock.write";
}

[SakaModel("mrp.workcenter", "Work Center", CodeField = nameof(Code), Order = "Sequence", ReadPermission = MrpPerm.R, WritePermission = MrpPerm.W, AllowGenericWrite = true)]
public sealed class Workcenter
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Work Center", Required = true)] public string Name { get; set; } = string.Empty;
    [Char("Code")] public string? Code { get; set; }
    [Integer("Sequence")] public int Sequence { get; set; } = 10;
    [Monetary("Cost per hour", Help = "Biaya mesin + operator per jam; dibebankan ke harga pokok produk jadi")] public decimal CostsHour { get; set; }
    [Float("Time Efficiency (%)", Help = "100 = sesuai standar; 200 = dua kali lebih cepat")] public decimal TimeEfficiency { get; set; } = 100m;
    [Float("Capacity", Help = "Jumlah unit yang bisa dikerjakan paralel")] public decimal DefaultCapacity { get; set; } = 1m;
    [Float("OEE Target (%)")] public decimal OeeTarget { get; set; } = 90m;
    [Float("Setup Time (min)")] public decimal TimeStart { get; set; }
    [Float("Cleanup Time (min)")] public decimal TimeStop { get; set; }
    [Float("Working Hours per Day")] public decimal HoursPerDay { get; set; } = 8m;
    [Text("Description")] public string? Note { get; set; }
    [Boolean("Active")] public bool Active { get; set; } = true;
}

[SakaModel("mrp.workcenter.productivity.loss", "Productivity Loss", Order = "Sequence", ReadPermission = MrpPerm.R, WritePermission = MrpPerm.W, AllowGenericWrite = true)]
public sealed class ProductivityLoss
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Blocking Reason", Required = true)] public string Name { get; set; } = string.Empty;
    [Integer("Sequence")] public int Sequence { get; set; } = 1;
    [Selection("Category", "PRODUCTIVE:Productive", "PERFORMANCE:Performance", "AVAILABILITY:Availability", "QUALITY:Quality", Required = true)] public string LossType { get; set; } = "AVAILABILITY";
    [Boolean("Is a Blocking Reason", Help = "Bisa dipilih operator saat memblokir work center")] public bool Manual { get; set; } = true;
}

[SakaModel("mrp.bom", "Bill of Materials", Order = "Name", ReadPermission = MrpPerm.R, WritePermission = MrpPerm.W, AllowGenericWrite = true)]
public sealed class Bom
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Name", Readonly = true, Copy = false, Help = "Otomatis: Reference: Produk")] public string Name { get; set; } = string.Empty;
    [Many2One("product.product", "Product", Required = true, OnDelete = "restrict", Tracking = true)] public Guid ProductId { get; set; }
    [Char("Reference")] public string? Code { get; set; }
    [Integer("Version", Readonly = true, Copy = false)] public int Version { get; set; } = 1;
    [Many2One("mrp.bom", "Previous Version", Readonly = true, Copy = false, OnDelete = "set null")] public Guid? PreviousBomId { get; set; }
    [Float("Quantity", Required = true, Help = "Jumlah produk jadi yang dihasilkan oleh komponen di bawah")] public decimal ProductQty { get; set; } = 1m;
    [Selection("BoM Type", "NORMAL:Manufacture this product", "PHANTOM:Kit", Required = true)] public string BomType { get; set; } = "NORMAL";
    [Selection("Flexible Consumption", "FLEXIBLE:Allowed", "WARNING:Allowed with warning", "STRICT:Blocked", Required = true)] public string Consumption { get; set; } = "WARNING";
    [Integer("Manufacturing Lead Time (days)")] public int ProduceDelay { get; set; }
    [Integer("Sequence")] public int Sequence { get; set; } = 10;
    [Boolean("Active")] public bool Active { get; set; } = true;
    [One2Many("mrp.bom.line", nameof(BomLine.BomId), "Components", Name = "bom_line_ids")] public List<BomLine> Lines { get; set; } = [];
    [One2Many("mrp.routing.workcenter", nameof(BomOperation.BomId), "Operations", Name = "operation_ids")] public List<BomOperation> Operations { get; set; } = [];
    [One2Many("mrp.bom.byproduct", nameof(BomByproduct.BomId), "By-products", Name = "byproduct_ids")] public List<BomByproduct> Byproducts { get; set; } = [];
}

[SakaModel("mrp.bom.line", "BoM Component", Order = "Sequence", ReadPermission = MrpPerm.R, WritePermission = MrpPerm.W, AllowGenericWrite = true)]
public sealed class BomLine
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Many2One("mrp.bom", "Bill of Materials", Required = true, OnDelete = "cascade")] public Guid BomId { get; set; }
    [Integer("Sequence")] public int Sequence { get; set; } = 1;
    [Many2One("product.product", "Component", Required = true, OnDelete = "restrict")] public Guid ProductId { get; set; }
    [Float("Quantity", Required = true)] public decimal ProductQty { get; set; } = 1m;
    [Many2One("mrp.routing.workcenter", "Consumed in Operation", OnDelete = "set null")] public Guid? OperationId { get; set; }
}

[SakaModel("mrp.routing.workcenter", "Operation", Order = "Sequence", ReadPermission = MrpPerm.R, WritePermission = MrpPerm.W, AllowGenericWrite = true)]
public sealed class BomOperation
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Many2One("mrp.bom", "Bill of Materials", Required = true, OnDelete = "cascade")] public Guid BomId { get; set; }
    [Integer("Sequence")] public int Sequence { get; set; } = 100;
    [Char("Operation", Required = true)] public string Name { get; set; } = string.Empty;
    [Many2One("mrp.workcenter", "Work Center", Required = true, OnDelete = "restrict")] public Guid WorkcenterId { get; set; }
    [Float("Default Duration (min)", Help = "Waktu per siklus (per jumlah BoM) pada efisiensi 100%")] public decimal TimeCycleManual { get; set; } = 60m;
    [Text("Instructions")] public string? Note { get; set; }
}

[SakaModel("mrp.bom.byproduct", "By-product", ReadPermission = MrpPerm.R, WritePermission = MrpPerm.W, AllowGenericWrite = true)]
public sealed class BomByproduct
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Many2One("mrp.bom", "Bill of Materials", Required = true, OnDelete = "cascade")] public Guid BomId { get; set; }
    [Many2One("product.product", "By-product", Required = true, OnDelete = "restrict")] public Guid ProductId { get; set; }
    [Float("Quantity", Required = true)] public decimal ProductQty { get; set; } = 1m;
    [Float("Cost Share (%)", Help = "Bagian biaya produksi yang dialokasikan ke by-product ini")] public decimal CostShare { get; set; }
}

[SakaModel("mrp.production", "Manufacturing Order", RecName = nameof(Name), Order = "DatePlannedStart desc", ReadPermission = MrpPerm.R, WritePermission = MrpPerm.W, AllowGenericWrite = true)]
public sealed class Production
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Reference", Readonly = true, Copy = false)] public string Name { get; set; } = "New";
    [Many2One("product.product", "Product", Required = true, OnDelete = "restrict", Tracking = true)] public Guid ProductId { get; set; }
    [Many2One("mrp.bom", "Bill of Materials", OnDelete = "set null", Help = "Kosong = BoM pertama untuk produk ini")] public Guid? BomId { get; set; }
    [Float("Quantity To Produce", Required = true, Tracking = true)] public decimal ProductQty { get; set; } = 1m;
    [Float("Quantity Produced", Readonly = true, Copy = false)] public decimal QtyProduced { get; set; }
    [Selection("Status", "DRAFT:Draft", "CONFIRMED:Confirmed", "PROGRESS:In Progress", "TO_CLOSE:To Close", "DONE:Done", "CANCEL:Cancelled", Readonly = true, Tracking = true)]
    public string State { get; set; } = "DRAFT";
    [Selection("Component Status", "NONE:-", "WAITING:Waiting", "ASSIGNED:Ready", Readonly = true, Copy = false)] public string ReservationState { get; set; } = "NONE";
    [Selection("Priority", "0:Normal", "1:Urgent")] public string Priority { get; set; } = "0";
    [Datetime("Scheduled Date", Required = true)] public DateTimeOffset DatePlannedStart { get; set; } = DateTimeOffset.UtcNow;
    [Datetime("Scheduled End", Readonly = true, Copy = false)] public DateTimeOffset? DatePlannedFinished { get; set; }
    [Datetime("Start Date", Readonly = true, Copy = false)] public DateTimeOffset? DateStart { get; set; }
    [Datetime("End Date", Readonly = true, Copy = false)] public DateTimeOffset? DateFinished { get; set; }
    [Many2One("stock.warehouse", "Warehouse", OnDelete = "restrict", Help = "Gudang komponen & produk jadi (kosong = gudang pertama)")] public Guid? WarehouseId { get; set; }
    [Many2One("res.users", "Responsible", OnDelete = "set null")] public Guid? UserId { get; set; }
    [Char("Source")] public string? Origin { get; set; }
    [Many2One("stock.lot", "Lot/Serial Number", OnDelete = "set null")] public Guid? LotProducingId { get; set; }
    [Monetary("Component Cost", Readonly = true, Copy = false)] public decimal ComponentCost { get; set; }
    [Monetary("Operation Cost", Readonly = true, Copy = false)] public decimal OperationCost { get; set; }
    [Many2One("account.journal.entry", "Journal Entry", Readonly = true, Copy = false, OnDelete = "set null")] public Guid? JournalEntryId { get; set; }
    [Text("Notes")] public string? Note { get; set; }
    [One2Many("mrp.production.component", nameof(ProductionComponent.ProductionId), "Components", Name = "move_raw_ids")] public List<ProductionComponent> Components { get; set; } = [];
    [One2Many("mrp.workorder", nameof(Workorder.ProductionId), "Work Orders", Name = "workorder_ids")] public List<Workorder> Workorders { get; set; } = [];
}

/// <summary>Component (or by-product, <see cref="IsByproduct"/>) line of a manufacturing order.</summary>
[SakaModel("mrp.production.component", "MO Component", ReadPermission = MrpPerm.R, WritePermission = MrpPerm.W, AllowGenericWrite = true)]
public sealed class ProductionComponent
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Many2One("mrp.production", "Manufacturing Order", Required = true, OnDelete = "cascade")] public Guid ProductionId { get; set; }
    [Many2One("product.product", "Product", Required = true, OnDelete = "restrict")] public Guid ProductId { get; set; }
    [Float("To Consume", Required = true)] public decimal QtyDemand { get; set; }
    [Float("Consumed", Help = "Kosong (0) = sesuai kebutuhan saat Mark as Done")] public decimal QtyDone { get; set; }
    [Boolean("By-product", Readonly = true)] public bool IsByproduct { get; set; }
    [Float("Cost Share (%)", Readonly = true)] public decimal CostShare { get; set; }
    [Many2One("mrp.routing.workcenter", "Operation", OnDelete = "set null")] public Guid? OperationId { get; set; }
    [Monetary("Unit Cost", Readonly = true, Copy = false)] public decimal UnitCost { get; set; }
}

[SakaModel("mrp.workorder", "Work Order", RecName = nameof(Name), Order = "DatePlannedStart", ReadPermission = MrpPerm.R, WritePermission = MrpPerm.W, AllowGenericWrite = true)]
public sealed class Workorder
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Many2One("mrp.production", "Manufacturing Order", Required = true, OnDelete = "cascade")] public Guid ProductionId { get; set; }
    [Char("Operation", Required = true)] public string Name { get; set; } = string.Empty;
    [Many2One("mrp.workcenter", "Work Center", Required = true, OnDelete = "restrict")] public Guid WorkcenterId { get; set; }
    [Many2One("mrp.routing.workcenter", "Operation", OnDelete = "set null")] public Guid? OperationId { get; set; }
    [Many2One("product.product", "Product", Readonly = true, OnDelete = "restrict")] public Guid ProductId { get; set; }
    [Integer("Sequence")] public int Sequence { get; set; } = 100;
    [Selection("Status", "PENDING:Waiting for another WO", "READY:Ready", "PROGRESS:In Progress", "DONE:Finished", "CANCEL:Cancelled", Readonly = true, Tracking = true)]
    public string State { get; set; } = "PENDING";
    [Float("Quantity", Readonly = true)] public decimal QtyProduction { get; set; }
    [Float("Quantity Produced", Readonly = true)] public decimal QtyProduced { get; set; }
    [Float("Expected Duration (min)")] public decimal DurationExpected { get; set; }
    [Float("Real Duration (min)", Readonly = true)] public decimal Duration { get; set; }
    [Datetime("Scheduled Start")] public DateTimeOffset? DatePlannedStart { get; set; }
    [Datetime("Scheduled End")] public DateTimeOffset? DatePlannedFinished { get; set; }
    [Datetime("Start Date", Readonly = true)] public DateTimeOffset? DateStart { get; set; }
    [Datetime("End Date", Readonly = true)] public DateTimeOffset? DateFinished { get; set; }
    [Monetary("Cost", Readonly = true)] public decimal Cost { get; set; }
}

/// <summary>Time log of a work center (productive time or a loss) — basis of the OEE report.</summary>
[SakaModel("mrp.workcenter.productivity", "Work Center Time Log", Order = "DateStart desc", ReadPermission = MrpPerm.R, WritePermission = MrpPerm.W, AllowGenericWrite = true)]
public sealed class WorkcenterProductivity
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Many2One("mrp.workcenter", "Work Center", Required = true, OnDelete = "cascade")] public Guid WorkcenterId { get; set; }
    [Many2One("mrp.workorder", "Work Order", OnDelete = "set null")] public Guid? WorkorderId { get; set; }
    [Many2One("mrp.production", "Manufacturing Order", OnDelete = "set null")] public Guid? ProductionId { get; set; }
    [Many2One("res.users", "User", OnDelete = "set null")] public Guid? UserId { get; set; }
    [Many2One("mrp.workcenter.productivity.loss", "Loss Reason", OnDelete = "restrict")] public Guid? LossId { get; set; }
    [Selection("Effectiveness", "PRODUCTIVE:Productive", "PERFORMANCE:Performance", "AVAILABILITY:Availability", "QUALITY:Quality", Required = true)] public string LossType { get; set; } = "PRODUCTIVE";
    [Datetime("Start Date", Required = true)] public DateTimeOffset DateStart { get; set; } = DateTimeOffset.UtcNow;
    [Datetime("End Date")] public DateTimeOffset? DateEnd { get; set; }
    [Float("Duration (min)")] public decimal Duration { get; set; }
    [Char("Description")] public string? Description { get; set; }
}

[SakaModel("mrp.unbuild", "Unbuild Order", RecName = nameof(Name), Order = "Name desc", ReadPermission = MrpPerm.R, WritePermission = MrpPerm.W, AllowGenericWrite = true)]
public sealed class Unbuild
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Reference", Readonly = true, Copy = false)] public string Name { get; set; } = "New";
    [Many2One("product.product", "Product", Required = true, OnDelete = "restrict")] public Guid ProductId { get; set; }
    [Many2One("mrp.bom", "Bill of Materials", OnDelete = "set null")] public Guid? BomId { get; set; }
    [Many2One("mrp.production", "Manufacturing Order", OnDelete = "set null", Help = "Unbuild sesuai komponen & biaya MO ini")] public Guid? ProductionId { get; set; }
    [Float("Quantity", Required = true)] public decimal ProductQty { get; set; } = 1m;
    [Many2One("stock.warehouse", "Warehouse", OnDelete = "restrict")] public Guid? WarehouseId { get; set; }
    [Many2One("stock.lot", "Lot/Serial Number", OnDelete = "set null")] public Guid? LotId { get; set; }
    [Selection("Status", "DRAFT:Draft", "DONE:Done", Readonly = true, Tracking = true)] public string State { get; set; } = "DRAFT";
    [Date("Date", Readonly = true, Copy = false)] public DateOnly? DateDone { get; set; }
    [Many2One("account.journal.entry", "Journal Entry", Readonly = true, Copy = false, OnDelete = "set null")] public Guid? JournalEntryId { get; set; }
}

/// <summary>Master production schedule row: one product, forecasts per week.</summary>
[SakaModel("mrp.production.schedule", "Master Production Schedule", Order = "Sequence", ReadPermission = MrpPerm.R, WritePermission = MrpPerm.W, AllowGenericWrite = true)]
public sealed class ProductionSchedule
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Many2One("product.product", "Product", Required = true, OnDelete = "cascade")] public Guid ProductId { get; set; }
    [Many2One("stock.warehouse", "Warehouse", OnDelete = "set null")] public Guid? WarehouseId { get; set; }
    [Integer("Sequence")] public int Sequence { get; set; } = 10;
    [Float("Safety Stock Target")] public decimal ForecastTargetQty { get; set; }
    [Float("Minimum to Replenish")] public decimal MinToReplenishQty { get; set; }
    [Float("Maximum to Replenish")] public decimal MaxToReplenishQty { get; set; } = 1000m;
    [One2Many("mrp.product.forecast", nameof(ProductForecast.ScheduleId), "Forecasts", Name = "forecast_ids")] public List<ProductForecast> Forecasts { get; set; } = [];
}

[SakaModel("mrp.product.forecast", "Product Forecast", Order = "Date", ReadPermission = MrpPerm.R, WritePermission = MrpPerm.W, AllowGenericWrite = true)]
public sealed class ProductForecast
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Many2One("mrp.production.schedule", "Schedule", Required = true, OnDelete = "cascade")] public Guid ScheduleId { get; set; }
    [Date("Period Start", Required = true)] public DateOnly Date { get; set; }
    [Float("Forecasted Demand")] public decimal ForecastQty { get; set; }
}

public static class ManufacturingModels
{
    public static readonly (Type Type, string Table)[] Tables =
    [
        (typeof(Workcenter), "workcenters"), (typeof(ProductivityLoss), "productivity_losses"),
        (typeof(Bom), "boms"), (typeof(BomLine), "bom_lines"), (typeof(BomOperation), "bom_operations"), (typeof(BomByproduct), "bom_byproducts"),
        (typeof(Production), "productions"), (typeof(ProductionComponent), "production_components"), (typeof(Workorder), "workorders"),
        (typeof(WorkcenterProductivity), "workcenter_productivity"), (typeof(Unbuild), "unbuilds"),
        (typeof(ProductionSchedule), "production_schedules"), (typeof(ProductForecast), "product_forecasts")
    ];

    public static void Map(ModelBuilder mb, Func<string, string?> schema)
    {
        foreach (var (type, table) in Tables)
        {
            var b = mb.Entity(type);
            b.ToTable(table, schema("mrp"));
            b.HasKey("Id");
            b.HasIndex("CompanyId");
        }
        mb.Entity<Bom>().HasMany(x => x.Lines).WithOne().HasForeignKey(x => x.BomId).OnDelete(DeleteBehavior.Cascade);
        mb.Entity<Bom>().HasMany(x => x.Operations).WithOne().HasForeignKey(x => x.BomId).OnDelete(DeleteBehavior.Cascade);
        mb.Entity<Bom>().HasMany(x => x.Byproducts).WithOne().HasForeignKey(x => x.BomId).OnDelete(DeleteBehavior.Cascade);
        mb.Entity<Production>().HasMany(x => x.Components).WithOne().HasForeignKey(x => x.ProductionId).OnDelete(DeleteBehavior.Cascade);
        mb.Entity<Production>().HasMany(x => x.Workorders).WithOne().HasForeignKey(x => x.ProductionId).OnDelete(DeleteBehavior.Cascade);
        mb.Entity<ProductionSchedule>().HasMany(x => x.Forecasts).WithOne().HasForeignKey(x => x.ScheduleId).OnDelete(DeleteBehavior.Cascade);
        mb.Entity<Production>().HasIndex(x => new { x.CompanyId, x.State });
        mb.Entity<Workorder>().HasIndex(x => new { x.WorkcenterId, x.State });
    }

    /// <summary>Seed the standard productivity loss reasons (once per company).</summary>
    public static async Task EnsureDefaultsAsync(SakaDbContext db, Guid companyId, CancellationToken ct = default)
    {
        // bills of materials created before the display name existed
        var unnamed = await db.Set<Bom>().Where(b => b.CompanyId == companyId && b.Name == "").ToListAsync(ct);
        foreach (var b in unnamed) db.Entry(b).State = EntityState.Modified;
        if (unnamed.Count > 0) await db.SaveChangesAsync(ct);
        if (await db.Set<ProductivityLoss>().AnyAsync(l => l.CompanyId == companyId, ct)) return;
        var rows = new (string Name, string Type, bool Manual)[]
        {
            ("Productive", "PRODUCTIVE", false), ("Reduced Speed", "PERFORMANCE", false), ("Material Availability", "AVAILABILITY", true),
            ("Equipment Failure", "AVAILABILITY", true), ("Setup and Adjustments", "AVAILABILITY", true), ("Quality Defect", "QUALITY", true)
        };
        var seq = 1;
        foreach (var (name, type, manual) in rows)
            db.Set<ProductivityLoss>().Add(new ProductivityLoss { CompanyId = companyId, Name = name, LossType = type, Manual = manual, Sequence = seq++ });
        await db.SaveChangesAsync(ct);
    }
}
