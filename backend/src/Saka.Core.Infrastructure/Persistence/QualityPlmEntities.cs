using Microsoft.EntityFrameworkCore;
using Saka.SharedKernel.Orm;

namespace Saka.Core.Infrastructure.Persistence;

// ==========================================
// Quality (SAKA Prime): control points generate quality checks on manufacturing orders and
// receipts / deliveries; failed checks raise quality alerts.
// PLM (SAKA Prime): engineering change orders (ECO) revise a bill of materials and apply the new version.
// Part of the "mrp" module; state changes go through QualityService / PlmService (/api/mrp/quality, /api/mrp/eco).
// ==========================================

[SakaModel("quality.alert.team", "Quality Team", Order = "Sequence", ReadPermission = MrpPerm.R, WritePermission = MrpPerm.W, AllowGenericWrite = true)]
public sealed class QualityTeam
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Team", Required = true)] public string Name { get; set; } = string.Empty;
    [Integer("Sequence")] public int Sequence { get; set; } = 10;
    [Char("Email Alias", Help = "Alamat email tim untuk menerima alert (informasi)")] public string? AliasEmail { get; set; }
}

[SakaModel("quality.alert.stage", "Quality Alert Stage", Order = "Sequence", ReadPermission = MrpPerm.R, WritePermission = MrpPerm.W, AllowGenericWrite = true)]
public sealed class QualityAlertStage
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Stage", Required = true)] public string Name { get; set; } = string.Empty;
    [Integer("Sequence")] public int Sequence { get; set; } = 10;
    [Boolean("Folded")] public bool Folded { get; set; }
    [Boolean("Alert Processed", Help = "Alert di stage ini dianggap selesai")] public bool Done { get; set; }
}

[SakaModel("quality.tag", "Quality Tag", Order = "Name", ReadPermission = MrpPerm.R, WritePermission = MrpPerm.W, AllowGenericWrite = true)]
public sealed class QualityTag
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Tag", Required = true)] public string Name { get; set; } = string.Empty;
    [Integer("Color")] public int Color { get; set; }
}

[SakaModel("quality.point", "Control Point", Order = "Sequence", ReadPermission = MrpPerm.R, WritePermission = MrpPerm.W, AllowGenericWrite = true)]
public sealed class QualityPoint
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Title", Required = true)] public string Name { get; set; } = string.Empty;
    [Integer("Sequence")] public int Sequence { get; set; } = 10;
    [Selection("Operation", "MRP_OPERATION:Manufacturing", "INCOMING:Receipt", "OUTGOING:Delivery", Required = true)] public string OperationType { get; set; } = "MRP_OPERATION";
    [Many2One("product.product", "Product", OnDelete = "cascade", Help = "Kosong = semua produk")] public Guid? ProductId { get; set; }
    [Many2One("product.category", "Product Category", OnDelete = "set null", Help = "Kosong = semua kategori")] public Guid? ProductCategoryId { get; set; }
    [Many2One("mrp.routing.workcenter", "Work Order Operation", OnDelete = "set null", Help = "Untuk manufaktur: check muncul di work order operasi ini")] public Guid? OperationId { get; set; }
    [Selection("Type", "PASS_FAIL:Pass - Fail", "MEASURE:Measure", "INSTRUCTIONS:Instructions", Required = true)] public string TestType { get; set; } = "PASS_FAIL";
    [Float("Norm")] public decimal Norm { get; set; }
    [Float("Tolerance Min")] public decimal ToleranceMin { get; set; }
    [Float("Tolerance Max")] public decimal ToleranceMax { get; set; }
    [Char("Unit of Measure")] public string? NormUnit { get; set; } = "mm";
    [Selection("Control Frequency", "ALL:All Operations", "RANDOM:Randomly", Required = true)] public string Frequency { get; set; } = "ALL";
    [Float("Random Percentage", Help = "Untuk frekuensi Randomly: persentase operasi yang diperiksa")] public decimal FrequencyPercent { get; set; } = 100m;
    [Many2One("quality.alert.team", "Team", OnDelete = "set null")] public Guid? TeamId { get; set; }
    [Many2One("res.users", "Responsible", OnDelete = "set null")] public Guid? UserId { get; set; }
    [Text("Instructions")] public string? Note { get; set; }
    [Text("Message If Failure")] public string? FailureMessage { get; set; }
    [Boolean("Active")] public bool Active { get; set; } = true;
}

