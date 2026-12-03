using Microsoft.EntityFrameworkCore;
using Saka.Core.Infrastructure.Persistence;
using Saka.Modules.Accounting.Domain;

namespace Saka.Modules.Accounting.Services;

/// <summary>Per order line: ordered, delivered/received, invoiced and still-to-invoice quantities.</summary>
public sealed record OrderLineStatus(Guid LineId, Guid ItemId, string Policy, decimal Ordered, decimal Delivered, decimal Invoiced, decimal ToInvoice);

/// <summary>Order-level invoice status: no (nothing to invoice) · to_invoice · invoiced.</summary>
public sealed record OrderInvoiceStatus(Guid OrderId, string Status, IReadOnlyList<OrderLineStatus> Lines, IReadOnlyList<Guid> InvoiceIds);

/// <summary>
/// Invoicing workflow: invoice what was ordered or delivered (product invoicing policy), credit notes,
/// posting with receivable/payable and tax, partial payments and the amount still due.
/// </summary>
public sealed class InvoicingService(SakaDbContext db)
{
    private static DateOnly Today => DateOnly.FromDateTime(DateTime.UtcNow);
    private static readonly string[] OpenStates = ["DRAFT", "POSTED", "PAID"];

    // ================================================================== order → invoice quantities

    /// <summary>Invoice status of sales orders (all of the company when <paramref name="orderIds"/> is null).</summary>
    public async Task<Dictionary<Guid, OrderInvoiceStatus>> SaleStatusAsync(Guid companyId, IReadOnlyCollection<Guid>? orderIds, CancellationToken ct)
    {
        var orders = await db.SalesOrders.AsNoTracking().Include(o => o.Lines)
            .Where(o => o.CompanyId == companyId && (orderIds == null || orderIds.Contains(o.Id))).ToListAsync(ct);
        var uoms = await UomConverter.LoadAsync(db, companyId, ct);
        var ids = orders.Select(o => o.Id).ToList();
        var items = await db.Items.AsNoTracking().Where(i => i.CompanyId == companyId).ToDictionaryAsync(i => i.Id, ct);

        // delivered = done deliveries − done customer returns of those deliveries
        var outs = await db.DeliveryOrders.AsNoTracking().Include(d => d.Items)
            .Where(d => d.CompanyId == companyId && ids.Contains(d.SalesOrderId) && d.Status == "POSTED" && d.ReturnOfId == null).ToListAsync(ct);
        var outIds = outs.Select(d => d.Id).ToList();
        var returns = await db.GoodsReceipts.AsNoTracking().Include(r => r.Items)
            .Where(r => r.CompanyId == companyId && r.ReturnOfId != null && outIds.Contains(r.ReturnOfId.Value) && r.Status == "POSTED").ToListAsync(ct);
        var soOfDelivery = outs.ToDictionary(d => d.Id, d => d.SalesOrderId);
        var moved = new Dictionary<(Guid So, Guid Item), decimal>();
        foreach (var d in outs)
            foreach (var l in d.Items) moved[(d.SalesOrderId, l.ItemId)] = moved.GetValueOrDefault((d.SalesOrderId, l.ItemId)) + Done(l.QtyDone, l.Qty);
        foreach (var r in returns)
            foreach (var l in r.Items) moved[(soOfDelivery[r.ReturnOfId!.Value], l.ItemId)] = moved.GetValueOrDefault((soOfDelivery[r.ReturnOfId!.Value], l.ItemId)) - Done(l.QtyDone, l.Qty);

        var (invoiced, invoiceIds) = await InvoicedAsync(companyId, ids, isSale: true, ct);

        var result = new Dictionary<Guid, OrderInvoiceStatus>();
        foreach (var o in orders)
        {
            var lines = Allocate(o.Id, o.Lines.OrderBy(l => l.Sequence).Select(l => (l.Id, l.ItemId, l.Qty, SafeFactor(uoms, items, l.ItemId, l.UomId))).ToList(), items, moved, invoiced,
                confirmed: o.Status is "CONFIRMED" or "DELIVERED");
            result[o.Id] = new OrderInvoiceStatus(o.Id, StatusOf(o.Status is "CONFIRMED" or "DELIVERED", lines), lines, invoiceIds.GetValueOrDefault(o.Id) ?? []);
        }
        return result;
    }

