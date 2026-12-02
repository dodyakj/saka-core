using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Saka.Core.Infrastructure.Persistence;
using Saka.Modules.Accounting.Services;
using Saka.SharedKernel.Security;

namespace Saka.Modules.Inventory;

public sealed record TransferLineInput(Guid? Id, Guid ItemId, decimal Qty, decimal QtyDone);
public sealed record SaveTransferRequest(
    Guid? SourceWarehouseId, Guid? DestWarehouseId, DateOnly? ScheduledDate, string? Notes, List<TransferLineInput>? Lines);
public sealed record ValidateTransferRequest(bool? CreateBackorder);
public sealed record ReturnRequest(List<ReturnLine>? Lines);

/// <summary>
/// Inventory → Operations → Transfers: receipts (in), delivery orders (out) and internal transfers.
/// Display states: draft · waiting (not enough stock) · ready · done · cancel.
/// </summary>
internal static class TransferEndpoints
{
    private static string StockLoc(Warehouse? w) => w is null ? "Stock" : $"{w.Code}/Stock";

    /// <summary>Validate permission: inventory users, or sales/purchase users for their own document type.</summary>
    private static bool CanProcess(ITenantContext t, string kind) =>
        t.HasPermission("inventory.stock.write")
        || (kind == TransferKind.Out && t.HasPermission("sales.delivery.post"))
        || (kind == TransferKind.In && t.HasPermission("purchase.receipt.post"));

    private static IResult Fail(Exception ex) => ex switch
    {
        KeyNotFoundException => Results.NotFound(new { error = ex.Message }),
        BackorderDecisionRequired b => Results.Json(new
        {
            error = b.Message,
            code = "backorder_required",
            lines = b.Lines.Select(l => new { item = l.Item, demand = l.Demand, done = l.Done })
        }, statusCode: StatusCodes.Status409Conflict),
        _ => Results.BadRequest(new { error = ex.Message })
    };

    private sealed record Row(
        string Kind, Guid Id, int RecId, string Number, Guid? PartnerId, string? PartnerName, string? Origin,
        string? SourceModel, Guid? SourceId, string SourceLocation, string DestLocation, DateOnly ScheduledDate,
        DateTimeOffset? DoneAt, string Status, string State, Guid? BackorderOfId, Guid? ReturnOfId, bool IsLate, int LineCount);

