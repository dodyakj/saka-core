using Microsoft.EntityFrameworkCore;
using Saka.Core.Infrastructure.Persistence;

namespace Saka.Modules.Accounting.Services;

/// <summary>
/// Quality: control points → quality checks on manufacturing orders (per work order operation) and on
/// receipts / deliveries. Open checks block Mark as Done / work order Done / transfer Validate; a failed
/// check raises a quality alert.
/// </summary>
public static class QualityService
{
    private static DateTimeOffset Now => DateTimeOffset.UtcNow;

    private static bool Applies(QualityPoint p, Guid productId, Guid? categoryId) =>
        (p.ProductId is null || p.ProductId == productId) && (p.ProductCategoryId is null || p.ProductCategoryId == categoryId)
        && (p.Frequency != "RANDOM" || Random.Shared.Next(100) < p.FrequencyPercent);

    private static QualityCheck FromPoint(Guid company, QualityPoint p, Guid productId) => new()
    {
        CompanyId = company, PointId = p.Id, Title = p.Name, ProductId = productId, TestType = p.TestType, Norm = p.Norm,
        ToleranceMin = p.ToleranceMin, ToleranceMax = p.ToleranceMax, NormUnit = p.NormUnit, Note = p.Note, TeamId = p.TeamId
    };

    /// <summary>Create the checks of a confirmed manufacturing order (once per control point).</summary>
    public static async Task<int> GenerateForProductionAsync(SakaDbContext db, Guid company, Production mo, IEnumerable<Workorder> workorders, CancellationToken ct)
    {
        var points = await db.Set<QualityPoint>().Where(p => p.CompanyId == company && p.Active && p.OperationType == "MRP_OPERATION").OrderBy(p => p.Sequence).ToListAsync(ct);
        if (points.Count == 0) return 0;
        var category = await db.Items.Where(i => i.Id == mo.ProductId).Select(i => i.CategoryId).FirstOrDefaultAsync(ct);
        var existing = await db.Set<QualityCheck>().Where(c => c.ProductionId == mo.Id).Select(c => c.PointId).ToListAsync(ct);
        var created = 0;
        foreach (var p in points.Where(p => !existing.Contains(p.Id) && Applies(p, mo.ProductId, category)))
        {
            var c = FromPoint(company, p, mo.ProductId);
            c.ProductionId = mo.Id;
            c.Origin = mo.Name;
            c.LotId = mo.LotProducingId;
            c.WorkorderId = p.OperationId is { } op ? workorders.FirstOrDefault(w => w.OperationId == op)?.Id : null;
            db.Set<QualityCheck>().Add(c);
            created++;
        }
        return created;
    }

    /// <summary>
    /// Receipt / delivery gate: create the checks for the transfer's products (once), save them and return how many are still to do.
    /// </summary>
    public static async Task<int> PickingGateAsync(SakaDbContext db, Guid company, string operationType, string reference, IEnumerable<Guid> productIds, CancellationToken ct)
    {
        var points = await db.Set<QualityPoint>().Where(p => p.CompanyId == company && p.Active && p.OperationType == operationType).OrderBy(p => p.Sequence).ToListAsync(ct);
        if (points.Count == 0) return 0;
        var ids = productIds.Distinct().ToList();
        var categories = await db.Items.Where(i => ids.Contains(i.Id)).ToDictionaryAsync(i => i.Id, i => i.CategoryId, ct);
        var existing = await db.Set<QualityCheck>().Where(c => c.CompanyId == company && c.PickingRef == reference).ToListAsync(ct);
        var added = false;
        foreach (var pid in ids)
            foreach (var p in points.Where(p => !existing.Any(c => c.PointId == p.Id && c.ProductId == pid) && Applies(p, pid, categories.GetValueOrDefault(pid))))
            {
                var c = FromPoint(company, p, pid);
                c.PickingRef = reference;
                c.Origin = reference;
                db.Set<QualityCheck>().Add(c);
                existing.Add(c);
                added = true;
            }
        if (added) await db.SaveChangesAsync(ct);
        return existing.Count(c => c.QualityState == "NONE");
    }