[SakaModel("quality.check", "Quality Check", RecName = nameof(Name), Order = "Name desc", ReadPermission = MrpPerm.R, WritePermission = MrpPerm.W, AllowGenericWrite = true)]
public sealed class QualityCheck
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Reference", Readonly = true, Copy = false)] public string Name { get; set; } = "New";
    [Many2One("quality.point", "Control Point", OnDelete = "set null")] public Guid? PointId { get; set; }
    [Char("Title")] public string? Title { get; set; }
    [Many2One("product.product", "Product", OnDelete = "restrict")] public Guid? ProductId { get; set; }
    [Many2One("stock.lot", "Lot/Serial", OnDelete = "set null")] public Guid? LotId { get; set; }
    [Selection("Type", "PASS_FAIL:Pass - Fail", "MEASURE:Measure", "INSTRUCTIONS:Instructions", Required = true)] public string TestType { get; set; } = "PASS_FAIL";
    [Selection("Status", "NONE:To do", "PASS:Passed", "FAIL:Failed", Readonly = true, Tracking = true)] public string QualityState { get; set; } = "NONE";
    [Float("Measure", Help = "Isi hasil ukur lalu klik Measure")] public decimal MeasureValue { get; set; }
    [Float("Norm", Readonly = true)] public decimal Norm { get; set; }
    [Float("Tolerance Min", Readonly = true)] public decimal ToleranceMin { get; set; }
    [Float("Tolerance Max", Readonly = true)] public decimal ToleranceMax { get; set; }
    [Char("Unit", Readonly = true)] public string? NormUnit { get; set; }
    [Text("Instructions", Readonly = true)] public string? Note { get; set; }
    [Text("Notes")] public string? AdditionalNote { get; set; }
    [Char("Source Document")] public string? Origin { get; set; }
    [Many2One("mrp.production", "Manufacturing Order", OnDelete = "cascade")] public Guid? ProductionId { get; set; }
    [Many2One("mrp.workorder", "Work Order", OnDelete = "set null")] public Guid? WorkorderId { get; set; }
    [Char("Transfer", Readonly = true, Help = "Nomor receipt / delivery")] public string? PickingRef { get; set; }
    [Many2One("quality.alert.team", "Team", OnDelete = "set null")] public Guid? TeamId { get; set; }
    [Many2One("res.users", "Checked By", Readonly = true, OnDelete = "set null")] public Guid? UserId { get; set; }
    [Datetime("Checked on", Readonly = true)] public DateTimeOffset? ControlDate { get; set; }
}

