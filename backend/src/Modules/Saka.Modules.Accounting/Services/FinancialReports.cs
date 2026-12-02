using Microsoft.EntityFrameworkCore;
using Saka.Core.Infrastructure.Persistence;
using Saka.Modules.Accounting.Domain;

namespace Saka.Modules.Accounting.Services;

public sealed record ReportColumn(string Label, string Type); // money | text | date | number
public sealed record ReportLine(
    string Id, string Name, int Level, string Kind, object?[] Values,
    List<ReportLine>? Children = null, string? Model = null, string? RecordId = null, string? Format = null);
public sealed record ReportResult(
    string Code, string Title, DateOnly? DateFrom, DateOnly DateTo, List<ReportColumn> Columns, List<ReportLine> Lines, List<string> Notes, int DraftCount);

/// <summary>
/// SAKA Prime financial reports computed from posted journal items (plus invoices, stock, assets and budgets).
/// Account classes follow the code plan: 1101/1102 cash &amp; bank, 1103 receivable, 1104 inventory, 12xx fixed assets,
/// 21xx current liabilities (2101 payable, 2103 output VAT), 22xx long term, 3xxx equity, 4xxx income (43xx other),
/// 5xxx cost of revenue, 6xxx expenses (62xx other).
/// </summary>
public sealed class FinancialReports(SakaDbContext db)
{
    public static readonly IReadOnlyDictionary<string, string> Titles = AccountingPrimeModels.Reports.ToDictionary(r => r.Code, r => r.Name);

    private sealed record Item(DateOnly Date, Guid EntryId, string Entry, string? Ref, string? Label, Guid AccountId, Guid? PartnerId, decimal Debit, decimal Credit)
    {
        public decimal Balance => Debit - Credit;
    }

    private Guid _company;
    private List<ChartOfAccount> _accounts = [];
    private Dictionary<Guid, ChartOfAccount> _acc = [];
    private List<Item> _items = [];
    private Dictionary<Guid, string> _partners = [];
    private int _drafts;

    private static bool Credit(ChartOfAccount a) => a.AccountType is "LIABILITY" or "EQUITY" or "REVENUE";
    private static decimal Natural(ChartOfAccount a, decimal debitMinusCredit) => Credit(a) ? -debitMinusCredit : debitMinusCredit;
    private static bool Code(ChartOfAccount a, params string[] prefixes) => prefixes.Any(p => a.Code.StartsWith(p, StringComparison.OrdinalIgnoreCase));
    private static string AccName(ChartOfAccount a) => $"{a.Code} {a.Name}";
    private static ReportColumn Money(string l) => new(l, "money");

    private async Task LoadAsync(Guid company, bool drafts, CancellationToken ct)
    {
        _company = company;
        _accounts = await db.ChartOfAccounts.AsNoTracking().Where(a => a.CompanyId == company).OrderBy(a => a.Code).ToListAsync(ct);
        _acc = _accounts.ToDictionary(a => a.Id);
        var entries = await db.JournalEntries.AsNoTracking().Include(j => j.Lines).Where(j => j.CompanyId == company).ToListAsync(ct);
        _drafts = entries.Count(e => e.Status == JournalStatus.Draft);
        _items = entries.Where(e => drafts || e.Status != JournalStatus.Draft)
            .SelectMany(e => e.Lines.Select(l => new Item(e.PostingDate, e.Id, e.JournalNumber, e.ReferenceDoc, l.Description ?? e.Description, l.AccountId, l.PartnerId, l.Debit, l.Credit)))
            .Where(i => _acc.ContainsKey(i.AccountId))
            .OrderBy(i => i.Date).ThenBy(i => i.Entry).ToList();
        _partners = await db.Partners.AsNoTracking().Where(p => p.CompanyId == company).ToDictionaryAsync(p => p.Id, p => p.Name, ct);
    }

    private decimal Bal(ChartOfAccount a, DateOnly? from, DateOnly to) =>
        _items.Where(i => i.AccountId == a.Id && i.Date <= to && (from is null || i.Date >= from)).Sum(i => i.Balance);

