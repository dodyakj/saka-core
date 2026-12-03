using Microsoft.EntityFrameworkCore;
using Saka.Core.Infrastructure.Persistence;

namespace Saka.Modules.Accounting.Services;

/// <summary>Kind of transfer (operation type): receipt, delivery or internal.</summary>
public static class TransferKind
{
    public const string In = "in";
    public const string Out = "out";
    public const string Internal = "internal";
    public static bool IsValid(string k) => k is In or Out or Internal;
}

public sealed record TransferQty(Guid LineId, decimal QtyDone);
public sealed record ReturnLine(Guid ItemId, decimal Qty);

/// <summary>Raised when validating a partial transfer without saying whether to create a backorder.</summary>
public sealed class BackorderDecisionRequired(IReadOnlyList<(string Item, decimal Demand, decimal Done)> lines)
    : Exception("Sebagian kuantitas belum diproses. Buat backorder untuk sisanya?")
{
    public IReadOnlyList<(string Item, decimal Demand, decimal Done)> Lines { get; } = lines;
}

/// <summary>
/// Transfers (receipts, delivery orders, internal transfers): done quantities, validate with or without backorder,
/// cancel and returns. Stock/journal posting for receipts and deliveries goes through the posting services.
/// </summary>
public sealed class TransferService(SakaDbContext db, DeliveryPostingService deliveries, ReceiptPostingService receipts)
{
    private static DateOnly Today => DateOnly.FromDateTime(DateTime.UtcNow);

    // ------------------------------------------------------------------ quantities

    public async Task SetQuantitiesAsync(Guid companyId, string kind, Guid id, IReadOnlyList<TransferQty> qtys, CancellationToken ct)
    {
        if (qtys.Any(q => q.QtyDone < 0)) throw new InvalidOperationException("Kuantitas tidak boleh negatif.");
        var map = qtys.ToDictionary(q => q.LineId, q => q.QtyDone);
        switch (kind)
        {
            case TransferKind.Out:
                var d = await LoadOutAsync(companyId, id, ct);
                EnsureOpen(d.Status);
                foreach (var l in d.Items) if (map.TryGetValue(l.Id, out var v)) l.QtyDone = v;
                break;
            case TransferKind.In:
                var r = await LoadInAsync(companyId, id, ct);
                EnsureOpen(r.Status);
                foreach (var l in r.Items) if (map.TryGetValue(l.Id, out var v)) l.QtyDone = v;
                break;
            default:
                var t = await LoadInternalAsync(companyId, id, ct);
                EnsureOpen(t.Status);
                foreach (var l in t.Items) if (map.TryGetValue(l.Id, out var v)) l.QtyDone = v;
                break;
        }
        await db.SaveChangesAsync(ct);
    }

    // ------------------------------------------------------------------ validate

    /// <summary>
    /// Validate: nothing picked → full demand. Partly picked → <paramref name="createBackorder"/> decides whether the rest
    /// goes to a new transfer (true) or is dropped (false); null throws <see cref="BackorderDecisionRequired"/>.
    /// Returns the backorder id, if one was created.
    /// </summary>
    public async Task<Guid?> ValidateAsync(Guid companyId, string kind, Guid id, bool? createBackorder, Guid userId, CancellationToken ct)
    {
        // Settings → Inventory → Backorders: always / never decide without asking
        if (createBackorder is null)
            createBackorder = await CompanySettings.GetAsync(db, companyId, CompanySettings.Backorder, ct) switch { "always" => true, "never" => false, _ => null };
        // quality control points on receipts / deliveries: checks are created here and must be done before validating
        var (qcType, qcRef, qcItems) = kind switch
        {
            TransferKind.Out => await LoadOutAsync(companyId, id, ct) is var o ? ("OUTGOING", o.Number, o.Items.Select(l => l.ItemId).ToList()) : default,
            TransferKind.In => await LoadInAsync(companyId, id, ct) is var r ? ("INCOMING", r.Number, r.Items.Select(l => l.ItemId).ToList()) : default,
            _ => ((string?)null, (string?)null, new List<Guid>())
        };
        if (qcType is not null && await QualityService.PickingGateAsync(db, companyId, qcType, qcRef!, qcItems, ct) is > 0 and var openChecks)
            throw new InvalidOperationException($"Ada {openChecks} quality check untuk {qcRef} yang belum dikerjakan (Quality › Quality Checks).");
        return kind switch
        {
            TransferKind.Out => await ValidateOutAsync(companyId, id, createBackorder, userId, ct),
            TransferKind.In => await ValidateInAsync(companyId, id, createBackorder, userId, ct),
            _ => await ValidateInternalAsync(companyId, id, createBackorder, userId, ct)
        };
    }