[SakaModel("quality.alert", "Quality Alert", RecName = nameof(Name), Order = "Name desc", ReadPermission = MrpPerm.R, WritePermission = MrpPerm.W, AllowGenericWrite = true)]
public sealed class QualityAlert
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Reference", Readonly = true, Copy = false)] public string Name { get; set; } = "New";
    [Char("Title", Required = true)] public string Title { get; set; } = string.Empty;
    [Many2One("quality.alert.stage", "Stage", OnDelete = "restrict", Tracking = true)] public Guid? StageId { get; set; }
    [Many2One("product.product", "Product", OnDelete = "set null")] public Guid? ProductId { get; set; }
    [Many2One("stock.lot", "Lot/Serial", OnDelete = "set null")] public Guid? LotId { get; set; }
    [Many2One("quality.check", "Quality Check", OnDelete = "set null")] public Guid? CheckId { get; set; }
    [Many2One("mrp.workcenter", "Work Center", OnDelete = "set null")] public Guid? WorkcenterId { get; set; }
    [Many2One("quality.alert.team", "Team", OnDelete = "set null")] public Guid? TeamId { get; set; }
    [Many2One("res.users", "Responsible", OnDelete = "set null")] public Guid? UserId { get; set; }
    [Selection("Priority", "0:Normal", "1:Low", "2:High", "3:Very High")] public string Priority { get; set; } = "0";
    [Selection("Root Cause", "WORKMANSHIP:Work Operation", "EQUIPMENT:Equipment", "MATERIAL:Material", "OTHER:Other")] public string? RootCause { get; set; }
    [Char("Source Document")] public string? Origin { get; set; }
    [Text("Description")] public string? Description { get; set; }
    [Text("Corrective Action")] public string? ActionCorrective { get; set; }
    [Text("Preventive Action")] public string? ActionPreventive { get; set; }
    [Datetime("Date Assigned", Readonly = true)] public DateTimeOffset DateAssign { get; set; } = DateTimeOffset.UtcNow;
    [Datetime("Date Closed", Readonly = true, Copy = false)] public DateTimeOffset? DateClose { get; set; }
}

[SakaModel("mrp.eco.type", "ECO Type", Order = "Sequence", ReadPermission = MrpPerm.R, WritePermission = MrpPerm.W, AllowGenericWrite = true)]
public sealed class EcoType
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Type", Required = true)] public string Name { get; set; } = string.Empty;
    [Integer("Sequence")] public int Sequence { get; set; } = 10;
}

[SakaModel("mrp.eco.stage", "ECO Stage", Order = "Sequence", ReadPermission = MrpPerm.R, WritePermission = MrpPerm.W, AllowGenericWrite = true)]
public sealed class EcoStage
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Stage", Required = true)] public string Name { get; set; } = string.Empty;
    [Integer("Sequence")] public int Sequence { get; set; } = 10;
    [Many2One("mrp.eco.type", "ECO Type", OnDelete = "cascade", Help = "Kosong = berlaku untuk semua tipe")] public Guid? TypeId { get; set; }
    [Boolean("Allow to Apply Changes", Help = "Perubahan ECO boleh diterapkan di stage ini")] public bool AllowApply { get; set; }
    [Boolean("Final Stage", Help = "ECO yang diterapkan dipindah ke stage ini")] public bool Final { get; set; }
    [Many2One("res.users", "Approver", OnDelete = "set null", Help = "Bila diisi, ECO harus disetujui user ini sebelum lewat stage ini")] public Guid? ApproverId { get; set; }
    [Boolean("Folded")] public bool Folded { get; set; }
}

[SakaModel("mrp.eco.tag", "ECO Tag", Order = "Name", ReadPermission = MrpPerm.R, WritePermission = MrpPerm.W, AllowGenericWrite = true)]
public sealed class EcoTag
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Tag", Required = true)] public string Name { get; set; } = string.Empty;
    [Integer("Color")] public int Color { get; set; }
}

