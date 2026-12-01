using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Saka.SharedKernel.Licensing;

namespace Saka.SharedKernel.Modules;

public interface ISakaModule
{
    string Id { get; }
    string Name { get; }
    string Category { get; }
    SakaEdition RequiredEdition { get; }
    void ConfigureServices(IServiceCollection services, IConfiguration configuration);
    void MapEndpoints(IEndpointRouteBuilder endpoints);
}

public sealed class AddonManifest
{
    [JsonPropertyName("id")]
    public string Id { get; set; } = "";

    [JsonPropertyName("name")]
    public string Name { get; set; } = "";

    [JsonPropertyName("version")]
    public string Version { get; set; } = "1.0.0";

    [JsonPropertyName("minCoreVersion")]
    public string MinCoreVersion { get; set; } = "1.0.0";

    [JsonPropertyName("requiredEdition")]
    public string RequiredEdition { get; set; } = "CORE";

    [JsonPropertyName("category")]
    public string Category { get; set; } = "General";

    [JsonPropertyName("license")]
    public string License { get; set; } = "MIT";

    [JsonPropertyName("author")]
    public string Author { get; set; } = "";

    [JsonPropertyName("description")]
    public string Description { get; set; } = "";

    [JsonPropertyName("schemaName")]
    public string SchemaName { get; set; } = "";

    [JsonPropertyName("dependencies")]
    public List<string> Dependencies { get; set; } = [];

    [JsonPropertyName("permissions")]
    public List<string> Permissions { get; set; } = [];

    [JsonPropertyName("uiSlots")]
    public List<string> UiSlots { get; set; } = [];
}

public sealed record ErpAppDescriptor(
    string Id,
    string Name,
    string Category,
    string Edition,
    string FeatureCode,
    string Description,
    string OdooEquivalent,
    bool IsFreeInCore,
    bool IsActive,
    string Route
);

public static class ErpModuleCatalog
{
    public static IReadOnlyList<ErpAppDescriptor> GetCatalog(ILicenseService licenseService, bool primePluginLoaded)
    {
        bool IsPrimeActive(string feature) => primePluginLoaded && licenseService.IsFeatureEnabled(feature);

        return
        [
            // === SAKA CORE (GRATIS / SETARA ODOO COMMUNITY) ===
            new("sales", "Sales", "Penjualan", "CORE", "CORE_SALES",
                "Quotation, Sales Order (SO), Surat Jalan (DO), dan Faktur Penjualan.", "Odoo Sales (CE)", true, true, "/sales"),
            new("purchase", "Purchase", "Rantai Pasok", "CORE", "CORE_PURCHASE",
                "RFQ, Purchase Order (PO), Penerimaan Barang (GR), dan Vendor Bill.", "Odoo Purchase (CE)", true, true, "/purchase"),
            new("inventory", "Inventory & Gudang", "Rantai Pasok", "CORE", "CORE_INVENTORY",
                "Multi-Gudang, saldo real-time (RowVersion), dan Immutable Stock Ledger.", "Odoo Inventory (CE)", true, true, "/inventory"),
            new("accounting", "Invoicing & Basic Accounting", "Keuangan", "CORE", "CORE_ACCOUNTING",
                "Chart of Accounts, Jurnal Umum seimbang, Buku Besar, dan Auto-Jurnal HPP.", "Odoo Invoicing (CE)", true, true, "/accounting"),
            new("crm", "CRM & Partners", "Penjualan", "CORE", "CORE_CRM",
                "Manajemen Pelanggan, Supplier, Credit Limit, dan Termin Pembayaran.", "Odoo CRM / Contacts (CE)", true, true, "/partners"),
            new("addons", "SAKA App Store", "Produktivitas", "CORE", "CORE_ADDONS",
                "Manajer modul komunitas, manifest saka-addon.json, dan aktivasi SAKA Prime.", "Odoo Apps (CE)", true, true, "/addons"),

            // === SAKA PRIME (ENTERPRISE / SETARA ODOO ENTERPRISE) ===
            new("mrp", "Manufacturing (MRP II)", "Rantai Pasok", "PRIME", "MRP_II",
                "BOM bertingkat, Work Order, Shop Floor, Quality Control, & Maintenance.", "Odoo Manufacturing / PLM / Quality (EE)", false, IsPrimeActive("MRP_II"), "/prime/mrp"),
            new("consolidation", "Multi-Company Consolidation", "Keuangan", "PRIME", "CONSOLIDATION",
                "Konsolidasi laporan keuangan lintas entitas PT, eliminasi intercompany, & aset tetap.", "Odoo Full Accounting (EE)", false, IsPrimeActive("CONSOLIDATION"), "/prime/consolidation"),
            new("studio", "SAKA Studio", "Produktivitas", "PRIME", "SAKA_STUDIO",
                "Pembuat custom field, form, dan otomasi workflow tanpa coding dari browser.", "Odoo Studio (EE)", false, IsPrimeActive("SAKA_STUDIO"), "/prime/studio"),
            new("insight", "SAKA Insight (BI & AI)", "Produktivitas", "PRIME", "SAKA_INSIGHT",
                "Spreadsheet BI, demand forecasting berbasis AI, dan analitik eksekutif.", "Odoo Spreadsheet BI & AI (EE)", false, IsPrimeActive("SAKA_INSIGHT"), "/prime/insight"),
            new("indonesia-pack", "E-Faktur Coretax & Bank H2H", "Keuangan", "PRIME", "ID_TAX_BANK",
                "Integrasi Coretax DJP, rekonsiliasi mutasi bank otomatis, & Payroll/BPJS.", "Odoo Enterprise Localization (EE)", false, IsPrimeActive("ID_TAX_BANK"), "/prime/connectors"),
            new("helpdesk-sign", "Helpdesk, Documents & Sign", "Layanan", "PRIME", "HELPDESK_SIGN",
                "Tiket layanan pelanggan, OCR dokumen faktur, tanda tangan digital, & Subscriptions.", "Odoo Helpdesk / Documents / Sign (EE)", false, IsPrimeActive("HELPDESK_SIGN"), "/prime/services")
        ];
    }
}
