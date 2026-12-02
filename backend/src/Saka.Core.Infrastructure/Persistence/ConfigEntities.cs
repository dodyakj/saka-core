using Microsoft.EntityFrameworkCore;
using Saka.SharedKernel.Orm;

namespace Saka.Core.Infrastructure.Persistence;

// ==========================================
// Configuration master data for Sales / Purchase / Inventory / Invoicing menus.
// Plain [SakaModel] records edited through the generic ORM list/form (technical:model:<model>).
// ==========================================

internal static class Perm
{
    public const string SR = "sales.order.read", SW = "sales.order.write";
    public const string PR = "purchase.order.read", PW = "purchase.order.write";
    public const string IR = "inventory.stock.read", IW = "inventory.stock.write";
    public const string AR = "invoicing.invoice.read", AW = "invoicing.invoice.write";
}

// ---------------- Sales ----------------
[SakaModel("crm.team", "Sales Team", Order = "Sequence", ReadPermission = Perm.SR, WritePermission = Perm.SW, AllowGenericWrite = true)]
public sealed class SalesTeam
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Sales Team", Required = true)] public string Name { get; set; } = string.Empty;
    [Many2One("res.users", "Team Leader", OnDelete = "set null")] public Guid? UserId { get; set; }
    [Char("Email Alias")] public string? AliasName { get; set; }
    [Monetary("Invoicing Target")] public decimal InvoicedTarget { get; set; }
    [Integer("Sequence")] public int Sequence { get; set; } = 10;
    [Boolean("Active")] public bool Active { get; set; } = true;
}

[SakaModel("crm.tag", "Sales Tag", Order = "Name", ReadPermission = Perm.SR, WritePermission = Perm.SW, AllowGenericWrite = true)]
public sealed class SalesTag
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Tag Name", Required = true)] public string Name { get; set; } = string.Empty;
    [Integer("Color Index")] public int Color { get; set; }
}

[SakaModel("product.pricelist", "Pricelist", Order = "Sequence", ReadPermission = Perm.SR, WritePermission = Perm.SW, AllowGenericWrite = true)]
public sealed class Pricelist
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Pricelist Name", Required = true)] public string Name { get; set; } = string.Empty;
    [Many2One("res.currency", "Currency", OnDelete = "set null")] public Guid? CurrencyId { get; set; }
    [Selection("Computation", "DISCOUNT:Discount on sales price", "FIXED:Fixed price", "FORMULA:Formula")]
    public string ComputePrice { get; set; } = "DISCOUNT";
    [Float("Discount (%)")] public decimal Discount { get; set; }
    [Integer("Sequence")] public int Sequence { get; set; } = 10;
    [Boolean("Active")] public bool Active { get; set; } = true;
}

[SakaModel("loyalty.program", "Discount & Loyalty Program", Order = "Sequence", ReadPermission = Perm.SR, WritePermission = Perm.SW, AllowGenericWrite = true)]
public sealed class LoyaltyProgram
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Program Name", Required = true)] public string Name { get; set; } = string.Empty;
    [Selection("Program Type", "COUPONS:Coupons", "PROMOTION:Automatic Promotion", "PROMO_CODE:Discount Code", "LOYALTY:Loyalty Cards", "BUY_X_GET_Y:Buy X Get Y", "NEXT_ORDER:Next Order Coupons", "GIFT_CARD:Gift Card", "EWALLET:eWallet", Required = true)]
    public string ProgramType { get; set; } = "PROMOTION";
    [Float("Discount (%)")] public decimal Discount { get; set; }
    [Monetary("Minimum Purchase")] public decimal MinimumAmount { get; set; }
    [Date("Start Date")] public DateOnly? DateFrom { get; set; }
    [Date("End Date")] public DateOnly? DateTo { get; set; }
    [Integer("Sequence")] public int Sequence { get; set; } = 10;
    [Boolean("Active")] public bool Active { get; set; } = true;
}

[SakaModel("sale.order.template", "Quotation Template", Order = "Sequence", ReadPermission = Perm.SR, WritePermission = Perm.SW, AllowGenericWrite = true)]
public sealed class QuotationTemplate
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Quotation Template", Required = true)] public string Name { get; set; } = string.Empty;
    [Integer("Quotation Validity (days)")] public int NumberOfDays { get; set; } = 30;
    [Boolean("Online Signature")] public bool RequireSignature { get; set; } = true;
    [Boolean("Online Payment")] public bool RequirePayment { get; set; }
    [Text("Terms and Conditions")] public string? Note { get; set; }
    [Integer("Sequence")] public int Sequence { get; set; } = 10;
    [Boolean("Active")] public bool Active { get; set; } = true;
}

[SakaModel("quotation.document", "Quotation Header/Footer", Order = "Sequence", ReadPermission = Perm.SR, WritePermission = Perm.SW, AllowGenericWrite = true)]
public sealed class QuotationDocument
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Name", Required = true)] public string Name { get; set; } = string.Empty;
    [Selection("Type", "HEADER:Header", "FOOTER:Footer", Required = true)] public string DocumentType { get; set; } = "HEADER";
    [Text("Content")] public string? Content { get; set; }
    [Integer("Sequence")] public int Sequence { get; set; } = 10;
    [Boolean("Active")] public bool Active { get; set; } = true;
}

[SakaModel("delivery.carrier", "Delivery Method", Order = "Sequence", ReadPermission = Perm.IR, WritePermission = Perm.IW, AllowGenericWrite = true)]
public sealed class DeliveryCarrier
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Delivery Method", Required = true)] public string Name { get; set; } = string.Empty;
    [Selection("Provider", "FIXED:Fixed Price", "BASE_ON_RULE:Based on Rules", "PICKUP:Pickup in store")] public string DeliveryType { get; set; } = "FIXED";
    [Monetary("Fixed Price")] public decimal FixedPrice { get; set; }
    [Monetary("Free if order amount is above")] public decimal FreeOverAmount { get; set; }
    [Integer("Sequence")] public int Sequence { get; set; } = 10;
    [Boolean("Active")] public bool Active { get; set; } = true;
}

