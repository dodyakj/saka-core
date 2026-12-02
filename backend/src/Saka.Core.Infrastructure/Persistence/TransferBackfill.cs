using Microsoft.EntityFrameworkCore;

namespace Saka.Core.Infrastructure.Persistence;

/// <summary>
/// Fills the transfer fields added later (partner, source document, done quantities) on existing deliveries/receipts.
/// Idempotent; runs with the other backfills.
/// </summary>
public static class TransferBackfill
{
    public static async Task RunAsync(SakaDbContext db, Guid companyId, CancellationToken ct = default)
    {
        var changed = false;

        var outs = await db.DeliveryOrders.Include(d => d.Items)
            .Where(d => d.CompanyId == companyId && (d.PartnerId == null || d.Origin == null || (d.Status == "POSTED" && d.DoneAt == null && d.Items.Any(l => l.QtyDone == 0))))
            .ToListAsync(ct);
        if (outs.Count > 0)
        {
            var soIds = outs.Select(d => d.SalesOrderId).Distinct().ToList();
            var sos = await db.SalesOrders.Where(o => soIds.Contains(o.Id)).ToDictionaryAsync(o => o.Id, ct);
            foreach (var d in outs)
            {
                if (sos.TryGetValue(d.SalesOrderId, out var so))
                {
                    d.PartnerId ??= so.PartnerId;
                    d.Origin ??= so.OrderNumber;
                }
                d.Origin ??= "";
                if (d.Status == "POSTED" && d.DoneAt == null)
                    foreach (var l in d.Items.Where(l => l.QtyDone == 0)) l.QtyDone = l.Qty;
            }
            changed = true;
        }

        var ins = await db.GoodsReceipts.Include(r => r.Items)
            .Where(r => r.CompanyId == companyId && (r.PartnerId == null || r.Origin == null || (r.Status == "POSTED" && r.DoneAt == null && r.Items.Any(l => l.QtyDone == 0))))
            .ToListAsync(ct);
        if (ins.Count > 0)
        {
            var poIds = ins.Select(r => r.PurchaseOrderId).Distinct().ToList();
            var pos = await db.PurchaseOrders.Where(o => poIds.Contains(o.Id)).ToDictionaryAsync(o => o.Id, ct);
            foreach (var r in ins)
            {
                if (pos.TryGetValue(r.PurchaseOrderId, out var po))
                {
                    r.PartnerId ??= po.PartnerId;
                    r.Origin ??= po.OrderNumber;
                }
                r.Origin ??= "";
                if (r.Status == "POSTED" && r.DoneAt == null)
                    foreach (var l in r.Items.Where(l => l.QtyDone == 0)) l.QtyDone = l.Qty;
            }
            changed = true;
        }

        if (changed) await db.SaveChangesAsync(ct);
    }
}
