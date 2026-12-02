using System.Text.Json;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Saka.Core.Infrastructure.Persistence;
using Saka.Modules.Base;
using Saka.SharedKernel.Orm;
using Saka.SharedKernel.Security;
using Xunit;

namespace Saka.Core.Tests;

public sealed class OrmTests : IAsyncLifetime
{
    private sealed class FakeTenant(Guid company, params string[] perms) : ITenantContext
    {
        public Guid CompanyId { get; } = company;
        public Guid BranchId => Guid.Empty;
        public Guid UserId { get; } = Guid.NewGuid();
        public string Role => "USER";
        public IReadOnlySet<string> Permissions { get; } = new HashSet<string>(perms);
        public bool IsAuthenticated => true;
        public bool HasPermission(string p) => Permissions.Contains(p);
    }

    private static readonly string[] AllPerms =
    [
        "sales.order.read", "sales.order.write", "purchase.order.read", "partners.read", "partners.write",
        "inventory.stock.read", "inventory.stock.write", "invoicing.invoice.read", "accounting.journal.read"
    ];

    private static readonly ModelRegistry Registry = new ModelRegistry().Scan(typeof(SakaDbContext).Assembly);
    private SqliteConnection _conn = null!;
    private SakaDbContext _db = null!;

    public async Task InitializeAsync()
    {
        _conn = new SqliteConnection("DataSource=:memory:");
        _conn.Open();
        _db = new SakaDbContext(new DbContextOptionsBuilder<SakaDbContext>().UseSqlite(_conn).Options);
        _db.Database.EnsureCreated();
        Environment.SetEnvironmentVariable("SAKA_SUPERADMIN_PASSWORD", "Test-SuperAdmin-Pass!");
        await DatabaseSeeder.SeedAsync(_db);
    }

    public async Task DisposeAsync()
    {
        await _db.DisposeAsync();
        await _conn.DisposeAsync();
    }

    private OrmService Orm(params string[] perms) => Orm(DatabaseSeeder.DefaultCompanyId, perms.Length == 0 ? AllPerms : perms);

    private OrmService Orm(Guid company, string[] perms) =>
        new(_db, Registry, new FakeTenant(company, perms), [new PartnerHooks(), new ProductHooks(), new AccountHooks(), new ScheduledActionHooks(), new ProductCategoryHooks()]);

    private static JsonElement D(string json) => JsonDocument.Parse(json).RootElement;
    private static Dictionary<string, JsonElement> V(string json) =>
        JsonSerializer.Deserialize<Dictionary<string, JsonElement>>(json)!;

    private async Task<List<string>> SoNumbers(string domain, string? order = null)
    {
        var orm = Orm();
        var m = orm.Model("sale.order");
        var rows = await orm.SearchAsync(m, D(domain), 50, 0, order, false, default);
        return rows.Cast<SalesOrder>().Select(o => o.OrderNumber).ToList();
    }

    [Fact]
    public void Registry_DeclaresSakaFieldTypes()
    {
        var so = Registry.Get("sale.order")!;
        Assert.Equal(FieldType.Many2One, so.Fields["partner_id"].Type);
        Assert.Equal("res.partner", so.Fields["partner_id"].Relation);
        Assert.Equal(FieldType.One2Many, so.Fields["lines"].Type);
        Assert.Equal("sales_order_id", ModelRegistry.SnakeCase("SalesOrderId"));
        Assert.Equal(FieldType.Selection, so.Fields["status"].Type);
        Assert.Equal(FieldType.Monetary, so.Fields["grand_total"].Type);
        Assert.DoesNotContain("password_hash", Registry.Get("res.users")!.Fields.Keys);
    }

    [Fact]
    public async Task Domain_Equality_Or_Not_And_DottedPath()
    {
        Assert.Equal(["SO/2026/12/0001"], await SoNumbers("""[["status","=","CONFIRMED"]]"""));
        Assert.Equal(2, (await SoNumbers("""["|",["status","=","CONFIRMED"],["status","=","DRAFT"]]""")).Count);
        Assert.Equal(["SO/2026/12/0002"], await SoNumbers("""["!",["status","=","CONFIRMED"]]"""));
        Assert.Equal(["SO/2026/12/0001"], await SoNumbers("""[["partner_id.name","ilike","nusantara"]]"""));
        Assert.Empty(await SoNumbers("""[["status","=","DRAFT"],["grand_total",">",50000000]]"""));
        Assert.Equal(["SO/2026/12/0002", "SO/2026/12/0001"], await SoNumbers("""[["status","in",["DRAFT","CONFIRMED"]]]""", "order_number desc"));
        Assert.Equal(["SO/2026/12/0001"], await SoNumbers("""[["order_date",">=","2026-12-01"],["order_number","not ilike","0002"]]"""));
        // decimal ordering (SQLite needs the double projection)
        Assert.Equal(["SO/2026/12/0001", "SO/2026/12/0002"], await SoNumbers("[]", "grand_total desc"));
        Assert.Equal(["SO/2026/12/0002", "SO/2026/12/0001"], await SoNumbers("[]", "grand_total"));
    }

