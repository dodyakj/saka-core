using System.ComponentModel.DataAnnotations;
using Saka.SharedKernel.Orm;

namespace Saka.Core.Infrastructure.Persistence;

/// <summary>Entity with a short numeric ID next to its UUID primary key.</summary>
public interface IHasRecId
{
    int RecId { get; set; }
}

// ==========================================
// 1. IDENTITY & MULTI-TENANCY
// ==========================================
[SakaModel("res.company", "Company")]
public sealed class Company
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? TaxId { get; set; }
    public string BaseCurrency { get; set; } = "IDR";
    public string Edition { get; set; } = "CORE";
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;

    // Company profile (Settings → Companies)
    public string? Street { get; set; }
    public string? Street2 { get; set; }
    public string? City { get; set; }
    public string? State { get; set; }
    public string? Zip { get; set; }
    public string? Country { get; set; } = "Indonesia";
    public string? Phone { get; set; }
    public string? Mobile { get; set; }
    public string? Email { get; set; }
    public string? Website { get; set; }
    public string? CompanyRegistry { get; set; }
    public string? ReportFooter { get; set; }
    /// <summary>Logo as data URL (PNG / JPEG / WebP, max ~300 KB). SVG is not accepted.</summary>
    public string? Logo { get; set; }
}

[SakaModel("res.branch", "Branch")]
public sealed class Branch
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Address { get; set; }
}

[SakaModel("res.users", "User", RecName = "FullName")]
public sealed class User
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    public Guid DefaultBranchId { get; set; }
    public string Email { get; set; } = string.Empty;
    [Char(Technical = true)]
    public string PasswordHash { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public string Role { get; set; } = "USER";
    [Char(Technical = true)]
    public string PermissionsCsv { get; set; } = string.Empty;
    public bool IsActive { get; set; } = true;
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

[SakaModel("saka.audit.log", "Audit Log", RecName = nameof(Action), Order = "CreatedAt desc", ReadPermission = "audit.read")]
public sealed class AuditLog
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    public Guid? UserId { get; set; }
    public string Action { get; set; } = string.Empty;
    public string EntityName { get; set; } = string.Empty;
    public string EntityId { get; set; } = string.Empty;
    public string? Detail { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class InstalledModule
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    public string ModuleId { get; set; } = string.Empty;
    public bool IsInstalled { get; set; } = true;
    public string Version { get; set; } = "1.0.0";
    public Guid? InstalledBy { get; set; }
    public DateTimeOffset InstalledAt { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class AccessGroup
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Category { get; set; } = "Operations";
    public string PermissionsCsv { get; set; } = string.Empty;
    public bool IsSystem { get; set; }
    public List<ModelAccessRule> Rules { get; set; } = [];
}

public sealed class ModelAccessRule
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid AccessGroupId { get; set; }
    public string ModelName { get; set; } = string.Empty; // e.g. sales.order, purchase.order, inventory.item, invoicing.invoice, commercial.partner
    public bool CanRead { get; set; } = true;
    public bool CanWrite { get; set; }
    public bool CanCreate { get; set; }
    public bool CanDelete { get; set; }
}

public sealed class UserGroup
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid UserId { get; set; }
    public Guid AccessGroupId { get; set; }
}