    public async Task<ReportResult?> RunAsync(string code, Guid company, DateOnly? from, DateOnly to, bool drafts, CancellationToken ct)
    {
        if (!Titles.TryGetValue(code, out var title)) return null;
        await LoadAsync(company, drafts, ct);
        var f = from ?? new DateOnly(to.Year, 1, 1);
        var notes = new List<string>();
        var (cols, lines, period) = code switch
        {
            "balance-sheet" => (BalanceSheetCols(), BalanceSheet(to), false),
            "profit-loss" => ([Money("Balance")], ProfitLoss(f, to), true),
            "cash-flow" => ([Money("Balance")], CashFlow(f, to), true),
            "executive-summary" => ([new ReportColumn("Value", "money")], ExecutiveSummary(f, to), true),
            "trial-balance" => ([Money("Initial Balance"), Money("Debit"), Money("Credit"), Money("End Balance")], TrialBalance(f, to), true),
            "general-ledger" => (LedgerCols("Partner"), GeneralLedger(f, to), true),
            "partner-ledger" => (LedgerCols("Account"), PartnerLedger(f, to), true),
            "aged-receivable" => (AgedCols(), await AgedAsync(true, to, ct), false),
            "aged-payable" => (AgedCols(), await AgedAsync(false, to, ct), false),
            "tax-report" => ([Money("Net (DPP)"), Money("Tax")], await TaxReportAsync(f, to, notes, ct), true),
            "tax-returns" => ([Money("PPN Keluaran"), Money("PPN Masukan"), Money("Kurang/(Lebih) Bayar"), new ReportColumn("Deadline", "date"), new ReportColumn("Status", "text")], await TaxReturnsAsync(to.Year, ct), false),
            "journal-audit" => ([new ReportColumn("Date", "date"), new ReportColumn("Reference", "text"), Money("Debit"), Money("Credit")], await JournalAuditAsync(f, to, ct), true),
            "inventory-valuation" => ([new ReportColumn("Quantity", "number"), Money("Value")], await InventoryValuationAsync(notes, ct), false),
            "depreciation-schedule" => ([new ReportColumn("Acquisition", "date"), Money("Original Value"), Money("Depreciation"), Money("Accumulated"), Money("Book Value")], await DepreciationAsync(f, to, ct), true),
            "budget-report" => ([Money("Budget"), Money("Actual"), Money("Variance"), new ReportColumn("Achieved", "number")], await BudgetReportAsync(f, to, ct), true),
            "reconcile" => ([new ReportColumn("Date", "date"), new ReportColumn("Due Date", "date"), new ReportColumn("Type", "text"), Money("Amount Due")], await OpenItemsAsync(ct), false),
            _ => (new List<ReportColumn>(), new List<ReportLine>(), false)
        };
        if (code is "aged-receivable" or "aged-payable" or "reconcile") notes.Add("Sisa tagihan (amount due) adalah posisi saat ini setelah pembayaran tercatat.");
        return new ReportResult(code, title, period ? f : null, to, cols, lines, notes, _drafts);
    }

    // ------------------------------------------------------------------ balance sheet
    private static List<ReportColumn> BalanceSheetCols() => [Money("Balance")];

    private ReportLine Section(string id, string name, int level, IEnumerable<ChartOfAccount> accounts, Func<ChartOfAccount, decimal> value, bool keepZero = false)
    {
        var children = accounts.Select(a => new ReportLine(a.Id.ToString(), AccName(a), level + 1, "account", [value(a)]))
            .Where(l => keepZero || (decimal)l.Values[0]! != 0).ToList();
        return new ReportLine(id, name, level, "section", [children.Sum(c => (decimal)c.Values[0]!)], children);
    }

    private static decimal V(ReportLine l) => (decimal)l.Values[0]!;

    private List<ReportLine> BalanceSheet(DateOnly to)
    {
        decimal B(ChartOfAccount a) => Natural(a, Bal(a, null, to));
        var assets = _accounts.Where(a => a.AccountType == "ASSET").ToList();
        var cash = Section("bank", "Bank and Cash Accounts", 2, assets.Where(a => Code(a, "1101", "1102")), B);
        var recv = Section("receivable", "Receivables", 2, assets.Where(a => Code(a, "1103")), B);
        var otherCur = Section("current", "Current Assets", 2, assets.Where(a => Code(a, "11") && !Code(a, "1101", "1102", "1103")), B);
        var current = new ReportLine("current_assets", "Current Assets", 1, "section", [V(cash) + V(recv) + V(otherCur)], [cash, recv, otherCur]);
        var fixedA = Section("fixed", "Plus Fixed Assets", 1, assets.Where(a => Code(a, "12")), B);
        var nonCur = Section("noncurrent", "Plus Non-current Assets", 1, assets.Where(a => !Code(a, "11", "12")), B);
        var totalAssets = new ReportLine("assets", "ASSETS", 0, "total", [V(current) + V(fixedA) + V(nonCur)], [current, fixedA, nonCur]);

        var liab = _accounts.Where(a => a.AccountType == "LIABILITY").ToList();
        var curL = Section("current_liab", "Current Liabilities", 2, liab.Where(a => Code(a, "21") && !Code(a, "2101")), B);
        var pay = Section("payable", "Payables", 2, liab.Where(a => Code(a, "2101")), B);
        var curLiab = new ReportLine("current_liabilities", "Current Liabilities", 1, "section", [V(curL) + V(pay)], [curL, pay]);
        var nonCurL = Section("noncurrent_liab", "Plus Non-current Liabilities", 1, liab.Where(a => !Code(a, "21")), B);
        var totalLiab = new ReportLine("liabilities", "LIABILITIES", 0, "total", [V(curLiab) + V(nonCurL)], [curLiab, nonCurL]);

        var yearStart = new DateOnly(to.Year, 1, 1);
        decimal Pl(DateOnly? f, DateOnly t) => _accounts.Where(a => a.AccountType is "REVENUE" or "EXPENSE").Sum(a => -Bal(a, f, t));
        var cye = Pl(yearStart, to);
        var prev = Pl(null, yearStart.AddDays(-1));
        var unalloc = new ReportLine("unallocated", "Unallocated Earnings", 1, "section", [cye + prev],
        [
            new ReportLine("cye", "Current Year Unallocated Earnings", 2, "account", [cye]),
            new ReportLine("pye", "Previous Years Unallocated Earnings", 2, "account", [prev])
        ]);
        var retained = Section("retained", "Retained Earnings & Capital", 1, _accounts.Where(a => a.AccountType == "EQUITY"), B);
        var equity = new ReportLine("equity", "EQUITY", 0, "total", [V(unalloc) + V(retained)], [unalloc, retained]);
        return
        [
            totalAssets,
            totalLiab,
            equity,
            new ReportLine("liab_equity", "LIABILITIES + EQUITY", 0, "grand", [V(totalLiab) + V(equity)])
        ];
    }