    private static List<(string Item, decimal Demand, decimal Done)> Shortfalls<T>(IEnumerable<T> lines, Func<T, string> name, Func<T, decimal> demand, Func<T, decimal> done) =>
        lines.Where(l => done(l) < demand(l)).Select(l => (name(l), demand(l), done(l))).ToList();

    private async Task<Guid?> ValidateOutAsync(Guid companyId, Guid id, bool? createBackorder, Guid userId, CancellationToken ct)
    {
        var d = await LoadOutAsync(companyId, id, ct);
        EnsureOpen(d.Status);
        if (d.Items.All(l => l.QtyDone <= 0)) foreach (var l in d.Items) l.QtyDone = l.Qty;
        var shortfalls = Shortfalls(d.Items, l => l.ItemName, l => l.Qty, l => l.QtyDone);
        Guid? backorderId = null;
        if (shortfalls.Count > 0)
        {
            if (createBackorder is null) throw new BackorderDecisionRequired(shortfalls);
            if (createBackorder == true)
            {
                var number = await SequenceService.NextAsync(db, companyId, "stock.picking.out", Today,
                    n => db.DeliveryOrders.AnyAsync(x => x.CompanyId == companyId && x.Number == n, ct), ct);
                var bo = new DeliveryOrder
                {
                    CompanyId = d.CompanyId, BranchId = d.BranchId, WarehouseId = d.WarehouseId, SalesOrderId = d.SalesOrderId,
                    PartnerId = d.PartnerId, Origin = d.Origin, Number = number, DeliveryDate = d.DeliveryDate, Status = "DRAFT",
                    BackorderOfId = d.Id, ReturnOfId = d.ReturnOfId
                };
                bo.Items = d.Items.Where(l => l.QtyDone < l.Qty).Select(l => new DeliveryOrderLine
                {
                    DeliveryOrderId = bo.Id, ItemId = l.ItemId, ItemName = l.ItemName, Qty = l.Qty - l.QtyDone,
                    InventoryAccountId = l.InventoryAccountId, CogsAccountId = l.CogsAccountId
                }).ToList();
                db.DeliveryOrders.Add(bo);
                backorderId = bo.Id;
            }
        }
        await deliveries.PostDeliveryOrderAsync(companyId, d.Id, userId, ct);
        return backorderId;
    }

    private async Task<Guid?> ValidateInAsync(Guid companyId, Guid id, bool? createBackorder, Guid userId, CancellationToken ct)
    {
        var r = await LoadInAsync(companyId, id, ct);
        EnsureOpen(r.Status);
        if (r.Items.All(l => l.QtyDone <= 0)) foreach (var l in r.Items) l.QtyDone = l.Qty;
        var shortfalls = Shortfalls(r.Items, l => l.ItemName, l => l.Qty, l => l.QtyDone);
        Guid? backorderId = null;
        if (shortfalls.Count > 0)
        {
            if (createBackorder is null) throw new BackorderDecisionRequired(shortfalls);
            if (createBackorder == true)
            {
                var number = await SequenceService.NextAsync(db, companyId, "stock.picking.in", Today,
                    n => db.GoodsReceipts.AnyAsync(x => x.CompanyId == companyId && x.Number == n, ct), ct);
                var bo = new GoodsReceipt
                {
                    CompanyId = r.CompanyId, BranchId = r.BranchId, WarehouseId = r.WarehouseId, PurchaseOrderId = r.PurchaseOrderId,
                    PartnerId = r.PartnerId, Origin = r.Origin, Number = number, ReceiptDate = r.ReceiptDate, Status = "DRAFT",
                    BackorderOfId = r.Id, ReturnOfId = r.ReturnOfId
                };
                bo.Items = r.Items.Where(l => l.QtyDone < l.Qty).Select(l => new GoodsReceiptLine
                {
                    GoodsReceiptId = bo.Id, ItemId = l.ItemId, ItemName = l.ItemName, Qty = l.Qty - l.QtyDone, UnitCost = l.UnitCost,
                    InventoryAccountId = l.InventoryAccountId, AccruedPayableAccountId = l.AccruedPayableAccountId
                }).ToList();
                db.GoodsReceipts.Add(bo);
                backorderId = bo.Id;
            }
        }
        await receipts.PostGoodsReceiptAsync(companyId, r.Id, userId, ct);
        return backorderId;
    }

