using Microsoft.EntityFrameworkCore;

namespace Saka.Core.Infrastructure.Persistence;

/// <summary>
/// Line amounts like Odoo's <c>account.tax.compute_all</c>: price after discount, then each tax of the line
/// (percent, fixed per unit, percent-of-price-tax-included / division; "price included" taxes are taken out
/// of the price first). Amounts are rounded to 2 decimals.
/// </summary>
public static class TaxEngine
{
    public sealed record TaxAmount(Tax Tax, decimal Base, decimal Amount);
    public sealed record Result(decimal Untaxed, decimal Tax, decimal Total, IReadOnlyList<TaxAmount> Taxes);

    public static Result Compute(decimal priceUnit, decimal qty, decimal discount, IEnumerable<Tax> taxes)
    {
        var list = taxes.Where(t => t.AmountType != "GROUP").OrderBy(t => t.Sequence).ToList();
        var gross = priceUnit * (1 - discount / 100m) * qty;

        // price-included taxes are inside the price: take them out to get the untaxed base
        decimal inclPercent = list.Where(t => t.PriceInclude && t.AmountType == "PERCENT").Sum(t => t.Amount);
        decimal inclFixed = list.Where(t => t.PriceInclude && t.AmountType == "FIXED").Sum(t => t.Amount) * qty;
        decimal inclDivision = list.Where(t => t.PriceInclude && t.AmountType == "DIVISION").Sum(t => t.Amount);
        var baseAmount = (gross - inclFixed) / (1 + inclPercent / 100m);
        if (inclDivision > 0) baseAmount *= 1 - inclDivision / 100m;
        baseAmount = Math.Round(baseAmount, 2);

        var amounts = new List<TaxAmount>();
        foreach (var t in list)
        {
            var amt = t.AmountType switch
            {
                "FIXED" => t.Amount * qty,
                // tax = r% of the tax-included price: base / (1 − r) × r
                "DIVISION" => t.Amount >= 100 ? 0 : baseAmount / (1 - t.Amount / 100m) * t.Amount / 100m,
                _ => baseAmount * t.Amount / 100m
            };
            amounts.Add(new TaxAmount(t, baseAmount, Math.Round(amt, 2)));
        }
        var tax = amounts.Sum(a => a.Amount);
        return new Result(baseAmount, tax, baseAmount + tax, amounts);
    }

    /// <summary>Percent summary of a set of taxes (legacy <c>TaxRate</c> column, printouts).</summary>
    public static decimal Rate(IEnumerable<Tax> taxes) => taxes.Where(t => t.AmountType is "PERCENT" or "DIVISION").Sum(t => t.Amount);

    /// <summary>Taxes of the given ids for a company (unknown ids are ignored).</summary>
    public static async Task<List<Tax>> LoadAsync(SakaDbContext db, Guid companyId, IEnumerable<Guid>? ids, CancellationToken ct)
    {
        var list = ids?.Distinct().ToList() ?? [];
        if (list.Count == 0) return [];
        return await db.Set<Tax>().Where(t => t.CompanyId == companyId && list.Contains(t.Id)).ToListAsync(ct);
    }
}

/// <summary>
/// Unit of measure conversion over the uom.uom master: a unit is either a reference unit or
/// <c>RelativeFactor</c> × its reference unit. Conversion only works inside one reference family.
/// Products keep their unit as text (<c>Item.Uom</c>), matched by name.
/// </summary>
public sealed class UomConverter
{
    private readonly Dictionary<Guid, UnitOfMeasure> byId;
    private readonly Dictionary<string, UnitOfMeasure> byName;

    private UomConverter(List<UnitOfMeasure> all)
    {
        byId = all.ToDictionary(u => u.Id);
        byName = all.GroupBy(u => u.Name.ToUpperInvariant()).ToDictionary(g => g.Key, g => g.First());
    }

    public static async Task<UomConverter> LoadAsync(SakaDbContext db, Guid companyId, CancellationToken ct) =>
        new(await db.Set<UnitOfMeasure>().AsNoTracking().Where(u => u.CompanyId == companyId).ToListAsync(ct));

    public UnitOfMeasure? ByName(string? name) => name is null ? null : byName.GetValueOrDefault(name.Trim().ToUpperInvariant());
    public UnitOfMeasure? ById(Guid? id) => id is { } x ? byId.GetValueOrDefault(x) : null;
    public string? NameOf(Guid? id) => ById(id)?.Name;

    private (Guid Root, decimal Factor) Ref(UnitOfMeasure u) => u.RelativeUomId is { } r ? (r, u.RelativeFactor) : (u.Id, 1m);

    /// <summary>
    /// How many product units one <paramref name="lineUomId"/> holds (1 when the line has no unit or the same unit).
    /// Throws when the units are in different families (e.g. kg vs Units).
    /// </summary>
    public decimal Factor(string? productUom, Guid? lineUomId)
    {
        var line = ById(lineUomId);
        var prod = ByName(productUom);
        if (line is null || prod is null || line.Id == prod.Id) return 1m;
        var (lr, lf) = Ref(line);
        var (pr, pf) = Ref(prod);
        if (lr != pr) throw new InvalidOperationException($"Satuan '{line.Name}' tidak bisa dikonversi ke satuan produk '{prod.Name}'.");
        return pf == 0 ? 1m : lf / pf;
    }
}