[SakaModel("mail.activity.type", "Activity Type", Order = "Sequence", ReadPermission = Perm.SR, WritePermission = Perm.SW, AllowGenericWrite = true)]
public sealed class ActivityType
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Name", Required = true)] public string Name { get; set; } = string.Empty;
    [Selection("Action", "DEFAULT:None", "UPLOAD_FILE:Upload Document", "PHONECALL:Phonecall", "MEETING:Meeting")] public string Category { get; set; } = "DEFAULT";
    [Char("Default Summary")] public string? Summary { get; set; }
    [Integer("Schedule (days)")] public int DelayCount { get; set; }
    [Char("Model", Help = "Kosong = semua dokumen; mis. sale.order")] public string? ResModel { get; set; }
    [Integer("Sequence")] public int Sequence { get; set; } = 10;
    [Boolean("Active")] public bool Active { get; set; } = true;
}

[SakaModel("mail.activity.plan", "Activity Plan", Order = "Name", ReadPermission = Perm.SR, WritePermission = Perm.SW, AllowGenericWrite = true)]
public sealed class ActivityPlan
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Plan Name", Required = true)] public string Name { get; set; } = string.Empty;
    [Char("Model", Required = true)] public string ResModel { get; set; } = "sale.order";
    [Text("Steps", Help = "Satu aktivitas per baris")] public string? Steps { get; set; }
    [Boolean("Active")] public bool Active { get; set; } = true;
}

// ---------------- Products (shared) ----------------
[SakaModel("product.attribute", "Product Attribute", Order = "Sequence", ReadPermission = Perm.IR, WritePermission = Perm.IW, AllowGenericWrite = true)]
public sealed class ProductAttribute
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Attribute", Required = true)] public string Name { get; set; } = string.Empty;
    [Selection("Display Type", "RADIO:Radio", "PILLS:Pills", "SELECT:Select", "COLOR:Color", "MULTI:Multi-checkbox")] public string DisplayType { get; set; } = "RADIO";
    [Selection("Variant Creation", "ALWAYS:Instantly", "DYNAMIC:Dynamically", "NO_VARIANT:Never")] public string CreateVariant { get; set; } = "ALWAYS";
    [Char("Values", Help = "Pisahkan dengan koma, mis. S, M, L")] public string? Values { get; set; }
    [Integer("Sequence")] public int Sequence { get; set; } = 10;
    [Boolean("Active")] public bool Active { get; set; } = true;
}

[SakaModel("product.combo", "Combo Choice", Order = "Sequence", ReadPermission = Perm.SR, WritePermission = Perm.SW, AllowGenericWrite = true)]
public sealed class ProductCombo
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Combo Choice", Required = true)] public string Name { get; set; } = string.Empty;
    [Many2Many("product.product", "Products", Name = "product_ids", Relation = "product_combo_rel")]
    public List<Item> Products { get; set; } = [];
    [Monetary("Combo Price")] public decimal BasePrice { get; set; }
    [Integer("Sequence")] public int Sequence { get; set; } = 10;
}

[SakaModel("product.tag", "Product Tag", Order = "Name", ReadPermission = Perm.IR, WritePermission = Perm.IW, AllowGenericWrite = true)]
public sealed class ProductTag
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Tag Name", Required = true)] public string Name { get; set; } = string.Empty;
    [Char("Color", Help = "Hex, mis. #3C91E6")] public string? Color { get; set; }
}

[SakaModel("uom.uom", "Unit of Measure", Order = "Sequence", ReadPermission = Perm.IR, WritePermission = Perm.IW, AllowGenericWrite = true)]
public sealed class UnitOfMeasure
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Unit Name", Required = true)] public string Name { get; set; } = string.Empty;
    [Many2One("uom.uom", "Reference Unit", OnDelete = "restrict", Help = "Kosong = satuan dasar; packaging = kelipatan satuan referensi")]
    public Guid? RelativeUomId { get; set; }
    [Float("Contains", Digits = 4, Help = "Jumlah satuan referensi dalam satu unit ini")] public decimal RelativeFactor { get; set; } = 1;
    [Float("Rounding Precision", Digits = 4)] public decimal Rounding { get; set; } = 0.01m;
    [Integer("Sequence")] public int Sequence { get; set; } = 10;
    [Boolean("Active")] public bool Active { get; set; } = true;
}

[SakaModel("payment.provider", "Payment Provider", Order = "Sequence", ReadPermission = Perm.AR, WritePermission = Perm.AW, AllowGenericWrite = true)]
public sealed class PaymentProvider
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Name", Required = true)] public string Name { get; set; } = string.Empty;
    [Char("Code", Required = true)] public string Code { get; set; } = string.Empty;
    [Selection("State", "DISABLED:Disabled", "ENABLED:Enabled", "TEST:Test Mode", Required = true)] public string State { get; set; } = "DISABLED";
    [Many2One("account.journal", "Payment Journal", OnDelete = "set null")] public Guid? JournalId { get; set; }
    [Integer("Sequence")] public int Sequence { get; set; } = 10;
}

[SakaModel("payment.method", "Payment Method", Order = "Sequence", ReadPermission = Perm.AR, WritePermission = Perm.AW, AllowGenericWrite = true)]
public sealed class PaymentMethod
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Name", Required = true)] public string Name { get; set; } = string.Empty;
    [Char("Code", Required = true)] public string Code { get; set; } = string.Empty;
    [Many2One("payment.provider", "Provider", OnDelete = "set null")] public Guid? ProviderId { get; set; }
    [Integer("Sequence")] public int Sequence { get; set; } = 10;
    [Boolean("Active")] public bool Active { get; set; } = true;
}

// ---------------- Purchase ----------------
[SakaModel("purchase.requisition", "Purchase Agreement", RecName = nameof(Reference), Order = "Reference", ReadPermission = Perm.PR, WritePermission = Perm.PW, AllowGenericWrite = true)]
public sealed class PurchaseAgreement
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Reference", Required = true)] public string Reference { get; set; } = string.Empty;
    [Selection("Agreement Type", "BLANKET:Blanket Order", "PURCHASE_TEMPLATE:Purchase Template", Required = true)] public string RequisitionType { get; set; } = "BLANKET";
    [Many2One("res.partner", "Vendor", OnDelete = "set null")] public Guid? VendorId { get; set; }
    [Date("Start Date")] public DateOnly? DateStart { get; set; }
    [Date("End Date")] public DateOnly? DateEnd { get; set; }
    [Selection("Status", "DRAFT:Draft", "CONFIRMED:Confirmed", "DONE:Closed", "CANCEL:Cancelled", Tracking = true)] public string State { get; set; } = "DRAFT";
    [Text("Terms and Conditions")] public string? Description { get; set; }
}

