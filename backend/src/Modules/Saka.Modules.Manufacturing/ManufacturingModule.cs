using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Saka.Core.Infrastructure.Persistence;
using Saka.Modules.Accounting.Services;
using Saka.SharedKernel.Licensing;
using Saka.SharedKernel.Modules;
using Saka.SharedKernel.Orm;
using Saka.SharedKernel.Security;

namespace Saka.Modules.Manufacturing;

public sealed record BlockRequest(Guid LossId, string? Description);
public sealed record RescheduleRequest(DateTimeOffset Start, Guid? WorkcenterId);
public sealed record ForecastRequest(DateOnly Date, decimal Qty);
public sealed record AddScheduleRequest(Guid ProductId, Guid? WarehouseId, decimal SafetyStock);
public sealed record MrpSettingsRequest(string? OverheadAccountCode, int? MpsWeeks);

/// <summary>Manufacturing (SAKA Prime): manufacturing orders, work orders, unbuild, OEE, planning and MPS.</summary>
public sealed class ManufacturingModule : ISakaModule
{
    public string Id => "saka.prime.mrp";
    public string Name => "Manufacturing (MRP II)";
    public string Category => "Supply Chain";
    public SakaEdition RequiredEdition => SakaEdition.Core;

    public void ConfigureServices(IServiceCollection services, IConfiguration configuration)
    {
        services.AddSingleton<IModelHooks, ProductionHooks>();
        services.AddSingleton<IModelHooks, BomHooks>();
        services.AddSingleton<IModelHooks, UnbuildHooks>();
    }