    [Fact]
    public async Task Domain_RejectsUnknownFieldsAndOperators()
    {
        await Assert.ThrowsAsync<OrmException>(() => SoNumbers("""[["nope","=",1]]"""));
        await Assert.ThrowsAsync<OrmException>(() => SoNumbers("""[["status","~=","x"]]"""));
        await Assert.ThrowsAsync<OrmException>(() => SoNumbers("""["|",["status","=","x"]]"""));
        await Assert.ThrowsAsync<OrmException>(() => SoNumbers("""[["grand_total","ilike","1"]]"""));
    }

    [Fact]
    public async Task SearchRead_FormatsMany2OneAsIdAndDisplayName()
    {
        var orm = Orm();
        var m = orm.Model("sale.order");
        var rows = await orm.SearchAsync(m, D("""[["order_number","=","SO/2026/12/0001"]]"""), 1, 0, null, false, default);
        var rec = (await orm.FormatAsync(m, rows, ["partner_id", "grand_total"], default))[0];
        var partner = (object[])rec["partner_id"]!;
        Assert.Equal("[CUST-001] PT Nusantara Abadi", partner[1]);
        Assert.Equal(108_225_000m, rec["grand_total"]);
        Assert.Equal(1, await orm.CountAsync(m, D("""[["status","=","CONFIRMED"]]"""), default));
    }

    [Fact]
    public async Task ReadGroup_SumsMonetaryPerGroup()
    {
        var orm = Orm();
        var groups = await orm.ReadGroupAsync(orm.Model("sale.order"), new ReadGroupRequest(null, ["status"], ["grand_total"], null), default);
        var confirmed = groups.Single(g => (string?)g["status"] == "CONFIRMED");
        Assert.Equal(1, confirmed["__count"]);
        Assert.Equal(108_225_000m, confirmed["grand_total"]);

        var byMonth = await orm.ReadGroupAsync(orm.Model("sale.order"), new ReadGroupRequest(null, ["order_date:month"], null, null), default);
        Assert.Equal("2026-12", byMonth.Single()["order_date:month"]);

        var byPartner = await orm.ReadGroupAsync(orm.Model("sale.order"), new ReadGroupRequest(null, ["partner_id"], null, null), default);
        Assert.Contains(byPartner, g => ((object[])g["partner_id"]!)[1].ToString()!.Contains("Garuda"));
    }

    [Fact]
    public async Task Create_Write_Unlink_WithConstraintsAndAudit()
    {
        var orm = Orm();
        var m = orm.Model("res.partner", write: true);

        var id = await orm.CreateAsync(m, V("""{"code":" cust-099 ","name":"PT Uji ORM","is_customer":true,"payment_terms_days":7}"""), default);
        var created = await _db.Partners.AsNoTracking().SingleAsync(p => p.Id == id);
        Assert.Equal("CUST-099", created.Code); // OnChange hook normalised it
        Assert.Equal(DatabaseSeeder.DefaultCompanyId, created.CompanyId);

        // @api.constrains: duplicate code
        var dup = await Assert.ThrowsAsync<OrmException>(() => orm.CreateAsync(m, V("""{"code":"CUST-001","name":"Dup"}"""), default));
        Assert.Contains("sudah dipakai", dup.Message);
        // readonly / unknown fields
        await Assert.ThrowsAsync<OrmException>(() => orm.CreateAsync(m, V("""{"id":"01930000-0000-7000-8000-000000000999","name":"x"}"""), default));
        await Assert.ThrowsAsync<OrmException>(() => orm.CreateAsync(m, V("""{"company_id":"01930000-0000-7000-8000-000000000002","name":"x"}"""), default));
        await Assert.ThrowsAsync<OrmException>(() => orm.WriteAsync(m, [id], V("""{"payment_terms_days":999}"""), default));

        Assert.Equal(1, await orm.WriteAsync(m, [id], V("""{"name":"PT Uji ORM Baru","credit_limit":1000000}"""), default));
        _db.ChangeTracker.Clear();
        Assert.Equal("PT Uji ORM Baru", (await _db.Partners.AsNoTracking().SingleAsync(p => p.Id == id)).Name);

        // ondelete=restrict: partner used by a sales order cannot be deleted
        var restricted = await Assert.ThrowsAsync<OrmException>(() =>
            orm.UnlinkAsync(m, [Guid.Parse("01930000-0000-7000-8000-000000000501")], default));
        Assert.Equal(409, restricted.Status);

        Assert.Equal(1, await orm.UnlinkAsync(m, [id], default));
        Assert.False(await _db.Partners.AnyAsync(p => p.Id == id));
        Assert.Equal(3, await _db.AuditLogs.CountAsync(a => a.EntityName == "res.partner" && a.EntityId == id.ToString()));
    }

