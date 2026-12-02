using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Saka.Core.Infrastructure.Persistence;
using Saka.Modules.Accounting.Domain;
using Saka.Modules.Accounting.Services;
using Saka.SharedKernel.Licensing;
using Saka.SharedKernel.Modules;
using Saka.SharedKernel.Security;

namespace Saka.Modules.Commercial;

public sealed record CreatePartnerRequest(string Code, string Name, string? Email, string? Phone, bool IsCustomer, bool IsSupplier, decimal CreditLimit, int PaymentTermsDays);
public sealed record OrderLineInput(Guid ItemId, decimal Qty, decimal UnitAmount);
public sealed record CreateOrderRequest(Guid PartnerId, Guid WarehouseId, DateOnly OrderDate, List<OrderLineInput> Lines);

public sealed class CommercialModule : ISakaModule
{
    public string Id => "saka.core.commercial";
    public string Name => "Sales, Purchase & CRM Partners";
    public string Category => "Commercial";
    public SakaEdition RequiredEdition => SakaEdition.Core;

    public void ConfigureServices(IServiceCollection services, IConfiguration configuration) { }

    public void MapEndpoints(IEndpointRouteBuilder endpoints)
    {
        // === PARTNERS / CRM ===
        var partnersGroup = endpoints.MapGroup("/api/partners")
            .RequireAuthorization()
            .WithMetadata(new RequiresInstalledModuleAttribute("crm"))
            .WithTags("Commercial");

        partnersGroup.MapGet("/", async (ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var partners = await db.Partners
                .Where(p => p.CompanyId == tenant.CompanyId)
                .OrderBy(p => p.Code)
                .ToListAsync(ct);
            return Results.Ok(partners);
        }).WithMetadata(new RequiresPermissionAttribute("partners.read"));

        partnersGroup.MapPost("/", async (CreatePartnerRequest req, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(req.Code) || string.IsNullOrWhiteSpace(req.Name))
                return Results.BadRequest(new { error = "Kode dan Nama partner wajib diisi." });

            var normCode = req.Code.Trim().ToUpperInvariant();
            if (await db.Partners.AnyAsync(p => p.CompanyId == tenant.CompanyId && p.Code == normCode, ct))
                return Results.Conflict(new { error = $"Kode partner '{normCode}' sudah ada." });

            var partner = new Partner
            {
                CompanyId = tenant.CompanyId,
                Code = normCode,
                Name = req.Name.Trim(),
                Email = req.Email?.Trim(),
                Phone = req.Phone?.Trim(),
                IsCustomer = req.IsCustomer,
                IsSupplier = req.IsSupplier,
                CreditLimit = req.CreditLimit,
                PaymentTermsDays = req.PaymentTermsDays <= 0 ? 30 : req.PaymentTermsDays
            };
            db.Partners.Add(partner);
            await db.SaveChangesAsync(ct);
            return Results.Created($"/api/partners/{partner.Id}", partner);
        }).WithMetadata(new RequiresPermissionAttribute("partners.write"));

        partnersGroup.MapPut("/{id:guid}", async (Guid id, CreatePartnerRequest req, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var partner = await db.Partners.FirstOrDefaultAsync(p => p.Id == id && p.CompanyId == tenant.CompanyId, ct);
            if (partner is null) return Results.NotFound();
            if (string.IsNullOrWhiteSpace(req.Code) || string.IsNullOrWhiteSpace(req.Name))
                return Results.BadRequest(new { error = "Kode dan Nama partner wajib diisi." });

            partner.Code = req.Code.Trim().ToUpperInvariant();
            partner.Name = req.Name.Trim();
            partner.Email = req.Email?.Trim();
            partner.Phone = req.Phone?.Trim();
            partner.IsCustomer = req.IsCustomer;
            partner.IsSupplier = req.IsSupplier;
            partner.CreditLimit = req.CreditLimit;
            partner.PaymentTermsDays = req.PaymentTermsDays <= 0 ? 30 : req.PaymentTermsDays;

            await db.SaveChangesAsync(ct);
            return Results.Ok(partner);
        }).WithMetadata(new RequiresPermissionAttribute("partners.write"));

        partnersGroup.MapDelete("/{id:guid}", async (Guid id, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var partner = await db.Partners.FirstOrDefaultAsync(p => p.Id == id && p.CompanyId == tenant.CompanyId, ct);
            if (partner is null) return Results.NotFound();

            bool hasDocs = await db.SalesOrders.AnyAsync(o => o.PartnerId == id, ct)
                        || await db.PurchaseOrders.AnyAsync(o => o.PartnerId == id, ct)
                        || await db.Invoices.AnyAsync(i => i.PartnerId == id, ct);
            if (hasDocs)
                return Results.BadRequest(new { error = "Partner masih terhubung ke Sales/Purchase/Invoice dan tidak dapat dihapus." });

            db.Partners.Remove(partner);
            await db.SaveChangesAsync(ct);
            return Results.Ok(new { message = $"Partner {partner.Name} berhasil dihapus." });
        }).WithMetadata(new RequiresPermissionAttribute("partners.write"));