    /// <summary>Bill status of purchase orders.</summary>
    public async Task<Dictionary<Guid, OrderInvoiceStatus>> PurchaseStatusAsync(Guid companyId, IReadOnlyCollection<Guid>? orderIds, CancellationToken ct)
    {
        var orders = await db.PurchaseOrders.AsNoTracking().Include(o => o.Lines)
            .Where(o => o.CompanyId == companyId && (orderIds == null || orderIds.Contains(o.Id))).ToListAsync(ct);
        var uoms = await UomConverter.LoadAsync(db, companyId, ct);
        var ids = orders.Select(o => o.Id).ToList();
        var items = await db.Items.AsNoTracking().Where(i => i.CompanyId == companyId).ToDictionaryAsync(i => i.Id, ct);

        var ins = await db.GoodsReceipts.AsNoTracking().Include(r => r.Items)
            .Where(r => r.CompanyId == companyId && ids.Contains(r.PurchaseOrderId) && r.Status == "POSTED" && r.ReturnOfId == null).ToListAsync(ct);
        var inIds = ins.Select(r => r.Id).ToList();
        var returns = await db.DeliveryOrders.AsNoTracking().Include(d => d.Items)
            .Where(d => d.CompanyId == companyId && d.ReturnOfId != null && inIds.Contains(d.ReturnOfId.Value) && d.Status == "POSTED").ToListAsync(ct);
        var poOfReceipt = ins.ToDictionary(r => r.Id, r => r.PurchaseOrderId);
        var moved = new Dictionary<(Guid So, Guid Item), decimal>();
        foreach (var r in ins)
            foreach (var l in r.Items) moved[(r.PurchaseOrderId, l.ItemId)] = moved.GetValueOrDefault((r.PurchaseOrderId, l.ItemId)) + Done(l.QtyDone, l.Qty);
        foreach (var d in returns)
            foreach (var l in d.Items) moved[(poOfReceipt[d.ReturnOfId!.Value], l.ItemId)] = moved.GetValueOrDefault((poOfReceipt[d.ReturnOfId!.Value], l.ItemId)) - Done(l.QtyDone, l.Qty);

        var (invoiced, invoiceIds) = await InvoicedAsync(companyId, ids, isSale: false, ct);
        bool billOrdered = await CompanySettings.GetAsync(db, companyId, CompanySettings.BillControl, ct) == "ordered";
        var result = new Dictionary<Guid, OrderInvoiceStatus>();
        foreach (var o in orders)
        {
            // bills follow received quantities for stocked products (purchase control policy)
            var lines = Allocate(o.Id, o.Lines.OrderBy(l => l.Sequence).Select(l => (l.Id, l.ItemId, l.Qty, SafeFactor(uoms, items, l.ItemId, l.UomId))).ToList(), items, moved, invoiced,
                confirmed: o.Status is "CONFIRMED" or "RECEIVED", purchase: true, billOrdered: billOrdered);
            result[o.Id] = new OrderInvoiceStatus(o.Id, StatusOf(o.Status is "CONFIRMED" or "RECEIVED", lines), lines, invoiceIds.GetValueOrDefault(o.Id) ?? []);
        }
        return result;
    }

    /// <summary>Product units in one line unit; 1 when the units cannot be converted (kept as entered).</summary>
    private static decimal SafeFactor(UomConverter uoms, Dictionary<Guid, Item> items, Guid itemId, Guid? uomId)
    {
        try { return uoms.Factor(items.GetValueOrDefault(itemId)?.Uom, uomId); }
        catch (InvalidOperationException) { return 1m; }
    }

    // posted transfers always carry their done quantity (0 = that line was not moved)
    private static decimal Done(decimal done, decimal demand) => done;

    private static string StatusOf(bool confirmed, IReadOnlyList<OrderLineStatus> lines) =>
        !confirmed ? "no" : lines.Any(l => l.ToInvoice != 0) ? "to_invoice" : lines.Any(l => l.Invoiced != 0) ? "invoiced" : "no";

    /// <summary>Spreads delivered qty per product over the order lines (in order) and computes to-invoice.</summary>
    /// <remarks>Stock moves are in product units; ordered / delivered / invoiced are reported in the line's unit.</remarks>
    private static List<OrderLineStatus> Allocate(Guid orderId, List<(Guid Id, Guid ItemId, decimal Qty, decimal Factor)> lines, Dictionary<Guid, Item> items,
        Dictionary<(Guid, Guid), decimal> moved, Dictionary<Guid, decimal> invoiced, bool confirmed, bool purchase = false, bool billOrdered = false)
    {
        var left = new Dictionary<Guid, decimal>();
        var result = new List<OrderLineStatus>();
        for (var i = 0; i < lines.Count; i++)
        {
            var (id, itemId, qty, factor) = lines[i];
            if (factor <= 0) factor = 1m;
            var item = items.GetValueOrDefault(itemId);
            bool service = item?.ItemType == "SERVICE";
            if (!left.ContainsKey(itemId)) left[itemId] = moved.GetValueOrDefault((orderId, itemId));
            bool lastOfItem = !lines.Skip(i + 1).Any(l => l.ItemId == itemId);
            decimal delivered;
            if (service) delivered = confirmed ? qty : 0;
            else
            {
                var deliveredP = lastOfItem ? left[itemId] : Math.Min(qty * factor, Math.Max(0, left[itemId]));
                left[itemId] -= deliveredP;
                delivered = Math.Round(deliveredP / factor, 4);
            }
            var policy = purchase ? (service || billOrdered ? "order" : "delivery") : (item?.InvoicePolicy ?? "order");
            var basis = policy == "delivery" ? delivered : qty;
            var inv = invoiced.GetValueOrDefault(id);
            result.Add(new OrderLineStatus(id, itemId, policy, qty, delivered, inv, confirmed ? basis - inv : 0));
        }
        return result;
    }

