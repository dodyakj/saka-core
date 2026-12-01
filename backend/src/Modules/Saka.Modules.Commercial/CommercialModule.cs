using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Saka.Core.Infrastructure.Persistence;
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

            var partner = new Partner
            {
                CompanyId = tenant.CompanyId,
                Code = req.Code.Trim().ToUpperInvariant(),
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

        // === SALES (FREE IN CORE) ===
        var salesGroup = endpoints.MapGroup("/api/sales")
            .RequireAuthorization()
            .WithMetadata(new RequiresInstalledModuleAttribute("sales"))
            .WithTags("Sales");

        salesGroup.MapGet("/orders", async (ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var orders = await db.SalesOrders
                .Include(o => o.Lines)
                .Where(o => o.CompanyId == tenant.CompanyId)
                .OrderByDescending(o => o.CreatedAt)
                .ToListAsync(ct);

            var partners = await db.Partners.Where(p => p.CompanyId == tenant.CompanyId).ToDictionaryAsync(p => p.Id, p => p.Name, ct);
            var items = await db.Items.Where(i => i.CompanyId == tenant.CompanyId).ToDictionaryAsync(i => i.Id, i => new { i.Sku, i.Name, i.Uom }, ct);
            var deliveries = await db.DeliveryOrders.Where(d => d.CompanyId == tenant.CompanyId).ToListAsync(ct);

            return Results.Ok(orders.Select(o => new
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
                deliveryOrder = deliveries.FirstOrDefault(d => d.SalesOrderId == o.Id) is { } dOrder
                    ? new { dOrder.Id, dOrder.Number, dOrder.Status, dOrder.JournalEntryId }
                    : null,
                lines = o.Lines.Select(l => new
                {
                    l.Id,
                    l.ItemId,
                    sku = items.TryGetValue(l.ItemId, out var it) ? it.Sku : "",
                    itemName = it?.Name ?? "",
                    uom = it?.Uom ?? "PCS",
                    l.Qty,
                    l.UnitPrice,
                    l.Subtotal
                })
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

            var count = await db.SalesOrders.CountAsync(o => o.CompanyId == tenant.CompanyId, ct);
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

            decimal tax = Math.Round(subtotal * 0.11m, 4);
            var order = new SalesOrder
            {
                Id = orderId,
                CompanyId = tenant.CompanyId,
                BranchId = tenant.BranchId,
                WarehouseId = wh.Id,
                PartnerId = partner.Id,
                OrderNumber = $"SO/{req.OrderDate:yyyy/MM}/{(count + 1):0000}",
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

        salesGroup.MapPost("/orders/{id:guid}/confirm", async (Guid id, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var order = await db.SalesOrders
                .Include(o => o.Lines)
                .FirstOrDefaultAsync(o => o.Id == id && o.CompanyId == tenant.CompanyId, ct);
            if (order is null) return Results.NotFound();
            if (order.Status != "DRAFT") return Results.BadRequest(new { error = "Hanya Sales Order DRAFT yang dapat dikonfirmasi." });

            order.Status = "CONFIRMED";
            var doCount = await db.DeliveryOrders.CountAsync(d => d.CompanyId == tenant.CompanyId, ct);
            var doId = Guid.CreateVersion7();
            var itemsById = await db.Items.Where(i => i.CompanyId == tenant.CompanyId).ToDictionaryAsync(i => i.Id, ct);

            var delivery = new DeliveryOrder
            {
                Id = doId,
                CompanyId = tenant.CompanyId,
                BranchId = order.BranchId,
                WarehouseId = order.WarehouseId,
                SalesOrderId = order.Id,
                Number = $"DO/{order.OrderDate:yyyy/MM}/{(doCount + 1):0000}",
                DeliveryDate = DateOnly.FromDateTime(DateTime.UtcNow),
                Status = "DRAFT",
                Items = order.Lines.Select(l =>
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

            db.DeliveryOrders.Add(delivery);
            await db.SaveChangesAsync(ct);
            return Results.Ok(new { order, delivery });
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

        purchaseGroup.MapGet("/orders", async (ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var orders = await db.PurchaseOrders
                .Include(o => o.Lines)
                .Where(o => o.CompanyId == tenant.CompanyId)
                .OrderByDescending(o => o.CreatedAt)
                .ToListAsync(ct);

            var partners = await db.Partners.Where(p => p.CompanyId == tenant.CompanyId).ToDictionaryAsync(p => p.Id, p => p.Name, ct);
            var items = await db.Items.Where(i => i.CompanyId == tenant.CompanyId).ToDictionaryAsync(i => i.Id, i => new { i.Sku, i.Name, i.Uom }, ct);
            var receipts = await db.GoodsReceipts.Where(r => r.CompanyId == tenant.CompanyId).ToListAsync(ct);

            return Results.Ok(orders.Select(o => new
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
                goodsReceipt = receipts.FirstOrDefault(r => r.PurchaseOrderId == o.Id) is { } gr
                    ? new { gr.Id, gr.Number, gr.Status, gr.JournalEntryId }
                    : null,
                lines = o.Lines.Select(l => new
                {
                    l.Id,
                    l.ItemId,
                    sku = items.TryGetValue(l.ItemId, out var it) ? it.Sku : "",
                    itemName = it?.Name ?? "",
                    uom = it?.Uom ?? "PCS",
                    l.Qty,
                    l.UnitCost,
                    l.Subtotal
                })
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

            var count = await db.PurchaseOrders.CountAsync(o => o.CompanyId == tenant.CompanyId, ct);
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

            decimal tax = Math.Round(subtotal * 0.11m, 4);
            var order = new PurchaseOrder
            {
                Id = orderId,
                CompanyId = tenant.CompanyId,
                BranchId = tenant.BranchId,
                WarehouseId = wh.Id,
                PartnerId = partner.Id,
                OrderNumber = $"PO/{req.OrderDate:yyyy/MM}/{(count + 1):0000}",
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

        purchaseGroup.MapPost("/orders/{id:guid}/confirm", async (Guid id, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var order = await db.PurchaseOrders
                .Include(o => o.Lines)
                .FirstOrDefaultAsync(o => o.Id == id && o.CompanyId == tenant.CompanyId, ct);
            if (order is null) return Results.NotFound();
            if (order.Status != "DRAFT") return Results.BadRequest(new { error = "Hanya Purchase Order DRAFT yang dapat dikonfirmasi." });

            order.Status = "CONFIRMED";
            var grCount = await db.GoodsReceipts.CountAsync(r => r.CompanyId == tenant.CompanyId, ct);
            var grId = Guid.CreateVersion7();
            var itemsById = await db.Items.Where(i => i.CompanyId == tenant.CompanyId).ToDictionaryAsync(i => i.Id, ct);
            var apAccount = await db.ChartOfAccounts.FirstAsync(a => a.CompanyId == tenant.CompanyId && a.Code == "2101-01", ct);

            var receipt = new GoodsReceipt
            {
                Id = grId,
                CompanyId = tenant.CompanyId,
                BranchId = order.BranchId,
                WarehouseId = order.WarehouseId,
                PurchaseOrderId = order.Id,
                Number = $"GR/{order.OrderDate:yyyy/MM}/{(grCount + 1):0000}",
                ReceiptDate = DateOnly.FromDateTime(DateTime.UtcNow),
                Status = "DRAFT",
                Items = order.Lines.Select(l =>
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
                        AccruedPayableAccountId = apAccount.Id
                    };
                }).ToList()
            };

            db.GoodsReceipts.Add(receipt);
            await db.SaveChangesAsync(ct);
            return Results.Ok(new { order, receipt });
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
