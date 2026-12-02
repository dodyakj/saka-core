using Microsoft.EntityFrameworkCore;

namespace Saka.Core.Infrastructure.Persistence;

/// <summary>
/// Invoice lines (account.move.line): copied from the source Sales / Purchase Order so invoices and their
/// printouts list products, quantities and prices. Invoices without an order get one summary line.
/// </summary>
public static class InvoiceLineService
{
    /// <summary>Adds lines for an invoice that has none (call before SaveChanges). Returns the number of lines added.</summary>
    public static async Task<int> AddLinesAsync(SakaDbContext db, Invoice inv, CancellationToken ct = default)
    {
        var taxRate = inv.Subtotal > 0 ? Math.Round(inv.TaxAmount / inv.Subtotal * 100m, 2) : 0m;
        var lines = new List<InvoiceLine>();
        var src = inv.SourceDocument?.Trim();
        if (string.IsNullOrEmpty(src) && await GuessSourceAsync(db, inv, ct) is string guessed)
            inv.SourceDocument = src = guessed;

        if (!string.IsNullOrEmpty(src) && inv.InvoiceType == "OUT_INVOICE")
        {
            var so = await db.SalesOrders.AsNoTracking().FirstOrDefaultAsync(o => o.CompanyId == inv.CompanyId && o.OrderNumber == src, ct);
            if (so is not null)
                lines.AddRange(await (from l in db.SalesOrderLines.AsNoTracking()
                                      join i in db.Items.AsNoTracking() on l.ItemId equals i.Id
                                      where l.SalesOrderId == so.Id
                                      orderby l.Id
                                      select new InvoiceLine
                                      {
                                          InvoiceId = inv.Id, ItemId = i.Id,
                                          Description = "[" + i.Sku + "] " + (i.DescriptionSale ?? i.Name),
                                          Qty = l.Qty, Uom = i.Uom, UnitPrice = l.UnitPrice, TaxRate = taxRate, Subtotal = l.Subtotal
                                      }).ToListAsync(ct));
        }
        else if (!string.IsNullOrEmpty(src) && inv.InvoiceType == "IN_INVOICE")
        {
            var po = await db.PurchaseOrders.AsNoTracking().FirstOrDefaultAsync(o => o.CompanyId == inv.CompanyId && o.OrderNumber == src, ct);
            if (po is not null)
                lines.AddRange(await (from l in db.PurchaseOrderLines.AsNoTracking()
                                      join i in db.Items.AsNoTracking() on l.ItemId equals i.Id
                                      where l.PurchaseOrderId == po.Id
                                      orderby l.Id
                                      select new InvoiceLine
                                      {
                                          InvoiceId = inv.Id, ItemId = i.Id,
                                          Description = "[" + i.Sku + "] " + (i.DescriptionPurchase ?? i.Name),
                                          Qty = l.Qty, Uom = i.Uom, UnitPrice = l.UnitCost, TaxRate = taxRate, Subtotal = l.Subtotal
                                      }).ToListAsync(ct));
        }

        if (lines.Count == 0 && DemoLines.TryGetValue(inv.InvoiceNumber, out var demo))
        {
            var item = await db.Items.AsNoTracking().FirstOrDefaultAsync(i => i.Id == demo.ItemId && i.CompanyId == inv.CompanyId, ct);
            if (item is not null && demo.Qty * demo.Price == inv.Subtotal)
                lines.Add(new InvoiceLine
                {
                    InvoiceId = inv.Id, ItemId = item.Id, Description = $"[{item.Sku}] {item.Name}",
                    Qty = demo.Qty, Uom = item.Uom, UnitPrice = demo.Price, TaxRate = taxRate, Subtotal = inv.Subtotal
                });
        }
        if (lines.Count == 0)
            lines.Add(SummaryLine(inv, taxRate));
        for (var n = 0; n < lines.Count; n++) lines[n].Sequence = (n + 1) * 10;
        db.InvoiceLines.AddRange(lines);
        return lines.Count;
    }

    /// <summary>Demo invoices seeded without an order in the database: their product lines.</summary>
    private static readonly Dictionary<string, (Guid ItemId, decimal Qty, decimal Price)> DemoLines = new()
    {
        ["INV/2026/11/0098"] = (Guid.Parse("01930000-0000-7000-8000-000000000402"), 10m, 4_500_000m),  // Monitor 27"
        ["INV/2026/11/0099"] = (Guid.Parse("01930000-0000-7000-8000-000000000401"), 1m, 15_000_000m),  // Laptop
        ["BILL/2026/11/0041"] = (Guid.Parse("01930000-0000-7000-8000-000000000403"), 10m, 1_800_000m)  // Router
    };

    private static InvoiceLine SummaryLine(Invoice inv, decimal taxRate) => new()
    {
        InvoiceId = inv.Id,
        Description = string.IsNullOrEmpty(inv.SourceDocument) ? "Tagihan " + inv.InvoiceNumber : "Tagihan atas " + inv.SourceDocument,
        Qty = 1m, UnitPrice = inv.Subtotal, TaxRate = taxRate, Subtotal = inv.Subtotal
    };