    /// <summary>Invoiced qty per order line (invoices − credit notes, cancelled ones excluded) and invoice ids per order.</summary>
    private async Task<(Dictionary<Guid, decimal> PerLine, Dictionary<Guid, List<Guid>> PerOrder)> InvoicedAsync(Guid companyId, List<Guid> orderIds, bool isSale, CancellationToken ct)
    {
        var invs = await db.Invoices.AsNoTracking()
            .Where(i => i.CompanyId == companyId && OpenStates.Contains(i.Status) &&
                        (isSale ? i.SalesOrderId != null && orderIds.Contains(i.SalesOrderId.Value) : i.PurchaseOrderId != null && orderIds.Contains(i.PurchaseOrderId.Value)))
            .Select(i => new { i.Id, i.InvoiceType, Order = isSale ? i.SalesOrderId : i.PurchaseOrderId }).ToListAsync(ct);
        var invIds = invs.Select(i => i.Id).ToList();
        var sign = invs.ToDictionary(i => i.Id, i => i.InvoiceType.EndsWith("REFUND") ? -1m : 1m);
        var perLine = new Dictionary<Guid, decimal>();
        foreach (var l in await db.InvoiceLines.AsNoTracking().Where(l => invIds.Contains(l.InvoiceId)).ToListAsync(ct))
        {
            var key = isSale ? l.SaleLineId : l.PurchaseLineId;
            if (key is { } k) perLine[k] = perLine.GetValueOrDefault(k) + sign[l.InvoiceId] * l.Qty;
        }
        var perOrder = invs.GroupBy(i => i.Order!.Value).ToDictionary(g => g.Key, g => g.Select(x => x.Id).ToList());
        return (perLine, perOrder);
    }

    // ================================================================== create from order

    /// <summary>"Create Invoice" on a sales order: a draft invoice (or credit note when more was returned than invoiced).</summary>
    public async Task<Invoice> CreateFromSaleAsync(Guid companyId, Guid branchId, Guid orderId, CancellationToken ct, DateOnly? date = null)
    {
        var so = await db.SalesOrders.Include(o => o.Lines).FirstOrDefaultAsync(o => o.Id == orderId && o.CompanyId == companyId, ct)
                 ?? throw new KeyNotFoundException("Sales Order tidak ditemukan.");
        if (so.Status is not ("CONFIRMED" or "DELIVERED")) throw new InvalidOperationException("Konfirmasi Sales Order terlebih dahulu.");
        var st = (await SaleStatusAsync(companyId, [orderId], ct))[orderId];
        var todo = st.Lines.Where(l => l.ToInvoice != 0).ToList();
        if (todo.Count == 0)
            throw new InvalidOperationException("Tidak ada yang perlu ditagih. Untuk produk dengan kebijakan 'Delivered quantities', validasi pengiriman terlebih dahulu.");
        var items = await db.Items.Where(i => i.CompanyId == companyId).ToDictionaryAsync(i => i.Id, ct);
        var src = (await db.SalesOrderLines.Include(l => l.Taxes).Where(l => l.SalesOrderId == so.Id).ToListAsync(ct))
            .ToDictionary(l => l.Id, l => new SourceLine(l.Name, l.UomId, l.UnitPrice, l.Discount, l.Taxes));
        return await BuildFromOrderAsync(companyId, so.BranchId == Guid.Empty ? branchId : so.BranchId, so.PartnerId, customer: true, so.OrderNumber, so.Id, null,
            todo.Select(l => (l, src[l.LineId])).ToList(), items, so.PaymentTermId, date ?? Today, ct);
    }

    /// <summary>"Create Bill" on a purchase order.</summary>
    public async Task<Invoice> CreateFromPurchaseAsync(Guid companyId, Guid branchId, Guid orderId, CancellationToken ct, DateOnly? date = null)
    {
        var po = await db.PurchaseOrders.Include(o => o.Lines).FirstOrDefaultAsync(o => o.Id == orderId && o.CompanyId == companyId, ct)
                 ?? throw new KeyNotFoundException("Purchase Order tidak ditemukan.");
        if (po.Status is not ("CONFIRMED" or "RECEIVED")) throw new InvalidOperationException("Konfirmasi Purchase Order terlebih dahulu.");
        var st = (await PurchaseStatusAsync(companyId, [orderId], ct))[orderId];
        var todo = st.Lines.Where(l => l.ToInvoice != 0).ToList();
        if (todo.Count == 0) throw new InvalidOperationException("Tidak ada yang perlu ditagihkan. Terima barangnya terlebih dahulu (Receipt).");
        var items = await db.Items.Where(i => i.CompanyId == companyId).ToDictionaryAsync(i => i.Id, ct);
        var src = (await db.PurchaseOrderLines.Include(l => l.Taxes).Where(l => l.PurchaseOrderId == po.Id).ToListAsync(ct))
            .ToDictionary(l => l.Id, l => new SourceLine(l.Name, l.UomId, l.UnitCost, l.Discount, l.Taxes));
        return await BuildFromOrderAsync(companyId, po.BranchId == Guid.Empty ? branchId : po.BranchId, po.PartnerId, customer: false, po.OrderNumber, null, po.Id,
            todo.Select(l => (l, src[l.LineId])).ToList(), items, po.PaymentTermId, date ?? Today, ct);
    }