        // === SALES (FREE IN CORE) ===
        var salesGroup = endpoints.MapGroup("/api/sales")
            .RequireAuthorization()
            .WithMetadata(new RequiresInstalledModuleAttribute("sales"))
            .WithTags("Sales");

        salesGroup.MapGet("/orders", async (ITenantContext tenant, SakaDbContext db, InvoicingService invoicing, CancellationToken ct) =>
        {
            var orders = await db.SalesOrders
                .Include(o => o.Lines)
                .Where(o => o.CompanyId == tenant.CompanyId)
                .OrderByDescending(o => o.CreatedAt)
                .ToListAsync(ct);

            var partners = await db.Partners.Where(p => p.CompanyId == tenant.CompanyId).ToDictionaryAsync(p => p.Id, p => p.Name, ct);
            var users = await db.Users.ToDictionaryAsync(u => u.Id, u => u.FullName, ct);
            var items = await db.Items.Where(i => i.CompanyId == tenant.CompanyId).ToDictionaryAsync(i => i.Id, i => new { i.Sku, i.Name, i.Uom }, ct);
            var deliveries = await db.DeliveryOrders.Where(d => d.CompanyId == tenant.CompanyId).ToListAsync(ct);
            var invoices = await db.Invoices.Where(i => i.CompanyId == tenant.CompanyId && i.SalesOrderId != null).ToDictionaryAsync(i => i.Id, ct);
            var status = await invoicing.SaleStatusAsync(tenant.CompanyId, null, ct);

            return Results.Ok(orders.Select(o =>
            {
                var st = status.GetValueOrDefault(o.Id);
                var linked = (st?.InvoiceIds ?? []).Select(x => invoices.GetValueOrDefault(x)).Where(x => x is not null).Select(x => x!).OrderByDescending(x => x.InvoiceDate).ThenByDescending(x => x.InvoiceNumber).ToList();
                var linkedInv = linked.FirstOrDefault(x => x.Status != "CANCELLED") ?? linked.FirstOrDefault();
                var lineSt = (st?.Lines ?? []).ToDictionary(l => l.LineId);

                return new
                {
                    o.Id,
                    o.OrderNumber,
                    o.OrderDate,
                    o.PartnerId,
                    partnerName = partners.GetValueOrDefault(o.PartnerId, "-"),
                    o.UserId,
                    salespersonName = o.UserId is { } uid ? users.GetValueOrDefault(uid) : null,
                    o.WarehouseId,
                    o.Status,
                    o.Subtotal,
                    o.TaxAmount,
                    o.GrandTotal,
                    invoiceStatus = st?.Status switch { "to_invoice" => "TO_INVOICE", "invoiced" => "INVOICED", _ => "NOTHING" },
                    invoiceCount = linked.Count(x => x.Status != "CANCELLED"),
                    linkedInvoice = linkedInv is null ? null : new { linkedInv.Id, linkedInv.InvoiceNumber, linkedInv.Status, linkedInv.InvoiceType },
                    deliveryOrder = deliveries.Where(d => d.SalesOrderId == o.Id && d.ReturnOfId == null && d.Status != "CANCELLED").OrderBy(d => d.Status == "DRAFT" ? 0 : 1).ThenBy(d => d.Number).FirstOrDefault() is { } dOrder
                        ? new { dOrder.Id, dOrder.Number, dOrder.Status, dOrder.JournalEntryId }
                        : null,
                    deliveryCount = deliveries.Count(d => d.SalesOrderId == o.Id && d.Status != "CANCELLED"),
                    lines = o.Lines.Select(l => new
                    {
                        l.Id,
                        l.ItemId,
                        sku = items.TryGetValue(l.ItemId, out var it) ? it.Sku : "",
                        itemName = it?.Name ?? "",
                        uom = it?.Uom ?? "PCS",
                        l.Qty,
                        l.UnitPrice,
                        l.Subtotal,
                        qtyDelivered = lineSt.GetValueOrDefault(l.Id)?.Delivered ?? 0,
                        qtyInvoiced = lineSt.GetValueOrDefault(l.Id)?.Invoiced ?? 0,
                        invoicePolicy = lineSt.GetValueOrDefault(l.Id)?.Policy ?? "order"
                    })
                };
            }));
        }).WithMetadata(new RequiresPermissionAttribute("sales.order.read"));

