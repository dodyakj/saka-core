using System.Globalization;
using Microsoft.EntityFrameworkCore;

namespace Saka.Core.Infrastructure.Persistence;

/// <summary>One setting on the Settings page (per company), grouped by app like a classic ERP's res.config.settings.</summary>
public sealed record SettingDef(
    string Key, string App, string Section, string Label, string Help, string Type, string Default,
    IReadOnlyList<(string Value, string Label)>? Options = null, decimal? Min = null, decimal? Max = null);

/// <summary>
/// Per-company app settings stored as system parameters (<c>{companyId}|{key}</c>). Every setting here is read by
/// the business logic; the Settings page lists them by app.
/// </summary>
public static class CompanySettings
{
    public const string SaleTax = "sale.tax_rate";
    public const string QuotationValidity = "sale.quotation_validity_days";
    public const string DefaultInvoicePolicy = "sale.default_invoice_policy";
    public const string SaleTerms = "sale.terms";
    public const string PurchaseTax = "purchase.tax_rate";
    public const string BillControl = "purchase.bill_control";
    public const string Backorder = "stock.backorder";
    public const string LowStock = "stock.low_stock_threshold";
    public const string CustomerTerms = "account.customer_payment_days";
    public const string VendorTerms = "account.vendor_payment_days";
    public const string InvoiceTerms = "account.invoice_terms";

    public static readonly IReadOnlyList<SettingDef> All =
    [
        new(SaleTax, "sales", "Pricing", "Default Sales Tax (%)", "PPN untuk quotation / sales order baru", "number", "11", Min: 0, Max: 100),
        new(QuotationValidity, "sales", "Quotations & Orders", "Quotation Validity (days)", "Masa berlaku penawaran yang dicetak di quotation", "number", "30", Min: 1, Max: 365),
        new(DefaultInvoicePolicy, "sales", "Invoicing", "Default Invoicing Policy", "Kebijakan invoice untuk produk baru", "select", "order",
            [("order", "Invoice what is ordered"), ("delivery", "Invoice what is delivered")]),
        new(SaleTerms, "sales", "Quotations & Orders", "Default Terms & Conditions", "Dicetak di bawah quotation / sales order", "text", ""),

        new(PurchaseTax, "purchase", "Pricing", "Default Purchase Tax (%)", "PPN untuk RFQ / purchase order baru", "number", "11", Min: 0, Max: 100),
        new(BillControl, "purchase", "Invoicing", "Bill Control", "Kuantitas yang ditagihkan saat Create Bill", "select", "received",
            [("received", "Received quantities"), ("ordered", "Ordered quantities")]),

        new(Backorder, "inventory", "Operations", "Backorders", "Saat memvalidasi transfer dengan kuantitas kurang dari permintaan", "select", "ask",
            [("ask", "Ask (Create Backorder?)"), ("always", "Always create backorder"), ("never", "Never create backorder")]),
        new(LowStock, "inventory", "Products", "Low Stock Threshold", "Batas filter 'Stok menipis' di daftar produk", "number", "10", Min: 0, Max: 1000000),

        new(CustomerTerms, "invoicing", "Payment Terms", "Customer Payment Terms (days)", "Jatuh tempo default invoice customer", "number", "30", Min: 0, Max: 365),
        new(VendorTerms, "invoicing", "Payment Terms", "Vendor Payment Terms (days)", "Jatuh tempo default vendor bill", "number", "14", Min: 0, Max: 365),
        new(InvoiceTerms, "invoicing", "Customer Invoices", "Default Terms & Conditions", "Dicetak di invoice customer", "text", "")
    ];

    private static readonly Dictionary<string, SettingDef> ByKey = All.ToDictionary(d => d.Key);

    private static string Param(Guid companyId, string key) => $"{companyId:N}|{key}";

    public static async Task<Dictionary<string, string>> GetAllAsync(SakaDbContext db, Guid companyId, CancellationToken ct = default)
    {
        var prefix = $"{companyId:N}|";
        var stored = await db.ConfigParameters.AsNoTracking().Where(p => p.Key.StartsWith(prefix)).ToListAsync(ct);
        var map = All.ToDictionary(d => d.Key, d => d.Default);
        foreach (var p in stored)
        {
            var k = p.Key[prefix.Length..];
            if (map.ContainsKey(k)) map[k] = p.Value;
        }
        return map;
    }

    public static async Task<string> GetAsync(SakaDbContext db, Guid companyId, string key, CancellationToken ct = default)
    {
        var p = Param(companyId, key);
        return await db.ConfigParameters.AsNoTracking().Where(x => x.Key == p).Select(x => x.Value).FirstOrDefaultAsync(ct) ?? ByKey[key].Default;
    }

    public static async Task<decimal> GetDecimalAsync(SakaDbContext db, Guid companyId, string key, CancellationToken ct = default) =>
        decimal.TryParse(await GetAsync(db, companyId, key, ct), NumberStyles.Number, CultureInfo.InvariantCulture, out var v) ? v
            : decimal.Parse(ByKey[key].Default, CultureInfo.InvariantCulture);

    /// <summary>Validates and saves the given values; returns an error or null.</summary>
    public static async Task<string?> SaveAsync(SakaDbContext db, Guid companyId, IReadOnlyDictionary<string, string?> values, CancellationToken ct = default)
    {
        var clean = new Dictionary<string, string>();
        foreach (var (key, raw) in values)
        {
            if (!ByKey.TryGetValue(key, out var def)) return $"Setting tidak dikenal: {key}";
            var v = (raw ?? "").Trim();
            switch (def.Type)
            {
                case "number":
                    if (!decimal.TryParse(v, NumberStyles.Number, CultureInfo.InvariantCulture, out var n)) return $"{def.Label}: harus angka.";
                    if ((def.Min is { } min && n < min) || (def.Max is { } max && n > max)) return $"{def.Label}: harus {def.Min}–{def.Max}.";
                    v = n.ToString(CultureInfo.InvariantCulture);
                    break;
                case "select":
                    if (def.Options!.All(o => o.Value != v)) return $"{def.Label}: pilihan tidak valid.";
                    break;
                case "text":
                    if (v.Length > 2000) return $"{def.Label}: maksimal 2000 karakter.";
                    break;
            }
            clean[key] = v;
        }
        foreach (var (key, v) in clean)
        {
            var p = Param(companyId, key);
            var row = await db.ConfigParameters.FirstOrDefaultAsync(x => x.Key == p, ct);
            if (row is null) db.ConfigParameters.Add(new ConfigParameter { Key = p, Value = v });
            else row.Value = v;
        }
        await db.SaveChangesAsync(ct);
        return null;
    }
}
