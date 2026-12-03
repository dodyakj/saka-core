using Microsoft.EntityFrameworkCore;
using Saka.Core.Infrastructure.Persistence;
using Saka.Modules.Accounting.Domain;

namespace Saka.Modules.Accounting.Services;

/// <summary>Company-level manufacturing settings (stored as config parameters "{company}|mrp.&lt;key&gt;").</summary>
public static class MrpSettings
{
    public const string OverheadAccountKey = "overhead_account_code", MpsWeeksKey = "mps_weeks";
    public const string DefaultOverheadAccount = "5103-01";
    public static string Param(Guid companyId, string key) => $"{companyId:N}|mrp.{key}";

    public static async Task<string?> GetAsync(SakaDbContext db, Guid companyId, string key, CancellationToken ct = default) =>
        (await db.ConfigParameters.AsNoTracking().FirstOrDefaultAsync(p => p.Key == Param(companyId, key), ct))?.Value;

    public static async Task SetAsync(SakaDbContext db, Guid companyId, string key, string? value, CancellationToken ct = default)
    {
        var p = await db.ConfigParameters.FirstOrDefaultAsync(x => x.Key == Param(companyId, key), ct);
        if (string.IsNullOrWhiteSpace(value)) { if (p is not null) db.ConfigParameters.Remove(p); return; }
        if (p is null) db.ConfigParameters.Add(new ConfigParameter { Key = Param(companyId, key), Value = value.Trim() });
        else p.Value = value.Trim();
    }

    public static async Task<int> MpsWeeksAsync(SakaDbContext db, Guid companyId, CancellationToken ct = default) =>
        int.TryParse(await GetAsync(db, companyId, MpsWeeksKey, ct), out var w) && w is >= 4 and <= 52 ? w : 12;
}

public sealed record MpsCell(DateOnly Date, decimal Forecast, decimal Incoming, decimal Suggested, decimal Projected);
public sealed record MpsRow(Guid ScheduleId, Guid ProductId, string Product, string? Warehouse, bool HasBom, decimal OnHand, decimal Safety, decimal Min, decimal Max, List<MpsCell> Cells);

/// <summary>
/// Manufacturing flows: confirm → (work orders) → mark as done posts stock moves and one journal entry
/// (Dr finished goods inventory, Cr component inventory, Cr applied overhead for work center time).
/// </summary>
public static class ManufacturingService
{
    private static DateTimeOffset Now => DateTimeOffset.UtcNow;
    private static DateOnly Today => DateOnly.FromDateTime(DateTime.UtcNow);
    private static readonly string[] OpenStates = ["CONFIRMED", "PROGRESS", "TO_CLOSE"];

    private static async Task<Production> LoadMoAsync(SakaDbContext db, Guid company, Guid id, CancellationToken ct) =>
        await db.Set<Production>().Include(p => p.Components).Include(p => p.Workorders)
            .FirstOrDefaultAsync(p => p.Id == id && p.CompanyId == company, ct)
        ?? throw new InvalidOperationException("Manufacturing order tidak ditemukan.");

    private static async Task<Bom?> FindBomAsync(SakaDbContext db, Guid company, Guid productId, Guid? bomId, CancellationToken ct)
    {
        var q = db.Set<Bom>().Include(b => b.Lines).Include(b => b.Operations).Include(b => b.Byproducts).Where(b => b.CompanyId == company);
        return bomId is { } id
            ? await q.FirstOrDefaultAsync(b => b.Id == id, ct)
            : await q.Where(b => b.ProductId == productId && b.Active && b.BomType == "NORMAL").OrderBy(b => b.Sequence).FirstOrDefaultAsync(ct);
    }

    private static async Task<Guid> DefaultWarehouseAsync(SakaDbContext db, Guid company, CancellationToken ct) =>
        (await db.Warehouses.Where(w => w.CompanyId == company).OrderBy(w => w.Code).Select(w => (Guid?)w.Id).FirstOrDefaultAsync(ct))
        ?? throw new InvalidOperationException("Belum ada gudang.");

    /// <summary>Expected minutes of an operation for <paramref name="factor"/> BoM quantities.</summary>
    public static decimal ExpectedDuration(BomOperation op, Workcenter wc, decimal factor)
    {
        var cycles = Math.Ceiling(factor / Math.Max(wc.DefaultCapacity, 1m));
        var eff = wc.TimeEfficiency > 0 ? wc.TimeEfficiency : 100m;
        return Math.Round(wc.TimeStart + wc.TimeStop + cycles * op.TimeCycleManual * 100m / eff, 2);
    }

    // ---------------------------------------------------------------- manufacturing orders