    // ------------------------------------------------------------------ profit and loss
    private (ReportLine Income, ReportLine Cor, ReportLine Gross, ReportLine Opex, ReportLine OtherInc, ReportLine OtherExp, decimal Net) Pnl(DateOnly from, DateOnly to)
    {
        decimal P(ChartOfAccount a) => Natural(a, Bal(a, from, to));
        var rev = _accounts.Where(a => a.AccountType == "REVENUE").ToList();
        var exp = _accounts.Where(a => a.AccountType == "EXPENSE").ToList();
        var income = Section("operating_income", "Operating Income", 1, rev.Where(a => !Code(a, "43")), P);
        var cor = Section("cost_of_revenue", "Cost of Revenue", 1, exp.Where(a => Code(a, "5")), P);
        var gross = new ReportLine("gross_profit", "GROSS PROFIT", 0, "total", [V(income) - V(cor)]);
        var opex = Section("expenses", "Expenses", 1, exp.Where(a => !Code(a, "5", "62")), P);
        var otherInc = Section("other_income", "Other Income", 1, rev.Where(a => Code(a, "43")), P);
        var otherExp = Section("other_expenses", "Other Expenses", 1, exp.Where(a => Code(a, "62")), P);
        var net = V(gross) - V(opex) + V(otherInc) - V(otherExp);
        return (income, cor, gross, opex, otherInc, otherExp, net);
    }

    private List<ReportLine> ProfitLoss(DateOnly from, DateOnly to)
    {
        var p = Pnl(from, to);
        return
        [
            new ReportLine("revenue", "REVENUE", 0, "total", [V(p.Income) - V(p.Cor)], [p.Income, new ReportLine("cor_h", "Less Cost of Revenue", 1, "section", p.Cor.Values, p.Cor.Children)]),
            p.Gross,
            new ReportLine("opex_h", "Less EXPENSES", 0, "total", p.Opex.Values, p.Opex.Children),
            new ReportLine("operating", "OPERATING INCOME (or LOSS)", 0, "total", [V(p.Gross) - V(p.Opex)]),
            new ReportLine("other_inc", "Plus Other Income", 0, "total", p.OtherInc.Values, p.OtherInc.Children),
            new ReportLine("other_exp", "Less Other Expenses", 0, "total", p.OtherExp.Values, p.OtherExp.Children),
            new ReportLine("net", "NET PROFIT", 0, "grand", [p.Net])
        ];
    }

    // ------------------------------------------------------------------ cash flow (direct method)
    private List<ReportLine> CashFlow(DateOnly from, DateOnly to)
    {
        var cashIds = _accounts.Where(a => a.AccountType == "ASSET" && Code(a, "1101", "1102")).Select(a => a.Id).ToHashSet();
        var opening = _items.Where(i => cashIds.Contains(i.AccountId) && i.Date < from).Sum(i => i.Balance);
        var buckets = new Dictionary<string, decimal>();
        foreach (var entry in _items.Where(i => i.Date >= from && i.Date <= to).GroupBy(i => i.EntryId))
        {
            var cash = entry.Where(i => cashIds.Contains(i.AccountId)).Sum(i => i.Balance);
            if (cash == 0) continue;
            var counter = entry.Where(i => !cashIds.Contains(i.AccountId)).OrderByDescending(i => Math.Abs(i.Balance)).FirstOrDefault();
            string bucket;
            if (counter is null) continue; // transfer between cash accounts
            var a = _acc[counter.AccountId];
            if (Code(a, "1103")) bucket = "op_customers";
            else if (Code(a, "2101")) bucket = "op_suppliers";
            else if (Code(a, "12")) bucket = "investing";
            else if (Code(a, "22", "2106") || a.AccountType == "EQUITY") bucket = "financing";
            else if (a.AccountType == "REVENUE") bucket = "op_other_in";
            else bucket = "op_other_out";
            buckets[bucket] = buckets.GetValueOrDefault(bucket) + cash;
        }
        decimal Bk(string k) => buckets.GetValueOrDefault(k);
        var op = new List<ReportLine>
        {
            new("op_customers", "Cash received from operating activities (customers)", 2, "account", [Bk("op_customers")]),
            new("op_suppliers", "Cash paid to suppliers", 2, "account", [Bk("op_suppliers")]),
            new("op_other_in", "Other operating income received", 2, "account", [Bk("op_other_in")]),
            new("op_other_out", "Cash paid for operating expenses, taxes & salaries", 2, "account", [Bk("op_other_out")])
        };
        var opTotal = op.Sum(V);
        var net = opTotal + Bk("investing") + Bk("financing");
        return
        [
            new ReportLine("opening", "Cash and cash equivalents, beginning of period", 0, "total", [opening]),
            new ReportLine("net", "Net increase in cash and cash equivalents", 0, "total", [net],
            [
                new ReportLine("operating", "Cash flows from operating activities", 1, "section", [opTotal], op),
                new ReportLine("investing", "Cash flows from investing & extraordinary activities", 1, "section", [Bk("investing")]),
                new ReportLine("financing", "Cash flows from financing activities", 1, "section", [Bk("financing")])
            ]),
            new ReportLine("closing", "Cash and cash equivalents, closing balance", 0, "grand", [opening + net])
        ];
    }