    /// <summary>All transfers of the company as list rows (state computed from stock for out/internal).</summary>
    private static async Task<List<Row>> RowsAsync(SakaDbContext db, Guid companyId, CancellationToken ct)
    {
        var whs = await db.Warehouses.Where(w => w.CompanyId == companyId).ToDictionaryAsync(w => w.Id, ct);
        var partners = await db.Partners.Where(p => p.CompanyId == companyId).ToDictionaryAsync(p => p.Id, p => p.Name, ct);
        var stock = (await db.StockBalances.Where(s => s.CompanyId == companyId).ToListAsync(ct))
            .ToDictionary(s => (s.WarehouseId, s.ItemId), s => s.QtyOnHand);
        var services = (await db.Items.Where(i => i.CompanyId == companyId && i.ItemType == "SERVICE").Select(i => i.Id).ToListAsync(ct)).ToHashSet();
        var today = DateOnly.FromDateTime(DateTime.UtcNow);

        string State(string status, bool ready) => status switch
        {
            "POSTED" => "done",
            "CANCELLED" => "cancel",
            _ => ready ? "assigned" : "confirmed"
        };
        bool Available(Guid wh, IEnumerable<(Guid ItemId, decimal Qty)> lines) =>
            lines.All(l => services.Contains(l.ItemId) || stock.GetValueOrDefault((wh, l.ItemId)) >= l.Qty);

        var rows = new List<Row>();
        foreach (var d in await db.DeliveryOrders.Include(x => x.Items).Where(x => x.CompanyId == companyId).ToListAsync(ct))
        {
            var state = State(d.Status, Available(d.WarehouseId, d.Items.Select(l => (l.ItemId, l.Qty))));
            rows.Add(new Row(TransferKind.Out, d.Id, d.RecId, d.Number, d.PartnerId, d.PartnerId is { } p ? partners.GetValueOrDefault(p) : null, d.Origin,
                d.ReturnOfId is null && d.SalesOrderId != Guid.Empty ? "sale.order" : null, d.ReturnOfId is null && d.SalesOrderId != Guid.Empty ? d.SalesOrderId : null,
                StockLoc(whs.GetValueOrDefault(d.WarehouseId)), d.ReturnOfId is null ? "Partners/Customers" : "Partners/Vendors",
                d.DeliveryDate, d.DoneAt, d.Status, state, d.BackorderOfId, d.ReturnOfId,
                state is not ("done" or "cancel") && d.DeliveryDate < today, d.Items.Count));
        }
        foreach (var r in await db.GoodsReceipts.Include(x => x.Items).Where(x => x.CompanyId == companyId).ToListAsync(ct))
        {
            var state = State(r.Status, true);
            rows.Add(new Row(TransferKind.In, r.Id, r.RecId, r.Number, r.PartnerId, r.PartnerId is { } p ? partners.GetValueOrDefault(p) : null, r.Origin,
                r.ReturnOfId is null && r.PurchaseOrderId != Guid.Empty ? "purchase.order" : null, r.ReturnOfId is null && r.PurchaseOrderId != Guid.Empty ? r.PurchaseOrderId : null,
                r.ReturnOfId is null ? "Partners/Vendors" : "Partners/Customers", StockLoc(whs.GetValueOrDefault(r.WarehouseId)),
                r.ReceiptDate, r.DoneAt, r.Status, state, r.BackorderOfId, r.ReturnOfId,
                state is not ("done" or "cancel") && r.ReceiptDate < today, r.Items.Count));
        }
        foreach (var t in await db.InternalTransfers.Include(x => x.Items).Where(x => x.CompanyId == companyId).ToListAsync(ct))
        {
            var state = t.Status == "DRAFT" && t.Items.Count == 0 ? "draft" : State(t.Status, Available(t.SourceWarehouseId, t.Items.Select(l => (l.ItemId, l.Qty))));
            rows.Add(new Row(TransferKind.Internal, t.Id, t.RecId, t.Number, null, null, t.Origin, null, null,
                StockLoc(whs.GetValueOrDefault(t.SourceWarehouseId)), StockLoc(whs.GetValueOrDefault(t.DestWarehouseId)),
                t.ScheduledDate, t.DoneAt, t.Status, state, t.BackorderOfId, null,
                state is not ("done" or "cancel") && t.ScheduledDate < today, t.Items.Count));
        }
        return rows.OrderBy(r => r.State is "done" or "cancel").ThenByDescending(r => r.ScheduledDate).ThenByDescending(r => r.Number).ToList();
    }

