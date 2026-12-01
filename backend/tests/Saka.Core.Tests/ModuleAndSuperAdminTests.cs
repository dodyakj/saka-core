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
    public async Task Seeder_CreatesSuperAdmin_AccessGroups_AndCoreInvoicingOnly()
    {
        using var db = CreateDb(out var conn);
        await using var _ = conn;

        Environment.SetEnvironmentVariable("SAKA_SUPERADMIN_PASSWORD", "Test-SuperAdmin-Pass!");
        await DatabaseSeeder.SeedAsync(db);

        var superAdmin = await db.Users.FirstOrDefaultAsync(u => u.Email == "superadmin@saka.local");
        Assert.NotNull(superAdmin);
        Assert.Equal("SUPERADMIN", superAdmin!.Role);
        Assert.True(SakaPasswordHasher.VerifyPassword("Test-SuperAdmin-Pass!", superAdmin.PasswordHash));

        Assert.True(await db.AccessGroups.AnyAsync(g => g.Code == "GROUP_SUPERADMIN"));
        Assert.True(await db.ModelAccessRules.AnyAsync(r => r.ModelName == "sales.order"));

        var moduleSvc = new ModuleStateService(db);
        Assert.True(await moduleSvc.IsModuleInstalledAsync(DatabaseSeeder.DefaultCompanyId, "sales"));
        Assert.True(await moduleSvc.IsModuleInstalledAsync(DatabaseSeeder.DefaultCompanyId, "purchase"));
        Assert.True(await moduleSvc.IsModuleInstalledAsync(DatabaseSeeder.DefaultCompanyId, "invoicing"));
        Assert.True(await moduleSvc.IsModuleInstalledAsync(DatabaseSeeder.DefaultCompanyId, "ai-chat"));
        Assert.False(await moduleSvc.IsModuleInstalledAsync(DatabaseSeeder.DefaultCompanyId, "accounting"));
        Assert.False(await moduleSvc.IsModuleInstalledAsync(DatabaseSeeder.DefaultCompanyId, "pos-basic"));
    }

    [Fact]
    public void ErpModuleCatalog_PlacesInvoicingAndAiChatInCore_AndAccountingInPrime()
    {
        var licenseSvc = new RsaLicenseService("");
        var installed = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "sales", "purchase", "invoicing", "ai-chat" };

        var catalog = ErpModuleCatalog.GetCatalog(licenseSvc, primePluginLoaded: false, installed);

        var invoicing = catalog.First(m => m.Id == "invoicing");
        var aiChat = catalog.First(m => m.Id == "ai-chat");
        var accounting = catalog.First(m => m.Id == "accounting");

        Assert.Equal("CORE", invoicing.Edition);
        Assert.True(invoicing.IsFreeInCore);
        Assert.True(invoicing.IsInstalled);

        Assert.Equal("CORE", aiChat.Edition);
        Assert.True(aiChat.IsFreeInCore);
        Assert.True(aiChat.IsInstalled);

        Assert.Equal("PRIME", accounting.Edition);
        Assert.False(accounting.IsFreeInCore);
        Assert.False(accounting.IsActive);
        Assert.False(accounting.IsInstalled);
    }

    [Fact]
    public async Task DatabaseManager_CreatesCleanOrDemoDatabase_AndBlocksTraversal()
    {
        var tmpDir = Path.Combine(Path.GetTempPath(), $"saka-dbmgr-{Guid.NewGuid():N}");
        try
        {
            var mgr = new SqliteDatabaseManagerService(tmpDir, "saka_master_2026", () => "saka_demo");
            Assert.False(mgr.IsValidDbName("../evil"));

            await mgr.CreateDatabaseAsync(new CreateDatabaseRequest(
                "saka_master_2026", "clean_erp", "PT Clean", "root@clean.local", "Clean@2026!", LoadDemoData: false));
            await mgr.CreateDatabaseAsync(new CreateDatabaseRequest(
                "saka_master_2026", "demo_erp", "PT Demo", "root@demo.local", "Demo@2026!", LoadDemoData: true));

            var list = mgr.ListDatabases();
            Assert.Contains(list, d => d.Name == "clean_erp" && !d.HasDemoData);
            Assert.Contains(list, d => d.Name == "demo_erp" && d.HasDemoData);

            // Verify clean_erp has 0 sales orders while demo_erp has seeded sales orders
            using var cleanDb = new SakaDbContext(new DbContextOptionsBuilder<SakaDbContext>().UseSqlite(mgr.GetSqliteConnectionString("clean_erp")).Options);
            using var demoDb = new SakaDbContext(new DbContextOptionsBuilder<SakaDbContext>().UseSqlite(mgr.GetSqliteConnectionString("demo_erp")).Options);
            Assert.Equal(0, await cleanDb.SalesOrders.CountAsync());
            Assert.True(await demoDb.SalesOrders.CountAsync() >= 2);
        }
        finally
        {
            if (Directory.Exists(tmpDir)) Directory.Delete(tmpDir, recursive: true);
        }
    }
}
