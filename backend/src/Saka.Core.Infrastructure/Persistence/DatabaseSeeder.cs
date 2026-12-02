using Microsoft.EntityFrameworkCore;
using Saka.Modules.Accounting.Domain;
using Saka.SharedKernel.Security;

namespace Saka.Core.Infrastructure.Persistence;

public static class DatabaseSeeder
{
    public static readonly Guid DefaultCompanyId = Guid.Parse("01930000-0000-7000-8000-000000000001");
    public static readonly Guid SecondCompanyId = Guid.Parse("01930000-0000-7000-8000-000000000002");

    // Hanya modul Core gratis (Sales, Purchase, Inventory, Invoicing, CRM, Apps, Settings)
    // Accounting (Full EE) dipindahkan ke SAKA Prime!
    private static readonly string[] DefaultInstalledModules =
    [
        "sales",
        "purchase",
        "inventory",
        "invoicing",
        "crm",
        "ai-chat",
        "addons",
        "settings"
    ];

    /// <summary>Extra demo data generator, registered by the accounting module (runs once, on new demo databases).</summary>
    public static Func<SakaDbContext, CancellationToken, Task>? DemoExtender { get; set; }

    public static Task SeedAsync(SakaDbContext db, CancellationToken ct = default) =>
        SeedDatabaseAsync(db, loadDemoData: true, ct: ct);

    public static async Task SeedDatabaseAsync(
        SakaDbContext db,
        bool loadDemoData,
        string? customCompanyName = null,
        string? customAdminEmail = null,
        string? customAdminPassword = null,
        CancellationToken ct = default)
    {
        await db.Database.EnsureCreatedAsync(ct);
        // additive upgrade (new tables/columns) for databases created by an older version
        var upgrade = await SchemaUpgrader.UpgradeAsync(db, ct);
        if (upgrade.CreatedTables.Count + upgrade.AddedColumns.Count > 0)
            Console.WriteLine($"[SAKA] Schema upgrade: +tables [{string.Join(", ", upgrade.CreatedTables)}] +columns [{string.Join(", ", upgrade.AddedColumns)}]");
        await db.BackfillRecIdsAsync(ct);

        if (db.Database.IsSqlite())
        {
            await db.Database.ExecuteSqlRawAsync("""
                CREATE TABLE IF NOT EXISTS "installed_modules" (
                    "Id" TEXT NOT NULL CONSTRAINT "PK_installed_modules" PRIMARY KEY,
                    "CompanyId" TEXT NOT NULL,
                    "ModuleId" TEXT NOT NULL,
                    "IsInstalled" INTEGER NOT NULL,
                    "Version" TEXT NOT NULL,
                    "InstalledBy" TEXT NULL,
                    "InstalledAt" INTEGER NOT NULL
                );
                CREATE UNIQUE INDEX IF NOT EXISTS "IX_installed_modules_CompanyId_ModuleId"
                ON "installed_modules" ("CompanyId", "ModuleId");
                """, ct);
        }

        if (!await db.Companies.AnyAsync(ct))
        {
            await SeedBootstrapAndOptionalDemoAsync(
                db, loadDemoData, customCompanyName, customAdminEmail, customAdminPassword, ct);
            // a full year of demo business (set by the accounting module); only for a brand-new demo database
            if (loadDemoData && DemoExtender is not null) await DemoExtender(db, ct);
        }

        // Idempotent ensure AccessGroups & InstalledModules
        await EnsureDefaultGroupsAsync(db, ct);

        var companyIds = await db.Companies.Select(c => c.Id).ToListAsync(ct);
        foreach (var compId in companyIds)
        {
            var existingModuleIds = await db.InstalledModules
                .Where(m => m.CompanyId == compId)
                .Select(m => m.ModuleId)
                .ToListAsync(ct);

            foreach (var modId in DefaultInstalledModules)
            {
                if (!existingModuleIds.Contains(modId))
                {
                    db.InstalledModules.Add(new InstalledModule
                    {
                        CompanyId = compId,
                        ModuleId = modId,
                        IsInstalled = true,
                        Version = "1.0.0"
                    });
                }
            }
        }
        await db.SaveChangesAsync(ct);
    }