    private sealed record SourceLine(string? Name, Guid? UomId, decimal Price, decimal Discount, List<Tax> Taxes);

    private async Task<Invoice> BuildFromOrderAsync(Guid companyId, Guid branchId, Guid partnerId, bool customer, string origin, Guid? soId, Guid? poId,
        List<(OrderLineStatus L, SourceLine Src)> todo, Dictionary<Guid, Item> items, Guid? termId, DateOnly date, CancellationToken ct)
    {
        var net = todo.Sum(t => TaxEngine.Compute(t.Src.Price, t.L.ToInvoice, t.Src.Discount, t.Src.Taxes).Untaxed);
        bool refund = net < 0;
        var type = (customer, refund) switch
        {
            (true, false) => "OUT_INVOICE",
            (true, true) => "OUT_REFUND",
            (false, false) => "IN_INVOICE",
            _ => "IN_REFUND"
        };
        var partner = await db.Partners.FirstOrDefaultAsync(p => p.Id == partnerId, ct);
        termId ??= partner is null ? null : OrderLineBuilder.PartnerTerm(partner, purchase: !customer);
        var uoms = await UomConverter.LoadAsync(db, companyId, ct);
        var inv = new Invoice
        {
            CompanyId = companyId, BranchId = branchId, PartnerId = partnerId, InvoiceType = type, InvoiceDate = date,
            PaymentTermId = termId,
            DueDate = await OrderLineBuilder.DueDateAsync(db, companyId, termId, partner, customer, date, ct),
            Status = "DRAFT", SourceDocument = origin, SalesOrderId = soId, PurchaseOrderId = poId,
            InvoiceNumber = await NextNumberAsync(companyId, type, date, ct)
        };
        var seq = 10;
        decimal untaxed = 0, tax = 0;
        foreach (var (l, src) in todo)
        {
            var it = items.GetValueOrDefault(l.ItemId);
            var q = refund ? -l.ToInvoice : l.ToInvoice;
            var amounts = TaxEngine.Compute(src.Price, q, src.Discount, src.Taxes);
            untaxed += amounts.Untaxed;
            tax += amounts.Tax;
            db.InvoiceLines.Add(new InvoiceLine
            {
                InvoiceId = inv.Id, Sequence = seq++, ItemId = l.ItemId,
                Description = !string.IsNullOrWhiteSpace(src.Name) ? src.Name : it is null ? "Produk" : $"[{it.Sku}] {it.Name}",
                Qty = q, UomId = src.UomId, Uom = uoms.NameOf(src.UomId) ?? it?.Uom, UnitPrice = src.Price, Discount = src.Discount,
                Taxes = src.Taxes.ToList(), TaxRate = TaxEngine.Rate(src.Taxes),
                Subtotal = amounts.Untaxed, PriceTax = amounts.Tax, PriceTotal = amounts.Total,
                SaleLineId = soId is null ? null : l.LineId, PurchaseLineId = poId is null ? null : l.LineId
            });
        }
        inv.Subtotal = Math.Round(Math.Abs(untaxed), 4);
        inv.TaxAmount = Math.Round(Math.Abs(tax), 4);
        inv.GrandTotal = inv.Subtotal + inv.TaxAmount;
        db.Invoices.Add(inv);
        await db.SaveChangesAsync(ct);
        return inv;
    }

    public async Task<string> NextNumberAsync(Guid companyId, string type, DateOnly date, CancellationToken ct)
    {
        var code = type switch
        {
            "OUT_INVOICE" => "account.move.out",
            "IN_INVOICE" => "account.move.in",
            "OUT_REFUND" => "account.move.out_refund",
            _ => "account.move.in_refund"
        };
        return await SequenceService.NextAsync(db, companyId, code, date, n => db.Invoices.AnyAsync(i => i.CompanyId == companyId && i.InvoiceNumber == n, ct), ct);
    }

    // ================================================================== post

    private async Task<Guid> AccountAsync(Guid companyId, string code, string name, string type, bool reconcilable, CancellationToken ct)
    {
        var acc = await db.ChartOfAccounts.FirstOrDefaultAsync(a => a.CompanyId == companyId && a.Code == code, ct);
        if (acc is not null) return acc.Id;
        acc = db.ChartOfAccounts.Local.FirstOrDefault(a => a.CompanyId == companyId && a.Code == code);
        if (acc is not null) return acc.Id;
        acc = new ChartOfAccount { CompanyId = companyId, Code = code, Name = name, AccountType = type, IsReconcilable = reconcilable };
        db.ChartOfAccounts.Add(acc);
        return acc.Id;
    }

    /// <summary>Goods received not yet billed (stock interim). New receipts credit it; bills from purchase orders debit it.</summary>
    public Task<Guid> GrniAccountAsync(Guid companyId, CancellationToken ct) =>
        AccountAsync(companyId, "2102-01", "Penerimaan Barang Belum Difaktur", "LIABILITY", false, ct);