[SakaModel("product.supplierinfo", "Vendor Pricelist", Order = "Sequence", ReadPermission = Perm.PR, WritePermission = Perm.PW, AllowGenericWrite = true)]
public sealed class VendorPricelist
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Many2One("res.partner", "Vendor", Required = true, OnDelete = "cascade")] public Guid PartnerId { get; set; }
    [Many2One("product.product", "Product", OnDelete = "cascade")] public Guid? ProductId { get; set; }
    [Char("Vendor Product Code")] public string? ProductCode { get; set; }
    [Float("Minimum Quantity")] public decimal MinQty { get; set; }
    [Monetary("Unit Price")] public decimal Price { get; set; }
    [Integer("Lead Time (days)")] public int Delay { get; set; } = 1;
    [Date("Valid From")] public DateOnly? DateStart { get; set; }
    [Date("Valid Until")] public DateOnly? DateEnd { get; set; }
    [Integer("Sequence")] public int Sequence { get; set; } = 10;
}

// ---------------- Inventory ----------------
[SakaModel("stock.picking.type", "Operation Type", Order = "Sequence", ReadPermission = Perm.IR, WritePermission = Perm.IW, AllowGenericWrite = true)]
public sealed class OperationType
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Operation Type", Required = true)] public string Name { get; set; } = string.Empty;
    [Selection("Type of Operation", "INCOMING:Receipt", "OUTGOING:Delivery", "INTERNAL:Internal Transfer", "MRP_OPERATION:Manufacturing", Required = true)] public string Code { get; set; } = "INTERNAL";
    [Char("Sequence Prefix")] public string? SequenceCode { get; set; }
    [Many2One("stock.warehouse", "Warehouse", OnDelete = "cascade")] public Guid? WarehouseId { get; set; }
    [Many2One("stock.location", "Default Source Location", OnDelete = "set null")] public Guid? DefaultLocationSrcId { get; set; }
    [Many2One("stock.location", "Default Destination Location", OnDelete = "set null")] public Guid? DefaultLocationDestId { get; set; }
    [Integer("Sequence")] public int Sequence { get; set; } = 10;
    [Boolean("Active")] public bool Active { get; set; } = true;
}

[SakaModel("stock.location", "Location", RecName = nameof(CompleteName), Order = "CompleteName", ReadPermission = Perm.IR, WritePermission = Perm.IW, AllowGenericWrite = true)]
public sealed class StockLocation
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Full Location Name", Required = true)] public string CompleteName { get; set; } = string.Empty;
    [Many2One("stock.location", "Parent Location", OnDelete = "restrict")] public Guid? LocationId { get; set; }
    [Selection("Location Type", "SUPPLIER:Vendor", "VIEW:View", "INTERNAL:Internal", "CUSTOMER:Customer", "INVENTORY:Inventory Loss", "PRODUCTION:Production", "TRANSIT:Transit", Required = true)]
    public string Usage { get; set; } = "INTERNAL";
    [Many2One("stock.warehouse", "Warehouse", OnDelete = "cascade")] public Guid? WarehouseId { get; set; }
    [Boolean("Is a Scrap Location?")] public bool ScrapLocation { get; set; }
    [Char("Barcode")] public string? Barcode { get; set; }
    [Boolean("Active")] public bool Active { get; set; } = true;
}

[SakaModel("stock.route", "Inventory Route", Order = "Sequence", ReadPermission = Perm.IR, WritePermission = Perm.IW, AllowGenericWrite = true)]
public sealed class StockRoute
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Route", Required = true)] public string Name { get; set; } = string.Empty;
    [Boolean("Applicable on Product")] public bool ProductSelectable { get; set; } = true;
    [Boolean("Applicable on Product Category")] public bool ProductCategorySelectable { get; set; }
    [Boolean("Applicable on Warehouse")] public bool WarehouseSelectable { get; set; }
    [Boolean("Applicable on Sales Order Line")] public bool SaleSelectable { get; set; }
    [Integer("Sequence")] public int Sequence { get; set; } = 10;
    [Boolean("Active")] public bool Active { get; set; } = true;
}

[SakaModel("stock.rule", "Stock Rule", Order = "Sequence", ReadPermission = Perm.IR, WritePermission = Perm.IW, AllowGenericWrite = true)]
public sealed class StockRule
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Name", Required = true)] public string Name { get; set; } = string.Empty;
    [Selection("Action", "PULL:Pull From", "PUSH:Push To", "PULL_PUSH:Pull & Push", "BUY:Buy", "MANUFACTURE:Manufacture", Required = true)] public string Action { get; set; } = "PULL";
    [Many2One("stock.route", "Route", Required = true, OnDelete = "cascade")] public Guid RouteId { get; set; }
    [Many2One("stock.picking.type", "Operation Type", OnDelete = "set null")] public Guid? PickingTypeId { get; set; }
    [Many2One("stock.location", "Source Location", OnDelete = "set null")] public Guid? LocationSrcId { get; set; }
    [Many2One("stock.location", "Destination Location", OnDelete = "set null")] public Guid? LocationDestId { get; set; }
    [Integer("Lead Time (days)")] public int Delay { get; set; }
    [Integer("Sequence")] public int Sequence { get; set; } = 20;
    [Boolean("Active")] public bool Active { get; set; } = true;
}

[SakaModel("stock.storage.category", "Storage Category", Order = "Name", ReadPermission = Perm.IR, WritePermission = Perm.IW, AllowGenericWrite = true)]
public sealed class StorageCategory
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Storage Category", Required = true)] public string Name { get; set; } = string.Empty;
    [Float("Max Weight (kg)")] public decimal MaxWeight { get; set; }
    [Selection("Allow New Product", "EMPTY:If location is empty", "SAME:If products are the same", "MIXED:Allow mixed products")] public string AllowNewProduct { get; set; } = "MIXED";
}

[SakaModel("stock.putaway.rule", "Putaway Rule", Order = "Sequence", ReadPermission = Perm.IR, WritePermission = Perm.IW, AllowGenericWrite = true)]
public sealed class PutawayRule
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Many2One("product.product", "Product", OnDelete = "cascade")] public Guid? ProductId { get; set; }
    [Many2One("product.category", "Product Category", OnDelete = "cascade")] public Guid? CategoryId { get; set; }
    [Many2One("stock.location", "When product arrives in", Required = true, OnDelete = "cascade")] public Guid LocationInId { get; set; }
    [Many2One("stock.location", "Store to sublocation", Required = true, OnDelete = "cascade")] public Guid LocationOutId { get; set; }
    [Many2One("stock.storage.category", "Having Category", OnDelete = "set null")] public Guid? StorageCategoryId { get; set; }
    [Integer("Priority")] public int Sequence { get; set; } = 10;
    [Boolean("Active")] public bool Active { get; set; } = true;
}

