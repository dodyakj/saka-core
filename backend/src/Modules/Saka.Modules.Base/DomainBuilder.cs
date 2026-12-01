using System.Globalization;
using System.Linq.Expressions;
using System.Reflection;
using System.Text.Json;
using Saka.SharedKernel.Orm;

namespace Saka.Modules.Base;

public sealed class OrmException(string message, int status = 400) : Exception(message)
{
    public int Status { get; } = status;
}

/// <summary>
/// Odoo domain → EF Core expression tree.
/// Grammar: [ term, ... ] with prefix operators "&amp;", "|", "!" (Polish notation, implicit AND).
/// Leaf: [ "field" | "m2o_field.sub_field", operator, value ].
/// Operators: = != &gt; &gt;= &lt; &lt;= in "not in" like "not like" ilike "not ilike" "=like" "=ilike".
/// </summary>
public sealed class DomainBuilder(ModelRegistry registry, Func<ModelInfo, IQueryable> scopedQuery)
{
    private const int MaxTerms = 64;
    private const int MaxDepth = 3;

    private static readonly MethodInfo ToLower = typeof(string).GetMethod(nameof(string.ToLower), Type.EmptyTypes)!;
    private static readonly MethodInfo StrContains = typeof(string).GetMethod(nameof(string.Contains), [typeof(string)])!;
    private static readonly MethodInfo StrCompare = typeof(string).GetMethod(nameof(string.Compare), [typeof(string), typeof(string)])!;

    /// <summary>True when any leaf in the domain targets <paramref name="field"/> (used for the implicit active filter).</summary>
    public static bool Mentions(JsonElement? domain, string field)
    {
        if (domain is not { ValueKind: JsonValueKind.Array } d) return false;
        foreach (var t in d.EnumerateArray())
            if (t.ValueKind == JsonValueKind.Array && t.GetArrayLength() > 0 && t[0].ValueKind == JsonValueKind.String
                && (t[0].GetString() == field || t[0].GetString()!.StartsWith(field + ".")))
                return true;
        return false;
    }

    public Expression<Func<T, bool>>? Build<T>(ModelInfo model, JsonElement? domain)
    {
        var x = Expression.Parameter(typeof(T), "x");
        var body = BuildBody(model, x, domain, 0);
        return body is null ? null : Expression.Lambda<Func<T, bool>>(body, x);
    }

    private Expression? BuildBody(ModelInfo model, ParameterExpression x, JsonElement? domain, int depth)
    {
        if (domain is null || domain.Value.ValueKind is JsonValueKind.Null or JsonValueKind.Undefined) return null;
        if (domain.Value.ValueKind != JsonValueKind.Array) throw new OrmException("Domain harus berupa array.");
        var terms = domain.Value.EnumerateArray().ToList();
        if (terms.Count > MaxTerms) throw new OrmException($"Domain maksimal {MaxTerms} term.");

        var stack = new Stack<Expression>();
        for (var i = terms.Count - 1; i >= 0; i--)
        {
            var t = terms[i];
            if (t.ValueKind == JsonValueKind.String)
            {
                var op = t.GetString();
                switch (op)
                {
                    case "&" or "|":
                        if (stack.Count < 2) throw new OrmException($"Operator '{op}' butuh 2 operand.");
                        var a = stack.Pop();
                        var b = stack.Pop();
                        stack.Push(op == "&" ? Expression.AndAlso(a, b) : Expression.OrElse(a, b));
                        break;
                    case "!":
                        if (stack.Count < 1) throw new OrmException("Operator '!' butuh 1 operand.");
                        stack.Push(Expression.Not(stack.Pop()));
                        break;
                    default:
                        throw new OrmException($"Operator domain tidak dikenal: {op}");
                }
            }
            else if (t.ValueKind == JsonValueKind.Array)
            {
                stack.Push(Leaf(model, x, t, depth));
            }
            else throw new OrmException("Term domain harus [field, op, value] atau '&', '|', '!'.");
        }
        if (stack.Count == 0) return null;
        var result = stack.Pop();
        while (stack.Count > 0) result = Expression.AndAlso(result, stack.Pop());
        return result;
    }