    /// <summary>Posts a draft invoice / bill / credit note: journal, amount due, and offsets a credit note against its invoice.</summary>
    public async Task<JournalEntry> PostAsync(Guid companyId, Guid id, Guid userId, CancellationToken ct)
    {
        var inv = await db.Invoices.FirstOrDefaultAsync(i => i.Id == id && i.CompanyId == companyId, ct) ?? throw new KeyNotFoundException("Faktur tidak ditemukan.");
        if (inv.Status != "DRAFT") throw new InvalidOperationException("Faktur bukan berstatus Draft.");
        if (inv.GrandTotal <= 0) throw new InvalidOperationException("Total faktur harus lebih dari nol.");

        var ar = await AccountAsync(companyId, "1103-01", "Piutang Usaha", "ASSET", true, ct);
        var ap = await AccountAsync(companyId, "2101-01", "Hutang Usaha", "LIABILITY", true, ct);
        var sales = await AccountAsync(companyId, "4101-01", "Pendapatan Penjualan", "REVENUE", false, ct);
        var stock = await AccountAsync(companyId, "1104-01", "Persediaan Barang Dagang", "ASSET", false, ct);
        var taxOut = await AccountAsync(companyId, "2103-01", "PPN Keluaran (11%)", "LIABILITY", false, ct);
        var taxIn = await AccountAsync(companyId, "1105-01", "PPN Masukan", "ASSET", false, ct);
        var grni = await GrniAccountAsync(companyId, ct);

        var j = new JournalEntry(inv.CompanyId, inv.BranchId, $"JRN-{inv.InvoiceNumber}", inv.InvoiceDate, inv.InvoiceNumber, userId, $"Posting {inv.InvoiceNumber}");
        // amounts on the "normal" side of an invoice; a refund swaps debit and credit
        var lines = new List<(Guid Acc, decimal Debit, decimal Credit, string Label)>();
        // taxes per account of the tax master (Accounting ▸ Configuration ▸ Taxes); anything not covered by
        // line taxes (older invoices with only a tax rate) goes to the default PPN account
        var taxLines = await db.InvoiceLines.Include(l => l.Taxes).Where(l => l.InvoiceId == inv.Id).ToListAsync(ct);
        var taxByAccount = new List<(Guid Acc, decimal Amount, string Label)>();
        foreach (var g in taxLines.SelectMany(l => TaxEngine.Compute(l.UnitPrice, Math.Abs(l.Qty), l.Discount, l.Taxes).Taxes)
                     .GroupBy(t => (t.Tax.AccountId ?? (inv.IsCustomer ? taxOut : taxIn), t.Tax.InvoiceLabel ?? t.Tax.Name)))
            taxByAccount.Add((g.Key.Item1, g.Sum(x => x.Amount), g.Key.Item2));
        var taxCovered = taxByAccount.Sum(t => t.Amount);
        if (taxCovered > inv.TaxAmount || taxByAccount.Count == 0) { taxByAccount.Clear(); taxCovered = 0; }
        if (inv.TaxAmount - taxCovered > 0) taxByAccount.Add((inv.IsCustomer ? taxOut : taxIn, inv.TaxAmount - taxCovered, inv.IsCustomer ? "PPN Keluaran" : "PPN Masukan"));
        if (inv.IsCustomer)
        {
            lines.Add((ar, inv.GrandTotal, 0, $"Piutang {inv.InvoiceNumber}"));
            // revenue goes to each product's income account (COA master); the rest to the default sales account
            var invLines = await db.InvoiceLines.Where(l => l.InvoiceId == inv.Id && l.ItemId != null).ToListAsync(ct);
            var lineItemIds = invLines.Select(l => l.ItemId!.Value).Distinct().ToList();
            var incomeOf = await db.Items.Where(i => lineItemIds.Contains(i.Id) && i.IncomeAccountId != null && i.IncomeAccountId != sales)
                .ToDictionaryAsync(i => i.Id, i => i.IncomeAccountId!.Value, ct);
            var remaining = inv.Subtotal;
            foreach (var g in invLines.Where(l => incomeOf.ContainsKey(l.ItemId!.Value)).GroupBy(l => incomeOf[l.ItemId!.Value]))
            {
                var amt = Math.Min(remaining, g.Sum(l => l.Subtotal));
                if (amt <= 0) continue;
                lines.Add((g.Key, 0, amt, "Pendapatan Penjualan"));
                remaining -= amt;
            }
            if (remaining > 0) lines.Add((sales, 0, remaining, "Pendapatan Penjualan"));
            foreach (var (acc, amt, label) in taxByAccount.Where(t => t.Amount > 0)) lines.Add((acc, 0, amt, label));
        }
        else
        {
            // stocked lines of a bill from a PO clear "received not billed"; the rest is a direct purchase
            var billLines = await db.InvoiceLines.Where(l => l.InvoiceId == inv.Id).ToListAsync(ct);
            var itemIds = billLines.Where(l => l.ItemId != null).Select(l => l.ItemId!.Value).ToList();
            var stocked = (await db.Items.Where(i => itemIds.Contains(i.Id) && i.ItemType != "SERVICE").Select(i => i.Id).ToListAsync(ct)).ToHashSet();
            var viaReceipt = inv.PurchaseOrderId is null ? 0m : billLines.Where(l => l.PurchaseLineId != null && l.ItemId is { } x && stocked.Contains(x)).Sum(l => l.Subtotal);
            viaReceipt = Math.Min(Math.Max(0, viaReceipt), inv.Subtotal);
            if (viaReceipt > 0) lines.Add((grni, viaReceipt, 0, "Penerimaan barang difakturkan"));
            if (inv.Subtotal - viaReceipt > 0) lines.Add((stock, inv.Subtotal - viaReceipt, 0, $"Pembelian {inv.InvoiceNumber}"));
            foreach (var (acc, amt, label) in taxByAccount.Where(t => t.Amount > 0)) lines.Add((acc, amt, 0, label));
            lines.Add((ap, 0, inv.GrandTotal, $"Hutang {inv.InvoiceNumber}"));
        }
        foreach (var (acc, debit, credit, label) in lines)
            if (inv.IsRefund) j.AddLine(acc, credit, debit, $"Retur: {label}", inv.PartnerId);
            else j.AddLine(acc, debit, credit, label, inv.PartnerId);
        j.Post();
        db.JournalEntries.Add(j);

        inv.Status = "POSTED";
        inv.JournalEntryId = j.Id;
        inv.AmountResidual = inv.GrandTotal;
        inv.PaymentState = "not_paid";
        inv.ReconciledWithOrigin = 0;

        // a credit note settles (part of) the invoice it reverses
        if (inv.IsRefund && inv.ReversedEntryId is { } origId)
        {
            var orig = await db.Invoices.FirstOrDefaultAsync(i => i.Id == origId && i.CompanyId == companyId, ct);
            if (orig is not null && orig.Status is "POSTED" && orig.AmountResidual > 0)
            {
                var amt = Math.Min(orig.AmountResidual, inv.AmountResidual);
                orig.AmountResidual -= amt;
                inv.AmountResidual -= amt;
                inv.ReconciledWithOrigin = amt;
                UpdatePaymentState(orig);
                if (orig.AmountResidual == 0 && amt >= orig.GrandTotal - 0.005m) orig.PaymentState = "reversed";
            }
        }
        UpdatePaymentState(inv);
        await db.SaveChangesAsync(ct);
        return j;
    }

