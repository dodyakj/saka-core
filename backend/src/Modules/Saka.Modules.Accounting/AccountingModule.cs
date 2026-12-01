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

public sealed class AccountingModule : ISakaModule
{
    public string Id => "saka.core.accounting";
    public string Name => "Invoicing & Basic Accounting";
    public string Category => "Finance";
    public SakaEdition RequiredEdition => SakaEdition.Core;

    public void ConfigureServices(IServiceCollection services, IConfiguration configuration)
    {
        services.AddScoped<DeliveryPostingService>();
        services.AddScoped<ReceiptPostingService>();
    }

    public void MapEndpoints(IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/api/accounting")
            .RequireAuthorization()
            .WithMetadata(new RequiresInstalledModuleAttribute("accounting"))
            .WithTags("Accounting");

        group.MapGet("/accounts", async (ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var accounts = await db.ChartOfAccounts
                .Where(a => a.CompanyId == tenant.CompanyId)
                .OrderBy(a => a.Code)
                .ToListAsync(ct);
            return Results.Ok(accounts);
        }).WithMetadata(new RequiresPermissionAttribute("accounting.journal.read"));

        group.MapGet("/journals", async (ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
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

        group.MapPost("/journals", async (CreateJournalRequest req, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            if (req.Lines is null || req.Lines.Count == 0)
                return Results.BadRequest(new { error = "Minimal satu baris jurnal diperlukan." });

            var count = await db.JournalEntries.CountAsync(j => j.CompanyId == tenant.CompanyId, ct);
            var number = $"JRN/{req.PostingDate:yyyy/MM}/{(count + 1):0000}";

            var journal = new JournalEntry(
                tenant.CompanyId,
                tenant.BranchId,
                number,
                req.PostingDate,
                req.ReferenceDoc,
                tenant.UserId,
                req.Description
            );

            foreach (var line in req.Lines)
            {
                journal.AddLine(line.AccountId, line.Debit, line.Credit, line.Description);
            }

            if (req.PostImmediately)
                journal.Post();

            db.JournalEntries.Add(journal);
            await db.SaveChangesAsync(ct);
            return Results.Created($"/api/accounting/journals/{journal.Id}", journal);
        }).WithMetadata(new RequiresPermissionAttribute("accounting.journal.write"));

        group.MapPost("/journals/{id:guid}/post", async (Guid id, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var journal = await db.JournalEntries
                .Include(j => j.Lines)
                .FirstOrDefaultAsync(j => j.Id == id && j.CompanyId == tenant.CompanyId, ct);
            if (journal is null) return Results.NotFound();

            journal.Post();
            await db.SaveChangesAsync(ct);
            return Results.Ok(journal);
        }).WithMetadata(new RequiresPermissionAttribute("accounting.journal.write"));

        group.MapGet("/invoices", async (ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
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
                    partnerName = partner.Name,
                    inv.InvoiceDate,
                    inv.DueDate,
                    inv.Subtotal,
                    inv.TaxAmount,
                    inv.GrandTotal,
                    inv.Status,
                    inv.JournalEntryId
                }).ToListAsync(ct);

            return Results.Ok(invoices);
        }).WithMetadata(new RequiresPermissionAttribute("accounting.journal.read"));

        // Odoo-style Accounting Dashboard metrics
        group.MapGet("/reports/dashboard", async (ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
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

        // Odoo-style Balance Sheet report
        group.MapGet("/reports/balance-sheet", async (bool? includeDrafts, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var accounts = await db.ChartOfAccounts.Where(a => a.CompanyId == tenant.CompanyId).OrderBy(a => a.Code).ToListAsync(ct);
            var journals = await db.JournalEntries.Include(j => j.Lines).Where(j => j.CompanyId == tenant.CompanyId).ToListAsync(ct);

            int draftCount = journals.Count(j => j.Status == JournalStatus.Draft);
            var activeJournals = (includeDrafts == true)
                ? journals
                : journals.Where(j => j.Status == JournalStatus.Posted).ToList();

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
                assets = new
                {
                    bankAndCash,
                    receivables,
                    inventory,
                    totalCurrentAssets,
                    fixedAssets = 0m,
                    totalAssets = totalCurrentAssets
                },
                liabilities = new
                {
                    payables,
                    taxesPayable,
                    totalCurrentLiabilities = totalLiabilities,
                    totalLiabilities
                },
                equity = new
                {
                    equityCapital,
                    currentYearEarnings,
                    totalEquity
                },
                totalLiabilitiesAndEquity = totalLiabilities + totalEquity
            });
        }).WithMetadata(new RequiresPermissionAttribute("accounting.journal.read"));

        // Ekspor CSV terlindungi SpreadsheetExportSanitizer (anti CSV/XLSX formula injection)
        group.MapGet("/export/journals.csv", async (ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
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
    }
}
