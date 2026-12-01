using System.Linq.Expressions;
using System.Reflection;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Saka.Core.Infrastructure.Persistence;
using Saka.SharedKernel.Licensing;
using Saka.SharedKernel.Modules;
using Saka.SharedKernel.Orm;
using Saka.SharedKernel.Security;

namespace Saka.Modules.Base;

/// <summary>
/// Odoo "base" model API over EF Core: fields_get, name_search, name_get, read.
/// Models are discovered from [SakaModel] entities (see Saka.SharedKernel.Orm).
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
    }

    private static IResult? Authorize(ModelInfo? m, ITenantContext tenant, bool full, out ModelInfo model)
    {
        model = m!;
        if (m is null) return Results.NotFound(new { error = "Model tidak dikenal." });
        if (full && m.ReadPermission is null)
            return Results.Json(new { error = "Model ini hanya mendukung name_get / name_search." }, statusCode: 403);
        if (m.ReadPermission is not null && !tenant.HasPermission(m.ReadPermission))
            return Results.Json(new { error = $"Tidak punya izin {m.ReadPermission}." }, statusCode: 403);
        return null;
    }

    private static readonly MethodInfo QueryMethod = typeof(BaseOrmModule).GetMethod(nameof(QueryTyped), BindingFlags.NonPublic | BindingFlags.Static)!;

    /// <summary>Tenant-scoped search: optional ids, optional ilike on rec name / code.</summary>
    private static Task<List<object>> Query(SakaDbContext db, ModelInfo m, Guid companyId, ICollection<Guid>? ids, string? text, int limit, CancellationToken ct) =>
        (Task<List<object>>)QueryMethod.MakeGenericMethod(m.ClrType).Invoke(null, [db, m, companyId, ids, text, limit, ct])!;

    private static async Task<List<object>> QueryTyped<T>(SakaDbContext db, ModelInfo m, Guid companyId, ICollection<Guid>? ids, string? text, int limit, CancellationToken ct)
        where T : class
    {
        IQueryable<T> q = db.Set<T>();
        // read of a single record: load one2many collections (Odoo returns their ids)
        if (ids is { Count: 1 })
            foreach (var f in m.Fields.Values.Where(f => f.Type == FieldType.One2Many))
                q = q.Include(f.Property.Name);
        var x = Expression.Parameter(typeof(T), "x");
        Expression? where = null;
        void And(Expression e) => where = where is null ? e : Expression.AndAlso(where, e);

        if (m.CompanyField is not null)
            And(Expression.Equal(Expression.Property(x, m.CompanyField), Expression.Constant(companyId)));
        if (ids is not null)
            And(Expression.Call(Expression.Constant(ids.ToList()), typeof(List<Guid>).GetMethod(nameof(List<Guid>.Contains))!, Expression.Property(x, "Id")));
        if (!string.IsNullOrWhiteSpace(text))
        {
            var needle = Expression.Constant(text.Trim().ToLowerInvariant());
            var toLower = typeof(string).GetMethod(nameof(string.ToLower), Type.EmptyTypes)!;
            var contains = typeof(string).GetMethod(nameof(string.Contains), [typeof(string)])!;
            Expression? any = null;
            foreach (var p in new[] { m.RecName, m.CodeField }.Where(p => p?.PropertyType == typeof(string)))
            {
                var e = Expression.Call(Expression.Call(Expression.Property(x, p!), toLower), contains, needle);
                any = any is null ? e : Expression.OrElse(any, e);
            }
            if (any is not null) And(any);
        }
        if (where is not null) q = q.Where(Expression.Lambda<Func<T, bool>>(where, x));
        if (m.RecName is not null && m.RecName.PropertyType == typeof(string))
            q = q.OrderBy(Expression.Lambda<Func<T, string>>(Expression.Property(x, m.RecName), x));
        var list = await q.AsNoTracking().Take(Math.Clamp(limit, 1, 200)).ToListAsync(ct);
        return list.Cast<object>().ToList();
    }

    private static Guid RecordId(object r) => (Guid)r.GetType().GetProperty("Id")!.GetValue(r)!;

    private static object FieldsGet(ModelInfo m) => m.Fields.Values.ToDictionary(
        f => f.Name,
        f => new
        {
            type = f.Type.ToString().ToLowerInvariant(),
            @string = f.String,
            required = f.Required,
            @readonly = f.Readonly,
            help = f.Help,
            relation = f.Relation,
            relation_field = f.InverseName,
            selection = f.Selection?.Select(s => new[] { s.Key, s.Label })
        });

    public void MapEndpoints(IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/api/orm").RequireAuthorization().WithTags("SAKA ORM (Odoo base)");

        group.MapGet("/models", (ModelRegistry reg) =>
            Results.Ok(reg.Models.OrderBy(m => m.Name).Select(m => new
            {
                model = m.Name,
                name = m.Description,
                fields = m.Fields.Count,
                rec_name = m.RecName is null ? null : ModelRegistry.SnakeCase(m.RecName.Name)
            })));

        group.MapGet("/{model}/fields_get", (string model, ModelRegistry reg, ITenantContext tenant) =>
            Authorize(reg.Get(model), tenant, false, out var m) ?? Results.Ok(FieldsGet(m)));

        group.MapGet("/{model}/name_search", async (string model, string? name, int? limit, ModelRegistry reg, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            if (Authorize(reg.Get(model), tenant, false, out var m) is { } err) return err;
            if (name?.Length > 200) return Results.BadRequest(new { error = "Teks pencarian terlalu panjang." });
            var rows = await Query(db, m, tenant.CompanyId, null, name, limit ?? 8, ct);
            return Results.Ok(rows.Select(r => new { id = RecordId(r), display_name = m.DisplayName(r) }));
        });

        group.MapGet("/{model}/name_get", async (string model, string? ids, ModelRegistry reg, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            if (Authorize(reg.Get(model), tenant, false, out var m) is { } err) return err;
            var list = (ids ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries).Take(200)
                .Select(s => Guid.TryParse(s, out var g) ? g : Guid.Empty).Where(g => g != Guid.Empty).ToList();
            if (list.Count == 0) return Results.Ok(Array.Empty<object>());
            var rows = await Query(db, m, tenant.CompanyId, list, null, list.Count, ct);
            return Results.Ok(rows.Select(r => new { id = RecordId(r), display_name = m.DisplayName(r) }));
        });

        // read: values in Odoo format — many2one as [id, display_name], one2many as id list
        group.MapGet("/{model}/{id:guid}", async (string model, Guid id, ModelRegistry reg, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            if (Authorize(reg.Get(model), tenant, true, out var m) is { } err) return err;
            var rows = await Query(db, m, tenant.CompanyId, [id], null, 1, ct);
            if (rows.Count == 0) return Results.NotFound();
            var rec = rows[0];

            var result = new Dictionary<string, object?> { ["display_name"] = m.DisplayName(rec) };
            foreach (var f in m.Fields.Values)
            {
                var raw = f.Property.GetValue(rec);
                switch (f.Type)
                {
                    case FieldType.Many2One:
                        if (raw is Guid g && g != Guid.Empty && f.Relation is not null && reg.Get(f.Relation) is { } co)
                        {
                            var target = await Query(db, co, tenant.CompanyId, [g], null, 1, ct);
                            result[f.Name] = target.Count > 0 ? new object[] { g, co.DisplayName(target[0]) } : new object[] { g, g.ToString()[..8] };
                        }
                        else result[f.Name] = false;
                        break;
                    case FieldType.One2Many:
                    case FieldType.Many2Many:
                        result[f.Name] = raw is System.Collections.IEnumerable items
                            ? items.Cast<object>().Select(i => i is Guid gg ? gg : RecordId(i)).ToList()
                            : new List<Guid>();
                        break;
                    case FieldType.Selection:
                        result[f.Name] = raw?.ToString();
                        break;
                    default:
                        result[f.Name] = raw;
                        break;
                }
            }
            return Results.Ok(result);
        });
    }
}
