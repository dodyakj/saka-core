using Microsoft.EntityFrameworkCore;

namespace Saka.Core.Infrastructure.Persistence;

/// <summary>
/// Fills invoice fields added later: amount due / payment state, the order the invoice bills, and order-line links
/// on its lines. Older auto-invoices pointed at the delivery/receipt stock journal; that link is removed so resetting
/// such an invoice can never reverse a stock journal. Idempotent.
/// </summary>
public static class InvoiceBackfill
{
    public static async Task RunAsync(SakaDbContext db, Guid companyId, CancellationToken ct = default)
    {
        var invs = await db.Invoices.Where(i => i.CompanyId == companyId &&
            ((i.Status == "POSTED" && i.AmountResidual == 0 && i.PaymentState == "not_paid") ||
             (i.Status == "PAID" && i.PaymentState == "not_paid") ||
             (i.SalesOrderId == null && i.PurchaseOrderId == null && i.SourceDocument != null && i.SourceDocument != "") ||
             i.JournalEntryId != null)).ToListAsync(ct);
        if (invs.Count == 0) return;

        var stockJournals = (await db.JournalEntries.Where(j => j.CompanyId == companyId && (j.JournalNumber.StartsWith("JRN-DO-") || j.JournalNumber.StartsWith("JRN-GR-")))
            .Select(j => j.Id).ToListAsync(ct)).ToHashSet();
        var sos = await db.SalesOrders.Include(o => o.Lines).Where(o => o.CompanyId == companyId).ToDictionaryAsync(o => o.OrderNumber, ct);
        var pos = await db.PurchaseOrders.Include(o => o.Lines).Where(o => o.CompanyId == companyId).ToDictionaryAsync(o => o.OrderNumber, ct);
        var changed = false;

        foreach (var inv in invs)
        {
            if (inv.JournalEntryId is { } jid && stockJournals.Contains(jid)) { inv.JournalEntryId = null; changed = true; }
            if (inv.Status == "POSTED" && inv.AmountResidual == 0 && inv.PaymentState == "not_paid") { inv.AmountResidual = inv.GrandTotal; changed = true; }
            if (inv.Status == "PAID" && inv.PaymentState == "not_paid") { inv.AmountResidual = 0; inv.PaymentState = "paid"; changed = true; }
            if (inv.SalesOrderId != null || inv.PurchaseOrderId != null || string.IsNullOrEmpty(inv.SourceDocument)) continue;

            List<(Guid Id, Guid ItemId)>? orderLines = null;
            bool sale = inv.InvoiceType is "OUT_INVOICE" or "OUT_REFUND";
            if (sale && sos.TryGetValue(inv.SourceDocument, out var so) && so.PartnerId == inv.PartnerId)
            {
                inv.SalesOrderId = so.Id;
                orderLines = so.Lines.Select(l => (l.Id, l.ItemId)).ToList();
            }
            else if (!sale && pos.TryGetValue(inv.SourceDocument, out var po) && po.PartnerId == inv.PartnerId)
            {
                inv.PurchaseOrderId = po.Id;
                orderLines = po.Lines.Select(l => (l.Id, l.ItemId)).ToList();
            }
            if (orderLines is null) continue;
            changed = true;
            foreach (var l in await db.InvoiceLines.Where(l => l.InvoiceId == inv.Id && l.ItemId != null).ToListAsync(ct))
            {
                var match = orderLines.FirstOrDefault(o => o.ItemId == l.ItemId);
                if (match.Id == Guid.Empty) continue;
                if (sale) l.SaleLineId ??= match.Id; else l.PurchaseLineId ??= match.Id;
            }
        }
        if (changed) await db.SaveChangesAsync(ct);
    }
}
