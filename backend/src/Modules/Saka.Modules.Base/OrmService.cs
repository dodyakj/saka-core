using System.Linq.Expressions;
using System.Reflection;
using FieldInfo = Saka.SharedKernel.Orm.FieldInfo;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Saka.Core.Infrastructure.Persistence;
using Saka.SharedKernel.Orm;
using Saka.SharedKernel.Security;

namespace Saka.Modules.Base;

public sealed record SearchRequest(JsonElement? Domain, List<string>? Fields, int? Limit, int? Offset, string? Order);
public sealed record ReadGroupRequest(JsonElement? Domain, List<string> GroupBy, List<string>? Fields, int? Limit);
public sealed record CreateRequest(Dictionary<string, JsonElement> Values);
public sealed record WriteRequest(List<Guid> Ids, Dictionary<string, JsonElement> Values);
public sealed record UnlinkRequest(List<Guid> Ids);
public sealed record CopyRequest(Guid Id, Dictionary<string, JsonElement>? Default);

/// <summary>
/// Odoo-style ORM operations over EF Core (env['model'].search_read / read_group / create / write / unlink).
/// All operations are company-scoped and permission-checked.
/// </summary>
public sealed class OrmService(SakaDbContext db, ModelRegistry registry, ITenantContext tenant, IEnumerable<IModelHooks> hooks)
{
    public const int MaxLimit = 500;
    private readonly ILookup<string, IModelHooks> _hooks = hooks.ToLookup(h => h.Model, StringComparer.OrdinalIgnoreCase);

    // ------------------------------------------------------------------ access

    public ModelInfo Model(string name, bool write = false, bool fullRead = true)
    {
        var m = registry.Get(name) ?? throw new OrmException($"Model '{name}' tidak dikenal.", 404);
        if (write)
        {
            if (!m.AllowGenericWrite) throw new OrmException($"{m.Name} tidak bisa diubah lewat API generik; gunakan endpoint modulnya.", 403);
            if (m.WritePermission is null || !tenant.HasPermission(m.WritePermission))
                throw new OrmException($"Tidak punya izin {m.WritePermission ?? "write"} untuk {m.Name}.", 403);
        }
        if (fullRead && m.ReadPermission is null) throw new OrmException($"{m.Name} hanya mendukung name_get / name_search.", 403);
        if (m.ReadPermission is not null && !tenant.HasPermission(m.ReadPermission))
            throw new OrmException($"Tidak punya izin {m.ReadPermission}.", 403);
        return m;
    }

    /// <summary>IQueryable&lt;T&gt; filtered to the current company (multi-company record rule).</summary>
    public IQueryable Scoped(ModelInfo m, bool tracking = false) =>
        (IQueryable)ScopedMethod.MakeGenericMethod(m.ClrType).Invoke(this, [m, tracking])!;

    private static readonly MethodInfo ScopedMethod = typeof(OrmService).GetMethod(nameof(ScopedTyped), BindingFlags.NonPublic | BindingFlags.Instance)!;

    private IQueryable<T> ScopedTyped<T>(ModelInfo m, bool tracking) where T : class
    {
        IQueryable<T> q = db.Set<T>();
        if (!tracking) q = q.AsNoTracking();
        if (m.CompanyField is null) return q;
        var x = Expression.Parameter(typeof(T), "x");
        var eq = Expression.Equal(Expression.Property(x, m.CompanyField), Expression.Constant(tenant.CompanyId));
        return q.Where(Expression.Lambda<Func<T, bool>>(eq, x));
    }

    private DomainBuilder Domains => new(registry, co => Scoped(co));

    private Task<TResult> Dispatch<TResult>(string method, ModelInfo m, params object?[] args) =>
        (Task<TResult>)typeof(OrmService).GetMethod(method, BindingFlags.NonPublic | BindingFlags.Instance)!
            .MakeGenericMethod(m.ClrType).Invoke(this, [m, .. args])!;

    // ------------------------------------------------------------------ search

    public Task<List<object>> SearchAsync(ModelInfo m, JsonElement? domain, int limit, int offset, string? order, bool tracking, CancellationToken ct, bool includeX2m = false) =>
        Dispatch<List<object>>(nameof(SearchTyped), m, domain, limit, offset, order, tracking, includeX2m, ct);