    [Fact]
    public async Task Selection_And_Many2One_AreValidated()
    {
        var orm = Orm();
        var product = orm.Model("product.product", write: true);
        var bad = await Assert.ThrowsAsync<OrmException>(() =>
            orm.CreateAsync(product, V("""{"sku":"T-1","name":"Test","item_type":"WEIRD"}"""), default));
        Assert.Contains("tidak valid", bad.Message);

        var missing = await Assert.ThrowsAsync<OrmException>(() =>
            orm.CreateAsync(product, V("""{"sku":"T-2","name":"Test","inventory_account_id":"01930000-0000-7000-8000-00000000dead"}"""), default));
        Assert.Contains("tidak ditemukan", missing.Message);
    }

    [Fact]
    public async Task Security_PermissionsGenericWriteAndCompanyScope()
    {
        // no write permission
        Assert.Equal(403, Assert.Throws<OrmException>(() => Orm("partners.read").Model("res.partner", write: true)).Status);
        // business models are not writable through the generic API
        Assert.Equal(403, Assert.Throws<OrmException>(() => Orm().Model("sale.order", write: true)).Status);
        // models without ReadPermission: only name_get / name_search
        Assert.Equal(403, Assert.Throws<OrmException>(() => Orm().Model("res.users")).Status);
        // multi-company: company 2 cannot see company 1 orders
        var other = Orm(DatabaseSeeder.SecondCompanyId, AllPerms);
        Assert.DoesNotContain(
            (await other.SearchAsync(other.Model("sale.order"), null, 100, 0, null, false, default)).Cast<SalesOrder>(),
            o => o.CompanyId == DatabaseSeeder.DefaultCompanyId);
        // ...and cannot write a many2one pointing to another company's record
        var p = other.Model("product.product", write: true);
        await Assert.ThrowsAsync<OrmException>(() =>
            other.CreateAsync(p, V("""{"sku":"X-1","name":"X","inventory_account_id":"01930000-0000-7000-8000-000000000201"}"""), default));
    }

    [Fact]
    public async Task X2Many_Commands_CreateLinkReplaceAndDomain()
    {
        var orm = Orm();
        var partners = orm.Model("res.partner", write: true);
        var tags = orm.Model("res.partner.category", write: true);
        var vip = await orm.CreateAsync(tags, V("""{"name":"VIP","color":3}"""), default);
        var gov = await orm.CreateAsync(tags, V("""{"name":"Pemerintah"}"""), default);

        // create partner with o2m bank (0,0,vals) and m2m tags (4,id) + (0,0,vals)
        var id = await orm.CreateAsync(partners, V($$"""
            {"code":"X2M-1","name":"PT Relasi",
             "bank_ids":[[0,0,{"bank_name":"BCA","account_number":"123"}],[0,0,{"bank_name":"Mandiri","account_number":"456"}]],
             "category_ids":[[4,"{{vip}}"],[0,0,{"name":"Distributor"}]]}
            """), default);
        _db.ChangeTracker.Clear();
        var p = await _db.Partners.Include(x => x.BankAccounts).Include(x => x.Categories).AsNoTracking().SingleAsync(x => x.Id == id);
        Assert.Equal(2, p.BankAccounts.Count);
        Assert.All(p.BankAccounts, b => Assert.Equal(id, b.PartnerId));
        Assert.Equal(["Distributor", "VIP"], p.Categories.Select(c => c.Name).OrderBy(n => n).ToList());

        // domain on x2many
        var hit = await orm.SearchAsync(partners, D($$"""[["category_ids","in",["{{vip}}"]]]"""), 10, 0, null, false, default);
        Assert.Equal(id, OrmService.IdOf(Assert.Single(hit)));
        Assert.Single(await orm.SearchAsync(partners, D("""[["bank_ids.bank_name","ilike","mandiri"]]"""), 10, 0, null, false, default));

        // (1,id,vals) update, (2,id) delete, (6,0,ids) replace
        var bca = p.BankAccounts.Single(b => b.BankName == "BCA").Id;
        var mandiri = p.BankAccounts.Single(b => b.BankName == "Mandiri").Id;
        await orm.WriteAsync(partners, [id], V($$"""
            {"bank_ids":[[1,"{{bca}}",{"account_number":"999"}],[2,"{{mandiri}}"]],
             "category_ids":[[6,0,["{{gov}}"]]]}
            """), default);
        _db.ChangeTracker.Clear();
        p = await _db.Partners.Include(x => x.BankAccounts).Include(x => x.Categories).AsNoTracking().SingleAsync(x => x.Id == id);
        Assert.Equal("999", Assert.Single(p.BankAccounts).AccountNumber);
        Assert.Equal("Pemerintah", Assert.Single(p.Categories).Name);

        // link commands are many2many-only; failed write leaves nothing behind
        await Assert.ThrowsAsync<OrmException>(() => orm.WriteAsync(partners, [id], V($$"""{"bank_ids":[[5]]}"""), default));
        await Assert.ThrowsAsync<OrmException>(() =>
            orm.WriteAsync(partners, [id], V("""{"bank_ids":[[0,0,{"bank_name":"BNI"}]]}"""), default)); // account_number required
        _db.ChangeTracker.Clear();
        Assert.Equal(1, await _db.PartnerBanks.CountAsync(b => b.PartnerId == id));

        // read returns ids
        var rec = (await orm.FormatAsync(partners, await orm.ByIdsAsync(partners, [id], default, includeO2m: true), ["bank_ids", "category_ids"], default))[0];
        Assert.Single((List<Guid>)rec["bank_ids"]!);
    }

