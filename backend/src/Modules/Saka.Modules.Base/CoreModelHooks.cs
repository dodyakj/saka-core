using Microsoft.EntityFrameworkCore;
using Saka.Core.Infrastructure.Persistence;
using Saka.SharedKernel.Orm;

namespace Saka.Modules.Base;

/// <summary>res.partner: code is unique per company and normalised to upper case.</summary>
public sealed class PartnerHooks : ModelHooks<Partner>
{
    public override string Model => "res.partner";

    public override void OnChange(Partner p, IReadOnlySet<string> changed)
    {
        if (changed.Contains("code")) p.Code = p.Code.Trim().ToUpperInvariant();
    }

    public override async Task<IReadOnlyList<string>> ConstrainsAsync(Partner p, IQueryable<Partner> others, CancellationToken ct)
    {
        var errors = new List<string>();
        if (!string.IsNullOrEmpty(p.Code) && await others.AnyAsync(o => o.Id != p.Id && o.Code == p.Code, ct))
            errors.Add($"Kode partner '{p.Code}' sudah dipakai.");
        if (p.CreditLimit < 0) errors.Add("Credit limit tidak boleh negatif.");
        if (p.PaymentTermsDays is < 0 or > 365) errors.Add("Payment terms harus 0 – 365 hari.");
        return errors;
    }
}

/// <summary>product.product: unique SKU, non-negative prices.</summary>
public sealed class ProductHooks : ModelHooks<Item>
{
    public override string Model => "product.product";

    public override void OnChange(Item i, IReadOnlySet<string> changed)
    {
        if (changed.Contains("sku")) i.Sku = i.Sku.Trim().ToUpperInvariant();
    }

    public override async Task<IReadOnlyList<string>> ConstrainsAsync(Item i, IQueryable<Item> others, CancellationToken ct)
    {
        var errors = new List<string>();
        if (!string.IsNullOrEmpty(i.Sku) && await others.AnyAsync(o => o.Id != i.Id && o.Sku == i.Sku, ct))
            errors.Add($"SKU '{i.Sku}' sudah dipakai.");
        if (i.SalesPrice < 0 || i.StandardCost < 0) errors.Add("Harga tidak boleh negatif.");
        if (i.CustomerTaxRate is < 0 or > 100 || i.VendorTaxRate is < 0 or > 100) errors.Add("Pajak harus 0 – 100%.");
        if (i.Weight < 0 || i.Volume < 0 || i.MinPurchaseQty < 0) errors.Add("Berat, volume, dan minimum pembelian tidak boleh negatif.");
        if (i.VendorLeadTime < 0 || i.SaleDelay < 0) errors.Add("Lead time tidak boleh negatif.");
        if (i.ReorderMin < 0 || (i.ReorderMax > 0 && i.ReorderMax < i.ReorderMin)) errors.Add("Reorder Max harus ≥ Reorder Min.");
        if (!string.IsNullOrEmpty(i.Barcode) && await others.AnyAsync(o => o.Id != i.Id && o.Barcode == i.Barcode, ct))
            errors.Add($"Barcode '{i.Barcode}' sudah dipakai produk lain.");
        return errors;
    }
}

/// <summary>account.account: unique code.</summary>
public sealed class AccountHooks : ModelHooks<ChartOfAccount>
{
    public override string Model => "account.account";

    public override async Task<IReadOnlyList<string>> ConstrainsAsync(ChartOfAccount a, IQueryable<ChartOfAccount> others, CancellationToken ct) =>
        !string.IsNullOrEmpty(a.Code) && await others.AnyAsync(o => o.Id != a.Id && o.Code == a.Code, ct)
            ? [$"Kode akun '{a.Code}' sudah dipakai."]
            : [];
}

/// <summary>product.category: no cycles in the parent chain.</summary>
public sealed class ProductCategoryHooks : ModelHooks<ProductCategory>
{
    public override string Model => "product.category";

    public override async Task<IReadOnlyList<string>> ConstrainsAsync(ProductCategory c, IQueryable<ProductCategory> others, CancellationToken ct)
    {
        var seen = new HashSet<Guid> { c.Id };
        for (var p = c.ParentId; p is Guid id; )
        {
            if (!seen.Add(id)) return ["Kategori tidak boleh menjadi induk dirinya sendiri (siklus)."];
            p = await others.Where(o => o.Id == id).Select(o => o.ParentId).FirstOrDefaultAsync(ct);
        }
        return [];
    }

    public static async Task EnsureDefaultsAsync(SakaDbContext db, Guid companyId, CancellationToken ct = default)
    {
        if (await db.ProductCategories.AnyAsync(c => c.CompanyId == companyId, ct)) return;
        var all = new ProductCategory { CompanyId = companyId, Name = "All" };
        db.ProductCategories.AddRange(all,
            new ProductCategory { CompanyId = companyId, Name = "Saleable", ParentId = all.Id },
            new ProductCategory { CompanyId = companyId, Name = "Services", ParentId = all.Id });
        await db.SaveChangesAsync(ct);
    }
}
