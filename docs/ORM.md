# SAKA ORM — Odoo-style models & fields in C#

SAKA declares models the way Odoo does, but as C# attributes on EF Core entities.
The registry (`Saka.SharedKernel.Orm.ModelRegistry`) reads them at startup and the
`saka.core.base` module (`Saka.Modules.Base`) exposes the generic Odoo base API.

## Declaring a model

```csharp
using Saka.SharedKernel.Orm;

[SakaModel("sale.order", "Sales Order",
    RecName = nameof(OrderNumber),            // _rec_name
    Order = "OrderDate desc",                 // _order
    ReadPermission = "sales.order.read",
    WritePermission = "sales.order.write")]
public sealed class SalesOrder
{
    public Guid Id { get; set; }
    public Guid CompanyId { get; set; }       // auto multi-company scoping

    [Char("Order Reference", Readonly = true)]
    public string OrderNumber { get; set; } = "";

    [Many2One("res.partner", "Customer", Required = true)]
    public Guid PartnerId { get; set; }

    [Selection("Status", "DRAFT:Quotation", "CONFIRMED:Sales Order", "CANCELLED:Cancelled")]
    public string Status { get; set; } = "DRAFT";

    [Monetary("Total", Readonly = true)]
    public decimal GrandTotal { get; set; }

    [One2Many("sale.order.line", nameof(SalesOrderLine.SalesOrderId), "Order Lines")]
    public List<SalesOrderLine> Lines { get; set; } = [];
}
```

## Field types