    private async Task<Guid?> ValidateInternalAsync(Guid companyId, Guid id, bool? createBackorder, Guid userId, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var t = await LoadInternalAsync(companyId, id, ct);
        EnsureOpen(t.Status);
        if (t.Items.Count == 0) throw new InvalidOperationException("Tambahkan minimal satu produk.");
        if (t.SourceWarehouseId == t.DestWarehouseId) throw new InvalidOperationException("Lokasi asal dan tujuan tidak boleh sama.");
        if (t.Items.All(l => l.QtyDone <= 0)) foreach (var l in t.Items) l.QtyDone = l.Qty;
        var shortfalls = Shortfalls(t.Items, l => l.ItemName, l => l.Qty, l => l.QtyDone);
        Guid? backorderId = null;
        if (shortfalls.Count > 0)
        {
            if (createBackorder is null) throw new BackorderDecisionRequired(shortfalls);
            if (createBackorder == true)
            {
                var number = await SequenceService.NextAsync(db, companyId, "stock.picking.internal", Today,
                    n => db.InternalTransfers.AnyAsync(x => x.CompanyId == companyId && x.Number == n, ct), ct);
                var bo = new InternalTransfer
                {
                    CompanyId = companyId, SourceWarehouseId = t.SourceWarehouseId, DestWarehouseId = t.DestWarehouseId,
                    Number = number, Origin = t.Origin, ScheduledDate = t.ScheduledDate, BackorderOfId = t.Id
                };
                bo.Items = t.Items.Where(l => l.QtyDone < l.Qty).Select(l => new InternalTransferLine
                {
                    InternalTransferId = bo.Id, ItemId = l.ItemId, ItemName = l.ItemName, Qty = l.Qty - l.QtyDone
                }).ToList();
                db.InternalTransfers.Add(bo);
                backorderId = bo.Id;
            }
        }

        foreach (var line in t.Items.Where(l => l.QtyDone > 0))
        {
            var src = await db.StockBalances.FirstOrDefaultAsync(s => s.CompanyId == companyId && s.WarehouseId == t.SourceWarehouseId && s.ItemId == line.ItemId, ct);
            if (src is null || src.QtyOnHand < line.QtyDone)
                throw new InvalidOperationException($"Stok tidak mencukupi untuk {line.ItemName} di lokasi asal (tersedia {src?.QtyOnHand ?? 0}, diminta {line.QtyDone}).");
            var cost = src.AverageCost;
            src.DeductStock(line.QtyDone);
            var dst = await db.StockBalances.FirstOrDefaultAsync(s => s.CompanyId == companyId && s.WarehouseId == t.DestWarehouseId && s.ItemId == line.ItemId, ct);
            if (dst is null)
            {
                dst = new StockBalance(companyId, t.DestWarehouseId, line.ItemId, 0m, cost);
                db.StockBalances.Add(dst);
            }
            dst.ReceiveStock(line.QtyDone, cost);
            db.StockLedgers.Add(new StockLedger
            {
                CompanyId = companyId, WarehouseId = t.SourceWarehouseId, ItemId = line.ItemId, ReferenceType = "INTERNAL",
                ReferenceNo = t.Number, QtyOut = line.QtyDone, UnitCost = cost, BalanceQty = src.QtyOnHand
            });
            db.StockLedgers.Add(new StockLedger
            {
                CompanyId = companyId, WarehouseId = t.DestWarehouseId, ItemId = line.ItemId, ReferenceType = "INTERNAL",
                ReferenceNo = t.Number, QtyIn = line.QtyDone, UnitCost = cost, BalanceQty = dst.QtyOnHand
            });
        }

        t.Status = "POSTED";
        t.DoneAt = DateTimeOffset.UtcNow;
        db.AuditLogs.Add(new AuditLog
        {
            CompanyId = companyId, UserId = userId, Action = "INTERNAL_TRANSFER_DONE", EntityName = "InternalTransfer",
            EntityId = t.Id.ToString(), Detail = $"Validated {t.Number}"
        });
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return backorderId;
    }