// ==========================================
// 2. INVENTORY & WAREHOUSE
// ==========================================
[SakaModel("product.product", "Product", CodeField = nameof(Sku), ReadPermission = "inventory.stock.read", WritePermission = "inventory.stock.write", AllowGenericWrite = true)]
public sealed class Item : IHasRecId
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    /// <summary>Short numeric ID (1, 2, 3…) for URLs and queries; assigned on insert.</summary>
    [Integer("ID", Readonly = true, Copy = false, Name = "rec_id")]
    public int RecId { get; set; }
    public Guid CompanyId { get; set; }
    [Char("Internal Reference", Required = true, Copy = false, Tracking = true)]
    public string Sku { get; set; } = string.Empty;
    [Char("Product Name", Required = true, Tracking = true)]
    public string Name { get; set; } = string.Empty;
    [Selection("Product Type", "STORABLE:Storable", "CONSUMABLE:Consumable", "SERVICE:Service", Tracking = true)]
    public string ItemType { get; set; } = "STORABLE"; // STORABLE, CONSUMABLE, SERVICE
    public string Uom { get; set; } = "PCS";
    [Selection("Costing Method", "AVERAGE:Average Cost (AVCO)", "FIFO:First In First Out (FIFO)")]
    public string CostingMethod { get; set; } = "AVERAGE"; // AVERAGE, FIFO
    [Monetary("Cost", Tracking = true)]
    public decimal StandardCost { get; set; }
    [Monetary("Sales Price", Tracking = true)]
    public decimal SalesPrice { get; set; }
    [Many2One("account.account", "Stock Valuation Account")]
    public Guid InventoryAccountId { get; set; }
    [Many2One("account.account", "COGS Account")]
    public Guid CogsAccountId { get; set; }

    // ---- General information
    [Boolean("Can be Sold")]
    public bool SaleOk { get; set; } = true;
    [Boolean("Can be Purchased")]
    public bool PurchaseOk { get; set; } = true;
    [Many2One("product.category", "Product Category", OnDelete = "set null", Tracking = true)]
    public Guid? CategoryId { get; set; }
    [Char("Barcode", Copy = false)]
    public string? Barcode { get; set; }
    [Many2One("account.tax", "Customer Taxes", OnDelete = "set null", Help = "Pajak penjualan dari master Taxes (Accounting ▸ Configuration ▸ Taxes)")]
    public Guid? TaxId { get; set; }
    [Many2One("account.tax", "Vendor Taxes", OnDelete = "set null", Help = "Pajak pembelian dari master Taxes (Accounting ▸ Configuration ▸ Taxes)")]
    public Guid? SupplierTaxId { get; set; }
    [Float("Customer Taxes (%)", Help = "PPN keluaran, mis. 11")]
    public decimal CustomerTaxRate { get; set; } = 11m;
    [Float("Vendor Taxes (%)", Help = "PPN masukan, mis. 11")]
    public decimal VendorTaxRate { get; set; } = 11m;
    [Text("Internal Notes")]
    public string? Description { get; set; }

    // ---- Sales
    [Selection("Invoicing Policy", "order:Ordered quantities", "delivery:Delivered quantities")]
    public string InvoicePolicy { get; set; } = "order";
    [Text("Sales Description", Help = "Dicetak di quotation / faktur")]
    public string? DescriptionSale { get; set; }

    // ---- Purchase
    [Many2One("res.partner", "Main Vendor", OnDelete = "set null")]
    public Guid? SellerId { get; set; }
    [Integer("Vendor Lead Time (days)")]
    public int VendorLeadTime { get; set; }
    [Float("Minimum Purchase Qty")]
    public decimal MinPurchaseQty { get; set; }
    [Selection("Control Policy", "purchase:On ordered quantities", "receive:On received quantities")]
    public string PurchaseMethod { get; set; } = "receive";
    [Text("Purchase Description", Help = "Dicetak di RFQ / purchase order")]
    public string? DescriptionPurchase { get; set; }

    // ---- Inventory
    [Selection("Tracking", "none:No tracking", "lot:By Lots", "serial:By Unique Serial Number")]
    public string Tracking { get; set; } = "none";
    [Float("Weight (kg)")]
    public decimal Weight { get; set; }
    [Float("Volume (m³)")]
    public decimal Volume { get; set; }
    [Integer("Customer Lead Time (days)")]
    public int SaleDelay { get; set; }
    [Float("Reorder Min Qty", Help = "Low Stock Report memberi peringatan bila stok ≤ nilai ini (0 = pakai batas default job)")]
    public decimal ReorderMin { get; set; }
    [Float("Reorder Max Qty")]
    public decimal ReorderMax { get; set; }
    [Text("Description for Receipts")]
    public string? DescriptionPickingIn { get; set; }
    [Text("Description for Delivery Orders")]
    public string? DescriptionPickingOut { get; set; }

    // ---- Accounting
    [Many2One("account.account", "Income Account", OnDelete = "set null")]
    public Guid? IncomeAccountId { get; set; }
    [Many2One("account.account", "Expense Account", OnDelete = "set null")]
    public Guid? ExpenseAccountId { get; set; }

    [Boolean("Active", Tracking = true)]

    public bool Active { get; set; } = true;
}

[SakaModel("product.category", "Product Category", Order = "Name", ReadPermission = "inventory.stock.read", WritePermission = "inventory.stock.write", AllowGenericWrite = true)]
public sealed class ProductCategory
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Category", Required = true)]
    public string Name { get; set; } = string.Empty;
    [Many2One("product.category", "Parent Category", OnDelete = "restrict")]
    public Guid? ParentId { get; set; }
    [Selection("Costing Method", "AVERAGE:Average Cost (AVCO)", "FIFO:First In First Out (FIFO)")]
    public string CostingMethod { get; set; } = "AVERAGE";
}

[SakaModel("stock.warehouse", "Warehouse", CodeField = nameof(Code), ReadPermission = "inventory.stock.read", WritePermission = "inventory.stock.write", AllowGenericWrite = true)]
public sealed class Warehouse
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Many2One("res.branch", "Branch")]
    public Guid BranchId { get; set; }
    public string Code { get; set; } = string.Empty;
    [Char("Warehouse", Required = true)]
    public string Name { get; set; } = string.Empty;
}

public sealed class StockBalance
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    public Guid WarehouseId { get; set; }
    public Guid ItemId { get; set; }
    public decimal QtyOnHand { get; private set; }
    public decimal QtyReserved { get; private set; }
    public decimal AverageCost { get; private set; }

    [ConcurrencyCheck]
    public int RowVersion { get; private set; } = 1;

    private StockBalance() { }

    public StockBalance(Guid companyId, Guid warehouseId, Guid itemId, decimal qtyOnHand, decimal averageCost)
    {
        CompanyId = companyId;
        WarehouseId = warehouseId;
        ItemId = itemId;
        QtyOnHand = qtyOnHand;
        AverageCost = averageCost;
    }

    public void DeductStock(decimal qty)
    {
        if (qty <= 0) throw new ArgumentException("Kuantitas pengeluaran harus lebih dari nol.");
        if (QtyOnHand < qty) throw new InvalidOperationException("Stok tidak mencukupi.");
        QtyOnHand -= qty;
        RowVersion++;
    }

    public void ReceiveStock(decimal qty, decimal unitCost)
    {
        if (qty <= 0) throw new ArgumentException("Kuantitas penerimaan harus lebih dari nol.");
        if (unitCost < 0) throw new ArgumentException("Harga pokok tidak boleh negatif.");

        decimal existingValue = QtyOnHand * AverageCost;
        decimal incomingValue = qty * unitCost;
        decimal newQty = QtyOnHand + qty;

        AverageCost = newQty > 0 ? Math.Round((existingValue + incomingValue) / newQty, 4) : unitCost;
        QtyOnHand = newQty;
        RowVersion++;
    }

    public void AdjustStock(decimal deltaQty, decimal? unitCost = null)
    {
        decimal newQty = QtyOnHand + deltaQty;
        if (newQty < 0) throw new InvalidOperationException("Penyesuaian stok menghasilkan saldo negatif.");
        if (deltaQty > 0 && unitCost.HasValue)
        {
            ReceiveStock(deltaQty, unitCost.Value);
            return;
        }
        QtyOnHand = newQty;
        RowVersion++;
    }
}

