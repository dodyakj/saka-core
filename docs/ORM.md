# SAKA ORM — Models & fields in C#

SAKA declares business models as C# attributes on EF Core entities.
The registry (`Saka.SharedKernel.Orm.ModelRegistry`) reads them at startup and the
`saka.core.base` module (`Saka.Modules.Base`) exposes a generic model API (search, read, group, create, write, delete).

## Declaring a model

```csharp
using Saka.SharedKernel.Orm;

[SakaModel("sale.order", "Sales Order",
    RecName = nameof(OrderNumber),            // field used as display name
    Order = "OrderDate desc",                 // default sort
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

| Field type         | SAKA (C#)            | CLR type                     | Notes |
|--------------------|----------------------|------------------------------|-------|
| Short text         | `[Char]`             | `string`                     | `Size` |
| Long text          | `[Text]`             | `string`                     | |
| Whole number       | `[Integer]`          | `int`, `long`                | |
| Decimal number     | `[Float]`            | `decimal`, `double`          | `Digits` |
| Amount (IDR)       | `[Monetary]`         | `decimal`                    | `CurrencyField` |
| Yes / No           | `[Boolean]`          | `bool`                       | |
| Date               | `[Date]`             | `DateOnly`                   | |
| Date & time        | `[Datetime]`         | `DateTimeOffset`, `DateTime` | |
| Choice list        | `[Selection]`        | `string` / enum              | `"KEY:Label"` pairs |
| Link to one record | `[Many2One(comodel)]`| `Guid` / `Guid?`             | `OnDelete` = restrict / cascade / set null |
| Child lines        | `[One2Many(comodel, inverse)]` | `List<T>`          | inverse = FK property on the comodel |
| Link to many records | `[Many2Many(comodel)]` | `List<Guid>`               | `Relation`, `Column1`, `Column2` |
| File               | `[Binary]`           | —                            | use Attachments (`ir.attachment`) |

All attributes accept `Required`, `Readonly`, `Help`, and `Technical` (hide from the API).
Properties without an attribute are inferred from their CLR type. A `Guid` without
`[Many2One]` stays technical. Properties named like Password, Secret, Hash, Token
or ApiKey are **never** exposed.

## Base API (`/api/orm`, JWT required)

| Operation                | SAKA endpoint                                   | Body / result |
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

Prefix (Polish) notation, with an implicit AND between terms:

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
- These cannot be written: `id`, `company_id` (forced to the user's company), readonly fields and
  non-stored fields.
- Validation:
  - Required fields.
  - Selection values must be in their options.
  - A many2one must point to an existing record in the same company.
  - Model hooks.
- `unlink` follows `ondelete="restrict"`: a record still referenced by another model gets **409**.
- Writes are all-or-nothing. Every create, write and unlink is recorded in `AuditLogs` (`ORM_CREATE/WRITE/UNLINK`).

### One2many / many2many commands

Commands for relational fields:

| Command        | Meaning                                    | o2m | m2m |
|----------------|--------------------------------------------|-----|-----|
| `[0, 0, vals]` | create a new record and link it            | ✓   | ✓   |
| `[1, id, vals]`| update a linked record                     | ✓   | ✓   |
| `[2, id]`      | delete the record                          | ✓   | ✓   |
| `[3, id]`      | unlink (the record is kept)                |     | ✓   |
| `[4, id]`      | link an existing record                    |     | ✓   |
| `[5]`          | unlink all                                 |     | ✓   |
| `[6, 0, ids]`  | replace the whole set                      |     | ✓   |

```json
{ "values": {
    "name": "PT Relasi",
    "bank_ids":     [[0, 0, {"bank_name": "BCA", "account_number": "123"}]],
    "category_ids": [[6, 0, ["<tag-id>", "<tag-id>"]]] } }