    private static void UpdatePaymentState(Invoice inv)
    {
        if (inv.Status is not ("POSTED" or "PAID")) return;
        if (inv.AmountResidual <= 0.005m)
        {
            inv.AmountResidual = 0;
            inv.Status = "PAID";
            inv.PaymentState = "paid";
        }
        else
        {
            inv.Status = "POSTED";
            inv.PaymentState = inv.AmountResidual < inv.GrandTotal ? "partial" : "not_paid";
        }
    }

    // ================================================================== payments

    public async Task<Payment> RegisterPaymentAsync(Guid companyId, Guid invoiceId, decimal? amount, DateOnly? date, Guid? accountId, string? memo, Guid userId, CancellationToken ct)
    {
        var inv = await db.Invoices.FirstOrDefaultAsync(i => i.Id == invoiceId && i.CompanyId == companyId, ct) ?? throw new KeyNotFoundException("Faktur tidak ditemukan.");
        if (inv.Status != "POSTED" || inv.AmountResidual <= 0) throw new InvalidOperationException("Hanya faktur Posted yang belum lunas yang bisa dibayar.");
        var amt = Math.Round(amount ?? inv.AmountResidual, 2);
        if (amt <= 0) throw new InvalidOperationException("Jumlah pembayaran harus lebih dari nol.");
        if (amt > inv.AmountResidual + 0.005m) throw new InvalidOperationException($"Jumlah melebihi sisa tagihan ({inv.AmountResidual:N0}).");
        amt = Math.Min(amt, inv.AmountResidual);

        Guid cash;
        if (accountId is { } aid)
        {
            var acc = await db.ChartOfAccounts.FirstOrDefaultAsync(a => a.Id == aid && a.CompanyId == companyId, ct) ?? throw new InvalidOperationException("Akun kas/bank tidak ditemukan.");
            if (acc.AccountType != "ASSET" || acc.Code.StartsWith("1103")) throw new InvalidOperationException("Pilih akun kas atau bank.");
            cash = acc.Id;
        }
        else cash = await AccountAsync(companyId, "1101-01", "Kas & Bank Operasional", "ASSET", true, ct);
        var ar = await AccountAsync(companyId, "1103-01", "Piutang Usaha", "ASSET", true, ct);
        var ap = await AccountAsync(companyId, "2101-01", "Hutang Usaha", "LIABILITY", true, ct);

        // money in: customer invoice, vendor refund · money out: vendor bill, customer credit note
        bool inbound = inv.InvoiceType is "OUT_INVOICE" or "IN_REFUND";
        var counterpart = inv.IsCustomer ? ar : ap;
        var pdate = date ?? Today;
        var pay = new Payment
        {
            CompanyId = companyId, BranchId = inv.BranchId, PartnerId = inv.PartnerId, InvoiceId = inv.Id, Amount = amt, PaymentDate = pdate,
            AccountId = cash, Memo = string.IsNullOrWhiteSpace(memo) ? inv.InvoiceNumber : memo.Trim(), PaymentType = inbound ? "inbound" : "outbound",
            Number = await SequenceService.NextAsync(db, companyId, inbound ? "account.payment.in" : "account.payment.out", pdate,
                n => db.Payments.AnyAsync(p => p.CompanyId == companyId && p.Number == n, ct), ct)
        };
        var j = new JournalEntry(inv.CompanyId, inv.BranchId, $"JRN-{pay.Number}", pdate, inv.InvoiceNumber, userId, $"Pembayaran {inv.InvoiceNumber}");
        if (inbound)
        {
            j.AddLine(cash, amt, 0, $"Kas masuk {inv.InvoiceNumber}", inv.PartnerId);
            j.AddLine(counterpart, 0, amt, $"Pelunasan {inv.InvoiceNumber}", inv.PartnerId);
        }
        else
        {
            j.AddLine(counterpart, amt, 0, $"Pelunasan {inv.InvoiceNumber}", inv.PartnerId);
            j.AddLine(cash, 0, amt, $"Kas keluar {inv.InvoiceNumber}", inv.PartnerId);
        }
        j.Post();
        db.JournalEntries.Add(j);
        pay.JournalEntryId = j.Id;
        db.Payments.Add(pay);
        inv.AmountResidual -= amt;
        UpdatePaymentState(inv);
        await db.SaveChangesAsync(ct);
        return pay;
    }