public sealed class StockLedger
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    public Guid WarehouseId { get; set; }
    public Guid ItemId { get; set; }
    public DateTimeOffset TransactionDate { get; set; } = DateTimeOffset.UtcNow;
    public string ReferenceType { get; set; } = string.Empty; // GOODS_RECEIPT, DELIVERY_ORDER, ADJUSTMENT
    public string ReferenceNo { get; set; } = string.Empty;
    public decimal QtyIn { get; set; }
    public decimal QtyOut { get; set; }
    public decimal UnitCost { get; set; }
    public decimal BalanceQty { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;

    public static StockLedger CreateOut(DeliveryOrder delivery, DeliveryOrderLine line, decimal unitCost, decimal balanceAfter) => new()
    {
        CompanyId = delivery.CompanyId,
        WarehouseId = delivery.WarehouseId,
        ItemId = line.ItemId,
        TransactionDate = DateTimeOffset.UtcNow,
        ReferenceType = "DELIVERY_ORDER",
        ReferenceNo = delivery.Number,
        QtyIn = 0,
        QtyOut = line.QtyDone > 0 ? line.QtyDone : line.Qty,
        UnitCost = unitCost,
        BalanceQty = balanceAfter
    };

    public static StockLedger CreateIn(GoodsReceipt receipt, GoodsReceiptLine line, decimal balanceAfter) => new()
    {
        CompanyId = receipt.CompanyId,
        WarehouseId = receipt.WarehouseId,
        ItemId = line.ItemId,
        TransactionDate = DateTimeOffset.UtcNow,
        ReferenceType = "GOODS_RECEIPT",
        ReferenceNo = receipt.Number,
        QtyIn = line.QtyDone > 0 ? line.QtyDone : line.Qty,
        QtyOut = 0,
        UnitCost = line.UnitCost,
        BalanceQty = balanceAfter
    };
}

// ==========================================
// 3. ACCOUNTING
// ==========================================
[SakaModel("account.account", "Account", CodeField = nameof(Code), Order = "Code", ReadPermission = "accounting.journal.read", WritePermission = "accounting.journal.write", AllowGenericWrite = true)]
public sealed class ChartOfAccount
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Code", Required = true, Copy = false)]
    public string Code { get; set; } = string.Empty;
    [Char("Account Name", Required = true)]
    public string Name { get; set; } = string.Empty;
    [Selection("Type", "ASSET:Asset", "LIABILITY:Liability", "EQUITY:Equity", "REVENUE:Income", "EXPENSE:Expense")]
    public string AccountType { get; set; } = "ASSET"; // ASSET, LIABILITY, EQUITY, REVENUE, EXPENSE
    public bool IsReconcilable { get; set; }
    [Many2One("account.account", "Parent Account")]
    public Guid? ParentId { get; set; }
}

// ==========================================
// 4. COMMERCIAL (SALES, PURCHASE, INVOICES)
// ==========================================
[SakaModel("res.partner", "Contact", CodeField = nameof(Code), ReadPermission = "partners.read", WritePermission = "partners.write", AllowGenericWrite = true)]
public sealed class Partner : IHasRecId
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    /// <summary>Short numeric ID (1, 2, 3…) for URLs and queries; assigned on insert.</summary>
    [Integer("ID", Readonly = true, Copy = false, Name = "rec_id")]
    public int RecId { get; set; }
    public Guid CompanyId { get; set; }
    [Char("Reference", Required = true, Copy = false)]
    public string Code { get; set; } = string.Empty;
    [Char("Name", Required = true, Tracking = true)]
    public string Name { get; set; } = string.Empty;
    [Char("Email", Tracking = true)]
    public string? Email { get; set; }
    [Char("Phone", Tracking = true)]
    public string? Phone { get; set; }
    [Boolean("Is a Customer", Tracking = true)]
    public bool IsCustomer { get; set; }
    [Boolean("Is a Vendor", Tracking = true)]
    public bool IsSupplier { get; set; }
    [Monetary("Credit Limit", Tracking = true)]
    public decimal CreditLimit { get; set; }
    [Integer("Payment Terms (days)", Tracking = true, Help = "Lama; diisi otomatis dari Customer Payment Terms")]
    public int PaymentTermsDays { get; set; } = 30;
    [Many2One("account.payment.term", "Customer Payment Terms", OnDelete = "set null", Tracking = true, Name = "property_payment_term_id")]
    public Guid? PaymentTermId { get; set; }
    [Many2One("account.payment.term", "Vendor Payment Terms", OnDelete = "set null", Tracking = true, Name = "property_supplier_payment_term_id")]
    public Guid? SupplierPaymentTermId { get; set; }

    [Char("Tax ID (NPWP)", Tracking = true)]

    public string? TaxId { get; set; }

    [Boolean("Active", Tracking = true)]

    public bool Active { get; set; } = true;

    [One2Many("res.partner.bank", nameof(PartnerBank.PartnerId), "Bank Accounts", Name = "bank_ids")]
    public List<PartnerBank> BankAccounts { get; set; } = [];

    [Many2Many("res.partner.category", "Tags", Name = "category_ids", Relation = "partner_category_rel")]
    public List<PartnerCategory> Categories { get; set; } = [];
}

[SakaModel("res.partner.category", "Contact Tag", ReadPermission = "partners.read", WritePermission = "partners.write", AllowGenericWrite = true)]
public sealed class PartnerCategory
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Tag Name", Required = true)]
    public string Name { get; set; } = string.Empty;
    [Integer("Color Index")]
    public int Color { get; set; }
    [Boolean("Active")]
    public bool Active { get; set; } = true;
}

