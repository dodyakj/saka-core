using System.Reflection;
using System.Text;

namespace Saka.SharedKernel.Orm;

public sealed record FieldInfo(
    string Name,
    PropertyInfo Property,
    FieldType Type,
    string String,
    bool Required,
    bool Readonly,
    string? Help,
    string? Relation,
    string? InverseName,
    IReadOnlyList<(string Key, string Label)>? Selection)
{
    /// <summary>Stored in DB (has a setter). Non-stored = computed getter: not searchable/sortable/writable.</summary>
    public bool Stored => Property.SetMethod is not null;
    public bool Copy => Property.GetCustomAttribute<FieldAttribute>()?.Copy ?? true;
    public bool Tracking => Property.GetCustomAttribute<FieldAttribute>()?.Tracking ?? false;
}

public sealed class ModelInfo
{
    public required string Name { get; init; }
    public required string Description { get; init; }
    public required Type ClrType { get; init; }
    public PropertyInfo? RecName { get; init; }
    public PropertyInfo? CodeField { get; init; }
    public PropertyInfo? CompanyField { get; init; }
    public string? Order { get; init; }
    public string? ReadPermission { get; init; }
    public string? WritePermission { get; init; }
    public bool AllowGenericWrite { get; init; }
    public required IReadOnlyDictionary<string, FieldInfo> Fields { get; init; }

    /// <summary>display_name: "[CODE] Name" or rec name.</summary>
    public string DisplayName(object record)
    {
        var name = RecName?.GetValue(record)?.ToString() ?? record.GetType().GetProperty("Id")?.GetValue(record)?.ToString() ?? "";
        var code = CodeField?.GetValue(record)?.ToString();
        return string.IsNullOrWhiteSpace(code) || code == name ? name : $"[{code}] {name}";
    }
}

/// <summary>Registry of all [SakaModel] classes (<c>env.registry</c>).</summary>
public sealed class ModelRegistry
{
    private readonly Dictionary<string, ModelInfo> _models = new(StringComparer.OrdinalIgnoreCase);

    public IReadOnlyCollection<ModelInfo> Models => _models.Values;

    public ModelInfo? Get(string name) => _models.GetValueOrDefault(name);

    /// <summary>Model of an entity CLR type (null when the type is not a [SakaModel]).</summary>
    public ModelInfo? ForType(Type clr) => _models.Values.FirstOrDefault(m => m.ClrType == clr);

    public ModelRegistry Scan(params Assembly[] assemblies)
    {
        foreach (var t in assemblies.SelectMany(SafeTypes))
        {
            var attr = t.GetCustomAttribute<SakaModelAttribute>();
            if (attr is null) continue;
            _models[attr.Name] = Build(t, attr);
        }
        return this;
    }

    private static IEnumerable<Type> SafeTypes(Assembly a)
    {
        try { return a.GetTypes(); }
        catch (ReflectionTypeLoadException ex) { return ex.Types.Where(t => t is not null)!; }
    }

    public static string SnakeCase(string pascal)
    {
        var sb = new StringBuilder();
        for (var i = 0; i < pascal.Length; i++)
        {
            var c = pascal[i];
            if (char.IsUpper(c) && i > 0 && (!char.IsUpper(pascal[i - 1]) || (i + 1 < pascal.Length && char.IsLower(pascal[i + 1]))))
                sb.Append('_');
            sb.Append(char.ToLowerInvariant(c));
        }
        return sb.ToString();
    }

    private static string Humanize(string pascal)
    {
        var s = pascal.EndsWith("Id") && pascal.Length > 2 ? pascal[..^2] : pascal;
        return string.Join(' ', SnakeCase(s).Split('_').Select(w => w.Length > 0 ? char.ToUpperInvariant(w[0]) + w[1..] : w));
    }

    private static readonly string[] SensitiveNames = ["Password", "Secret", "Hash", "Token", "ApiKey", "Permissions"];

    private static FieldType? Infer(Type t)
    {
        t = Nullable.GetUnderlyingType(t) ?? t;
        if (t == typeof(string)) return FieldType.Char;
        if (t == typeof(int) || t == typeof(long) || t == typeof(short)) return FieldType.Integer;
        if (t == typeof(decimal) || t == typeof(double) || t == typeof(float)) return FieldType.Float;
        if (t == typeof(bool)) return FieldType.Boolean;
        if (t == typeof(DateOnly)) return FieldType.Date;
        if (t == typeof(DateTime) || t == typeof(DateTimeOffset)) return FieldType.Datetime;
        if (t.IsEnum) return FieldType.Selection;
        return null; // Guid without [Many2One], collections without [One2Many] → technical
    }

    private static ModelInfo Build(Type t, SakaModelAttribute attr)
    {
        var fields = new Dictionary<string, FieldInfo>(StringComparer.OrdinalIgnoreCase);
        foreach (var p in t.GetProperties(BindingFlags.Public | BindingFlags.Instance))
        {
            var fa = p.GetCustomAttribute<FieldAttribute>();
            if (fa?.Technical == true) continue;
            // never expose credentials, even if someone forgets Technical = true
            if (SensitiveNames.Any(n => p.Name.Contains(n, StringComparison.OrdinalIgnoreCase))) continue;
            var type = fa?.Type ?? (p.Name == "Id" && p.PropertyType == typeof(Guid) ? FieldType.Char : Infer(p.PropertyType));
            if (type is null) continue;
            var name = fa?.Name ?? (p.Name == "Id" ? "id" : SnakeCase(p.Name));
            IReadOnlyList<(string, string)>? selection = fa is SelectionAttribute sa
                ? sa.Options
                : (Nullable.GetUnderlyingType(p.PropertyType) ?? p.PropertyType).IsEnum
                    ? Enum.GetNames(Nullable.GetUnderlyingType(p.PropertyType) ?? p.PropertyType).Select(n => (n, n)).ToList()
                    : null;
            fields[name] = new FieldInfo(
                name, p, type.Value,
                fa?.String ?? (p.Name == "Id" ? "ID" : Humanize(p.Name)),
                fa?.Required ?? false,
                fa?.Readonly ?? p.Name is "Id" or "CompanyId" || p.SetMethod is null || !p.SetMethod.IsPublic,
                fa?.Help,
                fa switch { Many2OneAttribute m => m.Comodel, One2ManyAttribute o => o.Comodel, Many2ManyAttribute mm => mm.Comodel, _ => null },
                (fa as One2ManyAttribute)?.InverseName,
                selection);
        }

        PropertyInfo? Prop(string? n) => n is null ? null : t.GetProperty(n);
        return new ModelInfo
        {
            Name = attr.Name,
            Description = attr.Description,
            ClrType = t,
            RecName = Prop(attr.RecName) ?? t.GetProperty("Name"),
            CodeField = Prop(attr.CodeField),
            CompanyField = t.GetProperty("CompanyId") is { PropertyType: var ct } cp && ct == typeof(Guid) ? cp : null,
            Order = attr.Order,
            ReadPermission = attr.ReadPermission,
            WritePermission = attr.WritePermission,
            AllowGenericWrite = attr.AllowGenericWrite,
            Fields = fields
        };
    }
}
