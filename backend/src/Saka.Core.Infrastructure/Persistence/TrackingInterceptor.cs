using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Saka.SharedKernel.Orm;

namespace Saka.Core.Infrastructure.Persistence;

/// <summary>
/// Field tracking (<c>tracking=True</c>): on every SaveChanges, changed fields marked
/// <c>[...(Tracking = true)]</c> are written to the record's chatter as one message with
/// "Field: old → new" values; new records of tracked models get a "created" message.
/// Works for every write path (generic ORM, module endpoints, background jobs).
/// </summary>
public sealed class TrackingInterceptor(Func<(Guid? UserId, string? UserName)> author) : SaveChangesInterceptor
{
    private static readonly Lazy<ModelRegistry> Registry = new(() => new ModelRegistry().Scan(typeof(SakaDbContext).Assembly));
    private static readonly CultureInfo Id = CultureInfo.GetCultureInfo("id-ID");
    private const int MaxValue = 500;

    public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData, InterceptionResult<int> result, CancellationToken ct = default)
    {
        if (eventData.Context is SakaDbContext db) await TrackAsync(db, ct);
        return result;
    }

    public override InterceptionResult<int> SavingChanges(DbContextEventData eventData, InterceptionResult<int> result)
    {
        if (eventData.Context is SakaDbContext db) TrackAsync(db, CancellationToken.None).GetAwaiter().GetResult();
        return result;
    }

    private async Task TrackAsync(SakaDbContext db, CancellationToken ct)
    {
        var entries = db.ChangeTracker.Entries().Where(e => e.State is EntityState.Modified or EntityState.Added).ToList();
        if (entries.Count == 0) return;
        var who = author();
        var messages = new List<MailMessage>();

        foreach (var e in entries)
        {
            var model = Registry.Value.ForType(e.Entity.GetType());
            if (model is null) continue;
            var tracked = model.Fields.Values.Where(f => f.Tracking && f.Stored).ToList();
            if (tracked.Count == 0) continue;
            if (e.Entity.GetType().GetProperty("Id")?.GetValue(e.Entity) is not Guid resId) continue;
            Guid? companyId = e.Entity.GetType().GetProperty("CompanyId")?.GetValue(e.Entity) as Guid?;

            if (e.State == EntityState.Added)
            {
                messages.Add(new MailMessage
                {
                    CompanyId = companyId, Model = model.Name, ResId = resId, AuthorId = who.UserId, AuthorName = who.UserName,
                    Body = $"{model.Description} dibuat"
                });
                continue;
            }

            var values = new List<MailTrackingValue>();
            foreach (var f in tracked)
            {
                PropertyEntry prop;
                try { prop = e.Property(f.Property.Name); }
                catch (InvalidOperationException) { continue; } // not mapped
                if (!prop.IsModified || Equals(prop.OriginalValue, prop.CurrentValue)) continue;
                values.Add(new MailTrackingValue
                {
                    Field = f.Name,
                    FieldLabel = f.String,
                    OldValue = Clip(await FormatAsync(db, f, prop.OriginalValue, ct)),
                    NewValue = Clip(await FormatAsync(db, f, prop.CurrentValue, ct)),
                    Sequence = values.Count
                });
            }
            if (values.Count == 0) continue;
            messages.Add(new MailMessage
            {
                CompanyId = companyId, Model = model.Name, ResId = resId, AuthorId = who.UserId, AuthorName = who.UserName,
                TrackingValues = values
            });
        }
        if (messages.Count > 0) db.MailMessages.AddRange(messages);
    }

    private static string? Clip(string? v) => v is { Length: > MaxValue } ? v[..MaxValue] + "…" : v;

    private static async Task<string?> FormatAsync(SakaDbContext db, FieldInfo f, object? v, CancellationToken ct)
    {
        switch (v)
        {
            case null: return null;
            case Guid g when f.Type == FieldType.Many2One:
                if (g == Guid.Empty) return null;
                var co = f.Relation is null ? null : Registry.Value.Get(f.Relation);
                if (co is null) return g.ToString();
                var rec = await db.FindAsync(co.ClrType, [g], ct);
                return rec is null ? g.ToString()[..8] : co.DisplayName(rec);
            case string s when f.Type == FieldType.Selection:
                return f.Selection?.FirstOrDefault(x => x.Key == s).Label ?? s;
            case decimal d when f.Type == FieldType.Monetary: return "Rp " + d.ToString("N0", Id);
            case decimal d: return d.ToString("#,##0.##", Id);
            case bool b: return b ? "Ya" : "Tidak";
            case DateOnly d: return d.ToString("dd/MM/yyyy", Id);
            case DateTime d: return d.ToString("dd/MM/yyyy HH:mm", Id);
            case DateTimeOffset d: return d.ToLocalTime().ToString("dd/MM/yyyy HH:mm", Id);
            default: return Convert.ToString(v, Id);
        }
    }
}
