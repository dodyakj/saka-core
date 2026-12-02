using System.Text;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Saka.Core.Infrastructure.Persistence;
using Saka.Modules.Accounting.Domain;
using Saka.Modules.Accounting.Services;
using Saka.SharedKernel.Licensing;
using Saka.SharedKernel.Modules;
using Saka.SharedKernel.Security;

namespace Saka.Modules.Accounting;

public sealed record CreateJournalLineDto(Guid AccountId, decimal Debit, decimal Credit, string? Description);
public sealed record CreateJournalRequest(DateOnly PostingDate, string? ReferenceDoc, string? Description, List<CreateJournalLineDto> Lines, bool PostImmediately);
public sealed record SaveInvoiceRequest(Guid PartnerId, string InvoiceType, DateOnly InvoiceDate, DateOnly DueDate, decimal Subtotal, decimal TaxRatePercent, string? SourceDocument, List<InvoiceLineInput>? Lines = null);
/// <summary>Editable invoice line (draft invoices). Lines replace the existing ones and drive the subtotal.</summary>
public sealed record InvoiceLineInput(Guid? ItemId, string? Description, decimal Qty, decimal UnitPrice);

public sealed class AccountingModule : ISakaModule
{
    public string Id => "saka.core.accounting";
    public string Name => "Invoicing (Core) & Full Accounting (Prime)";
    public string Category => "Finance";
    public SakaEdition RequiredEdition => SakaEdition.Core;

    public void ConfigureServices(IServiceCollection services, IConfiguration configuration)
    {
        services.AddScoped<DeliveryPostingService>();
        services.AddScoped<ReceiptPostingService>();
        services.AddScoped<TransferService>();
    }