[SakaModel("stock.package.type", "Package Type", Order = "Sequence", ReadPermission = Perm.IR, WritePermission = Perm.IW, AllowGenericWrite = true)]
public sealed class PackageType
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Package Type", Required = true)] public string Name { get; set; } = string.Empty;
    [Float("Height (cm)")] public decimal Height { get; set; }
    [Float("Width (cm)")] public decimal Width { get; set; }
    [Float("Length (cm)")] public decimal PackagingLength { get; set; }
    [Float("Max Weight (kg)")] public decimal MaxWeight { get; set; }
    [Char("Barcode")] public string? Barcode { get; set; }
    [Integer("Sequence")] public int Sequence { get; set; } = 10;
}

[SakaModel("stock.package", "Package", Order = "Name", ReadPermission = Perm.IR, WritePermission = Perm.IW, AllowGenericWrite = true)]
public sealed class StockPackage
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Package Reference", Required = true)] public string Name { get; set; } = string.Empty;
    [Many2One("stock.package.type", "Package Type", OnDelete = "set null")] public Guid? PackageTypeId { get; set; }
    [Many2One("stock.warehouse", "Warehouse", OnDelete = "set null")] public Guid? WarehouseId { get; set; }
    [Many2One("stock.location", "Location", OnDelete = "set null")] public Guid? LocationId { get; set; }
    [Date("Pack Date")] public DateOnly? PackDate { get; set; }
}

[SakaModel("stock.lot", "Lot/Serial Number", Order = "Name", ReadPermission = Perm.IR, WritePermission = Perm.IW, AllowGenericWrite = true)]
public sealed class StockLot
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Lot/Serial Number", Required = true)] public string Name { get; set; } = string.Empty;
    [Many2One("product.product", "Product", Required = true, OnDelete = "restrict")] public Guid ProductId { get; set; }
    [Char("Internal Reference")] public string? Ref { get; set; }
    [Date("Expiration Date")] public DateOnly? ExpirationDate { get; set; }
    [Text("Description")] public string? Note { get; set; }
}

[SakaModel("stock.picking.batch", "Batch Transfer", Order = "Name", ReadPermission = Perm.IR, WritePermission = Perm.IW, AllowGenericWrite = true)]
public sealed class PickingBatch
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Batch Transfer", Required = true)] public string Name { get; set; } = string.Empty;
    [Many2One("res.users", "Responsible", OnDelete = "set null")] public Guid? UserId { get; set; }
    [Many2One("stock.picking.type", "Operation Type", OnDelete = "set null")] public Guid? PickingTypeId { get; set; }
    [Date("Scheduled Date")] public DateOnly? ScheduledDate { get; set; }
    [Boolean("Wave Transfer")] public bool IsWave { get; set; }
    [Selection("Status", "DRAFT:Draft", "IN_PROGRESS:In progress", "DONE:Done", "CANCEL:Cancelled", Tracking = true)] public string State { get; set; } = "DRAFT";
    [Text("Transfers", Help = "Nomor dokumen transfer dalam batch ini")] public string? Pickings { get; set; }
}

[SakaModel("stock.scrap", "Scrap", Order = "Name", ReadPermission = Perm.IR, WritePermission = Perm.IW, AllowGenericWrite = true)]
public sealed class StockScrap
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Reference", Required = true)] public string Name { get; set; } = string.Empty;
    [Many2One("product.product", "Product", Required = true, OnDelete = "restrict")] public Guid ProductId { get; set; }
    [Float("Quantity")] public decimal ScrapQty { get; set; } = 1;
    [Many2One("stock.warehouse", "Warehouse", OnDelete = "set null")] public Guid? WarehouseId { get; set; }
    [Many2One("stock.lot", "Lot/Serial", OnDelete = "set null")] public Guid? LotId { get; set; }
    [Char("Source Document")] public string? Origin { get; set; }
    [Date("Date")] public DateOnly? DateDone { get; set; }
    [Selection("Status", "DRAFT:Draft", "DONE:Done", Tracking = true)] public string State { get; set; } = "DRAFT";
}

[SakaModel("stock.landed.cost", "Landed Cost", Order = "Name", ReadPermission = Perm.IR, WritePermission = Perm.IW, AllowGenericWrite = true)]
public sealed class LandedCost
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Reference", Required = true)] public string Name { get; set; } = string.Empty;
    [Date("Date", Required = true)] public DateOnly Date { get; set; } = DateOnly.FromDateTime(DateTime.UtcNow);
    [Many2One("stock.picking.in", "Receipt", OnDelete = "set null")] public Guid? ReceiptId { get; set; }
    [Many2One("account.move", "Vendor Bill", OnDelete = "set null")] public Guid? VendorBillId { get; set; }
    [Selection("Split Method", "EQUAL:Equal", "BY_QUANTITY:By Quantity", "BY_CURRENT_COST_PRICE:By Current Cost", "BY_WEIGHT:By Weight", "BY_VOLUME:By Volume")] public string SplitMethod { get; set; } = "EQUAL";
    [Monetary("Total")] public decimal AmountTotal { get; set; }
    [Selection("Status", "DRAFT:Draft", "DONE:Posted", "CANCEL:Cancelled", Tracking = true)] public string State { get; set; } = "DRAFT";
    [Text("Description")] public string? Description { get; set; }
}

[SakaModel("stock.warehouse.orderpoint", "Reordering Rule", Order = "Name", ReadPermission = Perm.IR, WritePermission = Perm.IW, AllowGenericWrite = true)]
public sealed class ReorderingRule
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Name", Required = true)] public string Name { get; set; } = string.Empty;
    [Many2One("product.product", "Product", Required = true, OnDelete = "cascade")] public Guid ProductId { get; set; }
    [Many2One("stock.warehouse", "Warehouse", Required = true, OnDelete = "cascade")] public Guid WarehouseId { get; set; }
    [Float("Min Quantity")] public decimal ProductMinQty { get; set; }
    [Float("Max Quantity")] public decimal ProductMaxQty { get; set; }
    [Float("Multiple Quantity")] public decimal QtyMultiple { get; set; } = 1;
    [Selection("Trigger", "AUTO:Auto", "MANUAL:Manual")] public string Trigger { get; set; } = "MANUAL";
    [Many2One("stock.route", "Route", OnDelete = "set null")] public Guid? RouteId { get; set; }
    [Boolean("Active")] public bool Active { get; set; } = true;
}