    public static void Map(IEndpointRouteBuilder group)
    {
        var g = group.MapGroup("/transfers");

        g.MapGet("/", async (string? kind, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var rows = await RowsAsync(db, tenant.CompanyId, ct);
            if (!string.IsNullOrEmpty(kind)) rows = rows.Where(r => r.Kind == kind).ToList();
            return Results.Ok(rows);
        }).WithMetadata(new RequiresPermissionAttribute("inventory.stock.read"));

        // Inventory Overview: one card per operation type
        g.MapGet("/overview", async (ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var rows = await RowsAsync(db, tenant.CompanyId, ct);
            object Card(string kind, string name)
            {
                var open = rows.Where(r => r.Kind == kind && r.State is not ("done" or "cancel")).ToList();
                return new
                {
                    kind,
                    name,
                    ready = open.Count(r => r.State == "assigned"),
                    waiting = open.Count(r => r.State == "confirmed"),
                    late = open.Count(r => r.IsLate),
                    backorders = open.Count(r => r.BackorderOfId is not null),
                    draft = open.Count(r => r.State == "draft"),
                    done = rows.Count(r => r.Kind == kind && r.State == "done")
                };
            }
            return Results.Ok(new[] { Card(TransferKind.In, "Receipts"), Card(TransferKind.Out, "Delivery Orders"), Card(TransferKind.Internal, "Internal Transfers") });
        }).WithMetadata(new RequiresPermissionAttribute("inventory.stock.read"));

        g.MapGet("/{kind}/{id:guid}", async (string kind, Guid id, ITenantContext tenant, SakaDbContext db, TransferService svc, CancellationToken ct) =>
        {
            if (!TransferKind.IsValid(kind)) return Results.NotFound();
            var row = (await RowsAsync(db, tenant.CompanyId, ct)).FirstOrDefault(r => r.Kind == kind && r.Id == id);
            if (row is null) return Results.NotFound();
            var items = await db.Items.Where(i => i.CompanyId == tenant.CompanyId).ToDictionaryAsync(i => i.Id, ct);
            var stock = (await db.StockBalances.Where(s => s.CompanyId == tenant.CompanyId).ToListAsync(ct))
                .ToDictionary(s => (s.WarehouseId, s.ItemId), s => s.QtyOnHand);

            Guid? sourceWh = null, destWh = null;
            Guid? journalId = null;
            string? notes;
            List<(Guid Id, Guid ItemId, string Name, decimal Qty, decimal Done)> lines;
            switch (kind)
            {
                case TransferKind.Out:
                    var d = await svc.LoadOutAsync(tenant.CompanyId, id, ct);
                    sourceWh = d.WarehouseId; journalId = d.JournalEntryId; notes = d.Notes;
                    lines = d.Items.Select(l => (l.Id, l.ItemId, l.ItemName, l.Qty, l.QtyDone)).ToList();
                    break;
                case TransferKind.In:
                    var r = await svc.LoadInAsync(tenant.CompanyId, id, ct);
                    destWh = r.WarehouseId; journalId = r.JournalEntryId; notes = r.Notes;
                    lines = r.Items.Select(l => (l.Id, l.ItemId, l.ItemName, l.Qty, l.QtyDone)).ToList();
                    break;
                default:
                    var t = await svc.LoadInternalAsync(tenant.CompanyId, id, ct);
                    sourceWh = t.SourceWarehouseId; destWh = t.DestWarehouseId; notes = t.Notes;
                    lines = t.Items.Select(l => (l.Id, l.ItemId, l.ItemName, l.Qty, l.QtyDone)).ToList();
                    break;
            }

            var rows = await RowsAsync(db, tenant.CompanyId, ct);
            var related = rows.Where(x => x.BackorderOfId == id || x.ReturnOfId == id || (row.BackorderOfId == x.Id) || (row.ReturnOfId == x.Id))
                .Select(x => new
                {
                    x.Kind, x.Id, x.Number, x.State,
                    relation = x.BackorderOfId == id ? "backorder" : x.ReturnOfId == id ? "return" : row.BackorderOfId == x.Id ? "backorder_of" : "return_of"
                });
            string? journalNumber = journalId is { } jid ? await db.JournalEntries.Where(j => j.Id == jid).Select(j => j.JournalNumber).FirstOrDefaultAsync(ct) : null;
            string? sourceNumber = row.SourceModel switch
            {
                "sale.order" => await db.SalesOrders.Where(o => o.Id == row.SourceId).Select(o => o.OrderNumber).FirstOrDefaultAsync(ct),
                "purchase.order" => await db.PurchaseOrders.Where(o => o.Id == row.SourceId).Select(o => o.OrderNumber).FirstOrDefaultAsync(ct),
                _ => null
            };
            Dictionary<Guid, decimal>? returnable = null;
            if (row.State == "done" && kind != TransferKind.Internal) returnable = await svc.ReturnableAsync(tenant.CompanyId, kind, id, ct);

            return Results.Ok(new
            {
                row.Kind, row.Id, row.RecId, row.Number, row.PartnerId, row.PartnerName, row.Origin, row.SourceModel, row.SourceId, sourceNumber,
                row.SourceLocation, row.DestLocation, row.ScheduledDate, row.DoneAt, row.Status, row.State, row.IsLate,
                row.BackorderOfId, row.ReturnOfId, sourceWarehouseId = sourceWh, destWarehouseId = destWh, notes,
                journalEntryId = journalId, journalNumber,
                related,
                returnable = returnable?.Select(kv => new { itemId = kv.Key, qty = kv.Value }),
                lines = lines.Select(l =>
                {
                    var it = items.GetValueOrDefault(l.ItemId);
                    return new
                    {
                        id = l.Id, itemId = l.ItemId, sku = it?.Sku ?? "", name = it?.Name ?? l.Name, uom = it?.Uom ?? "PCS",
                        demand = l.Qty, qtyDone = l.Done,
                        available = sourceWh is { } sw ? (it?.ItemType == "SERVICE" ? l.Qty : stock.GetValueOrDefault((sw, l.ItemId))) : (decimal?)null
                    };
                })
            });
        }).WithMetadata(new RequiresPermissionAttribute("inventory.stock.read"));

        // New internal transfer (draft)
        g.MapPost("/internal", async (SaveTransferRequest req, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            if (req.SourceWarehouseId is not { } src || req.DestWarehouseId is not { } dst) return Results.BadRequest(new { error = "Lokasi asal dan tujuan wajib diisi." });
            if (src == dst) return Results.BadRequest(new { error = "Lokasi asal dan tujuan tidak boleh sama." });
            if (await db.Warehouses.CountAsync(w => w.CompanyId == tenant.CompanyId && (w.Id == src || w.Id == dst), ct) != 2)
                return Results.BadRequest(new { error = "Gudang tidak ditemukan." });
            var today = DateOnly.FromDateTime(DateTime.UtcNow);
            var t = new InternalTransfer
            {
                CompanyId = tenant.CompanyId, SourceWarehouseId = src, DestWarehouseId = dst, ScheduledDate = req.ScheduledDate ?? today,
                Notes = req.Notes?.Trim(),
                Number = await SequenceService.NextAsync(db, tenant.CompanyId, "stock.picking.internal", today,
                    n => db.InternalTransfers.AnyAsync(x => x.CompanyId == tenant.CompanyId && x.Number == n, ct), ct)
            };
            var err = await SetInternalLinesAsync(db, tenant.CompanyId, t, req.Lines ?? [], ct);
            if (err is not null) return Results.BadRequest(new { error = err });
            db.InternalTransfers.Add(t);
            await db.SaveChangesAsync(ct);
            return Results.Ok(new { kind = TransferKind.Internal, t.Id, t.Number });
        }).WithMetadata(new RequiresPermissionAttribute("inventory.stock.write"));

        // Save a draft transfer: dates/notes, done quantities (and for internal: locations + lines)
        g.MapPut("/{kind}/{id:guid}", async (string kind, Guid id, SaveTransferRequest req, ITenantContext tenant, SakaDbContext db, TransferService svc, CancellationToken ct) =>
        {
            if (!TransferKind.IsValid(kind)) return Results.NotFound();
            if (!CanProcess(tenant, kind)) return Results.Forbid();
            try
            {
                switch (kind)
                {
                    case TransferKind.Out:
                        var d = await svc.LoadOutAsync(tenant.CompanyId, id, ct);
                        if (d.Status != "DRAFT") return Results.BadRequest(new { error = "Hanya transfer yang belum Done yang bisa diubah." });
                        if (req.ScheduledDate is { } sd) d.DeliveryDate = sd;
                        if (req.Notes is not null) d.Notes = req.Notes.Trim();
                        break;
                    case TransferKind.In:
                        var r = await svc.LoadInAsync(tenant.CompanyId, id, ct);
                        if (r.Status != "DRAFT") return Results.BadRequest(new { error = "Hanya transfer yang belum Done yang bisa diubah." });
                        if (req.ScheduledDate is { } rd) r.ReceiptDate = rd;
                        if (req.Notes is not null) r.Notes = req.Notes.Trim();
                        break;
                    default:
                        var t = await svc.LoadInternalAsync(tenant.CompanyId, id, ct);
                        if (t.Status != "DRAFT") return Results.BadRequest(new { error = "Hanya transfer yang belum Done yang bisa diubah." });
                        if (req.ScheduledDate is { } td) t.ScheduledDate = td;
                        if (req.Notes is not null) t.Notes = req.Notes.Trim();
                        if (req.SourceWarehouseId is { } s) t.SourceWarehouseId = s;
                        if (req.DestWarehouseId is { } ds) t.DestWarehouseId = ds;
                        if (t.SourceWarehouseId == t.DestWarehouseId) return Results.BadRequest(new { error = "Lokasi asal dan tujuan tidak boleh sama." });
                        if (await db.Warehouses.CountAsync(w => w.CompanyId == tenant.CompanyId && (w.Id == t.SourceWarehouseId || w.Id == t.DestWarehouseId), ct) != 2)
                            return Results.BadRequest(new { error = "Gudang tidak ditemukan." });
                        if (req.Lines is not null)
                        {
                            var err = await SetInternalLinesAsync(db, tenant.CompanyId, t, req.Lines, ct);
                            if (err is not null) return Results.BadRequest(new { error = err });
                        }
                        break;
                }
                await db.SaveChangesAsync(ct);
                if (kind != TransferKind.Internal && req.Lines is not null)
                    await svc.SetQuantitiesAsync(tenant.CompanyId, kind, id, req.Lines.Where(l => l.Id is not null).Select(l => new TransferQty(l.Id!.Value, l.QtyDone)).ToList(), ct);
                return Results.Ok(new { ok = true });
            }
            catch (Exception ex) when (ex is InvalidOperationException or KeyNotFoundException) { return Fail(ex); }
        }).WithMetadata(new RequiresPermissionAttribute("inventory.stock.read"));

        g.MapPost("/{kind}/{id:guid}/validate", async (string kind, Guid id, ValidateTransferRequest? req, ITenantContext tenant, TransferService svc, CancellationToken ct) =>
        {
            if (!TransferKind.IsValid(kind)) return Results.NotFound();
            if (!CanProcess(tenant, kind)) return Results.Forbid();
            try
            {
                var backorder = await svc.ValidateAsync(tenant.CompanyId, kind, id, req?.CreateBackorder, tenant.UserId, ct);
                return Results.Ok(new { ok = true, backorderId = backorder });
            }
            catch (Exception ex) when (ex is InvalidOperationException or KeyNotFoundException or BackorderDecisionRequired or ArgumentException) { return Fail(ex); }
        }).WithMetadata(new RequiresPermissionAttribute("inventory.stock.read"));

        g.MapPost("/{kind}/{id:guid}/cancel", async (string kind, Guid id, ITenantContext tenant, TransferService svc, CancellationToken ct) =>
        {
            if (!TransferKind.IsValid(kind)) return Results.NotFound();
            if (!CanProcess(tenant, kind)) return Results.Forbid();
            try
            {
                await svc.CancelAsync(tenant.CompanyId, kind, id, ct);
                return Results.Ok(new { ok = true });
            }
            catch (Exception ex) when (ex is InvalidOperationException or KeyNotFoundException) { return Fail(ex); }
        }).WithMetadata(new RequiresPermissionAttribute("inventory.stock.read"));

        g.MapPost("/{kind}/{id:guid}/return", async (string kind, Guid id, ReturnRequest? req, ITenantContext tenant, TransferService svc, CancellationToken ct) =>
        {
            if (!TransferKind.IsValid(kind)) return Results.NotFound();
            if (!CanProcess(tenant, kind)) return Results.Forbid();
            try
            {
                var (k, newId) = await svc.CreateReturnAsync(tenant.CompanyId, kind, id, req?.Lines, ct);
                return Results.Ok(new { kind = k, id = newId });
            }
            catch (Exception ex) when (ex is InvalidOperationException or KeyNotFoundException) { return Fail(ex); }
        }).WithMetadata(new RequiresPermissionAttribute("inventory.stock.read"));
    }