[SakaModel("res.partner.bank", "Bank Account", RecName = nameof(AccountNumber), ReadPermission = "partners.read", WritePermission = "partners.write", AllowGenericWrite = true)]
public sealed class PartnerBank
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Many2One("res.partner", "Account Holder", Required = true, OnDelete = "cascade")]
    public Guid PartnerId { get; set; }
    [Char("Bank", Required = true)]
    public string BankName { get; set; } = string.Empty;
    [Char("Account Number", Required = true)]
    public string AccountNumber { get; set; } = string.Empty;
    [Char("Account Holder Name")]
    public string? HolderName { get; set; }
}

[SakaModel("sale.order", "Sales Order", RecName = nameof(OrderNumber), Order = "OrderDate desc", ReadPermission = "sales.order.read", WritePermission = "sales.order.write")]
public sealed class SalesOrder : IHasRecId
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    /// <summary>Short numeric ID (1, 2, 3…) for URLs and queries; assigned on insert.</summary>
    [Integer("ID", Readonly = true, Copy = false, Name = "rec_id")]
    public int RecId { get; set; }
    public Guid CompanyId { get; set; }
    [Many2One("res.branch", "Branch")]
    public Guid BranchId { get; set; }
    [Many2One("stock.warehouse", "Warehouse", Required = true, Tracking = true)]
    public Guid WarehouseId { get; set; }
    [Many2One("res.partner", "Customer", Required = true, Tracking = true)]
    public Guid PartnerId { get; set; }
    [Many2One("res.users", "Salesperson", OnDelete = "set null", Tracking = true)]
    public Guid? UserId { get; set; }
    [Many2One("crm.team", "Sales Team", OnDelete = "set null")]
    public Guid? TeamId { get; set; }
    [Char("Order Reference", Readonly = true)]
    public string OrderNumber { get; set; } = string.Empty;
    [Many2One("account.payment.term", "Payment Terms", OnDelete = "set null", Tracking = true)]
    public Guid? PaymentTermId { get; set; }
    [Date("Order Date", Required = true, Tracking = true)]
    public DateOnly OrderDate { get; set; }
    [Selection("Status", "DRAFT:Quotation", "SENT:Quotation Sent", "CONFIRMED:Sales Order", "DELIVERED:Delivered", "CANCELLED:Cancelled", Tracking = true)]
    public string Status { get; set; } = "DRAFT"; // DRAFT, CONFIRMED, DELIVERED, CANCELLED
    [Monetary("Untaxed Amount", Readonly = true)]
    public decimal Subtotal { get; set; }
    [Monetary("Taxes", Readonly = true)]
    public decimal TaxAmount { get; set; }
    [Monetary("Total", Readonly = true, Tracking = true)]
    public decimal GrandTotal { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    [One2Many("sale.order.line", nameof(SalesOrderLine.SalesOrderId), "Order Lines")]
    public List<SalesOrderLine> Lines { get; set; } = [];
}

[SakaModel("sale.order.line", "Sales Order Line", ReadPermission = "sales.order.read")]
public sealed class SalesOrderLine
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    [Many2One("sale.order", "Order", OnDelete = "cascade")]
    public Guid SalesOrderId { get; set; }
    [Many2One("product.product", "Product", Required = true)]
    public Guid ItemId { get; set; }
    [Char("Description", Help = "Default: deskripsi penjualan/pembelian produk")]
    public string? Name { get; set; }
    [Integer("Sequence")]
    public int Sequence { get; set; } = 10;
    [Many2One("uom.uom", "Unit of Measure", OnDelete = "restrict")]
    public Guid? UomId { get; set; }
    [Float("Disc.%", Digits = 2)]
    public decimal Discount { get; set; }
    [Many2Many("account.tax", "Taxes", Name = "tax_ids", Relation = "sale_order_line_tax_rel")]
    public List<Tax> Taxes { get; set; } = [];
    [Monetary("Tax", Readonly = true)]
    public decimal PriceTax { get; set; }
    [Monetary("Total", Readonly = true)]
    public decimal PriceTotal { get; set; }
    [Float("Quantity")]
    public decimal Qty { get; set; }
    [Monetary("Unit Price")]
    public decimal UnitPrice { get; set; }
    [Monetary("Subtotal", Readonly = true)]
    public decimal Subtotal { get; set; }
}

[SakaModel("stock.picking.out", "Delivery Order", RecName = nameof(Number), Order = "DeliveryDate desc", ReadPermission = "sales.order.read")]
public sealed class DeliveryOrder : IHasRecId
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    [Integer("ID", Readonly = true, Copy = false, Name = "rec_id")]
    public int RecId { get; set; }
    public Guid CompanyId { get; set; }
    public Guid BranchId { get; set; }
    [Many2One("stock.warehouse", "Source Location", Tracking = true)]
    public Guid WarehouseId { get; set; }
    [Many2One("sale.order", "Source Order")]
    public Guid SalesOrderId { get; set; }
    [Many2One("res.partner", "Delivery Address")]
    public Guid? PartnerId { get; set; }
    [Char("Reference", Readonly = true)]
    public string Number { get; set; } = string.Empty;
    [Char("Source Document")]
    public string? Origin { get; set; }
    [Date("Scheduled Date", Tracking = true)]
    public DateOnly DeliveryDate { get; set; }
    [Selection("Status", "DRAFT:Ready", "POSTED:Done", "CANCELLED:Cancelled", Tracking = true)]
    public string Status { get; set; } = "DRAFT"; // DRAFT (waiting/ready), POSTED (done), CANCELLED
    public DateTimeOffset? DoneAt { get; set; }
    /// <summary>Set on a backorder: the transfer it was split from.</summary>
    [Many2One("stock.picking.out", "Back Order of")]
    public Guid? BackorderOfId { get; set; }
    /// <summary>Set on a vendor return: the receipt being returned.</summary>
    [Many2One("stock.picking.in", "Return of")]
    public Guid? ReturnOfId { get; set; }
    [Text("Note")]
    public string? Notes { get; set; }
    public Guid? JournalEntryId { get; set; }
    public List<DeliveryOrderLine> Items { get; set; } = [];
}