    /// <summary>Cancels a payment: its journal is reversed and the amount is due again.</summary>
    public async Task CancelPaymentAsync(Guid companyId, Guid paymentId, Guid userId, CancellationToken ct)
    {
        var pay = await db.Payments.FirstOrDefaultAsync(p => p.Id == paymentId && p.CompanyId == companyId, ct) ?? throw new KeyNotFoundException("Pembayaran tidak ditemukan.");
        if (pay.Status != "POSTED") throw new InvalidOperationException("Pembayaran sudah dibatalkan.");
        await ReverseJournalAsync(companyId, pay.JournalEntryId, pay.Number, userId, "pembatalan pembayaran", ct);
        pay.Status = "CANCELLED";
        var inv = await db.Invoices.FirstAsync(i => i.Id == pay.InvoiceId, ct);
        inv.AmountResidual = Math.Min(inv.GrandTotal, inv.AmountResidual + pay.Amount);
        UpdatePaymentState(inv);
        await db.SaveChangesAsync(ct);
    }

    // ================================================================== credit note / reset / cancel

    /// <summary>
    /// "Add Credit Note" on a posted invoice/bill: copies its lines into a draft credit note (refund).
    /// <paramref name="post"/> = full refund: the credit note is posted at once and settles the invoice.
    /// </summary>
    public async Task<Invoice> ReverseAsync(Guid companyId, Guid invoiceId, string? reason, DateOnly? date, bool post, Guid userId, CancellationToken ct)
    {
        var inv = await db.Invoices.FirstOrDefaultAsync(i => i.Id == invoiceId && i.CompanyId == companyId, ct) ?? throw new KeyNotFoundException("Faktur tidak ditemukan.");
        if (inv.IsRefund) throw new InvalidOperationException("Credit note tidak bisa dibalik lagi.");
        if (inv.Status is not ("POSTED" or "PAID")) throw new InvalidOperationException("Hanya faktur Posted yang bisa dibuatkan credit note.");
        var d = date ?? Today;
        var type = inv.InvoiceType == "OUT_INVOICE" ? "OUT_REFUND" : "IN_REFUND";
        var refund = new Invoice
        {
            CompanyId = companyId, BranchId = inv.BranchId, PartnerId = inv.PartnerId, InvoiceType = type, InvoiceDate = d, DueDate = d,
            Status = "DRAFT", SourceDocument = inv.InvoiceNumber, ReversedEntryId = inv.Id, SalesOrderId = inv.SalesOrderId, PurchaseOrderId = inv.PurchaseOrderId,
            Ref = string.IsNullOrWhiteSpace(reason) ? $"Pembalik: {inv.InvoiceNumber}" : $"Pembalik: {inv.InvoiceNumber}, {reason.Trim()}",
            Subtotal = inv.Subtotal, TaxAmount = inv.TaxAmount, GrandTotal = inv.GrandTotal,
            InvoiceNumber = await NextNumberAsync(companyId, type, d, ct)
        };
        db.Invoices.Add(refund);
        foreach (var l in await db.InvoiceLines.Include(l => l.Taxes).Where(l => l.InvoiceId == inv.Id).OrderBy(l => l.Sequence).ToListAsync(ct))
            db.InvoiceLines.Add(new InvoiceLine
            {
                InvoiceId = refund.Id, Sequence = l.Sequence, ItemId = l.ItemId, Description = l.Description, Qty = l.Qty, Uom = l.Uom, UomId = l.UomId,
                UnitPrice = l.UnitPrice, Discount = l.Discount, Taxes = l.Taxes.ToList(), TaxRate = l.TaxRate,
                Subtotal = l.Subtotal, PriceTax = l.PriceTax, PriceTotal = l.PriceTotal, SaleLineId = l.SaleLineId, PurchaseLineId = l.PurchaseLineId
            });
        await db.SaveChangesAsync(ct);
        if (post) await PostAsync(companyId, refund.Id, userId, ct);
        return refund;
    }