| Odoo (Python)      | SAKA (C#)            | CLR type                     | Notes |
|--------------------|----------------------|------------------------------|-------|
| `fields.Char`      | `[Char]`             | `string`                     | `Size` |
| `fields.Text`      | `[Text]`             | `string`                     | |
| `fields.Integer`   | `[Integer]`          | `int`, `long`                | |
| `fields.Float`     | `[Float]`            | `decimal`, `double`          | `Digits` |
| `fields.Monetary`  | `[Monetary]`         | `decimal`                    | `CurrencyField` |
| `fields.Boolean`   | `[Boolean]`          | `bool`                       | |
| `fields.Date`      | `[Date]`             | `DateOnly`                   | |
| `fields.Datetime`  | `[Datetime]`         | `DateTimeOffset`, `DateTime` | |
| `fields.Selection` | `[Selection]`        | `string` / enum              | `"KEY:Label"` pairs |
| `fields.Many2one`  | `[Many2One(comodel)]`| `Guid` / `Guid?`             | `OnDelete` = restrict / cascade / set null |
| `fields.One2many`  | `[One2Many(comodel, inverse)]` | `List<T>`          | inverse = FK property on the comodel |
| `fields.Many2many` | `[Many2Many(comodel)]` | `List<Guid>`               | `Relation`, `Column1`, `Column2` |
| `fields.Binary`    | `[Binary]`           | —                            | use Attachments (`ir.attachment`) |

All attributes accept `Required`, `Readonly`, `Help`, and `Technical` (hide from the API).
Properties without an attribute are inferred from their CLR type. A `Guid` without
`[Many2One]` stays technical. Properties named like Password, Secret, Hash, Token
or ApiKey are **never** exposed.

## Base API (`/api/orm`, JWT required)

| Odoo                     | SAKA endpoint                                   | Body / result |
|--------------------------|-------------------------------------------------|---------------|
| `ir.model`               | `GET /api/orm/models`                           | model, name, fields, rec_name, writable |
| `fields_get()`           | `GET /api/orm/{model}/fields_get`               | `{ field: { type, string, required, readonly, store, relation, relation_field, selection } }` |
| `name_search(name)`      | `GET /api/orm/{model}/name_search?name=&limit=` | `[{ id, display_name }]` |
| `name_get(ids)`          | `GET /api/orm/{model}/name_get?ids=a,b`         | `[{ id, display_name }]` |
| `read([id])`             | `GET /api/orm/{model}/{id}?fields=a,b`          | values (many2one = `[id, name]`, one2many = `[ids]`) |
| `search_read()`          | `POST /api/orm/{model}/search_read`             | `{ domain, fields, limit, offset, order }` → records |
| `search_count()`         | `POST /api/orm/{model}/search_count`            | `{ domain }` → number |
| `read_group()`           | `POST /api/orm/{model}/read_group`              | `{ domain, groupby: ["partner_id", "order_date:month"], fields: ["grand_total"] }` → `[{ groupby…, __count, sums }]` |
| `create(vals)`           | `POST /api/orm/{model}/create`                  | `{ values: {…} }` → `{ id }` |
| `write(vals)`            | `POST /api/orm/{model}/write`                   | `{ ids: […], values: {…} }` → `{ updated }` |
| `unlink()`               | `POST /api/orm/{model}/unlink`                  | `{ ids: […] }` → `{ deleted }` |

### Domain

Odoo Polish notation, with an implicit AND:

```json
["|", ["status", "=", "CONFIRMED"], ["partner_id.name", "ilike", "garuda"]]
[["order_date", ">=", "2026-01-01"], ["grand_total", ">", 50000000], "!", ["status", "in", ["CANCELLED"]]]
```

- Operators: `=` `!=` `>` `>=` `<` `<=` `in` `not in` `like` `not like` `ilike` `not ilike` `=like` `=ilike`.
  `like`/`ilike` = contains; `=like`/`=ilike` = exact match, with no `%` wildcards yet.
- Prefixes: `&` (AND), `|` (OR), `!` (NOT).
- Dotted many2one paths (`partner_id.name`, up to 3 levels) become company-scoped subqueries.
- `false` / `null` means empty (e.g. `["parent_id", "=", false]`).
- Max 64 terms. Non-stored (computed) fields cannot be searched or sorted.
- `order`: `"grand_total desc, order_number"`.
- `read_group` granularity for date fields: `:day` `:week` `:month` `:quarter` `:year`.

### Writes — safe by default

- Only models with `AllowGenericWrite = true` can go through create, write or unlink.
  Currently that is `res.partner`, `product.product`, `stock.warehouse` and `account.account`.
  Models with business logic (`sale.order`, `account.move`, journals) must use their module's endpoint, so
  numbering, state machines and accounting cannot be bypassed.
- These cannot be written: `id`, `company_id` (forced to the user's company), readonly fields,
  non-stored fields, and one2many/many2many (commands `(0,0,vals)` are not supported yet).
- Validation:
  - Required fields.
  - Selection values must be in their options.
  - A many2one must point to an existing record in the same company.
  - Model hooks.
- `unlink` follows `ondelete="restrict"`: a record still referenced by another model gets **409**.
- Writes are all-or-nothing. Every create, write and unlink is recorded in `AuditLogs` (`ORM_CREATE/WRITE/UNLINK`).

### Hooks (`@api.onchange` / `@api.constrains` / `@api.ondelete`)

```csharp
public sealed class PartnerHooks : ModelHooks<Partner>
{
    public override string Model => "res.partner";

    public override void OnChange(Partner p, IReadOnlySet<string> changed)          // onchange / stored compute
    {
        if (changed.Contains("code")) p.Code = p.Code.Trim().ToUpperInvariant();
    }

    public override async Task<IReadOnlyList<string>> ConstrainsAsync(               // constrains
        Partner p, IQueryable<Partner> others, CancellationToken ct) =>
        await others.AnyAsync(o => o.Id != p.Id && o.Code == p.Code, ct) ? ["Kode partner sudah dipakai."] : [];

    public override Task<string?> BeforeUnlinkAsync(Partner p, CancellationToken ct) // ondelete
        => Task.FromResult<string?>(null);
}
// services.AddSingleton<IModelHooks, PartnerHooks>();
```

Computed (non-stored) field: a plain getter, e.g. `public decimal Margin => SalesPrice - StandardCost;`.
It appears in `read` / `search_read` but is not searchable or writable.

### C# usage (inside a module)

```csharp
var m = orm.Model("res.partner");
var rows = await orm.SearchAsync(m, domain, limit: 80, offset: 0, order: "name", tracking: false, ct);
var data = await orm.FormatAsync(m, rows, ["name", "email"], ct);
```

Errors are returned as `{ "error": "…" }` with status 400 (invalid input), 403 (permission or model),
404 (unknown model or record) or 409 (constraint, restrict).

## Web client

- `openRecord(model, id)` (`frontend/src/openRecord.ts`) opens any record that has a form
  (`res.partner`, `sale.order`, `purchase.order`, `account.move`).
- `<Many2OneField model id label>` wraps a many2one input with Odoo's internal-link (→) button.
- `<Many2OneValue>` renders a read-only many2one as a link.
- `<ReferenceLink reference>` opens a Source Document such as `SO/…` or `PO/…` through `name_search`.

## Registered models

`res.company`, `res.branch`, `res.users`, `res.partner`, `product.product`, `stock.warehouse`,
`account.account`, `account.move`, `account.journal.entry`, `sale.order`, `sale.order.line`,
`purchase.order`, `purchase.order.line`, `stock.picking.out`, `stock.picking.in`.

## Next steps (roadmap)

- One2many/many2many write commands (`(0,0,vals)`, `(1,id,vals)`, `(2,id)`, `(6,0,ids)`)
- `active` field + archive/unarchive, `copy()` (duplicate)
- Many2many relation tables + EF mapping generator
- Generic form/list views rendered from `fields_get` (no-code / SAKA Studio)
- Field-level access (groups) and record rules beyond company