    public void MapEndpoints(IEndpointRouteBuilder endpoints)
    {
        // ============================================================
        // 1. SAKA CORE (GRATIS): INVOICING & BASIC JOURNAL / COA
        // ============================================================
        var invGroup = endpoints.MapGroup("/api/invoicing")
            .RequireAuthorization()
            .WithMetadata(new RequiresInstalledModuleAttribute("invoicing"))
            .WithTags("Invoicing (Core)");

        invGroup.MapGet("/invoices", async (ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var invoices = await (
                from inv in db.Invoices
                join partner in db.Partners on inv.PartnerId equals partner.Id
                where inv.CompanyId == tenant.CompanyId
                orderby inv.InvoiceDate descending
                select new
                {
                    inv.Id,
                    inv.InvoiceType,
                    inv.InvoiceNumber,
                    inv.PartnerId,
                    partnerName = partner.Name,
                    inv.InvoiceDate,
                    inv.DueDate,
                    inv.Subtotal,
                    inv.TaxAmount,
                    inv.GrandTotal,
                    inv.Status,
                    inv.SourceDocument,
                    inv.JournalEntryId
                }).ToListAsync(ct);

            var ids = invoices.Select(i => i.Id).ToList();
            var lines = (await db.InvoiceLines.AsNoTracking().Where(l => ids.Contains(l.InvoiceId)).ToListAsync(ct))
                .OrderBy(l => l.Sequence).ToLookup(l => l.InvoiceId);
            return Results.Ok(invoices.Select(i => new
            {
                i.Id, i.InvoiceType, i.InvoiceNumber, i.PartnerId, i.partnerName, i.InvoiceDate, i.DueDate,
                i.Subtotal, i.TaxAmount, i.GrandTotal, i.Status, i.SourceDocument, i.JournalEntryId,
                lines = lines[i.Id].Select(l => new { l.Id, l.ItemId, l.Description, l.Qty, l.Uom, l.UnitPrice, l.TaxRate, l.Subtotal })
            }));
        }).WithMetadata(new RequiresPermissionAttribute("invoicing.invoice.read"));

        invGroup.MapPost("/invoices", async (SaveInvoiceRequest req, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var partner = await db.Partners.FirstOrDefaultAsync(p => p.Id == req.PartnerId && p.CompanyId == tenant.CompanyId, ct);
            if (partner is null) return Results.BadRequest(new { error = "Partner tidak ditemukan." });
            var (lineErr, built) = await BuildLinesAsync(req.Lines, tenant.CompanyId, db, ct);
            if (lineErr is not null) return Results.BadRequest(new { error = lineErr });
            var subtotal = built is { Count: > 0 } ? built.Sum(l => l.Subtotal) : req.Subtotal;
            if (subtotal <= 0) return Results.BadRequest(new { error = "Subtotal harus > 0." });

            var type = req.InvoiceType == "IN_INVOICE" ? "IN_INVOICE" : "OUT_INVOICE";
            var invoiceNumber = await SequenceService.NextAsync(db, tenant.CompanyId, type == "OUT_INVOICE" ? "account.move.out" : "account.move.in", req.InvoiceDate,
                n => db.Invoices.AnyAsync(i => i.CompanyId == tenant.CompanyId && i.InvoiceNumber == n, ct), ct);
            decimal tax = Math.Round(subtotal * (req.TaxRatePercent / 100m), 4);

            var inv = new Invoice
            {
                CompanyId = tenant.CompanyId,
                BranchId = tenant.BranchId,
                PartnerId = partner.Id,
                InvoiceType = type,
                InvoiceNumber = invoiceNumber,
                InvoiceDate = req.InvoiceDate,
                DueDate = req.DueDate < req.InvoiceDate ? req.InvoiceDate.AddDays(30) : req.DueDate,
                Subtotal = subtotal,
                TaxAmount = tax,
                GrandTotal = subtotal + tax,
                Status = "DRAFT",
                SourceDocument = req.SourceDocument
            };

            db.Invoices.Add(inv);
            if (built is { Count: > 0 }) InvoiceLineService.ReplaceLines(db, inv, built, []);
            else await InvoiceLineService.AddLinesAsync(db, inv, ct);
            await db.SaveChangesAsync(ct);
            return Results.Created($"/api/invoicing/invoices/{inv.Id}", inv);
        }).WithMetadata(new RequiresPermissionAttribute("invoicing.invoice.write"));

        invGroup.MapPut("/invoices/{id:guid}", async (Guid id, SaveInvoiceRequest req, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var inv = await db.Invoices.FirstOrDefaultAsync(i => i.Id == id && i.CompanyId == tenant.CompanyId, ct);
            if (inv is null) return Results.NotFound();
            if (inv.Status != "DRAFT")
                return Results.BadRequest(new { error = "Hanya faktur berstatus DRAFT yang dapat diedit." });

            var (lineErr, built) = await BuildLinesAsync(req.Lines, tenant.CompanyId, db, ct);
            if (lineErr is not null) return Results.BadRequest(new { error = lineErr });
            var subtotal = built is { Count: > 0 } ? built.Sum(l => l.Subtotal) : req.Subtotal;
            if (subtotal <= 0) return Results.BadRequest(new { error = "Subtotal harus > 0." });

            inv.PartnerId = req.PartnerId;
            inv.InvoiceDate = req.InvoiceDate;
            inv.DueDate = req.DueDate;
            inv.Subtotal = subtotal;
            inv.TaxAmount = Math.Round(subtotal * (req.TaxRatePercent / 100m), 4);
            inv.GrandTotal = inv.Subtotal + inv.TaxAmount;
            inv.SourceDocument = req.SourceDocument;
            if (built is { Count: > 0 })
                InvoiceLineService.ReplaceLines(db, inv, built, await db.InvoiceLines.Where(l => l.InvoiceId == inv.Id).ToListAsync(ct));
            else
                await InvoiceLineService.SyncSummaryLineAsync(db, inv, ct);
            await db.SaveChangesAsync(ct);
            return Results.Ok(inv);
        }).WithMetadata(new RequiresPermissionAttribute("invoicing.invoice.write"));

        invGroup.MapDelete("/invoices/{id:guid}", async (Guid id, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var inv = await db.Invoices.FirstOrDefaultAsync(i => i.Id == id && i.CompanyId == tenant.CompanyId, ct);
            if (inv is null) return Results.NotFound();
            if (inv.Status is not ("DRAFT" or "CANCELLED"))
                return Results.BadRequest(new { error = "Hanya faktur DRAFT / CANCELLED yang dapat dihapus." });

            db.Invoices.Remove(inv);
            await db.SaveChangesAsync(ct);
            return Results.Ok(new { message = $"Faktur {inv.InvoiceNumber} berhasil dihapus." });
        }).WithMetadata(new RequiresPermissionAttribute("invoicing.invoice.write"));

        invGroup.MapPost("/invoices/{id:guid}/post", async (Guid id, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var inv = await db.Invoices.FirstOrDefaultAsync(i => i.Id == id && i.CompanyId == tenant.CompanyId, ct);
            if (inv is null) return Results.NotFound();
            if (inv.Status != "DRAFT") return Results.BadRequest(new { error = "Faktur bukan berstatus DRAFT." });

            var arAcc = await db.ChartOfAccounts.FirstAsync(a => a.CompanyId == tenant.CompanyId && a.Code == "1103-01", ct);
            var apAcc = await db.ChartOfAccounts.FirstAsync(a => a.CompanyId == tenant.CompanyId && a.Code == "2101-01", ct);
            var salesAcc = await db.ChartOfAccounts.FirstAsync(a => a.CompanyId == tenant.CompanyId && a.Code == "4101-01", ct);
            var invAcc = await db.ChartOfAccounts.FirstAsync(a => a.CompanyId == tenant.CompanyId && a.Code == "1104-01", ct);
            var taxAcc = await db.ChartOfAccounts.FirstAsync(a => a.CompanyId == tenant.CompanyId && a.Code == "2103-01", ct);

            var journal = new JournalEntry(
                inv.CompanyId, inv.BranchId, $"JRN-{inv.InvoiceNumber}",
                inv.InvoiceDate, inv.InvoiceNumber, tenant.UserId, $"Posting {inv.InvoiceNumber}");

            if (inv.InvoiceType == "OUT_INVOICE")
            {
                journal.AddLine(arAcc.Id, inv.GrandTotal, 0m, $"Piutang {inv.InvoiceNumber}");
                journal.AddLine(salesAcc.Id, 0m, inv.Subtotal, "Pendapatan Penjualan");
                if (inv.TaxAmount > 0) journal.AddLine(taxAcc.Id, 0m, inv.TaxAmount, "PPN Keluaran");
            }
            else
            {
                journal.AddLine(invAcc.Id, inv.GrandTotal, 0m, $"Pembelian {inv.InvoiceNumber}");
                journal.AddLine(apAcc.Id, 0m, inv.GrandTotal, $"Hutang {inv.InvoiceNumber}");
            }

            journal.Post();
            db.JournalEntries.Add(journal);
            inv.Status = "POSTED";
            inv.JournalEntryId = journal.Id;
            await db.SaveChangesAsync(ct);
            return Results.Ok(inv);
        }).WithMetadata(new RequiresPermissionAttribute("invoicing.invoice.write"));

        invGroup.MapPost("/invoices/{id:guid}/pay", async (Guid id, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var inv = await db.Invoices.FirstOrDefaultAsync(i => i.Id == id && i.CompanyId == tenant.CompanyId, ct);
            if (inv is null) return Results.NotFound();
            if (inv.Status != "POSTED") return Results.BadRequest(new { error = "Hanya faktur POSTED yang dapat dibayar." });

            var cashAcc = await db.ChartOfAccounts.FirstAsync(a => a.CompanyId == tenant.CompanyId && a.Code == "1101-01", ct);
            var arAcc = await db.ChartOfAccounts.FirstAsync(a => a.CompanyId == tenant.CompanyId && a.Code == "1103-01", ct);
            var apAcc = await db.ChartOfAccounts.FirstAsync(a => a.CompanyId == tenant.CompanyId && a.Code == "2101-01", ct);

            var journal = new JournalEntry(
                inv.CompanyId, inv.BranchId, $"PAY-{inv.InvoiceNumber}",
                DateOnly.FromDateTime(DateTime.UtcNow), inv.InvoiceNumber, tenant.UserId, $"Pembayaran {inv.InvoiceNumber}");

            if (inv.InvoiceType == "OUT_INVOICE")
            {
                journal.AddLine(cashAcc.Id, inv.GrandTotal, 0m, $"Kas Masuk {inv.InvoiceNumber}");
                journal.AddLine(arAcc.Id, 0m, inv.GrandTotal, $"Pelunasan Piutang {inv.InvoiceNumber}");
            }
            else
            {
                journal.AddLine(apAcc.Id, inv.GrandTotal, 0m, $"Pelunasan Hutang {inv.InvoiceNumber}");
                journal.AddLine(cashAcc.Id, 0m, inv.GrandTotal, $"Kas Keluar {inv.InvoiceNumber}");
            }

            journal.Post();
            db.JournalEntries.Add(journal);
            inv.Status = "PAID";
            await db.SaveChangesAsync(ct);
            return Results.Ok(inv);
        }).WithMetadata(new RequiresPermissionAttribute("invoicing.invoice.write"));

        invGroup.MapPost("/invoices/{id:guid}/cancel", async (Guid id, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var inv = await db.Invoices.FirstOrDefaultAsync(i => i.Id == id && i.CompanyId == tenant.CompanyId, ct);
            if (inv is null) return Results.NotFound();
            if (inv.Status == "PAID") return Results.BadRequest(new { error = "Faktur yang sudah lunas tidak dapat dibatalkan." });
            inv.Status = "CANCELLED";
            await db.SaveChangesAsync(ct);
            return Results.Ok(inv);
        }).WithMetadata(new RequiresPermissionAttribute("invoicing.invoice.write"));

        // Posted (unpaid) or cancelled → Draft. A posted journal is reversed so the books stay balanced.
        invGroup.MapPost("/invoices/{id:guid}/reset-draft", async (Guid id, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var inv = await db.Invoices.FirstOrDefaultAsync(i => i.Id == id && i.CompanyId == tenant.CompanyId, ct);
            if (inv is null) return Results.NotFound();
            if (inv.Status is not ("POSTED" or "CANCELLED"))
                return Results.BadRequest(new { error = inv.Status == "PAID" ? "Faktur yang sudah lunas tidak bisa dikembalikan ke Draft." : "Faktur sudah Draft." });
            if (inv.JournalEntryId is Guid jid)
            {
                var journal = await db.JournalEntries.Include(j => j.Lines).FirstOrDefaultAsync(j => j.Id == jid && j.CompanyId == tenant.CompanyId, ct);
                if (journal is not null && journal.Status == JournalStatus.Posted)
                {
                    var reversal = new JournalEntry(inv.CompanyId, inv.BranchId, $"REV-{journal.JournalNumber}", DateOnly.FromDateTime(DateTime.UtcNow),
                        inv.InvoiceNumber, tenant.UserId, $"Pembalik {journal.JournalNumber} (reset ke Draft)");
                    foreach (var l in journal.Lines) reversal.AddLine(l.AccountId, l.Credit, l.Debit, $"Pembalik: {l.Description}", l.PartnerId);
                    reversal.Post();
                    db.JournalEntries.Add(reversal);
                    journal.MarkReversed();
                }
                inv.JournalEntryId = null;
            }
            inv.Status = "DRAFT";
            await db.SaveChangesAsync(ct);
            return Results.Ok(inv);
        }).WithMetadata(new RequiresPermissionAttribute("invoicing.invoice.write"));

        invGroup.MapGet("/accounts", async (ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var accounts = await db.ChartOfAccounts
                .Where(a => a.CompanyId == tenant.CompanyId)
                .OrderBy(a => a.Code)
                .ToListAsync(ct);
            return Results.Ok(accounts);
        }).WithMetadata(new RequiresPermissionAttribute("accounting.journal.read"));

        invGroup.MapGet("/journals", async (ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var journals = await db.JournalEntries
                .Include(j => j.Lines)
                .Where(j => j.CompanyId == tenant.CompanyId)
                .OrderByDescending(j => j.CreatedAt)
                .ToListAsync(ct);

            return Results.Ok(journals.Select(j => new
            {
                j.Id,
                j.JournalNumber,
                j.PostingDate,
                j.ReferenceDoc,
                j.Description,
                status = j.Status.ToString().ToUpperInvariant(),
                j.TotalDebit,
                j.TotalCredit,
                lines = j.Lines
            }));
        }).WithMetadata(new RequiresPermissionAttribute("accounting.journal.read"));

        invGroup.MapGet("/export/journals.csv", async (ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var journals = await db.JournalEntries
                .Where(j => j.CompanyId == tenant.CompanyId)
                .OrderBy(j => j.PostingDate)
                .ToListAsync(ct);

            var sb = new StringBuilder();
            sb.AppendLine("JournalNumber,PostingDate,ReferenceDoc,Status,TotalDebit,TotalCredit,Description");
            foreach (var j in journals)
            {
                sb.AppendLine(string.Join(",",
                    SpreadsheetExportSanitizer.SanitizeCell(j.JournalNumber),
                    SpreadsheetExportSanitizer.SanitizeCell(j.PostingDate.ToString("yyyy-MM-dd")),
                    SpreadsheetExportSanitizer.SanitizeCell(j.ReferenceDoc),
                    SpreadsheetExportSanitizer.SanitizeCell(j.Status.ToString()),
                    j.TotalDebit.ToString("0.0000"),
                    j.TotalCredit.ToString("0.0000"),
                    SpreadsheetExportSanitizer.SanitizeCell(j.Description)));
            }

            return Results.File(Encoding.UTF8.GetBytes(sb.ToString()), "text/csv", "saka-journals.csv");
        }).WithMetadata(new RequiresPermissionAttribute("accounting.journal.read"));

        // ============================================================
        // 2. SAKA PRIME (ENTERPRISE): FULL ACCOUNTING REPORTS & DASHBOARD
        // ============================================================
        var accPrimeGroup = endpoints.MapGroup("/api/accounting")
            .RequireAuthorization()
            .WithMetadata(new RequiresInstalledModuleAttribute("accounting"))
            .WithMetadata(new RequiresPrimeEditionAttribute("FULL_ACCOUNTING"))
            .WithTags("Accounting (SAKA Prime)");

        accPrimeGroup.MapPost("/journals", async (CreateJournalRequest req, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            if (req.Lines is null || req.Lines.Count == 0)
                return Results.BadRequest(new { error = "Minimal satu baris jurnal diperlukan." });

            var number = await SequenceService.NextAsync(db, tenant.CompanyId, "account.journal.entry", req.PostingDate,
                n => db.JournalEntries.AnyAsync(j => j.CompanyId == tenant.CompanyId && j.JournalNumber == n, ct), ct);

            var journal = new JournalEntry(
                tenant.CompanyId, tenant.BranchId, number,
                req.PostingDate, req.ReferenceDoc, tenant.UserId, req.Description);

            foreach (var line in req.Lines)
                journal.AddLine(line.AccountId, line.Debit, line.Credit, line.Description);

            if (req.PostImmediately) journal.Post();
            db.JournalEntries.Add(journal);
            await db.SaveChangesAsync(ct);
            return Results.Created($"/api/invoicing/journals/{journal.Id}", journal);
        }).WithMetadata(new RequiresPermissionAttribute("accounting.journal.write"));

        accPrimeGroup.MapPost("/journals/{id:guid}/post", async (Guid id, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var journal = await db.JournalEntries.Include(j => j.Lines).FirstOrDefaultAsync(j => j.Id == id && j.CompanyId == tenant.CompanyId, ct);
            if (journal is null) return Results.NotFound();
            journal.Post();
            await db.SaveChangesAsync(ct);
            return Results.Ok(journal);
        }).WithMetadata(new RequiresPermissionAttribute("accounting.journal.write"));

        accPrimeGroup.MapGet("/reports/dashboard", async (ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var invoices = await db.Invoices.Where(i => i.CompanyId == tenant.CompanyId).ToListAsync(ct);
            var salesOrders = await db.SalesOrders.Where(s => s.CompanyId == tenant.CompanyId).ToListAsync(ct);
            var purchaseOrders = await db.PurchaseOrders.Where(p => p.CompanyId == tenant.CompanyId).ToListAsync(ct);
            var accounts = await db.ChartOfAccounts.Where(a => a.CompanyId == tenant.CompanyId).ToListAsync(ct);
            var journals = await db.JournalEntries.Include(j => j.Lines).Where(j => j.CompanyId == tenant.CompanyId).ToListAsync(ct);

            var postedLines = journals.Where(j => j.Status == JournalStatus.Posted).SelectMany(j => j.Lines).ToList();
            decimal BalanceForCode(string prefix)
            {
                var ids = accounts.Where(a => a.Code.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)).Select(a => a.Id).ToHashSet();
                return postedLines.Where(l => ids.Contains(l.AccountId)).Sum(l => l.Debit - l.Credit);
            }

            var outInvoices = invoices.Where(i => i.InvoiceType == "OUT_INVOICE").ToList();
            var inInvoices = invoices.Where(i => i.InvoiceType == "IN_INVOICE").ToList();

            return Results.Ok(new
            {
                salesJournal = new
                {
                    toValidate = salesOrders.Count(s => s.Status == "DRAFT"),
                    unpaidCount = outInvoices.Count(i => i.Status == "POSTED"),
                    unpaidAmount = outInvoices.Where(i => i.Status == "POSTED").Sum(i => i.GrandTotal),
                    lateCount = outInvoices.Count(i => i.Status == "POSTED" && i.DueDate < DateOnly.FromDateTime(DateTime.UtcNow)),
                    series = new[]
                    {
                        new { label = "Due", value = (double)outInvoices.Where(i => i.Status == "DRAFT").Sum(i => i.GrandTotal) },
                        new { label = "22-28 Nov", value = (double)(outInvoices.Sum(i => i.GrandTotal) * 0.25m) },
                        new { label = "This Week", value = (double)outInvoices.Where(i => i.Status == "POSTED").Sum(i => i.GrandTotal) },
                        new { label = "6-12 Dec", value = (double)salesOrders.Where(s => s.Status == "CONFIRMED").Sum(s => s.GrandTotal) * 0.4 },
                        new { label = "Not Due", value = (double)salesOrders.Where(s => s.Status == "CONFIRMED").Sum(s => s.GrandTotal) }
                    }
                },
                purchaseJournal = new
                {
                    toValidate = purchaseOrders.Count(p => p.Status == "DRAFT") + inInvoices.Count(i => i.Status == "DRAFT"),
                    toPayCount = inInvoices.Count,
                    toPayAmount = inInvoices.Sum(i => i.GrandTotal),
                    series = new[]
                    {
                        new { label = "Due", value = 0.0 },
                        new { label = "22-28 Nov", value = (double)inInvoices.Where(i => i.Status == "DRAFT").Sum(i => i.GrandTotal) },
                        new { label = "This Week", value = (double)inInvoices.Where(i => i.Status == "POSTED").Sum(i => i.GrandTotal) },
                        new { label = "6-12 Dec", value = (double)purchaseOrders.Where(p => p.Status == "CONFIRMED").Sum(p => p.GrandTotal) * 0.5 },
                        new { label = "Not Due", value = (double)purchaseOrders.Where(p => p.Status == "CONFIRMED").Sum(p => p.GrandTotal) }
                    }
                },
                bankJournal = new
                {
                    balance = BalanceForCode("1101"),
                    lastStatement = BalanceForCode("1101") * 0.96m,
                    toReconcile = outInvoices.Count(i => i.Status == "POSTED") + inInvoices.Count(i => i.Status == "DRAFT"),
                    series = new[]
                    {
                        new { label = "W1", value = (double)(BalanceForCode("1101") * 0.72m) },
                        new { label = "W2", value = (double)(BalanceForCode("1101") * 0.81m) },
                        new { label = "W3", value = (double)(BalanceForCode("1101") * 0.89m) },
                        new { label = "W4", value = (double)BalanceForCode("1101") }
                    }
                },
                miscJournal = new
                {
                    draftEntries = journals.Count(j => j.Status == JournalStatus.Draft),
                    postedEntries = journals.Count(j => j.Status == JournalStatus.Posted),
                    inventoryValue = BalanceForCode("1104")
                }
            });
        }).WithMetadata(new RequiresPermissionAttribute("accounting.journal.read"));