    /// <summary>Posted/cancelled → Draft (journal reversed). Not allowed while payments or credit notes are applied.</summary>
    public async Task ResetToDraftAsync(Guid companyId, Guid invoiceId, Guid userId, CancellationToken ct)
    {
        var inv = await db.Invoices.FirstOrDefaultAsync(i => i.Id == invoiceId && i.CompanyId == companyId, ct) ?? throw new KeyNotFoundException("Faktur tidak ditemukan.");
        if (inv.Status == "DRAFT") throw new InvalidOperationException("Faktur sudah Draft.");
        await EnsureUnreconciledAsync(companyId, inv, ct);
        if (inv.Status != "CANCELLED") await ReverseJournalAsync(companyId, inv.JournalEntryId, inv.InvoiceNumber, userId, "reset ke Draft", ct);
        UndoCreditNoteOffset(inv);
        inv.JournalEntryId = null;
        inv.Status = "DRAFT";
        inv.AmountResidual = 0;
        inv.PaymentState = "not_paid";
        await db.SaveChangesAsync(ct);
    }

    /// <summary>Cancel: a draft simply becomes cancelled; a posted one gets its journal reversed.</summary>
    public async Task CancelAsync(Guid companyId, Guid invoiceId, Guid userId, CancellationToken ct)
    {
        var inv = await db.Invoices.FirstOrDefaultAsync(i => i.Id == invoiceId && i.CompanyId == companyId, ct) ?? throw new KeyNotFoundException("Faktur tidak ditemukan.");
        if (inv.Status == "CANCELLED") throw new InvalidOperationException("Faktur sudah dibatalkan.");
        await EnsureUnreconciledAsync(companyId, inv, ct);
        if (inv.Status != "DRAFT") await ReverseJournalAsync(companyId, inv.JournalEntryId, inv.InvoiceNumber, userId, "pembatalan", ct);
        UndoCreditNoteOffset(inv);
        inv.JournalEntryId = null;
        inv.Status = "CANCELLED";
        inv.AmountResidual = 0;
        inv.PaymentState = "not_paid";
        await db.SaveChangesAsync(ct);
    }

    private async Task EnsureUnreconciledAsync(Guid companyId, Invoice inv, CancellationToken ct)
    {
        if (await db.Payments.AnyAsync(p => p.CompanyId == companyId && p.InvoiceId == inv.Id && p.Status == "POSTED", ct))
            throw new InvalidOperationException("Faktur sudah punya pembayaran. Batalkan pembayarannya terlebih dahulu.");
        if (inv.Status == "PAID" && inv.ReconciledWithOrigin == 0 && !await db.Invoices.AnyAsync(r => r.ReversedEntryId == inv.Id && r.ReconciledWithOrigin > 0, ct))
            throw new InvalidOperationException("Faktur yang sudah lunas tidak bisa diubah.");
        if (await db.Invoices.AnyAsync(r => r.CompanyId == companyId && r.ReversedEntryId == inv.Id && r.ReconciledWithOrigin > 0 && r.Status != "CANCELLED", ct))
            throw new InvalidOperationException("Faktur ini sudah diimbangi credit note. Reset/batalkan credit note-nya terlebih dahulu.");
    }

    /// <summary>A credit note that offset its invoice gives the amount back to that invoice.</summary>
    private void UndoCreditNoteOffset(Invoice refund)
    {
        if (!refund.IsRefund || refund.ReconciledWithOrigin <= 0 || refund.ReversedEntryId is not { } origId) return;
        var orig = db.Invoices.Local.FirstOrDefault(i => i.Id == origId) ?? db.Invoices.First(i => i.Id == origId);
        orig.AmountResidual = Math.Min(orig.GrandTotal, orig.AmountResidual + refund.ReconciledWithOrigin);
        UpdatePaymentState(orig);
        refund.ReconciledWithOrigin = 0;
    }

    private async Task ReverseJournalAsync(Guid companyId, Guid? journalId, string reference, Guid userId, string why, CancellationToken ct)
    {
        if (journalId is not { } jid) return;
        var journal = await db.JournalEntries.Include(j => j.Lines).FirstOrDefaultAsync(j => j.Id == jid && j.CompanyId == companyId, ct);
        if (journal is null || journal.Status != JournalStatus.Posted) return;
        var reversal = new JournalEntry(journal.CompanyId, journal.BranchId, $"REV-{journal.JournalNumber}", Today, reference, userId, $"Pembalik {journal.JournalNumber} ({why})");
        foreach (var l in journal.Lines) reversal.AddLine(l.AccountId, l.Credit, l.Debit, $"Pembalik: {l.Description}", l.PartnerId);
        reversal.Post();
        db.JournalEntries.Add(reversal);
        journal.MarkReversed();
    }
}