    private async Task<List<object>> SearchTyped<T>(ModelInfo m, JsonElement? domain, int limit, int offset, string? order, bool tracking, bool includeX2m, CancellationToken ct) where T : class
    {
        var q = Filtered<T>(m, domain, tracking);
        if (includeX2m)
            foreach (var f in m.Fields.Values.Where(f => f.Type is FieldType.One2Many or FieldType.Many2Many)) q = q.Include(f.Property.Name);
        q = ApplyOrder(q, m, order ?? m.Order, db.Database.IsSqlite());
        if (offset > 0) q = q.Skip(offset);
        var list = await q.Take(Math.Clamp(limit, 1, MaxLimit)).ToListAsync(ct);
        return list.Cast<object>().ToList();
    }

    public Task<int> CountAsync(ModelInfo m, JsonElement? domain, CancellationToken ct) => Dispatch<int>(nameof(CountTyped), m, domain, ct);

    private Task<int> CountTyped<T>(ModelInfo m, JsonElement? domain, CancellationToken ct) where T : class =>
        Filtered<T>(m, domain, false).CountAsync(ct);

    /// <summary>Company scope + domain + implicit [('active','=',True)] unless the domain mentions active (Odoo active_test).</summary>
    private IQueryable<T> Filtered<T>(ModelInfo m, JsonElement? domain, bool tracking) where T : class
    {
        var q = (IQueryable<T>)Scoped(m, tracking);
        if (m.Fields.TryGetValue("active", out var active) && active.Property.PropertyType == typeof(bool) && !DomainBuilder.Mentions(domain, "active"))
        {
            var x = Expression.Parameter(typeof(T), "x");
            q = q.Where(Expression.Lambda<Func<T, bool>>(Expression.Property(x, active.Property), x));
        }
        var pred = Domains.Build<T>(m, domain);
        return pred is null ? q : q.Where(pred);
    }

    /// <summary>"order_date desc, id" → OrderBy/ThenBy. Order may use field names or C# property names.</summary>
    private static IQueryable<T> ApplyOrder<T>(IQueryable<T> q, ModelInfo m, string? order, bool sqlite)
    {
        if (string.IsNullOrWhiteSpace(order)) return q;
        var first = true;
        foreach (var part in order.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Take(5))
        {
            var bits = part.Split(' ', StringSplitOptions.RemoveEmptyEntries);
            var name = bits[0];
            var desc = bits.Length > 1 && bits[1].Equals("desc", StringComparison.OrdinalIgnoreCase);
            var f = m.Fields.GetValueOrDefault(name) ?? m.Fields.GetValueOrDefault(ModelRegistry.SnakeCase(name))
                    ?? throw new OrmException($"Order: field '{name}' tidak ada.");
            if (!f.Stored || f.Type is FieldType.One2Many or FieldType.Many2Many) throw new OrmException($"Order: '{name}' tidak bisa diurutkan.");
            var x = Expression.Parameter(typeof(T), "x");
            Expression keyBody = Expression.Property(x, f.Property);
            // SQLite cannot ORDER BY decimal → order by its double projection
            if (sqlite && (Nullable.GetUnderlyingType(keyBody.Type) ?? keyBody.Type) == typeof(decimal))
                keyBody = Expression.Convert(keyBody, Nullable.GetUnderlyingType(keyBody.Type) is null ? typeof(double) : typeof(double?));
            var key = Expression.Lambda(keyBody, x);
            var method = (first ? (desc ? "OrderByDescending" : "OrderBy") : (desc ? "ThenByDescending" : "ThenBy"));
            q = (IQueryable<T>)typeof(Queryable).GetMethods().First(mm => mm.Name == method && mm.GetParameters().Length == 2)
                .MakeGenericMethod(typeof(T), keyBody.Type).Invoke(null, [q, key])!;
            first = false;
        }
        return q;
    }

    // ------------------------------------------------------------------ read formatting

    public static Guid IdOf(object r) => (Guid)r.GetType().GetProperty("Id")!.GetValue(r)!;