    public static async Task<string> ConfirmAsync(SakaDbContext db, Guid company, Guid id, CancellationToken ct)
    {
        var mo = await LoadMoAsync(db, company, id, ct);
        if (mo.State != "DRAFT") throw new InvalidOperationException("Hanya MO draft yang dapat dikonfirmasi.");
        if (mo.ProductQty <= 0) throw new InvalidOperationException("Quantity To Produce harus > 0.");
        var bom = await FindBomAsync(db, company, mo.ProductId, mo.BomId, ct)
                  ?? throw new InvalidOperationException("Produk ini belum punya Bill of Materials.");
        if (bom.BomType == "PHANTOM") throw new InvalidOperationException("BoM tipe Kit tidak diproduksi; kit dipecah saat dikirim atau dipakai sebagai komponen.");
        if (bom.ProductId != mo.ProductId) throw new InvalidOperationException("BoM bukan untuk produk ini.");
        mo.BomId = bom.Id;
        mo.WarehouseId ??= await DefaultWarehouseAsync(db, company, ct);
        var factor = mo.ProductQty / (bom.ProductQty > 0 ? bom.ProductQty : 1m);

        if (mo.Components.Count == 0)
        {
            foreach (var (productId, qty, opId) in await ExplodeAsync(db, company, bom, factor, 0, ct))
                db.Set<ProductionComponent>().Add(new ProductionComponent { CompanyId = company, ProductionId = mo.Id, ProductId = productId, QtyDemand = qty, OperationId = opId });
            foreach (var bp in bom.Byproducts)
                db.Set<ProductionComponent>().Add(new ProductionComponent
                {
                    CompanyId = company, ProductionId = mo.Id, ProductId = bp.ProductId, QtyDemand = Math.Round(bp.ProductQty * factor, 4), IsByproduct = true, CostShare = bp.CostShare
                });
        }

        if (mo.Workorders.Count == 0 && bom.Operations.Count > 0)
        {
            var wcs = await db.Set<Workcenter>().Where(w => w.CompanyId == company).ToDictionaryAsync(w => w.Id, ct);
            var cursor = mo.DatePlannedStart;
            var first = true;
            foreach (var op in bom.Operations.OrderBy(o => o.Sequence))
            {
                var wc = wcs.GetValueOrDefault(op.WorkcenterId) ?? throw new InvalidOperationException($"Work center operasi '{op.Name}' tidak ditemukan.");
                var minutes = ExpectedDuration(op, wc, factor);
                db.Set<Workorder>().Add(new Workorder
                {
                    CompanyId = company, ProductionId = mo.Id, Name = op.Name, WorkcenterId = wc.Id, OperationId = op.Id, ProductId = mo.ProductId,
                    Sequence = op.Sequence, State = first ? "READY" : "PENDING", QtyProduction = mo.ProductQty, DurationExpected = minutes,
                    DatePlannedStart = cursor, DatePlannedFinished = cursor.AddMinutes((double)minutes)
                });
                cursor = cursor.AddMinutes((double)minutes);
                first = false;
            }
            mo.DatePlannedFinished = cursor;
        }
        else mo.DatePlannedFinished ??= mo.DatePlannedStart.AddDays(Math.Max(bom.ProduceDelay, 0));

        if (mo.Name is "New" or "" or "/")
            mo.Name = await SequenceService.NextAsync(db, company, "mrp.production", DateOnly.FromDateTime(mo.DatePlannedStart.UtcDateTime),
                n => db.Set<Production>().AnyAsync(p => p.CompanyId == company && p.Name == n, ct), ct);
        mo.State = "CONFIRMED";
        var checks = await QualityService.GenerateForProductionAsync(db, company, mo,
            db.ChangeTracker.Entries<Workorder>().Select(e => e.Entity).Where(w => w.ProductionId == mo.Id).ToList(), ct);
        await db.SaveChangesAsync(ct);
        var availability = await CheckAvailabilityAsync(db, company, id, ct);
        return $"{mo.Name} dikonfirmasi. {availability}" + (checks > 0 ? $" {checks} quality check dibuat." : "");
    }

    /// <summary>BoM lines × factor; components that are kits (PHANTOM BoM) are exploded into their own components.</summary>
    private static async Task<List<(Guid ProductId, decimal Qty, Guid? OperationId)>> ExplodeAsync(SakaDbContext db, Guid company, Bom bom, decimal factor, int depth, CancellationToken ct)
    {
        if (depth > 10) throw new InvalidOperationException("BoM rekursif (kit di dalam kit terlalu dalam).");
        var result = new List<(Guid, decimal, Guid?)>();
        foreach (var line in bom.Lines.OrderBy(l => l.Sequence))
        {
            var qty = Math.Round(line.ProductQty * factor, 4);
            var kit = await db.Set<Bom>().Include(b => b.Lines)
                .FirstOrDefaultAsync(b => b.CompanyId == company && b.ProductId == line.ProductId && b.BomType == "PHANTOM" && b.Active, ct);
            if (kit is not null && kit.Id != bom.Id)
                result.AddRange(await ExplodeAsync(db, company, kit, qty / (kit.ProductQty > 0 ? kit.ProductQty : 1m), depth + 1, ct));
            else result.Add((line.ProductId, qty, line.OperationId));
        }
        return result;
    }

    public static async Task<string> CheckAvailabilityAsync(SakaDbContext db, Guid company, Guid id, CancellationToken ct)
    {
        var mo = await LoadMoAsync(db, company, id, ct);
        if (!OpenStates.Contains(mo.State)) throw new InvalidOperationException("MO belum dikonfirmasi atau sudah selesai.");
        var wh = mo.WarehouseId ?? await DefaultWarehouseAsync(db, company, ct);
        var ids = mo.Components.Select(c => c.ProductId).ToList();
        var items = await db.Items.Where(i => ids.Contains(i.Id)).ToDictionaryAsync(i => i.Id, ct);
        var stock = await db.StockBalances.Where(s => s.CompanyId == company && s.WarehouseId == wh && ids.Contains(s.ItemId))
            .ToDictionaryAsync(s => s.ItemId, s => s.QtyOnHand, ct);
        var missing = new List<string>();
        foreach (var c in mo.Components.Where(c => !c.IsByproduct))
        {
            if (items.GetValueOrDefault(c.ProductId)?.ItemType != "STORABLE") continue;
            var have = stock.GetValueOrDefault(c.ProductId);
            if (have < c.QtyDemand) missing.Add($"{items[c.ProductId].Name} (butuh {c.QtyDemand:0.##}, ada {have:0.##})");
        }
        mo.ReservationState = missing.Count == 0 ? "ASSIGNED" : "WAITING";
        await db.SaveChangesAsync(ct);
        return missing.Count == 0 ? "Semua komponen tersedia." : "Komponen kurang: " + string.Join(", ", missing) + ".";
    }

    public static async Task<string> CancelAsync(SakaDbContext db, Guid company, Guid id, CancellationToken ct)
    {
        var mo = await LoadMoAsync(db, company, id, ct);
        if (mo.State is "DONE" or "CANCEL") throw new InvalidOperationException("MO yang sudah selesai atau dibatalkan tidak dapat dibatalkan.");
        await CloseLogsAsync(db, company, wo => wo.ProductionId == mo.Id, ct);
        foreach (var wo in mo.Workorders.Where(w => w.State != "DONE")) wo.State = "CANCEL";
        mo.State = "CANCEL";
        mo.ReservationState = "NONE";
        await db.SaveChangesAsync(ct);
        return $"{mo.Name} dibatalkan.";
    }