    // ------------------------------------------------------------------ cancel

    public async Task CancelAsync(Guid companyId, string kind, Guid id, CancellationToken ct)
    {
        switch (kind)
        {
            case TransferKind.Out:
                var d = await LoadOutAsync(companyId, id, ct);
                EnsureOpen(d.Status);
                d.Status = "CANCELLED";
                break;
            case TransferKind.In:
                var r = await LoadInAsync(companyId, id, ct);
                EnsureOpen(r.Status);
                r.Status = "CANCELLED";
                break;
            default:
                var t = await LoadInternalAsync(companyId, id, ct);
                EnsureOpen(t.Status);
                t.Status = "CANCELLED";
                break;
        }
        await db.SaveChangesAsync(ct);
    }

    // ------------------------------------------------------------------ returns

    /// <summary>Quantities that can still be returned per product (done minus already returned).</summary>
    public async Task<Dictionary<Guid, decimal>> ReturnableAsync(Guid companyId, string kind, Guid id, CancellationToken ct)
    {
        if (kind == TransferKind.Out)
        {
            var d = await LoadOutAsync(companyId, id, ct);
            var done = d.Items.GroupBy(l => l.ItemId).ToDictionary(g => g.Key, g => g.Sum(l => l.QtyDone));
            var returned = await db.GoodsReceipts.Where(r => r.ReturnOfId == id && r.Status != "CANCELLED").SelectMany(r => r.Items).ToListAsync(ct);
            foreach (var l in returned) done[l.ItemId] = done.GetValueOrDefault(l.ItemId) - (l.QtyDone > 0 ? l.QtyDone : l.Qty);
            return done.Where(kv => kv.Value > 0).ToDictionary();
        }
        if (kind == TransferKind.In)
        {
            var r = await LoadInAsync(companyId, id, ct);
            var done = r.Items.GroupBy(l => l.ItemId).ToDictionary(g => g.Key, g => g.Sum(l => l.QtyDone));
            var returned = await db.DeliveryOrders.Where(x => x.ReturnOfId == id && x.Status != "CANCELLED").SelectMany(x => x.Items).ToListAsync(ct);
            foreach (var l in returned) done[l.ItemId] = done.GetValueOrDefault(l.ItemId) - (l.QtyDone > 0 ? l.QtyDone : l.Qty);
            return done.Where(kv => kv.Value > 0).ToDictionary();
        }
        throw new InvalidOperationException("Internal transfer tidak bisa diretur; buat internal transfer kebalikannya.");
    }