    [Fact]
    public async Task Archive_HidesFromSearch_And_Copy_MakesUniqueDuplicate()
    {
        var orm = Orm();
        var m = orm.Model("res.partner", write: true);
        var nusantara = Guid.Parse("01930000-0000-7000-8000-000000000501");

        await orm.SetActiveAsync(m, [nusantara], false, default);
        Assert.Empty(await orm.SearchAsync(m, D("""[["code","=","CUST-001"]]"""), 10, 0, null, false, default));
        Assert.Single(await orm.SearchAsync(m, D("""[["code","=","CUST-001"],["active","=",false]]"""), 10, 0, null, false, default));
        Assert.Empty(await orm.NameSearchAsync(m, "Nusantara", 10, default));
        await orm.SetActiveAsync(m, [nusantara], true, default);
        Assert.Single(await orm.NameSearchAsync(m, "Nusantara", 10, default));

        var copyId = await orm.CopyAsync(m, nusantara, null, default);
        var copy = await _db.Partners.AsNoTracking().SingleAsync(p => p.Id == copyId);
        Assert.Equal("CUST-001-COPY", copy.Code);
        Assert.Equal("PT Nusantara Abadi (copy)", copy.Name);
        Assert.Equal(500_000_000m, copy.CreditLimit);
        var copy2 = await orm.CopyAsync(m, nusantara, V("""{"name":"PT Nusantara Cabang"}"""), default);
        var c2 = await _db.Partners.AsNoTracking().SingleAsync(p => p.Id == copy2);
        Assert.Equal("CUST-001-COPY2", c2.Code);
        Assert.Equal("PT Nusantara Cabang", c2.Name);
    }

    [Fact]
    public async Task SchemaUpgrader_AddsMissingTablesAndColumns()
    {
        // simulate a database created by an older SAKA version
        await _db.Database.ExecuteSqlRawAsync("""
            DROP TABLE partner_category_rel; DROP TABLE partner_banks; DROP TABLE partner_categories;
            ALTER TABLE partners DROP COLUMN "Active"; ALTER TABLE partners DROP COLUMN "TaxId";
            """);
        var result = await SchemaUpgrader.UpgradeAsync(_db);
        Assert.Contains("partner_banks", result.CreatedTables);
        Assert.Contains("partner_category_rel", result.CreatedTables);
        Assert.Contains("partners.Active", result.AddedColumns);
        Assert.Contains("partners.TaxId", result.AddedColumns);

        _db.ChangeTracker.Clear();
        Assert.True(await _db.Partners.AllAsync(p => p.Active)); // existing rows get the initializer default (true)
        _db.PartnerBanks.Add(new PartnerBank { CompanyId = DatabaseSeeder.DefaultCompanyId, PartnerId = Guid.Parse("01930000-0000-7000-8000-000000000501"), BankName = "BRI", AccountNumber = "1" });
        await _db.SaveChangesAsync();
        Assert.Empty((await SchemaUpgrader.UpgradeAsync(_db)).CreatedTables); // idempotent
    }

    [Fact]
    public async Task MenuCatalog_SyncsTree_NoUpdateKeepsUserEdits()
    {
        var defs = MenuCatalog.Defaults;
        Assert.Equal(defs.Count, defs.Select(d => d.XmlId).Distinct().Count()); // unique xml ids
        Assert.All(defs.Where(d => d.Parent is not null), d => Assert.Contains(defs, p => p.XmlId == d.Parent));

        Assert.Equal(defs.Count, await MenuCatalog.SyncAsync(_db, defs));
        var technical = await _db.UiMenus.SingleAsync(m => m.XmlId == "base.menu_custom");
        Assert.True(technical.DebugOnly);
        var submenus = await _db.UiMenus.Where(m => m.ParentId == technical.Id).OrderBy(m => m.Sequence).Select(m => m.Name).ToListAsync();
        Assert.Equal(["Discuss", "Activities"], submenus.Take(2).ToList());
        Assert.Contains("Database Structure", submenus);
        Assert.Contains("Sequences & Identifiers", submenus);

        // user renames a menu → a second sync must not overwrite it (noupdate)
        var menuItems = await _db.UiMenus.SingleAsync(m => m.XmlId == "base.menu_grouping");
        menuItems.Name = "Menu Editor";
        await _db.SaveChangesAsync();
        Assert.Equal(0, await MenuCatalog.SyncAsync(_db, defs));
        Assert.Equal("Menu Editor", (await _db.UiMenus.AsNoTracking().SingleAsync(m => m.XmlId == "base.menu_grouping")).Name);

        // ir.ui.menu is editable through the ORM; deleting a parent with children is restricted
        var orm = Orm([.. AllPerms, "apps.manage"]);
        var m = orm.Model("ir.ui.menu", write: true);
        var ex = await Assert.ThrowsAsync<OrmException>(() => orm.UnlinkAsync(m, [technical.Id], default));
        Assert.Equal(409, ex.Status);
        var children = (await orm.FormatAsync(m, await orm.ByIdsAsync(m, [technical.Id], default, includeO2m: true), ["child_ids"], default))[0]["child_ids"];
        Assert.True(((List<Guid>)children!).Count >= 15);
    }

