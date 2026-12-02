using Microsoft.EntityFrameworkCore;
using Saka.Core.Infrastructure.Persistence;
using Saka.Modules.Accounting.Domain;

namespace Saka.Modules.Accounting.Services;

public sealed class DeliveryPostingService
{
    private readonly SakaDbContext _db;

    public DeliveryPostingService(SakaDbContext db) => _db = db;

    public async Task<JournalEntry> PostDeliveryOrderAsync(Guid companyId, Guid deliveryOrderId, Guid userId, CancellationToken ct = default)
    {
        // Bungkus dalam satu transaksi database agar 100% konsisten
        await using var transaction = await _db.Database.BeginTransactionAsync(ct);
        try
        {
            var delivery = await _db.DeliveryOrders
                .Include(d => d.Items)
                .FirstOrDefaultAsync(d => d.Id == deliveryOrderId && d.CompanyId == companyId, ct)
                ?? throw new InvalidOperationException("Surat jalan tidak ditemukan.");

            if (delivery.Status == "POSTED")
                throw new InvalidOperationException("Surat jalan sudah di-posting sebelumnya.");
            if (delivery.Status == "CANCELLED")
                throw new InvalidOperationException("Surat jalan sudah dibatalkan.");
            // nothing picked yet = move the full demand (immediate transfer)
            if (delivery.Items.All(l => l.QtyDone <= 0))
                foreach (var l in delivery.Items) l.QtyDone = l.Qty;
            bool vendorReturn = delivery.ReturnOfId is not null;

            var journal = new JournalEntry(
                delivery.CompanyId,
                delivery.BranchId,
                $"JRN-DO-{delivery.Number}",
                DateOnly.FromDateTime(DateTime.UtcNow),
                delivery.Number,
                userId,
                $"Auto-Jurnal HPP & Persediaan Keluar ({delivery.Number})"
            );

            foreach (var line in delivery.Items.Where(l => l.QtyDone > 0))
            {
                // 1. Ambil saldo stok & cek concurrency
                var stock = await _db.StockBalances
                    .FirstOrDefaultAsync(s => s.CompanyId == companyId && s.WarehouseId == delivery.WarehouseId && s.ItemId == line.ItemId, ct)
                    ?? throw new InvalidOperationException($"Stok tidak mencukupi untuk item {line.ItemName} (tersedia 0, diminta {line.QtyDone}).");

                if (stock.QtyOnHand < line.QtyDone)
                    throw new InvalidOperationException($"Stok tidak mencukupi untuk item {line.ItemName} (tersedia {stock.QtyOnHand}, diminta {line.QtyDone}).");

                decimal cogsValue = Math.Round(line.QtyDone * stock.AverageCost, 4);
                stock.DeductStock(line.QtyDone); // Update QtyOnHand & increment RowVersion

                // 2. Catat ke Stock Ledger (Immutable)
                _db.StockLedgers.Add(StockLedger.CreateOut(delivery, line, stock.AverageCost, stock.QtyOnHand));

                // 3. Tambahkan baris Jurnal Otomatis (Debit: HPP, Credit: Persediaan)
                if (cogsValue > 0)
                {
                    journal.AddLine(line.CogsAccountId, debit: cogsValue, credit: 0m, vendorReturn ? $"Retur ke vendor {line.ItemName}" : $"HPP {line.ItemName}");
                    journal.AddLine(line.InventoryAccountId, debit: 0m, credit: cogsValue, $"Persediaan Keluar {line.ItemName}");
                }
            }

            if (journal.Lines.Count > 0)
            {
                journal.Post();
                _db.JournalEntries.Add(journal);
                delivery.JournalEntryId = journal.Id;
            }

            delivery.Status = "POSTED";
            delivery.DoneAt = DateTimeOffset.UtcNow;

            // the order is delivered once no other delivery (e.g. a backorder) is still open
            var so = vendorReturn ? null : await _db.SalesOrders.FirstOrDefaultAsync(o => o.Id == delivery.SalesOrderId && o.CompanyId == companyId, ct);
            bool othersOpen = so is not null && (
                _db.DeliveryOrders.Local.Any(d => d.SalesOrderId == so.Id && d.Id != delivery.Id && d.Status == "DRAFT" && d.ReturnOfId == null) ||
                await _db.DeliveryOrders.AnyAsync(d => d.SalesOrderId == so.Id && d.Id != delivery.Id && d.Status == "DRAFT" && d.ReturnOfId == null, ct));
            if (so is not null && !othersOpen)
            {
                so.Status = "DELIVERED";
                var invNumber = $"INV/{so.OrderDate:yyyy/MM}/{so.OrderNumber.Split('/').Last()}";
                bool invoiceExists = await _db.Invoices.AnyAsync(i => i.CompanyId == companyId && (i.InvoiceNumber == invNumber || i.SourceDocument == so.OrderNumber), ct);
                if (!invoiceExists)
                {
                    var autoInv = new Invoice
                    {
                        CompanyId = so.CompanyId,
                        BranchId = so.BranchId,
                        PartnerId = so.PartnerId,
                        InvoiceType = "OUT_INVOICE",
                        InvoiceNumber = invNumber,
                        InvoiceDate = DateOnly.FromDateTime(DateTime.UtcNow),
                        DueDate = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(30),
                        Subtotal = so.Subtotal,
                        TaxAmount = so.TaxAmount,
                        GrandTotal = so.GrandTotal,
                        Status = "POSTED",
                        JournalEntryId = journal.Lines.Count > 0 ? journal.Id : null,
                        SourceDocument = so.OrderNumber
                    };
                    _db.Invoices.Add(autoInv);
                    await InvoiceLineService.AddLinesAsync(_db, autoInv, ct);
                }
            }

            _db.AuditLogs.Add(new AuditLog
            {
                CompanyId = companyId,
                UserId = userId,
                Action = "DELIVERY_POSTED",
                EntityName = "DeliveryOrder",
                EntityId = delivery.Id.ToString(),
                Detail = $"Posted {delivery.Number} with auto-journal {journal.JournalNumber}"
            });

            await _db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
            return journal;
        }
        catch
        {
            await transaction.RollbackAsync(ct);
            throw;
        }
    }
}

