using Microsoft.EntityFrameworkCore;

namespace Saka.Core.Infrastructure.Persistence;

/// <summary>An order line as sent by a client. Omitted fields take the product's defaults (Odoo product onchange).</summary>
public sealed record OrderLineInput(
    Guid ItemId, decimal Qty, decimal UnitAmount,
    string? Name = null, Guid? UomId = null, decimal Discount = 0, List<Guid>? TaxIds = null, DateOnly? DatePlanned = null);

/// <summary>
/// Builds sale / purchase order lines like Odoo's order line onchange + compute:
/// description, unit, price and taxes default from the product; subtotal / tax / total via <see cref="TaxEngine"/>.
/// </summary>
public sealed class OrderLineBuilder
{
    private readonly SakaDbContext db;
    private readonly Guid companyId;
    private readonly bool purchase;
    private readonly Dictionary<Guid, Item> items;
    private readonly Dictionary<Guid, Tax> taxes;
    public UomConverter Uoms { get; }

    private OrderLineBuilder(SakaDbContext db, Guid companyId, bool purchase, Dictionary<Guid, Item> items, Dictionary<Guid, Tax> taxes, UomConverter uoms)
    {
        this.db = db; this.companyId = companyId; this.purchase = purchase; this.items = items; this.taxes = taxes; Uoms = uoms;
    }

    public static async Task<OrderLineBuilder> CreateAsync(SakaDbContext db, Guid companyId, bool purchase, CancellationToken ct) =>
        new(db, companyId, purchase,
            await db.Items.Where(i => i.CompanyId == companyId).ToDictionaryAsync(i => i.Id, ct),
            await db.Set<Tax>().Where(t => t.CompanyId == companyId).ToDictionaryAsync(t => t.Id, ct),
            await UomConverter.LoadAsync(db, companyId, ct));

    public sealed record Line(Item Item, string Name, Guid? UomId, decimal Qty, decimal Price, decimal Discount, List<Tax> Taxes, TaxEngine.Result Amounts, DateOnly? DatePlanned);

    /// <summary>Validates and computes one line; returns an error message instead of throwing.</summary>
    public (string? Error, Line? Line) Build(OrderLineInput input, int n)
    {
        if (!items.TryGetValue(input.ItemId, out var item)) return ($"Baris {n}: produk tidak ditemukan.", null);
        if (input.Qty <= 0) return ($"Baris {n}: quantity harus > 0.", null);
        if (input.UnitAmount < 0) return ($"Baris {n}: harga tidak boleh negatif.", null);
        if (input.Discount is < 0 or > 100) return ($"Baris {n}: diskon harus 0 – 100%.", null);

        var uomId = input.UomId ?? Uoms.ByName(item.Uom)?.Id;
        if (input.UomId is { } u && Uoms.ById(u) is null) return ($"Baris {n}: satuan tidak ditemukan.", null);
        decimal factor;
        try { factor = Uoms.Factor(item.Uom, uomId); }
        catch (InvalidOperationException ex) { return ($"Baris {n}: {ex.Message}", null); }

        // price of the product is per product unit; a bigger line unit costs proportionally more
        var price = input.UnitAmount > 0 ? input.UnitAmount : (purchase ? item.StandardCost : item.SalesPrice) * factor;
        var defaultTax = purchase ? item.SupplierTaxId : item.TaxId;
        List<Guid> taxIds = input.TaxIds ?? (defaultTax is { } d ? [d] : []);
        var lineTaxes = taxIds.Select(id => taxes.GetValueOrDefault(id)).Where(t => t is not null).Select(t => t!).ToList();
        if (lineTaxes.Count != taxIds.Distinct().Count()) return ($"Baris {n}: pajak tidak ditemukan.", null);

        var name = string.IsNullOrWhiteSpace(input.Name)
            ? $"[{item.Sku}] {(purchase ? item.DescriptionPurchase : item.DescriptionSale) ?? item.Name}"
            : input.Name.Trim();
        if (name.Length > 500) return ($"Baris {n}: deskripsi terlalu panjang.", null);

        return (null, new Line(item, name, uomId, input.Qty, price, input.Discount, lineTaxes,
            TaxEngine.Compute(price, input.Qty, input.Discount, lineTaxes), input.DatePlanned));
    }

    /// <summary>Builds all lines; first error wins.</summary>
    public (string? Error, List<Line> Lines) BuildAll(IReadOnlyList<OrderLineInput>? inputs)
    {
        if (inputs is null || inputs.Count == 0) return ("Minimal satu baris item diperlukan.", []);
        if (inputs.Count > 500) return ("Maksimal 500 baris per dokumen.", []);
        var result = new List<Line>();
        for (var i = 0; i < inputs.Count; i++)
        {
            var (err, line) = Build(inputs[i], i + 1);
            if (err is not null) return (err, []);
            result.Add(line!);
        }
        return (null, result);
    }

    public SalesOrderLine ToSale(Guid orderId, Line l, int seq) => new()
    {
        SalesOrderId = orderId, Sequence = seq, ItemId = l.Item.Id, Name = l.Name, UomId = l.UomId, Qty = l.Qty, UnitPrice = l.Price,
        Discount = l.Discount, Taxes = l.Taxes, Subtotal = l.Amounts.Untaxed, PriceTax = l.Amounts.Tax, PriceTotal = l.Amounts.Total
    };

    public PurchaseOrderLine ToPurchase(Guid orderId, Line l, int seq) => new()
    {
        PurchaseOrderId = orderId, Sequence = seq, ItemId = l.Item.Id, Name = l.Name, UomId = l.UomId, Qty = l.Qty, UnitCost = l.Price,
        Discount = l.Discount, Taxes = l.Taxes, Subtotal = l.Amounts.Untaxed, PriceTax = l.Amounts.Tax, PriceTotal = l.Amounts.Total,
        DatePlanned = l.DatePlanned
    };

    /// <summary>Payment terms of a partner for this kind of document (customer / vendor).</summary>
    public static Guid? PartnerTerm(Partner p, bool purchase) => purchase ? p.SupplierPaymentTermId : p.PaymentTermId;

    /// <summary>Due date from payment terms; falls back to the partner's day count, then the company default.</summary>
    public static async Task<DateOnly> DueDateAsync(SakaDbContext db, Guid companyId, Guid? termId, Partner? partner, bool customer, DateOnly date, CancellationToken ct)
    {
        if (termId is { } t && await db.Set<PaymentTerm>().Where(x => x.Id == t && x.CompanyId == companyId).Select(x => (int?)x.Days).FirstOrDefaultAsync(ct) is { } days)
            return date.AddDays(days);
        if (partner is not null && partner.PaymentTermsDays > 0) return date.AddDays(partner.PaymentTermsDays);
        return date.AddDays((int)await CompanySettings.GetDecimalAsync(db, companyId, customer ? CompanySettings.CustomerTerms : CompanySettings.VendorTerms, ct));
    }
}