public sealed class DeliveryOrderLine
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid DeliveryOrderId { get; set; }
    public Guid ItemId { get; set; }
    public string ItemName { get; set; } = string.Empty;
    /// <summary>Demand.</summary>
    public decimal Qty { get; set; }
    /// <summary>Quantity actually picked (0 = not set yet).</summary>
    public decimal QtyDone { get; set; }
    public Guid InventoryAccountId { get; set; }
    public Guid CogsAccountId { get; set; }
}

[SakaModel("purchase.order", "Purchase Order", RecName = nameof(OrderNumber), Order = "OrderDate desc", ReadPermission = "purchase.order.read", WritePermission = "purchase.order.write")]
public sealed class PurchaseOrder : IHasRecId
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    /// <summary>Short numeric ID (1, 2, 3…) for URLs and queries; assigned on insert.</summary>
    [Integer("ID", Readonly = true, Copy = false, Name = "rec_id")]
    public int RecId { get; set; }
    public Guid CompanyId { get; set; }
    [Many2One("res.branch", "Branch")]
    public Guid BranchId { get; set; }
    [Many2One("stock.warehouse", "Deliver To", Required = true, Tracking = true)]
    public Guid WarehouseId { get; set; }
    [Many2One("res.partner", "Vendor", Required = true, Tracking = true)]
    public Guid PartnerId { get; set; }
    [Char("Order Reference", Readonly = true)]
    public string OrderNumber { get; set; } = string.Empty;
    [Many2One("account.payment.term", "Payment Terms", OnDelete = "set null", Tracking = true)]
    public Guid? PaymentTermId { get; set; }
    [Date("Order Date", Tracking = true)]
    public DateOnly OrderDate { get; set; }
    [Selection("Status", "DRAFT:RFQ", "SENT:RFQ Sent", "CONFIRMED:Purchase Order", "RECEIVED:Received", "CANCELLED:Cancelled", Tracking = true)]
    public string Status { get; set; } = "DRAFT"; // DRAFT, CONFIRMED, RECEIVED, CANCELLED
    public decimal Subtotal { get; set; }
    public decimal TaxAmount { get; set; }
    [Monetary("Total", Readonly = true, Tracking = true)]
    public decimal GrandTotal { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    [One2Many("purchase.order.line", nameof(PurchaseOrderLine.PurchaseOrderId), "Order Lines")]
    public List<PurchaseOrderLine> Lines { get; set; } = [];
}

[SakaModel("purchase.order.line", "Purchase Order Line", ReadPermission = "purchase.order.read")]
public sealed class PurchaseOrderLine
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    [Many2One("purchase.order", "Order", OnDelete = "cascade")]
    public Guid PurchaseOrderId { get; set; }
    [Many2One("product.product", "Product", Required = true)]
    public Guid ItemId { get; set; }
    [Char("Description", Help = "Default: deskripsi penjualan/pembelian produk")]
    public string? Name { get; set; }
    [Integer("Sequence")]
    public int Sequence { get; set; } = 10;
    [Many2One("uom.uom", "Unit of Measure", OnDelete = "restrict")]
    public Guid? UomId { get; set; }
    [Float("Disc.%", Digits = 2)]
    public decimal Discount { get; set; }
    [Many2Many("account.tax", "Taxes", Name = "tax_ids", Relation = "purchase_order_line_tax_rel")]
    public List<Tax> Taxes { get; set; } = [];
    [Monetary("Tax", Readonly = true)]
    public decimal PriceTax { get; set; }
    [Monetary("Total", Readonly = true)]
    public decimal PriceTotal { get; set; }
    [Date("Expected Arrival")]
    public DateOnly? DatePlanned { get; set; }
    [Float("Quantity")]
    public decimal Qty { get; set; }
    [Monetary("Unit Price")]
    public decimal UnitCost { get; set; }
    [Monetary("Subtotal", Readonly = true)]
    public decimal Subtotal { get; set; }
}

[SakaModel("stock.picking.in", "Receipt", RecName = nameof(Number), Order = "ReceiptDate desc", ReadPermission = "purchase.order.read")]
public sealed class GoodsReceipt : IHasRecId
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    [Integer("ID", Readonly = true, Copy = false, Name = "rec_id")]
    public int RecId { get; set; }
    public Guid CompanyId { get; set; }
    public Guid BranchId { get; set; }
    [Many2One("stock.warehouse", "Destination Location", Tracking = true)]
    public Guid WarehouseId { get; set; }
    [Many2One("purchase.order", "Source Order")]
    public Guid PurchaseOrderId { get; set; }
    [Many2One("res.partner", "Receive From")]
    public Guid? PartnerId { get; set; }
    [Char("Reference", Readonly = true)]
    public string Number { get; set; } = string.Empty;
    [Char("Source Document")]
    public string? Origin { get; set; }
    [Date("Scheduled Date", Tracking = true)]
    public DateOnly ReceiptDate { get; set; }
    [Selection("Status", "DRAFT:Ready", "POSTED:Done", "CANCELLED:Cancelled", Tracking = true)]
    public string Status { get; set; } = "DRAFT"; // DRAFT (ready), POSTED (done), CANCELLED
    public DateTimeOffset? DoneAt { get; set; }
    [Many2One("stock.picking.in", "Back Order of")]
    public Guid? BackorderOfId { get; set; }
    /// <summary>Set on a customer return: the delivery being returned.</summary>
    [Many2One("stock.picking.out", "Return of")]
    public Guid? ReturnOfId { get; set; }
    [Text("Note")]
    public string? Notes { get; set; }
    public Guid? JournalEntryId { get; set; }
    public List<GoodsReceiptLine> Items { get; set; } = [];
}