        salesGroup.MapPost("/orders", async (CreateOrderRequest req, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            if (req.Lines is null || req.Lines.Count == 0)
                return Results.BadRequest(new { error = "Minimal satu baris item diperlukan." });

            var partner = await db.Partners.FirstOrDefaultAsync(p => p.Id == req.PartnerId && p.CompanyId == tenant.CompanyId, ct);
            if (partner is null) return Results.BadRequest(new { error = "Pelanggan tidak ditemukan." });

            var wh = await db.Warehouses.FirstOrDefaultAsync(w => w.Id == req.WarehouseId && w.CompanyId == tenant.CompanyId, ct);
            if (wh is null) return Results.BadRequest(new { error = "Gudang tidak ditemukan." });

            var soNumber = await SequenceService.NextAsync(db, tenant.CompanyId, "sale.order", req.OrderDate,
                n => db.SalesOrders.AnyAsync(o => o.CompanyId == tenant.CompanyId && o.OrderNumber == n, ct), ct);
            var orderId = Guid.CreateVersion7();
            var lines = new List<SalesOrderLine>();
            decimal subtotal = 0m;

            foreach (var input in req.Lines)
            {
                if (input.Qty <= 0 || input.UnitAmount < 0)
                    return Results.BadRequest(new { error = "Qty harus > 0 dan harga tidak boleh negatif." });

                var item = await db.Items.FirstOrDefaultAsync(i => i.Id == input.ItemId && i.CompanyId == tenant.CompanyId, ct);
                if (item is null) return Results.BadRequest(new { error = $"Item {input.ItemId} tidak ditemukan." });

                decimal price = input.UnitAmount > 0 ? input.UnitAmount : item.SalesPrice;
                decimal lineSub = Math.Round(input.Qty * price, 4);
                subtotal += lineSub;

                lines.Add(new SalesOrderLine
                {
                    SalesOrderId = orderId,
                    ItemId = item.Id,
                    Qty = input.Qty,
                    UnitPrice = price,
                    Subtotal = lineSub
                });
            }

            decimal tax = Math.Round(subtotal * await CompanySettings.GetDecimalAsync(db, tenant.CompanyId, CompanySettings.SaleTax, ct) / 100m, 4);
            var order = new SalesOrder
            {
                Id = orderId,
                CompanyId = tenant.CompanyId,
                BranchId = tenant.BranchId,
                WarehouseId = wh.Id,
                PartnerId = partner.Id,
                UserId = tenant.UserId == Guid.Empty ? null : tenant.UserId,
                OrderNumber = soNumber,
                OrderDate = req.OrderDate,
                Status = "DRAFT",
                Subtotal = subtotal,
                TaxAmount = tax,
                GrandTotal = subtotal + tax,
                Lines = lines
            };

            db.SalesOrders.Add(order);
            await db.SaveChangesAsync(ct);
            return Results.Created($"/api/sales/orders/{order.Id}", order);
        }).WithMetadata(new RequiresPermissionAttribute("sales.order.write"));

        salesGroup.MapPut("/orders/{id:guid}", async (Guid id, CreateOrderRequest req, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var order = await db.SalesOrders.Include(o => o.Lines).FirstOrDefaultAsync(o => o.Id == id && o.CompanyId == tenant.CompanyId, ct);
            if (order is null) return Results.NotFound();
            if (order.Status != "DRAFT")
                return Results.BadRequest(new { error = "Hanya Sales Order berstatus DRAFT yang dapat diedit." });

            if (req.Lines is null || req.Lines.Count == 0)
                return Results.BadRequest(new { error = "Minimal satu baris item diperlukan." });

            order.PartnerId = req.PartnerId;
            order.WarehouseId = req.WarehouseId;
            order.OrderDate = req.OrderDate;

            db.SalesOrderLines.RemoveRange(order.Lines);
            decimal subtotal = 0m;
            foreach (var input in req.Lines)
            {
                var item = await db.Items.FirstOrDefaultAsync(i => i.Id == input.ItemId && i.CompanyId == tenant.CompanyId, ct);
                if (item is null) return Results.BadRequest(new { error = "Item tidak ditemukan." });
                decimal price = input.UnitAmount > 0 ? input.UnitAmount : item.SalesPrice;
                decimal lineSub = Math.Round(input.Qty * price, 4);
                subtotal += lineSub;
                db.SalesOrderLines.Add(new SalesOrderLine
                {
                    SalesOrderId = order.Id,
                    ItemId = item.Id,
                    Qty = input.Qty,
                    UnitPrice = price,
                    Subtotal = lineSub
                });
            }

            order.Subtotal = subtotal;
            order.TaxAmount = Math.Round(subtotal * await CompanySettings.GetDecimalAsync(db, tenant.CompanyId, CompanySettings.SaleTax, ct) / 100m, 4);
            order.GrandTotal = order.Subtotal + order.TaxAmount;
            await db.SaveChangesAsync(ct);
            return Results.Ok(order);
        }).WithMetadata(new RequiresPermissionAttribute("sales.order.write"));

