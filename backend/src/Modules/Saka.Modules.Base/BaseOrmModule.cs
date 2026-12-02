using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.EntityFrameworkCore;
using Saka.Core.Infrastructure.Persistence;
using Saka.SharedKernel.Licensing;
using Saka.SharedKernel.Modules;
using Saka.SharedKernel.Orm;

namespace Saka.Modules.Base;

/// <summary>
/// Base model API over EF Core — see docs/ORM.md.
/// fields_get, name_search, name_get, read, search_read, search_count, read_group, create, write, unlink.
/// </summary>
public sealed class BaseOrmModule : ISakaModule
{
    public string Id => "saka.core.base";
    public string Name => "SAKA Base (ORM)";
    public string Category => "Technical";
    public SakaEdition RequiredEdition => SakaEdition.Core;

    public void ConfigureServices(IServiceCollection services, IConfiguration configuration)
    {
        services.AddSingleton(new ModelRegistry().Scan(typeof(SakaDbContext).Assembly));
        services.AddScoped<OrmService>();
        services.AddSingleton<IModelHooks, PartnerHooks>();
        services.AddSingleton<IModelHooks, ProductHooks>();
        services.AddSingleton<IModelHooks, AccountHooks>();
        services.AddSingleton<IModelHooks, ProductCategoryHooks>();
        services.AddSingleton<IModelHooks, ScheduledActionHooks>();

        // Scheduled actions (ir.cron)
        services.AddSingleton<ICronJob, HeartbeatJob>();
        services.AddSingleton<ICronJob, LowStockJob>();
        services.AddSingleton<ICronJob, OverdueInvoicesJob>();
        services.AddSingleton<ICronJob, AuditCleanupJob>();
        services.AddSingleton<CronService>();
        services.AddHostedService<CronRunner>();

        // Email templates (mail.template)
        services.AddScoped<MailTemplateRenderer>();
    }

    private static object FieldsGet(ModelInfo m) => m.Fields.Values.ToDictionary(
        f => f.Name,
        f => new
        {
            type = f.Type.ToString().ToLowerInvariant(),
            @string = f.String,
            required = f.Required,
            @readonly = f.Readonly,
            store = f.Stored,
            help = f.Help,
            relation = f.Relation,
            relation_field = f.InverseName is { } inv ? ModelRegistry.SnakeCase(inv) : null,
            tracking = f.Tracking,
            selection = f.Selection?.Select(s => new[] { s.Key, s.Label })
        });

    /// <summary>Maps OrmException to an HTTP error; everything else bubbles to the global handler.</summary>
    private static async Task<IResult> Run(Func<Task<IResult>> action)
    {
        try { return await action(); }
        catch (OrmException ex) { return Results.Json(new { error = ex.Message }, statusCode: ex.Status); }
    }

