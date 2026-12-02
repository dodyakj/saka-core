using Microsoft.EntityFrameworkCore;
using Saka.SharedKernel.Orm;

namespace Saka.Core.Infrastructure.Persistence;

// ==========================================
// Accounting (SAKA Prime): assets, budgets and accounting configuration.
// Edited through the generic list/form; assets and budgets are used by the Prime reports.
// ==========================================

internal static class AccPerm
{
    public const string R = "accounting.journal.read", W = "accounting.journal.write";
}

[SakaModel("account.asset", "Asset", Order = "Name", ReadPermission = AccPerm.R, WritePermission = AccPerm.W, AllowGenericWrite = true)]
public sealed class AccountAsset
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Asset Name", Required = true)] public string Name { get; set; } = string.Empty;
    [Selection("Status", "MODEL:Model", "DRAFT:Draft", "OPEN:Running", "CLOSE:Closed", Tracking = true)] public string State { get; set; } = "DRAFT";
    [Many2One("account.asset", "Asset Model", OnDelete = "set null", Help = "Isi akun & metode dari model aset")] public Guid? ModelId { get; set; }
    [Many2One("account.account", "Fixed Asset Account", OnDelete = "restrict")] public Guid? AccountAssetId { get; set; }
    [Many2One("account.account", "Depreciation Account", OnDelete = "restrict", Help = "Akumulasi penyusutan (kontra aset)")] public Guid? AccountDepreciationId { get; set; }
    [Many2One("account.account", "Expense Account", OnDelete = "restrict", Help = "Beban penyusutan")] public Guid? AccountExpenseId { get; set; }
    [Date("Acquisition Date")] public DateOnly? AcquisitionDate { get; set; }
    [Date("First Depreciation Date")] public DateOnly? ProrataDate { get; set; }
    [Monetary("Original Value")] public decimal OriginalValue { get; set; }
    [Monetary("Not Depreciable Value")] public decimal SalvageValue { get; set; }
    [Selection("Method", "LINEAR:Straight Line", "DEGRESSIVE:Declining", Required = true)] public string Method { get; set; } = "LINEAR";
    [Integer("Number of Depreciations")] public int MethodNumber { get; set; } = 60;
    [Selection("Period Length", "1:Months", "12:Years", Required = true)] public string MethodPeriod { get; set; } = "1";
    [Float("Declining Factor", Help = "Faktor saldo menurun per tahun, mis. 0.5")] public decimal MethodProgressFactor { get; set; } = 0.3m;
    [Integer("Posted Depreciations", Readonly = true)] public int PostedCount { get; set; }
    [Monetary("Posted Depreciation", Readonly = true)] public decimal PostedAmount { get; set; }
    [Text("Notes")] public string? Note { get; set; }
}

[SakaModel("account.budget", "Budget", Order = "DateFrom desc", ReadPermission = AccPerm.R, WritePermission = AccPerm.W, AllowGenericWrite = true)]
public sealed class AccountBudget
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Budget Name", Required = true)] public string Name { get; set; } = string.Empty;
    [Selection("Budget Type", "ANALYTIC:Analytic Budget", "FINANCIAL:Financial Budget", Required = true)] public string BudgetType { get; set; } = "ANALYTIC";
    [Date("Start Date", Required = true)] public DateOnly DateFrom { get; set; } = new(DateTime.UtcNow.Year, 1, 1);
    [Date("End Date", Required = true)] public DateOnly DateTo { get; set; } = new(DateTime.UtcNow.Year, 12, 31);
    [Selection("Status", "DRAFT:Draft", "CONFIRMED:Open", "DONE:Done", "CANCELED:Canceled", Tracking = true)] public string State { get; set; } = "DRAFT";
    [One2Many("account.budget.line", nameof(AccountBudgetLine.BudgetId), "Budget Lines", Name = "line_ids")]
    public List<AccountBudgetLine> Lines { get; set; } = [];
}

[SakaModel("account.budget.line", "Budget Line", ReadPermission = AccPerm.R, WritePermission = AccPerm.W, AllowGenericWrite = true)]
public sealed class AccountBudgetLine
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Many2One("account.budget", "Budget", Required = true, OnDelete = "cascade")] public Guid BudgetId { get; set; }
    [Many2One("account.account", "Account", Required = true, OnDelete = "restrict")] public Guid AccountId { get; set; }
    [Many2One("account.analytic.account", "Analytic Account", OnDelete = "set null")] public Guid? AnalyticAccountId { get; set; }
    [Monetary("Budgeted Amount")] public decimal BudgetAmount { get; set; }
}