    public void MapEndpoints(IEndpointRouteBuilder endpoints)
    {
        var g = endpoints.MapGroup("/api/mrp")
            .RequireAuthorization()
            .WithMetadata(new RequiresInstalledModuleAttribute("mrp"))
            .WithMetadata(new RequiresPrimeEditionAttribute("MRP_II"))
            .WithTags("Manufacturing (SAKA Prime)");
        const string R = "inventory.stock.read", W = "inventory.stock.write";
        static IResult Ok(string message) => Results.Ok(new { ok = true, message });

        // ---- manufacturing orders
        g.MapPost("/productions/{id:guid}/confirm", async (Guid id, ITenantContext t, SakaDbContext db, CancellationToken ct) =>
            Ok(await ManufacturingService.ConfirmAsync(db, t.CompanyId, id, ct))).WithMetadata(new RequiresPermissionAttribute(W));
        g.MapPost("/productions/{id:guid}/check", async (Guid id, ITenantContext t, SakaDbContext db, CancellationToken ct) =>
            Ok(await ManufacturingService.CheckAvailabilityAsync(db, t.CompanyId, id, ct))).WithMetadata(new RequiresPermissionAttribute(W));
        g.MapPost("/productions/{id:guid}/done", async (Guid id, ITenantContext t, SakaDbContext db, CancellationToken ct) =>
            Ok(await ManufacturingService.MarkDoneAsync(db, t.CompanyId, t.UserId, id, ct))).WithMetadata(new RequiresPermissionAttribute(W));
        g.MapPost("/productions/{id:guid}/cancel", async (Guid id, ITenantContext t, SakaDbContext db, CancellationToken ct) =>
            Ok(await ManufacturingService.CancelAsync(db, t.CompanyId, id, ct))).WithMetadata(new RequiresPermissionAttribute(W));

        // ---- work orders & work centers
        g.MapPost("/workorders/{id:guid}/start", async (Guid id, ITenantContext t, SakaDbContext db, CancellationToken ct) =>
            Ok(await ManufacturingService.StartWorkorderAsync(db, t.CompanyId, t.UserId, id, ct))).WithMetadata(new RequiresPermissionAttribute(W));
        g.MapPost("/workorders/{id:guid}/pause", async (Guid id, ITenantContext t, SakaDbContext db, CancellationToken ct) =>
            Ok(await ManufacturingService.PauseWorkorderAsync(db, t.CompanyId, id, ct))).WithMetadata(new RequiresPermissionAttribute(W));
        g.MapPost("/workorders/{id:guid}/done", async (Guid id, ITenantContext t, SakaDbContext db, CancellationToken ct) =>
            Ok(await ManufacturingService.FinishWorkorderAsync(db, t.CompanyId, t.UserId, id, ct))).WithMetadata(new RequiresPermissionAttribute(W));
        g.MapPost("/workorders/{id:guid}/reschedule", async (Guid id, RescheduleRequest req, ITenantContext t, SakaDbContext db, CancellationToken ct) =>
            Ok(await ManufacturingService.RescheduleWorkorderAsync(db, t.CompanyId, id, req.Start, req.WorkcenterId, ct))).WithMetadata(new RequiresPermissionAttribute(W));
        g.MapPost("/workcenters/{id:guid}/block", async (Guid id, BlockRequest req, ITenantContext t, SakaDbContext db, CancellationToken ct) =>
            Ok(await ManufacturingService.BlockWorkcenterAsync(db, t.CompanyId, t.UserId, id, req.LossId, req.Description, ct))).WithMetadata(new RequiresPermissionAttribute(W));
        g.MapPost("/workcenters/{id:guid}/unblock", async (Guid id, ITenantContext t, SakaDbContext db, CancellationToken ct) =>
            Ok(await ManufacturingService.UnblockWorkcenterAsync(db, t.CompanyId, id, ct))).WithMetadata(new RequiresPermissionAttribute(W));

        // ---- unbuild & bills of materials
        g.MapPost("/unbuilds/{id:guid}/validate", async (Guid id, ITenantContext t, SakaDbContext db, CancellationToken ct) =>
            Ok(await ManufacturingService.UnbuildAsync(db, t.CompanyId, t.UserId, id, ct))).WithMetadata(new RequiresPermissionAttribute(W));
        g.MapPost("/boms/{id:guid}/compute-price", async (Guid id, ITenantContext t, SakaDbContext db, CancellationToken ct) =>
            Ok(await ManufacturingService.ComputeBomPriceAsync(db, t.CompanyId, id, ct))).WithMetadata(new RequiresPermissionAttribute(W));

        // ---- screens
        g.MapGet("/overview", async (ITenantContext t, SakaDbContext db, CancellationToken ct) =>
            Results.Ok(await ManufacturingService.OverviewAsync(db, t.CompanyId, ct))).WithMetadata(new RequiresPermissionAttribute(R));
        g.MapGet("/oee", async (DateOnly? dateFrom, DateOnly? dateTo, ITenantContext t, SakaDbContext db, CancellationToken ct) =>
        {
            var to = dateTo ?? DateOnly.FromDateTime(DateTime.UtcNow);
            return Results.Ok(await ManufacturingService.OeeAsync(db, t.CompanyId, dateFrom ?? to.AddDays(-29), to, ct));
        }).WithMetadata(new RequiresPermissionAttribute(R));
        g.MapGet("/planning", async (DateOnly? dateFrom, DateOnly? dateTo, ITenantContext t, SakaDbContext db, CancellationToken ct) =>
        {
            var from = dateFrom ?? ManufacturingService.WeekStart(DateOnly.FromDateTime(DateTime.UtcNow));
            return Results.Ok(await ManufacturingService.PlanningAsync(db, t.CompanyId, from, dateTo ?? from.AddDays(13), ct));
        }).WithMetadata(new RequiresPermissionAttribute(R));
        g.MapGet("/workcenters/losses", async (ITenantContext t, SakaDbContext db, CancellationToken ct) =>
            Results.Ok(await db.Set<ProductivityLoss>().AsNoTracking().Where(l => l.CompanyId == t.CompanyId && l.Manual).OrderBy(l => l.Sequence)
                .Select(l => new { l.Id, l.Name, l.LossType }).ToListAsync(ct))).WithMetadata(new RequiresPermissionAttribute(R));

        // ---- shop floor: open work orders of one (or every) work center
        g.MapGet("/shop-floor", async (Guid? workcenterId, ITenantContext t, SakaDbContext db, CancellationToken ct) =>
        {
            var wos = await db.Set<Workorder>().AsNoTracking()
                .Where(w => w.CompanyId == t.CompanyId && (w.State == "READY" || w.State == "PROGRESS" || w.State == "PENDING") && (workcenterId == null || w.WorkcenterId == workcenterId))
                .ToListAsync(ct);
            var moIds = wos.Select(w => w.ProductionId).Distinct().ToList();
            var mos = await db.Set<Production>().AsNoTracking().Include(p => p.Components).Where(p => moIds.Contains(p.Id)).ToDictionaryAsync(p => p.Id, ct);
            var pids = mos.Values.SelectMany(m => m.Components.Select(c => c.ProductId).Append(m.ProductId)).Distinct().ToList();
            var names = await db.Items.AsNoTracking().Where(i => pids.Contains(i.Id)).ToDictionaryAsync(i => i.Id, i => i.Name, ct);
            var running = await db.Set<WorkcenterProductivity>().AsNoTracking().Where(l => l.CompanyId == t.CompanyId && l.DateEnd == null && l.WorkorderId != null)
                .Select(l => new { l.WorkorderId, l.DateStart }).ToListAsync(ct);
            var ops = await db.Set<BomOperation>().AsNoTracking().Where(o => o.CompanyId == t.CompanyId).ToDictionaryAsync(o => o.Id, o => o.Note, ct);
            return Results.Ok(wos.Where(w => mos.ContainsKey(w.ProductionId) && mos[w.ProductionId].State is "CONFIRMED" or "PROGRESS" or "TO_CLOSE")
                .OrderBy(w => w.State == "PROGRESS" ? 0 : w.State == "READY" ? 1 : 2).ThenBy(w => w.DatePlannedStart)
                .Select(w => new
                {
                    w.Id, w.Name, w.State, w.WorkcenterId, w.QtyProduction, w.DurationExpected, w.Duration,
                    production = mos[w.ProductionId].Name, productionId = w.ProductionId, product = names.GetValueOrDefault(mos[w.ProductionId].ProductId),
                    instructions = w.OperationId is { } o ? ops.GetValueOrDefault(o) : null,
                    runningSince = running.FirstOrDefault(r => r.WorkorderId == w.Id)?.DateStart,
                    components = mos[w.ProductionId].Components.Where(c => !c.IsByproduct && (c.OperationId == null || c.OperationId == w.OperationId))
                        .Select(c => new { product = names.GetValueOrDefault(c.ProductId), qty = c.QtyDemand })
                }));
        }).WithMetadata(new RequiresPermissionAttribute(R));

        // ---- master production schedule
        g.MapGet("/mps", async (ITenantContext t, SakaDbContext db, CancellationToken ct) =>
        {
            var (periods, rows) = await ManufacturingService.MpsAsync(db, t.CompanyId, ct);
            return Results.Ok(new { periods, rows });
        }).WithMetadata(new RequiresPermissionAttribute(R));
        g.MapPost("/mps", async (AddScheduleRequest req, ITenantContext t, SakaDbContext db, CancellationToken ct) =>
        {
            if (!await db.Items.AnyAsync(i => i.Id == req.ProductId && i.CompanyId == t.CompanyId, ct)) return Results.BadRequest(new { error = "Produk tidak ditemukan." });
            if (await db.Set<ProductionSchedule>().AnyAsync(s => s.CompanyId == t.CompanyId && s.ProductId == req.ProductId && s.WarehouseId == req.WarehouseId, ct))
                return Results.BadRequest(new { error = "Produk ini sudah ada di MPS." });
            var seq = (await db.Set<ProductionSchedule>().Where(s => s.CompanyId == t.CompanyId).Select(s => (int?)s.Sequence).MaxAsync(ct) ?? 0) + 10;
            db.Set<ProductionSchedule>().Add(new ProductionSchedule { CompanyId = t.CompanyId, ProductId = req.ProductId, WarehouseId = req.WarehouseId, ForecastTargetQty = req.SafetyStock, Sequence = seq });
            await db.SaveChangesAsync(ct);
            return Ok("Produk ditambahkan ke MPS.");
        }).WithMetadata(new RequiresPermissionAttribute(W));
        g.MapPut("/mps/{id:guid}/forecast", async (Guid id, ForecastRequest req, ITenantContext t, SakaDbContext db, CancellationToken ct) =>
        {
            await ManufacturingService.SetForecastAsync(db, t.CompanyId, id, req.Date, req.Qty, ct);
            return Ok("Forecast disimpan.");
        }).WithMetadata(new RequiresPermissionAttribute(W));
        g.MapPost("/mps/{id:guid}/replenish", async (Guid id, ITenantContext t, SakaDbContext db, CancellationToken ct) =>
            Ok(await ManufacturingService.ReplenishAsync(db, t.CompanyId, id, ct))).WithMetadata(new RequiresPermissionAttribute(W));
        g.MapDelete("/mps/{id:guid}", async (Guid id, ITenantContext t, SakaDbContext db, CancellationToken ct) =>
        {
            var s = await db.Set<ProductionSchedule>().FirstOrDefaultAsync(x => x.Id == id && x.CompanyId == t.CompanyId, ct);
            if (s is null) return Results.NotFound();
            db.Remove(s);
            await db.SaveChangesAsync(ct);
            return Ok("Produk dihapus dari MPS.");
        }).WithMetadata(new RequiresPermissionAttribute(W));

        // ---- settings
        g.MapGet("/settings", async (ITenantContext t, SakaDbContext db, CancellationToken ct) => Results.Ok(new
        {
            overheadAccountCode = await MrpSettings.GetAsync(db, t.CompanyId, MrpSettings.OverheadAccountKey, ct) ?? MrpSettings.DefaultOverheadAccount,
            mpsWeeks = await MrpSettings.MpsWeeksAsync(db, t.CompanyId, ct)
        })).WithMetadata(new RequiresPermissionAttribute(R));
        g.MapPut("/settings", async (MrpSettingsRequest req, ITenantContext t, SakaDbContext db, CancellationToken ct) =>
        {
            if (req.MpsWeeks is { } w && w is < 4 or > 52) return Results.BadRequest(new { error = "Horizon MPS harus 4 – 52 minggu." });
            if (!string.IsNullOrWhiteSpace(req.OverheadAccountCode) && req.OverheadAccountCode.Trim() != MrpSettings.DefaultOverheadAccount
                && !await db.ChartOfAccounts.AnyAsync(a => a.CompanyId == t.CompanyId && a.Code == req.OverheadAccountCode.Trim(), ct))
                return Results.BadRequest(new { error = $"Akun {req.OverheadAccountCode} tidak ditemukan." });
            await MrpSettings.SetAsync(db, t.CompanyId, MrpSettings.OverheadAccountKey, req.OverheadAccountCode, ct);
            await MrpSettings.SetAsync(db, t.CompanyId, MrpSettings.MpsWeeksKey, req.MpsWeeks?.ToString(), ct);
            await db.SaveChangesAsync(ct);
            return Ok("Pengaturan Manufacturing disimpan.");
        }).WithMetadata(new RequiresPermissionAttribute("apps.manage"));
    }
}