    /// <summary>Consume components, produce the finished product (and by-products) and post the journal entry.</summary>
    public static async Task<string> MarkDoneAsync(SakaDbContext db, Guid company, Guid user, Guid id, CancellationToken ct)
    {
        var mo = await LoadMoAsync(db, company, id, ct);
        if (mo.State == "DRAFT") await ConfirmAsync(db, company, id, ct);
        if (!OpenStates.Contains(mo.State)) throw new InvalidOperationException("MO ini tidak dapat diselesaikan.");
        if (await QualityService.PendingForProductionAsync(db, mo.Id, null, ct) is > 0 and var pending)
            throw new InvalidOperationException($"Masih ada {pending} quality check yang belum dikerjakan untuk {mo.Name}.");
        var bom = mo.BomId is { } bid ? await db.Set<Bom>().FirstOrDefaultAsync(b => b.Id == bid, ct) : null;
        var wh = mo.WarehouseId ?? await DefaultWarehouseAsync(db, company, ct);
        var branch = await db.Warehouses.Where(w => w.Id == wh).Select(w => w.BranchId).FirstAsync(ct);

        await using var tx = db.Database.CurrentTransaction is null ? await db.Database.BeginTransactionAsync(ct) : null;

        foreach (var wo in mo.Workorders.Where(w => w.State is not ("DONE" or "CANCEL")).OrderBy(w => w.Sequence).ToList())
            await FinishWorkorderAsync(db, company, user, wo, ct);
        var operationCost = mo.Workorders.Where(w => w.State == "DONE").Sum(w => w.Cost);

        var ids = mo.Components.Select(c => c.ProductId).Append(mo.ProductId).ToList();
        var items = await db.Items.Where(i => ids.Contains(i.Id)).ToDictionaryAsync(i => i.Id, ct);
        var defaultInv = await db.ChartOfAccounts.Where(a => a.CompanyId == company && a.Code == "1104-01").Select(a => (Guid?)a.Id).FirstOrDefaultAsync(ct);
        Guid InvAccount(Item it) => it.InventoryAccountId != Guid.Empty ? it.InventoryAccountId
            : defaultInv ?? throw new InvalidOperationException($"Akun persediaan untuk {it.Name} belum diatur.");

        var credits = new Dictionary<Guid, decimal>();
        var debits = new Dictionary<Guid, decimal>();
        void Add(Dictionary<Guid, decimal> d, Guid acc, decimal v) => d[acc] = d.GetValueOrDefault(acc) + v;
        decimal componentCost = 0m, consumableCost = 0m;

        foreach (var c in mo.Components.Where(c => !c.IsByproduct))
        {
            var it = items[c.ProductId];
            if (bom?.Consumption == "STRICT" && c.QtyDone > 0 && c.QtyDone != c.QtyDemand)
                throw new InvalidOperationException($"Konsumsi {it.Name} harus tepat {c.QtyDemand:0.##} (BoM memblokir konsumsi fleksibel).");
            var qty = c.QtyDone > 0 ? c.QtyDone : c.QtyDemand;
            c.QtyDone = qty;
            if (qty <= 0) continue;
            if (it.ItemType != "STORABLE")
            {
                c.UnitCost = it.StandardCost;
                consumableCost += Math.Round(qty * it.StandardCost, 2);
                continue;
            }
            var sb = await db.StockBalances.FirstOrDefaultAsync(s => s.CompanyId == company && s.WarehouseId == wh && s.ItemId == c.ProductId, ct);
            if (sb is null || sb.QtyOnHand < qty)
                throw new InvalidOperationException($"Stok {it.Name} tidak cukup: butuh {qty:0.##}, tersedia {sb?.QtyOnHand ?? 0:0.##}.");
            var value = Math.Round(qty * sb.AverageCost, 2);
            c.UnitCost = sb.AverageCost;
            sb.DeductStock(qty);
            db.StockLedgers.Add(new StockLedger
            {
                CompanyId = company, WarehouseId = wh, ItemId = c.ProductId, ReferenceType = "MRP_CONSUME", ReferenceNo = mo.Name,
                QtyOut = qty, UnitCost = sb.AverageCost, BalanceQty = sb.QtyOnHand
            });
            componentCost += value;
            Add(credits, InvAccount(it), value);
        }

        var overhead = operationCost + consumableCost;
        if (overhead > 0) Add(credits, await OverheadAccountAsync(db, company, ct), overhead);
        var total = componentCost + overhead;

        // by-products take their cost share, the finished product the rest
        var produced = new List<(Item Item, decimal Qty, decimal Value)>();
        decimal shared = 0m;
        foreach (var bp in mo.Components.Where(c => c.IsByproduct))
        {
            var qty = bp.QtyDone > 0 ? bp.QtyDone : bp.QtyDemand;
            bp.QtyDone = qty;
            if (qty <= 0) continue;
            var value = Math.Round(total * bp.CostShare / 100m, 2);
            shared += value;
            bp.UnitCost = Math.Round(value / qty, 4);
            produced.Add((items[bp.ProductId], qty, value));
        }
        if (shared > total) throw new InvalidOperationException("Total cost share by-product melebihi 100%.");
        produced.Insert(0, (items[mo.ProductId], mo.ProductQty, total - shared));

        foreach (var (it, qty, value) in produced)
        {
            var unit = Math.Round(value / qty, 4);
            if (it.ItemType == "STORABLE")
            {
                var sb = await db.StockBalances.FirstOrDefaultAsync(s => s.CompanyId == company && s.WarehouseId == wh && s.ItemId == it.Id, ct);
                if (sb is null) { sb = new StockBalance(company, wh, it.Id, 0m, unit); db.StockBalances.Add(sb); }
                sb.ReceiveStock(qty, unit);
                db.StockLedgers.Add(new StockLedger
                {
                    CompanyId = company, WarehouseId = wh, ItemId = it.Id, ReferenceType = "MRP_PRODUCE", ReferenceNo = mo.Name,
                    QtyIn = qty, UnitCost = unit, BalanceQty = sb.QtyOnHand
                });
            }
            if (value > 0) Add(debits, InvAccount(it), value);
        }

        if (total > 0)
        {
            var je = new JournalEntry(company, branch, $"JRN-MO-{mo.Name}", Today, mo.Name, user, $"Produksi {mo.Name}");
            foreach (var (acc, v) in debits) je.AddLine(acc, v, 0m, $"Produk jadi {mo.Name}");
            foreach (var (acc, v) in credits) je.AddLine(acc, 0m, v, $"Komponen & biaya produksi {mo.Name}");
            je.Post();
            db.JournalEntries.Add(je);
            mo.JournalEntryId = je.Id;
        }

        mo.ComponentCost = componentCost + consumableCost;
        mo.OperationCost = operationCost;
        mo.QtyProduced = mo.ProductQty;
        mo.State = "DONE";
        mo.ReservationState = "NONE";
        mo.DateStart ??= Now;
        mo.DateFinished = Now;
        await db.SaveChangesAsync(ct);
        if (tx is not null) await tx.CommitAsync(ct);
        return $"{mo.Name} selesai: {mo.ProductQty:0.##} unit, biaya Rp {total:N0} (komponen Rp {mo.ComponentCost:N0}, operasi Rp {operationCost:N0}).";
    }