public sealed class GoodsReceiptLine
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid GoodsReceiptId { get; set; }
    public Guid ItemId { get; set; }
    public string ItemName { get; set; } = string.Empty;
    public decimal Qty { get; set; }
    public decimal QtyDone { get; set; }
    public decimal UnitCost { get; set; }
    public Guid InventoryAccountId { get; set; }
    public Guid AccruedPayableAccountId { get; set; }
}

/// <summary>Warehouse-to-warehouse move (internal transfer). No journal: stock stays in the same inventory account.</summary>
[SakaModel("stock.picking.internal", "Internal Transfer", RecName = nameof(Number), Order = "ScheduledDate desc", ReadPermission = "inventory.stock.read", WritePermission = "inventory.stock.write")]
public sealed class InternalTransfer : IHasRecId
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    [Integer("ID", Readonly = true, Copy = false, Name = "rec_id")]
    public int RecId { get; set; }
    public Guid CompanyId { get; set; }
    [Many2One("stock.warehouse", "Source Location", Required = true, Tracking = true)]
    public Guid SourceWarehouseId { get; set; }
    [Many2One("stock.warehouse", "Destination Location", Required = true, Tracking = true)]
    public Guid DestWarehouseId { get; set; }
    [Char("Reference", Readonly = true)]
    public string Number { get; set; } = string.Empty;
    [Char("Source Document")]
    public string? Origin { get; set; }
    [Date("Scheduled Date", Tracking = true)]
    public DateOnly ScheduledDate { get; set; }
    [Selection("Status", "DRAFT:Draft", "POSTED:Done", "CANCELLED:Cancelled", Tracking = true)]
    public string Status { get; set; } = "DRAFT";
    public DateTimeOffset? DoneAt { get; set; }
    [Many2One("stock.picking.internal", "Back Order of")]
    public Guid? BackorderOfId { get; set; }
    [Text("Note")]
    public string? Notes { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public List<InternalTransferLine> Items { get; set; } = [];
}

public sealed class InternalTransferLine
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid InternalTransferId { get; set; }
    public Guid ItemId { get; set; }
    public string ItemName { get; set; } = string.Empty;
    public decimal Qty { get; set; }
    public decimal QtyDone { get; set; }
}

[SakaModel("account.move", "Invoice / Bill", RecName = nameof(InvoiceNumber), Order = "InvoiceDate desc", ReadPermission = "invoicing.invoice.read", WritePermission = "invoicing.invoice.write")]
public sealed class Invoice : IHasRecId
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    /// <summary>Short numeric ID (1, 2, 3…) for URLs and queries; assigned on insert.</summary>
    [Integer("ID", Readonly = true, Copy = false, Name = "rec_id")]
    public int RecId { get; set; }
    public Guid CompanyId { get; set; }
    public Guid BranchId { get; set; }
    [Many2One("res.partner", "Partner", Required = true, Tracking = true)]
    public Guid PartnerId { get; set; }
    [Selection("Type", "OUT_INVOICE:Customer Invoice", "IN_INVOICE:Vendor Bill", "OUT_REFUND:Credit Note", "IN_REFUND:Vendor Refund")]
    public string InvoiceType { get; set; } = "OUT_INVOICE"; // OUT_INVOICE, IN_INVOICE, OUT_REFUND, IN_REFUND
    [Char("Number", Readonly = true)]
    public string InvoiceNumber { get; set; } = string.Empty;
    [Date("Invoice Date", Tracking = true)]
    public DateOnly InvoiceDate { get; set; }
    [Date("Due Date", Tracking = true)]
    public DateOnly DueDate { get; set; }
    [Many2One("account.payment.term", "Payment Terms", OnDelete = "set null", Tracking = true)]
    public Guid? PaymentTermId { get; set; }
    public decimal Subtotal { get; set; }
    public decimal TaxAmount { get; set; }
    [Monetary("Total", Tracking = true)]
    public decimal GrandTotal { get; set; }
    [Selection("Status", "DRAFT:Draft", "POSTED:Posted", "PAID:Paid", "CANCELLED:Cancelled", Tracking = true)]
    public string Status { get; set; } = "POSTED"; // DRAFT, POSTED, PAID, CANCELLED
    [Char("Source Document", Tracking = true)]
    public string? SourceDocument { get; set; }
    [Many2One("account.journal.entry", "Journal Entry", Readonly = true)]
    public Guid? JournalEntryId { get; set; }
    /// <summary>Amount still to be paid (posted documents).</summary>
    [Monetary("Amount Due", Readonly = true)]
    public decimal AmountResidual { get; set; }
    [Selection("Payment Status", "not_paid:Not Paid", "partial:Partially Paid", "paid:Paid", "reversed:Reversed", Readonly = true, Tracking = true)]
    public string PaymentState { get; set; } = "not_paid";
    /// <summary>On a credit note / refund: the invoice it reverses.</summary>
    [Many2One("account.move", "Reversal of", Readonly = true)]
    public Guid? ReversedEntryId { get; set; }
    /// <summary>On a credit note: amount offset against the reversed invoice when posted.</summary>
    public decimal ReconciledWithOrigin { get; set; }
    [Many2One("sale.order", "Sales Order", Readonly = true)]
    public Guid? SalesOrderId { get; set; }
    [Many2One("purchase.order", "Purchase Order", Readonly = true)]
    public Guid? PurchaseOrderId { get; set; }
    [Char("Reference")]
    public string? Ref { get; set; }

    public bool IsRefund => InvoiceType is "OUT_REFUND" or "IN_REFUND";
    public bool IsCustomer => InvoiceType is "OUT_INVOICE" or "OUT_REFUND";
}