        salesGroup.MapPost("/orders/{id:guid}/cancel", async (Guid id, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var order = await db.SalesOrders.FirstOrDefaultAsync(o => o.Id == id && o.CompanyId == tenant.CompanyId, ct);
            if (order is null) return Results.NotFound();
            if (order.Status == "DELIVERED")
                return Results.BadRequest(new { error = "Sales Order yang sudah dikirim tidak dapat dibatalkan." });

            order.Status = "CANCELLED";
            // a draft delivery of a cancelled order must not be posted any more
            foreach (var d in await db.DeliveryOrders.Where(d => d.SalesOrderId == id && d.CompanyId == tenant.CompanyId && d.Status == "DRAFT").ToListAsync(ct))
                d.Status = "CANCELLED";
            await db.SaveChangesAsync(ct);
            return Results.Ok(order);
        }).WithMetadata(new RequiresPermissionAttribute("sales.order.write"));

        // Cancelled → Quotation again ("Set to Quotation"); unposted deliveries are dropped and re-created on confirm
        salesGroup.MapPost("/orders/{id:guid}/reset-draft", async (Guid id, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var order = await db.SalesOrders.FirstOrDefaultAsync(o => o.Id == id && o.CompanyId == tenant.CompanyId, ct);
            if (order is null) return Results.NotFound();
            if (order.Status != "CANCELLED")
                return Results.BadRequest(new { error = "Hanya Sales Order yang dibatalkan yang bisa dikembalikan ke Quotation." });
            var deliveries = await db.DeliveryOrders.Where(d => d.SalesOrderId == id && d.CompanyId == tenant.CompanyId).ToListAsync(ct);
            if (deliveries.Any(d => d.Status == "POSTED"))
                return Results.BadRequest(new { error = "Sudah ada surat jalan yang diposting." });
            db.DeliveryOrders.RemoveRange(deliveries);
            order.Status = "DRAFT";
            await db.SaveChangesAsync(ct);
            return Results.Ok(order);
        }).WithMetadata(new RequiresPermissionAttribute("sales.order.write"));

        salesGroup.MapDelete("/orders/{id:guid}", async (Guid id, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var order = await db.SalesOrders.Include(o => o.Lines).FirstOrDefaultAsync(o => o.Id == id && o.CompanyId == tenant.CompanyId, ct);
            if (order is null) return Results.NotFound();
            if (order.Status is not ("DRAFT" or "CANCELLED"))
                return Results.BadRequest(new { error = "Batalkan (Cancel) Sales Order terlebih dahulu sebelum menghapus, atau hanya DRAFT/CANCELLED yang bisa dihapus." });

            var deliveries = await db.DeliveryOrders.Where(d => d.SalesOrderId == id && d.CompanyId == tenant.CompanyId).ToListAsync(ct);
            if (deliveries.Any(d => d.Status == "POSTED"))
                return Results.BadRequest(new { error = "Surat jalan sudah di-posting; tidak dapat dihapus." });

            db.DeliveryOrders.RemoveRange(deliveries);
            db.SalesOrders.Remove(order);
            await db.SaveChangesAsync(ct);
            return Results.Ok(new { message = $"Sales Order {order.OrderNumber} berhasil dihapus." });
        }).WithMetadata(new RequiresPermissionAttribute("sales.order.write"));

        salesGroup.MapPost("/orders/{id:guid}/confirm", async (Guid id, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var order = await db.SalesOrders
                .Include(o => o.Lines)
                .FirstOrDefaultAsync(o => o.Id == id && o.CompanyId == tenant.CompanyId, ct);
            if (order is null) return Results.NotFound();
            if (order.Status != "DRAFT") return Results.BadRequest(new { error = "Hanya Sales Order DRAFT yang dapat dikonfirmasi." });

            order.Status = "CONFIRMED";
            var doNumber = await SequenceService.NextAsync(db, tenant.CompanyId, "stock.picking.out", DateOnly.FromDateTime(DateTime.UtcNow),
                n => db.DeliveryOrders.AnyAsync(d => d.CompanyId == tenant.CompanyId && d.Number == n, ct), ct);
            var doId = Guid.CreateVersion7();
            var itemsById = await db.Items.Where(i => i.CompanyId == tenant.CompanyId).ToDictionaryAsync(i => i.Id, ct);

            var delivery = new DeliveryOrder
            {
                Id = doId,
                CompanyId = tenant.CompanyId,
                BranchId = order.BranchId,
                WarehouseId = order.WarehouseId,
                SalesOrderId = order.Id,
                PartnerId = order.PartnerId,
                Origin = order.OrderNumber,
                Number = doNumber,
                DeliveryDate = DateOnly.FromDateTime(DateTime.UtcNow),
                Status = "DRAFT",
                Items = order.Lines.Where(l => itemsById[l.ItemId].ItemType != "SERVICE").Select(l =>
                {
                    var item = itemsById[l.ItemId];
                    return new DeliveryOrderLine
                    {
                        DeliveryOrderId = doId,
                        ItemId = item.Id,
                        ItemName = item.Name,
                        Qty = l.Qty,
                        InventoryAccountId = item.InventoryAccountId,
                        CogsAccountId = item.CogsAccountId
                    };
                }).ToList()
            };

            // services are not delivered from stock
            if (delivery.Items.Count > 0) db.DeliveryOrders.Add(delivery);
            await db.SaveChangesAsync(ct);
            return Results.Ok(new { order, delivery });
        }).WithMetadata(new RequiresPermissionAttribute("sales.order.write"));

