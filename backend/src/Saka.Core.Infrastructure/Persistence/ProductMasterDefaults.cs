using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace Saka.Core.Infrastructure.Persistence;

/// <summary>
/// Links products to their configuration masters: income / expense account (COA), customer / vendor tax
/// (account.tax) and unit of measure (uom.uom). Defaults follow Odoo's company fallbacks:
/// 4101-01 Pendapatan Penjualan, 5101-01 HPP, the first active sales / purchase tax.
/// </summary>
public static class ProductMasterDefaults
{
    public const string IncomeCode = "4101-01";
    public const string ExpenseCode = "5101-01";

    public sealed record Defaults(Guid? Income, Guid? Expense, Guid? SaleTax, Guid? PurchaseTax);

    public static async Task<Defaults> GetAsync(SakaDbContext db, Guid companyId, CancellationToken ct = default)
    {
        var acc = await db.ChartOfAccounts.Where(a => a.CompanyId == companyId && (a.Code == IncomeCode || a.Code == ExpenseCode))
            .Select(a => new { a.Code, a.Id }).ToListAsync(ct);
        var taxes = await db.Set<Tax>().Where(t => t.CompanyId == companyId && t.Active).OrderBy(t => t.Sequence)
            .Select(t => new { t.Id, t.TypeTaxUse }).ToListAsync(ct);
        return new Defaults(
            acc.FirstOrDefault(a => a.Code == IncomeCode)?.Id, acc.FirstOrDefault(a => a.Code == ExpenseCode)?.Id,
            taxes.FirstOrDefault(t => t.TypeTaxUse == "SALE")?.Id, taxes.FirstOrDefault(t => t.TypeTaxUse == "PURCHASE")?.Id);
    }

    /// <summary>Fills a new product's empty master links with the company defaults.</summary>
    public static async Task ApplyAsync(SakaDbContext db, Item item, CancellationToken ct = default)
    {
        var d = await GetAsync(db, item.CompanyId, ct);
        item.IncomeAccountId ??= d.Income;
        item.ExpenseAccountId ??= d.Expense;
        item.TaxId ??= d.SaleTax;
        item.SupplierTaxId ??= d.PurchaseTax;
    }

    /// <summary>
    /// Idempotent per-company backfill: empty accounts → COA defaults, tax rate → matching tax master,
    /// and every UoM text used on a product gets a uom.uom master record.
    /// </summary>
    public static async Task BackfillAsync(SakaDbContext db, Guid companyId, CancellationToken ct = default)
    {
        var d = await GetAsync(db, companyId, ct);
        var items = db.Items.Where(i => i.CompanyId == companyId);
        if (d.Income is { } inc) await items.Where(i => i.IncomeAccountId == null).ExecuteUpdateAsync(s => s.SetProperty(i => i.IncomeAccountId, inc), ct);
        if (d.Expense is { } exp) await items.Where(i => i.ExpenseAccountId == null).ExecuteUpdateAsync(s => s.SetProperty(i => i.ExpenseAccountId, exp), ct);

        // tax rate (legacy %) → the tax master with the same rate, else the default tax
        var taxes = await db.Set<Tax>().Where(t => t.CompanyId == companyId && t.Active).OrderBy(t => t.Sequence)
            .Select(t => new { t.Id, t.TypeTaxUse, t.Amount }).ToListAsync(ct);
        var untaxed = await items.Where(i => i.TaxId == null || i.SupplierTaxId == null).ToListAsync(ct);
        foreach (var i in untaxed)
        {
            i.TaxId ??= taxes.FirstOrDefault(t => t.TypeTaxUse == "SALE" && t.Amount == i.CustomerTaxRate)?.Id ?? d.SaleTax;
            i.SupplierTaxId ??= taxes.FirstOrDefault(t => t.TypeTaxUse == "PURCHASE" && t.Amount == i.VendorTaxRate)?.Id ?? d.PurchaseTax;
        }

        // UoM text on products → uom.uom master
        var uoms = await db.Set<UnitOfMeasure>().Where(u => u.CompanyId == companyId).Select(u => u.Name.ToUpper()).ToListAsync(ct);
        var used = await items.Select(i => i.Uom).Distinct().ToListAsync(ct);
        foreach (var name in used.Where(n => !string.IsNullOrWhiteSpace(n) && !uoms.Contains(n.ToUpper())))
            db.Set<UnitOfMeasure>().Add(new UnitOfMeasure { CompanyId = companyId, Name = name, Sequence = 5 });
        await db.SaveChangesAsync(ct);
    }
}

/// <summary>New products get the master defaults; keeps the legacy tax-rate columns of a product equal to the rate of its linked tax master.</summary>
public sealed class ProductMasterSyncInterceptor : SaveChangesInterceptor
{
    public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData, InterceptionResult<int> result, CancellationToken ct = default)
    {
        if (eventData.Context is SakaDbContext db) await SyncAsync(db, ct);
        return result;
    }

    public override InterceptionResult<int> SavingChanges(DbContextEventData eventData, InterceptionResult<int> result)
    {
        if (eventData.Context is SakaDbContext db) SyncAsync(db, CancellationToken.None).GetAwaiter().GetResult();
        return result;
    }

    private static async Task SyncAsync(SakaDbContext db, CancellationToken ct)
    {
        foreach (var e in db.ChangeTracker.Entries<Item>().Where(e => e.State is EntityState.Added or EntityState.Modified).ToList())
        {
            var i = e.Entity;
            if (e.State == EntityState.Added) await ProductMasterDefaults.ApplyAsync(db, i, ct); // every create path
            if (i.TaxId is { } t && (e.State == EntityState.Added || e.Property(x => x.TaxId).IsModified))
                i.CustomerTaxRate = await db.Set<Tax>().Where(x => x.Id == t).Select(x => x.Amount).FirstOrDefaultAsync(ct);
            if (i.SupplierTaxId is { } s && (e.State == EntityState.Added || e.Property(x => x.SupplierTaxId).IsModified))
                i.VendorTaxRate = await db.Set<Tax>().Where(x => x.Id == s).Select(x => x.Amount).FirstOrDefaultAsync(ct);
        }
    }
}