[SakaModel("account.payment", "Payment", RecName = nameof(Number), Order = "PaymentDate desc", ReadPermission = "invoicing.invoice.read", WritePermission = "invoicing.invoice.write")]
public sealed class Payment : IHasRecId
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    [Integer("ID", Readonly = true, Copy = false, Name = "rec_id")]
    public int RecId { get; set; }
    public Guid CompanyId { get; set; }
    public Guid BranchId { get; set; }
    [Char("Number", Readonly = true)]
    public string Number { get; set; } = string.Empty;
    [Selection("Payment Type", "inbound:Receive", "outbound:Send")]
    public string PaymentType { get; set; } = "inbound";
    [Many2One("res.partner", "Partner")]
    public Guid PartnerId { get; set; }
    [Many2One("account.move", "Invoice")]
    public Guid InvoiceId { get; set; }
    [Monetary("Amount", Tracking = true)]
    public decimal Amount { get; set; }
    [Date("Date")]
    public DateOnly PaymentDate { get; set; }
    [Many2One("account.account", "Journal (Cash/Bank)")]
    public Guid AccountId { get; set; }
    [Char("Memo")]
    public string? Memo { get; set; }
    [Selection("Status", "POSTED:Posted", "CANCELLED:Cancelled", Tracking = true)]
    public string Status { get; set; } = "POSTED";
    public Guid? JournalEntryId { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

[SakaModel("account.move.line", "Invoice Line", Order = "Sequence", ReadPermission = "invoicing.invoice.read")]
public sealed class InvoiceLine
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    [Many2One("account.move", "Invoice", OnDelete = "cascade")]
    public Guid InvoiceId { get; set; }
    [Integer("Sequence")]
    public int Sequence { get; set; } = 10;
    [Many2One("product.product", "Product", OnDelete = "set null")]
    public Guid? ItemId { get; set; }
    [Char("Label", Required = true)]
    public string Description { get; set; } = string.Empty;
    [Float("Quantity")]
    public decimal Qty { get; set; } = 1m;
    [Char("UoM")]
    public string? Uom { get; set; }
    [Many2One("uom.uom", "Unit of Measure", OnDelete = "restrict")]
    public Guid? UomId { get; set; }
    [Monetary("Unit Price")]
    public decimal UnitPrice { get; set; }
    [Float("Disc.%", Digits = 2)]
    public decimal Discount { get; set; }
    [Many2Many("account.tax", "Taxes", Name = "tax_ids", Relation = "account_move_line_tax_rel")]
    public List<Tax> Taxes { get; set; } = [];
    [Float("Tax (%)", Help = "Ringkasan tarif dari Taxes (persen)")]
    public decimal TaxRate { get; set; }
    [Monetary("Tax", Readonly = true)]
    public decimal PriceTax { get; set; }
    [Monetary("Total", Readonly = true)]
    public decimal PriceTotal { get; set; }
    [Monetary("Amount", Readonly = true)]
    public decimal Subtotal { get; set; }
    /// <summary>Order line this invoice line bills (for invoiced quantities).</summary>
    [Many2One("sale.order.line", "Sales Order Line", OnDelete = "set null")]
    public Guid? SaleLineId { get; set; }
    [Many2One("purchase.order.line", "Purchase Order Line", OnDelete = "set null")]
    public Guid? PurchaseLineId { get; set; }
}

// ==========================================
// 6. TECHNICAL (ir.ui.menu, ir.config_parameter)
// ==========================================
[SakaModel("ir.ui.menu", "Menu", Order = "Sequence", ReadPermission = "apps.manage", WritePermission = "apps.manage", AllowGenericWrite = true)]
public sealed class UiMenu
{
    public Guid Id { get; set; } = Guid.CreateVersion7();

    [Char("Menu", Required = true)]
    public string Name { get; set; } = string.Empty;

    [Many2One("ir.ui.menu", "Parent Menu", OnDelete = "restrict")]
    public Guid? ParentId { get; set; }

    [Integer("Sequence")]
    public int Sequence { get; set; } = 10;

    /// <summary>Client action: app:sales · sales:to-invoice · settings:ai · technical:model:ir.ui.menu · technical:page:x · dbmanager.</summary>
    [Char("Action", Help = "app:<id> · settings:<tab> · technical:model:<model> · technical:page:<key> · dbmanager")]
    public string? Action { get; set; }

    [Char("Module", Readonly = true, Help = "Modul / add-on pemilik menu")]
    public string ModuleId { get; set; } = "base";

    [Char("External ID", Readonly = true, Copy = false)]
    public string XmlId { get; set; } = string.Empty;

    [Selection("Edition", "CORE:Community (CE)", "PRIME:Enterprise (EE)")]
    public string Edition { get; set; } = "CORE";

    [Char("Required Permission", Help = "Kosong = semua user; atau kode izin, mis. sales.order.read")]
    public string? Permission { get; set; }

    [Boolean("Debug Mode Only", Help = "Hanya tampil dengan ?debug=1 (Technical Features)")]
    public bool DebugOnly { get; set; }

    [Char("Icon")]
    public string? Icon { get; set; }

    [Boolean("Active")]
    public bool Active { get; set; } = true;

    [One2Many("ir.ui.menu", nameof(ParentId), "Submenus", Name = "child_ids")]
    public List<UiMenu> Children { get; set; } = [];
}

[SakaModel("ir.config_parameter", "System Parameter", RecName = nameof(Key), Order = "Key", ReadPermission = "apps.manage", WritePermission = "apps.manage", AllowGenericWrite = true)]
public sealed class ConfigParameter
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    [Char("Key", Required = true)]
    public string Key { get; set; } = string.Empty;
    [Text("Value")]
    public string Value { get; set; } = string.Empty;
}