    private static async Task<QualityCheck> LoadAsync(SakaDbContext db, Guid company, Guid id, CancellationToken ct) =>
        await db.Set<QualityCheck>().FirstOrDefaultAsync(c => c.Id == id && c.CompanyId == company, ct)
        ?? throw new InvalidOperationException("Quality check tidak ditemukan.");

    public static Task<string> PassAsync(SakaDbContext db, Guid company, Guid user, Guid id, CancellationToken ct) => DecideAsync(db, company, user, id, true, ct);
    public static Task<string> FailAsync(SakaDbContext db, Guid company, Guid user, Guid id, CancellationToken ct) => DecideAsync(db, company, user, id, false, ct);

    /// <summary>Measure checks: pass when the measured value is within [min, max].</summary>
    public static async Task<string> MeasureAsync(SakaDbContext db, Guid company, Guid user, Guid id, decimal? value, CancellationToken ct)
    {
        var c = await LoadAsync(db, company, id, ct);
        if (c.TestType != "MEASURE") throw new InvalidOperationException("Check ini bukan tipe Measure.");
        if (value is { } v) c.MeasureValue = v;
        var ok = c.MeasureValue >= c.ToleranceMin && c.MeasureValue <= c.ToleranceMax;
        return await DecideAsync(db, company, user, id, ok, ct);
    }

    private static async Task<string> DecideAsync(SakaDbContext db, Guid company, Guid user, Guid id, bool pass, CancellationToken ct)
    {
        var c = await LoadAsync(db, company, id, ct);
        if (c.ProductionId is { } mid && await db.Set<Production>().Where(p => p.Id == mid).Select(p => p.State).FirstOrDefaultAsync(ct) is "DONE" or "CANCEL")
            throw new InvalidOperationException("MO sudah selesai; quality check tidak bisa diubah.");
        c.QualityState = pass ? "PASS" : "FAIL";
        c.UserId = user == Guid.Empty ? null : user;
        c.ControlDate = Now;
        string? alert = null;
        if (!pass && !await db.Set<QualityAlert>().AnyAsync(a => a.CheckId == c.Id, ct)) alert = (await NewAlertAsync(db, company, c, ct)).Name;
        await db.SaveChangesAsync(ct);
        var measured = c.TestType == "MEASURE" ? $" ({c.MeasureValue:0.###} {c.NormUnit}, toleransi {c.ToleranceMin:0.###}–{c.ToleranceMax:0.###})" : "";
        return pass ? $"{c.Name} lulus{measured}." : $"{c.Name} gagal{measured}. " + (alert is null ? "" : "Quality alert dibuat.");
    }

    private static async Task<QualityAlert> NewAlertAsync(SakaDbContext db, Guid company, QualityCheck c, CancellationToken ct)
    {
        var stage = await db.Set<QualityAlertStage>().Where(s => s.CompanyId == company && !s.Done).OrderBy(s => s.Sequence).Select(s => (Guid?)s.Id).FirstOrDefaultAsync(ct);
        var point = c.PointId is { } pid ? await db.Set<QualityPoint>().FirstOrDefaultAsync(p => p.Id == pid, ct) : null;
        var wc = c.WorkorderId is { } wid ? await db.Set<Workorder>().Where(w => w.Id == wid).Select(w => (Guid?)w.WorkcenterId).FirstOrDefaultAsync(ct) : null;
        var a = new QualityAlert
        {
            CompanyId = company, Title = $"Gagal: {c.Title ?? c.Name}", StageId = stage, ProductId = c.ProductId, LotId = c.LotId, CheckId = c.Id,
            TeamId = c.TeamId, UserId = point?.UserId, Origin = c.Origin, WorkcenterId = wc, Priority = "2",
            Description = point?.FailureMessage ?? c.AdditionalNote
        };
        db.Set<QualityAlert>().Add(a);
        await db.SaveChangesAsync(ct); // assigns the QA number
        return a;
    }

    public static async Task<string> CreateAlertAsync(SakaDbContext db, Guid company, Guid checkId, CancellationToken ct)
    {
        var c = await LoadAsync(db, company, checkId, ct);
        var a = await NewAlertAsync(db, company, c, ct);
        return $"{a.Name} dibuat untuk {c.Name}.";
    }

