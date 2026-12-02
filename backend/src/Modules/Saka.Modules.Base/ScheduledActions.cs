using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Saka.Core.Infrastructure.Persistence;
using Saka.SharedKernel.Orm;

namespace Saka.Modules.Base;

/// <summary>A server-side job that a Scheduled Action (ir.cron) can run. Jobs are a fixed, code-defined list.</summary>
public interface ICronJob
{
    string Code { get; }
    string Name { get; }
    string Description { get; }
    /// <summary>Runs for one company; returns a short human-readable result.</summary>
    Task<string> RunAsync(SakaDbContext db, Guid companyId, string? arguments, CancellationToken ct);
}

internal static class CronArgs
{
    public static int Int(string? args, int fallback, int min, int max) =>
        int.TryParse(args?.Trim(), NumberStyles.Integer, CultureInfo.InvariantCulture, out var v) ? Math.Clamp(v, min, max) : fallback;

    public static string IdR(decimal v) => "Rp " + v.ToString("#,0", CultureInfo.GetCultureInfo("id-ID"));
}

public sealed class HeartbeatJob : ICronJob
{
    public string Code => "system.heartbeat";
    public string Name => "System Heartbeat";
    public string Description => "Mencatat waktu terakhir scheduler berjalan (System Parameter saka.cron.heartbeat).";

    public async Task<string> RunAsync(SakaDbContext db, Guid companyId, string? arguments, CancellationToken ct)
    {
        var now = DateTimeOffset.UtcNow.ToString("O");
        var p = await db.ConfigParameters.FirstOrDefaultAsync(x => x.Key == "saka.cron.heartbeat", ct);
        if (p is null) db.ConfigParameters.Add(new ConfigParameter { Key = "saka.cron.heartbeat", Value = now });
        else p.Value = now;
        await db.SaveChangesAsync(ct);
        return $"Scheduler aktif · {now}";
    }
}

public sealed class LowStockJob : ICronJob
{
    public string Code => "stock.low_stock";
    public string Name => "Low Stock Report";
    public string Description => "Daftar SKU dengan stok ≤ Reorder Min produk (atau batas argumen, default 10, bila Reorder Min = 0).";

    public async Task<string> RunAsync(SakaDbContext db, Guid companyId, string? arguments, CancellationToken ct)
    {
        var limit = CronArgs.Int(arguments, 10, 0, 1_000_000);
        var rows = await (from b in db.StockBalances
                          join i in db.Items on b.ItemId equals i.Id
                          join w in db.Warehouses on b.WarehouseId equals w.Id
                          where b.CompanyId == companyId && i.Active
                          where i.ItemType == "STORABLE"
                          select new { i.Sku, i.Uom, i.ReorderMin, Warehouse = w.Code, b.QtyOnHand }).ToListAsync(ct);
        var low = rows.Where(r => r.QtyOnHand <= (r.ReorderMin > 0 ? r.ReorderMin : limit)).OrderBy(r => r.QtyOnHand).ToList();
        if (low.Count == 0) return $"Semua stok di atas {limit}.";
        return $"{low.Count} SKU stok ≤ {limit}: " + string.Join(", ", low.Take(20).Select(r => $"{r.Sku} ({r.QtyOnHand:0.##} {r.Uom} @ {r.Warehouse})"))
               + (low.Count > 20 ? $" (+{low.Count - 20} lainnya)" : "");
    }
}

public sealed class OverdueInvoicesJob : ICronJob
{
    public string Code => "invoices.overdue";
    public string Name => "Overdue Invoices Report";
    public string Description => "Menghitung faktur pelanggan yang sudah lewat jatuh tempo dan belum lunas.";

    public async Task<string> RunAsync(SakaDbContext db, Guid companyId, string? arguments, CancellationToken ct)
    {
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var overdue = await db.Invoices
            .Where(i => i.CompanyId == companyId && i.InvoiceType == "OUT_INVOICE" && i.Status == "POSTED" && i.DueDate < today)
            .Select(i => new { i.InvoiceNumber, GrandTotal = i.AmountResidual, i.DueDate })
            .ToListAsync(ct);
        if (overdue.Count == 0) return "Tidak ada faktur jatuh tempo.";
        var total = overdue.Sum(o => o.GrandTotal);
        return $"{overdue.Count} faktur jatuh tempo, total {CronArgs.IdR(total)}: "
               + string.Join(", ", overdue.OrderBy(o => o.DueDate).Take(10).Select(o => $"{o.InvoiceNumber} ({o.DueDate:dd/MM})"));
    }
}

