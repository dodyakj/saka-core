using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Saka.Core.Infrastructure.Persistence;
using Saka.SharedKernel.Licensing;
using Saka.SharedKernel.Modules;
using Saka.SharedKernel.Security;

namespace Saka.Modules.Inventory;

public sealed record CreateItemRequest(string Sku, string Name, string ItemType, string Uom, decimal StandardCost, decimal SalesPrice);
public sealed record StockAdjustRequest(Guid WarehouseId, Guid ItemId, decimal DeltaQty, decimal? UnitCost, string Reason);

public sealed class InventoryModule : ISakaModule
{
    public string Id => "saka.core.inventory";
    public string Name => "Inventory & Multi-Warehouse";
    public string Category => "Supply Chain";
    public SakaEdition RequiredEdition => SakaEdition.Core;

    public void ConfigureServices(IServiceCollection services, IConfiguration configuration) { }

    public void MapEndpoints(IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/api/inventory")
            .RequireAuthorization()
            .WithMetadata(new RequiresInstalledModuleAttribute("inventory"))
            .WithTags("Inventory");

        group.MapGet("/warehouses", async (ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var list = await db.Warehouses
                .Where(w => w.CompanyId == tenant.CompanyId)
                .OrderBy(w => w.Code)
                .ToListAsync(ct);
            return Results.Ok(list);
        }).WithMetadata(new RequiresPermissionAttribute("inventory.stock.read"));

        group.MapGet("/items", async (ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var items = await db.Items
                .Where(i => i.CompanyId == tenant.CompanyId)
                .OrderBy(i => i.Sku)
                .ToListAsync(ct);
            return Results.Ok(items);
        }).WithMetadata(new RequiresPermissionAttribute("inventory.stock.read"));

        group.MapPost("/items", async (CreateItemRequest req, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(req.Sku) || string.IsNullOrWhiteSpace(req.Name))
                return Results.BadRequest(new { error = "SKU dan Nama item wajib diisi." });

            bool exists = await db.Items.AnyAsync(i => i.CompanyId == tenant.CompanyId && i.Sku == req.Sku.Trim(), ct);
            if (exists)
                return Results.Conflict(new { error = $"SKU '{req.Sku}' sudah terdaftar." });

            var invAcc = await db.ChartOfAccounts.FirstAsync(a => a.CompanyId == tenant.CompanyId && a.Code == "1104-01", ct);
            var cogsAcc = await db.ChartOfAccounts.FirstAsync(a => a.CompanyId == tenant.CompanyId && a.Code == "5101-01", ct);

            var item = new Item
            {
                CompanyId = tenant.CompanyId,
                Sku = req.Sku.Trim().ToUpperInvariant(),
                Name = req.Name.Trim(),
                ItemType = string.IsNullOrWhiteSpace(req.ItemType) ? "STORABLE" : req.ItemType.Trim().ToUpperInvariant(),
                Uom = string.IsNullOrWhiteSpace(req.Uom) ? "PCS" : req.Uom.Trim().ToUpperInvariant(),
                StandardCost = req.StandardCost,
                SalesPrice = req.SalesPrice,
                InventoryAccountId = invAcc.Id,
                CogsAccountId = cogsAcc.Id
            };
            db.Items.Add(item);

            var warehouses = await db.Warehouses.Where(w => w.CompanyId == tenant.CompanyId).ToListAsync(ct);
            foreach (var wh in warehouses)
            {
                db.StockBalances.Add(new StockBalance(tenant.CompanyId, wh.Id, item.Id, 0m, req.StandardCost));
            }

            await db.SaveChangesAsync(ct);
            return Results.Created($"/api/inventory/items/{item.Id}", item);
        }).WithMetadata(new RequiresPermissionAttribute("inventory.stock.write"));

        group.MapGet("/balances", async (ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var balances = await (
                from sb in db.StockBalances
                join item in db.Items on sb.ItemId equals item.Id
                join wh in db.Warehouses on sb.WarehouseId equals wh.Id
                where sb.CompanyId == tenant.CompanyId
                orderby item.Sku
                select new
                {
                    sb.Id,
                    sb.WarehouseId,
                    warehouseCode = wh.Code,
                    warehouseName = wh.Name,
                    sb.ItemId,
                    item.Sku,
                    itemName = item.Name,
                    item.Uom,
                    item.SalesPrice,
                    sb.QtyOnHand,
                    sb.QtyReserved,
                    sb.AverageCost,
                    stockValue = sb.QtyOnHand * sb.AverageCost,
                    sb.RowVersion
                }).ToListAsync(ct);

            return Results.Ok(balances);
        }).WithMetadata(new RequiresPermissionAttribute("inventory.stock.read"));

        group.MapGet("/ledgers", async (ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var ledgers = await (
                from l in db.StockLedgers
                join item in db.Items on l.ItemId equals item.Id
                join wh in db.Warehouses on l.WarehouseId equals wh.Id
                where l.CompanyId == tenant.CompanyId
                orderby l.TransactionDate descending
                select new
                {
                    l.Id,
                    l.TransactionDate,
                    l.ReferenceType,
                    l.ReferenceNo,
                    warehouseName = wh.Name,
                    item.Sku,
                    itemName = item.Name,
                    l.QtyIn,
                    l.QtyOut,
                    l.UnitCost,
                    l.BalanceQty
                }).Take(100).ToListAsync(ct);

            return Results.Ok(ledgers);
        }).WithMetadata(new RequiresPermissionAttribute("inventory.stock.read"));

        group.MapPost("/adjust", async (StockAdjustRequest req, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            if (req.DeltaQty == 0)
                return Results.BadRequest(new { error = "DeltaQty tidak boleh nol." });

            var sb = await db.StockBalances.FirstOrDefaultAsync(
                s => s.CompanyId == tenant.CompanyId && s.WarehouseId == req.WarehouseId && s.ItemId == req.ItemId, ct);
            if (sb is null)
                return Results.NotFound(new { error = "Saldo stok tidak ditemukan untuk perusahaan ini." });

            sb.AdjustStock(req.DeltaQty, req.UnitCost);
            db.StockLedgers.Add(new StockLedger
            {
                CompanyId = tenant.CompanyId,
                WarehouseId = req.WarehouseId,
                ItemId = req.ItemId,
                ReferenceType = "ADJUSTMENT",
                ReferenceNo = $"ADJ-{DateTime.UtcNow:yyyyMMddHHmmss}",
                QtyIn = req.DeltaQty > 0 ? req.DeltaQty : 0m,
                QtyOut = req.DeltaQty < 0 ? Math.Abs(req.DeltaQty) : 0m,
                UnitCost = req.UnitCost ?? sb.AverageCost,
                BalanceQty = sb.QtyOnHand
            });

            db.AuditLogs.Add(new AuditLog
            {
                CompanyId = tenant.CompanyId,
                UserId = tenant.UserId,
                Action = "STOCK_ADJUSTED",
                EntityName = "StockBalance",
                EntityId = sb.Id.ToString(),
                Detail = $"Delta={req.DeltaQty}, Reason={req.Reason}"
            });

            await db.SaveChangesAsync(ct);
            return Results.Ok(sb);
        }).WithMetadata(new RequiresPermissionAttribute("inventory.stock.write"));
    }
}