    private static async Task<Guid> OverheadAccountAsync(SakaDbContext db, Guid company, CancellationToken ct)
    {
        var code = await MrpSettings.GetAsync(db, company, MrpSettings.OverheadAccountKey, ct) ?? MrpSettings.DefaultOverheadAccount;
        var acc = await db.ChartOfAccounts.FirstOrDefaultAsync(a => a.CompanyId == company && a.Code == code, ct);
        if (acc is not null) return acc.Id;
        if (code != MrpSettings.DefaultOverheadAccount) throw new InvalidOperationException($"Akun overhead {code} tidak ditemukan.");
        acc = new ChartOfAccount { CompanyId = company, Code = code, Name = "Biaya Overhead Pabrik Dibebankan", AccountType = "EXPENSE" };
        db.ChartOfAccounts.Add(acc);
        return acc.Id;
    }

    // ---------------------------------------------------------------- work orders

    private static async Task<Workorder> LoadWoAsync(SakaDbContext db, Guid company, Guid id, CancellationToken ct) =>
        await db.Set<Workorder>().FirstOrDefaultAsync(w => w.Id == id && w.CompanyId == company, ct)
        ?? throw new InvalidOperationException("Work order tidak ditemukan.");

    private static async Task<decimal> CloseLogsAsync(SakaDbContext db, Guid company, Func<WorkcenterProductivity, bool> filter, CancellationToken ct)
    {
        var open = (await db.Set<WorkcenterProductivity>().Where(l => l.CompanyId == company && l.DateEnd == null).ToListAsync(ct)).Where(filter).ToList();
        decimal minutes = 0m;
        foreach (var l in open)
        {
            l.DateEnd = Now;
            l.Duration = Math.Round((decimal)(l.DateEnd.Value - l.DateStart).TotalMinutes, 2);
            if (l.LossType == "PRODUCTIVE") minutes += l.Duration;
        }
        return minutes;
    }

    public static async Task<string> StartWorkorderAsync(SakaDbContext db, Guid company, Guid user, Guid id, CancellationToken ct)
    {
        var wo = await LoadWoAsync(db, company, id, ct);
        if (wo.State is "DONE" or "CANCEL") throw new InvalidOperationException("Work order sudah selesai.");
        var mo = await db.Set<Production>().FirstAsync(p => p.Id == wo.ProductionId, ct);
        if (!OpenStates.Contains(mo.State)) throw new InvalidOperationException("Konfirmasi MO terlebih dahulu.");
        if (await db.Set<WorkcenterProductivity>().AnyAsync(l => l.WorkorderId == wo.Id && l.DateEnd == null, ct))
            throw new InvalidOperationException("Work order sedang berjalan.");
        db.Set<WorkcenterProductivity>().Add(new WorkcenterProductivity
        {
            CompanyId = company, WorkcenterId = wo.WorkcenterId, WorkorderId = wo.Id, ProductionId = mo.Id, UserId = user == Guid.Empty ? null : user,
            LossType = "PRODUCTIVE", DateStart = Now, Description = "Time tracking"
        });
        wo.State = "PROGRESS";
        wo.DateStart ??= Now;
        if (mo.State == "CONFIRMED") mo.State = "PROGRESS";
        mo.DateStart ??= Now;
        await db.SaveChangesAsync(ct);
        return $"{wo.Name} dimulai.";
    }

    public static async Task<string> PauseWorkorderAsync(SakaDbContext db, Guid company, Guid id, CancellationToken ct)
    {
        var wo = await LoadWoAsync(db, company, id, ct);
        var minutes = await CloseLogsAsync(db, company, l => l.WorkorderId == wo.Id, ct);
        wo.Duration += minutes;
        await db.SaveChangesAsync(ct);
        return $"{wo.Name} dijeda ({wo.Duration:0.#} menit tercatat).";
    }

    public static async Task<string> FinishWorkorderAsync(SakaDbContext db, Guid company, Guid user, Guid id, CancellationToken ct)
    {
        var wo = await LoadWoAsync(db, company, id, ct);
        if (wo.State is "DONE" or "CANCEL") throw new InvalidOperationException("Work order sudah selesai.");
        var mo = await db.Set<Production>().Include(p => p.Workorders).FirstAsync(p => p.Id == wo.ProductionId, ct);
        if (!OpenStates.Contains(mo.State)) throw new InvalidOperationException("Konfirmasi MO terlebih dahulu.");
        if (await QualityService.PendingForProductionAsync(db, mo.Id, wo.Id, ct) is > 0 and var pending)
            throw new InvalidOperationException($"Kerjakan dulu {pending} quality check pada {wo.Name}.");
        await FinishWorkorderAsync(db, company, user, wo, ct);
        if (mo.Workorders.All(w => w.State is "DONE" or "CANCEL")) mo.State = "TO_CLOSE";
        else if (mo.State == "CONFIRMED") mo.State = "PROGRESS";
        await db.SaveChangesAsync(ct);
        return mo.State == "TO_CLOSE" ? $"{wo.Name} selesai. Semua work order selesai — klik Mark as Done pada {mo.Name}." : $"{wo.Name} selesai.";
    }

    /// <summary>Close the time logs; with no time tracked the expected duration is booked.</summary>
    private static async Task FinishWorkorderAsync(SakaDbContext db, Guid company, Guid user, Workorder wo, CancellationToken ct)
    {
        wo.Duration += await CloseLogsAsync(db, company, l => l.WorkorderId == wo.Id, ct);
        if (wo.Duration <= 0)
        {
            wo.Duration = wo.DurationExpected;
            db.Set<WorkcenterProductivity>().Add(new WorkcenterProductivity
            {
                CompanyId = company, WorkcenterId = wo.WorkcenterId, WorkorderId = wo.Id, ProductionId = wo.ProductionId, UserId = user == Guid.Empty ? null : user,
                LossType = "PRODUCTIVE", DateStart = Now.AddMinutes(-(double)wo.DurationExpected), DateEnd = Now, Duration = wo.DurationExpected, Description = "Durasi standar"
            });
        }
        var wc = await db.Set<Workcenter>().FirstAsync(w => w.Id == wo.WorkcenterId, ct);
        wo.Cost = Math.Round(wo.Duration / 60m * wc.CostsHour, 2);
        wo.State = "DONE";
        wo.QtyProduced = wo.QtyProduction;
        wo.DateStart ??= Now;
        wo.DateFinished = Now;
        var next = await db.Set<Workorder>().Where(w => w.ProductionId == wo.ProductionId && w.State == "PENDING" && w.Id != wo.Id)
            .OrderBy(w => w.Sequence).FirstOrDefaultAsync(ct);
        if (next is not null) next.State = "READY";
    }