    private Expression Leaf(ModelInfo model, ParameterExpression x, JsonElement leaf, int depth)
    {
        var parts = leaf.EnumerateArray().ToList();
        if (parts.Count != 3 || parts[0].ValueKind != JsonValueKind.String || parts[1].ValueKind != JsonValueKind.String)
            throw new OrmException("Leaf domain harus [\"field\", \"operator\", value].");
        var path = parts[0].GetString()!;
        var op = parts[1].GetString()!.ToLowerInvariant();
        var value = parts[2];

        var dot = path.IndexOf('.');
        var fieldName = dot < 0 ? path : path[..dot];
        var field = model.Fields.GetValueOrDefault(fieldName) ?? throw new OrmException($"Field '{fieldName}' tidak ada di {model.Name}.");
        if (!field.Stored) throw new OrmException($"Field '{fieldName}' bukan stored field (tidak bisa dicari).");

        // one2many / many2many: x.coll.Any(y => <sub-domain>)
        if (field.Type is FieldType.One2Many or FieldType.Many2Many)
        {
            if (field.Relation is null || registry.Get(field.Relation) is not { } coX) throw new OrmException($"Model {field.Relation} tidak terdaftar.");
            if (depth >= MaxDepth) throw new OrmException("Path domain terlalu dalam.");
            var coll = Expression.Property(x, field.Property);
            var yx = Expression.Parameter(coX.ClrType, "y");
            var anyAll = (Expression)Expression.Call(typeof(Enumerable), nameof(Enumerable.Any), [coX.ClrType], coll);
            if (dot < 0 && value.ValueKind is JsonValueKind.False or JsonValueKind.Null && op is "=" or "!=")
                return op == "=" ? Expression.Not(anyAll) : anyAll;
            object[] sub = dot >= 0
                ? [new object[] { path[(dot + 1)..], op, value }]
                : op switch
                {
                    "in" or "=" => [new object[] { "id", "in", value.ValueKind == JsonValueKind.Array ? value : JsonSerializer.SerializeToElement(new[] { value }) }],
                    "not in" or "!=" => [new object[] { "id", "in", value.ValueKind == JsonValueKind.Array ? value : JsonSerializer.SerializeToElement(new[] { value }) }],
                    _ => throw new OrmException($"Operator '{op}' untuk {field.Type} pakai path (mis. '{fieldName}.name') atau in / not in.")
                };
            var subBodyX = BuildBody(coX, yx, JsonSerializer.SerializeToElement(sub), depth + 1)!;
            var any = Expression.Call(typeof(Enumerable), nameof(Enumerable.Any), [coX.ClrType], coll, Expression.Lambda(subBodyX, yx));
            return dot < 0 && op is "not in" or "!=" ? Expression.Not(any) : any;
        }

        // dotted path on many2one → subquery on comodel: x.partner_id IN (SELECT id FROM res_partner WHERE ...)
        if (dot >= 0)
        {
            if (field.Type != FieldType.Many2One || field.Relation is null)
                throw new OrmException($"'{fieldName}' bukan many2one, tidak bisa memakai path '{path}'.");
            if (depth >= MaxDepth) throw new OrmException("Path domain terlalu dalam.");
            var co = registry.Get(field.Relation) ?? throw new OrmException($"Model {field.Relation} tidak terdaftar.");
            var subLeaf = JsonSerializer.SerializeToElement(new object[] { new object[] { path[(dot + 1)..], op, value } });
            var y = Expression.Parameter(co.ClrType, "y");
            var subBody = BuildBody(co, y, subLeaf, depth + 1)!;
            return SubqueryContains(co, y, subBody, Expression.Property(x, field.Property));
        }

        var prop = Expression.Property(x, field.Property);
        var pt = field.Property.PropertyType;
        var under = Nullable.GetUnderlyingType(pt) ?? pt;

        switch (op)
        {
            case "=" or "!=":
            {
                var c = Constant(value, pt, fieldName);
                Expression eq = Expression.Equal(prop, c);
                return op == "=" ? eq : Expression.NotEqual(prop, c);
            }
            case ">" or ">=" or "<" or "<=":
            {
                if (under == typeof(string))
                {
                    var cmp = Expression.Call(StrCompare, prop, Constant(value, pt, fieldName));
                    var zero = Expression.Constant(0);
                    return op switch { ">" => Expression.GreaterThan(cmp, zero), ">=" => Expression.GreaterThanOrEqual(cmp, zero), "<" => Expression.LessThan(cmp, zero), _ => Expression.LessThanOrEqual(cmp, zero) };
                }
                if (under == typeof(bool) || under == typeof(Guid)) throw new OrmException($"Operator {op} tidak berlaku untuk '{fieldName}'.");
                var c = Constant(value, pt, fieldName);
                return op switch { ">" => Expression.GreaterThan(prop, c), ">=" => Expression.GreaterThanOrEqual(prop, c), "<" => Expression.LessThan(prop, c), _ => Expression.LessThanOrEqual(prop, c) };
            }
            case "in" or "not in":
            {
                if (value.ValueKind != JsonValueKind.Array) throw new OrmException($"Nilai untuk '{op}' harus array.");
                var listType = typeof(List<>).MakeGenericType(pt);
                var list = (System.Collections.IList)Activator.CreateInstance(listType)!;
                foreach (var v in value.EnumerateArray().Take(1000)) list.Add(ConvertValue(v, pt, fieldName));
                var contains = Expression.Call(Expression.Constant(list), listType.GetMethod("Contains")!, prop);
                return op == "in" ? contains : Expression.Not(contains);
            }
            case "like" or "not like" or "ilike" or "not ilike" or "=like" or "=ilike":
            {
                if (under != typeof(string)) throw new OrmException($"Operator {op} hanya untuk field teks.");
                if (value.ValueKind != JsonValueKind.String) throw new OrmException($"Nilai {op} harus string.");
                var text = value.GetString()!;
                var insensitive = op.Contains("ilike");
                Expression target = insensitive ? Expression.Call(prop, ToLower) : prop;
                var needle = insensitive ? text.ToLowerInvariant() : text;
                Expression test;
                if (op.StartsWith('='))
                    test = Expression.Equal(target, Expression.Constant(needle)); // exact (=like without wildcards)
                else
                    test = Expression.Call(target, StrContains, Expression.Constant(needle));
                var notNull = Expression.NotEqual(prop, Expression.Constant(null, typeof(string)));
                test = Expression.AndAlso(notNull, test);
                return op.StartsWith("not") ? Expression.Not(test) : test;
            }
            default:
                throw new OrmException($"Operator '{op}' tidak didukung.");
        }
    }

