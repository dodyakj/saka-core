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

| Odoo RPC                | SAKA endpoint                                  | Result |
|-------------------------|------------------------------------------------|--------|
| `ir.model` list         | `GET /api/orm/models`                          | model, name, field count, rec_name |
| `fields_get()`          | `GET /api/orm/{model}/fields_get`              | `{ field: { type, string, required, readonly, relation, relation_field, selection } }` |
| `name_search(name)`     | `GET /api/orm/{model}/name_search?name=&limit=`| `[{ id, display_name }]` (ilike on rec name + code) |
| `name_get(ids)`         | `GET /api/orm/{model}/name_get?ids=a,b`        | `[{ id, display_name }]` |
| `read([id])`            | `GET /api/orm/{model}/{id}`                    | values; many2one = `[id, display_name]`, one2many = `[ids]` |

Rules:
- Every query is filtered on `CompanyId` = the user's company (multi-company record rule).
- `ReadPermission` is enforced. A model without one (e.g. `res.users`) only allows
  `name_get` / `name_search`, never `read`.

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

- `search_read` with domain (`[('state','=','sale')]`), `read_group`, `create` / `write` / `unlink`
- `@api.depends` computed fields, `@api.onchange`, `@api.constrains` as C# hooks
- Many2many relation tables + EF mapping generator
- Generic form/list views rendered from `fields_get` (no-code / SAKA Studio)
- Field-level access (groups) and record rules beyond company