    [Fact]
    public void MenuCatalog_ModelActions_PointToRegisteredModelsAndFields()
    {
        foreach (var d in MenuCatalog.Defaults.Where(d => d.Action?.StartsWith("technical:model:") == true))
        {
            var spec = d.Action!["technical:model:".Length..];
            var model = spec.Split('?')[0];
            var info = Registry.Get(model);
            Assert.True(info is not null, $"{d.XmlId}: model {model} is not registered");
            if (spec.Contains('?'))
                foreach (var part in spec.Split('?')[1].Split('&'))
                    Assert.True(info!.Fields.ContainsKey(part.Split('=')[0]), $"{d.XmlId}: field {part} not on {model}");
        }
        // every leaf of the four core apps opens something (no empty folders, no placeholder pages)
        var core = new[] { "sales", "purchase", "inventory", "invoicing", "accounting" };
        var defs = MenuCatalog.Defaults.Where(d => core.Contains(d.Module)).ToList();
        foreach (var d in defs.Where(d => d.Action is null))
            Assert.True(defs.Any(c => c.Parent == d.XmlId), $"{d.XmlId} is an empty folder");
        Assert.DoesNotContain(defs, d => d.Action?.StartsWith("technical:page:") == true);
    }

    [Fact]
    public async Task MenuCatalog_RestructuresOldTree_ButKeepsUserEdits()
    {
        var defs = MenuCatalog.Defaults;
        await MenuCatalog.SyncAsync(_db, defs);
        async Task<UiMenu> Get(string x) => await _db.UiMenus.SingleAsync(m => m.XmlId == x);
        // simulate a database created with the previous catalogue
        var ops = await Get("stock.menu_stock_warehouse_mgmt");
        (await Get("stock.menu_receipts")).ParentId = ops.Id;
        var quotations = await Get("sale.menu_sale_quotations");
        quotations.Name = "Quotations & Orders";
        quotations.Action = "sales:orders";
        var wh = await Get("stock.menu_warehouse_config");
        wh.Name = "Warehouses";
        wh.Action = "technical:model:stock.warehouse";
        var deliveries = await Get("stock.menu_delivery");
        deliveries.ParentId = ops.Id;
        deliveries.Name = "Pengiriman"; // user rename: kept, but still moved (parent was the old default)
        var receiptsUser = await Get("stock.int_picking");
        receiptsUser.ParentId = (await Get("stock.menu_stock_root")).Id; // user moved it elsewhere: kept
        await _db.SaveChangesAsync();

        Assert.True(await MenuCatalog.SyncAsync(_db, defs) > 0);
        _db.ChangeTracker.Clear();
        var transfers = await Get("stock.menu_stock_transfers");
        Assert.Equal(transfers.Id, (await Get("stock.menu_receipts")).ParentId);
        Assert.Equal(transfers.Id, (await Get("stock.menu_delivery")).ParentId);
        Assert.Equal("Pengiriman", (await Get("stock.menu_delivery")).Name);
        Assert.Equal((await Get("stock.menu_stock_root")).Id, (await Get("stock.int_picking")).ParentId);
        Assert.Equal(("Quotations", "sales:quotations"), ((await Get("sale.menu_sale_quotations")).Name, (await Get("sale.menu_sale_quotations")).Action));
        Assert.Equal(("Warehouse Management", (string?)null), ((await Get("stock.menu_warehouse_config")).Name, (await Get("stock.menu_warehouse_config")).Action));
        Assert.Equal(0, await MenuCatalog.SyncAsync(_db, defs)); // idempotent
    }

    [Fact]
    public async Task ConfigModels_DefaultsSeededOnce_AndEditableThroughOrm()
    {
        var company = DatabaseSeeder.DefaultCompanyId;
        await ConfigModels.EnsureDefaultsAsync(_db, company);
        var taxes = await _db.Set<Tax>().CountAsync(t => t.CompanyId == company);
        Assert.True(taxes >= 3);
        Assert.Contains(await _db.Set<AccountJournal>().Select(j => j.Code).ToListAsync(), c => c == "INV");
        Assert.True(await _db.Set<OperationType>().AnyAsync(o => o.Code == "INCOMING"));
        await ConfigModels.EnsureDefaultsAsync(_db, company);
        Assert.Equal(taxes, await _db.Set<Tax>().CountAsync(t => t.CompanyId == company));

        // menu action domain (?program_type=GIFT_CARD) works through the generic ORM
        var orm = Orm([.. AllPerms]);
        var m = orm.Model("loyalty.program", write: true);
        await orm.CreateAsync(m, V("""{"name":"Gift Card 100K","program_type":"GIFT_CARD"}"""), default);
        await orm.CreateAsync(m, V("""{"name":"Promo Akhir Tahun","program_type":"PROMOTION","discount":10}"""), default);
        var gifts = await orm.SearchAsync(m, D("""[["program_type","in",["GIFT_CARD","EWALLET"]]]"""), 50, 0, null, false, default);
        Assert.Equal(["Gift Card 100K"], gifts.Cast<LoyaltyProgram>().Select(p => p.Name).ToList());
    }