    private static async Task<string?> SetInternalLinesAsync(SakaDbContext db, Guid companyId, InternalTransfer t, List<TransferLineInput> lines, CancellationToken ct)
    {
        if (lines.Any(l => l.Qty <= 0)) return "Kuantitas harus lebih dari nol.";
        if (lines.Any(l => l.QtyDone < 0)) return "Kuantitas tidak boleh negatif.";
        var ids = lines.Select(l => l.ItemId).Distinct().ToList();
        var items = await db.Items.Where(i => i.CompanyId == companyId && ids.Contains(i.Id)).ToDictionaryAsync(i => i.Id, ct);
        if (items.Count != ids.Count) return "Produk tidak ditemukan.";
        if (items.Values.Any(i => i.ItemType == "SERVICE")) return "Produk jasa (service) tidak punya stok untuk dipindahkan.";
        var keep = lines.Where(l => l.Id is not null).Select(l => l.Id!.Value).ToHashSet();
        foreach (var old in t.Items.Where(l => !keep.Contains(l.Id)).ToList())
        {
            t.Items.Remove(old);
            db.Entry(old).State = EntityState.Deleted;
        }
        foreach (var l in lines)
        {
            var existing = l.Id is { } lid ? t.Items.FirstOrDefault(x => x.Id == lid) : null;
            if (existing is null)
            {
                var nl = new InternalTransferLine { InternalTransferId = t.Id, ItemId = l.ItemId, ItemName = items[l.ItemId].Name, Qty = l.Qty, QtyDone = l.QtyDone };
                t.Items.Add(nl);
                if (db.Entry(t).State != EntityState.Detached && db.Entry(t).State != EntityState.Added) db.Entry(nl).State = EntityState.Added;
            }
            else
            {
                existing.ItemId = l.ItemId;
                existing.ItemName = items[l.ItemId].Name;
                existing.Qty = l.Qty;
                existing.QtyDone = l.QtyDone;
            }
        }
        return null;
    }
}