public sealed class ReceiptPostingService
{
    private readonly SakaDbContext _db;

    public ReceiptPostingService(SakaDbContext db) => _db = db;

    public async Task<JournalEntry> PostGoodsReceiptAsync(Guid companyId, Guid receiptId, Guid userId, CancellationToken ct = default)
    {
        await using var transaction = await _db.Database.BeginTransactionAsync(ct);
        try
        {
            var receipt = await _db.GoodsReceipts
                .Include(r => r.Items)
                .FirstOrDefaultAsync(r => r.Id == receiptId && r.CompanyId == companyId, ct)
                ?? throw new InvalidOperationException("Dokumen penerimaan barang tidak ditemukan.");

            if (receipt.Status == "POSTED")
                throw new InvalidOperationException("Penerimaan barang sudah di-posting.");
            if (receipt.Status == "CANCELLED")
                throw new InvalidOperationException("Penerimaan barang sudah dibatalkan.");
            if (receipt.Items.All(l => l.QtyDone <= 0))
                foreach (var l in receipt.Items) l.QtyDone = l.Qty;
            bool customerReturn = receipt.ReturnOfId is not null;

            var journal = new JournalEntry(
                receipt.CompanyId,
                receipt.BranchId,
                $"JRN-GR-{receipt.Number}",
                DateOnly.FromDateTime(DateTime.UtcNow),
                receipt.Number,
                userId,
                $"Auto-Jurnal Penerimaan Persediaan ({receipt.Number})"
            );

            foreach (var line in receipt.Items.Where(l => l.QtyDone > 0))
            {
                var stock = await _db.StockBalances
                    .FirstOrDefaultAsync(s => s.CompanyId == companyId && s.WarehouseId == receipt.WarehouseId && s.ItemId == line.ItemId, ct);

                if (stock is null)
                {
                    stock = new StockBalance(companyId, receipt.WarehouseId, line.ItemId, 0m, line.UnitCost);
                    _db.StockBalances.Add(stock);
                }

                stock.ReceiveStock(line.QtyDone, line.UnitCost);
                _db.StockLedgers.Add(StockLedger.CreateIn(receipt, line, stock.QtyOnHand));

                decimal receiptValue = Math.Round(line.QtyDone * line.UnitCost, 4);
                if (receiptValue > 0)
                {
                    journal.AddLine(line.InventoryAccountId, debit: receiptValue, credit: 0m, $"Persediaan Masuk {line.ItemName}");
                    journal.AddLine(line.AccruedPayableAccountId, debit: 0m, credit: receiptValue, customerReturn ? $"Retur pelanggan {line.ItemName}" : $"Hutang Penerimaan {line.ItemName}");
                }
            }

            if (journal.Lines.Count > 0)
            {
                journal.Post();
                _db.JournalEntries.Add(journal);
                receipt.JournalEntryId = journal.Id;
            }

            receipt.Status = "POSTED";
            receipt.DoneAt = DateTimeOffset.UtcNow;

            var po = customerReturn ? null : await _db.PurchaseOrders.FirstOrDefaultAsync(o => o.Id == receipt.PurchaseOrderId && o.CompanyId == companyId, ct);
            bool othersOpen = po is not null && (
                _db.GoodsReceipts.Local.Any(r => r.PurchaseOrderId == po.Id && r.Id != receipt.Id && r.Status == "DRAFT" && r.ReturnOfId == null) ||
                await _db.GoodsReceipts.AnyAsync(r => r.PurchaseOrderId == po.Id && r.Id != receipt.Id && r.Status == "DRAFT" && r.ReturnOfId == null, ct));
            if (po is not null && !othersOpen)
            {
                po.Status = "RECEIVED";
                var billNumber = $"BILL/{po.OrderDate:yyyy/MM}/{po.OrderNumber.Split('/').Last()}";
                bool billExists = await _db.Invoices.AnyAsync(i => i.CompanyId == companyId && (i.InvoiceNumber == billNumber || i.SourceDocument == po.OrderNumber), ct);
                if (!billExists)
                {
                    var autoInv = new Invoice
                    {
                        CompanyId = po.CompanyId,
                        BranchId = po.BranchId,
                        PartnerId = po.PartnerId,
                        InvoiceType = "IN_INVOICE",
                        InvoiceNumber = billNumber,
                        InvoiceDate = DateOnly.FromDateTime(DateTime.UtcNow),
                        DueDate = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(14),
                        Subtotal = po.Subtotal,
                        TaxAmount = po.TaxAmount,
                        GrandTotal = po.GrandTotal,
                        Status = "POSTED",
                        JournalEntryId = journal.Lines.Count > 0 ? journal.Id : null,
                        SourceDocument = po.OrderNumber
                    };
                    _db.Invoices.Add(autoInv);
                    await InvoiceLineService.AddLinesAsync(_db, autoInv, ct);
                }
            }

            _db.AuditLogs.Add(new AuditLog
            {
                CompanyId = companyId,
                UserId = userId,
                Action = "RECEIPT_POSTED",
                EntityName = "GoodsReceipt",
                EntityId = receipt.Id.ToString(),
                Detail = $"Posted {receipt.Number} with auto-journal {journal.JournalNumber}"
            });

            await _db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
            return journal;
        }
        catch
        {
            await transaction.RollbackAsync(ct);
            throw;
        }
    }
}