    [Fact]
    public async Task SequenceService_NumbersAreUnique_SkipExisting_AndResetMonthly()
    {
        var company = DatabaseSeeder.DefaultCompanyId;
        Task<bool> Exists(string n) => _db.SalesOrders.AnyAsync(o => o.CompanyId == company && o.OrderNumber == n);
        var dec = new DateOnly(2026, 12, 15);

        // seed data already has SO/2026/12/0001 and 0002 → the sequence must skip them
        var a = await SequenceService.NextAsync(_db, company, "sale.order", dec, Exists);
        var b = await SequenceService.NextAsync(_db, company, "sale.order", dec, Exists);
        Assert.Equal("SO/2026/12/0003", a);
        Assert.Equal("SO/2026/12/0004", b);

        // new month → counter resets
        Assert.Equal("SO/2027/01/0001", await SequenceService.NextAsync(_db, company, "sale.order", new DateOnly(2027, 1, 2), Exists));
        await _db.SaveChangesAsync();

        // admin changes prefix & padding through the ORM; numbering follows
        var orm = Orm([.. AllPerms, "apps.manage"]);
        var m = orm.Model("ir.sequence", write: true);
        var seq = await _db.Sequences.AsNoTracking().SingleAsync(x => x.CompanyId == company && x.Code == "sale.order");
        await orm.WriteAsync(m, [seq.Id], V("""{"prefix":"PJ-{yy}{MM}-","padding":3}"""), default);
        _db.ChangeTracker.Clear();
        Assert.Equal("PJ-2701-002", await SequenceService.NextAsync(_db, company, "sale.order", new DateOnly(2027, 1, 20), Exists));
    }

    [Fact]
    public async Task ScheduledActions_RunJobs_ComputeNextCall_AndLimitCalls()
    {
        var company = DatabaseSeeder.DefaultCompanyId;
        var svc = new CronService([new HeartbeatJob(), new LowStockJob(), new OverdueInvoicesJob(), new AuditCleanupJob()],
            Microsoft.Extensions.Logging.Abstractions.NullLogger<CronService>.Instance);

        // next call keeps the rhythm and skips missed slots
        var t0 = new DateTimeOffset(2026, 12, 1, 8, 0, 0, TimeSpan.Zero);
        Assert.Equal(t0.AddHours(3), CronService.NextAfter(t0, 1, "hours", t0.AddHours(2).AddMinutes(5)));
        Assert.Equal(t0.AddMonths(1), CronService.NextAfter(t0, 1, "months", t0.AddDays(3)));

        await CronService.EnsureDefaultsAsync(_db, company);
        await CronService.EnsureDefaultsAsync(_db, company); // idempotent
        Assert.Equal(4, await _db.ScheduledActions.CountAsync(c => c.CompanyId == company));
        Assert.False((await _db.ScheduledActions.SingleAsync(c => c.CompanyId == company && c.JobCode == "audit.cleanup")).Active);

        // low stock: seed has SKU-032 with 12 units
        var low = await _db.ScheduledActions.SingleAsync(c => c.CompanyId == company && c.JobCode == "stock.low_stock");
        low.Arguments = "15";
        low.NumberCall = 1;
        var prevNext = low.NextCall;
        var (ok, msg) = await svc.RunAsync(_db, low, manual: false, default);
        Assert.True(ok);
        Assert.Contains("SKU-032", msg);
        Assert.Equal("success", low.LastStatus);
        Assert.True(low.NextCall > prevNext);
        Assert.False(low.Active); // NumberCall 1 → 0 → deactivated

        // manual run doesn't move the schedule
        var hb = await _db.ScheduledActions.SingleAsync(c => c.CompanyId == company && c.JobCode == "system.heartbeat");
        var hbNext = hb.NextCall;
        Assert.True((await svc.RunAsync(_db, hb, manual: true, default)).Ok);
        Assert.Equal(hbNext, hb.NextCall);
        Assert.NotNull(await _db.ConfigParameters.SingleOrDefaultAsync(p => p.Key == "saka.cron.heartbeat"));

        // unknown job → failed status, recorded in audit log
        hb.JobCode = "nope";
        Assert.False((await svc.RunAsync(_db, hb, manual: true, default)).Ok);
        Assert.Equal("failed", hb.LastStatus);
        Assert.True(await _db.AuditLogs.AnyAsync(a => a.EntityName == "ir.cron" && a.Action == "CRON_RUN_MANUAL"));

        // audit cleanup never deletes logs younger than 30 days, even if asked for 1 day
        var before = await _db.AuditLogs.CountAsync(a => a.CompanyId == company);
        Assert.Contains("Tidak ada", await new AuditCleanupJob().RunAsync(_db, company, "1", default));
        Assert.Equal(before, await _db.AuditLogs.CountAsync(a => a.CompanyId == company));

        // validation through the ORM
        var orm = Orm([.. AllPerms, "apps.manage"]);
        var m = orm.Model("ir.cron", write: true);
        await Assert.ThrowsAsync<OrmException>(() => orm.WriteAsync(m, [hb.Id], V("""{"interval_number":0}"""), default));
        await Assert.ThrowsAsync<OrmException>(() => orm.WriteAsync(m, [hb.Id], V("""{"job_code":"rm -rf"}"""), default));
    }