    private static async Task EnsureDefaultGroupsAsync(SakaDbContext db, CancellationToken ct)
    {
        var firstCompanyId = await db.Companies.Select(c => c.Id).FirstOrDefaultAsync(ct);
        if (firstCompanyId == Guid.Empty) return;

        if (await db.AccessGroups.AnyAsync(g => g.CompanyId == firstCompanyId, ct))
            return;

        var groups = new List<(string Code, string Name, string Cat, string Perms, bool Sys, (string Model, bool R, bool W, bool C, bool D)[] Rules)>
        {
            ("GROUP_SUPERADMIN", "System / SuperAdmin", "Administration", "*", true, [
                ("sales.order", true, true, true, true),
                ("purchase.order", true, true, true, true),
                ("inventory.item", true, true, true, true),
                ("invoicing.invoice", true, true, true, true),
                ("commercial.partner", true, true, true, true),
                ("identity.user", true, true, true, true),
                ("platform.apps", true, true, true, true)
            ]),
            ("GROUP_SALES_MANAGER", "Sales / Administrator", "Sales",
                "sales.order.read,sales.order.write,sales.order.delete,sales.delivery.post,invoicing.invoice.read,invoicing.invoice.write,inventory.stock.read,partners.read,partners.write", false, [
                ("sales.order", true, true, true, true),
                ("invoicing.invoice", true, true, true, false),
                ("commercial.partner", true, true, true, true),
                ("inventory.item", true, false, false, false)
            ]),
            ("GROUP_PURCHASE_MANAGER", "Purchase / Administrator", "Supply Chain",
                "purchase.order.read,purchase.order.write,purchase.order.delete,purchase.receipt.post,invoicing.invoice.read,invoicing.invoice.write,inventory.stock.read,partners.read,partners.write", false, [
                ("purchase.order", true, true, true, true),
                ("invoicing.invoice", true, true, true, false),
                ("commercial.partner", true, true, true, false),
                ("inventory.item", true, false, false, false)
            ]),
            ("GROUP_INVENTORY_USER", "Inventory / User", "Supply Chain",
                "inventory.stock.read,inventory.stock.write,inventory.item.delete", false, [
                ("inventory.item", true, true, true, true),
                ("sales.order", true, false, false, false),
                ("purchase.order", true, false, false, false)
            ]),
            ("GROUP_INVOICING_BILLING", "Invoicing / Billing Officer", "Finance",
                "invoicing.invoice.read,invoicing.invoice.write,invoicing.invoice.delete,accounting.journal.read,accounting.journal.write,partners.read", false, [
                ("invoicing.invoice", true, true, true, true),
                ("commercial.partner", true, true, false, false)
            ])
        };

        foreach (var (code, name, cat, perms, sys, rules) in groups)
        {
            var gId = Guid.CreateVersion7();
            db.AccessGroups.Add(new AccessGroup
            {
                Id = gId,
                CompanyId = firstCompanyId,
                Code = code,
                Name = name,
                Category = cat,
                PermissionsCsv = perms,
                IsSystem = sys,
                Rules = rules.Select(r => new ModelAccessRule
                {
                    AccessGroupId = gId,
                    ModelName = r.Model,
                    CanRead = r.R,
                    CanWrite = r.W,
                    CanCreate = r.C,
                    CanDelete = r.D
                }).ToList()
            });
        }
        await db.SaveChangesAsync(ct);

        // Assign default user-group links
        var users = await db.Users.Where(u => u.CompanyId == firstCompanyId).ToListAsync(ct);
        var savedGroups = await db.AccessGroups.Where(g => g.CompanyId == firstCompanyId).ToDictionaryAsync(g => g.Code, g => g.Id, ct);
        foreach (var u in users)
        {
            string? targetCode = u.Role switch
            {
                "SUPERADMIN" or "ADMIN" => "GROUP_SUPERADMIN",
                "SALES_OFFICER" => "GROUP_SALES_MANAGER",
                "PURCHASE_OFFICER" => "GROUP_PURCHASE_MANAGER",
                _ => null
            };
            if (targetCode is not null && savedGroups.TryGetValue(targetCode, out var gid))
            {
                db.UserGroups.Add(new UserGroup { UserId = u.Id, AccessGroupId = gid });
            }
        }
        await db.SaveChangesAsync(ct);
    }