        accPrimeGroup.MapGet("/reports/balance-sheet", async (bool? includeDrafts, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var accounts = await db.ChartOfAccounts.Where(a => a.CompanyId == tenant.CompanyId).OrderBy(a => a.Code).ToListAsync(ct);
            var journals = await db.JournalEntries.Include(j => j.Lines).Where(j => j.CompanyId == tenant.CompanyId).ToListAsync(ct);

            int draftCount = journals.Count(j => j.Status == JournalStatus.Draft);
            var activeJournals = (includeDrafts == true) ? journals : journals.Where(j => j.Status == JournalStatus.Posted).ToList();
            var lines = activeJournals.SelectMany(j => j.Lines).ToList();

            decimal SumType(string accType, string? codePrefix = null)
            {
                var ids = accounts
                    .Where(a => a.AccountType == accType && (codePrefix == null || a.Code.StartsWith(codePrefix, StringComparison.OrdinalIgnoreCase)))
                    .Select(a => a.Id)
                    .ToHashSet();
                var raw = lines.Where(l => ids.Contains(l.AccountId)).Sum(l => l.Debit - l.Credit);
                return accType is "LIABILITY" or "EQUITY" or "REVENUE" ? -raw : raw;
            }

            decimal bankAndCash = SumType("ASSET", "1101");
            decimal receivables = SumType("ASSET", "1103");
            decimal inventory = SumType("ASSET", "1104");
            decimal totalCurrentAssets = bankAndCash + receivables + inventory;
            decimal payables = SumType("LIABILITY", "2101");
            decimal taxesPayable = SumType("LIABILITY", "2103");
            decimal totalLiabilities = payables + taxesPayable;
            decimal equityCapital = SumType("EQUITY", "3101");
            decimal revenue = SumType("REVENUE");
            decimal expenses = SumType("EXPENSE");
            decimal currentYearEarnings = revenue - expenses;
            decimal totalEquity = equityCapital + currentYearEarnings;

            return Results.Ok(new
            {
                asOfDate = DateOnly.FromDateTime(DateTime.UtcNow),
                draftJournalsCount = draftCount,
                assets = new { bankAndCash, receivables, inventory, totalCurrentAssets, fixedAssets = 0m, totalAssets = totalCurrentAssets },
                liabilities = new { payables, taxesPayable, totalCurrentLiabilities = totalLiabilities, totalLiabilities },
                equity = new { equityCapital, currentYearEarnings, totalEquity },
                totalLiabilitiesAndEquity = totalLiabilities + totalEquity
            });
        }).WithMetadata(new RequiresPermissionAttribute("accounting.journal.read"));
    }

    /// <summary>Validates editable lines; returns (error, lines) — lines null when the request has none.</summary>
    private static async Task<(string? Error, List<InvoiceLine>? Lines)> BuildLinesAsync(List<InvoiceLineInput>? input, Guid companyId, SakaDbContext db, CancellationToken ct)
    {
        if (input is null || input.Count == 0) return (null, null);
        if (input.Count > 500) return ("Maksimal 500 baris per faktur.", null);
        var ids = input.Where(l => l.ItemId is not null).Select(l => l.ItemId!.Value).Distinct().ToList();
        var items = await db.Items.AsNoTracking().Where(i => i.CompanyId == companyId && ids.Contains(i.Id)).ToDictionaryAsync(i => i.Id, ct);
        var lines = new List<InvoiceLine>();
        foreach (var (l, n) in input.Select((l, n) => (l, n + 1)))
        {
            Item? item = null;
            if (l.ItemId is Guid id && !items.TryGetValue(id, out item)) return ($"Baris {n}: produk tidak ditemukan.", null);
            var desc = string.IsNullOrWhiteSpace(l.Description) ? item is null ? null : $"[{item.Sku}] {item.Name}" : l.Description.Trim();
            if (desc is null) return ($"Baris {n}: isi produk atau label.", null);
            if (desc.Length > 500) return ($"Baris {n}: label terlalu panjang.", null);
            if (l.Qty <= 0) return ($"Baris {n}: quantity harus > 0.", null);
            if (l.UnitPrice < 0) return ($"Baris {n}: harga tidak boleh negatif.", null);
            lines.Add(new InvoiceLine
            {
                ItemId = item?.Id, Description = desc, Qty = l.Qty, Uom = item?.Uom,
                UnitPrice = l.UnitPrice, Subtotal = Math.Round(l.Qty * l.UnitPrice, 2)
            });
        }
        return (null, lines);
    }
}
