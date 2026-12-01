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

[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = true)]
public sealed class RequiresInstalledModuleAttribute : Attribute
{
    public string ModuleId { get; }
    public RequiresInstalledModuleAttribute(string moduleId) => ModuleId = moduleId;
}

public interface IModuleStateService
{
    Task<bool> IsModuleInstalledAsync(Guid companyId, string moduleId, CancellationToken ct = default);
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

    /// <summary>Menus contributed by the add-on (ir.ui.menu records, by convention menuitem in XML).</summary>
    [JsonPropertyName("menus")]
    public List<AddonMenu> Menus { get; set; } = [];
}

public sealed class AddonMenu
{
    [JsonPropertyName("xmlId")] public string XmlId { get; set; } = "";
    [JsonPropertyName("parent")] public string? Parent { get; set; }
    [JsonPropertyName("name")] public string Name { get; set; } = "";
    [JsonPropertyName("sequence")] public int Sequence { get; set; } = 10;
    [JsonPropertyName("action")] public string? Action { get; set; }
    [JsonPropertyName("permission")] public string? Permission { get; set; }
    [JsonPropertyName("debugOnly")] public bool DebugOnly { get; set; }
}

public sealed record ErpAppDescriptor(
    string Id,
    string Name,
    string Category,
    string Edition,
    string FeatureCode,
    string Description,
    string Tagline,
    bool IsFreeInCore,
    bool IsActive,
    bool IsInstalled,
    bool IsSystemCore,
    string Version,
    string Author,
    IReadOnlyList<string> Dependencies,
    string Route
);

public static class ErpModuleCatalog
{
    public static readonly IReadOnlyList<(
        string Id,
        string Name,
        string Category,
        string Edition,
        string FeatureCode,
        string Description,
        string Tagline,
        bool IsSystemCore,
        string Version,
        string Author,
        string[] Dependencies,
        string Route
    )> Definitions =
    [
        // === SAKA CORE (GRATIS / COMMUNITY EDITION) ===
        ("sales", "Sales", "Sales", "CORE", "CORE_SALES",
            "Quotation, Sales Order (SO), To Invoice, Surat Jalan (DO), dan Faktur Penjualan.", "Sales · Community",
            false, "1.0.0", "SAKA Core Team", ["crm", "inventory", "invoicing"], "/sales"),
        ("purchase", "Purchase", "Supply Chain", "CORE", "CORE_PURCHASE",
            "RFQ, Purchase Order (PO), Penerimaan Barang (GR), dan Vendor Bill.", "Purchase · Community",
            false, "1.0.0", "SAKA Core Team", ["inventory", "invoicing"], "/purchase"),
        ("inventory", "Inventory", "Supply Chain", "CORE", "CORE_INVENTORY",
            "Multi-Gudang, CRUD Produk/SKU, saldo real-time (RowVersion), & Stock Ledger.", "Inventory · Community",
            false, "1.0.0", "SAKA Core Team", [], "/inventory"),
        ("invoicing", "Invoicing", "Finance", "CORE", "CORE_INVOICING",
            "Faktur Penjualan (Customer Invoices), Tagihan Pemasok (Vendor Bills), Pembayaran, & COA Dasar.", "Invoicing · Community",
            false, "1.0.0", "SAKA Core Team", ["crm"], "/invoicing"),
        ("crm", "CRM & Contacts", "Sales", "CORE", "CORE_CRM",
            "Manajemen Pelanggan & Supplier, Credit Limit, dan Termin Pembayaran.", "Contacts / CRM · Community",
            false, "1.0.0", "SAKA Core Team", [], "/partners"),
        ("pos-basic", "Point of Sale", "Sales", "CORE", "CORE_POS",
            "Kasir retail terintegrasi stok gudang real-time dan cetak struk thermal.", "POS · Community",
            false, "1.0.0", "SAKA Community", ["sales", "inventory"], "/pos"),
        ("project", "Project & Discuss", "Productivity", "CORE", "CORE_PROJECT",
            "Manajemen tugas proyek, papan kanban tugas, dan catatan kolaborasi internal.", "Project / Discuss · Community",
            false, "1.0.0", "SAKA Community", [], "/project"),
        ("employees", "Employees", "Human Resources", "CORE", "CORE_HR",
            "Direktori karyawan, departemen, jabatan, dan pengelolaan cuti dasar.", "Employees · Community",
            false, "1.0.0", "SAKA Community", [], "/employees"),
        ("ai-chat", "SAKA AI Chat", "Productivity", "CORE", "CORE_AI_CHAT",
            "Asisten AI interaktif untuk menanyakan laporan Penjualan, Pembelian, Stok, Faktur, & Keuangan secara real-time.", "AI / Discuss · Community",
            false, "1.0.0", "SAKA Core Team", [], "/ai-chat"),
        ("addons", "SAKA Apps", "Productivity", "CORE", "CORE_ADDONS",
            "SAKA Apps Store untuk install, uninstall, dan upgrade modul Core, Community & Prime.", "Apps · Community",
            true, "1.0.0", "SAKA Platform", [], "/addons"),
        ("settings", "Settings & SuperAdmin", "Platform", "CORE", "CORE_SETTINGS",
            "Kelola perusahaan, pengguna, Access Groups, Database Manager, Lisensi RSA & Kebijakan CVE.", "Settings · Community",
            true, "1.0.0", "SAKA Platform", [], "/settings"),

        // === SAKA PRIME (ENTERPRISE EDITION) ===
        ("accounting", "Accounting (Full EE)", "Finance", "PRIME", "FULL_ACCOUNTING",
            "Accounting Dashboard (Charts), Balance Sheet, Profit & Loss, Rekonsiliasi Bank, & Aset Tetap.", "Full Accounting · Prime",
            false, "2.0.0", "SAKA Enterprise", ["invoicing"], "/accounting"),
        ("mrp", "Manufacturing (MRP II)", "Supply Chain", "PRIME", "MRP_II",
            "BOM bertingkat, Work Order, Shop Floor, Quality Control, & Maintenance.", "Manufacturing / PLM / Quality · Prime",
            false, "2.0.0", "SAKA Enterprise", ["inventory"], "/prime/mrp"),
        ("consolidation", "Multi-Company Consolidation", "Finance", "PRIME", "CONSOLIDATION",
            "Konsolidasi laporan keuangan lintas entitas PT & eliminasi intercompany.", "Multi-Company Accounting · Prime",
            false, "2.0.0", "SAKA Enterprise", ["accounting"], "/prime/consolidation"),
        ("studio", "SAKA Studio", "Productivity", "PRIME", "SAKA_STUDIO",
            "Pembuat custom field, form, dan otomasi workflow tanpa coding dari browser.", "Studio · Prime",
            false, "2.0.0", "SAKA Enterprise", [], "/prime/studio"),
        ("insight", "SAKA Insight (BI & AI)", "Productivity", "PRIME", "SAKA_INSIGHT",
            "Spreadsheet BI, demand forecasting berbasis AI, dan analitik eksekutif.", "Spreadsheet BI & AI · Prime",
            false, "2.0.0", "SAKA Enterprise", ["sales", "inventory"], "/prime/insight"),
        ("indonesia-pack", "Coretax E-Faktur & Bank H2H", "Indonesia Pack", "PRIME", "ID_TAX_BANK",
            "Integrasi Coretax DJP & rekonsiliasi mutasi bank otomatis.", "Enterprise Localization · Prime",
            false, "2.0.0", "SAKA Enterprise", ["invoicing"], "/prime/connectors"),
        ("helpdesk-sign", "Helpdesk, Documents & Sign", "Productivity", "PRIME", "HELPDESK_SIGN",
            "Tiket layanan pelanggan, OCR dokumen faktur, tanda tangan digital, & Subscriptions.", "Helpdesk / Documents / Sign · Prime",
            false, "2.0.0", "SAKA Enterprise", ["crm"], "/prime/services")
    ];

