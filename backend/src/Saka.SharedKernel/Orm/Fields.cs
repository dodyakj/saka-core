namespace Saka.SharedKernel.Orm;

/*
 * SAKA ORM — model & field declarations for C#.
 *
 *   [SakaModel("sale.order", "Sales Order", RecName = nameof(OrderNumber), ReadPermission = "sales.order.read")]
 *   public class SalesOrder
 *   {
 *       [Char("Order Reference", Required = true, Readonly = true)] public string OrderNumber { get; set; }
 *       [Many2One("res.partner", "Customer", Required = true)]      public Guid PartnerId { get; set; }
 *       [Selection("Status", "DRAFT:Quotation", "CONFIRMED:Sales Order")] public string Status { get; set; }
 *       [Monetary("Total")]                                          public decimal GrandTotal { get; set; }
 *       [One2Many("sale.order.line", "SalesOrderId", "Order Lines")] public List<SalesOrderLine> Lines { get; set; }
 *   }
 *
 * Field types → C#:
 *   Char          → [Char]        string
 *   Text          → [Text]        string
 *   Integer       → [Integer]     int / long
 *   Float         → [Float]       decimal / double
 *   Monetary      → [Monetary]    decimal
 *   Boolean       → [Boolean]     bool
 *   Date          → [Date]        DateOnly
 *   Datetime      → [Datetime]    DateTimeOffset / DateTime
 *   Selection     → [Selection]   string
 *   Many2one      → [Many2One]    Guid / Guid?  (FK column)
 *   One2many      → [One2Many]    List<T>       (inverse FK on comodel)
 *   Many2many     → [Many2Many]   List<Guid>    (relation table)
 *   Binary        → [Binary]      attachment-backed
 * Properties without an attribute are inferred from their CLR type.
 */

/// <summary>Marks an entity as a SAKA model (technical name).</summary>
[AttributeUsage(AttributeTargets.Class, Inherited = false)]
public sealed class SakaModelAttribute(string name, string description) : Attribute
{
    public string Name { get; } = name;
    public string Description { get; } = description;
    /// <summary>Property used as display_name (display name).</summary>
    public string? RecName { get; init; }
    /// <summary>Extra property shown before the rec name, e.g. code → "[C001] Name".</summary>
    public string? CodeField { get; init; }
    /// <summary>Default ordering, e.g. "OrderDate desc" .</summary>
    public string? Order { get; init; }
    public string? ReadPermission { get; init; }
    public string? WritePermission { get; init; }
    /// <summary>
    /// Allow generic create/write/unlink through /api/orm. Keep false for models whose business
    /// logic (numbering, state machine, accounting) lives in dedicated endpoints.
    /// </summary>
    public bool AllowGenericWrite { get; init; }
}

public enum FieldType
{
    Char, Text, Integer, Float, Monetary, Boolean, Date, Datetime, Selection, Many2One, One2Many, Many2Many, Binary
}

[AttributeUsage(AttributeTargets.Property, Inherited = true)]
public abstract class FieldAttribute(FieldType type, string? label) : Attribute
{
    public FieldType Type { get; } = type;
    public string? String { get; } = label;
    public bool Required { get; init; }
    public bool Readonly { get; init; }
    public string? Help { get; init; }
    /// <summary>Hidden from fields_get (technical field).</summary>
    public bool Technical { get; init; }
    /// <summary>Technical field name override (default: snake_case of the property), e.g. "category_ids".</summary>
    public string? Name { get; init; }
    /// <summary>Copied by copy() (<c>copy=</c>). Required strings with Copy=false get a "-COPY" suffix.</summary>
    public bool Copy { get; init; } = true;
    /// <summary>
    /// <c>tracking=True</c>: every change of this field is logged in the record's chatter
    /// ("Status: Quotation → Sales Order") by the tracking interceptor, whatever API made the change.
    /// </summary>
    public bool Tracking { get; init; }
}

public sealed class CharAttribute(string? label = null) : FieldAttribute(FieldType.Char, label) { public int Size { get; init; } }
public sealed class TextAttribute(string? label = null) : FieldAttribute(FieldType.Text, label);
public sealed class IntegerAttribute(string? label = null) : FieldAttribute(FieldType.Integer, label);
public sealed class FloatAttribute(string? label = null) : FieldAttribute(FieldType.Float, label) { public int Digits { get; init; } = 2; }
public sealed class MonetaryAttribute(string? label = null) : FieldAttribute(FieldType.Monetary, label) { public string CurrencyField { get; init; } = "IDR"; }
public sealed class BooleanAttribute(string? label = null) : FieldAttribute(FieldType.Boolean, label);
public sealed class DateAttribute(string? label = null) : FieldAttribute(FieldType.Date, label);
public sealed class DatetimeAttribute(string? label = null) : FieldAttribute(FieldType.Datetime, label);
public sealed class BinaryAttribute(string? label = null) : FieldAttribute(FieldType.Binary, label);

/// <summary>Selection: values as "KEY:Label" pairs.</summary>
public sealed class SelectionAttribute(string? label, params string[] options) : FieldAttribute(FieldType.Selection, label)
{
    public IReadOnlyList<(string Key, string Label)> Options { get; } =
        options.Select(o => o.Split(':', 2)).Select(p => (p[0], p.Length > 1 ? p[1] : p[0])).ToList();
}

/// <summary>Many2one: Guid FK to <paramref name="comodel"/>.</summary>
public sealed class Many2OneAttribute(string comodel, string? label = null) : FieldAttribute(FieldType.Many2One, label)
{
    public string Comodel { get; } = comodel;
    /// <summary>"restrict" | "cascade" | "set null" (ondelete).</summary>
    public string OnDelete { get; init; } = "restrict";
}

/// <summary>One2many: collection whose items point back with <paramref name="inverseName"/>.</summary>
public sealed class One2ManyAttribute(string comodel, string inverseName, string? label = null) : FieldAttribute(FieldType.One2Many, label)
{
    public string Comodel { get; } = comodel;
    public string InverseName { get; } = inverseName;
}

/// <summary>Many2many through relation table (<c>Relation</c>, <c>Column1</c>, <c>Column2</c>).</summary>
public sealed class Many2ManyAttribute(string comodel, string? label = null) : FieldAttribute(FieldType.Many2Many, label)
{
    public string Comodel { get; } = comodel;
    public string? Relation { get; init; }
    public string? Column1 { get; init; }
    public string? Column2 { get; init; }
}