    // ------------------------------------------------------------------ executive summary
    private List<ReportLine> ExecutiveSummary(DateOnly from, DateOnly to)
    {
        var p = Pnl(from, to);
        decimal Pos(Func<ChartOfAccount, bool> pred) => _accounts.Where(pred).Sum(a => Natural(a, Bal(a, null, to)));
        var revenue = V(p.Income);
        var cash = Pos(a => a.AccountType == "ASSET" && Code(a, "1101", "1102"));
        var ar = Pos(a => a.AccountType == "ASSET" && Code(a, "1103"));
        var ap = Pos(a => a.AccountType == "LIABILITY" && Code(a, "2101"));
        var curAssets = Pos(a => a.AccountType == "ASSET" && Code(a, "11"));
        var curLiab = Pos(a => a.AccountType == "LIABILITY" && Code(a, "21"));
        var netAssets = Pos(a => a.AccountType == "ASSET") - Pos(a => a.AccountType == "LIABILITY");
        var days = Math.Max(1, to.DayNumber - from.DayNumber + 1);
        ReportLine L(string id, string n, decimal v, string? fmt = null) => new(id, n, 1, "account", [v], Format: fmt);
        return
        [
            new ReportLine("cash", "Cash", 0, "section", [cash], [L("cash_end", "Cash at end of period", cash)]),
            new ReportLine("profitability", "Profitability", 0, "section", [p.Net],
            [
                L("revenue", "Revenue", revenue), L("gross", "Gross Profit", V(p.Gross)), L("net", "Net Profit", p.Net),
                L("gross_margin", "Gross Profit Margin (%)", revenue == 0 ? 0 : Math.Round(V(p.Gross) / revenue * 100, 1), "percent"),
                L("net_margin", "Net Profit Margin (%)", revenue == 0 ? 0 : Math.Round(p.Net / revenue * 100, 1), "percent")
            ]),
            new ReportLine("position", "Balance Sheet", 0, "section", [netAssets],
            [
                L("ar", "Receivables", ar), L("ap", "Payables", ap), L("net_assets", "Net Assets", netAssets)
            ]),
            new ReportLine("performance", "Performance", 0, "section", [0m],
            [
                L("debtor_days", "Average debtors days", revenue == 0 ? 0 : Math.Round(ar / revenue * days, 0), "days"),
                L("creditor_days", "Average creditors days", V(p.Cor) == 0 ? 0 : Math.Round(ap / V(p.Cor) * days, 0), "days"),
                L("current_ratio", "Current assets to liabilities", curLiab == 0 ? 0 : Math.Round(curAssets / curLiab, 2), "number")
            ]) with { Format = "hide" }
        ];
    }

    // ------------------------------------------------------------------ trial balance & ledgers
    private List<ReportLine> TrialBalance(DateOnly from, DateOnly to)
    {
        var rows = new List<ReportLine>();
        decimal ti = 0, td = 0, tc = 0, te = 0;
        foreach (var a in _accounts)
        {
            var init = _items.Where(i => i.AccountId == a.Id && i.Date < from).Sum(i => i.Balance);
            var mv = _items.Where(i => i.AccountId == a.Id && i.Date >= from && i.Date <= to).ToList();
            var d = mv.Sum(i => i.Debit); var c = mv.Sum(i => i.Credit);
            if (init == 0 && d == 0 && c == 0) continue;
            rows.Add(new ReportLine(a.Id.ToString(), AccName(a), 0, "account", [init, d, c, init + d - c]));
            ti += init; td += d; tc += c; te += init + d - c;
        }
        rows.Add(new ReportLine("total", "Total", 0, "grand", [ti, td, tc, te]));
        return rows;
    }

    private static List<ReportColumn> LedgerCols(string third) =>
        [new("Date", "date"), new("Communication", "text"), new(third, "text"), Money("Debit"), Money("Credit"), Money("Balance")];

    private List<ReportLine> GeneralLedger(DateOnly from, DateOnly to)
    {
        var rows = new List<ReportLine>();
        foreach (var a in _accounts)
        {
            var init = _items.Where(i => i.AccountId == a.Id && i.Date < from).Sum(i => i.Balance);
            var mv = _items.Where(i => i.AccountId == a.Id && i.Date >= from && i.Date <= to).ToList();
            if (init == 0 && mv.Count == 0) continue;
            var run = init;
            var children = new List<ReportLine> { new($"{a.Id}-init", "Initial Balance", 1, "detail", [null, null, null, null, null, init]) };
            children.AddRange(mv.Select((i, n) =>
            {
                run += i.Balance;
                return new ReportLine($"{a.Id}-{n}", i.Entry, 1, "detail",
                    [i.Date, string.Join(" — ", new[] { i.Ref, i.Label }.Where(s => !string.IsNullOrWhiteSpace(s))), i.PartnerId is { } p ? _partners.GetValueOrDefault(p) : null, i.Debit, i.Credit, run]);
            }));
            rows.Add(new ReportLine(a.Id.ToString(), AccName(a), 0, "account", [null, null, null, mv.Sum(i => i.Debit), mv.Sum(i => i.Credit), run], children));
        }
        rows.Add(new ReportLine("total", "Total", 0, "grand",
            [null, null, null, rows.Sum(r => (decimal)r.Values[3]!), rows.Sum(r => (decimal)r.Values[4]!), rows.Sum(r => (decimal)r.Values[5]!)]));
        return rows;
    }

