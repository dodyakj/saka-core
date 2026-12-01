using Microsoft.EntityFrameworkCore;
using Saka.Modules.Accounting.Domain;
using Saka.SharedKernel.Security;

namespace Saka.Core.Infrastructure.Persistence;

public static class DatabaseSeeder
{
    public static readonly Guid DefaultCompanyId = Guid.Parse("01930000-0000-7000-8000-000000000001");
    public static readonly Guid SecondCompanyId = Guid.Parse("01930000-0000-7000-8000-000000000002");

    public static async Task SeedAsync(SakaDbContext db, CancellationToken ct = default)
    {
        await db.Database.EnsureCreatedAsync(ct);

        if (await db.Companies.AnyAsync(ct))
            return;

        // 1. Companies & Branches
        var company1 = new Company
        {
            Id = DefaultCompanyId,
            Code = "SAKA-JKT",
            Name = "PT Maju Jaya Nusantara",
            TaxId = "01.234.567.8-011.000",
            BaseCurrency = "IDR",
            Edition = "CORE"
        };

        var company2 = new Company
        {
            Id = SecondCompanyId,
            Code = "SAKA-SBY",
            Name = "PT Karya Timur Sentosa",
            TaxId = "02.888.123.4-611.000",
            BaseCurrency = "IDR",
            Edition = "CORE"
        };

        var branch1 = new Branch
        {
            Id = Guid.Parse("01930000-0000-7000-8000-000000000011"),
            CompanyId = company1.Id,
            Code = "JKT-HQ",
            Name = "Kantor Pusat Jakarta",
            Address = "Jl. Jenderal Sudirman Kav. 52-53, Jakarta Selatan"
        };

        var branch2 = new Branch
        {
            Id = Guid.Parse("01930000-0000-7000-8000-000000000012"),
            CompanyId = company2.Id,
            Code = "SBY-CAB",
            Name = "Cabang Surabaya",
            Address = "Jl. Basuki Rahmat No. 88, Surabaya"
        };

        db.Companies.AddRange(company1, company2);
        db.Branches.AddRange(branch1, branch2);

        // 2. Users (PBKDF2-SHA512 hashed)
        const string adminPerms = "*";
        const string salesPerms = "sales.order.read,sales.order.write,sales.delivery.post,inventory.stock.read,partners.read,partners.write,accounting.journal.read";
        const string purchasePerms = "purchase.order.read,purchase.order.write,purchase.receipt.post,inventory.stock.read,partners.read,partners.write,accounting.journal.read";

        var adminUser = new User
        {
            Id = Guid.Parse("01930000-0000-7000-8000-000000000101"),
            CompanyId = company1.Id,
            DefaultBranchId = branch1.Id,
            Email = "admin@saka.local",
            FullName = "Arif Pratama (Administrator)",
            Role = "ADMIN",
            PermissionsCsv = adminPerms,
            PasswordHash = SakaPasswordHasher.HashPassword("Admin@Saka2026!")
        };

        var salesUser = new User
        {
            Id = Guid.Parse("01930000-0000-7000-8000-000000000102"),
            CompanyId = company1.Id,
            DefaultBranchId = branch1.Id,
            Email = "sales@saka.local",
            FullName = "Dewi Lestari (Sales Ops)",
            Role = "SALES_OFFICER",
            PermissionsCsv = salesPerms,
            PasswordHash = SakaPasswordHasher.HashPassword("Sales@Saka2026!")
        };

        var purchaseUser = new User
        {
            Id = Guid.Parse("01930000-0000-7000-8000-000000000103"),
            CompanyId = company1.Id,
            DefaultBranchId = branch1.Id,
            Email = "purchase@saka.local",
            FullName = "Budi Santoso (Procurement)",
            Role = "PURCHASE_OFFICER",
            PermissionsCsv = purchasePerms,
            PasswordHash = SakaPasswordHasher.HashPassword("Purchase@Saka2026!")
        };

        var company2User = new User
        {
            Id = Guid.Parse("01930000-0000-7000-8000-000000000104"),
            CompanyId = company2.Id,
            DefaultBranchId = branch2.Id,
            Email = "sby@saka.local",
            FullName = "Rina Wijaya (Admin Surabaya)",
            Role = "ADMIN",
            PermissionsCsv = adminPerms,
            PasswordHash = SakaPasswordHasher.HashPassword("Sby@Saka2026!")
        };

        db.Users.AddRange(adminUser, salesUser, purchaseUser, company2User);

        // 3. Chart of Accounts (Company 1)
        var coaCash = new ChartOfAccount { Id = Guid.Parse("01930000-0000-7000-8000-000000000201"), CompanyId = company1.Id, Code = "1101-01", Name = "Kas & Bank Operasional", AccountType = "ASSET", IsReconcilable = true };
        var coaAr = new ChartOfAccount { Id = Guid.Parse("01930000-0000-7000-8000-000000000202"), CompanyId = company1.Id, Code = "1103-01", Name = "Piutang Usaha", AccountType = "ASSET", IsReconcilable = true };
        var coaInventory = new ChartOfAccount { Id = Guid.Parse("01930000-0000-7000-8000-000000000203"), CompanyId = company1.Id, Code = "1104-01", Name = "Persediaan Barang Dagang", AccountType = "ASSET" };
        var coaAp = new ChartOfAccount { Id = Guid.Parse("01930000-0000-7000-8000-000000000204"), CompanyId = company1.Id, Code = "2101-01", Name = "Hutang Usaha / Penerimaan Belum Difaktur", AccountType = "LIABILITY", IsReconcilable = true };
        var coaTaxOut = new ChartOfAccount { Id = Guid.Parse("01930000-0000-7000-8000-000000000205"), CompanyId = company1.Id, Code = "2103-01", Name = "PPN Keluaran (11%)", AccountType = "LIABILITY" };
        var coaEquity = new ChartOfAccount { Id = Guid.Parse("01930000-0000-7000-8000-000000000206"), CompanyId = company1.Id, Code = "3101-01", Name = "Modal Disetor", AccountType = "EQUITY" };
        var coaSales = new ChartOfAccount { Id = Guid.Parse("01930000-0000-7000-8000-000000000207"), CompanyId = company1.Id, Code = "4101-01", Name = "Pendapatan Penjualan", AccountType = "REVENUE" };
        var coaCogs = new ChartOfAccount { Id = Guid.Parse("01930000-0000-7000-8000-000000000208"), CompanyId = company1.Id, Code = "5101-01", Name = "Harga Pokok Penjualan (HPP)", AccountType = "EXPENSE" };

        db.ChartOfAccounts.AddRange(coaCash, coaAr, coaInventory, coaAp, coaTaxOut, coaEquity, coaSales, coaCogs);

        // 4. Warehouses & Items
        var whMain = new Warehouse
        {
            Id = Guid.Parse("01930000-0000-7000-8000-000000000301"),
            CompanyId = company1.Id,
            BranchId = branch1.Id,
            Code = "WH-JKT-01",
            Name = "Gudang Utama Jakarta"
        };
        db.Warehouses.Add(whMain);

        var itemLaptop = new Item
        {
            Id = Guid.Parse("01930000-0000-7000-8000-000000000401"),
            CompanyId = company1.Id,
            Sku = "SKU-001",
            Name = "Laptop Kerja Pro 14",
            ItemType = "STORABLE",
            Uom = "PCS",
            CostingMethod = "AVERAGE",
            StandardCost = 11_500_000m,
            SalesPrice = 15_000_000m,
            InventoryAccountId = coaInventory.Id,
            CogsAccountId = coaCogs.Id
        };
        var itemMonitor = new Item
        {
            Id = Guid.Parse("01930000-0000-7000-8000-000000000402"),
            CompanyId = company1.Id,
            Sku = "SKU-009",
            Name = "Monitor 27 Inch 4K",
            ItemType = "STORABLE",
            Uom = "PCS",
            CostingMethod = "AVERAGE",
            StandardCost = 3_200_000m,
            SalesPrice = 4_500_000m,
            InventoryAccountId = coaInventory.Id,
            CogsAccountId = coaCogs.Id
        };
        var itemRouter = new Item
        {
            Id = Guid.Parse("01930000-0000-7000-8000-000000000403"),
            CompanyId = company1.Id,
            Sku = "SKU-014",
            Name = "Router Enterprise Dual-WAN",
            ItemType = "STORABLE",
            Uom = "PCS",
            CostingMethod = "AVERAGE",
            StandardCost = 1_800_000m,
            SalesPrice = 2_650_000m,
            InventoryAccountId = coaInventory.Id,
            CogsAccountId = coaCogs.Id
        };
        db.Items.AddRange(itemLaptop, itemMonitor, itemRouter);

        var sb1 = new StockBalance(company1.Id, whMain.Id, itemLaptop.Id, 25m, 11_500_000m);
        var sb2 = new StockBalance(company1.Id, whMain.Id, itemMonitor.Id, 40m, 3_200_000m);
        var sb3 = new StockBalance(company1.Id, whMain.Id, itemRouter.Id, 18m, 1_800_000m);
        db.StockBalances.AddRange(sb1, sb2, sb3);

        db.StockLedgers.AddRange(
            new StockLedger { CompanyId = company1.Id, WarehouseId = whMain.Id, ItemId = itemLaptop.Id, ReferenceType = "OPENING_BALANCE", ReferenceNo = "INIT-2026", QtyIn = 25m, UnitCost = 11_500_000m, BalanceQty = 25m },
            new StockLedger { CompanyId = company1.Id, WarehouseId = whMain.Id, ItemId = itemMonitor.Id, ReferenceType = "OPENING_BALANCE", ReferenceNo = "INIT-2026", QtyIn = 40m, UnitCost = 3_200_000m, BalanceQty = 40m },
            new StockLedger { CompanyId = company1.Id, WarehouseId = whMain.Id, ItemId = itemRouter.Id, ReferenceType = "OPENING_BALANCE", ReferenceNo = "INIT-2026", QtyIn = 18m, UnitCost = 1_800_000m, BalanceQty = 18m }
        );

        // 5. Partners (Customers & Suppliers)
        var custNusantara = new Partner
        {
            Id = Guid.Parse("01930000-0000-7000-8000-000000000501"),
            CompanyId = company1.Id,
            Code = "CUST-001",
            Name = "PT Nusantara Abadi",
            Email = "procurement@nusantara-abadi.co.id",
            Phone = "+62-21-555-0101",
            IsCustomer = true,
            CreditLimit = 500_000_000m,
            PaymentTermsDays = 30
        };
        var suppBintang = new Partner
        {
            Id = Guid.Parse("01930000-0000-7000-8000-000000000502"),
            CompanyId = company1.Id,
            Code = "SUPP-001",
            Name = "PT Bintang Distribusi Teknologi",
            Email = "sales@bintangtech.co.id",
            Phone = "+62-21-555-0209",
            IsSupplier = true,
            CreditLimit = 1_000_000_000m,
            PaymentTermsDays = 14
        };
        db.Partners.AddRange(custNusantara, suppBintang);

        // 6. Opening Journal Entry
        decimal openingInvValue = (25m * 11_500_000m) + (40m * 3_200_000m) + (18m * 1_800_000m);
        var openingJournal = new JournalEntry(
            company1.Id,
            branch1.Id,
            "JRN-OPEN-2026",
            new DateOnly(2026, 12, 1),
            "INIT-2026",
            adminUser.Id,
            "Saldo Awal Persediaan & Modal"
        );
        openingJournal.AddLine(coaInventory.Id, openingInvValue, 0m, "Saldo Awal Persediaan");
        openingJournal.AddLine(coaEquity.Id, 0m, openingInvValue, "Modal Awal Persediaan");
        openingJournal.Post();
        db.JournalEntries.Add(openingJournal);

        // 7. Sample Sales Order & Delivery Order (Ready to post or inspect)
        var so1 = new SalesOrder
        {
            Id = Guid.Parse("01930000-0000-7000-8000-000000000601"),
            CompanyId = company1.Id,
            BranchId = branch1.Id,
            WarehouseId = whMain.Id,
            PartnerId = custNusantara.Id,
            OrderNumber = "SO/2026/12/0001",
            OrderDate = new DateOnly(2026, 12, 1),
            Status = "CONFIRMED",
            Subtotal = 97_500_000m,
            TaxAmount = 10_725_000m,
            GrandTotal = 108_225_000m,
            Lines =
            [
                new SalesOrderLine { SalesOrderId = Guid.Parse("01930000-0000-7000-8000-000000000601"), ItemId = itemLaptop.Id, Qty = 5m, UnitPrice = 15_000_000m, Subtotal = 75_000_000m },
                new SalesOrderLine { SalesOrderId = Guid.Parse("01930000-0000-7000-8000-000000000601"), ItemId = itemMonitor.Id, Qty = 5m, UnitPrice = 4_500_000m, Subtotal = 22_500_000m }
            ]
        };

        var do1 = new DeliveryOrder
        {
            Id = Guid.Parse("01930000-0000-7000-8000-000000000701"),
            CompanyId = company1.Id,
            BranchId = branch1.Id,
            WarehouseId = whMain.Id,
            SalesOrderId = so1.Id,
            Number = "DO/2026/12/0001",
            DeliveryDate = new DateOnly(2026, 12, 1),
            Status = "DRAFT",
            Items =
            [
                new DeliveryOrderLine { DeliveryOrderId = Guid.Parse("01930000-0000-7000-8000-000000000701"), ItemId = itemLaptop.Id, ItemName = itemLaptop.Name, Qty = 5m, InventoryAccountId = coaInventory.Id, CogsAccountId = coaCogs.Id },
                new DeliveryOrderLine { DeliveryOrderId = Guid.Parse("01930000-0000-7000-8000-000000000701"), ItemId = itemMonitor.Id, ItemName = itemMonitor.Name, Qty = 5m, InventoryAccountId = coaInventory.Id, CogsAccountId = coaCogs.Id }
            ]
        };
        db.SalesOrders.Add(so1);
        db.DeliveryOrders.Add(do1);

        // 8. Sample Purchase Order & Draft Goods Receipt
        var po1 = new PurchaseOrder
        {
            Id = Guid.Parse("01930000-0000-7000-8000-000000000801"),
            CompanyId = company1.Id,
            BranchId = branch1.Id,
            WarehouseId = whMain.Id,
            PartnerId = suppBintang.Id,
            OrderNumber = "PO/2026/12/0001",
            OrderDate = new DateOnly(2026, 12, 1),
            Status = "CONFIRMED",
            Subtotal = 36_000_000m,
            TaxAmount = 3_960_000m,
            GrandTotal = 39_960_000m,
            Lines =
            [
                new PurchaseOrderLine { PurchaseOrderId = Guid.Parse("01930000-0000-7000-8000-000000000801"), ItemId = itemRouter.Id, Qty = 20m, UnitCost = 1_800_000m, Subtotal = 36_000_000m }
            ]
        };

        var gr1 = new GoodsReceipt
        {
            Id = Guid.Parse("01930000-0000-7000-8000-000000000901"),
            CompanyId = company1.Id,
            BranchId = branch1.Id,
            WarehouseId = whMain.Id,
            PurchaseOrderId = po1.Id,
            Number = "GR/2026/12/0001",
            ReceiptDate = new DateOnly(2026, 12, 1),
            Status = "DRAFT",
            Items =
            [
                new GoodsReceiptLine { GoodsReceiptId = Guid.Parse("01930000-0000-7000-8000-000000000901"), ItemId = itemRouter.Id, ItemName = itemRouter.Name, Qty = 20m, UnitCost = 1_800_000m, InventoryAccountId = coaInventory.Id, AccruedPayableAccountId = coaAp.Id }
            ]
        };
        db.PurchaseOrders.Add(po1);
        db.GoodsReceipts.Add(gr1);

        await db.SaveChangesAsync(ct);
    }
}