[SakaModel("account.fiscal.year", "Fiscal Year", Order = "DateFrom desc", ReadPermission = AccPerm.R, WritePermission = AccPerm.W, AllowGenericWrite = true)]
public sealed class FiscalYear
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Name", Required = true)] public string Name { get; set; } = string.Empty;
    [Date("Start Date", Required = true)] public DateOnly DateFrom { get; set; }
    [Date("End Date", Required = true)] public DateOnly DateTo { get; set; }
}

[SakaModel("account.group", "Account Group", Order = "CodePrefixStart", ReadPermission = AccPerm.R, WritePermission = AccPerm.W, AllowGenericWrite = true)]
public sealed class AccountGroup
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Account Group", Required = true)] public string Name { get; set; } = string.Empty;
    [Char("Code Prefix Start", Required = true)] public string CodePrefixStart { get; set; } = string.Empty;
    [Char("Code Prefix End")] public string? CodePrefixEnd { get; set; }
    [Many2One("account.group", "Parent", OnDelete = "cascade")] public Guid? ParentId { get; set; }
}

[SakaModel("account.account.tag", "Account Tag", Order = "Name", ReadPermission = AccPerm.R, WritePermission = AccPerm.W, AllowGenericWrite = true)]
public sealed class AccountTag
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Tag Name", Required = true)] public string Name { get; set; } = string.Empty;
    [Selection("Applicability", "ACCOUNTS:Accounts", "TAXES:Taxes", "PRODUCTS:Products")] public string Applicability { get; set; } = "ACCOUNTS";
    [Boolean("Negate Tax Balance")] public bool TaxNegate { get; set; }
    [Boolean("Active")] public bool Active { get; set; } = true;
}

[SakaModel("account.tax.unit", "Tax Unit", Order = "Name", ReadPermission = AccPerm.R, WritePermission = AccPerm.W, AllowGenericWrite = true)]
public sealed class TaxUnit
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Name", Required = true)] public string Name { get; set; } = string.Empty;
    [Char("Tax ID (NPWP)", Required = true)] public string Vat { get; set; } = string.Empty;
    [Char("Country Code")] public string CountryCode { get; set; } = "ID";
    [Text("Member Companies", Help = "Nama perusahaan anggota, satu per baris")] public string? Companies { get; set; }
}

[SakaModel("account.report", "Accounting Report", Order = "Sequence", ReadPermission = AccPerm.R, WritePermission = AccPerm.W, AllowGenericWrite = true)]
public sealed class AccountReportDef
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Name", Required = true)] public string Name { get; set; } = string.Empty;
    [Char("Technical Code", Required = true, Help = "Kode laporan bawaan SAKA (accounting:report/<code>)")] public string Code { get; set; } = string.Empty;
    [Selection("Default Period", "MONTH:This Month", "QUARTER:This Quarter", "YEAR:This Year", "TODAY:Today")] public string DefaultPeriod { get; set; } = "YEAR";
    [Boolean("Show Draft Entries")] public bool ShowDrafts { get; set; }
    [Integer("Sequence")] public int Sequence { get; set; } = 10;
    [Boolean("Active")] public bool Active { get; set; } = true;
}

[SakaModel("account.report.horizontal.group", "Horizontal Group", Order = "Name", ReadPermission = AccPerm.R, WritePermission = AccPerm.W, AllowGenericWrite = true)]
public sealed class ReportHorizontalGroup
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Name", Required = true)] public string Name { get; set; } = string.Empty;
    [Selection("Split By", "PARTNER:Partner", "ACCOUNT:Account", "ANALYTIC:Analytic Account", "MONTH:Month")] public string GroupBy { get; set; } = "MONTH";
}

[SakaModel("account.return.check.template", "Return Check", Order = "Sequence", ReadPermission = AccPerm.R, WritePermission = AccPerm.W, AllowGenericWrite = true)]
public sealed class ReturnCheckTemplate
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Check", Required = true)] public string Name { get; set; } = string.Empty;
    [Text("Description")] public string? Description { get; set; }
    [Selection("Applies To", "TAX:Tax Return", "ANNUAL:Annual Closing")] public string ReturnKind { get; set; } = "TAX";
    [Integer("Sequence")] public int Sequence { get; set; } = 10;
}

[SakaModel("account.return.type", "Return Type", Order = "Name", ReadPermission = AccPerm.R, WritePermission = AccPerm.W, AllowGenericWrite = true)]
public sealed class ReturnType
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Name", Required = true)] public string Name { get; set; } = string.Empty;
    [Selection("Periodicity", "1:Monthly", "3:Quarterly", "12:Yearly", Required = true)] public string Periodicity { get; set; } = "1";
    [Integer("Deadline (days after period)")] public int DeadlineDays { get; set; } = 30;
    [Char("Report Code")] public string ReportCode { get; set; } = "tax-report";
}