    private List<ReportLine> PartnerLedger(DateOnly from, DateOnly to)
    {
        var ids = _accounts.Where(a => Code(a, "1103", "2101")).Select(a => a.Id).ToHashSet();
        var rows = new List<ReportLine>();
        foreach (var g in _items.Where(i => ids.Contains(i.AccountId) && i.Date <= to).GroupBy(i => i.PartnerId).OrderBy(g => g.Key is { } k ? _partners.GetValueOrDefault(k) : "~"))
        {
            var init = g.Where(i => i.Date < from).Sum(i => i.Balance);
            var mv = g.Where(i => i.Date >= from).ToList();
            if (init == 0 && mv.Count == 0) continue;
            var run = init;
            var children = new List<ReportLine> { new($"{g.Key}-init", "Initial Balance", 1, "detail", [null, null, null, null, null, init]) };
            children.AddRange(mv.Select((i, n) =>
            {
                run += i.Balance;
                return new ReportLine($"{g.Key}-{n}", i.Entry, 1, "detail", [i.Date, i.Ref ?? i.Label, AccName(_acc[i.AccountId]), i.Debit, i.Credit, run]);
            }));
            var name = g.Key is { } pid ? _partners.GetValueOrDefault(pid, "(partner terhapus)") : "Tanpa partner";
            rows.Add(new ReportLine(g.Key?.ToString() ?? "none", name, 0, "account", [null, null, null, mv.Sum(i => i.Debit), mv.Sum(i => i.Credit), run], children,
                g.Key is null ? null : "res.partner", g.Key?.ToString()));
        }
        rows.Add(new ReportLine("total", "Total", 0, "grand",
            [null, null, null, rows.Sum(r => (decimal)r.Values[3]!), rows.Sum(r => (decimal)r.Values[4]!), rows.Sum(r => (decimal)r.Values[5]!)]));
        return rows;
    }

    // ------------------------------------------------------------------ aged balances & open items
    private static List<ReportColumn> AgedCols() =>
        [new("Due Date", "date"), Money("At Date"), Money("1-30"), Money("31-60"), Money("61-90"), Money("91-120"), Money("Older"), Money("Total")];

    private async Task<List<Invoice>> OpenInvoicesAsync(bool? receivable, DateOnly? to, CancellationToken ct)
    {
        var q = db.Invoices.AsNoTracking().Where(i => i.CompanyId == _company && (i.Status == "POSTED" || i.Status == "PAID") && i.AmountResidual > 0);
        if (receivable is { } r) q = r ? q.Where(i => i.InvoiceType.StartsWith("OUT")) : q.Where(i => i.InvoiceType.StartsWith("IN"));
        if (to is { } t) q = q.Where(i => i.InvoiceDate <= t);
        return await q.OrderBy(i => i.DueDate).ToListAsync(ct);
    }

    private async Task<List<ReportLine>> AgedAsync(bool receivable, DateOnly to, CancellationToken ct)
    {
        var rows = new List<ReportLine>();
        var totals = new decimal[7];
        foreach (var g in (await OpenInvoicesAsync(receivable, to, ct)).GroupBy(i => i.PartnerId).OrderBy(g => _partners.GetValueOrDefault(g.Key)))
        {
            var sums = new decimal[7];
            var children = g.Select(i =>
            {
                var amt = i.InvoiceType.EndsWith("REFUND") ? -i.AmountResidual : i.AmountResidual;
                var overdue = to.DayNumber - i.DueDate.DayNumber;
                var b = overdue <= 0 ? 0 : overdue <= 30 ? 1 : overdue <= 60 ? 2 : overdue <= 90 ? 3 : overdue <= 120 ? 4 : 5;
                var v = new object?[8];
                v[0] = i.DueDate;
                for (var k = 0; k < 6; k++) v[k + 1] = k == b ? amt : 0m;
                v[7] = amt;
                sums[b] += amt; sums[6] += amt;
                return new ReportLine(i.Id.ToString(), i.InvoiceNumber, 1, "detail", v, Model: "account.move", RecordId: i.Id.ToString());
            }).ToList();
            for (var k = 0; k < 7; k++) totals[k] += sums[k];
            rows.Add(new ReportLine(g.Key.ToString(), _partners.GetValueOrDefault(g.Key, "-"), 0, "account", [null, .. sums.Cast<object?>()], children, "res.partner", g.Key.ToString()));
        }
        rows.Add(new ReportLine("total", "Total", 0, "grand", [null, .. totals.Cast<object?>()]));
        return rows;
    }

    private static readonly Dictionary<string, string> MoveType = new()
    {
        ["OUT_INVOICE"] = "Customer Invoice", ["OUT_REFUND"] = "Credit Note", ["IN_INVOICE"] = "Vendor Bill", ["IN_REFUND"] = "Vendor Refund"
    };

    private async Task<List<ReportLine>> OpenItemsAsync(CancellationToken ct)
    {
        var rows = new List<ReportLine>();
        foreach (var g in (await OpenInvoicesAsync(null, null, ct)).GroupBy(i => i.PartnerId).OrderBy(g => _partners.GetValueOrDefault(g.Key)))
        {
            var children = g.Select(i => new ReportLine(i.Id.ToString(), i.InvoiceNumber, 1, "detail",
                [i.InvoiceDate, i.DueDate, MoveType.GetValueOrDefault(i.InvoiceType, i.InvoiceType), (i.InvoiceType.StartsWith("IN") ? -1 : 1) * (i.InvoiceType.EndsWith("REFUND") ? -1 : 1) * i.AmountResidual],
                Model: "account.move", RecordId: i.Id.ToString())).ToList();
            rows.Add(new ReportLine(g.Key.ToString(), _partners.GetValueOrDefault(g.Key, "-"), 0, "account", [null, null, $"{children.Count} dokumen", children.Sum(c => (decimal)c.Values[3]!)], children, "res.partner", g.Key.ToString()));
        }
        return rows;
    }