public sealed class ProductionHooks : ModelHooks<Production>
{
    public override string Model => "mrp.production";
    public override Task<IReadOnlyList<string>> ConstrainsAsync(Production p, IQueryable<Production> others, CancellationToken ct) =>
        Task.FromResult<IReadOnlyList<string>>(p.ProductQty <= 0 ? ["Quantity To Produce harus > 0."] : []);
    public override Task<string?> BeforeUnlinkAsync(Production p, CancellationToken ct) =>
        Task.FromResult(p.State is "DRAFT" or "CANCEL" ? null : "Hanya MO draft atau batal yang dapat dihapus; batalkan dulu MO ini.");
}

public sealed class BomHooks : ModelHooks<Bom>
{
    public override string Model => "mrp.bom";
    public override Task<IReadOnlyList<string>> ConstrainsAsync(Bom b, IQueryable<Bom> others, CancellationToken ct)
    {
        var errors = new List<string>();
        if (b.ProductQty <= 0) errors.Add("Quantity BoM harus > 0.");
        if (b.Lines.Any(l => l.ProductId == b.ProductId)) errors.Add("Produk tidak boleh menjadi komponennya sendiri.");
        if (b.Lines.Any(l => l.ProductQty <= 0)) errors.Add("Quantity komponen harus > 0.");
        if (b.Byproducts.Sum(x => x.CostShare) > 100) errors.Add("Total cost share by-product tidak boleh > 100%.");
        return Task.FromResult<IReadOnlyList<string>>(errors);
    }
}

public sealed class UnbuildHooks : ModelHooks<Unbuild>
{
    public override string Model => "mrp.unbuild";
    public override Task<string?> BeforeUnlinkAsync(Unbuild u, CancellationToken ct) =>
        Task.FromResult(u.State == "DONE" ? "Unbuild order yang sudah diproses tidak dapat dihapus." : null);
}