[SakaModel("account.fiscal.category", "Fiscal Category", Order = "Name", ReadPermission = AccPerm.R, WritePermission = AccPerm.W, AllowGenericWrite = true)]
public sealed class FiscalCategory
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Name", Required = true)] public string Name { get; set; } = string.Empty;
    [Char("Code")] public string? Code { get; set; }
    [Text("Accounts", Help = "Prefix kode akun, pisahkan koma")] public string? AccountPrefixes { get; set; }
}

[SakaModel("account_followup.followup.line", "Follow-up Level", Order = "Delay", ReadPermission = AccPerm.R, WritePermission = AccPerm.W, AllowGenericWrite = true)]
public sealed class FollowupLevel
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Description", Required = true)] public string Name { get; set; } = string.Empty;
    [Integer("Due Days", Help = "Hari setelah jatuh tempo")] public int Delay { get; set; }
    [Boolean("Send Email")] public bool SendEmail { get; set; } = true;
    [Boolean("Print Letter")] public bool SendLetter { get; set; }
    [Text("Message")] public string? Message { get; set; }
}

[SakaModel("account.online.link", "Bank Synchronization", Order = "Name", ReadPermission = AccPerm.R, WritePermission = AccPerm.W, AllowGenericWrite = true)]
public sealed class OnlineBankLink
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Institution", Required = true)] public string Name { get; set; } = string.Empty;
    [Many2One("account.account", "Bank Account", OnDelete = "set null")] public Guid? AccountId { get; set; }
    [Selection("Connection", "H2H:Bank Host-to-Host (Prime connector)", "FILE:Statement file import", "MANUAL:Manual")] public string Provider { get; set; } = "FILE";
    [Selection("State", "DISCONNECTED:Disconnected", "CONNECTED:Connected", "ERROR:Error")] public string State { get; set; } = "DISCONNECTED";
    [Datetime("Last Synchronization", Readonly = true)] public DateTimeOffset? LastSync { get; set; }
}

/// <summary>Mapping + default data for the Prime accounting models.</summary>
public static class AccountingPrimeModels
{
    public static readonly (Type Type, string Table)[] Tables =
    [
        (typeof(AccountAsset), "assets"), (typeof(AccountBudget), "budgets"), (typeof(AccountBudgetLine), "budget_lines"),
        (typeof(FiscalYear), "fiscal_years"), (typeof(AccountGroup), "account_groups"), (typeof(AccountTag), "account_tags"),
        (typeof(TaxUnit), "tax_units"), (typeof(AccountReportDef), "account_reports"), (typeof(ReportHorizontalGroup), "report_horizontal_groups"),
        (typeof(ReturnCheckTemplate), "return_check_templates"), (typeof(ReturnType), "return_types"), (typeof(FiscalCategory), "fiscal_categories"),
        (typeof(FollowupLevel), "followup_levels"), (typeof(OnlineBankLink), "online_bank_links")
    ];

    public static void Map(ModelBuilder mb, Func<string, string?> schema)
    {
        foreach (var (type, table) in Tables)
        {
            var b = mb.Entity(type);
            b.ToTable(table, schema("accounting"));
            b.HasKey("Id");
            b.HasIndex("CompanyId");
        }
        mb.Entity<AccountBudget>().HasMany(x => x.Lines).WithOne().HasForeignKey(x => x.BudgetId).OnDelete(DeleteBehavior.Cascade);
    }

    /// <summary>Report codes served by /api/accounting/reports/{code} (also listed under Configuration › Accounting Reports).</summary>
    public static readonly (string Code, string Name, string Period)[] Reports =
    [
        ("balance-sheet", "Balance Sheet", "TODAY"), ("profit-loss", "Profit and Loss", "YEAR"), ("cash-flow", "Cash Flow Statement", "YEAR"),
        ("executive-summary", "Executive Summary", "YEAR"), ("trial-balance", "Trial Balance", "YEAR"), ("general-ledger", "General Ledger", "MONTH"),
        ("partner-ledger", "Partner Ledger", "YEAR"), ("aged-receivable", "Aged Receivable", "TODAY"), ("aged-payable", "Aged Payable", "TODAY"),
        ("tax-report", "Tax Report", "MONTH"), ("tax-returns", "Tax Returns", "YEAR"), ("journal-audit", "Journal Audit", "MONTH"),
        ("inventory-valuation", "Inventory Valuation", "TODAY"), ("depreciation-schedule", "Depreciation Schedule", "YEAR"),
        ("budget-report", "Budget Report", "YEAR"), ("reconcile", "Reconcile (Open Items)", "TODAY")
    ];