    public static async Task<string> SolveAlertAsync(SakaDbContext db, Guid company, Guid alertId, CancellationToken ct)
    {
        var a = await db.Set<QualityAlert>().FirstOrDefaultAsync(x => x.Id == alertId && x.CompanyId == company, ct)
                ?? throw new InvalidOperationException("Quality alert tidak ditemukan.");
        var done = await db.Set<QualityAlertStage>().Where(s => s.CompanyId == company && s.Done).OrderBy(s => s.Sequence).FirstOrDefaultAsync(ct)
                   ?? throw new InvalidOperationException("Belum ada stage dengan 'Alert Processed'.");
        if (string.IsNullOrWhiteSpace(a.ActionCorrective)) throw new InvalidOperationException("Isi Corrective Action sebelum menandai alert selesai.");
        a.StageId = done.Id;
        a.DateClose = Now;
        await db.SaveChangesAsync(ct);
        return $"{a.Name} selesai ({done.Name}).";
    }

    public static async Task<int> PendingForProductionAsync(SakaDbContext db, Guid productionId, Guid? workorderId, CancellationToken ct) =>
        await db.Set<QualityCheck>().CountAsync(c => c.ProductionId == productionId && c.QualityState == "NONE" && (workorderId == null || c.WorkorderId == workorderId), ct);

    public static async Task<object> OverviewAsync(SakaDbContext db, Guid company, CancellationToken ct)
    {
        var since = Now.AddDays(-30);
        var teams = await db.Set<QualityTeam>().AsNoTracking().Where(t => t.CompanyId == company).OrderBy(t => t.Sequence).ToListAsync(ct);
        var stages = await db.Set<QualityAlertStage>().AsNoTracking().Where(s => s.CompanyId == company).OrderBy(s => s.Sequence).ToListAsync(ct);
        var checks = await db.Set<QualityCheck>().AsNoTracking().Where(c => c.CompanyId == company).Select(c => new { c.TeamId, c.QualityState, c.ControlDate }).ToListAsync(ct);
        var alerts = await db.Set<QualityAlert>().AsNoTracking().Where(a => a.CompanyId == company).Select(a => new { a.TeamId, a.StageId, a.Priority }).ToListAsync(ct);
        var doneStages = stages.Where(s => s.Done).Select(s => s.Id).ToHashSet();
        object Team(Guid? id, string name)
        {
            var tc = checks.Where(c => c.TeamId == id).ToList();
            var decided = tc.Where(c => c.QualityState != "NONE" && c.ControlDate >= since).ToList();
            var ta = alerts.Where(a => a.TeamId == id).ToList();
            return new
            {
                id, name, checksTodo = tc.Count(c => c.QualityState == "NONE"),
                passRate = decided.Count > 0 ? Math.Round(100m * decided.Count(c => c.QualityState == "PASS") / decided.Count, 1) : (decimal?)null,
                failed30 = decided.Count(c => c.QualityState == "FAIL"),
                alertsOpen = ta.Count(a => a.StageId is null || !doneStages.Contains(a.StageId.Value)),
                alertsUrgent = ta.Count(a => (a.StageId is null || !doneStages.Contains(a.StageId.Value)) && a.Priority is "2" or "3"),
                stages = stages.Select(s => new { s.Id, s.Name, s.Done, count = ta.Count(a => a.StageId == s.Id) })
            };
        }
        var rows = teams.Select(t => Team(t.Id, t.Name)).ToList();
        if (checks.Any(c => c.TeamId == null) || alerts.Any(a => a.TeamId == null)) rows.Add(Team(null, "Tanpa tim"));
        return new { teams = rows };
    }
}

/// <summary>
/// PLM: an engineering change order (ECO) copies the bill of materials into a new inactive version, the
/// revision is edited, approved where the stage requires it, then applied (old version archived, new one active).
/// </summary>
public static class PlmService
{
    private static async Task<Eco> LoadAsync(SakaDbContext db, Guid company, Guid id, CancellationToken ct) =>
        await db.Set<Eco>().FirstOrDefaultAsync(e => e.Id == id && e.CompanyId == company, ct)
        ?? throw new InvalidOperationException("ECO tidak ditemukan.");