    /// <summary>Odoo read() format; many2one = [id, display_name] resolved in one query per comodel.</summary>
    public async Task<List<Dictionary<string, object?>>> FormatAsync(ModelInfo m, IReadOnlyList<object> rows, IReadOnlyCollection<string>? fields, CancellationToken ct)
    {
        var wanted = (fields is { Count: > 0 } ? fields.Select(f => m.Fields.GetValueOrDefault(f) ?? throw new OrmException($"Field '{f}' tidak ada.")) : m.Fields.Values).ToList();

        // batch many2one display names
        var names = new Dictionary<(string, Guid), string>();
        foreach (var grp in wanted.Where(f => f.Type == FieldType.Many2One && f.Relation is not null).GroupBy(f => f.Relation!))
        {
            var co = registry.Get(grp.Key);
            if (co is null) continue;
            var ids = rows.SelectMany(r => grp.Select(f => f.Property.GetValue(r))).OfType<Guid>().Where(g => g != Guid.Empty).Distinct().ToList();
            if (ids.Count == 0) continue;
            foreach (var rec in await ByIdsAsync(co, ids, ct)) names[(co.Name, IdOf(rec))] = co.DisplayName(rec);
        }

        return rows.Select(r =>
        {
            var d = new Dictionary<string, object?> { ["id"] = IdOf(r), ["display_name"] = m.DisplayName(r) };
            foreach (var f in wanted)
            {
                var raw = f.Property.GetValue(r);
                d[f.Name] = f.Type switch
                {
                    FieldType.Many2One => raw is Guid g && g != Guid.Empty
                        ? new object[] { g, names.GetValueOrDefault((f.Relation!, g)) ?? g.ToString()[..8] }
                        : false,
                    FieldType.One2Many or FieldType.Many2Many => raw is System.Collections.IEnumerable items
                        ? items.Cast<object>().Select(i => i is Guid gg ? gg : IdOf(i)).ToList()
                        : new List<Guid>(),
                    FieldType.Selection => raw?.ToString(),
                    _ => raw
                };
            }
            return d;
        }).ToList();
    }

    public Task<List<object>> ByIdsAsync(ModelInfo m, IReadOnlyCollection<Guid> ids, CancellationToken ct, bool includeO2m = false, bool tracking = false) =>
        Dispatch<List<object>>(nameof(ByIdsTyped), m, ids, includeO2m, tracking, ct);

    private async Task<List<object>> ByIdsTyped<T>(ModelInfo m, IReadOnlyCollection<Guid> ids, bool includeO2m, bool tracking, CancellationToken ct) where T : class
    {
        var q = (IQueryable<T>)Scoped(m, tracking);
        if (includeO2m)
            foreach (var f in m.Fields.Values.Where(f => f.Type is FieldType.One2Many or FieldType.Many2Many)) q = q.Include(f.Property.Name);
        var list = ids.ToList();
        var x = Expression.Parameter(typeof(T), "x");
        var body = Expression.Call(Expression.Constant(list), typeof(List<Guid>).GetMethod(nameof(List<Guid>.Contains))!, Expression.Property(x, "Id"));
        return (await q.Where(Expression.Lambda<Func<T, bool>>(body, x)).ToListAsync(ct)).Cast<object>().ToList();
    }