// ---------------- Invoicing ----------------
[SakaModel("res.currency", "Currency", Order = "Name", ReadPermission = Perm.AR, WritePermission = Perm.AW, AllowGenericWrite = true)]
public sealed class Currency
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Currency", Required = true, Help = "Kode ISO 4217, mis. IDR")] public string Name { get; set; } = string.Empty;
    [Char("Symbol", Required = true)] public string Symbol { get; set; } = string.Empty;
    [Char("Currency Name")] public string? FullName { get; set; }
    [Float("Rate (per IDR)", Digits = 6, Help = "Nilai 1 unit mata uang ini dalam IDR")] public decimal Rate { get; set; } = 1;
    [Float("Rounding Factor", Digits = 6)] public decimal Rounding { get; set; } = 0.01m;
    [Boolean("Active")] public bool Active { get; set; } = true;
}

[SakaModel("account.tax.group", "Tax Group", Order = "Sequence", ReadPermission = Perm.AR, WritePermission = Perm.AW, AllowGenericWrite = true)]
public sealed class TaxGroup
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Name", Required = true)] public string Name { get; set; } = string.Empty;
    [Many2One("account.account", "Tax Payable Account", OnDelete = "set null")] public Guid? TaxPayableAccountId { get; set; }
    [Many2One("account.account", "Tax Receivable Account", OnDelete = "set null")] public Guid? TaxReceivableAccountId { get; set; }
    [Integer("Sequence")] public int Sequence { get; set; } = 10;
}

[SakaModel("account.tax", "Tax", Order = "Sequence", ReadPermission = Perm.AR, WritePermission = Perm.AW, AllowGenericWrite = true)]
public sealed class Tax
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Tax Name", Required = true)] public string Name { get; set; } = string.Empty;
    [Selection("Tax Type", "SALE:Sales", "PURCHASE:Purchases", "NONE:None", Required = true)] public string TypeTaxUse { get; set; } = "SALE";
    [Selection("Tax Computation", "PERCENT:Percentage of Price", "FIXED:Fixed", "DIVISION:Percentage of Price Tax Included", "GROUP:Group of Taxes")] public string AmountType { get; set; } = "PERCENT";
    [Float("Amount", Digits = 4)] public decimal Amount { get; set; }
    [Boolean("Included in Price")] public bool PriceInclude { get; set; }
    [Many2One("account.tax.group", "Tax Group", OnDelete = "set null")] public Guid? TaxGroupId { get; set; }
    [Many2One("account.account", "Tax Account", OnDelete = "set null")] public Guid? AccountId { get; set; }
    [Char("Label on Invoices")] public string? InvoiceLabel { get; set; }
    [Integer("Sequence")] public int Sequence { get; set; } = 1;
    [Boolean("Active")] public bool Active { get; set; } = true;
}

[SakaModel("account.journal", "Journal", CodeField = nameof(Code), Order = "Sequence", ReadPermission = Perm.AR, WritePermission = Perm.AW, AllowGenericWrite = true)]
public sealed class AccountJournal
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Journal Name", Required = true)] public string Name { get; set; } = string.Empty;
    [Char("Short Code", Required = true)] public string Code { get; set; } = string.Empty;
    [Selection("Type", "SALE:Sales", "PURCHASE:Purchase", "CASH:Cash", "BANK:Bank", "CREDIT:Credit Card", "GENERAL:Miscellaneous", Required = true)] public string Type { get; set; } = "GENERAL";
    [Many2One("account.account", "Default Account", OnDelete = "set null")] public Guid? DefaultAccountId { get; set; }
    [Many2One("res.currency", "Currency", OnDelete = "set null")] public Guid? CurrencyId { get; set; }
    [Many2One("account.journal.group", "Ledger Group", OnDelete = "set null")] public Guid? JournalGroupId { get; set; }
    [Integer("Sequence")] public int Sequence { get; set; } = 10;
    [Boolean("Active")] public bool Active { get; set; } = true;
}

[SakaModel("account.journal.group", "Ledger Group", Order = "Sequence", ReadPermission = Perm.AR, WritePermission = Perm.AW, AllowGenericWrite = true)]
public sealed class JournalGroup
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Ledger Group", Required = true)] public string Name { get; set; } = string.Empty;
    [Text("Excluded Journals", Help = "Kode jurnal yang tidak dihitung di ledger ini, pisahkan koma")] public string? ExcludedJournals { get; set; }
    [Integer("Sequence")] public int Sequence { get; set; } = 10;
}

[SakaModel("account.fiscal.position", "Fiscal Position", Order = "Sequence", ReadPermission = Perm.AR, WritePermission = Perm.AW, AllowGenericWrite = true)]
public sealed class FiscalPosition
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Fiscal Position", Required = true)] public string Name { get; set; } = string.Empty;
    [Boolean("Detect Automatically")] public bool AutoApply { get; set; }
    [Boolean("VAT required")] public bool VatRequired { get; set; }
    [Char("Country Code")] public string? CountryCode { get; set; }
    [Text("Tax Mapping", Help = "Satu baris per pemetaan, mis. PPN 11% => PPN 0%")] public string? TaxMapping { get; set; }
    [Text("Legal Notes")] public string? Note { get; set; }
    [Integer("Sequence")] public int Sequence { get; set; } = 10;
    [Boolean("Active")] public bool Active { get; set; } = true;
}

[SakaModel("account.cash.rounding", "Cash Rounding", Order = "Name", ReadPermission = Perm.AR, WritePermission = Perm.AW, AllowGenericWrite = true)]
public sealed class CashRounding
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Name", Required = true)] public string Name { get; set; } = string.Empty;
    [Float("Rounding Precision", Digits = 4)] public decimal Rounding { get; set; } = 100;
    [Selection("Rounding Strategy", "BIGGEST_TAX:Modify tax amount", "ADD_INVOICE_LINE:Add a rounding line")] public string Strategy { get; set; } = "ADD_INVOICE_LINE";
    [Selection("Rounding Method", "UP:Up", "DOWN:Down", "HALF-UP:Nearest")] public string RoundingMethod { get; set; } = "HALF-UP";
    [Many2One("account.account", "Profit Account", OnDelete = "set null")] public Guid? ProfitAccountId { get; set; }
    [Many2One("account.account", "Loss Account", OnDelete = "set null")] public Guid? LossAccountId { get; set; }
}