    private static async Task SeedBootstrapAndOptionalDemoAsync(
        SakaDbContext db,
        bool loadDemoData,
        string? customCompanyName,
        string? customAdminEmail,
        string? customAdminPassword,
        CancellationToken ct)
    {
        var company1 = new Company
        {
            Id = DefaultCompanyId,
            Code = "SAKA-JKT",
            Name = customCompanyName ?? "PT Maju Jaya Nusantara",
            TaxId = "01.234.567.8-011.000",
            BaseCurrency = "IDR",
            Edition = "CORE",
            Street = "Jl. Jend. Sudirman Kav. 52-53",
            City = "Jakarta Selatan",
            State = "DKI Jakarta",
            Zip = "12190",
            Country = "Indonesia",
            Phone = "+62 21 5555 0100",
            Email = "info@majujaya.example",
            Website = "https://majujaya.example"
        };

        var branch1 = new Branch
        {
            Id = Guid.Parse("01930000-0000-7000-8000-000000000011"),
            CompanyId = company1.Id,
            Code = "JKT-HQ",
            Name = "Kantor Pusat Jakarta",
            Address = "Jl. Jenderal Sudirman Kav. 52-53, Jakarta Selatan"
        };

        db.Companies.Add(company1);
        db.Branches.Add(branch1);

        var superAdminUser = new User
        {
            Id = Guid.Parse("01930000-0000-7000-8000-000000000100"),
            CompanyId = company1.Id,
            DefaultBranchId = branch1.Id,
            Email = string.IsNullOrWhiteSpace(customAdminEmail) ? SakaSecrets.Get("SAKA_SUPERADMIN_EMAIL", "superadmin@saka.local").ToLowerInvariant() : customAdminEmail.ToLowerInvariant(),
            FullName = "Super Administrator (Platform Root)",
            Role = "SUPERADMIN",
            PermissionsCsv = "*",
            PasswordHash = SakaPasswordHasher.HashPassword(
                string.IsNullOrWhiteSpace(customAdminPassword) ? SakaSecrets.GetSecret("SAKA_SUPERADMIN_PASSWORD") : customAdminPassword)
        };
        db.Users.Add(superAdminUser);

        // Chart of Accounts dasar (tetap dibuat di DB kosong maupun demo)
        var coaCash = new ChartOfAccount { Id = Guid.Parse("01930000-0000-7000-8000-000000000201"), CompanyId = company1.Id, Code = "1101-01", Name = "Kas & Bank Operasional", AccountType = "ASSET", IsReconcilable = true };
        var coaAr = new ChartOfAccount { Id = Guid.Parse("01930000-0000-7000-8000-000000000202"), CompanyId = company1.Id, Code = "1103-01", Name = "Piutang Usaha", AccountType = "ASSET", IsReconcilable = true };
        var coaInventory = new ChartOfAccount { Id = Guid.Parse("01930000-0000-7000-8000-000000000203"), CompanyId = company1.Id, Code = "1104-01", Name = "Persediaan Barang Dagang", AccountType = "ASSET" };
        var coaAp = new ChartOfAccount { Id = Guid.Parse("01930000-0000-7000-8000-000000000204"), CompanyId = company1.Id, Code = "2101-01", Name = "Hutang Usaha / Penerimaan Belum Difaktur", AccountType = "LIABILITY", IsReconcilable = true };
        var coaTaxOut = new ChartOfAccount { Id = Guid.Parse("01930000-0000-7000-8000-000000000205"), CompanyId = company1.Id, Code = "2103-01", Name = "PPN Keluaran (11%)", AccountType = "LIABILITY" };
        var coaEquity = new ChartOfAccount { Id = Guid.Parse("01930000-0000-7000-8000-000000000206"), CompanyId = company1.Id, Code = "3101-01", Name = "Modal Disetor", AccountType = "EQUITY" };
        var coaSales = new ChartOfAccount { Id = Guid.Parse("01930000-0000-7000-8000-000000000207"), CompanyId = company1.Id, Code = "4101-01", Name = "Pendapatan Penjualan", AccountType = "REVENUE" };
        var coaCogs = new ChartOfAccount { Id = Guid.Parse("01930000-0000-7000-8000-000000000208"), CompanyId = company1.Id, Code = "5101-01", Name = "Harga Pokok Penjualan (HPP)", AccountType = "EXPENSE" };
        db.ChartOfAccounts.AddRange(coaCash, coaAr, coaInventory, coaAp, coaTaxOut, coaEquity, coaSales, coaCogs);

        var whMain = new Warehouse
        {
            Id = Guid.Parse("01930000-0000-7000-8000-000000000301"),
            CompanyId = company1.Id,
            BranchId = branch1.Id,
            Code = "WH-JKT-01",
            Name = "Gudang Utama Jakarta"
        };
        db.Warehouses.Add(whMain);

        if (!loadDemoData)
        {
            await db.SaveChangesAsync(ct);
            return;
        }

        // === DATA DEMO LENGKAP (Jika LoadDemoData = true) ===
        var company2 = new Company
        {
            Id = SecondCompanyId,
            Code = "SAKA-SBY",
            Name = "PT Karya Timur Sentosa",
            TaxId = "02.888.123.4-611.000",
            BaseCurrency = "IDR",
            Edition = "CORE"
        };
        var branch2 = new Branch
        {
            Id = Guid.Parse("01930000-0000-7000-8000-000000000012"),
            CompanyId = company2.Id,
            Code = "SBY-CAB",
            Name = "Cabang Surabaya",
            Address = "Jl. Basuki Rahmat No. 88, Surabaya"
        };
        db.Companies.Add(company2);
        db.Branches.Add(branch2);

        const string adminPerms = "*";
        const string salesPerms = "ai.chat.use,sales.order.read,sales.order.write,sales.order.delete,sales.delivery.post,invoicing.invoice.read,invoicing.invoice.write,inventory.stock.read,partners.read,partners.write,accounting.journal.read";
        const string purchasePerms = "ai.chat.use,purchase.order.read,purchase.order.write,purchase.order.delete,purchase.receipt.post,invoicing.invoice.read,invoicing.invoice.write,inventory.stock.read,partners.read,partners.write,accounting.journal.read";

        db.Users.AddRange(
            new User
            {
                Id = Guid.Parse("01930000-0000-7000-8000-000000000101"),
                CompanyId = company1.Id,
                DefaultBranchId = branch1.Id,
                Email = "admin@saka.local",
                FullName = "Arif Pratama (Administrator)",
                Role = "ADMIN",
                PermissionsCsv = adminPerms,
                PasswordHash = SakaPasswordHasher.HashPassword(SakaSecrets.GetSecret("SAKA_DEMO_ADMIN_PASSWORD"))
            },
            new User
            {
                Id = Guid.Parse("01930000-0000-7000-8000-000000000102"),
                CompanyId = company1.Id,
                DefaultBranchId = branch1.Id,
                Email = "sales@saka.local",
                FullName = "Dewi Lestari (Sales Ops)",
                Role = "SALES_OFFICER",
                PermissionsCsv = salesPerms,
                PasswordHash = SakaPasswordHasher.HashPassword(SakaSecrets.GetSecret("SAKA_DEMO_SALES_PASSWORD"))
            },
            new User
            {
                Id = Guid.Parse("01930000-0000-7000-8000-000000000103"),
                CompanyId = company1.Id,
                DefaultBranchId = branch1.Id,
                Email = "purchase@saka.local",
                FullName = "Budi Santoso (Procurement)",
                Role = "PURCHASE_OFFICER",
                PermissionsCsv = purchasePerms,
                PasswordHash = SakaPasswordHasher.HashPassword(SakaSecrets.GetSecret("SAKA_DEMO_PURCHASE_PASSWORD"))
            },
            new User
            {
                Id = Guid.Parse("01930000-0000-7000-8000-000000000104"),
                CompanyId = company2.Id,
                DefaultBranchId = branch2.Id,
                Email = "sby@saka.local",
                FullName = "Rina Wijaya (Admin Surabaya)",
                Role = "ADMIN",
                PermissionsCsv = adminPerms,
                PasswordHash = SakaPasswordHasher.HashPassword(SakaSecrets.GetSecret("SAKA_DEMO_SBY_PASSWORD"))
            }
        );

        var itemLaptop = new Item { Id = Guid.Parse("01930000-0000-7000-8000-000000000401"), CompanyId = company1.Id, Sku = "SKU-001", Name = "Laptop Kerja Pro 14", ItemType = "STORABLE", Uom = "PCS", StandardCost = 11_500_000m, SalesPrice = 15_000_000m, InventoryAccountId = coaInventory.Id, CogsAccountId = coaCogs.Id };
        var itemMonitor = new Item { Id = Guid.Parse("01930000-0000-7000-8000-000000000402"), CompanyId = company1.Id, Sku = "SKU-009", Name = "Monitor 27 Inch 4K", ItemType = "STORABLE", Uom = "PCS", StandardCost = 3_200_000m, SalesPrice = 4_500_000m, InventoryAccountId = coaInventory.Id, CogsAccountId = coaCogs.Id };
        var itemRouter = new Item { Id = Guid.Parse("01930000-0000-7000-8000-000000000403"), CompanyId = company1.Id, Sku = "SKU-014", Name = "Router Enterprise Dual-WAN", ItemType = "STORABLE", Uom = "PCS", StandardCost = 1_800_000m, SalesPrice = 2_650_000m, InventoryAccountId = coaInventory.Id, CogsAccountId = coaCogs.Id };
        var itemDock = new Item { Id = Guid.Parse("01930000-0000-7000-8000-000000000404"), CompanyId = company1.Id, Sku = "SKU-021", Name = "USB-C Thunderbolt Dock", ItemType = "STORABLE", Uom = "PCS", StandardCost = 1_250_000m, SalesPrice = 1_950_000m, InventoryAccountId = coaInventory.Id, CogsAccountId = coaCogs.Id };
        var itemSwitch = new Item { Id = Guid.Parse("01930000-0000-7000-8000-000000000405"), CompanyId = company1.Id, Sku = "SKU-032", Name = "Managed PoE Switch 24-Port", ItemType = "STORABLE", Uom = "UNIT", StandardCost = 4_100_000m, SalesPrice = 5_800_000m, InventoryAccountId = coaInventory.Id, CogsAccountId = coaCogs.Id };
        db.Items.AddRange(itemLaptop, itemMonitor, itemRouter, itemDock, itemSwitch);

        db.StockBalances.AddRange(
            new StockBalance(company1.Id, whMain.Id, itemLaptop.Id, 25m, 11_500_000m),
            new StockBalance(company1.Id, whMain.Id, itemMonitor.Id, 40m, 3_200_000m),
            new StockBalance(company1.Id, whMain.Id, itemRouter.Id, 18m, 1_800_000m),
            new StockBalance(company1.Id, whMain.Id, itemDock.Id, 30m, 1_250_000m),
            new StockBalance(company1.Id, whMain.Id, itemSwitch.Id, 12m, 4_100_000m)
        );

        db.StockLedgers.AddRange(
            new StockLedger { CompanyId = company1.Id, WarehouseId = whMain.Id, ItemId = itemLaptop.Id, ReferenceType = "OPENING_BALANCE", ReferenceNo = "INIT-2026", QtyIn = 25m, UnitCost = 11_500_000m, BalanceQty = 25m },
            new StockLedger { CompanyId = company1.Id, WarehouseId = whMain.Id, ItemId = itemMonitor.Id, ReferenceType = "OPENING_BALANCE", ReferenceNo = "INIT-2026", QtyIn = 40m, UnitCost = 3_200_000m, BalanceQty = 40m },
            new StockLedger { CompanyId = company1.Id, WarehouseId = whMain.Id, ItemId = itemRouter.Id, ReferenceType = "OPENING_BALANCE", ReferenceNo = "INIT-2026", QtyIn = 18m, UnitCost = 1_800_000m, BalanceQty = 18m }
        );

        var custNusantara = new Partner { Id = Guid.Parse("01930000-0000-7000-8000-000000000501"), CompanyId = company1.Id, Code = "CUST-001", Name = "PT Nusantara Abadi", Email = "procurement@nusantara-abadi.co.id", Phone = "+62-21-555-0101", IsCustomer = true, CreditLimit = 500_000_000m, PaymentTermsDays = 30 };
        var custGaruda = new Partner { Id = Guid.Parse("01930000-0000-7000-8000-000000000503"), CompanyId = company1.Id, Code = "CUST-002", Name = "CV Garuda Solusi Digital", Email = "finance@garudatech.id", Phone = "+62-21-555-0188", IsCustomer = true, CreditLimit = 250_000_000m, PaymentTermsDays = 14 };
        var suppBintang = new Partner { Id = Guid.Parse("01930000-0000-7000-8000-000000000502"), CompanyId = company1.Id, Code = "SUPP-001", Name = "PT Bintang Distribusi Teknologi", Email = "sales@bintangtech.co.id", Phone = "+62-21-555-0209", IsSupplier = true, CreditLimit = 1_000_000_000m, PaymentTermsDays = 14 };
        var suppSamudra = new Partner { Id = Guid.Parse("01930000-0000-7000-8000-000000000504"), CompanyId = company1.Id, Code = "SUPP-002", Name = "PT Samudra Perangkat Keras", Email = "order@samudra-hw.co.id", Phone = "+62-21-555-0299", IsSupplier = true, CreditLimit = 750_000_000m, PaymentTermsDays = 30 };
        db.Partners.AddRange(custNusantara, custGaruda, suppBintang, suppSamudra);

        // Demo Journals & Invoices
        decimal openingInvValue = (25m * 11_500_000m) + (40m * 3_200_000m) + (18m * 1_800_000m) + (30m * 1_250_000m) + (12m * 4_100_000m);
        decimal openingCashValue = 250_000_000m;

        var openingJournal = new JournalEntry(company1.Id, branch1.Id, "JRN-OPEN-2026", new DateOnly(2026, 12, 1), "INIT-2026", superAdminUser.Id, "Saldo Awal Kas, Persediaan & Modal Disetor");
        openingJournal.AddLine(coaCash.Id, openingCashValue, 0m, "Saldo Awal Kas & Bank");
        openingJournal.AddLine(coaInventory.Id, openingInvValue, 0m, "Saldo Awal Persediaan");
        openingJournal.AddLine(coaEquity.Id, 0m, openingCashValue + openingInvValue, "Modal Awal Disetor");
        openingJournal.Post();

        var arSeedJournal = new JournalEntry(company1.Id, branch1.Id, "JRN-INV-2026-0098", new DateOnly(2026, 11, 25), "INV/2026/11/0098", superAdminUser.Id, "Faktur Penjualan PT Nusantara Abadi");
        arSeedJournal.AddLine(coaAr.Id, 49_950_000m, 0m, "Piutang INV/2026/11/0098");
        arSeedJournal.AddLine(coaSales.Id, 0m, 45_000_000m, "Pendapatan Penjualan");
        arSeedJournal.AddLine(coaTaxOut.Id, 0m, 4_950_000m, "PPN Keluaran 11%");
        arSeedJournal.Post();

        db.JournalEntries.AddRange(openingJournal, arSeedJournal);

        db.Invoices.AddRange(
            new Invoice { CompanyId = company1.Id, BranchId = branch1.Id, PartnerId = custNusantara.Id, InvoiceType = "OUT_INVOICE", InvoiceNumber = "INV/2026/11/0098", InvoiceDate = new DateOnly(2026, 11, 25), DueDate = new DateOnly(2026, 12, 25), Subtotal = 45_000_000m, TaxAmount = 4_950_000m, GrandTotal = 49_950_000m, Status = "POSTED", SourceDocument = "SO/2026/11/0098", JournalEntryId = arSeedJournal.Id, AmountResidual = 49_950_000m },
            new Invoice { CompanyId = company1.Id, BranchId = branch1.Id, PartnerId = custGaruda.Id, InvoiceType = "OUT_INVOICE", InvoiceNumber = "INV/2026/11/0099", InvoiceDate = new DateOnly(2026, 11, 20), DueDate = new DateOnly(2026, 12, 4), Subtotal = 15_000_000m, TaxAmount = 1_650_000m, GrandTotal = 16_650_000m, Status = "PAID", SourceDocument = "SO/2026/11/0099", PaymentState = "paid" },
            new Invoice { CompanyId = company1.Id, BranchId = branch1.Id, PartnerId = suppBintang.Id, InvoiceType = "IN_INVOICE", InvoiceNumber = "BILL/2026/11/0041", InvoiceDate = new DateOnly(2026, 11, 28), DueDate = new DateOnly(2026, 12, 12), Subtotal = 18_000_000m, TaxAmount = 1_980_000m, GrandTotal = 19_980_000m, Status = "DRAFT", SourceDocument = "PO/2026/11/0041" }
        );

        // Demo Sales Orders (CONFIRMED + DRAFT)
        var so1Id = Guid.Parse("01930000-0000-7000-8000-000000000601");
        var so1 = new SalesOrder
        {
            Id = so1Id, CompanyId = company1.Id, BranchId = branch1.Id, WarehouseId = whMain.Id, PartnerId = custNusantara.Id,
            OrderNumber = "SO/2026/12/0001", OrderDate = new DateOnly(2026, 12, 1), Status = "CONFIRMED",
            Subtotal = 97_500_000m, TaxAmount = 10_725_000m, GrandTotal = 108_225_000m,
            Lines =
            [
                new SalesOrderLine { SalesOrderId = so1Id, ItemId = itemLaptop.Id, Qty = 5m, UnitPrice = 15_000_000m, Subtotal = 75_000_000m },
                new SalesOrderLine { SalesOrderId = so1Id, ItemId = itemMonitor.Id, Qty = 5m, UnitPrice = 4_500_000m, Subtotal = 22_500_000m }
            ]
        };
        var do1Id = Guid.Parse("01930000-0000-7000-8000-000000000701");
        var do1 = new DeliveryOrder
        {
            Id = do1Id, CompanyId = company1.Id, BranchId = branch1.Id, WarehouseId = whMain.Id, SalesOrderId = so1Id,
            Number = "DO/2026/12/0001", DeliveryDate = new DateOnly(2026, 12, 1), Status = "DRAFT",
            Items =
            [
                new DeliveryOrderLine { DeliveryOrderId = do1Id, ItemId = itemLaptop.Id, ItemName = itemLaptop.Name, Qty = 5m, InventoryAccountId = coaInventory.Id, CogsAccountId = coaCogs.Id },
                new DeliveryOrderLine { DeliveryOrderId = do1Id, ItemId = itemMonitor.Id, ItemName = itemMonitor.Name, Qty = 5m, InventoryAccountId = coaInventory.Id, CogsAccountId = coaCogs.Id }
            ]
        };

        var so2Id = Guid.Parse("01930000-0000-7000-8000-000000000602");
        var so2 = new SalesOrder
        {
            Id = so2Id, CompanyId = company1.Id, BranchId = branch1.Id, WarehouseId = whMain.Id, PartnerId = custGaruda.Id,
            OrderNumber = "SO/2026/12/0002", OrderDate = new DateOnly(2026, 12, 1), Status = "DRAFT",
            Subtotal = 17_400_000m, TaxAmount = 1_914_000m, GrandTotal = 19_314_000m,
            Lines =
            [
                new SalesOrderLine { SalesOrderId = so2Id, ItemId = itemSwitch.Id, Qty = 3m, UnitPrice = 5_800_000m, Subtotal = 17_400_000m }
            ]
        };
        db.SalesOrders.AddRange(so1, so2);
        db.DeliveryOrders.Add(do1);

        // Demo Purchase Orders
        var po1Id = Guid.Parse("01930000-0000-7000-8000-000000000801");
        var po1 = new PurchaseOrder
        {
            Id = po1Id, CompanyId = company1.Id, BranchId = branch1.Id, WarehouseId = whMain.Id, PartnerId = suppBintang.Id,
            OrderNumber = "PO/2026/12/0001", OrderDate = new DateOnly(2026, 12, 1), Status = "CONFIRMED",
            Subtotal = 36_000_000m, TaxAmount = 3_960_000m, GrandTotal = 39_960_000m,
            Lines =
            [
                new PurchaseOrderLine { PurchaseOrderId = po1Id, ItemId = itemRouter.Id, Qty = 20m, UnitCost = 1_800_000m, Subtotal = 36_000_000m }
            ]
        };
        var gr1Id = Guid.Parse("01930000-0000-7000-8000-000000000901");
        var gr1 = new GoodsReceipt
        {
            Id = gr1Id, CompanyId = company1.Id, BranchId = branch1.Id, WarehouseId = whMain.Id, PurchaseOrderId = po1Id,
            Number = "GR/2026/12/0001", ReceiptDate = new DateOnly(2026, 12, 1), Status = "DRAFT",
            Items =
            [
                new GoodsReceiptLine { GoodsReceiptId = gr1Id, ItemId = itemRouter.Id, ItemName = itemRouter.Name, Qty = 20m, UnitCost = 1_800_000m, InventoryAccountId = coaInventory.Id, AccruedPayableAccountId = coaAp.Id }
            ]
        };

        var po2Id = Guid.Parse("01930000-0000-7000-8000-000000000802");
        var po2 = new PurchaseOrder
        {
            Id = po2Id, CompanyId = company1.Id, BranchId = branch1.Id, WarehouseId = whMain.Id, PartnerId = suppSamudra.Id,
            OrderNumber = "PO/2026/12/0002", OrderDate = new DateOnly(2026, 12, 1), Status = "DRAFT",
            Subtotal = 12_500_000m, TaxAmount = 1_375_000m, GrandTotal = 13_875_000m,
            Lines =
            [
                new PurchaseOrderLine { PurchaseOrderId = po2Id, ItemId = itemDock.Id, Qty = 10m, UnitCost = 1_250_000m, Subtotal = 12_500_000m }
            ]
        };
        db.PurchaseOrders.AddRange(po1, po2);
        db.GoodsReceipts.Add(gr1);

        await db.SaveChangesAsync(ct);
    }
}