        // Create Customer Invoice directly from Sales Order (Sales -> To Invoice flow)
        // Create Invoice: draft invoice for what is still to invoice (ordered or delivered quantities per product policy)
        salesGroup.MapPost("/orders/{id:guid}/create-invoice", async (Guid id, ITenantContext tenant, InvoicingService svc, CancellationToken ct) =>
        {
            try
            {
                var inv = await svc.CreateFromSaleAsync(tenant.CompanyId, tenant.BranchId, id, ct);
                return Results.Created($"/api/invoicing/invoices/{inv.Id}", new { inv.Id, inv.InvoiceNumber, inv.InvoiceType, inv.Status, inv.GrandTotal });
            }
            catch (KeyNotFoundException) { return Results.NotFound(); }
            catch (InvalidOperationException ex) { return Results.BadRequest(new { error = ex.Message }); }
        }).WithMetadata(new RequiresPermissionAttribute("sales.order.write"));

        salesGroup.MapPost("/deliveries/{id:guid}/post", async (Guid id, ITenantContext tenant, DeliveryPostingService svc, CancellationToken ct) =>
        {
            try
            {
                var journal = await svc.PostDeliveryOrderAsync(tenant.CompanyId, id, tenant.UserId, ct);
                return Results.Ok(new
                {
                    message = "Surat jalan berhasil di-posting; stok gudang berkurang dan auto-jurnal HPP terbentuk.",
                    journalId = journal.Id,
                    journalNumber = journal.JournalNumber,
                    totalDebit = journal.TotalDebit,
                    totalCredit = journal.TotalCredit
                });
            }
            catch (InvalidOperationException ex)
            {
                return Results.BadRequest(new { error = ex.Message });
            }
        }).WithMetadata(new RequiresPermissionAttribute("sales.delivery.post"));

        // === PURCHASE (FREE IN CORE) ===
        var purchaseGroup = endpoints.MapGroup("/api/purchase")
            .RequireAuthorization()
            .WithMetadata(new RequiresInstalledModuleAttribute("purchase"))
            .WithTags("Purchase");