```

- Children follow the same validation and permissions as the comodel (`AllowGenericWrite` + `WritePermission`).
- For one2many, the inverse field (e.g. `partner_id`) is set automatically.
- Domains also work on x2many fields:
  - `["category_ids", "in", [ids]]`
  - `["bank_ids.bank_name", "ilike", "bca"]`
  - `["bank_ids", "=", false]` (no lines).

### Archive & duplicate

- **active:** models with an `active` field are filtered to `active = true` automatically, unless the
  domain mentions `active`. For example, `["active", "in", [true, false]]` shows archived records too.
- **Archive endpoints:** `POST /{model}/action_archive` and `/{model}/action_unarchive` take `{ "ids": [...] }`.
- **copy():** `POST /{model}/copy` takes `{ "id": "...", "default": {...} }`.
  - Stored fields are duplicated and the rec name gets " (copy)".
  - Fields marked `Copy = false` that are required (code, SKU) get a unique suffix `-COPY`, `-COPY2`, …
  - One2many lines are not copied; many2many links are kept.

### Schema upgrade (`Saka.Core.Infrastructure/Persistence/SchemaUpgrader.cs`)

The database is created with `EnsureCreated`. On every startup, `SchemaUpgrader` compares the EF model with the
database and **only adds** what is missing (new tables with their indexes/FKs, new columns), much like
a module upgrade for new fields.
- A new NOT NULL column gets its default from the entity initializer, e.g. `Active = true`.
- Nothing is ever dropped or altered.
- It works on SQLite and PostgreSQL, because the SQL comes from EF's own generator.

### Hooks (OnChange / Constrains / BeforeUnlink)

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

- **Settings → Technical → Models** (only with `?debug=1`) lists every model.
  - Each model has a **Records** tab and a **Fields** tab.
  - Records use a generic list (list/kanban/pivot/graph view engine, filters and group-by from `fields_get`).
  - A generic form shows a widget per field type:
    - char/text, number/monetary, boolean, date, selection
    - many2one: remote `name_search` plus a → link
    - many2many: tags
    - one2many: table with "Add a line"
  - Actions: Save, Discard, Duplicate, Archive, Delete.

- `openRecord(model, id)` (`frontend/src/openRecord.ts`) opens any record that has a form
  (`res.partner`, `sale.order`, `purchase.order`, `account.move`).
- `<Many2OneField model id label>` wraps a many2one input with an internal-link (→) button.
- `<Many2OneValue>` renders a read-only many2one as a link.
- `<ReferenceLink reference>` opens a Source Document such as `SO/…` or `PO/…` through `name_search`.

## Registered models

`res.company`, `res.branch`, `res.users`, `res.partner`, `product.product`, `stock.warehouse`,
`account.account`, `account.move`, `account.journal.entry`, `sale.order`, `sale.order.line`,
`purchase.order`, `purchase.order.line`, `stock.picking.out`, `stock.picking.in`,
`res.partner.category` (contact tags, many2many `category_ids`), `res.partner.bank` (one2many `bank_ids`).

## Next steps (roadmap)

- Field-level groups, record rules beyond company
- Studio: add custom fields to a model from the web client (needs the schema upgrader + dynamic properties)
- Generic form/list views rendered from `fields_get` (no-code / SAKA Studio)
- Field-level access (groups) and record rules beyond company

## Menus (`ir.ui.menu`)

Menus are database records: `name`, `parent_id`, `sequence`, `action`, `module_id`, `xml_id`,
`edition` (CE/EE), `permission`, `debug_only` and `active`, plus the one2many `child_ids` (Submenus).

- **Declaration**
  - Core modules: `MenuCatalog.Defaults` (`Saka.Core.Infrastructure/Persistence/MenuCatalog.cs`), organised as: base Settings & Technical, Community apps, Prime apps.
    It covers base CE (Settings → General Settings, Users & Companies, Translations, **Technical** with Discuss, Activities,
    Email, Phone/SMS, Actions, IAP, User Interface, Database Structure, Automation, Reporting, Sequences & Identifiers,
    Parameters, Security, Privacy, Resource, Calendar), the CE apps (Sales, Purchase, Inventory, Invoicing, Contacts,
    AI, Apps) and the EE apps (Accounting, Manufacturing, Consolidation, Studio, Insight, Coretax, Helpdesk).
  - Add-ons: the `menus` array in `saka-addon.json`:
    ```json
    "menus": [{ "xmlId": "storage_minio.menu_settings", "parent": "base.menu_general_settings",
                "name": "Object Storage (MinIO / S3)", "sequence": 3, "action": "settings:storage",
                "permission": "apps.manage", "debugOnly": false }]
    ```
- **Sync (noupdate=1):** missing XML ids are inserted on each `/api/menus` call. Existing records are never overwritten,
  so renaming, re-sequencing or deactivating a menu in **Technical → User Interface → Menu Items** is kept.
- **Visibility** (`GET /api/menus`): the menu is active, its module/add-on is installed for the company, the user has
  `permission`, and its parent is visible. `debug_only` menus show only with `?debug=1` (Technical Features).
- **Actions** (interpreted by `frontend/src/menuActions.ts`):

| Action                        | Opens |
|-------------------------------|-------|
| `app:<id>`                    | an app (`app:sales`, `app:crm`, …) |
| `sales:<tab>`, `invoicing:<tab>`, `accounting:<tab>` | a tab inside the app |
| `settings:<tab>`              | a Settings tab (`ai`, `storage`, `groups`, `superadmin`, `general`, `security`, `technical`) |
| `technical:models`            | Technical → Models |
| `technical:model:<model>`     | the generic list/form of a model (inside the current app, e.g. Contacts → Contact Tags) |
| `technical:page:<key>`        | a page that is not implemented yet (placeholder describing the planned feature) |
| `dbmanager`                   | `/web/database/manager` |

- **Other technical models:** `ir.config_parameter` (System Parameters) and `saka.audit.log` (Audit Logs, read-only).

## Scheduled actions (`ir.cron`)

- **Model:** `ir.cron` (per company) with `job_code`, `arguments`, `interval_number` + `interval_type`
  (minutes/hours/days/weeks/months), `next_call`, `last_call`, `last_status`, `last_message`, `number_call`
  (−1 = unlimited), `priority` and `active`.
- **Jobs:** a fixed list implemented in code (`ICronJob`); there is no arbitrary code execution.
  The defaults are `system.heartbeat`, `stock.low_stock`, `invoices.overdue` and `audit.cleanup` (the last is inactive by default).
- **Runner:** `CronRunner` (a hosted service) ticks every 30 s and runs due actions in priority order.
  - Missed slots are not replayed; the next call keeps the original rhythm.
  - Every run records its status, its result and an audit entry.
- **API:**
  - `GET /api/cron/jobs` lists the available jobs.
  - `POST /api/cron/{id}/run` runs an action now without moving the schedule.
  - Both need `apps.manage`.
- **Adding a job:** implement `ICronJob`, register it with `services.AddSingleton<ICronJob, MyJob>()`,
  and add its code to the `[Selection]` of `ScheduledAction.JobCode`.

## Email templates (`mail.template`)

- **Model:** `mail.template` (per company): `name`, `model` (sale.order / purchase.order / account.move / res.partner),
  `subject`, `email_from`, `email_to`, `email_cc`, `body_html`, `description`, `auto_delete`, `active`.
  Menu: Settings → Technical → Email → Email Templates. Four defaults are created per company
  (quotation, order confirmation, RFQ, invoice).
- **Placeholders** are data-only — no code runs:
  - `{{ object.order_number }}` — a field of the record; `{{ object.partner_id.email }}` follows many2one (max 3 hops).
  - `{{ object.note || 'fallback' }}` — fallback text when empty.
  - `{{ company.name }}`, `{{ company.tax_id }}`, `{{ ctx.today }}`.
  - Values are formatted (Rp for monetary, Indonesian dates, selection labels) and HTML-escaped in the body.
  - Unknown fields render empty and are reported as warnings.
- **Security:** rendering needs read permission on the document model; related models are read with
  their own permission. `body_html` is sanitised (script/iframe/object/form, `on*=` handlers and `javascript:` URLs removed)
  and the preview is shown in a sandboxed iframe without scripts.
- **API:**
  - `GET /api/mail/templates?model=sale.order` — active templates for a model.
  - `POST /api/mail/templates/{id}/render` `{ "resId": "<guid>" }` — rendered subject/recipients/body + warnings
    (without `resId` the latest record is used as a sample).
- Sending is the next step (Outgoing Mail Servers).

## Products (`product.product`, `product.category`)

The product form has tabs like a full ERP: General Information (type, category, barcode, taxes),
Sales (invoicing policy, sales description), Purchase (main vendor, lead time, minimum qty, control policy),
Inventory (weight, volume, customer lead time, tracking, reorder min/max, operation notes),
Accounting (income/expense accounts, costing method, valuation & COGS accounts) and Internal Notes.
The tabs read and write through the ORM with autosave; `ProductHooks` validates taxes (0–100%), non-negative
logistics values, reorder max ≥ min and a unique barcode. `product.category` is a tree (cycles are rejected),
managed under Inventory → Configuration → Product Categories. The Low Stock Report uses each product's
Reorder Min when it is set.