    public static async Task EnsureDefaultsAsync(SakaDbContext db, Guid companyId, CancellationToken ct = default)
    {
        var changed = false;
        async Task Seed<T>(Func<IEnumerable<T>> rows) where T : class
        {
            var set = db.Set<T>();
            if (await set.AnyAsync(e => EF.Property<Guid>(e, "CompanyId") == companyId, ct)) return;
            foreach (var r in rows())
            {
                typeof(T).GetProperty("CompanyId")!.SetValue(r, companyId);
                set.Add(r);
            }
            changed = true;
        }
        var y = DateTime.UtcNow.Year;
        await Seed(() => new[] { new FiscalYear { Name = $"FY {y - 1}", DateFrom = new(y - 1, 1, 1), DateTo = new(y - 1, 12, 31) }, new FiscalYear { Name = $"FY {y}", DateFrom = new(y, 1, 1), DateTo = new(y, 12, 31) } });
        await Seed(() => new (string S, string? E, string N)[]
        {
            ("1", null, "Aset"), ("11", null, "Aset Lancar"), ("1101", "1102", "Kas & Bank"), ("1103", null, "Piutang Usaha"), ("1104", null, "Persediaan"),
            ("12", null, "Aset Tetap"), ("2", null, "Liabilitas"), ("21", null, "Liabilitas Jangka Pendek"), ("22", null, "Liabilitas Jangka Panjang"),
            ("3", null, "Ekuitas"), ("4", null, "Pendapatan"), ("5", null, "Harga Pokok Penjualan"), ("6", null, "Beban Operasional")
        }.Select(g => new AccountGroup { CodePrefixStart = g.S, CodePrefixEnd = g.E, Name = g.N }));
        await Seed(() => new[]
        {
            new AccountTag { Name = "Operating Activities" }, new AccountTag { Name = "Financing Activities" }, new AccountTag { Name = "Investing & Extraordinary Activities" },
            new AccountTag { Name = "PPN Keluaran", Applicability = "TAXES" }, new AccountTag { Name = "PPN Masukan", Applicability = "TAXES", TaxNegate = true }
        });
        await Seed(() => Reports.Select((r, i) => new AccountReportDef { Name = r.Name, Code = r.Code, DefaultPeriod = r.Period, Sequence = i + 1 }));
        await Seed(() => new[] { new ReturnType { Name = "SPT Masa PPN", Periodicity = "1", DeadlineDays = 30 }, new ReturnType { Name = "SPT Masa PPh 21", Periodicity = "1", DeadlineDays = 10, ReportCode = "general-ledger" }, new ReturnType { Name = "SPT Tahunan Badan", Periodicity = "12", DeadlineDays = 120, ReportCode = "profit-loss" } });
        await Seed(() => new[]
        {
            new ReturnCheckTemplate { Name = "Semua faktur sudah diposting", Description = "Tidak ada invoice/bill draft pada periode", Sequence = 1 },
            new ReturnCheckTemplate { Name = "PPN Keluaran = saldo akun 2103", Sequence = 2 },
            new ReturnCheckTemplate { Name = "Rekonsiliasi bank selesai", ReturnKind = "ANNUAL", Sequence = 3 }
        });
        await Seed(() => new[]
        {
            new FollowupLevel { Name = "Pengingat ramah", Delay = 3, Message = "Mohon segera melakukan pembayaran atas tagihan yang telah jatuh tempo." },
            new FollowupLevel { Name = "Pengingat kedua", Delay = 15, SendLetter = true },
            new FollowupLevel { Name = "Peringatan terakhir", Delay = 30, SendLetter = true }
        });
        await Seed(() => new[] { new ReportHorizontalGroup { Name = "Per Bulan", GroupBy = "MONTH" }, new ReportHorizontalGroup { Name = "Per Partner", GroupBy = "PARTNER" } });
        if (changed) await db.SaveChangesAsync(ct);
    }
}

/// <summary>
/// Lock dates (per company, stored as system parameters). Entries dated on or before a lock date can no longer be posted
/// or changed: checked in <see cref="SakaDbContext"/> SaveChanges for journal entries and invoices.
/// </summary>
public static class LockDates
{
    public static readonly string[] Keys = ["fiscalyear_lock_date", "tax_lock_date", "sale_lock_date", "purchase_lock_date", "hard_lock_date"];
    public static string Param(Guid companyId, string key) => $"{companyId:N}|account.{key}";

    public static Dictionary<string, DateOnly?> Read(IEnumerable<ConfigParameter> ps, Guid companyId)
    {
        var map = Keys.ToDictionary(k => k, _ => (DateOnly?)null);
        foreach (var p in ps)
            foreach (var k in Keys)
                if (p.Key == Param(companyId, k) && DateOnly.TryParse(p.Value, out var d)) map[k] = d;
        return map;
    }

    public static async Task<Dictionary<string, DateOnly?>> GetAsync(SakaDbContext db, Guid companyId, CancellationToken ct = default)
    {
        var prefix = $"{companyId:N}|account.";
        return Read(await db.ConfigParameters.AsNoTracking().Where(p => p.Key.StartsWith(prefix)).ToListAsync(ct), companyId);
    }
}
