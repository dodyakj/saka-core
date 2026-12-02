using Microsoft.EntityFrameworkCore;
using Saka.Modules.Accounting.Domain;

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
        if (invs.Count == 0)
        {
            await RepairMissingJournalsAsync(db, companyId, ct);
            return;
        }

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
        await RepairMissingJournalsAsync(db, companyId, ct);
    }

    /// <summary>
    /// Customer invoices / credit notes that are posted or paid but never got their receivable journal
    /// (old auto-invoices from deliveries, demo data) get it now, dated on the invoice date:
    /// Dr Piutang / Cr Pendapatan + PPN Keluaran (reversed for a credit note). Vendor bills are left alone:
    /// their receipts already booked the payable. Idempotent: the invoice is linked to the new journal.
    /// </summary>
    public static async Task<int> RepairMissingJournalsAsync(SakaDbContext db, Guid companyId, CancellationToken ct = default)
    {
        var missing = await db.Invoices.Where(i => i.CompanyId == companyId && i.JournalEntryId == null &&
                (i.Status == "POSTED" || i.Status == "PAID") && (i.InvoiceType == "OUT_INVOICE" || i.InvoiceType == "OUT_REFUND") && i.GrandTotal > 0)
            .ToListAsync(ct);
        if (missing.Count == 0) return await RepairMissingPaymentsAsync(db, companyId, ct);
        var acc = await db.ChartOfAccounts.Where(a => a.CompanyId == companyId && (a.Code == "1103-01" || a.Code == "4101-01" || a.Code == "2103-01"))
            .ToDictionaryAsync(a => a.Code, a => a.Id, ct);
        if (!acc.ContainsKey("1103-01") || !acc.ContainsKey("4101-01") || !acc.ContainsKey("2103-01")) return await RepairMissingPaymentsAsync(db, companyId, ct);

        var fixedCount = 0;
        foreach (var inv in missing)
        {
            // only when the amounts add up (otherwise the journal could not balance; leave it for manual review)
            if (Math.Abs(inv.Subtotal + inv.TaxAmount - inv.GrandTotal) > 0.01m || inv.Subtotal < 0 || inv.TaxAmount < 0) continue;
            fixedCount++;
            var number = $"JRN-{inv.InvoiceNumber}";
            if (await db.JournalEntries.AnyAsync(j => j.CompanyId == companyId && j.JournalNumber == number, ct)) number += "-FIX";
            var j = new JournalEntry(inv.CompanyId, inv.BranchId, number, inv.InvoiceDate, inv.InvoiceNumber, null,
                $"Jurnal susulan {inv.InvoiceNumber} (faktur lama tanpa jurnal piutang)");
            var refund = inv.InvoiceType == "OUT_REFUND";
            void Line(string code, decimal debit, decimal credit, string label)
            {
                if (debit == 0 && credit == 0) return;
                if (refund) j.AddLine(acc[code], credit, debit, $"Retur: {label}", inv.PartnerId);
                else j.AddLine(acc[code], debit, credit, label, inv.PartnerId);
            }
            Line("1103-01", inv.GrandTotal, 0, $"Piutang {inv.InvoiceNumber}");
            Line("4101-01", 0, inv.Subtotal, "Pendapatan Penjualan");
            Line("2103-01", 0, inv.TaxAmount, "PPN Keluaran");
            j.Post();
            db.JournalEntries.Add(j);
            inv.JournalEntryId = j.Id;
            db.AuditLogs.Add(new AuditLog
            {
                CompanyId = companyId, Action = "INVOICE_JOURNAL_REPAIRED", EntityName = "Invoice", EntityId = inv.Id.ToString(),
                Detail = $"Posted missing receivable journal {number} for {inv.InvoiceNumber} ({inv.GrandTotal:N0})"
            });
        }
        if (fixedCount > 0) await db.SaveChangesAsync(ct);
        return fixedCount + await RepairMissingPaymentsAsync(db, companyId, ct);
    }

    /// <summary>
    /// Customer invoices marked Paid whose settlement never reached the books (demo data, old status-only payments):
    /// the missing part is recorded as a payment (Dr Kas / Cr Piutang) on the invoice date. Settled = payments +
    /// credit notes applied + receivable credits already journaled for the invoice.
    /// </summary>
    private static async Task<int> RepairMissingPaymentsAsync(SakaDbContext db, Guid companyId, CancellationToken ct)
    {
        var paid = await db.Invoices.Where(i => i.CompanyId == companyId && i.Status == "PAID" && i.InvoiceType == "OUT_INVOICE" && i.JournalEntryId != null).ToListAsync(ct);
        if (paid.Count == 0) return 0;
        var ar = await db.ChartOfAccounts.Where(a => a.CompanyId == companyId && a.Code == "1103-01").Select(a => (Guid?)a.Id).FirstOrDefaultAsync(ct);
        var cash = await db.ChartOfAccounts.Where(a => a.CompanyId == companyId && a.Code == "1101-01").Select(a => (Guid?)a.Id).FirstOrDefaultAsync(ct);
        if (ar is null || cash is null) return 0;
        var numbers = paid.Select(i => i.InvoiceNumber).ToList();
        var journals = await db.JournalEntries.Include(j => j.Lines)
            .Where(j => j.CompanyId == companyId && j.ReferenceDoc != null && numbers.Contains(j.ReferenceDoc)).ToListAsync(ct);
        var ids = paid.Select(i => i.Id).ToList();
        var applied = await db.Invoices.Where(r => r.ReversedEntryId != null && ids.Contains(r.ReversedEntryId.Value) && r.Status != "CANCELLED")
            .Select(r => new { r.ReversedEntryId, r.ReconciledWithOrigin }).ToListAsync(ct);
        var count = 0;
        foreach (var inv in paid)
        {
            var settledInBooks = journals.Where(j => j.ReferenceDoc == inv.InvoiceNumber && j.Id != inv.JournalEntryId && j.Status == JournalStatus.Posted)
                .SelectMany(j => j.Lines).Where(l => l.AccountId == ar).Sum(l => l.Credit - l.Debit);
            // reversal journals (REV-…) of payments are already netted in the sum above
            settledInBooks += applied.Where(a => a.ReversedEntryId == inv.Id).Sum(a => a.ReconciledWithOrigin);
            var gap = Math.Round(inv.GrandTotal - settledInBooks, 2);
            if (gap <= 0.01m) continue;
            var number = await SequenceService.NextAsync(db, companyId, "account.payment.in", inv.InvoiceDate,
                n => db.Payments.AnyAsync(p => p.CompanyId == companyId && p.Number == n, ct), ct);
            var j = new JournalEntry(inv.CompanyId, inv.BranchId, $"JRN-{number}", inv.InvoiceDate, inv.InvoiceNumber, null,
                $"Pembayaran susulan {inv.InvoiceNumber} (status Paid tanpa jurnal pelunasan)");
            j.AddLine(cash.Value, gap, 0, $"Kas masuk {inv.InvoiceNumber}", inv.PartnerId);
            j.AddLine(ar.Value, 0, gap, $"Pelunasan {inv.InvoiceNumber}", inv.PartnerId);
            j.Post();
            db.JournalEntries.Add(j);
            db.Payments.Add(new Payment
            {
                CompanyId = companyId, BranchId = inv.BranchId, Number = number, PaymentType = "inbound", PartnerId = inv.PartnerId, InvoiceId = inv.Id,
                Amount = gap, PaymentDate = inv.InvoiceDate, AccountId = cash.Value, Memo = $"Pembayaran susulan {inv.InvoiceNumber}", JournalEntryId = j.Id
            });
            db.AuditLogs.Add(new AuditLog
            {
                CompanyId = companyId, Action = "INVOICE_PAYMENT_REPAIRED", EntityName = "Invoice", EntityId = inv.Id.ToString(),
                Detail = $"Recorded missing settlement {number} for {inv.InvoiceNumber} ({gap:N0})"
            });
            count++;
        }
        if (count > 0) await db.SaveChangesAsync(ct);
        return count;
    }
}