[SakaModel("account.payment.term", "Payment Term", Order = "Sequence", ReadPermission = Perm.AR, WritePermission = Perm.AW, AllowGenericWrite = true)]
public sealed class PaymentTerm
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Payment Terms", Required = true)] public string Name { get; set; } = string.Empty;
    [Integer("Due (days)", Help = "Jatuh tempo, hari setelah tanggal invoice")] public int Days { get; set; }
    [Float("Early Discount (%)")] public decimal EarlyDiscount { get; set; }
    [Integer("Early Discount within (days)")] public int DiscountDays { get; set; }
    [Text("Description on Invoices")] public string? Note { get; set; }
    [Integer("Sequence")] public int Sequence { get; set; } = 10;
    [Boolean("Active")] public bool Active { get; set; } = true;
}

[SakaModel("account.incoterms", "Incoterm", CodeField = nameof(Code), Order = "Code", ReadPermission = Perm.AR, WritePermission = Perm.AW, AllowGenericWrite = true)]
public sealed class Incoterm
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Code", Required = true)] public string Code { get; set; } = string.Empty;
    [Char("Name", Required = true)] public string Name { get; set; } = string.Empty;
    [Boolean("Active")] public bool Active { get; set; } = true;
}

[SakaModel("account.analytic.plan", "Analytic Plan", Order = "Sequence", ReadPermission = Perm.AR, WritePermission = Perm.AW, AllowGenericWrite = true)]
public sealed class AnalyticPlan
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Analytic Plan", Required = true)] public string Name { get; set; } = string.Empty;
    [Many2One("account.analytic.plan", "Parent", OnDelete = "cascade")] public Guid? ParentId { get; set; }
    [Selection("Default Applicability", "OPTIONAL:Optional", "MANDATORY:Mandatory", "UNAVAILABLE:Unavailable")] public string DefaultApplicability { get; set; } = "OPTIONAL";
    [Integer("Sequence")] public int Sequence { get; set; } = 10;
}

[SakaModel("account.analytic.account", "Analytic Account", CodeField = nameof(Code), Order = "Name", ReadPermission = Perm.AR, WritePermission = Perm.AW, AllowGenericWrite = true)]
public sealed class AnalyticAccount
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Char("Analytic Account", Required = true)] public string Name { get; set; } = string.Empty;
    [Char("Reference")] public string? Code { get; set; }
    [Many2One("account.analytic.plan", "Plan", Required = true, OnDelete = "restrict")] public Guid PlanId { get; set; }
    [Many2One("res.partner", "Customer", OnDelete = "set null")] public Guid? PartnerId { get; set; }
    [Boolean("Active")] public bool Active { get; set; } = true;
}

[SakaModel("account.analytic.distribution.model", "Analytic Distribution Model", Order = "Sequence", ReadPermission = Perm.AR, WritePermission = Perm.AW, AllowGenericWrite = true)]
public sealed class AnalyticDistributionModel
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; set; }
    [Many2One("res.partner", "Partner", OnDelete = "cascade")] public Guid? PartnerId { get; set; }
    [Many2One("product.product", "Product", OnDelete = "cascade")] public Guid? ProductId { get; set; }
    [Many2One("product.category", "Product Category", OnDelete = "cascade")] public Guid? ProductCategoryId { get; set; }
    [Char("Accounts Prefix")] public string? AccountPrefix { get; set; }
    [Many2One("account.analytic.account", "Analytic Account", Required = true, OnDelete = "cascade")] public Guid AnalyticAccountId { get; set; }
    [Float("Percentage")] public decimal Percentage { get; set; } = 100;
    [Integer("Sequence")] public int Sequence { get; set; } = 10;
}

/// <summary>Table mapping + default records for the configuration models.</summary>
public static class ConfigModels
{
    /// <summary>(entity, table, schema). All have Id key and CompanyId (tenant scoping by the ORM).</summary>
    public static readonly (Type Type, string Table, string Schema)[] Tables =
    [
        (typeof(SalesTeam), "sales_teams", "commercial"),
        (typeof(SalesTag), "sales_tags", "commercial"),
        (typeof(Pricelist), "pricelists", "commercial"),
        (typeof(LoyaltyProgram), "loyalty_programs", "commercial"),
        (typeof(QuotationTemplate), "quotation_templates", "commercial"),
        (typeof(QuotationDocument), "quotation_documents", "commercial"),
        (typeof(DeliveryCarrier), "delivery_carriers", "inventory"),
        (typeof(ActivityType), "activity_types", "identity"),
        (typeof(ActivityPlan), "activity_plans", "identity"),
        (typeof(ProductAttribute), "product_attributes", "inventory"),
        (typeof(ProductCombo), "product_combos", "inventory"),
        (typeof(ProductTag), "product_tags", "inventory"),
        (typeof(UnitOfMeasure), "uoms", "inventory"),
        (typeof(PaymentProvider), "payment_providers", "accounting"),
        (typeof(PaymentMethod), "payment_methods", "accounting"),
        (typeof(PurchaseAgreement), "purchase_agreements", "commercial"),
        (typeof(VendorPricelist), "vendor_pricelists", "commercial"),
        (typeof(OperationType), "operation_types", "inventory"),
        (typeof(StockLocation), "stock_locations", "inventory"),
        (typeof(StockRoute), "stock_routes", "inventory"),
        (typeof(StockRule), "stock_rules", "inventory"),
        (typeof(StorageCategory), "storage_categories", "inventory"),
        (typeof(PutawayRule), "putaway_rules", "inventory"),
        (typeof(PackageType), "package_types", "inventory"),
        (typeof(StockPackage), "stock_packages", "inventory"),
        (typeof(StockLot), "stock_lots", "inventory"),
        (typeof(PickingBatch), "picking_batches", "inventory"),
        (typeof(StockScrap), "stock_scraps", "inventory"),
        (typeof(LandedCost), "landed_costs", "inventory"),
        (typeof(ReorderingRule), "reordering_rules", "inventory"),
        (typeof(Currency), "currencies", "accounting"),
        (typeof(TaxGroup), "tax_groups", "accounting"),
        (typeof(Tax), "taxes", "accounting"),
        (typeof(AccountJournal), "journals", "accounting"),
        (typeof(JournalGroup), "journal_groups", "accounting"),
        (typeof(FiscalPosition), "fiscal_positions", "accounting"),
        (typeof(CashRounding), "cash_roundings", "accounting"),
        (typeof(PaymentTerm), "payment_terms", "accounting"),
        (typeof(Incoterm), "incoterms", "accounting"),
        (typeof(AnalyticPlan), "analytic_plans", "accounting"),
        (typeof(AnalyticAccount), "analytic_accounts", "accounting"),
        (typeof(AnalyticDistributionModel), "analytic_distribution_models", "accounting")
    ];