    // ------------------------------------------------------------------ taxes
    private async Task<List<Invoice>> TaxedInvoicesAsync(DateOnly from, DateOnly to, CancellationToken ct) =>
        await db.Invoices.AsNoTracking().Where(i => i.CompanyId == _company && i.Status != "DRAFT" && i.Status != "CANCELLED" && i.InvoiceDate >= from && i.InvoiceDate <= to).ToListAsync(ct);

    private async Task<List<ReportLine>> TaxReportAsync(DateOnly from, DateOnly to, List<string> notes, CancellationToken ct)
    {
        var invs = await TaxedInvoicesAsync(from, to, ct);
        ReportLine Side(string id, string name, string prefix)
        {
            var xs = invs.Where(i => i.InvoiceType.StartsWith(prefix)).Select(i => (Inv: i, S: i.InvoiceType.EndsWith("REFUND") ? -1m : 1m)).ToList();
            var byRate = xs.GroupBy(x => x.Inv.Subtotal == 0 ? 0 : Math.Round(x.Inv.TaxAmount / x.Inv.Subtotal * 100, 1))
                .OrderByDescending(g => g.Key)
                .Select(g => new ReportLine($"{id}-{g.Key}", $"PPN {g.Key}%", 1, "account", [g.Sum(x => x.S * x.Inv.Subtotal), g.Sum(x => x.S * x.Inv.TaxAmount)])).ToList();
            return new ReportLine(id, name, 0, "section", [byRate.Sum(r => (decimal)r.Values[0]!), byRate.Sum(r => (decimal)r.Values[1]!)], byRate);
        }
        var sales = Side("sales", "Penjualan — PPN Keluaran", "OUT");
        var purchases = Side("purchases", "Pembelian — PPN Masukan", "IN");
        var glOut = _accounts.Where(a => Code(a, "2103")).Sum(a => -_items.Where(i => i.AccountId == a.Id && i.Date >= from && i.Date <= to && i.Credit > 0).Sum(i => i.Balance));
        notes.Add($"Dihitung dari faktur terposting pada periode. Kredit akun PPN Keluaran (2103) di buku besar pada periode yang sama: Rp {glOut:N0}.");
        return
        [
            sales,
            purchases,
            new ReportLine("net", "PPN Kurang / (Lebih) Bayar", 0, "grand", [null, (decimal)sales.Values[1]! - (decimal)purchases.Values[1]!])
        ];
    }

    private async Task<List<ReportLine>> TaxReturnsAsync(int year, CancellationToken ct)
    {
        var invs = await TaxedInvoicesAsync(new DateOnly(year, 1, 1), new DateOnly(year, 12, 31), ct);
        var locks = await LockDates.GetAsync(db, _company, ct);
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var rows = new List<ReportLine>();
        for (var m = 1; m <= 12; m++)
        {
            var start = new DateOnly(year, m, 1);
            if (start > today) break;
            var end = start.AddMonths(1).AddDays(-1);
            var xs = invs.Where(i => i.InvoiceDate >= start && i.InvoiceDate <= end).ToList();
            decimal T(string p) => xs.Where(i => i.InvoiceType.StartsWith(p)).Sum(i => (i.InvoiceType.EndsWith("REFUND") ? -1 : 1) * i.TaxAmount);
            var deadline = end.AddMonths(1);
            var status = locks["tax_lock_date"] is { } tl && end <= tl ? "Dilaporkan (terkunci)" : end >= today ? "Periode berjalan" : deadline < today ? "Lewat tenggat" : "Siap dilaporkan";
            rows.Add(new ReportLine($"m{m}", $"SPT Masa PPN {start:MMMM yyyy}", 0, "account", [T("OUT"), T("IN"), T("OUT") - T("IN"), deadline, status]));
        }
        return rows;
    }

    // ------------------------------------------------------------------ journal audit
    private async Task<List<ReportLine>> JournalAuditAsync(DateOnly from, DateOnly to, CancellationToken ct)
    {
        var journals = await db.Set<AccountJournal>().AsNoTracking().Where(j => j.CompanyId == _company).ToListAsync(ct);
        var rows = new List<ReportLine>();
        // journal = document type of the source reference (INV/…, BILL/…, PAY/…), else the entry's own prefix
        static string Prefix(Item i) => (string.IsNullOrWhiteSpace(i.Ref) ? i.Entry : i.Ref!).Split('/', '-', ' ')[0].ToUpperInvariant();
        var known = new Dictionary<string, string>
        {
            ["INV"] = "Customer Invoices", ["RINV"] = "Customer Credit Notes", ["BILL"] = "Vendor Bills", ["RBILL"] = "Vendor Refunds",
            ["PAY"] = "Payments", ["PBNK"] = "Payments", ["DO"] = "Deliveries (COGS)", ["OUT"] = "Deliveries (COGS)", ["GR"] = "Receipts (Stock)",
            ["IN"] = "Receipts (Stock)", ["INT"] = "Internal Transfers", ["JRN"] = "Miscellaneous Operations", ["MISC"] = "Miscellaneous Operations", ["INIT"] = "Opening Balances", ["MO"] = "Manufacturing", ["UB"] = "Unbuild Orders"
        };
        foreach (var g in _items.Where(i => i.Date >= from && i.Date <= to).GroupBy(Prefix).OrderBy(g => g.Key))
        {
            var name = journals.FirstOrDefault(j => string.Equals(j.Code, g.Key, StringComparison.OrdinalIgnoreCase))?.Name ?? known.GetValueOrDefault(g.Key, g.Key);
            var children = g.GroupBy(i => i.EntryId).Select(e => new ReportLine(e.Key.ToString(), e.First().Entry, 1, "detail",
                [e.First().Date, e.First().Ref ?? e.First().Label, e.Sum(i => i.Debit), e.Sum(i => i.Credit)])).ToList();
            rows.Add(new ReportLine(g.Key, $"{name} ({children.Count} entri)", 0, "account", [null, null, g.Sum(i => i.Debit), g.Sum(i => i.Credit)], children));
        }
        rows.Add(new ReportLine("total", "Total", 0, "grand", [null, null, rows.Sum(r => (decimal)r.Values[2]!), rows.Sum(r => (decimal)r.Values[3]!)]));
        return rows;
    }