    public static async Task<string> BlockWorkcenterAsync(SakaDbContext db, Guid company, Guid user, Guid workcenterId, Guid lossId, string? description, CancellationToken ct)
    {
        var loss = await db.Set<ProductivityLoss>().FirstOrDefaultAsync(l => l.Id == lossId && l.CompanyId == company, ct)
                   ?? throw new InvalidOperationException("Alasan blokir tidak ditemukan.");
        if (loss.LossType == "PRODUCTIVE") throw new InvalidOperationException("Pilih alasan yang bukan Productive.");
        foreach (var wo in await db.Set<WorkcenterProductivity>().Where(l => l.WorkcenterId == workcenterId && l.DateEnd == null && l.WorkorderId != null)
                     .Select(l => l.WorkorderId!.Value).Distinct().ToListAsync(ct))
            await PauseWorkorderAsync(db, company, wo, ct);
        db.Set<WorkcenterProductivity>().Add(new WorkcenterProductivity
        {
            CompanyId = company, WorkcenterId = workcenterId, LossId = loss.Id, LossType = loss.LossType, UserId = user == Guid.Empty ? null : user,
            DateStart = Now, Description = description ?? loss.Name
        });
        await db.SaveChangesAsync(ct);
        return $"Work center diblokir: {loss.Name}.";
    }

    public static async Task<string> UnblockWorkcenterAsync(SakaDbContext db, Guid company, Guid workcenterId, CancellationToken ct)
    {
        await CloseLogsAsync(db, company, l => l.WorkcenterId == workcenterId && l.WorkorderId == null, ct);
        await db.SaveChangesAsync(ct);
        return "Blokir work center dibuka.";
    }

    // ---------------------------------------------------------------- unbuild

    public static async Task<string> UnbuildAsync(SakaDbContext db, Guid company, Guid user, Guid id, CancellationToken ct)
    {
        var ub = await db.Set<Unbuild>().FirstOrDefaultAsync(u => u.Id == id && u.CompanyId == company, ct)
                 ?? throw new InvalidOperationException("Unbuild order tidak ditemukan.");
        if (ub.State != "DRAFT") throw new InvalidOperationException("Unbuild order sudah diproses.");
        if (ub.ProductQty <= 0) throw new InvalidOperationException("Quantity harus > 0.");
        var mo = ub.ProductionId is { } mid ? await LoadMoAsync(db, company, mid, ct) : null;
        if (mo is not null && (mo.State != "DONE" || mo.ProductId != ub.ProductId)) throw new InvalidOperationException("MO harus selesai dan untuk produk yang sama.");
        if (mo is not null && ub.ProductQty > mo.QtyProduced) throw new InvalidOperationException("Jumlah unbuild melebihi jumlah yang diproduksi MO.");
        var wh = ub.WarehouseId ?? mo?.WarehouseId ?? await DefaultWarehouseAsync(db, company, ct);
        ub.WarehouseId = wh;

        List<(Guid ProductId, decimal Qty)> parts;
        if (mo is not null)
            parts = mo.Components.Where(c => !c.IsByproduct).Select(c => (c.ProductId, Math.Round(c.QtyDone * ub.ProductQty / mo.QtyProduced, 4))).ToList();
        else
        {
            var bom = await FindBomAsync(db, company, ub.ProductId, ub.BomId, ct) ?? throw new InvalidOperationException("Produk ini belum punya Bill of Materials.");
            ub.BomId = bom.Id;
            parts = (await ExplodeAsync(db, company, bom, ub.ProductQty / (bom.ProductQty > 0 ? bom.ProductQty : 1m), 0, ct)).Select(p => (p.ProductId, p.Qty)).ToList();
        }

        var ids = parts.Select(p => p.ProductId).Append(ub.ProductId).ToList();
        var items = await db.Items.Where(i => ids.Contains(i.Id)).ToDictionaryAsync(i => i.Id, ct);
        var product = items[ub.ProductId];
        var sb = await db.StockBalances.FirstOrDefaultAsync(s => s.CompanyId == company && s.WarehouseId == wh && s.ItemId == ub.ProductId, ct);
        if (sb is null || sb.QtyOnHand < ub.ProductQty)
            throw new InvalidOperationException($"Stok {product.Name} tidak cukup: butuh {ub.ProductQty:0.##}, tersedia {sb?.QtyOnHand ?? 0:0.##}.");

        await using var tx = db.Database.CurrentTransaction is null ? await db.Database.BeginTransactionAsync(ct) : null;
        if (ub.Name is "New" or "" or "/")
            ub.Name = await SequenceService.NextAsync(db, company, "mrp.unbuild", Today, n => db.Set<Unbuild>().AnyAsync(u => u.CompanyId == company && u.Name == n, ct), ct);
        var outValue = Math.Round(ub.ProductQty * sb.AverageCost, 2);
        var outCost = sb.AverageCost;
        sb.DeductStock(ub.ProductQty);
        db.StockLedgers.Add(new StockLedger { CompanyId = company, WarehouseId = wh, ItemId = ub.ProductId, ReferenceType = "MRP_UNBUILD", ReferenceNo = ub.Name, QtyOut = ub.ProductQty, UnitCost = outCost, BalanceQty = sb.QtyOnHand });

        // the finished product's value goes back to the storable components, weighted by their current cost
        var storable = parts.Where(p => p.Qty > 0 && items[p.ProductId].ItemType == "STORABLE").ToList();
        var balances = await db.StockBalances.Where(s => s.CompanyId == company && s.WarehouseId == wh && ids.Contains(s.ItemId)).ToDictionaryAsync(s => s.ItemId, ct);
        decimal Weight((Guid ProductId, decimal Qty) p) =>
            p.Qty * (balances.GetValueOrDefault(p.ProductId)?.AverageCost is > 0 and var avg ? avg : Math.Max(items[p.ProductId].StandardCost, 0.0001m));
        var totalWeight = storable.Sum(Weight);
        var defaultInv = await db.ChartOfAccounts.Where(a => a.CompanyId == company && a.Code == "1104-01").Select(a => (Guid?)a.Id).FirstOrDefaultAsync(ct);
        Guid InvAccount(Item it) => it.InventoryAccountId != Guid.Empty ? it.InventoryAccountId : defaultInv ?? throw new InvalidOperationException("Akun persediaan belum diatur.");

        var branch = await db.Warehouses.Where(w => w.Id == wh).Select(w => w.BranchId).FirstAsync(ct);
        var je = new JournalEntry(company, branch, $"JRN-UB-{ub.Name}", Today, ub.Name, user, $"Unbuild {ub.Name}");
        decimal allocated = 0m;
        for (var i = 0; i < storable.Count; i++)
        {
            var (pid, qty) = storable[i];
            var value = i == storable.Count - 1 ? outValue - allocated : Math.Round(outValue * Weight(storable[i]) / totalWeight, 2);
            allocated += value;
            var unit = Math.Round(value / qty, 4);
            var bal = balances.GetValueOrDefault(pid);
            if (bal is null) { bal = new StockBalance(company, wh, pid, 0m, unit); db.StockBalances.Add(bal); balances[pid] = bal; }
            bal.ReceiveStock(qty, unit);
            db.StockLedgers.Add(new StockLedger { CompanyId = company, WarehouseId = wh, ItemId = pid, ReferenceType = "MRP_UNBUILD", ReferenceNo = ub.Name, QtyIn = qty, UnitCost = unit, BalanceQty = bal.QtyOnHand });
            if (value > 0) je.AddLine(InvAccount(items[pid]), value, 0m, $"Komponen kembali {items[pid].Name}");
        }
        if (storable.Count == 0 && outValue > 0) je.AddLine(await OverheadAccountAsync(db, company, ct), outValue, 0m, "Unbuild tanpa komponen persediaan");
        if (outValue > 0)
        {
            je.AddLine(InvAccount(product), 0m, outValue, $"Unbuild {product.Name}");
            je.Post();
            db.JournalEntries.Add(je);
            ub.JournalEntryId = je.Id;
        }
        ub.State = "DONE";
        ub.DateDone = Today;
        await db.SaveChangesAsync(ct);
        if (tx is not null) await tx.CommitAsync(ct);
        return $"{ub.Name}: {ub.ProductQty:0.##} {product.Name} dibongkar menjadi {storable.Count} komponen.";
    }