    public async Task<List<object>> NameSearchAsync(ModelInfo m, string? text, int limit, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(text)) return await SearchAsync(m, null, limit, 0, RecOrder(m), false, ct);
        var leafs = new[] { m.RecName, m.CodeField }.Where(p => p?.PropertyType == typeof(string))
            .Select(p => new object[] { ModelRegistry.SnakeCase(p!.Name), "ilike", text.Trim() }).ToList();
        object[] domain = leafs.Count == 2 ? ["|", leafs[0], leafs[1]] : [.. leafs];
        return await SearchAsync(m, JsonSerializer.SerializeToElement(domain), limit, 0, RecOrder(m), false, ct);
    }

    private static string? RecOrder(ModelInfo m) => m.RecName?.PropertyType == typeof(string) ? ModelRegistry.SnakeCase(m.RecName.Name) : null;

    // ------------------------------------------------------------------ read_group

    public async Task<List<Dictionary<string, object?>>> ReadGroupAsync(ModelInfo m, ReadGroupRequest req, CancellationToken ct)
    {
        if (req.GroupBy is not { Count: > 0 }) throw new OrmException("groupby wajib diisi.");
        var specs = req.GroupBy.Take(3).Select(g =>
        {
            var parts = g.Split(':', 2);
            var f = m.Fields.GetValueOrDefault(parts[0]) ?? throw new OrmException($"groupby: field '{parts[0]}' tidak ada.");
            if (f.Type is FieldType.One2Many or FieldType.Many2Many) throw new OrmException($"groupby pada {f.Type} belum didukung.");
            var gran = parts.Length > 1 ? parts[1] : (f.Type is FieldType.Date or FieldType.Datetime ? "month" : null);
            if (gran is not null and not ("day" or "week" or "month" or "quarter" or "year")) throw new OrmException($"Granularitas '{gran}' tidak dikenal.");
            return (Spec: g, Field: f, Gran: gran);
        }).ToList();
        var aggFields = (req.Fields is { Count: > 0 }
                ? req.Fields.Select(n => m.Fields.GetValueOrDefault(n.Split(':')[0]) ?? throw new OrmException($"Field '{n}' tidak ada."))
                : m.Fields.Values.Where(f => f.Type is FieldType.Monetary or FieldType.Float or FieldType.Integer))
            .Where(f => f.Type is FieldType.Monetary or FieldType.Float or FieldType.Integer && f.Name != "id")
            .ToList();

        const int cap = 50_000;
        var rows = await SearchAsync(m, req.Domain, cap, 0, null, false, ct);
        if (rows.Count >= cap) throw new OrmException("Terlalu banyak record untuk read_group; persempit domain.");

        object? KeyOf(object r, (string Spec, FieldInfo Field, string? Gran) s)
        {
            var v = s.Field.Property.GetValue(r);
            if (s.Gran is null) return v is Guid g && g == Guid.Empty ? null : v;
            DateTime? d = v switch { DateOnly x => x.ToDateTime(TimeOnly.MinValue), DateTimeOffset x => x.UtcDateTime, DateTime x => x, _ => null };
            if (d is null) return null;
            var dt = d.Value;
            return s.Gran switch
            {
                "day" => dt.ToString("yyyy-MM-dd"),
                "week" => $"{System.Globalization.ISOWeek.GetYear(dt)}-W{System.Globalization.ISOWeek.GetWeekOfYear(dt):00}",
                "month" => dt.ToString("yyyy-MM"),
                "quarter" => $"{dt.Year}-Q{(dt.Month - 1) / 3 + 1}",
                _ => dt.Year.ToString()
            };
        }

        var groups = rows.GroupBy(r => string.Join('\u001f', specs.Select(s => KeyOf(r, s)?.ToString() ?? ""))).ToList();

        // many2one group labels
        var m2oNames = new Dictionary<(string, Guid), string>();
        foreach (var s in specs.Where(s => s.Field.Type == FieldType.Many2One && s.Field.Relation is not null))
        {
            var co = registry.Get(s.Field.Relation!);
            if (co is null) continue;
            var ids = rows.Select(r => s.Field.Property.GetValue(r)).OfType<Guid>().Where(g => g != Guid.Empty).Distinct().ToList();
            foreach (var rec in await ByIdsAsync(co, ids, ct)) m2oNames[(co.Name, IdOf(rec))] = co.DisplayName(rec);
        }

        var result = groups.Select(g =>
        {
            var first = g.First();
            var d = new Dictionary<string, object?>();
            foreach (var s in specs)
            {
                var k = KeyOf(first, s);
                d[s.Spec] = s.Field.Type == FieldType.Many2One
                    ? (k is Guid gid ? new object[] { gid, m2oNames.GetValueOrDefault((s.Field.Relation!, gid)) ?? gid.ToString()[..8] } : false)
                    : k ?? (object)false;
            }
            d["__count"] = g.Count();
            foreach (var f in aggFields)
                d[f.Name] = g.Sum(r => Convert.ToDecimal(f.Property.GetValue(r) ?? 0m));
            return d;
        }).ToList();

        // order by the first group key
        result = result.OrderBy(d => d[specs[0].Spec] is object[] arr ? arr[1]?.ToString() : d[specs[0].Spec]?.ToString(), StringComparer.Ordinal).ToList();
        return result.Take(Math.Clamp(req.Limit ?? 1000, 1, 5000)).ToList();
    }


    // ------------------------------------------------------------------ x2many commands

    /// <summary>
    /// Odoo x2many commands: [0,0,vals] create · [1,id,vals] update · [2,id] delete · [3,id] unlink ·
    /// [4,id] link · [5] clear · [6,0,ids] replace. Links (3/4/5/6) are many2many only.
    /// </summary>
    private async Task ApplyX2ManyAsync(FieldInfo f, object record, JsonElement raw, CancellationToken ct)
    {
        var co = registry.Get(f.Relation!) ?? throw new OrmException($"Model {f.Relation} tidak terdaftar.");
        if (raw.ValueKind != JsonValueKind.Array) throw new OrmException($"'{f.Name}' harus berupa list command, mis. [[0,0,{{...}}]].");
        var list = (System.Collections.IList)(f.Property.GetValue(record) ?? throw new OrmException($"'{f.Name}' belum diinisialisasi."));
        var isO2m = f.Type == FieldType.One2Many;
        var inverse = isO2m ? co.ClrType.GetProperty(f.InverseName ?? "") ?? throw new OrmException($"Inverse '{f.InverseName}' tidak ada di {co.Name}.") : null;
        var inverseField = isO2m ? co.Fields.Values.FirstOrDefault(x => x.Property == inverse)?.Name : null;

        void RequireCoWrite()
        {
            if (!co.AllowGenericWrite) throw new OrmException($"{co.Name} tidak bisa diubah lewat API generik.", 403);
            if (co.WritePermission is not null && !tenant.HasPermission(co.WritePermission))
                throw new OrmException($"Tidak punya izin {co.WritePermission}.", 403);
        }
        object Find(Guid id) => list.Cast<object>().FirstOrDefault(c => IdOf(c) == id)
            ?? throw new OrmException($"{f.Name}: record {id} tidak ada di relasi ini.", 404);
        static Guid IdArg(JsonElement[] cmd) =>
            cmd.Length > 1 && cmd[1].ValueKind == JsonValueKind.String && Guid.TryParse(cmd[1].GetString(), out var g) ? g : throw new OrmException("Command butuh id (GUID).");
        static Dictionary<string, JsonElement> Vals(JsonElement[] cmd) =>
            cmd.Length > 2 && cmd[2].ValueKind == JsonValueKind.Object
                ? cmd[2].EnumerateObject().ToDictionary(p => p.Name, p => p.Value)
                : throw new OrmException("Command butuh values {…}.");
        void LinkOnly() { if (isO2m) throw new OrmException($"Command link/unlink hanya untuk many2many ('{f.Name}' adalah one2many)."); }

        var commands = raw.EnumerateArray().ToList();
        if (commands.Count > 200) throw new OrmException("Maksimal 200 command.");
        foreach (var c in commands)
        {
            if (c.ValueKind != JsonValueKind.Array || c.GetArrayLength() == 0 || c[0].ValueKind != JsonValueKind.Number)
                throw new OrmException($"Command tidak valid di '{f.Name}'.");
            var cmd = c.EnumerateArray().ToArray();
            switch (cmd[0].GetInt32())
            {
                case 0:
                {
                    RequireCoWrite();
                    var vals = Vals(cmd);
                    if (inverseField is not null) vals.Remove(inverseField);
                    var child = Activator.CreateInstance(co.ClrType)!;
                    co.CompanyField?.SetValue(child, tenant.CompanyId);
                    inverse?.SetValue(child, IdOf(record));
                    var changed = await ApplyValuesAsync(co, child, vals, ct);
                    await ValidateAsync(co, child, changed, isCreate: true, ct);
                    list.Add(child);
                    Audit(co, "CREATE", IdOf(child), $"via {f.Name}");
                    break;
                }
                case 1:
                {
                    RequireCoWrite();
                    var child = Find(IdArg(cmd));
                    var vals = Vals(cmd);
                    if (inverseField is not null && vals.ContainsKey(inverseField)) throw new OrmException($"'{inverseField}' tidak bisa diubah dari {f.Name}.");
                    var changed = await ApplyValuesAsync(co, child, vals, ct);
                    await ValidateAsync(co, child, changed, isCreate: false, ct);
                    break;
                }
                case 2:
                {
                    RequireCoWrite();
                    var child = Find(IdArg(cmd));
                    list.Remove(child);
                    db.Remove(child);
                    Audit(co, "UNLINK", IdOf(child), $"via {f.Name}");
                    break;
                }
                case 3:
                    LinkOnly();
                    list.Remove(Find(IdArg(cmd)));
                    break;
                case 4:
                {
                    LinkOnly();
                    var id = IdArg(cmd);
                    if (list.Cast<object>().Any(x => IdOf(x) == id)) break;
                    var target = (await ByIdsAsync(co, [id], ct, tracking: true)).FirstOrDefault()
                        ?? throw new OrmException($"{co.Name} {id} tidak ditemukan.", 404);
                    list.Add(target);
                    break;
                }
                case 5:
                    LinkOnly();
                    list.Clear();
                    break;
                case 6:
                {
                    LinkOnly();
                    if (cmd.Length < 3 || cmd[2].ValueKind != JsonValueKind.Array) throw new OrmException("Command 6 butuh [6, 0, [ids]].");
                    var ids = cmd[2].EnumerateArray().Select(e => Guid.TryParse(e.GetString(), out var g) ? g : throw new OrmException("id tidak valid.")).Distinct().ToList();
                    var targets = ids.Count == 0 ? [] : await ByIdsAsync(co, ids, ct, tracking: true);
                    if (targets.Count != ids.Count) throw new OrmException($"Sebagian {co.Name} tidak ditemukan.", 404);
                    list.Clear();
                    foreach (var t in targets) list.Add(t);
                    break;
                }
                default:
                    throw new OrmException($"Command {cmd[0]} tidak dikenal.");
            }
        }
    }

    // ------------------------------------------------------------------ archive / copy

    public Task<int> SetActiveAsync(ModelInfo m, List<Guid> ids, bool active, CancellationToken ct)
    {
        if (!m.Fields.ContainsKey("active")) throw new OrmException($"{m.Name} tidak punya field active.");
        return WriteAsync(m, ids, new Dictionary<string, JsonElement> { ["active"] = JsonSerializer.SerializeToElement(active) }, ct);
    }

    /// <summary>copy(default): duplicates stored fields; Copy=false required strings get a unique "-COPY" suffix; many2many links are kept.</summary>
    public async Task<Guid> CopyAsync(ModelInfo m, Guid id, Dictionary<string, JsonElement>? defaults, CancellationToken ct)
    {
        var src = (await ByIdsAsync(m, [id], ct, includeO2m: true)).FirstOrDefault() ?? throw new OrmException("Record tidak ditemukan.", 404);
        var vals = new Dictionary<string, JsonElement>();
        foreach (var f in m.Fields.Values)
        {
            if (f.Name is "id" or "company_id" || f.Readonly || !f.Stored || f.Property.SetMethod is not { IsPublic: true }) continue;
            var v = f.Property.GetValue(src);
            if (f.Type == FieldType.One2Many) continue; // Odoo: one2many copy=False by default
            if (f.Type == FieldType.Many2Many)
            {
                var ids = ((System.Collections.IEnumerable?)v)?.Cast<object>().Select(IdOf).ToList() ?? [];
                vals[f.Name] = JsonSerializer.SerializeToElement(new object[] { new object[] { 6, 0, ids } });
                continue;
            }
            if (!f.Copy)
            {
                if (f.Required && v is string s && s.Length > 0) vals[f.Name] = JsonSerializer.SerializeToElement(await UniqueCopyAsync(m, f, s, ct));
                continue;
            }
            if (v is null) continue;
            if (m.RecName == f.Property && v is string name) v = $"{name} (copy)";
            vals[f.Name] = v.GetType().IsEnum ? JsonSerializer.SerializeToElement(v.ToString()) : JsonSerializer.SerializeToElement(v);
        }
        foreach (var (k, v) in defaults ?? []) vals[k] = v;
        return await CreateAsync(m, vals, ct);
    }

    private async Task<string> UniqueCopyAsync(ModelInfo m, FieldInfo f, string original, CancellationToken ct)
    {
        for (var i = 1; i <= 50; i++)
        {
            var candidate = i == 1 ? $"{original}-COPY" : $"{original}-COPY{i}";
            object[] domain = m.Fields.ContainsKey("active")
                ? [new object[] { f.Name, "=", candidate }, new object[] { "active", "in", new[] { true, false } }]
                : [new object[] { f.Name, "=", candidate }];
            if (await CountAsync(m, JsonSerializer.SerializeToElement(domain), ct) == 0) return candidate;
        }
        throw new OrmException($"Tidak bisa membuat nilai unik untuk {f.Name}.");
    }

    // ------------------------------------------------------------------ create / write / unlink

    private async Task<HashSet<string>> ApplyValuesAsync(ModelInfo m, object record, Dictionary<string, JsonElement> values, CancellationToken ct)
    {
        if (values.Count == 0) throw new OrmException("values kosong.");
        if (values.Count > 100) throw new OrmException("Terlalu banyak field.");
        var changed = new HashSet<string>();
        foreach (var (name, raw) in values)
        {
            var f = m.Fields.GetValueOrDefault(name) ?? throw new OrmException($"Field '{name}' tidak ada di {m.Name}.");
            if (f.Name is "id" or "company_id" || f.Readonly || !f.Stored || f.Property.SetMethod is not { IsPublic: true })
                throw new OrmException($"Field '{name}' readonly.");
            if (f.Type is FieldType.One2Many or FieldType.Many2Many)
            {
                await ApplyX2ManyAsync(f, record, raw, ct);
                changed.Add(name);
                continue;
            }

            var value = DomainBuilder.ConvertValue(raw, f.Property.PropertyType, name);
            if (value is string str)
            {
                str = str.Trim();
                if (str.Length > 2000) throw new OrmException($"'{name}' terlalu panjang.");
                value = str;
            }
            if (f.Type == FieldType.Selection && f.Selection is { Count: > 0 } && value is not null
                && !f.Selection.Any(s => s.Key.Equals(value.ToString(), StringComparison.OrdinalIgnoreCase)))
                throw new OrmException($"Nilai '{value}' tidak valid untuk {name}. Pilihan: {string.Join(", ", f.Selection.Select(s => s.Key))}");
            if (f.Type == FieldType.Many2One && value is Guid target && target != Guid.Empty)
            {
                var co = registry.Get(f.Relation!) ?? throw new OrmException($"Model {f.Relation} tidak terdaftar.");
                if ((await ByIdsAsync(co, [target], ct)).Count == 0)
                    throw new OrmException($"{name}: record {co.Name} {target} tidak ditemukan di perusahaan ini.");
            }
            f.Property.SetValue(record, value);
            changed.Add(name);
        }
        return changed;
    }

    private async Task ValidateAsync(ModelInfo m, object record, IReadOnlySet<string> changed, bool isCreate, CancellationToken ct)
    {
        foreach (var h in _hooks[m.Name]) h.OnChange(record, changed);

        var errors = new List<string>();
        if (isCreate || changed.Count > 0)
            foreach (var f in m.Fields.Values.Where(f => f.Required && f.Stored))
            {
                var v = f.Property.GetValue(record);
                if (v is null || (v is string s && string.IsNullOrWhiteSpace(s)) || (v is Guid g && g == Guid.Empty))
                    errors.Add($"Field wajib '{f.String}' ({f.Name}) belum diisi.");
            }
        foreach (var h in _hooks[m.Name])
            errors.AddRange(await h.ConstrainsAsync(record, Scoped(m), ct));
        if (errors.Count > 0) throw new OrmException(string.Join(" ", errors));
    }

    private void Audit(ModelInfo m, string action, Guid id, string detail) =>
        db.AuditLogs.Add(new AuditLog
        {
            CompanyId = tenant.CompanyId,
            UserId = tenant.UserId,
            Action = $"ORM_{action}",
            EntityName = m.Name,
            EntityId = id.ToString(),
            Detail = detail.Length > 1000 ? detail[..1000] : detail
        });

    public async Task<Guid> CreateAsync(ModelInfo m, Dictionary<string, JsonElement> values, CancellationToken ct)
    {
        var record = Activator.CreateInstance(m.ClrType) ?? throw new OrmException($"{m.Name} tidak bisa dibuat generik.");
        m.CompanyField?.SetValue(record, tenant.CompanyId);
        try
        {
            var changed = await ApplyValuesAsync(m, record, values, ct);
            await ValidateAsync(m, record, changed, isCreate: true, ct);
            db.Add(record);
            var id = IdOf(record);
            Audit(m, "CREATE", id, $"fields: {string.Join(", ", changed)}");
            await db.SaveChangesAsync(ct);
            return id;
        }
        catch
        {
            db.ChangeTracker.Clear();
            throw;
        }
    }

    public async Task<int> WriteAsync(ModelInfo m, List<Guid> ids, Dictionary<string, JsonElement> values, CancellationToken ct)
    {
        if (ids is not { Count: > 0 }) throw new OrmException("ids kosong.");
        if (ids.Count > MaxLimit) throw new OrmException($"Maksimal {MaxLimit} record per write.");
        var records = await ByIdsAsync(m, ids.Distinct().ToList(), ct, includeO2m: values.Keys.Any(k => m.Fields.GetValueOrDefault(k)?.Type is FieldType.One2Many or FieldType.Many2Many), tracking: true);
        if (records.Count != ids.Distinct().Count()) throw new OrmException("Sebagian record tidak ditemukan.", 404);
        try
        {
            foreach (var r in records)
            {
                var changed = await ApplyValuesAsync(m, r, values, ct);
                await ValidateAsync(m, r, changed, isCreate: false, ct);
                Audit(m, "WRITE", IdOf(r), $"fields: {string.Join(", ", changed)}");
            }
            await db.SaveChangesAsync(ct);
        }
        catch
        {
            // all-or-nothing (like an Odoo transaction rollback): drop every pending change, incl. x2many children
            db.ChangeTracker.Clear();
            throw;
        }
        return records.Count;
    }

    public async Task<int> UnlinkAsync(ModelInfo m, List<Guid> ids, CancellationToken ct)
    {
        if (ids is not { Count: > 0 }) throw new OrmException("ids kosong.");
        if (ids.Count > MaxLimit) throw new OrmException($"Maksimal {MaxLimit} record per unlink.");
        var records = await ByIdsAsync(m, ids.Distinct().ToList(), ct, tracking: true);
        if (records.Count != ids.Distinct().Count()) throw new OrmException("Sebagian record tidak ditemukan.", 404);

        // ondelete="restrict": block when another model still points here
        foreach (var other in registry.Models)
            foreach (var f in other.Fields.Values.Where(f => f.Type == FieldType.Many2One && f.Stored
                         && string.Equals(f.Relation, m.Name, StringComparison.OrdinalIgnoreCase)))
            {
                var onDelete = f.Property.GetCustomAttribute<Many2OneAttribute>()?.OnDelete ?? "restrict";
                if (onDelete != "restrict") continue;
                var domain = JsonSerializer.SerializeToElement(new object[] { new object[] { f.Name, "in", ids } });
                var count = await CountAsync(other, domain, ct);
                if (count > 0)
                    throw new OrmException($"Tidak bisa dihapus: masih dipakai oleh {count} {other.Description} ({other.Name}.{f.Name}). Arsipkan saja.", 409);
            }

        foreach (var r in records)
            foreach (var h in _hooks[m.Name])
                if (await h.BeforeUnlinkAsync(r, ct) is { } err) throw new OrmException(err, 409);

        try
        {
            foreach (var r in records)
            {
                Audit(m, "UNLINK", IdOf(r), m.DisplayName(r));
                db.Remove(r);
            }
            await db.SaveChangesAsync(ct);
        }
        catch
        {
            db.ChangeTracker.Clear();
            throw;
        }
        return records.Count;
    }
}