        purchaseGroup.MapGet("/orders", async (ITenantContext tenant, SakaDbContext db, InvoicingService invoicing, CancellationToken ct) =>
        {
            var orders = await db.PurchaseOrders
                .Include(o => o.Lines)
                .Where(o => o.CompanyId == tenant.CompanyId)
                .OrderByDescending(o => o.CreatedAt)
                .ToListAsync(ct);

            var partners = await db.Partners.Where(p => p.CompanyId == tenant.CompanyId).ToDictionaryAsync(p => p.Id, p => p.Name, ct);
            var items = await db.Items.Where(i => i.CompanyId == tenant.CompanyId).ToDictionaryAsync(i => i.Id, i => new { i.Sku, i.Name, i.Uom }, ct);
            var receipts = await db.GoodsReceipts.Where(r => r.CompanyId == tenant.CompanyId).ToListAsync(ct);
            var bills = await db.Invoices.Where(i => i.CompanyId == tenant.CompanyId && i.PurchaseOrderId != null).ToDictionaryAsync(i => i.Id, ct);
            var status = await invoicing.PurchaseStatusAsync(tenant.CompanyId, null, ct);

            return Results.Ok(orders.Select(o =>
            {
                var st = status.GetValueOrDefault(o.Id);
                var linked = (st?.InvoiceIds ?? []).Select(x => bills.GetValueOrDefault(x)).Where(x => x is not null).Select(x => x!).OrderByDescending(x => x.InvoiceDate).ThenByDescending(x => x.InvoiceNumber).ToList();
                var bill = linked.FirstOrDefault(x => x.Status != "CANCELLED") ?? linked.FirstOrDefault();
                var lineSt = (st?.Lines ?? []).ToDictionary(l => l.LineId);
                return new
            {
                o.Id,
                o.OrderNumber,
                o.OrderDate,
                o.PartnerId,
                partnerName = partners.GetValueOrDefault(o.PartnerId, "-"),
                o.WarehouseId,
                o.Status,
                o.Subtotal,
                o.TaxAmount,
                o.GrandTotal,
                goodsReceipt = receipts.Where(r => r.PurchaseOrderId == o.Id && r.ReturnOfId == null && r.Status != "CANCELLED").OrderBy(r => r.Status == "DRAFT" ? 0 : 1).ThenBy(r => r.Number).FirstOrDefault() is { } gr
                    ? new { gr.Id, gr.Number, gr.Status, gr.JournalEntryId }
                    : null,
                receiptCount = receipts.Count(r => r.PurchaseOrderId == o.Id && r.Status != "CANCELLED"),
                billStatus = st?.Status switch { "to_invoice" => "TO_INVOICE", "invoiced" => "INVOICED", _ => "NOTHING" },
                billCount = linked.Count(x => x.Status != "CANCELLED"),
                linkedBill = bill is null ? null : new { bill.Id, bill.InvoiceNumber, bill.Status, bill.InvoiceType },
                lines = o.Lines.Select(l => new
                {
                    l.Id,
                    l.ItemId,
                    sku = items.TryGetValue(l.ItemId, out var it) ? it.Sku : "",
                    itemName = it?.Name ?? "",
                    uom = it?.Uom ?? "PCS",
                    l.Qty,
                    l.UnitCost,
                    l.Subtotal,
                    qtyReceived = lineSt.GetValueOrDefault(l.Id)?.Delivered ?? 0,
                    qtyInvoiced = lineSt.GetValueOrDefault(l.Id)?.Invoiced ?? 0
                })
            };
            }));
        }).WithMetadata(new RequiresPermissionAttribute("purchase.order.read"));

        purchaseGroup.MapPost("/orders", async (CreateOrderRequest req, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            if (req.Lines is null || req.Lines.Count == 0)
                return Results.BadRequest(new { error = "Minimal satu baris item diperlukan." });

            var partner = await db.Partners.FirstOrDefaultAsync(p => p.Id == req.PartnerId && p.CompanyId == tenant.CompanyId, ct);
            if (partner is null) return Results.BadRequest(new { error = "Supplier tidak ditemukan." });

            var wh = await db.Warehouses.FirstOrDefaultAsync(w => w.Id == req.WarehouseId && w.CompanyId == tenant.CompanyId, ct);
            if (wh is null) return Results.BadRequest(new { error = "Gudang tidak ditemukan." });

            var poNumber = await SequenceService.NextAsync(db, tenant.CompanyId, "purchase.order", req.OrderDate,
                n => db.PurchaseOrders.AnyAsync(o => o.CompanyId == tenant.CompanyId && o.OrderNumber == n, ct), ct);
            var orderId = Guid.CreateVersion7();
            var lines = new List<PurchaseOrderLine>();
            decimal subtotal = 0m;

            foreach (var input in req.Lines)
            {
                if (input.Qty <= 0 || input.UnitAmount < 0)
                    return Results.BadRequest(new { error = "Qty harus > 0 dan biaya tidak boleh negatif." });

                var item = await db.Items.FirstOrDefaultAsync(i => i.Id == input.ItemId && i.CompanyId == tenant.CompanyId, ct);
                if (item is null) return Results.BadRequest(new { error = $"Item {input.ItemId} tidak ditemukan." });

                decimal cost = input.UnitAmount > 0 ? input.UnitAmount : item.StandardCost;
                decimal lineSub = Math.Round(input.Qty * cost, 4);
                subtotal += lineSub;

                lines.Add(new PurchaseOrderLine
                {
                    PurchaseOrderId = orderId,
                    ItemId = item.Id,
                    Qty = input.Qty,
                    UnitCost = cost,
                    Subtotal = lineSub
                });
            }

            decimal tax = Math.Round(subtotal * await CompanySettings.GetDecimalAsync(db, tenant.CompanyId, CompanySettings.PurchaseTax, ct) / 100m, 4);
            var order = new PurchaseOrder
            {
                Id = orderId,
                CompanyId = tenant.CompanyId,
                BranchId = tenant.BranchId,
                WarehouseId = wh.Id,
                PartnerId = partner.Id,
                OrderNumber = poNumber,
                OrderDate = req.OrderDate,
                Status = "DRAFT",
                Subtotal = subtotal,
                TaxAmount = tax,
                GrandTotal = subtotal + tax,
                Lines = lines
            };

            db.PurchaseOrders.Add(order);
            await db.SaveChangesAsync(ct);
            return Results.Created($"/api/purchase/orders/{order.Id}", order);
        }).WithMetadata(new RequiresPermissionAttribute("purchase.order.write"));