    public void MapEndpoints(IEndpointRouteBuilder endpoints)
    {
        var g = endpoints.MapGroup("/api/orm").RequireAuthorization().WithTags("SAKA ORM (base)");

        g.MapGet("/models", (ModelRegistry reg) =>
            Results.Ok(reg.Models.OrderBy(m => m.Name).Select(m => new
            {
                model = m.Name,
                name = m.Description,
                fields = m.Fields.Count,
                rec_name = m.RecName is null ? null : ModelRegistry.SnakeCase(m.RecName.Name),
                writable = m.AllowGenericWrite
            })));

        // ---- Scheduled actions ----
        var cron = endpoints.MapGroup("/api/cron").RequireAuthorization().WithTags("Scheduled Actions")
            .WithMetadata(new Saka.SharedKernel.Security.RequiresPermissionAttribute("apps.manage"));

        cron.MapGet("/jobs", (CronService svc) =>
            Results.Ok(svc.Jobs.OrderBy(j => j.Name).Select(j => new { code = j.Code, name = j.Name, description = j.Description })));

        cron.MapPost("/{id:guid}/run", async (Guid id, Saka.SharedKernel.Security.ITenantContext tenant, SakaDbContext db, CronService svc, CancellationToken ct) =>
        {
            var c = await db.ScheduledActions.FirstOrDefaultAsync(x => x.Id == id && x.CompanyId == tenant.CompanyId, ct);
            if (c is null) return Results.NotFound();
            var (ok, message) = await svc.RunAsync(db, c, manual: true, ct);
            return Results.Ok(new { ok, message, lastCall = c.LastCall });
        });

        // ---- Chatter (mail.message): tracking + notes ----
        var chatter = endpoints.MapGroup("/api/mail/messages").RequireAuthorization().WithTags("Chatter");

        chatter.MapGet("/", (string model, Guid resId, OrmService orm, SakaDbContext db, CancellationToken ct) => Run(async () =>
        {
            var m = orm.Model(model); // read permission on the document model
            if ((await orm.ByIdsAsync(m, [resId], ct)).Count == 0) return Results.NotFound(); // also enforces the company scope
            var msgs = await db.MailMessages.AsNoTracking().Include(x => x.TrackingValues)
                .Where(x => x.Model == m.Name && x.ResId == resId)
                .OrderByDescending(x => x.CreatedAt).Take(200).ToListAsync(ct);
            var authorIds = msgs.Where(x => x.AuthorId != null).Select(x => x.AuthorId!.Value).Distinct().ToList();
            var names = await db.Users.AsNoTracking().Where(u => authorIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.FullName, ct);
            return Results.Ok(msgs.Select(x => new
            {
                id = x.Id,
                type = x.MessageType,
                body = x.Body,
                author = x.AuthorId is Guid a && names.TryGetValue(a, out var n) ? n : x.AuthorName ?? "System",
                date = x.CreatedAt,
                tracking = x.TrackingValues.OrderBy(t => t.Sequence).Select(t => new { field = t.Field, label = t.FieldLabel, oldValue = t.OldValue, newValue = t.NewValue })
            }));
        }));

        chatter.MapPost("/", (PostNoteRequest req, OrmService orm, Saka.SharedKernel.Security.ITenantContext tenant, SakaDbContext db, CancellationToken ct) => Run(async () =>
        {
            var m = orm.Model(req.Model);
            var body = req.Body?.Trim();
            if (string.IsNullOrEmpty(body)) throw new OrmException("Catatan kosong.");
            if (body.Length > 4000) throw new OrmException("Catatan maksimal 4000 karakter.");
            if ((await orm.ByIdsAsync(m, [req.ResId], ct)).Count == 0) return Results.NotFound();
            var msg = new MailMessage { CompanyId = tenant.CompanyId, Model = m.Name, ResId = req.ResId, MessageType = "comment", Body = body, AuthorId = tenant.UserId };
            db.MailMessages.Add(msg);
            await db.SaveChangesAsync(ct);
            return Results.Ok(new { id = msg.Id });
        }));

        // ---- Email templates ----
        var mail = endpoints.MapGroup("/api/mail/templates").RequireAuthorization().WithTags("Email Templates");

        // templates usable for a document model (e.g. a "Send by Email" button)
        mail.MapGet("/", async (string? model, Saka.SharedKernel.Security.ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
            Results.Ok(await db.MailTemplates.AsNoTracking()
                .Where(t => t.CompanyId == tenant.CompanyId && t.Active && (model == null || t.Model == model))
                .OrderBy(t => t.Name).Select(t => new { id = t.Id, name = t.Name, model = t.Model, description = t.Description })
                .ToListAsync(ct)));

        // render with a record (resId) or, without one, the latest record of the model as a sample
        mail.MapPost("/{id:guid}/render", (Guid id, RenderRequest? req, Saka.SharedKernel.Security.ITenantContext tenant, SakaDbContext db, MailTemplateRenderer renderer, CancellationToken ct) => Run(async () =>
        {
            var t = await db.MailTemplates.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id && x.CompanyId == tenant.CompanyId, ct);
            if (t is null) return Results.NotFound();
            var r = await renderer.RenderAsync(t, req?.ResId, ct);
            return Results.Ok(new { subject = r.Subject, email_from = r.EmailFrom, email_to = r.EmailTo, email_cc = r.EmailCc, body_html = r.BodyHtml, record = r.RecordName, warnings = r.Warnings });
        }));

        g.MapGet("/{model}/fields_get", (string model, OrmService orm) =>
            Run(() => Task.FromResult(Results.Ok(FieldsGet(orm.Model(model, fullRead: false))))));

        g.MapGet("/{model}/name_search", (string model, string? name, int? limit, OrmService orm, CancellationToken ct) => Run(async () =>
        {
            var m = orm.Model(model, fullRead: false);
            if (name?.Length > 200) throw new OrmException("Teks pencarian terlalu panjang.");
            var rows = await orm.NameSearchAsync(m, name, Math.Clamp(limit ?? 8, 1, 100), ct);
            return Results.Ok(rows.Select(r => new { id = OrmService.IdOf(r), display_name = m.DisplayName(r) }));
        }));

        g.MapGet("/{model}/name_get", (string model, string? ids, OrmService orm, CancellationToken ct) => Run(async () =>
        {
            var m = orm.Model(model, fullRead: false);
            var list = (ids ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries).Take(200)
                .Select(s => Guid.TryParse(s, out var x) ? x : Guid.Empty).Where(x => x != Guid.Empty).ToList();
            var rows = list.Count == 0 ? [] : await orm.ByIdsAsync(m, list, ct);
            return Results.Ok(rows.Select(r => new { id = OrmService.IdOf(r), display_name = m.DisplayName(r) }));
        }));

        g.MapGet("/{model}/{id:guid}", (string model, Guid id, string? fields, OrmService orm, CancellationToken ct) => Run(async () =>
        {
            var m = orm.Model(model);
            var rows = await orm.ByIdsAsync(m, [id], ct, includeO2m: true);
            if (rows.Count == 0) return Results.NotFound();
            var fieldList = fields?.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).ToList();
            return Results.Ok((await orm.FormatAsync(m, rows, fieldList, ct))[0]);
        }));

