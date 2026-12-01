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
        var group = endpoints.MapGroup("/api/accounting").RequireAuthorization().WithTags("Accounting");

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