        purchaseGroup.MapPut("/orders/{id:guid}", async (Guid id, CreateOrderRequest req, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var order = await db.PurchaseOrders.Include(o => o.Lines).FirstOrDefaultAsync(o => o.Id == id && o.CompanyId == tenant.CompanyId, ct);
            if (order is null) return Results.NotFound();
            if (order.Status != "DRAFT")
                return Results.BadRequest(new { error = "Hanya Purchase Order DRAFT yang dapat diedit." });

            if (req.Lines is null || req.Lines.Count == 0)
                return Results.BadRequest(new { error = "Minimal satu baris item diperlukan." });

            order.PartnerId = req.PartnerId;
            order.WarehouseId = req.WarehouseId;
            order.OrderDate = req.OrderDate;

            db.PurchaseOrderLines.RemoveRange(order.Lines);
            decimal subtotal = 0m;
            foreach (var input in req.Lines)
            {
                var item = await db.Items.FirstOrDefaultAsync(i => i.Id == input.ItemId && i.CompanyId == tenant.CompanyId, ct);
                if (item is null) return Results.BadRequest(new { error = "Item tidak ditemukan." });
                decimal cost = input.UnitAmount > 0 ? input.UnitAmount : item.StandardCost;
                decimal lineSub = Math.Round(input.Qty * cost, 4);
                subtotal += lineSub;
                db.PurchaseOrderLines.Add(new PurchaseOrderLine
                {
                    PurchaseOrderId = order.Id,
                    ItemId = item.Id,
                    Qty = input.Qty,
                    UnitCost = cost,
                    Subtotal = lineSub
                });
            }

            order.Subtotal = subtotal;
            order.TaxAmount = Math.Round(subtotal * await CompanySettings.GetDecimalAsync(db, tenant.CompanyId, CompanySettings.PurchaseTax, ct) / 100m, 4);
            order.GrandTotal = order.Subtotal + order.TaxAmount;
            await db.SaveChangesAsync(ct);
            return Results.Ok(order);
        }).WithMetadata(new RequiresPermissionAttribute("purchase.order.write"));

        purchaseGroup.MapPost("/orders/{id:guid}/cancel", async (Guid id, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var order = await db.PurchaseOrders.FirstOrDefaultAsync(o => o.Id == id && o.CompanyId == tenant.CompanyId, ct);
            if (order is null) return Results.NotFound();
            if (order.Status == "RECEIVED")
                return Results.BadRequest(new { error = "Purchase Order yang sudah diterima tidak dapat dibatalkan." });

            order.Status = "CANCELLED";
            foreach (var r in await db.GoodsReceipts.Where(r => r.PurchaseOrderId == id && r.CompanyId == tenant.CompanyId && r.Status == "DRAFT").ToListAsync(ct))
                r.Status = "CANCELLED";
            await db.SaveChangesAsync(ct);
            return Results.Ok(order);
        }).WithMetadata(new RequiresPermissionAttribute("purchase.order.write"));

        // Cancelled → RFQ again ("Reset to Draft")
        purchaseGroup.MapPost("/orders/{id:guid}/reset-draft", async (Guid id, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var order = await db.PurchaseOrders.FirstOrDefaultAsync(o => o.Id == id && o.CompanyId == tenant.CompanyId, ct);
            if (order is null) return Results.NotFound();
            if (order.Status != "CANCELLED")
                return Results.BadRequest(new { error = "Hanya Purchase Order yang dibatalkan yang bisa dikembalikan ke RFQ." });
            var receipts = await db.GoodsReceipts.Where(r => r.PurchaseOrderId == id && r.CompanyId == tenant.CompanyId).ToListAsync(ct);
            if (receipts.Any(r => r.Status == "POSTED"))
                return Results.BadRequest(new { error = "Sudah ada penerimaan barang yang diposting." });
            db.GoodsReceipts.RemoveRange(receipts);
            order.Status = "DRAFT";
            await db.SaveChangesAsync(ct);
            return Results.Ok(order);
        }).WithMetadata(new RequiresPermissionAttribute("purchase.order.write"));