    [Fact]
    public async Task MailTemplates_RenderPlaceholders_EscapeValues_AndSanitize()
    {
        var company = DatabaseSeeder.DefaultCompanyId;
        await MailTemplateRenderer.EnsureDefaultsAsync(_db, company);
        await MailTemplateRenderer.EnsureDefaultsAsync(_db, company); // idempotent
        Assert.Equal(4, await _db.MailTemplates.CountAsync(t => t.CompanyId == company));

        var so = await _db.SalesOrders.OrderBy(o => o.OrderNumber).FirstAsync(o => o.CompanyId == company);
        var partner = await _db.Partners.FirstAsync(p => p.Id == so.PartnerId);
        partner.Name = "<b>Evil</b> & Co";
        partner.Email = "buyer@example.test";
        await _db.SaveChangesAsync();

        var t = new MailTemplate
        {
            CompanyId = company, Model = "sale.order", Name = "t",
            Subject = "{{ object.order_number }} untuk {{ object.partner_id.name }}",
            EmailTo = "{{ object.partner_id.email }}",
            BodyHtml = "<p onclick=\"x()\">Hi {{ object.partner_id.name }}</p><script>alert(1)</script><a href=\"javascript:alert(1)\">x</a>"
                     + "{{ object.nope }}{{ object.status }}|{{ object.source || 'none' }}|{{ company.name }}"
        };
        var r = new MailTemplateRenderer(Orm(), Registry, _db, new FakeTenant(company, AllPerms));
        var res = await r.RenderAsync(t, so.Id, default);

        Assert.Equal($"{so.OrderNumber} untuk <b>Evil</b> & Co", res.Subject);           // subject is plain text
        Assert.Equal("buyer@example.test", res.EmailTo);
        Assert.Contains("Hi &lt;b&gt;Evil&lt;/b&gt; &amp; Co", res.BodyHtml);            // values escaped in HTML
        Assert.DoesNotContain("<script", res.BodyHtml);
        Assert.DoesNotContain("onclick", res.BodyHtml);
        Assert.DoesNotContain("javascript:", res.BodyHtml);
        Assert.Contains(Registry.Get("sale.order")!.Fields["status"].Selection!.First(x => x.Key == so.Status).Label, res.BodyHtml);
        Assert.Contains("|none|", res.BodyHtml);                                        // unknown root → fallback
        Assert.Contains(res.Warnings, w => w.Contains("object.nope"));

        // no read permission on the document model → refused
        var noPerm = new MailTemplateRenderer(Orm("partners.read"), Registry, _db, new FakeTenant(company, "partners.read"));
        await Assert.ThrowsAsync<OrmException>(() => noPerm.RenderAsync(t, so.Id, default));
    }

    [Fact]
    public async Task Products_DetailFields_Validate_AndCategoriesRejectCycles()
    {
        var company = DatabaseSeeder.DefaultCompanyId;
        await ProductCategoryHooks.EnsureDefaultsAsync(_db, company);
        var all = await _db.ProductCategories.FirstAsync(c => c.CompanyId == company && c.Name == "All");
        var saleable = await _db.ProductCategories.FirstAsync(c => c.CompanyId == company && c.Name == "Saleable");

        var orm = Orm();
        var item = await _db.Items.AsNoTracking().FirstAsync(i => i.CompanyId == company);
        await orm.WriteAsync(orm.Model("product.product", write: true), [item.Id],
            V($$"""{"category_id":"{{saleable.Id}}","barcode":"8991234567890","reorder_min":5,"reorder_max":50,"tracking":"lot","invoice_policy":"delivery"}"""), default);
        var saved = await _db.Items.AsNoTracking().FirstAsync(i => i.Id == item.Id);
        Assert.Equal(saleable.Id, saved.CategoryId);
        Assert.Equal("lot", saved.Tracking);
        Assert.Equal(5m, saved.ReorderMin);

        var bad = await Assert.ThrowsAsync<OrmException>(() =>
            orm.WriteAsync(orm.Model("product.product", write: true), [item.Id], V("""{"reorder_min":10,"reorder_max":3,"customer_tax_rate":150}"""), default));
        Assert.Contains("Reorder", bad.Message);

        // All → Saleable → All would be a cycle
        await Assert.ThrowsAsync<OrmException>(() =>
            orm.WriteAsync(orm.Model("product.category", write: true), [all.Id], V($$"""{"parent_id":"{{saleable.Id}}"}"""), default));
    }