    // ---------------------------------------------------------------- bill of materials

    public sealed record BomCost(decimal Components, decimal Operations, decimal PerUnit);

    public static async Task<BomCost> BomCostAsync(SakaDbContext db, Guid company, Bom bom, CancellationToken ct)
    {
        var lines = await ExplodeAsync(db, company, bom, 1m, 0, ct);
        var ids = lines.Select(l => l.ProductId).ToList();
        var costs = await db.Items.Where(i => ids.Contains(i.Id)).ToDictionaryAsync(i => i.Id, i => i.StandardCost, ct);
        var components = lines.Sum(l => Math.Round(l.Qty * costs.GetValueOrDefault(l.ProductId), 2));
        var wcs = await db.Set<Workcenter>().Where(w => w.CompanyId == company).ToDictionaryAsync(w => w.Id, ct);
        var operations = bom.Operations.Where(o => wcs.ContainsKey(o.WorkcenterId))
            .Sum(o => Math.Round(ExpectedDuration(o, wcs[o.WorkcenterId], 1m) / 60m * wcs[o.WorkcenterId].CostsHour, 2));
        var share = bom.Byproducts.Sum(b => b.CostShare);
        var qty = bom.ProductQty > 0 ? bom.ProductQty : 1m;
        return new BomCost(components, operations, Math.Round((components + operations) * (100m - share) / 100m / qty, 2));
    }

    public static async Task<string> ComputeBomPriceAsync(SakaDbContext db, Guid company, Guid bomId, CancellationToken ct)
    {
        var bom = await FindBomAsync(db, company, Guid.Empty, bomId, ct) ?? throw new InvalidOperationException("BoM tidak ditemukan.");
        var cost = await BomCostAsync(db, company, bom, ct);
        var item = await db.Items.FirstAsync(i => i.Id == bom.ProductId, ct);
        item.StandardCost = cost.PerUnit;
        await db.SaveChangesAsync(ct);
        return $"Cost {item.Name} = Rp {cost.PerUnit:N2} per unit (komponen Rp {cost.Components:N0} + operasi Rp {cost.Operations:N0} per {bom.ProductQty:0.##} unit BoM).";
    }

    // ---------------------------------------------------------------- dashboards & planning

    public static async Task<object> OverviewAsync(SakaDbContext db, Guid company, CancellationToken ct)
    {
        var now = Now;
        var since = now.AddDays(-30);
        var wcs = await db.Set<Workcenter>().AsNoTracking().Where(w => w.CompanyId == company && w.Active).OrderBy(w => w.Sequence).ToListAsync(ct);
        var wos = await db.Set<Workorder>().AsNoTracking().Where(w => w.CompanyId == company && w.State != "DONE" && w.State != "CANCEL").ToListAsync(ct);
        var logs = await db.Set<WorkcenterProductivity>().AsNoTracking().Where(l => l.CompanyId == company).ToListAsync(ct);
        logs = logs.Where(l => l.DateEnd == null || l.DateStart >= since).ToList();
        var mos = await db.Set<Production>().AsNoTracking().Where(p => p.CompanyId == company && p.State != "CANCEL")
            .Select(p => new { p.State, p.ReservationState, p.DatePlannedStart, p.DatePlannedFinished, p.DateFinished }).ToListAsync(ct);
        mos = mos.Where(p => p.State != "DONE" || p.DateFinished >= since).ToList();
        return new
        {
            workcenters = wcs.Select(w =>
            {
                var mine = wos.Where(o => o.WorkcenterId == w.Id).ToList();
                var wl = logs.Where(l => l.WorkcenterId == w.Id && l.DateEnd != null).ToList();
                var total = wl.Sum(l => l.Duration);
                var blocked = logs.FirstOrDefault(l => l.WorkcenterId == w.Id && l.DateEnd == null && l.WorkorderId == null);
                return new
                {
                    w.Id, w.Name, w.Code, w.OeeTarget,
                    ready = mine.Count(o => o.State == "READY"), pending = mine.Count(o => o.State == "PENDING"), progress = mine.Count(o => o.State == "PROGRESS"),
                    late = mine.Count(o => o.DatePlannedStart < now && o.State != "PROGRESS"),
                    loadHours = Math.Round(mine.Sum(o => Math.Max(o.DurationExpected - o.Duration, 0m)) / 60m, 1),
                    oee = total > 0 ? Math.Round(wl.Where(l => l.LossType == "PRODUCTIVE").Sum(l => l.Duration) / total * 100m, 1) : (decimal?)null,
                    running = logs.Any(l => l.WorkcenterId == w.Id && l.DateEnd == null && l.WorkorderId != null),
                    blocked = blocked?.Description
                };
            }),
            productions = new
            {
                draft = mos.Count(p => p.State == "DRAFT"), confirmed = mos.Count(p => p.State == "CONFIRMED"), progress = mos.Count(p => p.State == "PROGRESS"),
                toClose = mos.Count(p => p.State == "TO_CLOSE"), late = mos.Count(p => (p.State == "CONFIRMED" && p.DatePlannedStart < now) || (p.State is "PROGRESS" or "CONFIRMED" && p.DatePlannedFinished < now)),
                waiting = mos.Count(p => p.ReservationState == "WAITING"), done30 = mos.Count(p => p.State == "DONE")
            }
        };
    }