    // ------------------------------------------------------------------ inventory valuation
    private async Task<List<ReportLine>> InventoryValuationAsync(List<string> notes, CancellationToken ct)
    {
        var balances = await db.StockBalances.AsNoTracking().Where(b => b.CompanyId == _company && b.QtyOnHand != 0).ToListAsync(ct);
        var items = await db.Items.AsNoTracking().Where(i => i.CompanyId == _company).ToDictionaryAsync(i => i.Id, ct);
        var whs = await db.Warehouses.AsNoTracking().Where(w => w.CompanyId == _company).ToDictionaryAsync(w => w.Id, w => w.Name, ct);
        var rows = balances.GroupBy(b => b.ItemId).OrderBy(g => items.GetValueOrDefault(g.Key)?.Sku)
            .Select(g =>
            {
                var it = items.GetValueOrDefault(g.Key);
                var children = g.Select(b => new ReportLine(b.Id.ToString(), whs.GetValueOrDefault(b.WarehouseId, "-"), 1, "detail", [b.QtyOnHand, Math.Round(b.QtyOnHand * b.AverageCost, 2)])).ToList();
                return new ReportLine(g.Key.ToString(), it is null ? "-" : $"[{it.Sku}] {it.Name}", 0, "account",
                    [children.Sum(c => (decimal)c.Values[0]!), children.Sum(c => (decimal)c.Values[1]!)], children, "product.product", g.Key.ToString());
            }).ToList();
        var stockValue = rows.Sum(r => (decimal)r.Values[1]!);
        var gl = _accounts.Where(a => Code(a, "1104")).Sum(a => Bal(a, null, DateOnly.MaxValue));
        rows.Add(new ReportLine("total", "Total Nilai Persediaan", 0, "grand", [rows.Sum(r => (decimal)r.Values[0]!), stockValue]));
        rows.Add(new ReportLine("gl", "Saldo akun Persediaan (1104)", 0, "total", [null, gl]));
        rows.Add(new ReportLine("diff", "Selisih (stok − buku besar)", 0, "total", [null, stockValue - gl]));
        notes.Add("Nilai stok = qty on hand × average cost saat ini per gudang.");
        return rows;
    }

    // ------------------------------------------------------------------ assets
    /// <summary>Depreciation board: (period end date, amount) for each depreciation.</summary>
    public static List<(DateOnly Date, decimal Amount)> Board(AccountAsset a)
    {
        var board = new List<(DateOnly, decimal)>();
        var n = Math.Max(1, a.MethodNumber);
        var months = int.TryParse(a.MethodPeriod, out var mp) ? mp : 1;
        var start = a.ProrataDate ?? a.AcquisitionDate ?? DateOnly.FromDateTime(DateTime.UtcNow);
        var book = Math.Max(0, a.OriginalValue - a.SalvageValue);
        var linear = Math.Round(book / n, 2);
        for (var i = 0; i < n && book > 0; i++)
        {
            var endMonth = start.AddMonths(months * (i + 1) - 1);
            var date = new DateOnly(endMonth.Year, endMonth.Month, DateTime.DaysInMonth(endMonth.Year, endMonth.Month));
            decimal amt;
            if (i == n - 1) amt = book;
            else if (a.Method == "DEGRESSIVE")
                amt = Math.Round(Math.Max(book * a.MethodProgressFactor * months / 12m, book / (n - i)), 2);
            else amt = Math.Min(linear, book);
            book -= amt;
            board.Add((date, amt));
        }
        return board;
    }

    private async Task<List<ReportLine>> DepreciationAsync(DateOnly from, DateOnly to, CancellationToken ct)
    {
        var assets = await db.Set<AccountAsset>().AsNoTracking().Where(a => a.CompanyId == _company && a.State != "MODEL").OrderBy(a => a.Name).ToListAsync(ct);
        var rows = assets.Select(a =>
        {
            var board = Board(a);
            var dep = board.Where(b => b.Date >= from && b.Date <= to).Sum(b => b.Amount);
            var acc = board.Where(b => b.Date <= to).Sum(b => b.Amount);
            return new ReportLine(a.Id.ToString(), $"{a.Name} ({a.State})", 0, "account",
                [a.AcquisitionDate, a.OriginalValue, dep, acc, a.OriginalValue - acc], Model: "account.asset", RecordId: a.Id.ToString());
        }).ToList();
        rows.Add(new ReportLine("total", "Total", 0, "grand",
            [null, rows.Sum(r => (decimal)r.Values[1]!), rows.Sum(r => (decimal)r.Values[2]!), rows.Sum(r => (decimal)r.Values[3]!), rows.Sum(r => (decimal)r.Values[4]!)]));
        return rows;
    }