[SakaModel("mrp.eco", "Engineering Change Order", RecName = nameof(Name), Order = "Name desc", ReadPermission = MrpPerm.R, WritePermission = MrpPerm.W, AllowGenericWrite = true)]
public sealed class Eco
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Reference", Readonly = true, Copy = false)] public string Name { get; set; } = "New";
    [Char("Description", Required = true)] public string Title { get; set; } = string.Empty;
    [Many2One("mrp.eco.type", "Type", Required = true, OnDelete = "restrict")] public Guid TypeId { get; set; }
    [Many2One("mrp.eco.stage", "Stage", OnDelete = "restrict", Tracking = true)] public Guid? StageId { get; set; }
    [Selection("Apply on", "BOM:Bill of Materials", "PRODUCT:Product Only", Required = true)] public string EcoKind { get; set; } = "BOM";
    [Many2One("product.product", "Product", Required = true, OnDelete = "restrict")] public Guid ProductId { get; set; }
    [Many2One("mrp.bom", "Bill of Materials", OnDelete = "set null", Help = "BoM yang direvisi")] public Guid? BomId { get; set; }
    [Many2One("mrp.bom", "New Bill of Materials", Readonly = true, Copy = false, OnDelete = "set null", Help = "Revisi yang sedang dikerjakan; edit komponen di sini")] public Guid? NewBomId { get; set; }
    [Selection("Status", "CONFIRMED:To Do", "PROGRESS:In Progress", "DONE:Done", "REJECTED:Rejected", Readonly = true, Tracking = true)] public string State { get; set; } = "CONFIRMED";
    [Selection("Effective", "ASAP:As soon as possible", "DATE:At Date")] public string Effectivity { get; set; } = "ASAP";
    [Date("Effective Date")] public DateOnly? EffectivityDate { get; set; }
    [Selection("Priority", "0:Normal", "1:Urgent")] public string Priority { get; set; } = "0";
    [Many2One("res.users", "Responsible", OnDelete = "set null")] public Guid? UserId { get; set; }
    [Many2One("res.users", "Approved By", Readonly = true, Copy = false, OnDelete = "set null")] public Guid? ApprovedById { get; set; }
    [Many2One("mrp.eco.stage", "Approved Stage", Readonly = true, Copy = false, OnDelete = "set null")] public Guid? ApprovedStageId { get; set; }
    [Datetime("Approval Date", Readonly = true, Copy = false)] public DateTimeOffset? ApprovalDate { get; set; }
    [Text("Note")] public string? Note { get; set; }
    [Text("Changes", Readonly = true, Copy = false)] public string? ChangeSummary { get; set; }
}

public static class QualityPlmModels
{
    public static readonly (Type Type, string Table)[] Tables =
    [
        (typeof(QualityTeam), "quality_teams"), (typeof(QualityAlertStage), "quality_alert_stages"), (typeof(QualityTag), "quality_tags"),
        (typeof(QualityPoint), "quality_points"), (typeof(QualityCheck), "quality_checks"), (typeof(QualityAlert), "quality_alerts"),
        (typeof(EcoType), "eco_types"), (typeof(EcoStage), "eco_stages"), (typeof(EcoTag), "eco_tags"), (typeof(Eco), "ecos")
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
        mb.Entity<QualityCheck>().HasIndex(x => new { x.ProductionId, x.QualityState });
        mb.Entity<QualityCheck>().HasIndex(x => x.PickingRef);
    }

    /// <summary>Default team, alert stages, ECO type and stages (once per company).</summary>
    public static async Task EnsureDefaultsAsync(SakaDbContext db, Guid companyId, CancellationToken ct = default)
    {
        var changed = false;
        if (!await db.Set<QualityTeam>().AnyAsync(t => t.CompanyId == companyId, ct))
        {
            db.Set<QualityTeam>().Add(new QualityTeam { CompanyId = companyId, Name = "Main Quality Team", Sequence = 1 });
            changed = true;
        }
        if (!await db.Set<QualityAlertStage>().AnyAsync(s => s.CompanyId == companyId, ct))
        {
            var seq = 1;
            foreach (var (name, done) in new[] { ("New", false), ("Confirmed", false), ("Action Proposed", false), ("Solved", true) })
                db.Set<QualityAlertStage>().Add(new QualityAlertStage { CompanyId = companyId, Name = name, Sequence = seq++, Done = done, Folded = done });
            changed = true;
        }
        if (!await db.Set<EcoType>().AnyAsync(t => t.CompanyId == companyId, ct))
        {
            db.Set<EcoType>().Add(new EcoType { CompanyId = companyId, Name = "Engineering Changes", Sequence = 1 });
            var seq = 1;
            foreach (var (name, apply, final) in new[] { ("New", false, false), ("In Progress", false, false), ("Approval", true, false), ("Done", false, true) })
                db.Set<EcoStage>().Add(new EcoStage { CompanyId = companyId, Name = name, Sequence = seq++, AllowApply = apply, Final = final, Folded = final });
            changed = true;
        }
        if (changed) await db.SaveChangesAsync(ct);
    }
}