public sealed class AuditCleanupJob : ICronJob
{
    public string Code => "audit.cleanup";
    public string Name => "Audit Log Cleanup";
    public string Description => "Menghapus audit log lebih lama dari N hari (argumen, default 365, minimum 30).";

    public async Task<string> RunAsync(SakaDbContext db, Guid companyId, string? arguments, CancellationToken ct)
    {
        var days = CronArgs.Int(arguments, 365, 30, 36_500);
        var cutoff = DateTimeOffset.UtcNow.AddDays(-days);
        // filtered client-side: SQLite cannot compare DateTimeOffset in SQL
        var old = (await db.AuditLogs.Where(a => a.CompanyId == companyId).Select(a => new { a.Id, a.CreatedAt }).ToListAsync(ct))
            .Where(a => a.CreatedAt < cutoff).Select(a => a.Id).Take(50_000).ToList();
        if (old.Count == 0) return $"Tidak ada audit log lebih lama dari {days} hari.";
        foreach (var chunk in old.Chunk(500))
            await db.AuditLogs.Where(a => chunk.Contains(a.Id)).ExecuteDeleteAsync(ct);
        return $"{old.Count} audit log lebih lama dari {days} hari dihapus.";
    }
}

/// <summary>Runs scheduled actions: computes the next call, records status/result and an audit entry.</summary>
public sealed class CronService(IEnumerable<ICronJob> jobs, ILogger<CronService> logger)
{
    private readonly Dictionary<string, ICronJob> _jobs = jobs.ToDictionary(j => j.Code);
    private static readonly SemaphoreSlim RunLock = new(1, 1);

    public IReadOnlyCollection<ICronJob> Jobs => _jobs.Values;

    public static DateTimeOffset Add(DateTimeOffset from, int n, string unit) => unit switch
    {
        "minutes" => from.AddMinutes(n),
        "hours" => from.AddHours(n),
        "weeks" => from.AddDays(7 * n),
        "months" => from.AddMonths(n),
        _ => from.AddDays(n)
    };

    /// <summary>Next call strictly after <paramref name="now"/>, keeping the original rhythm (missed runs are not replayed).</summary>
    public static DateTimeOffset NextAfter(DateTimeOffset previous, int n, string unit, DateTimeOffset now)
    {
        n = Math.Max(1, n);
        var next = Add(previous, n, unit);
        for (var i = 0; next <= now && i < 100_000; i++) next = Add(next, n, unit);
        return next <= now ? Add(now, n, unit) : next;
    }

    public async Task<(bool Ok, string Message)> RunAsync(SakaDbContext db, ScheduledAction cron, bool manual, CancellationToken ct)
    {
        await RunLock.WaitAsync(ct);
        try
        {
            var now = DateTimeOffset.UtcNow;
            bool ok;
            string message;
            if (!_jobs.TryGetValue(cron.JobCode, out var job))
            {
                ok = false;
                message = $"Job '{cron.JobCode}' tidak dikenal.";
            }
            else
            {
                try
                {
                    message = await job.RunAsync(db, cron.CompanyId, cron.Arguments, ct);
                    ok = true;
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    logger.LogWarning(ex, "Scheduled action {Name} gagal", cron.Name);
                    db.ChangeTracker.Clear();
                    db.Attach(cron);
                    ok = false;
                    message = ex.Message;
                }
            }

            cron.LastCall = now;
            cron.LastStatus = ok ? "success" : "failed";
            cron.LastMessage = message.Length > 2000 ? message[..2000] : message;
            if (!manual)
            {
                cron.NextCall = NextAfter(cron.NextCall, cron.IntervalNumber, cron.IntervalType, now);
                if (cron.NumberCall > 0 && --cron.NumberCall == 0) cron.Active = false;
            }
            db.AuditLogs.Add(new AuditLog
            {
                CompanyId = cron.CompanyId,
                Action = manual ? "CRON_RUN_MANUAL" : "CRON_RUN",
                EntityName = "ir.cron",
                EntityId = cron.Id.ToString(),
                Detail = $"{cron.Name}: {(ok ? "OK" : "GAGAL")} — {cron.LastMessage}"
            });
            await db.SaveChangesAsync(ct);
            return (ok, message);
        }
        finally
        {
            RunLock.Release();
        }
    }