    private static Task<List<EcoStage>> StagesAsync(SakaDbContext db, Guid company, Guid typeId, CancellationToken ct) =>
        db.Set<EcoStage>().Where(s => s.CompanyId == company && (s.TypeId == null || s.TypeId == typeId)).OrderBy(s => s.Sequence).ToListAsync(ct);

    private static async Task<Bom> LoadBomAsync(SakaDbContext db, Guid id, CancellationToken ct) =>
        await db.Set<Bom>().Include(b => b.Lines).Include(b => b.Operations).Include(b => b.Byproducts).FirstAsync(b => b.Id == id, ct);

    public static async Task<string> StartRevisionAsync(SakaDbContext db, Guid company, Guid id, CancellationToken ct)
    {
        var eco = await LoadAsync(db, company, id, ct);
        if (eco.State != "CONFIRMED") throw new InvalidOperationException("Revisi sudah dimulai atau ECO sudah selesai.");
        var stages = await StagesAsync(db, company, eco.TypeId, ct);
        if (eco.EcoKind == "BOM")
        {
            eco.BomId ??= await db.Set<Bom>().Where(b => b.CompanyId == company && b.ProductId == eco.ProductId && b.Active).OrderBy(b => b.Sequence).Select(b => (Guid?)b.Id).FirstOrDefaultAsync(ct)
                          ?? throw new InvalidOperationException("Produk ini belum punya Bill of Materials aktif.");
            var old = await LoadBomAsync(db, eco.BomId.Value, ct);
            if (old.ProductId != eco.ProductId) throw new InvalidOperationException("BoM bukan untuk produk ECO.");
            var nb = new Bom
            {
                CompanyId = company, ProductId = old.ProductId, Code = old.Code, ProductQty = old.ProductQty, BomType = old.BomType, Consumption = old.Consumption,
                ProduceDelay = old.ProduceDelay, Sequence = old.Sequence, Version = old.Version + 1, PreviousBomId = old.Id, Active = false
            };
            var opMap = new Dictionary<Guid, Guid>();
            foreach (var op in old.Operations)
            {
                var n = new BomOperation { CompanyId = company, BomId = nb.Id, Sequence = op.Sequence, Name = op.Name, WorkcenterId = op.WorkcenterId, TimeCycleManual = op.TimeCycleManual, Note = op.Note };
                opMap[op.Id] = n.Id;
                nb.Operations.Add(n);
            }
            foreach (var l in old.Lines)
                nb.Lines.Add(new BomLine { CompanyId = company, BomId = nb.Id, Sequence = l.Sequence, ProductId = l.ProductId, ProductQty = l.ProductQty, OperationId = l.OperationId is { } o ? opMap.GetValueOrDefault(o) : null });
            foreach (var bp in old.Byproducts)
                nb.Byproducts.Add(new BomByproduct { CompanyId = company, BomId = nb.Id, ProductId = bp.ProductId, ProductQty = bp.ProductQty, CostShare = bp.CostShare });
            db.Set<Bom>().Add(nb);
            eco.NewBomId = nb.Id;
        }
        eco.State = "PROGRESS";
        var first = stages.FirstOrDefault();
        if (eco.StageId is null || eco.StageId == first?.Id) eco.StageId = stages.Skip(1).FirstOrDefault(s => !s.Final)?.Id ?? first?.Id;
        await db.SaveChangesAsync(ct);
        return eco.EcoKind == "BOM" ? $"{eco.Name}: revisi BoM v{(await db.Set<Bom>().Where(b => b.Id == eco.NewBomId).Select(b => b.Version).FirstAsync(ct))} dibuat — ubah komponen di New Bill of Materials." : $"{eco.Name} dimulai.";
    }