        purchaseGroup.MapDelete("/orders/{id:guid}", async (Guid id, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var order = await db.PurchaseOrders.Include(o => o.Lines).FirstOrDefaultAsync(o => o.Id == id && o.CompanyId == tenant.CompanyId, ct);
            if (order is null) return Results.NotFound();
            if (order.Status is not ("DRAFT" or "CANCELLED"))
                return Results.BadRequest(new { error = "Batalkan Purchase Order terlebih dahulu sebelum menghapus." });

            var receipts = await db.GoodsReceipts.Where(r => r.PurchaseOrderId == id && r.CompanyId == tenant.CompanyId).ToListAsync(ct);
            if (receipts.Any(r => r.Status == "POSTED"))
                return Results.BadRequest(new { error = "Penerimaan barang sudah di-posting; tidak dapat dihapus." });

            db.GoodsReceipts.RemoveRange(receipts);
            db.PurchaseOrders.Remove(order);
            await db.SaveChangesAsync(ct);
            return Results.Ok(new { message = $"Purchase Order {order.OrderNumber} berhasil dihapus." });
        }).WithMetadata(new RequiresPermissionAttribute("purchase.order.write"));

        purchaseGroup.MapPost("/orders/{id:guid}/confirm", async (Guid id, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var order = await db.PurchaseOrders
                .Include(o => o.Lines)
                .FirstOrDefaultAsync(o => o.Id == id && o.CompanyId == tenant.CompanyId, ct);
            if (order is null) return Results.NotFound();
            if (order.Status != "DRAFT") return Results.BadRequest(new { error = "Hanya Purchase Order DRAFT yang dapat dikonfirmasi." });

            order.Status = "CONFIRMED";
            var grNumber = await SequenceService.NextAsync(db, tenant.CompanyId, "stock.picking.in", DateOnly.FromDateTime(DateTime.UtcNow),
                n => db.GoodsReceipts.AnyAsync(r => r.CompanyId == tenant.CompanyId && r.Number == n, ct), ct);
            var grId = Guid.CreateVersion7();
            var itemsById = await db.Items.Where(i => i.CompanyId == tenant.CompanyId).ToDictionaryAsync(i => i.Id, ct);
            var grniAccount = await new InvoicingService(db).GrniAccountAsync(tenant.CompanyId, ct);

            var receipt = new GoodsReceipt
            {
                Id = grId,
                CompanyId = tenant.CompanyId,
                BranchId = order.BranchId,
                WarehouseId = order.WarehouseId,
                PurchaseOrderId = order.Id,
                PartnerId = order.PartnerId,
                Origin = order.OrderNumber,
                Number = grNumber,
                ReceiptDate = DateOnly.FromDateTime(DateTime.UtcNow),
                Status = "DRAFT",
                Items = order.Lines.Where(l => itemsById[l.ItemId].ItemType != "SERVICE").Select(l =>
                {
                    var item = itemsById[l.ItemId];
                    return new GoodsReceiptLine
                    {
                        GoodsReceiptId = grId,
                        ItemId = item.Id,
                        ItemName = item.Name,
                        Qty = l.Qty,
                        UnitCost = l.UnitCost,
                        InventoryAccountId = item.InventoryAccountId,
                        AccruedPayableAccountId = grniAccount
                    };
                }).ToList()
            };

            if (receipt.Items.Count > 0) db.GoodsReceipts.Add(receipt);
            await db.SaveChangesAsync(ct);
            return Results.Ok(new { order, receipt });
        }).WithMetadata(new RequiresPermissionAttribute("purchase.order.write"));

        purchaseGroup.MapPost("/orders/{id:guid}/create-bill", async (Guid id, ITenantContext tenant, InvoicingService svc, CancellationToken ct) =>
        {
            try
            {
                var inv = await svc.CreateFromPurchaseAsync(tenant.CompanyId, tenant.BranchId, id, ct);
                return Results.Created($"/api/invoicing/invoices/{inv.Id}", new { inv.Id, inv.InvoiceNumber, inv.InvoiceType, inv.Status, inv.GrandTotal });
            }
            catch (KeyNotFoundException) { return Results.NotFound(); }
            catch (InvalidOperationException ex) { return Results.BadRequest(new { error = ex.Message }); }
        }).WithMetadata(new RequiresPermissionAttribute("purchase.order.write"));

        purchaseGroup.MapPost("/receipts/{id:guid}/post", async (Guid id, ITenantContext tenant, ReceiptPostingService svc, CancellationToken ct) =>
        {
            try
            {
                var journal = await svc.PostGoodsReceiptAsync(tenant.CompanyId, id, tenant.UserId, ct);
                return Results.Ok(new
                {
                    message = "Penerimaan barang berhasil di-posting; saldo stok bertambah, average cost terbarui, dan auto-jurnal terbentuk.",
                    journalId = journal.Id,
                    journalNumber = journal.JournalNumber,
                    totalDebit = journal.TotalDebit,
                    totalCredit = journal.TotalCredit
                });
            }
            catch (InvalidOperationException ex)
            {
                return Results.BadRequest(new { error = ex.Message });
            }
        }).WithMetadata(new RequiresPermissionAttribute("purchase.receipt.post"));
    }
}