    public static void Map(ModelBuilder mb, Func<string, string?> schema)
    {
        foreach (var (type, table, sch) in Tables)
        {
            var b = mb.Entity(type);
            b.ToTable(table, schema(sch));
            b.HasKey("Id");
            b.HasIndex("CompanyId");
        }
        mb.Entity<ProductCombo>().HasMany(x => x.Products).WithMany()
            .UsingEntity<Dictionary<string, object>>(
                "product_combo_rel",
                r => r.HasOne<Item>().WithMany().HasForeignKey("ItemId").OnDelete(DeleteBehavior.Cascade),
                l => l.HasOne<ProductCombo>().WithMany().HasForeignKey("ComboId").OnDelete(DeleteBehavior.Cascade),
                j =>
                {
                    j.ToTable("product_combo_rel", schema("inventory"));
                    j.HasKey("ComboId", "ItemId");
                });
    }

    /// <summary>Default records (like the data files a module installs). Each model is seeded only while it is still empty.</summary>
    public static async Task EnsureDefaultsAsync(SakaDbContext db, Guid companyId, CancellationToken ct = default)
    {
        var changed = false;
        async Task Seed<T>(Func<IEnumerable<T>> rows) where T : class
        {
            var set = db.Set<T>();
            if (await set.AnyAsync(e => EF.Property<Guid>(e, "CompanyId") == companyId, ct)) return;
            foreach (var r in rows())
            {
                typeof(T).GetProperty("CompanyId")!.SetValue(r, companyId);
                set.Add(r);
            }
            changed = true;
        }

        await Seed(() => new[]
        {
            new SalesTeam { Name = "Sales", Sequence = 1 },
            new SalesTeam { Name = "Website", Sequence = 2 },
            new SalesTeam { Name = "Point of Sale", Sequence = 3 }
        });
        await Seed(() => new[]
        {
            new ActivityType { Name = "Email", Sequence = 1, Summary = "Kirim email" },
            new ActivityType { Name = "Call", Category = "PHONECALL", Sequence = 2, DelayCount = 2 },
            new ActivityType { Name = "Meeting", Category = "MEETING", Sequence = 3 },
            new ActivityType { Name = "To-Do", Sequence = 4, DelayCount = 5 },
            new ActivityType { Name = "Upload Document", Category = "UPLOAD_FILE", Sequence = 5 }
        });
        await Seed(() =>
        {
            var unit = new UnitOfMeasure { Name = "Units", Sequence = 1, Rounding = 0.01m };
            var kg = new UnitOfMeasure { Name = "kg", Sequence = 10, Rounding = 0.001m };
            var l = new UnitOfMeasure { Name = "L", Sequence = 20, Rounding = 0.001m };
            var m = new UnitOfMeasure { Name = "m", Sequence = 30, Rounding = 0.01m };
            var hour = new UnitOfMeasure { Name = "Hours", Sequence = 40, Rounding = 0.01m };
            return new[]
            {
                unit, kg, l, m, hour,
                new UnitOfMeasure { Name = "Dozens", RelativeUomId = unit.Id, RelativeFactor = 12, Sequence = 2 },
                new UnitOfMeasure { Name = "Pack of 6", RelativeUomId = unit.Id, RelativeFactor = 6, Sequence = 3 },
                new UnitOfMeasure { Name = "g", RelativeUomId = kg.Id, RelativeFactor = 0.001m, Sequence = 11 },
                new UnitOfMeasure { Name = "Days", RelativeUomId = hour.Id, RelativeFactor = 8, Sequence = 41 }
            };
        });
        await Seed(() => new[]
        {
            new Currency { Name = "IDR", Symbol = "Rp", FullName = "Indonesian Rupiah", Rate = 1, Rounding = 1 },
            new Currency { Name = "USD", Symbol = "$", FullName = "US Dollar", Rate = 16000 },
            new Currency { Name = "EUR", Symbol = "€", FullName = "Euro", Rate = 17500, Active = false },
            new Currency { Name = "SGD", Symbol = "S$", FullName = "Singapore Dollar", Rate = 12000, Active = false }
        });
        await Seed(() => new[] { new TaxGroup { Name = "PPN", Sequence = 1 }, new TaxGroup { Name = "PPh", Sequence = 2 } });
        if (changed) await db.SaveChangesAsync(ct);
        var ppnGroup = await db.Set<TaxGroup>().Where(g => g.CompanyId == companyId && g.Name == "PPN").Select(g => (Guid?)g.Id).FirstOrDefaultAsync(ct);
        await Seed(() => new[]
        {
            new Tax { Name = "PPN 11%", TypeTaxUse = "SALE", Amount = 11, TaxGroupId = ppnGroup, InvoiceLabel = "PPN 11%", Sequence = 1 },
            new Tax { Name = "PPN 11% (Purchase)", TypeTaxUse = "PURCHASE", Amount = 11, TaxGroupId = ppnGroup, InvoiceLabel = "PPN 11%", Sequence = 2 },
            new Tax { Name = "PPN 0%", TypeTaxUse = "SALE", Amount = 0, TaxGroupId = ppnGroup, InvoiceLabel = "PPN 0%", Sequence = 3 },
            new Tax { Name = "PPN 12% (Barang Mewah)", TypeTaxUse = "SALE", Amount = 12, TaxGroupId = ppnGroup, InvoiceLabel = "PPN 12%", Sequence = 4, Active = false }
        });
        await Seed(() => new[]
        {
            new AccountJournal { Name = "Customer Invoices", Code = "INV", Type = "SALE", Sequence = 1 },
            new AccountJournal { Name = "Vendor Bills", Code = "BILL", Type = "PURCHASE", Sequence = 2 },
            new AccountJournal { Name = "Bank", Code = "BNK1", Type = "BANK", Sequence = 3 },
            new AccountJournal { Name = "Cash", Code = "CSH1", Type = "CASH", Sequence = 4 },
            new AccountJournal { Name = "Miscellaneous Operations", Code = "MISC", Type = "GENERAL", Sequence = 5 },
            new AccountJournal { Name = "Inventory Valuation", Code = "STJ", Type = "GENERAL", Sequence = 6 }
        });
        await Seed(() => new[]
        {
            new PaymentTerm { Name = "Immediate Payment", Days = 0, Sequence = 1 },
            new PaymentTerm { Name = "15 Days", Days = 15, Sequence = 2 },
            new PaymentTerm { Name = "30 Days", Days = 30, Sequence = 3 },
            new PaymentTerm { Name = "45 Days", Days = 45, Sequence = 4 },
            new PaymentTerm { Name = "2/7 Net 30", Days = 30, EarlyDiscount = 2, DiscountDays = 7, Sequence = 5 }
        });
        await Seed(() => new (string Code, string Name)[]
        {
            ("EXW", "EX WORKS"), ("FCA", "FREE CARRIER"), ("FAS", "FREE ALONGSIDE SHIP"), ("FOB", "FREE ON BOARD"),
            ("CFR", "COST AND FREIGHT"), ("CIF", "COST, INSURANCE AND FREIGHT"), ("CPT", "CARRIAGE PAID TO"),
            ("CIP", "CARRIAGE AND INSURANCE PAID TO"), ("DPU", "DELIVERED AT PLACE UNLOADED"), ("DAP", "DELIVERED AT PLACE"), ("DDP", "DELIVERED DUTY PAID")
        }.Select(x => new Incoterm { Code = x.Code, Name = x.Name }));
        await Seed(() => new[] { new FiscalPosition { Name = "Domestik (PKP)", AutoApply = true, CountryCode = "ID", Sequence = 1 }, new FiscalPosition { Name = "Ekspor (PPN 0%)", CountryCode = null, TaxMapping = "PPN 11% => PPN 0%", Sequence = 2 } });
        await Seed(() => new[] { new CashRounding { Name = "Pembulatan Rp 100", Rounding = 100 } });
        await Seed(() => new[] { new AnalyticPlan { Name = "Projects", Sequence = 1 }, new AnalyticPlan { Name = "Departments", Sequence = 2 } });
        await Seed(() => new[] { new PaymentProvider { Name = "Wire Transfer", Code = "custom", State = "ENABLED", Sequence = 1 }, new PaymentProvider { Name = "Demo", Code = "demo", State = "TEST", Sequence = 99 } });
        await Seed(() => new[] { new PaymentMethod { Name = "Bank Transfer", Code = "bank_transfer", Sequence = 1 }, new PaymentMethod { Name = "Card", Code = "card", Sequence = 2 }, new PaymentMethod { Name = "QRIS", Code = "qris", Sequence = 3 } });
        await Seed(() => new[] { new DeliveryCarrier { Name = "Standard Delivery", FixedPrice = 0, Sequence = 1 }, new DeliveryCarrier { Name = "Pickup in store", DeliveryType = "PICKUP", Sequence = 2 } });
        await Seed(() => new[] { new StockRoute { Name = "Buy", Sequence = 5 }, new StockRoute { Name = "Replenish on Order (MTO)", Sequence = 6, Active = false }, new StockRoute { Name = "Dropship", Sequence = 20, SaleSelectable = true } });

        // locations + operation types per warehouse
        if (!await db.Set<StockLocation>().AnyAsync(l => l.CompanyId == companyId, ct))
        {
            var partners = new StockLocation { CompanyId = companyId, CompleteName = "Partners", Usage = "VIEW" };
            var virt = new StockLocation { CompanyId = companyId, CompleteName = "Virtual Locations", Usage = "VIEW" };
            db.Set<StockLocation>().AddRange(partners, virt,
                new StockLocation { CompanyId = companyId, CompleteName = "Partners/Vendors", Usage = "SUPPLIER", LocationId = partners.Id },
                new StockLocation { CompanyId = companyId, CompleteName = "Partners/Customers", Usage = "CUSTOMER", LocationId = partners.Id },
                new StockLocation { CompanyId = companyId, CompleteName = "Virtual Locations/Inventory adjustment", Usage = "INVENTORY", LocationId = virt.Id },
                new StockLocation { CompanyId = companyId, CompleteName = "Virtual Locations/Scrap", Usage = "INVENTORY", ScrapLocation = true, LocationId = virt.Id },
                new StockLocation { CompanyId = companyId, CompleteName = "Virtual Locations/Production", Usage = "PRODUCTION", LocationId = virt.Id });
            foreach (var wh in await db.Warehouses.Where(w => w.CompanyId == companyId).ToListAsync(ct))
            {
                var view = new StockLocation { CompanyId = companyId, CompleteName = wh.Code, Usage = "VIEW", WarehouseId = wh.Id };
                var stock = new StockLocation { CompanyId = companyId, CompleteName = $"{wh.Code}/Stock", Usage = "INTERNAL", WarehouseId = wh.Id, LocationId = view.Id };
                db.Set<StockLocation>().AddRange(view, stock);
                db.Set<OperationType>().AddRange(
                    new OperationType { CompanyId = companyId, Name = $"{wh.Name}: Receipts", Code = "INCOMING", SequenceCode = "IN", WarehouseId = wh.Id, DefaultLocationDestId = stock.Id, Sequence = 1 },
                    new OperationType { CompanyId = companyId, Name = $"{wh.Name}: Delivery Orders", Code = "OUTGOING", SequenceCode = "OUT", WarehouseId = wh.Id, DefaultLocationSrcId = stock.Id, Sequence = 2 },
                    new OperationType { CompanyId = companyId, Name = $"{wh.Name}: Internal Transfers", Code = "INTERNAL", SequenceCode = "INT", WarehouseId = wh.Id, DefaultLocationSrcId = stock.Id, DefaultLocationDestId = stock.Id, Sequence = 3 });
            }
            changed = true;
        }
        if (changed) await db.SaveChangesAsync(ct);
    }
}