[SakaModel("ir.sequence", "Sequence", Order = "Code", ReadPermission = "apps.manage", WritePermission = "apps.manage", AllowGenericWrite = true)]
public sealed class Sequence
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }

    [Char("Name", Required = true)]
    public string Name { get; set; } = string.Empty;

    [Char("Sequence Code", Required = true, Help = "Kode dokumen, mis. sale.order, purchase.order, account.move.out")]
    public string Code { get; set; } = string.Empty;

    [Char("Prefix", Help = "Token: {yyyy} {yy} {MM} {dd}, mis. SO/{yyyy}/{MM}/")]
    public string Prefix { get; set; } = string.Empty;

    [Char("Suffix")]
    public string? Suffix { get; set; }

    [Integer("Sequence Size", Help = "Jumlah digit nomor, mis. 4 → 0001")]
    public int Padding { get; set; } = 4;

    [Integer("Next Number")]
    public int NumberNext { get; set; } = 1;

    [Integer("Step")]
    public int NumberIncrement { get; set; } = 1;

    [Selection("Reset Counter", "none:Tidak pernah", "year:Setiap tahun", "month:Setiap bulan")]
    public string ResetPeriod { get; set; } = "month";

    [Char("Last Period", Readonly = true)]
    public string? LastPeriod { get; set; }

    [Boolean("Active")]
    public bool Active { get; set; } = true;
}

[SakaModel("mail.template", "Email Template", Order = "Model", ReadPermission = "apps.manage", WritePermission = "apps.manage", AllowGenericWrite = true)]
public sealed class MailTemplate
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }

    [Char("Name", Required = true)]
    public string Name { get; set; } = string.Empty;

    [Selection("Applies to", "sale.order:Sales Order", "purchase.order:Purchase Order", "account.move:Invoice / Bill", "res.partner:Contact", Required = true,
        Help = "Model dokumen yang dipakai template ini")]
    public string Model { get; set; } = "sale.order";

    [Char("Subject", Required = true, Help = "Placeholder: {{ object.order_number }}, {{ object.partner_id.name }}, {{ company.name }}")]
    public string Subject { get; set; } = string.Empty;

    [Char("From", Help = "Kosong = alamat default mail server")]
    public string? EmailFrom { get; set; }

    [Char("To", Help = "Mis. {{ object.partner_id.email }}")]
    public string? EmailTo { get; set; }

    [Char("Cc")]
    public string? EmailCc { get; set; }

    [Text("Body", Help = "HTML. Placeholder {{ object.field }} — nilai otomatis di-escape. Tag script/iframe/event handler dibuang.")]
    public string BodyHtml { get; set; } = string.Empty;

    [Char("Description")]
    public string? Description { get; set; }

    [Boolean("Auto-delete", Help = "Hapus email terkirim dari antrian")]
    public bool AutoDelete { get; set; } = true;

    [Boolean("Active")]
    public bool Active { get; set; } = true;
}

/// <summary>Chatter message of a record (mail.message): notes and field-tracking notifications.</summary>
public sealed class MailMessage
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid? CompanyId { get; set; }
    /// <summary>Model of the record, e.g. sale.order.</summary>
    public string Model { get; set; } = string.Empty;
    public Guid ResId { get; set; }
    /// <summary>notification (tracking / created) or comment (note).</summary>
    public string MessageType { get; set; } = "notification";
    public string? Body { get; set; }
    public Guid? AuthorId { get; set; }
    public string? AuthorName { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public List<MailTrackingValue> TrackingValues { get; set; } = [];
}

/// <summary>One tracked field change: Field — old → new (mail.tracking.value).</summary>
public sealed class MailTrackingValue
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid MessageId { get; set; }
    public string Field { get; set; } = string.Empty;
    public string FieldLabel { get; set; } = string.Empty;
    public string? OldValue { get; set; }
    public string? NewValue { get; set; }
    public int Sequence { get; set; }
}

[SakaModel("ir.cron", "Scheduled Action", Order = "Priority", ReadPermission = "apps.manage", WritePermission = "apps.manage", AllowGenericWrite = true)]
public sealed class ScheduledAction
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }

    [Char("Name", Required = true)]
    public string Name { get; set; } = string.Empty;

    [Selection("Job", "system.heartbeat:System Heartbeat", "stock.low_stock:Low Stock Report", "invoices.overdue:Overdue Invoices Report", "audit.cleanup:Audit Log Cleanup", Required = true,
        Help = "Pekerjaan yang dijalankan (daftar tetap, didefinisikan di server)")]
    public string JobCode { get; set; } = "system.heartbeat";

    [Char("Arguments", Help = "Opsional, angka: batas stok (Low Stock) atau umur log dalam hari (Audit Log Cleanup)")]
    public string? Arguments { get; set; }

    [Integer("Execute Every", Required = true)]
    public int IntervalNumber { get; set; } = 1;

    [Selection("Interval Unit", "minutes:Minutes", "hours:Hours", "days:Days", "weeks:Weeks", "months:Months", Required = true)]
    public string IntervalType { get; set; } = "days";

    [Datetime("Next Execution Date", Readonly = true)]
    public DateTimeOffset NextCall { get; set; } = DateTimeOffset.UtcNow;

    [Datetime("Last Execution", Readonly = true)]
    public DateTimeOffset? LastCall { get; set; }

    [Selection("Last Status", "success:Success", "failed:Failed", Readonly = true)]
    public string? LastStatus { get; set; }

    [Text("Last Result", Readonly = true)]
    public string? LastMessage { get; set; }

    [Integer("Remaining Calls", Help = "-1 = tanpa batas; 0 = berhenti")]
    public int NumberCall { get; set; } = -1;

    [Integer("Priority", Help = "Angka kecil dijalankan lebih dulu")]
    public int Priority { get; set; } = 5;

    [Boolean("Active")]
    public bool Active { get; set; } = true;
}
