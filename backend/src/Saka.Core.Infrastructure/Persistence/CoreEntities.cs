using System.ComponentModel.DataAnnotations;

namespace Saka.Core.Infrastructure.Persistence;

// ==========================================
// 1. IDENTITY & MULTI-TENANCY
// ==========================================
public sealed class Company
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? TaxId { get; set; }
    public string BaseCurrency { get; set; } = "IDR";
    public string Edition { get; set; } = "CORE";
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class Branch
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Address { get; set; }
}

public sealed class User
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    public Guid DefaultBranchId { get; set; }
    public string Email { get; set; } = string.Empty;
    public string PasswordHash { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public string Role { get; set; } = "USER";
    public string PermissionsCsv { get; set; } = string.Empty;
    public bool IsActive { get; set; } = true;
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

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
public sealed class Item
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    public string Sku { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string ItemType { get; set; } = "STORABLE"; // STORABLE, CONSUMABLE, SERVICE
    public string Uom { get; set; } = "PCS";
    public string CostingMethod { get; set; } = "AVERAGE"; // AVERAGE, FIFO
    public decimal StandardCost { get; set; }
    public decimal SalesPrice { get; set; }
    public Guid InventoryAccountId { get; set; }
    public Guid CogsAccountId { get; set; }
}

public sealed class Warehouse
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    public Guid BranchId { get; set; }
    public string Code { get; set; } = string.Empty;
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
        QtyOut = line.Qty,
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
        QtyIn = line.Qty,
        QtyOut = 0,
        UnitCost = line.UnitCost,
        BalanceQty = balanceAfter
    };
}

// ==========================================
// 3. ACCOUNTING
// ==========================================
public sealed class ChartOfAccount
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string AccountType { get; set; } = "ASSET"; // ASSET, LIABILITY, EQUITY, REVENUE, EXPENSE
    public bool IsReconcilable { get; set; }
    public Guid? ParentId { get; set; }
}

// ==========================================
// 4. COMMERCIAL (SALES, PURCHASE, INVOICES)
// ==========================================
public sealed class Partner
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Email { get; set; }
    public string? Phone { get; set; }
    public bool IsCustomer { get; set; }
    public bool IsSupplier { get; set; }
    public decimal CreditLimit { get; set; }
    public int PaymentTermsDays { get; set; } = 30;
}

public sealed class SalesOrder
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    public Guid BranchId { get; set; }
    public Guid WarehouseId { get; set; }
    public Guid PartnerId { get; set; }
    public string OrderNumber { get; set; } = string.Empty;
    public DateOnly OrderDate { get; set; }
    public string Status { get; set; } = "DRAFT"; // DRAFT, CONFIRMED, DELIVERED, CANCELLED
    public decimal Subtotal { get; set; }
    public decimal TaxAmount { get; set; }
    public decimal GrandTotal { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public List<SalesOrderLine> Lines { get; set; } = [];
}

public sealed class SalesOrderLine
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid SalesOrderId { get; set; }
    public Guid ItemId { get; set; }
    public decimal Qty { get; set; }
    public decimal UnitPrice { get; set; }
    public decimal Subtotal { get; set; }
}

public sealed class DeliveryOrder
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    public Guid BranchId { get; set; }
    public Guid WarehouseId { get; set; }
    public Guid SalesOrderId { get; set; }
    public string Number { get; set; } = string.Empty;
    public DateOnly DeliveryDate { get; set; }
    public string Status { get; set; } = "DRAFT"; // DRAFT, POSTED
    public Guid? JournalEntryId { get; set; }
    public List<DeliveryOrderLine> Items { get; set; } = [];
}

public sealed class DeliveryOrderLine
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid DeliveryOrderId { get; set; }
    public Guid ItemId { get; set; }
    public string ItemName { get; set; } = string.Empty;
    public decimal Qty { get; set; }
    public Guid InventoryAccountId { get; set; }
    public Guid CogsAccountId { get; set; }
}

public sealed class PurchaseOrder
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    public Guid BranchId { get; set; }
    public Guid WarehouseId { get; set; }
    public Guid PartnerId { get; set; }
    public string OrderNumber { get; set; } = string.Empty;
    public DateOnly OrderDate { get; set; }
    public string Status { get; set; } = "DRAFT"; // DRAFT, CONFIRMED, RECEIVED, CANCELLED
    public decimal Subtotal { get; set; }
    public decimal TaxAmount { get; set; }
    public decimal GrandTotal { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public List<PurchaseOrderLine> Lines { get; set; } = [];
}

public sealed class PurchaseOrderLine
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid PurchaseOrderId { get; set; }
    public Guid ItemId { get; set; }
    public decimal Qty { get; set; }
    public decimal UnitCost { get; set; }
    public decimal Subtotal { get; set; }
}

public sealed class GoodsReceipt
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    public Guid BranchId { get; set; }
    public Guid WarehouseId { get; set; }
    public Guid PurchaseOrderId { get; set; }
    public string Number { get; set; } = string.Empty;
    public DateOnly ReceiptDate { get; set; }
    public string Status { get; set; } = "DRAFT"; // DRAFT, POSTED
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
    public decimal UnitCost { get; set; }
    public Guid InventoryAccountId { get; set; }
    public Guid AccruedPayableAccountId { get; set; }
}

public sealed class Invoice
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    public Guid BranchId { get; set; }
    public Guid PartnerId { get; set; }
    public string InvoiceType { get; set; } = "OUT_INVOICE"; // OUT_INVOICE, IN_INVOICE
    public string InvoiceNumber { get; set; } = string.Empty;
    public DateOnly InvoiceDate { get; set; }
    public DateOnly DueDate { get; set; }
    public decimal Subtotal { get; set; }
    public decimal TaxAmount { get; set; }
    public decimal GrandTotal { get; set; }
    public string Status { get; set; } = "POSTED"; // DRAFT, POSTED, PAID, CANCELLED
    public string? SourceDocument { get; set; }
    public Guid? JournalEntryId { get; set; }
}