    public static async Task<object> OeeAsync(SakaDbContext db, Guid company, DateOnly from, DateOnly to, CancellationToken ct)
    {
        var start = new DateTimeOffset(from.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);
        var end = new DateTimeOffset(to.AddDays(1).ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);
        var logs = (await db.Set<WorkcenterProductivity>().AsNoTracking().Where(l => l.CompanyId == company && l.DateEnd != null).ToListAsync(ct))
            .Where(l => l.DateStart >= start && l.DateStart < end).ToList();
        var wcs = await db.Set<Workcenter>().AsNoTracking().Where(w => w.CompanyId == company).OrderBy(w => w.Sequence).ToListAsync(ct);
        var losses = await db.Set<ProductivityLoss>().AsNoTracking().Where(l => l.CompanyId == company).ToDictionaryAsync(l => l.Id, l => l.Name, ct);
        decimal H(IEnumerable<WorkcenterProductivity> ls) => Math.Round(ls.Sum(l => l.Duration) / 60m, 2);
        return new
        {
            rows = wcs.Select(w =>
            {
                var mine = logs.Where(l => l.WorkcenterId == w.Id).ToList();
                var total = mine.Sum(l => l.Duration);
                return new
                {
                    w.Id, w.Name, w.OeeTarget,
                    productive = H(mine.Where(l => l.LossType == "PRODUCTIVE")), performance = H(mine.Where(l => l.LossType == "PERFORMANCE")),
                    availability = H(mine.Where(l => l.LossType == "AVAILABILITY")), quality = H(mine.Where(l => l.LossType == "QUALITY")),
                    total = Math.Round(total / 60m, 2),
                    oee = total > 0 ? Math.Round(mine.Where(l => l.LossType == "PRODUCTIVE").Sum(l => l.Duration) / total * 100m, 1) : (decimal?)null
                };
            }),
            losses = logs.Where(l => l.LossType != "PRODUCTIVE").GroupBy(l => l.LossId is { } id ? losses.GetValueOrDefault(id, "?") : l.LossType)
                .Select(g => new { reason = g.Key, hours = H(g), count = g.Count() }).OrderByDescending(x => x.hours)
        };
    }

    public static async Task<object> PlanningAsync(SakaDbContext db, Guid company, DateOnly from, DateOnly to, CancellationToken ct)
    {
        var start = new DateTimeOffset(from.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);
        var end = new DateTimeOffset(to.AddDays(1).ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);
        var wos = (await db.Set<Workorder>().AsNoTracking().Where(w => w.CompanyId == company && w.State != "CANCEL").ToListAsync(ct))
            .Where(w => (w.DatePlannedStart ?? w.DateStart) < end && (w.DatePlannedFinished ?? w.DateFinished ?? w.DatePlannedStart) >= start).ToList();
        var moIds = wos.Select(w => w.ProductionId).Distinct().ToList();
        var mos = await db.Set<Production>().AsNoTracking().Where(p => moIds.Contains(p.Id)).ToDictionaryAsync(p => p.Id, ct);
        var pids = mos.Values.Select(m => m.ProductId).Distinct().ToList();
        var products = await db.Items.AsNoTracking().Where(i => pids.Contains(i.Id)).ToDictionaryAsync(i => i.Id, i => i.Name, ct);
        var wcs = await db.Set<Workcenter>().AsNoTracking().Where(w => w.CompanyId == company).ToDictionaryAsync(w => w.Id, w => w.Name, ct);
        return wos.OrderBy(w => w.DatePlannedStart).Select(w => new
        {
            w.Id, w.Name, w.State, w.ProductionId, production = mos[w.ProductionId].Name, product = products.GetValueOrDefault(mos[w.ProductionId].ProductId),
            w.WorkcenterId, workcenter = wcs.GetValueOrDefault(w.WorkcenterId), start = w.DatePlannedStart ?? w.DateStart,
            end = w.DatePlannedFinished ?? w.DateFinished ?? w.DatePlannedStart, w.DurationExpected, w.Duration
        });
    }

    /// <summary>Move a work order (and keep its duration) — used by drag &amp; drop in the planning view.</summary>
    public static async Task<string> RescheduleWorkorderAsync(SakaDbContext db, Guid company, Guid id, DateTimeOffset start, Guid? workcenterId, CancellationToken ct)
    {
        var wo = await LoadWoAsync(db, company, id, ct);
        if (wo.State is "DONE" or "CANCEL") throw new InvalidOperationException("Work order yang selesai tidak dapat dijadwalkan ulang.");
        var minutes = wo.DatePlannedStart is { } s && wo.DatePlannedFinished is { } f ? (f - s).TotalMinutes : (double)wo.DurationExpected;
        wo.DatePlannedStart = start;
        wo.DatePlannedFinished = start.AddMinutes(minutes);
        if (workcenterId is { } wc && await db.Set<Workcenter>().AnyAsync(w => w.Id == wc && w.CompanyId == company, ct)) wo.WorkcenterId = wc;
        await db.SaveChangesAsync(ct);
        return $"{wo.Name} dijadwalkan {start:dd MMM HH:mm}.";
    }

    // ---------------------------------------------------------------- master production schedule

    public static DateOnly WeekStart(DateOnly d) => d.AddDays(-(((int)d.DayOfWeek + 6) % 7));