    [Fact]
    public async Task InvoiceLines_CopiedFromSourceOrder_AndBackfilled()
    {
        var company = DatabaseSeeder.DefaultCompanyId;
        var so = await _db.SalesOrders.Include(o => o.Lines).FirstAsync(o => o.CompanyId == company && o.Lines.Count > 0);
        var inv = new Invoice
        {
            CompanyId = company, PartnerId = so.PartnerId, InvoiceType = "OUT_INVOICE", InvoiceNumber = "INV/TEST/0001",
            Subtotal = so.Subtotal, TaxAmount = so.Subtotal * 0.11m, GrandTotal = so.Subtotal * 1.11m, SourceDocument = so.OrderNumber
        };
        _db.Invoices.Add(inv);
        Assert.Equal(so.Lines.Count, await InvoiceLineService.AddLinesAsync(_db, inv));
        await _db.SaveChangesAsync();

        var lines = await _db.InvoiceLines.Where(l => l.InvoiceId == inv.Id).OrderBy(l => l.Sequence).ToListAsync();
        var firstItemId = so.Lines.OrderBy(l => l.Id).First().ItemId;
        var first = await _db.Items.FirstAsync(i => i.Id == firstItemId);
        Assert.StartsWith($"[{first.Sku}] ", lines[0].Description);
        Assert.Equal(so.Lines.Sum(l => l.Subtotal), lines.Sum(l => l.Subtotal));
        Assert.All(lines, l => Assert.Equal(11m, l.TaxRate));

        // seeded invoices (no lines yet) get theirs; an unknown source becomes one summary line
        await InvoiceLineService.BackfillAsync(_db, company);
        Assert.False(await _db.Invoices.AnyAsync(i => i.CompanyId == company && !_db.InvoiceLines.Any(l => l.InvoiceId == i.Id)));
        await InvoiceLineService.BackfillAsync(_db, company); // idempotent
    }

    [Fact]
    public async Task FieldTracking_LogsChangedTrackedFields_ToChatter()
    {
        var user = Guid.NewGuid();
        await using var db = new SakaDbContext(new DbContextOptionsBuilder<SakaDbContext>().UseSqlite(_conn)
            .AddInterceptors(new TrackingInterceptor(() => (user, "Tester"))).Options);

        var so = await db.SalesOrders.FirstAsync(o => o.Status == "DRAFT" || o.Status == "CONFIRMED");
        var oldLabel = so.Status == "DRAFT" ? "Quotation" : "Sales Order";
        var other = await db.Partners.FirstAsync(p => p.Id != so.PartnerId && p.CompanyId == so.CompanyId);
        var oldPartner = await db.Partners.FirstAsync(p => p.Id == so.PartnerId);
        so.Status = "CANCELLED";
        so.PartnerId = other.Id;
        so.Subtotal += 0; // untracked, unchanged
        await db.SaveChangesAsync();

        var msg = await db.MailMessages.Include(m => m.TrackingValues).SingleAsync(m => m.Model == "sale.order" && m.ResId == so.Id);
        Assert.Equal(user, msg.AuthorId);
        var status = msg.TrackingValues.Single(t => t.Field == "status");
        Assert.Equal((oldLabel, "Cancelled"), (status.OldValue, status.NewValue));
        var partner = msg.TrackingValues.Single(t => t.Field == "partner_id");
        Assert.Contains(oldPartner.Name, partner.OldValue);
        Assert.Contains(other.Name, partner.NewValue);

        // nothing tracked changed → no message; new tracked record → "created"
        so.Subtotal += 1;
        await db.SaveChangesAsync();
        Assert.Equal(1, await db.MailMessages.CountAsync(m => m.ResId == so.Id));
        var p = new Partner { CompanyId = so.CompanyId, Code = "TRK-1", Name = "Tracked Co" };
        db.Partners.Add(p);
        await db.SaveChangesAsync();
        Assert.Contains("dibuat", (await db.MailMessages.SingleAsync(m => m.ResId == p.Id)).Body);
    }

    [Fact]
    public async Task RecIds_AreSequential_Unique_AndQueryable()
    {
        var ids = await _db.SalesOrders.Select(o => o.RecId).ToListAsync();
        Assert.All(ids, i => Assert.True(i > 0));
        Assert.Equal(ids.Count, ids.Distinct().Count());
        var max = ids.Max();
        var a = new Partner { CompanyId = DatabaseSeeder.DefaultCompanyId, Code = "RID-A", Name = "A" };
        var b = new Partner { CompanyId = DatabaseSeeder.DefaultCompanyId, Code = "RID-B", Name = "B" };
        var pMax = await _db.Partners.MaxAsync(p => p.RecId);
        _db.Partners.AddRange(a, b);
        await _db.SaveChangesAsync();
        Assert.Equal((pMax + 1, pMax + 2), (a.RecId, b.RecId));

        var orm = Orm();
        var hit = await orm.SearchAsync(orm.Model("sale.order"), D($$"""[["rec_id","=",{{max}}]]"""), 5, 0, null, false, default);
        Assert.Single(hit);
    }
}