        g.MapPost("/{model}/search_read", (string model, SearchRequest req, OrmService orm, CancellationToken ct) => Run(async () =>
        {
            var m = orm.Model(model);
            var wantX2m = req.Fields is not { Count: > 0 } || req.Fields.Any(n => m.Fields.GetValueOrDefault(n)?.Type is FieldType.One2Many or FieldType.Many2Many);
            var rows = await orm.SearchAsync(m, req.Domain, req.Limit ?? 80, req.Offset ?? 0, req.Order, false, ct, includeX2m: wantX2m);
            return Results.Ok(await orm.FormatAsync(m, rows, req.Fields, ct));
        }));

        g.MapPost("/{model}/search_count", (string model, SearchRequest req, OrmService orm, CancellationToken ct) => Run(async () =>
            Results.Ok(await orm.CountAsync(orm.Model(model), req.Domain, ct))));

        g.MapPost("/{model}/read_group", (string model, ReadGroupRequest req, OrmService orm, CancellationToken ct) => Run(async () =>
            Results.Ok(await orm.ReadGroupAsync(orm.Model(model), req, ct))));

        g.MapPost("/{model}/create", (string model, CreateRequest req, OrmService orm, CancellationToken ct) => Run(async () =>
        {
            var m = orm.Model(model, write: true);
            var id = await orm.CreateAsync(m, req.Values ?? [], ct);
            return Results.Ok(new { id });
        }));

        g.MapPost("/{model}/write", (string model, WriteRequest req, OrmService orm, CancellationToken ct) => Run(async () =>
            Results.Ok(new { updated = await orm.WriteAsync(orm.Model(model, write: true), req.Ids ?? [], req.Values ?? [], ct) })));

        g.MapPost("/{model}/action_archive", (string model, UnlinkRequest req, OrmService orm, CancellationToken ct) => Run(async () =>
            Results.Ok(new { updated = await orm.SetActiveAsync(orm.Model(model, write: true), req.Ids ?? [], false, ct) })));

        g.MapPost("/{model}/action_unarchive", (string model, UnlinkRequest req, OrmService orm, CancellationToken ct) => Run(async () =>
            Results.Ok(new { updated = await orm.SetActiveAsync(orm.Model(model, write: true), req.Ids ?? [], true, ct) })));

        g.MapPost("/{model}/copy", (string model, CopyRequest req, OrmService orm, CancellationToken ct) => Run(async () =>
            Results.Ok(new { id = await orm.CopyAsync(orm.Model(model, write: true), req.Id, req.Default, ct) })));

        g.MapPost("/{model}/unlink", (string model, UnlinkRequest req, OrmService orm, CancellationToken ct) => Run(async () =>
            Results.Ok(new { deleted = await orm.UnlinkAsync(orm.Model(model, write: true), req.Ids ?? [], ct) })));
    }
}

public sealed record RenderRequest(Guid? ResId);

public sealed record PostNoteRequest(string Model, Guid ResId, string? Body);