    /// <summary>Replaces an invoice's lines with edited ones (draft invoices); tax rate comes from the invoice.</summary>
    public static void ReplaceLines(SakaDbContext db, Invoice inv, List<InvoiceLine> lines, List<InvoiceLine> existing)
    {
        var taxRate = inv.Subtotal > 0 ? Math.Round(inv.TaxAmount / inv.Subtotal * 100m, 2) : 0m;
        db.InvoiceLines.RemoveRange(existing);
        // keep the order-line links (invoiced quantities on the SO/PO) for products still on the invoice
        var links = existing.Where(e => e.ItemId != null && (e.SaleLineId != null || e.PurchaseLineId != null)).ToList();
        foreach (var l in lines.Where(l => l.ItemId != null))
        {
            var e = links.FirstOrDefault(x => x.ItemId == l.ItemId);
            if (e is null) continue;
            l.SaleLineId = e.SaleLineId;
            l.PurchaseLineId = e.PurchaseLineId;
            links.Remove(e);
        }
        for (var n = 0; n < lines.Count; n++)
        {
            lines[n].InvoiceId = inv.Id;
            lines[n].Sequence = (n + 1) * 10;
            lines[n].TaxRate = taxRate;
        }
        db.InvoiceLines.AddRange(lines);
    }

    /// <summary>Draft invoice edited by amount: keep a lone summary line in sync (product lines are left alone).</summary>
    public static async Task SyncSummaryLineAsync(SakaDbContext db, Invoice inv, CancellationToken ct = default)
    {
        var lines = await db.InvoiceLines.Where(l => l.InvoiceId == inv.Id).ToListAsync(ct);
        var taxRate = inv.Subtotal > 0 ? Math.Round(inv.TaxAmount / inv.Subtotal * 100m, 2) : 0m;
        if (lines.Count == 0) { await AddLinesAsync(db, inv, ct); return; }
        if (lines.Count == 1 && lines[0].ItemId is null)
        {
            var s = SummaryLine(inv, taxRate);
            lines[0].Description = s.Description; lines[0].UnitPrice = s.UnitPrice; lines[0].Subtotal = s.Subtotal; lines[0].TaxRate = taxRate;
        }
        else foreach (var l in lines) l.TaxRate = taxRate;
    }

    /// <summary>
    /// Auto-created invoices used "INV/yyyy/MM/NNNN" for order "SO/yyyy/MM/NNNN" (BILL ↔ PO) without a source
    /// document: find that order for the same partner.
    /// </summary>
    private static async Task<string?> GuessSourceAsync(SakaDbContext db, Invoice inv, CancellationToken ct)
    {
        var parts = inv.InvoiceNumber.Split('/');
        if (parts.Length < 2) return null;
        var rest = string.Join('/', parts.Skip(1));
        if (inv.InvoiceType == "OUT_INVOICE" && parts[0] == "INV")
        {
            var number = "SO/" + rest;
            return await db.SalesOrders.AnyAsync(o => o.CompanyId == inv.CompanyId && o.OrderNumber == number && o.PartnerId == inv.PartnerId, ct) ? number : null;
        }
        if (inv.InvoiceType == "IN_INVOICE" && parts[0] == "BILL")
        {
            var number = "PO/" + rest;
            return await db.PurchaseOrders.AnyAsync(o => o.CompanyId == inv.CompanyId && o.OrderNumber == number && o.PartnerId == inv.PartnerId, ct) ? number : null;
        }
        return null;
    }

    /// <summary>
    /// Gives existing invoices their lines (one-time upgrade of older data). Invoices that only have a summary line
    /// get product lines once their source order can be found.
    /// </summary>
    public static async Task BackfillAsync(SakaDbContext db, Guid companyId, CancellationToken ct = default)
    {
        var invoices = await db.Invoices.Where(i => i.CompanyId == companyId).ToListAsync(ct);
        var lines = (await db.InvoiceLines.Where(l => invoices.Select(i => i.Id).Contains(l.InvoiceId)).ToListAsync(ct)).ToLookup(l => l.InvoiceId);
        var changed = false;
        foreach (var inv in invoices)
        {
            var existing = lines[inv.Id].ToList();
            if (existing.Count == 0)
            {
                await AddLinesAsync(db, inv, ct);
                changed = true;
                continue;
            }
            if (existing.Count != 1 || existing[0].ItemId is not null) continue;
            // summary line only: upgrade when the source order is (now) known
            var source = inv.SourceDocument;
            db.InvoiceLines.Remove(existing[0]);
            await AddLinesAsync(db, inv, ct);
            var added = db.InvoiceLines.Local.Where(l => l.InvoiceId == inv.Id && db.Entry(l).State == EntityState.Added).ToList();
            if (added.Count == 1 && added[0].ItemId is null)
            {
                // nothing better found: keep the original line
                db.Entry(added[0]).State = EntityState.Detached;
                db.Entry(existing[0]).State = EntityState.Unchanged;
                inv.SourceDocument = source;
                continue;
            }
            changed = true;
        }
        if (changed) await db.SaveChangesAsync(ct);
    }
}