    public static async Task<(List<DateOnly> Periods, List<MpsRow> Rows)> MpsAsync(SakaDbContext db, Guid company, CancellationToken ct)
    {
        var weeks = await MrpSettings.MpsWeeksAsync(db, company, ct);
        var first = WeekStart(Today);
        var periods = Enumerable.Range(0, weeks).Select(i => first.AddDays(7 * i)).ToList();
        var schedules = await db.Set<ProductionSchedule>().AsNoTracking().Include(s => s.Forecasts).Where(s => s.CompanyId == company).OrderBy(s => s.Sequence).ToListAsync(ct);
        var pids = schedules.Select(s => s.ProductId).ToList();
        var items = await db.Items.AsNoTracking().Where(i => pids.Contains(i.Id)).ToDictionaryAsync(i => i.Id, ct);
        var whs = await db.Warehouses.AsNoTracking().Where(w => w.CompanyId == company).ToDictionaryAsync(w => w.Id, w => w.Name, ct);
        var balances = await db.StockBalances.AsNoTracking().Where(s => s.CompanyId == company && pids.Contains(s.ItemId)).ToListAsync(ct);
        var withBom = await db.Set<Bom>().Where(b => b.CompanyId == company && b.Active && b.BomType == "NORMAL" && pids.Contains(b.ProductId)).Select(b => b.ProductId).Distinct().ToListAsync(ct);
        var mos = await db.Set<Production>().AsNoTracking()
            .Where(p => p.CompanyId == company && pids.Contains(p.ProductId) && (p.State == "DRAFT" || p.State == "CONFIRMED" || p.State == "PROGRESS" || p.State == "TO_CLOSE"))
            .Select(p => new { p.ProductId, p.WarehouseId, p.ProductQty, p.DatePlannedStart }).ToListAsync(ct);
        var horizonEnd = periods[^1].AddDays(7);

        var rows = new List<MpsRow>();
        foreach (var s in schedules)
        {
            if (!items.TryGetValue(s.ProductId, out var item)) continue;
            var onHand = balances.Where(b => b.ItemId == s.ProductId && (s.WarehouseId == null || b.WarehouseId == s.WarehouseId)).Sum(b => b.QtyOnHand);
            var running = onHand;
            var cells = new List<MpsCell>();
            for (var i = 0; i < periods.Count; i++)
            {
                var p0 = periods[i];
                var p1 = p0.AddDays(7);
                var forecast = s.Forecasts.Where(f => f.Date >= p0 && f.Date < p1).Sum(f => f.ForecastQty);
                var incoming = mos.Where(m => m.ProductId == s.ProductId && (s.WarehouseId == null || m.WarehouseId == null || m.WarehouseId == s.WarehouseId))
                    .Where(m => { var d = DateOnly.FromDateTime(m.DatePlannedStart.UtcDateTime); return (i == 0 ? d < p1 : d >= p0 && d < p1) && d < horizonEnd; })
                    .Sum(m => m.ProductQty);
                var projected = running + incoming - forecast;
                var suggested = projected < s.ForecastTargetQty ? s.ForecastTargetQty - projected : 0m;
                if (suggested > 0) suggested = Math.Min(Math.Max(suggested, s.MinToReplenishQty), s.MaxToReplenishQty > 0 ? s.MaxToReplenishQty : decimal.MaxValue);
                running = projected + suggested;
                cells.Add(new MpsCell(p0, forecast, incoming, Math.Round(suggested, 2), Math.Round(running, 2)));
            }
            rows.Add(new MpsRow(s.Id, s.ProductId, $"[{item.Sku}] {item.Name}", s.WarehouseId is { } w ? whs.GetValueOrDefault(w) : null,
                withBom.Contains(s.ProductId), onHand, s.ForecastTargetQty, s.MinToReplenishQty, s.MaxToReplenishQty, cells));
        }
        return (periods, rows);
    }

    public static async Task SetForecastAsync(SakaDbContext db, Guid company, Guid scheduleId, DateOnly date, decimal qty, CancellationToken ct)
    {
        if (qty < 0) throw new InvalidOperationException("Forecast tidak boleh negatif.");
        var s = await db.Set<ProductionSchedule>().Include(x => x.Forecasts).FirstOrDefaultAsync(x => x.Id == scheduleId && x.CompanyId == company, ct)
                ?? throw new InvalidOperationException("Baris MPS tidak ditemukan.");
        var week = WeekStart(date);
        var existing = s.Forecasts.Where(f => WeekStart(f.Date) == week).ToList();
        foreach (var f in existing.Skip(1)) db.Remove(f);
        if (existing.FirstOrDefault() is { } row) { row.Date = week; row.ForecastQty = qty; }
        else db.Set<ProductForecast>().Add(new ProductForecast { CompanyId = company, ScheduleId = s.Id, Date = week, ForecastQty = qty });
        await db.SaveChangesAsync(ct);
    }

    /// <summary>Create (and confirm) manufacturing orders for every week with a suggested replenishment.</summary>
    public static async Task<string> ReplenishAsync(SakaDbContext db, Guid company, Guid scheduleId, CancellationToken ct)
    {
        var (_, rows) = await MpsAsync(db, company, ct);
        var row = rows.FirstOrDefault(r => r.ScheduleId == scheduleId) ?? throw new InvalidOperationException("Baris MPS tidak ditemukan.");
        if (!row.HasBom) throw new InvalidOperationException($"{row.Product} belum punya Bill of Materials; isi kebutuhan lewat Purchase.");
        var schedule = await db.Set<ProductionSchedule>().FirstAsync(s => s.Id == scheduleId, ct);
        var created = new List<string>();
        foreach (var cell in row.Cells.Where(c => c.Suggested > 0))
        {
            var start = cell.Date < Today ? Today : cell.Date;
            var mo = new Production
            {
                CompanyId = company, ProductId = row.ProductId, ProductQty = cell.Suggested, WarehouseId = schedule.WarehouseId, Origin = "MPS",
                DatePlannedStart = new DateTimeOffset(start.ToDateTime(new TimeOnly(8, 0)), TimeSpan.Zero)
            };
            db.Set<Production>().Add(mo);
            await db.SaveChangesAsync(ct);
            await ConfirmAsync(db, company, mo.Id, ct);
            created.Add(mo.Name);
        }
        return created.Count == 0 ? "Tidak ada kebutuhan produksi pada horizon ini." : $"{created.Count} MO dibuat: {string.Join(", ", created)}.";
    }
}