    public static IReadOnlyList<ErpAppDescriptor> GetCatalog(
        ILicenseService licenseService,
        bool primePluginLoaded,
        IReadOnlySet<string> installedModuleIds,
        IEnumerable<AddonManifest>? extraAddons = null)
    {
        bool IsPrimeUnlocked(string feature) => primePluginLoaded && licenseService.IsFeatureEnabled(feature);

        var result = Definitions.Select(d =>
        {
            bool isCore = d.Edition == "CORE";
            bool isActive = isCore || IsPrimeUnlocked(d.FeatureCode);
            bool isInstalled = d.IsSystemCore || (isActive && installedModuleIds.Contains(d.Id));
            return new ErpAppDescriptor(
                d.Id, d.Name, d.Category, d.Edition, d.FeatureCode, d.Description,
                d.Tagline, isCore, isActive, isInstalled, d.IsSystemCore,
                d.Version, d.Author, d.Dependencies, d.Route);
        }).ToList();

        if (extraAddons is not null)
        {
            foreach (var addon in extraAddons)
            {
                if (result.Any(r => string.Equals(r.Id, addon.Id, StringComparison.OrdinalIgnoreCase)))
                    continue;
                bool isCore = !string.Equals(addon.RequiredEdition, "PRIME", StringComparison.OrdinalIgnoreCase);
                bool isActive = isCore || (primePluginLoaded && licenseService.CurrentEdition == SakaEdition.Prime);
                bool isInstalled = isActive && installedModuleIds.Contains(addon.Id);
                result.Add(new ErpAppDescriptor(
                    addon.Id,
                    addon.Name,
                    addon.Category,
                    isCore ? "CORE" : "PRIME",
                    isCore ? $"ADDON_{addon.Id.ToUpperInvariant()}" : "ID_TAX_BANK",
                    addon.Description,
                    $"Add-on ({addon.License})",
                    isCore,
                    isActive,
                    isInstalled,
                    false,
                    addon.Version,
                    string.IsNullOrWhiteSpace(addon.Author) ? "SAKA Addon" : addon.Author,
                    addon.Dependencies,
                    "/addons"
                ));
            }
        }

        return result;
    }
}
