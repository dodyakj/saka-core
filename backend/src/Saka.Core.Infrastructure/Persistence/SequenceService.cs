using Microsoft.EntityFrameworkCore;

namespace Saka.Core.Infrastructure.Persistence;

/// <summary>
/// Document numbering (ir.sequence). One sequence per company + code; created on first use with defaults.
/// The counter is part of the caller's SaveChanges (same transaction). A candidate number that already exists
/// (e.g. imported or created before sequences existed) is skipped, so numbers stay unique.
/// </summary>
public static class SequenceService
{
    public sealed record Default(string Name, string Prefix, string Reset = "month", int Padding = 4);

    public static readonly IReadOnlyDictionary<string, Default> Defaults = new Dictionary<string, Default>
    {
        ["sale.order"] = new("Sales Order", "SO/{yyyy}/{MM}/"),
        ["purchase.order"] = new("Purchase Order", "PO/{yyyy}/{MM}/"),
        ["stock.picking.out"] = new("Delivery Order", "DO/{yyyy}/{MM}/"),
        ["stock.picking.in"] = new("Goods Receipt", "GR/{yyyy}/{MM}/"),
        ["stock.picking.internal"] = new("Internal Transfer", "INT/{yyyy}/{MM}/"),
        ["stock.picking.return"] = new("Return", "RET/{yyyy}/{MM}/"),
        ["account.move.out"] = new("Customer Invoice", "INV/{yyyy}/{MM}/"),
        ["account.move.in"] = new("Vendor Bill", "BILL/{yyyy}/{MM}/"),
        ["account.move.out_refund"] = new("Credit Note", "RINV/{yyyy}/{MM}/"),
        ["account.move.in_refund"] = new("Vendor Refund", "RBILL/{yyyy}/{MM}/"),
        ["account.payment.in"] = new("Customer Payment", "PBNK/{yyyy}/{MM}/"),
        ["account.payment.out"] = new("Vendor Payment", "PBNK/OUT/{yyyy}/{MM}/"),
        ["account.journal.entry"] = new("Journal Entry", "JRN/{yyyy}/{MM}/"),
        ["mrp.production"] = new("Manufacturing Order", "MO/{yyyy}/{MM}/"),
        ["mrp.unbuild"] = new("Unbuild Order", "UB/{yyyy}/{MM}/"),
        ["quality.check"] = new("Quality Check", "QC/{yyyy}/{MM}/"),
        ["quality.alert"] = new("Quality Alert", "QA/{yyyy}/{MM}/"),
        ["mrp.eco"] = new("Engineering Change Order", "ECO/{yyyy}/", "year")
    };

    public static string Format(string pattern, DateOnly date) => pattern
        .Replace("{yyyy}", date.ToString("yyyy"))
        .Replace("{yy}", date.ToString("yy"))
        .Replace("{MM}", date.ToString("MM"))
        .Replace("{dd}", date.ToString("dd"));

    private static string PeriodKey(string reset, DateOnly date) => reset switch
    {
        "year" => date.ToString("yyyy"),
        "month" => date.ToString("yyyy-MM"),
        _ => "all"
    };

    /// <summary>Ensure default sequences exist for a company (shown in Technical → Sequences).</summary>
    public static async Task EnsureDefaultsAsync(SakaDbContext db, Guid companyId, CancellationToken ct = default)
    {
        var existing = await db.Sequences.Where(s => s.CompanyId == companyId).Select(s => s.Code).ToListAsync(ct);
        var added = false;
        foreach (var (code, d) in Defaults)
        {
            if (existing.Contains(code)) continue;
            db.Sequences.Add(new Sequence { CompanyId = companyId, Code = code, Name = d.Name, Prefix = d.Prefix, ResetPeriod = d.Reset, Padding = d.Padding });
            added = true;
        }
        if (added) await db.SaveChangesAsync(ct);
    }

    /// <summary>Next number for <paramref name="code"/>; <paramref name="exists"/> checks for collisions.</summary>
    public static async Task<string> NextAsync(
        SakaDbContext db, Guid companyId, string code, DateOnly date, Func<string, Task<bool>> exists, CancellationToken ct = default)
    {
        var seq = db.Sequences.Local.FirstOrDefault(s => s.CompanyId == companyId && s.Code == code)
                  ?? await db.Sequences.FirstOrDefaultAsync(s => s.CompanyId == companyId && s.Code == code, ct);
        if (seq is null)
        {
            var d = Defaults.GetValueOrDefault(code) ?? new Default(code, code.ToUpperInvariant() + "/");
            seq = new Sequence { CompanyId = companyId, Code = code, Name = d.Name, Prefix = d.Prefix, ResetPeriod = d.Reset, Padding = d.Padding };
            db.Sequences.Add(seq);
        }
        if (!seq.Active) throw new InvalidOperationException($"Sequence '{code}' nonaktif. Aktifkan di Settings → Technical → Sequences.");

        var period = PeriodKey(seq.ResetPeriod, date);
        if (seq.LastPeriod != period)
        {
            seq.LastPeriod = period;
            seq.NumberNext = 1;
        }
        var step = Math.Max(1, seq.NumberIncrement);
        for (var i = 0; i < 10_000; i++)
        {
            var candidate = Format(seq.Prefix, date) + seq.NumberNext.ToString().PadLeft(Math.Clamp(seq.Padding, 1, 12), '0') + Format(seq.Suffix ?? "", date);
            seq.NumberNext += step;
            if (!await exists(candidate)) return candidate;
        }
        throw new InvalidOperationException($"Tidak menemukan nomor bebas untuk sequence '{code}'.");
    }
}