    /// <summary>
    /// Return a done delivery (→ a receipt back into stock, credit HPP) or a done receipt (→ a delivery to the vendor,
    /// debit accrued payable). The return is created ready to validate.
    /// </summary>
    public async Task<(string Kind, Guid Id)> CreateReturnAsync(Guid companyId, string kind, Guid id, IReadOnlyList<ReturnLine>? lines, CancellationToken ct)
    {
        var returnable = await ReturnableAsync(companyId, kind, id, ct);
        if (returnable.Count == 0) throw new InvalidOperationException("Tidak ada kuantitas yang bisa diretur.");
        var wanted = (lines is { Count: > 0 } ? lines.Where(l => l.Qty > 0).ToList() : returnable.Select(kv => new ReturnLine(kv.Key, kv.Value)).ToList());
        if (wanted.Count == 0) throw new InvalidOperationException("Isi kuantitas retur.");
        foreach (var w in wanted)
            if (w.Qty > returnable.GetValueOrDefault(w.ItemId))
                throw new InvalidOperationException($"Kuantitas retur melebihi yang bisa diretur ({returnable.GetValueOrDefault(w.ItemId)}).");

        var items = await db.Items.Where(i => i.CompanyId == companyId).ToDictionaryAsync(i => i.Id, ct);

        if (kind == TransferKind.Out)
        {
            var d = await LoadOutAsync(companyId, id, ct);
            if (d.Status != "POSTED") throw new InvalidOperationException("Hanya transfer yang sudah Done yang bisa diretur.");
            // return at the cost the goods left with
            var costs = (await db.StockLedgers.Where(l => l.CompanyId == companyId && l.ReferenceNo == d.Number && l.ReferenceType == "DELIVERY_ORDER")
                .Select(l => new { l.ItemId, l.UnitCost }).ToListAsync(ct))
                .GroupBy(l => l.ItemId).ToDictionary(g => g.Key, g => g.Max(x => x.UnitCost));
            var number = await SequenceService.NextAsync(db, companyId, "stock.picking.in", Today,
                n => db.GoodsReceipts.AnyAsync(x => x.CompanyId == companyId && x.Number == n, ct), ct);
            var ret = new GoodsReceipt
            {
                CompanyId = companyId, BranchId = d.BranchId, WarehouseId = d.WarehouseId, PartnerId = d.PartnerId,
                Number = number, Origin = $"Return of {d.Number}", ReceiptDate = Today, ReturnOfId = d.Id
            };
            ret.Items = wanted.Select(w =>
            {
                var it = items[w.ItemId];
                var line = d.Items.First(l => l.ItemId == w.ItemId);
                return new GoodsReceiptLine
                {
                    GoodsReceiptId = ret.Id, ItemId = it.Id, ItemName = it.Name, Qty = w.Qty,
                    UnitCost = costs.GetValueOrDefault(it.Id, it.StandardCost),
                    InventoryAccountId = line.InventoryAccountId, AccruedPayableAccountId = line.CogsAccountId
                };
            }).ToList();
            db.GoodsReceipts.Add(ret);
            await db.SaveChangesAsync(ct);
            return (TransferKind.In, ret.Id);
        }
        else
        {
            var r = await LoadInAsync(companyId, id, ct);
            if (r.Status != "POSTED") throw new InvalidOperationException("Hanya transfer yang sudah Done yang bisa diretur.");
            var number = await SequenceService.NextAsync(db, companyId, "stock.picking.out", Today,
                n => db.DeliveryOrders.AnyAsync(x => x.CompanyId == companyId && x.Number == n, ct), ct);
            var ret = new DeliveryOrder
            {
                CompanyId = companyId, BranchId = r.BranchId, WarehouseId = r.WarehouseId, PartnerId = r.PartnerId,
                Number = number, Origin = $"Return of {r.Number}", DeliveryDate = Today, ReturnOfId = r.Id
            };
            ret.Items = wanted.Select(w =>
            {
                var it = items[w.ItemId];
                var line = r.Items.First(l => l.ItemId == w.ItemId);
                return new DeliveryOrderLine
                {
                    DeliveryOrderId = ret.Id, ItemId = it.Id, ItemName = it.Name, Qty = w.Qty,
                    InventoryAccountId = line.InventoryAccountId, CogsAccountId = line.AccruedPayableAccountId
                };
            }).ToList();
            db.DeliveryOrders.Add(ret);
            await db.SaveChangesAsync(ct);
            return (TransferKind.Out, ret.Id);
        }
    }

    // ------------------------------------------------------------------ helpers

    private static void EnsureOpen(string status)
    {
        if (status == "POSTED") throw new InvalidOperationException("Transfer sudah Done.");
        if (status == "CANCELLED") throw new InvalidOperationException("Transfer sudah dibatalkan.");
    }

    public async Task<DeliveryOrder> LoadOutAsync(Guid companyId, Guid id, CancellationToken ct) =>
        await db.DeliveryOrders.Include(x => x.Items).FirstOrDefaultAsync(x => x.Id == id && x.CompanyId == companyId, ct)
        ?? throw new KeyNotFoundException("Transfer tidak ditemukan.");

    public async Task<GoodsReceipt> LoadInAsync(Guid companyId, Guid id, CancellationToken ct) =>
        await db.GoodsReceipts.Include(x => x.Items).FirstOrDefaultAsync(x => x.Id == id && x.CompanyId == companyId, ct)
        ?? throw new KeyNotFoundException("Transfer tidak ditemukan.");

    public async Task<InternalTransfer> LoadInternalAsync(Guid companyId, Guid id, CancellationToken ct) =>
        await db.InternalTransfers.Include(x => x.Items).FirstOrDefaultAsync(x => x.Id == id && x.CompanyId == companyId, ct)
        ?? throw new KeyNotFoundException("Transfer tidak ditemukan.");
}