    // ------------------------------------------------------------------ budgets
    private async Task<List<ReportLine>> BudgetReportAsync(DateOnly from, DateOnly to, CancellationToken ct)
    {
        var budgets = await db.Set<AccountBudget>().AsNoTracking().Include(b => b.Lines)
            .Where(b => b.CompanyId == _company && b.State != "CANCELED" && b.DateFrom <= to && b.DateTo >= from).OrderBy(b => b.DateFrom).ToListAsync(ct);
        var rows = new List<ReportLine>();
        foreach (var b in budgets)
        {
            var f = b.DateFrom > from ? b.DateFrom : from;
            var t = b.DateTo < to ? b.DateTo : to;
            var children = b.Lines.Where(l => _acc.ContainsKey(l.AccountId)).Select(l =>
            {
                var a = _acc[l.AccountId];
                var actual = Natural(a, Bal(a, f, t));
                return new ReportLine(l.Id.ToString(), AccName(a), 1, "detail",
                    [l.BudgetAmount, actual, actual - l.BudgetAmount, l.BudgetAmount == 0 ? 0m : Math.Round(actual / l.BudgetAmount * 100, 1)], Format: "percent-last");
            }).ToList();
            var bud = children.Sum(c => (decimal)c.Values[0]!); var act = children.Sum(c => (decimal)c.Values[1]!);
            rows.Add(new ReportLine(b.Id.ToString(), $"{b.Name} ({b.DateFrom:dd/MM/yyyy}–{b.DateTo:dd/MM/yyyy})", 0, "account",
                [bud, act, act - bud, bud == 0 ? 0m : Math.Round(act / bud * 100, 1)], children, "account.budget", b.Id.ToString(), "percent-last"));
        }
        return rows;
    }
}

/// <summary>Asset lifecycle: confirm and post depreciation entries up to today.</summary>
public static class AssetService
{
    public static async Task<string> ConfirmAsync(SakaDbContext db, Guid company, Guid id, CancellationToken ct)
    {
        var a = await db.Set<AccountAsset>().FirstOrDefaultAsync(x => x.Id == id && x.CompanyId == company, ct)
                ?? throw new InvalidOperationException("Aset tidak ditemukan.");
        if (a.State == "MODEL") throw new InvalidOperationException("Model aset tidak dapat dikonfirmasi; buat aset dari model ini.");
        if (a.State != "DRAFT") throw new InvalidOperationException("Hanya aset draft yang dapat dikonfirmasi.");
        if (a.ModelId is { } mid && await db.Set<AccountAsset>().FirstOrDefaultAsync(x => x.Id == mid, ct) is { } model)
        {
            a.AccountAssetId ??= model.AccountAssetId; a.AccountDepreciationId ??= model.AccountDepreciationId; a.AccountExpenseId ??= model.AccountExpenseId;
            a.Method = model.Method; a.MethodNumber = model.MethodNumber; a.MethodPeriod = model.MethodPeriod; a.MethodProgressFactor = model.MethodProgressFactor;
        }
        if (a.AccountDepreciationId is null || a.AccountExpenseId is null) throw new InvalidOperationException("Isi Depreciation Account dan Expense Account.");
        if (a.OriginalValue <= 0) throw new InvalidOperationException("Original Value harus > 0.");
        if (a.MethodNumber <= 0) throw new InvalidOperationException("Number of Depreciations harus > 0.");
        a.AcquisitionDate ??= DateOnly.FromDateTime(DateTime.UtcNow);
        a.ProrataDate ??= a.AcquisitionDate;
        a.State = "OPEN";
        await db.SaveChangesAsync(ct);
        var board = FinancialReports.Board(a);
        return $"Aset berjalan: {board.Count} penyusutan, Rp {board.FirstOrDefault().Amount:N0} per periode.";
    }

    public static async Task<string> DepreciateAsync(SakaDbContext db, Guid company, Guid branch, Guid user, Guid id, CancellationToken ct)
    {
        var a = await db.Set<AccountAsset>().FirstOrDefaultAsync(x => x.Id == id && x.CompanyId == company, ct)
                ?? throw new InvalidOperationException("Aset tidak ditemukan.");
        if (a.State != "OPEN") throw new InvalidOperationException("Konfirmasi aset terlebih dahulu.");
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var board = FinancialReports.Board(a);
        var due = board.Skip(a.PostedCount).Where(b => b.Date <= today).ToList();
        if (due.Count == 0) return "Tidak ada penyusutan yang jatuh tempo.";
        foreach (var (date, amount) in due)
        {
            var number = await SequenceService.NextAsync(db, company, "account.journal.entry", date,
                n => db.JournalEntries.AnyAsync(j => j.CompanyId == company && j.JournalNumber == n, ct), ct);
            var je = new JournalEntry(company, branch, number, date, a.Name, user, $"Penyusutan {a.Name} ({a.PostedCount + 1}/{board.Count})");
            je.AddLine(a.AccountExpenseId!.Value, amount, 0, $"Beban penyusutan {a.Name}");
            je.AddLine(a.AccountDepreciationId!.Value, 0, amount, $"Akumulasi penyusutan {a.Name}");
            je.Post();
            db.JournalEntries.Add(je);
            a.PostedCount++;
            a.PostedAmount += amount;
        }
        if (a.PostedCount >= board.Count) a.State = "CLOSE";
        await db.SaveChangesAsync(ct);
        return $"{due.Count} jurnal penyusutan diposting (Rp {due.Sum(d => d.Amount):N0}).";
    }
}
