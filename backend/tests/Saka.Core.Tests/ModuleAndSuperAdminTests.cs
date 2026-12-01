using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Saka.Core.Infrastructure.Persistence;
using Saka.Core.Infrastructure.Security;
using Saka.SharedKernel.Modules;
using Saka.SharedKernel.Security;
using Xunit;

namespace Saka.Core.Tests;

public sealed class ModuleAndSuperAdminTests
{
    private static SakaDbContext CreateDb(out SqliteConnection conn)
    {
        conn = new SqliteConnection("DataSource=:memory:");
        conn.Open();
        var options = new DbContextOptionsBuilder<SakaDbContext>().UseSqlite(conn).Options;
        var db = new SakaDbContext(options);
        db.Database.EnsureCreated();
        return db;
    }

    [Fact]
    public async Task Seeder_CreatesSuperAdmin_AndDefaultInstalledModules()
    {
        using var db = CreateDb(out var conn);
        await using var _ = conn;

        await DatabaseSeeder.SeedAsync(db);

        var superAdmin = await db.Users.FirstOrDefaultAsync(u => u.Email == "superadmin@saka.local");
        Assert.NotNull(superAdmin);
        Assert.Equal("SUPERADMIN", superAdmin!.Role);
        Assert.True(SakaPasswordHasher.VerifyPassword("SuperAdmin@Saka2026!", superAdmin.PasswordHash));

        var moduleSvc = new ModuleStateService(db);
        Assert.True(await moduleSvc.IsModuleInstalledAsync(DatabaseSeeder.DefaultCompanyId, "sales"));
        Assert.True(await moduleSvc.IsModuleInstalledAsync(DatabaseSeeder.DefaultCompanyId, "purchase"));
        Assert.False(await moduleSvc.IsModuleInstalledAsync(DatabaseSeeder.DefaultCompanyId, "pos-basic"));
        Assert.True(await moduleSvc.IsModuleInstalledAsync(DatabaseSeeder.DefaultCompanyId, "addons"));
    }

    [Fact]
    public void ErpModuleCatalog_DistinguishesCoreInstallableAndPrimeModules()
    {
        var licenseSvc = new RsaLicenseService("");
        var installed = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "sales", "purchase" };

        var catalog = ErpModuleCatalog.GetCatalog(licenseSvc, primePluginLoaded: false, installed);

        var sales = catalog.First(m => m.Id == "sales");
        var pos = catalog.First(m => m.Id == "pos-basic");
        var mrp = catalog.First(m => m.Id == "mrp");

        Assert.True(sales.IsInstalled);
        Assert.True(sales.IsFreeInCore);
        Assert.False(pos.IsInstalled);
        Assert.True(pos.IsActive); // Core free & installable
        Assert.False(mrp.IsInstalled);
        Assert.False(mrp.IsActive); // Prime locked without plugin + license
    }
}