    private Expression SubqueryContains(ModelInfo co, ParameterExpression y, Expression subBody, Expression fk)
    {
        var src = scopedQuery(co); // IQueryable<TCo>, already company-scoped
        var whereLambda = Expression.Lambda(subBody, y);
        var where = Expression.Call(typeof(Queryable), nameof(Queryable.Where), [co.ClrType], src.Expression, Expression.Quote(whereLambda));
        var idType = fk.Type; // Guid or Guid?
        var idSel = Expression.Lambda(Expression.Convert(Expression.Property(y, "Id"), idType), y);
        var select = Expression.Call(typeof(Queryable), nameof(Queryable.Select), [co.ClrType, idType], where, Expression.Quote(idSel));
        return Expression.Call(typeof(Queryable), nameof(Queryable.Contains), [idType], select, fk);
    }

    private static ConstantExpression Constant(JsonElement v, Type t, string field) => Expression.Constant(ConvertValue(v, t, field), t);

    /// <summary>JSON value → CLR value of the field type (false/null → null or default, like Odoo).</summary>
    public static object? ConvertValue(JsonElement v, Type t, string field)
    {
        var under = Nullable.GetUnderlyingType(t);
        var target = under ?? t;
        if (v.ValueKind is JsonValueKind.Null || (v.ValueKind == JsonValueKind.False && target != typeof(bool)))
        {
            if (under is not null || !t.IsValueType) return null;
            if (target == typeof(Guid)) return Guid.Empty;
            throw new OrmException($"'{field}' tidak boleh kosong.");
        }
        try
        {
            if (target == typeof(string)) return v.ValueKind == JsonValueKind.String ? v.GetString() : v.GetRawText();
            if (target == typeof(Guid)) return Guid.Parse(v.GetString()!);
            if (target == typeof(bool)) return v.GetBoolean();
            if (target == typeof(int)) return v.ValueKind == JsonValueKind.String ? int.Parse(v.GetString()!, CultureInfo.InvariantCulture) : v.GetInt32();
            if (target == typeof(long)) return v.ValueKind == JsonValueKind.String ? long.Parse(v.GetString()!, CultureInfo.InvariantCulture) : v.GetInt64();
            if (target == typeof(decimal)) return v.ValueKind == JsonValueKind.String ? decimal.Parse(v.GetString()!, CultureInfo.InvariantCulture) : v.GetDecimal();
            if (target == typeof(double)) return v.ValueKind == JsonValueKind.String ? double.Parse(v.GetString()!, CultureInfo.InvariantCulture) : v.GetDouble();
            if (target == typeof(DateOnly)) return DateOnly.Parse(v.GetString()!, CultureInfo.InvariantCulture);
            if (target == typeof(DateTimeOffset)) return DateTimeOffset.Parse(v.GetString()!, CultureInfo.InvariantCulture);
            if (target == typeof(DateTime)) return DateTime.Parse(v.GetString()!, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind);
            if (target.IsEnum) return Enum.Parse(target, v.GetString()!, ignoreCase: true);
        }
        catch (Exception ex) when (ex is FormatException or InvalidOperationException or ArgumentException or OverflowException)
        {
            throw new OrmException($"Nilai tidak valid untuk '{field}': {v.GetRawText()}");
        }
        throw new OrmException($"Tipe field '{field}' ({target.Name}) belum didukung.");
    }
}
