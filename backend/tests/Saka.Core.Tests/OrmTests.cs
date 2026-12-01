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
        new(_db, Registry, new FakeTenant(company, perms), [new PartnerHooks(), new ProductHooks(), new AccountHooks()]);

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
    public void Registry_DeclaresOdooFieldTypes()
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
}