    /// <summary>Default scheduled actions for a company (created once).</summary>
    public static async Task EnsureDefaultsAsync(SakaDbContext db, Guid companyId, CancellationToken ct = default)
    {
        var have = await db.ScheduledActions.Where(c => c.CompanyId == companyId).Select(c => c.JobCode).ToListAsync(ct);
        var today = DateTimeOffset.UtcNow.Date;
        var defaults = new[]
        {
            new ScheduledAction { CompanyId = companyId, Name = "System Heartbeat", JobCode = "system.heartbeat", IntervalNumber = 1, IntervalType = "hours", NextCall = DateTimeOffset.UtcNow.AddMinutes(1), Priority = 1 },
            new ScheduledAction { CompanyId = companyId, Name = "Low Stock Report", JobCode = "stock.low_stock", Arguments = "10", IntervalNumber = 1, IntervalType = "days", NextCall = new DateTimeOffset(today.AddDays(1).AddHours(0), TimeSpan.Zero), Priority = 5 },
            new ScheduledAction { CompanyId = companyId, Name = "Overdue Invoices Report", JobCode = "invoices.overdue", IntervalNumber = 1, IntervalType = "days", NextCall = new DateTimeOffset(today.AddDays(1).AddHours(1), TimeSpan.Zero), Priority = 5 },
            new ScheduledAction { CompanyId = companyId, Name = "Audit Log Cleanup", JobCode = "audit.cleanup", Arguments = "365", IntervalNumber = 1, IntervalType = "weeks", NextCall = new DateTimeOffset(today.AddDays(7), TimeSpan.Zero), Priority = 10, Active = false }
        };
        var missing = defaults.Where(d => !have.Contains(d.JobCode)).ToList();
        if (missing.Count == 0) return;
        db.ScheduledActions.AddRange(missing);
        await db.SaveChangesAsync(ct);
    }
}

/// <summary>Background scheduler: every 30 s runs due actions (all companies, by priority).</summary>
public sealed class CronRunner(IServiceScopeFactory scopes, ILogger<CronRunner> logger) : BackgroundService
{
    public static readonly TimeSpan Tick = TimeSpan.FromSeconds(30);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await Task.Delay(TimeSpan.FromSeconds(10), stoppingToken); // let startup/seeding finish
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await RunDueAsync(stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogWarning(ex, "Scheduler tick gagal");
            }
            await Task.Delay(Tick, stoppingToken);
        }
    }

    private async Task RunDueAsync(CancellationToken ct)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SakaDbContext>();
        var cron = scope.ServiceProvider.GetRequiredService<CronService>();
        var now = DateTimeOffset.UtcNow;
        // filtered client-side (SQLite cannot compare DateTimeOffset in SQL); the table is small
        var due = (await db.ScheduledActions.Where(c => c.Active && c.NumberCall != 0).ToListAsync(ct))
            .Where(c => c.NextCall <= now).OrderBy(c => c.Priority).ThenBy(c => c.NextCall).ToList();
        foreach (var c in due) await cron.RunAsync(db, c, manual: false, ct);
    }
}

/// <summary>ir.cron validation.</summary>
public sealed class ScheduledActionHooks : ModelHooks<ScheduledAction>
{
    public override string Model => "ir.cron";

    public override Task<IReadOnlyList<string>> ConstrainsAsync(ScheduledAction c, IQueryable<ScheduledAction> others, CancellationToken ct)
    {
        var errors = new List<string>();
        if (c.IntervalNumber < 1) errors.Add("Execute Every minimal 1.");
        if (c.IntervalType == "minutes" && c.IntervalNumber < 1) errors.Add("Interval menit minimal 1.");
        if (c.NumberCall < -1) errors.Add("Remaining Calls minimal -1.");
        return Task.FromResult<IReadOnlyList<string>>(errors);
    }
}