    public static async Task<string> ApproveAsync(SakaDbContext db, Guid company, Guid user, Guid id, CancellationToken ct)
    {
        var eco = await LoadAsync(db, company, id, ct);
        if (eco.State is "DONE" or "REJECTED") throw new InvalidOperationException("ECO sudah ditutup.");
        var stage = eco.StageId is { } sid ? await db.Set<EcoStage>().FirstOrDefaultAsync(s => s.Id == sid, ct) : null;
        if (stage?.ApproverId is { } approver && approver != user)
        {
            var who = await db.Users.Where(u => u.Id == approver).Select(u => u.FullName).FirstOrDefaultAsync(ct);
            throw new InvalidOperationException($"Stage {stage.Name} harus disetujui oleh {who ?? "approver"}.");
        }
        eco.ApprovedById = user == Guid.Empty ? null : user;
        eco.ApprovedStageId = eco.StageId;
        eco.ApprovalDate = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);
        return $"{eco.Name} disetujui.";
    }

    /// <summary>Human-readable diff between the current BoM and the revision.</summary>
    public static async Task<List<string>> ChangesAsync(SakaDbContext db, Eco eco, CancellationToken ct)
    {
        if (eco.BomId is null || eco.NewBomId is null) return [];
        var a = await LoadBomAsync(db, eco.BomId.Value, ct);
        var b = await LoadBomAsync(db, eco.NewBomId.Value, ct);
        var ids = a.Lines.Select(l => l.ProductId).Concat(b.Lines.Select(l => l.ProductId)).Distinct().ToList();
        var names = await db.Items.Where(i => ids.Contains(i.Id)).ToDictionaryAsync(i => i.Id, i => $"[{i.Sku}] {i.Name}", ct);
        var wcs = await db.Set<Workcenter>().Where(w => w.CompanyId == eco.CompanyId).ToDictionaryAsync(w => w.Id, w => w.Name, ct);
        var o = new List<string>();
        var qa = a.Lines.GroupBy(l => l.ProductId).ToDictionary(g => g.Key, g => g.Sum(l => l.ProductQty));
        var qb = b.Lines.GroupBy(l => l.ProductId).ToDictionary(g => g.Key, g => g.Sum(l => l.ProductQty));
        foreach (var pid in ids)
        {
            var (x, y) = (qa.GetValueOrDefault(pid), qb.GetValueOrDefault(pid));
            if (x == y) continue;
            o.Add(x == 0 ? $"+ Komponen {names[pid]} × {y:0.###}" : y == 0 ? $"− Komponen {names[pid]} (sebelumnya × {x:0.###})" : $"~ Komponen {names[pid]}: {x:0.###} → {y:0.###}");
        }
        foreach (var op in b.Operations.Where(n => !a.Operations.Any(p => p.Name == n.Name))) o.Add($"+ Operasi {op.Name} @ {wcs.GetValueOrDefault(op.WorkcenterId)} ({op.TimeCycleManual:0.#} menit)");
        foreach (var op in a.Operations.Where(p => !b.Operations.Any(n => n.Name == p.Name))) o.Add($"− Operasi {op.Name}");
        foreach (var op in b.Operations)
            if (a.Operations.FirstOrDefault(p => p.Name == op.Name) is { } prev && (prev.TimeCycleManual != op.TimeCycleManual || prev.WorkcenterId != op.WorkcenterId))
                o.Add($"~ Operasi {op.Name}: {prev.TimeCycleManual:0.#} menit @ {wcs.GetValueOrDefault(prev.WorkcenterId)} → {op.TimeCycleManual:0.#} menit @ {wcs.GetValueOrDefault(op.WorkcenterId)}");
        if (a.ProductQty != b.ProductQty) o.Add($"~ Quantity BoM: {a.ProductQty:0.###} → {b.ProductQty:0.###}");
        return o;
    }

    public static async Task<string> ShowChangesAsync(SakaDbContext db, Guid company, Guid id, CancellationToken ct)
    {
        var eco = await LoadAsync(db, company, id, ct);
        if (eco.NewBomId is null) return "Belum ada revisi BoM — klik Start Revision.";
        var changes = await ChangesAsync(db, eco, ct);
        eco.ChangeSummary = changes.Count == 0 ? "Belum ada perubahan." : string.Join("\n", changes);
        await db.SaveChangesAsync(ct);
        return changes.Count == 0 ? "Revisi belum berbeda dari BoM saat ini." : string.Join("; ", changes);
    }

    public static async Task<string> ApplyAsync(SakaDbContext db, Guid company, Guid id, CancellationToken ct)
    {
        var eco = await LoadAsync(db, company, id, ct);
        if (eco.State != "PROGRESS") throw new InvalidOperationException("Mulai revisi terlebih dahulu (Start Revision).");
        var stages = await StagesAsync(db, company, eco.TypeId, ct);
        var stage = stages.FirstOrDefault(s => s.Id == eco.StageId);
        if (stage is null || !stage.AllowApply)
            throw new InvalidOperationException($"Perubahan hanya bisa diterapkan di stage {string.Join(" / ", stages.Where(s => s.AllowApply).Select(s => s.Name))}.");
        if (stage.ApproverId is not null && eco.ApprovedStageId != stage.Id) throw new InvalidOperationException($"ECO harus disetujui di stage {stage.Name} terlebih dahulu.");
        if (eco.Effectivity == "DATE" && eco.EffectivityDate > DateOnly.FromDateTime(DateTime.UtcNow))
            throw new InvalidOperationException($"Effective date {eco.EffectivityDate:dd/MM/yyyy} belum tercapai.");
        if (eco.EcoKind == "BOM")
        {
            if (eco.NewBomId is null || eco.BomId is null) throw new InvalidOperationException("ECO ini belum punya revisi BoM.");
            var changes = await ChangesAsync(db, eco, ct);
            eco.ChangeSummary = changes.Count == 0 ? "Tidak ada perubahan." : string.Join("\n", changes);
            var old = await db.Set<Bom>().FirstAsync(b => b.Id == eco.BomId, ct);
            var nb = await db.Set<Bom>().FirstAsync(b => b.Id == eco.NewBomId, ct);
            old.Active = false;
            nb.Active = true;
        }
        eco.State = "DONE";
        eco.StageId = stages.FirstOrDefault(s => s.Final)?.Id ?? eco.StageId;
        await db.SaveChangesAsync(ct);
        return eco.EcoKind == "BOM" ? $"{eco.Name} diterapkan: BoM baru aktif, versi lama diarsipkan." : $"{eco.Name} selesai.";
    }

    public static async Task<string> RejectAsync(SakaDbContext db, Guid company, Guid id, CancellationToken ct)
    {
        var eco = await LoadAsync(db, company, id, ct);
        if (eco.State is "DONE" or "REJECTED") throw new InvalidOperationException("ECO sudah ditutup.");
        if (eco.NewBomId is { } nid && await db.Set<Bom>().FirstOrDefaultAsync(b => b.Id == nid && !b.Active, ct) is { } draft
            && !await db.Set<Production>().AnyAsync(p => p.BomId == nid, ct))
        {
            db.Remove(draft);
            eco.NewBomId = null;
        }
        eco.State = "REJECTED";
        await db.SaveChangesAsync(ct);
        return $"{eco.Name} ditolak.";
    }

    public static async Task<object> OverviewAsync(SakaDbContext db, Guid company, CancellationToken ct)
    {
        var types = await db.Set<EcoType>().AsNoTracking().Where(t => t.CompanyId == company).OrderBy(t => t.Sequence).ToListAsync(ct);
        var stages = await db.Set<EcoStage>().AsNoTracking().Where(s => s.CompanyId == company).OrderBy(s => s.Sequence).ToListAsync(ct);
        var ecos = await db.Set<Eco>().AsNoTracking().Where(e => e.CompanyId == company).Select(e => new { e.TypeId, e.StageId, e.State, e.Priority, e.ApprovedStageId }).ToListAsync(ct);
        return types.Select(t =>
        {
            var mine = ecos.Where(e => e.TypeId == t.Id).ToList();
            var ts = stages.Where(s => s.TypeId == null || s.TypeId == t.Id).ToList();
            return new
            {
                t.Id, t.Name,
                todo = mine.Count(e => e.State == "CONFIRMED"), progress = mine.Count(e => e.State == "PROGRESS"), done = mine.Count(e => e.State == "DONE"),
                urgent = mine.Count(e => e.State is "CONFIRMED" or "PROGRESS" && e.Priority == "1"),
                toApprove = mine.Count(e => e.State == "PROGRESS" && ts.Any(s => s.Id == e.StageId && s.ApproverId != null) && e.ApprovedStageId != e.StageId),
                stages = ts.Select(s => new { s.Id, s.Name, count = mine.Count(e => e.StageId == s.Id && e.State is not ("DONE" or "REJECTED")) })
            };
        });
    }
}
