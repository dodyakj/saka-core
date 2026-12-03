using Microsoft.EntityFrameworkCore;
using Saka.Modules.Accounting.Domain;

namespace Saka.Core.Infrastructure.Persistence;

public sealed class SakaDbContext : DbContext
{
    public SakaDbContext(DbContextOptions<SakaDbContext> options) : base(options)
    {
        // remember the order new records are added in, for their rec_id
        ChangeTracker.Tracked += (_, e) =>
        {
            if (e.Entry.State == EntityState.Added && e.Entry.Entity is IHasRecId) _addOrder[e.Entry.Entity] = ++_addSeq;
        };
    }

    private readonly Dictionary<object, long> _addOrder = new(ReferenceEqualityComparer.Instance);
    private long _addSeq;

    // Identity
    public DbSet<Company> Companies => Set<Company>();
    public DbSet<Branch> Branches => Set<Branch>();
    public DbSet<User> Users => Set<User>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();
    public DbSet<InstalledModule> InstalledModules => Set<InstalledModule>();
    public DbSet<AccessGroup> AccessGroups => Set<AccessGroup>();
    public DbSet<ModelAccessRule> ModelAccessRules => Set<ModelAccessRule>();
    public DbSet<UserGroup> UserGroups => Set<UserGroup>();

    // Inventory
    public DbSet<Item> Items => Set<Item>();
    public DbSet<Warehouse> Warehouses => Set<Warehouse>();
    public DbSet<StockBalance> StockBalances => Set<StockBalance>();
    public DbSet<StockLedger> StockLedgers => Set<StockLedger>();

    // Accounting
    public DbSet<ChartOfAccount> ChartOfAccounts => Set<ChartOfAccount>();
    public DbSet<JournalEntry> JournalEntries => Set<JournalEntry>();
    public DbSet<JournalLine> JournalLines => Set<JournalLine>();

    // Commercial
    public DbSet<Partner> Partners => Set<Partner>();
    public DbSet<PartnerCategory> PartnerCategories => Set<PartnerCategory>();
    public DbSet<PartnerBank> PartnerBanks => Set<PartnerBank>();
    public DbSet<UiMenu> UiMenus => Set<UiMenu>();
    public DbSet<ConfigParameter> ConfigParameters => Set<ConfigParameter>();
    public DbSet<Sequence> Sequences => Set<Sequence>();
    public DbSet<ScheduledAction> ScheduledActions => Set<ScheduledAction>();
    public DbSet<MailTemplate> MailTemplates => Set<MailTemplate>();
    public DbSet<ProductCategory> ProductCategories => Set<ProductCategory>();
    public DbSet<InvoiceLine> InvoiceLines => Set<InvoiceLine>();
    public DbSet<MailMessage> MailMessages => Set<MailMessage>();
    public DbSet<MailTrackingValue> MailTrackingValues => Set<MailTrackingValue>();
    public DbSet<SalesOrder> SalesOrders => Set<SalesOrder>();
    public DbSet<SalesOrderLine> SalesOrderLines => Set<SalesOrderLine>();
    public DbSet<DeliveryOrder> DeliveryOrders => Set<DeliveryOrder>();
    public DbSet<DeliveryOrderLine> DeliveryOrderLines => Set<DeliveryOrderLine>();
    public DbSet<PurchaseOrder> PurchaseOrders => Set<PurchaseOrder>();
    public DbSet<PurchaseOrderLine> PurchaseOrderLines => Set<PurchaseOrderLine>();
    public DbSet<GoodsReceipt> GoodsReceipts => Set<GoodsReceipt>();
    public DbSet<GoodsReceiptLine> GoodsReceiptLines => Set<GoodsReceiptLine>();
    public DbSet<Invoice> Invoices => Set<Invoice>();
    public DbSet<InternalTransfer> InternalTransfers => Set<InternalTransfer>();
    public DbSet<Payment> Payments => Set<Payment>();
    public DbSet<InternalTransferLine> InternalTransferLines => Set<InternalTransferLine>();

    // ---- short numeric IDs (rec_id) ----
    public override async Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken cancellationToken = default)
    {
        AssignRecIds();
        await AssignNumbersAsync(cancellationToken);
        CheckLockDates();
        FillBomNames();
        return await base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken);
    }

    /// <summary>New quality checks / alerts and ECOs get their sequence number ("New" → QC/2026/12/0001).</summary>
    private async Task AssignNumbersAsync(CancellationToken ct)
    {
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        foreach (var e in ChangeTracker.Entries().Where(e => e.State == EntityState.Added).ToList())
        {
            switch (e.Entity)
            {
                case QualityCheck c when c.Name is "New" or "":
                    c.Name = await SequenceService.NextAsync(this, c.CompanyId, "quality.check", today, n => Set<QualityCheck>().AnyAsync(x => x.CompanyId == c.CompanyId && x.Name == n, ct), ct);
                    break;
                case QualityAlert a when a.Name is "New" or "":
                    a.Name = await SequenceService.NextAsync(this, a.CompanyId, "quality.alert", today, n => Set<QualityAlert>().AnyAsync(x => x.CompanyId == a.CompanyId && x.Name == n, ct), ct);
                    break;
                case Eco o when o.Name is "New" or "":
                    o.Name = await SequenceService.NextAsync(this, o.CompanyId, "mrp.eco", today, n => Set<Eco>().AnyAsync(x => x.CompanyId == o.CompanyId && x.Name == n, ct), ct);
                    break;
            }
        }
    }

    public override int SaveChanges(bool acceptAllChangesOnSuccess)
    {
        AssignRecIds();
        CheckLockDates();
        FillBomNames();
        return base.SaveChanges(acceptAllChangesOnSuccess);
    }

    /// <summary>
    /// Lock dates: posting a journal entry, or posting / cancelling / resetting an invoice dated on or before a lock date is refused.
    /// Payments (POSTED ⇄ PAID) and marking an entry reversed stay possible; their own entries carry today's date.
    /// </summary>
    /// <summary>display name of a bill of materials: "Code: Product" (kept in sync on save).</summary>
    private void FillBomNames()
    {
        foreach (var e in ChangeTracker.Entries<Bom>().Where(e => e.State is EntityState.Added or EntityState.Modified))
        {
            var b = e.Entity;
            var product = Items.Local.FirstOrDefault(i => i.Id == b.ProductId)?.Name
                          ?? Items.AsNoTracking().Where(i => i.Id == b.ProductId).Select(i => i.Name).FirstOrDefault() ?? "?";
            var name = (string.IsNullOrWhiteSpace(b.Code) ? product : $"{b.Code.Trim()}: {product}") + (b.Version > 1 ? $" (v{b.Version})" : "");
            if (b.Name != name) b.Name = name;
        }
    }

    private void CheckLockDates()
    {
        var checks = new List<(Guid Company, DateOnly Date, string Kind, bool Taxed, string What)>();
        foreach (var e in ChangeTracker.Entries())
        {
            if (e.State is not (EntityState.Added or EntityState.Modified)) continue;
            if (e.Entity is JournalEntry je)
            {
                var posting = je.Status == JournalStatus.Posted &&
                              (e.State == EntityState.Added || (e.Property(nameof(JournalEntry.Status)).IsModified && Equals(e.Property(nameof(JournalEntry.Status)).OriginalValue, JournalStatus.Draft)));
                if (posting) checks.Add((je.CompanyId, je.PostingDate, "entry", false, $"Jurnal {je.JournalNumber}"));
            }
            else if (e.Entity is Invoice inv)
            {
                static bool Open(object? s) => s is "DRAFT" or "CANCELLED";
                var st = e.Property(nameof(Invoice.Status));
                var relevant = e.State == EntityState.Added ? inv.Status != "DRAFT"
                    : st.IsModified && (Open(st.OriginalValue) || Open(inv.Status))
                      || (e.Property(nameof(Invoice.InvoiceDate)).IsModified && inv.Status != "DRAFT");
                if (relevant)
                    checks.Add((inv.CompanyId, inv.InvoiceDate, inv.InvoiceType.StartsWith("OUT") ? "sale" : "purchase", inv.TaxAmount != 0,
                        $"Dokumen {(string.IsNullOrEmpty(inv.InvoiceNumber) ? "draft" : inv.InvoiceNumber)}"));
            }
        }
        if (checks.Count == 0) return;
        var ps = ConfigParameters.AsNoTracking().Where(p => p.Key.Contains("|account.") && p.Key.EndsWith("_lock_date")).ToList();
        if (ps.Count == 0) return;
        foreach (var c in checks)
        {
            var locks = LockDates.Read(ps, c.Company);
            var applicable = new List<(string Label, DateOnly? Date)> { ("Hard Lock Date", locks["hard_lock_date"]), ("Global Lock Date", locks["fiscalyear_lock_date"]) };
            if (c.Kind == "sale") applicable.Add(("Sales Lock Date", locks["sale_lock_date"]));
            if (c.Kind == "purchase") applicable.Add(("Purchase Lock Date", locks["purchase_lock_date"]));
            if (c.Taxed) applicable.Add(("Tax Return Lock Date", locks["tax_lock_date"]));
            foreach (var (label, d) in applicable)
                if (d is { } lockDate && c.Date <= lockDate)
                    throw new InvalidOperationException($"Periode terkunci: {c.What} bertanggal {c.Date:yyyy-MM-dd} berada pada/sebelum {label} ({lockDate:yyyy-MM-dd}). Ubah di Accounting › Closing › Lock Dates.");
        }
    }

    private static readonly System.Reflection.MethodInfo NextRecIdMethod =
        typeof(SakaDbContext).GetMethod(nameof(MaxRecId), System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance)!;

    private int MaxRecId<T>() where T : class, IHasRecId => Set<T>().AsNoTracking().Max(x => (int?)x.RecId) ?? 0;

    /// <summary>New records get max(rec_id)+1 of their table (in insertion order).</summary>
    private void AssignRecIds()
    {
        var added = ChangeTracker.Entries<IHasRecId>().Where(e => e.State == EntityState.Added && e.Entity.RecId == 0).ToList();
        foreach (var group in added.GroupBy(e => e.Entity.GetType()))
        {
            var next = (int)NextRecIdMethod.MakeGenericMethod(group.Key).Invoke(this, null)!;
            var pending = ChangeTracker.Entries<IHasRecId>().Where(e => e.Entity.GetType() == group.Key && e.State == EntityState.Added && e.Entity.RecId > 0)
                .Select(e => e.Entity.RecId).DefaultIfEmpty(0).Max();
            next = Math.Max(next, pending);
            // the order the records were added in (UUIDv7 is not ordered within one millisecond)
            foreach (var e in group.OrderBy(e => _addOrder.TryGetValue(e.Entity, out var n) ? n : long.MaxValue)) e.Entity.RecId = ++next;
        }
        _addOrder.Clear();
    }

    /// <summary>Gives existing rows (rec_id = 0) their numbers, oldest first (UUIDv7 order). Idempotent.</summary>
    public async Task BackfillRecIdsAsync(CancellationToken ct = default)
    {
        await Backfill<SalesOrder>(ct); await Backfill<PurchaseOrder>(ct); await Backfill<Invoice>(ct);
        await Backfill<Partner>(ct); await Backfill<Item>(ct);
        await Backfill<DeliveryOrder>(ct); await Backfill<GoodsReceipt>(ct); await Backfill<InternalTransfer>(ct); await Backfill<Payment>(ct);
    }

    private async Task Backfill<T>(CancellationToken ct) where T : class, IHasRecId
    {
        var missing = await Set<T>().Where(x => x.RecId == 0).ToListAsync(ct);
        if (missing.Count == 0) return;
        var next = await Set<T>().MaxAsync(x => (int?)x.RecId, ct) ?? 0;
        foreach (var r in missing.OrderBy(x => (Guid)typeof(T).GetProperty("Id")!.GetValue(x)!)) r.RecId = ++next;
        await base.SaveChangesAsync(true, ct);
    }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        bool isPostgres = Database.IsNpgsql();

        string? Schema(string schema) => isPostgres ? schema : null;

        // Identity
        modelBuilder.Entity<Company>(b =>
        {
            b.ToTable("companies", Schema("identity"));
            b.HasKey(x => x.Id);
            b.HasIndex(x => x.Code).IsUnique();
        });

        modelBuilder.Entity<Branch>(b =>
        {
            b.ToTable("branches", Schema("identity"));
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.CompanyId, x.Code }).IsUnique();
        });

        modelBuilder.Entity<User>(b =>
        {
            b.ToTable("users", Schema("identity"));
            b.HasKey(x => x.Id);
            b.HasIndex(x => x.Email).IsUnique();
        });

        modelBuilder.Entity<AuditLog>(b =>
        {
            b.ToTable("audit_logs", Schema("identity"));
            b.HasKey(x => x.Id);
        });

        modelBuilder.Entity<InstalledModule>(b =>
        {
            b.ToTable("installed_modules", Schema("identity"));
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.CompanyId, x.ModuleId }).IsUnique();
        });

        modelBuilder.Entity<AccessGroup>(b =>
        {
            b.ToTable("access_groups", Schema("identity"));
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.CompanyId, x.Code }).IsUnique();
            b.HasMany(x => x.Rules).WithOne().HasForeignKey(r => r.AccessGroupId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<ModelAccessRule>(b =>
        {
            b.ToTable("model_access_rules", Schema("identity"));
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.AccessGroupId, x.ModelName }).IsUnique();
        });

        modelBuilder.Entity<UserGroup>(b =>
        {
            b.ToTable("user_groups", Schema("identity"));
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.UserId, x.AccessGroupId }).IsUnique();
        });

        // Inventory
        modelBuilder.Entity<Item>(b =>
        {
            b.ToTable("items", Schema("inventory"));
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.CompanyId, x.Sku }).IsUnique();
            b.Property(x => x.StandardCost).HasPrecision(18, 4);
            b.Property(x => x.SalesPrice).HasPrecision(18, 4);
            foreach (var n in new[] { nameof(Item.CustomerTaxRate), nameof(Item.VendorTaxRate), nameof(Item.MinPurchaseQty), nameof(Item.Weight), nameof(Item.Volume), nameof(Item.ReorderMin), nameof(Item.ReorderMax) })
                b.Property(n).HasPrecision(18, 4);
            b.HasOne<ProductCategory>().WithMany().HasForeignKey(x => x.CategoryId).OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<Warehouse>(b =>
        {
            b.ToTable("warehouses", Schema("inventory"));
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.BranchId, x.Code }).IsUnique();
        });

        modelBuilder.Entity<StockBalance>(b =>
        {
            b.ToTable("stock_balances", Schema("inventory"));
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.WarehouseId, x.ItemId }).IsUnique();
            b.Property(x => x.QtyOnHand).HasPrecision(18, 4);
            b.Property(x => x.QtyReserved).HasPrecision(18, 4);
            b.Property(x => x.AverageCost).HasPrecision(18, 4);
        });

        modelBuilder.Entity<StockLedger>(b =>
        {
            b.ToTable("stock_ledgers", Schema("inventory"));
            b.HasKey(x => x.Id);
            b.Property(x => x.QtyIn).HasPrecision(18, 4);
            b.Property(x => x.QtyOut).HasPrecision(18, 4);
            b.Property(x => x.UnitCost).HasPrecision(18, 4);
            b.Property(x => x.BalanceQty).HasPrecision(18, 4);
        });

        // Accounting
        modelBuilder.Entity<ChartOfAccount>(b =>
        {
            b.ToTable("chart_of_accounts", Schema("accounting"));
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.CompanyId, x.Code }).IsUnique();
        });

        modelBuilder.Entity<JournalEntry>(b =>
        {
            b.ToTable("journal_entries", Schema("accounting"));
            b.HasKey(x => x.Id);
            b.Property(x => x.TotalDebit).HasPrecision(18, 4);
            b.Property(x => x.TotalCredit).HasPrecision(18, 4);
            b.Property(x => x.Status).HasConversion<string>();
            b.HasMany(x => x.Lines)
                .WithOne()
                .HasForeignKey(l => l.JournalEntryId)
                .OnDelete(DeleteBehavior.Cascade);
            b.Navigation(x => x.Lines).UsePropertyAccessMode(PropertyAccessMode.Field);
        });

        modelBuilder.Entity<JournalLine>(b =>
        {
            b.ToTable("journal_lines", Schema("accounting"));
            b.HasKey(x => x.Id);
            b.Property(x => x.Debit).HasPrecision(18, 4);
            b.Property(x => x.Credit).HasPrecision(18, 4);
        });

        // Commercial
        modelBuilder.Entity<Partner>(b =>
        {
            b.ToTable("partners", Schema("commercial"));
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.CompanyId, x.Code }).IsUnique();
            b.Property(x => x.CreditLimit).HasPrecision(18, 4);
            b.HasMany(x => x.BankAccounts).WithOne().HasForeignKey(x => x.PartnerId).OnDelete(DeleteBehavior.Cascade);
            b.HasMany(x => x.Categories).WithMany().UsingEntity<Dictionary<string, object>>(
                "partner_category_rel",
                r => r.HasOne<PartnerCategory>().WithMany().HasForeignKey("CategoryId").OnDelete(DeleteBehavior.Cascade),
                l => l.HasOne<Partner>().WithMany().HasForeignKey("PartnerId").OnDelete(DeleteBehavior.Cascade),
                j =>
                {
                    j.ToTable("partner_category_rel", Schema("commercial"));
                    j.HasKey("PartnerId", "CategoryId");
                });
        });

        modelBuilder.Entity<PartnerCategory>(b =>
        {
            b.ToTable("partner_categories", Schema("commercial"));
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.CompanyId, x.Name }).IsUnique();
        });

        modelBuilder.Entity<UiMenu>(b =>
        {
            b.ToTable("ui_menus", Schema("identity"));
            b.HasKey(x => x.Id);
            b.HasIndex(x => x.XmlId).IsUnique();
            b.HasMany(x => x.Children).WithOne().HasForeignKey(x => x.ParentId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<ProductCategory>(b =>
        {
            b.ToTable("product_categories", Schema("inventory"));
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.CompanyId, x.Name });
            b.HasOne<ProductCategory>().WithMany().HasForeignKey(x => x.ParentId).OnDelete(DeleteBehavior.Restrict);
        });

        ConfigModels.Map(modelBuilder, s => Schema(s));
        AccountingPrimeModels.Map(modelBuilder, s => Schema(s));
        ManufacturingModels.Map(modelBuilder, s => Schema(s));
        QualityPlmModels.Map(modelBuilder, s => Schema(s));

        modelBuilder.Entity<MailMessage>(b =>
        {
            b.ToTable("mail_messages", Schema("identity"));
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.Model, x.ResId, x.CreatedAt });
            b.HasMany(x => x.TrackingValues).WithOne().HasForeignKey(x => x.MessageId).OnDelete(DeleteBehavior.Cascade);
        });
        modelBuilder.Entity<MailTrackingValue>(b =>
        {
            b.ToTable("mail_tracking_values", Schema("identity"));
            b.HasKey(x => x.Id);
        });

        modelBuilder.Entity<MailTemplate>(b =>
        {
            b.ToTable("mail_templates", Schema("identity"));
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.CompanyId, x.Model });
        });

        modelBuilder.Entity<ScheduledAction>(b =>
        {
            b.ToTable("scheduled_actions", Schema("identity"));
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.CompanyId, x.Active });
        });

        modelBuilder.Entity<Sequence>(b =>
        {
            b.ToTable("sequences", Schema("identity"));
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.CompanyId, x.Code }).IsUnique();
        });

        modelBuilder.Entity<ConfigParameter>(b =>
        {
            b.ToTable("config_parameters", Schema("identity"));
            b.HasKey(x => x.Id);
            b.HasIndex(x => x.Key).IsUnique();
        });

        modelBuilder.Entity<PartnerBank>(b =>
        {
            b.ToTable("partner_banks", Schema("commercial"));
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.CompanyId, x.PartnerId });
        });

        modelBuilder.Entity<SalesOrder>(b =>
        {
            b.ToTable("sales_orders", Schema("commercial"));
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.CompanyId, x.OrderNumber }).IsUnique();
            b.Property(x => x.Subtotal).HasPrecision(18, 4);
            b.Property(x => x.TaxAmount).HasPrecision(18, 4);
            b.Property(x => x.GrandTotal).HasPrecision(18, 4);
            b.HasMany(x => x.Lines).WithOne().HasForeignKey(l => l.SalesOrderId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<SalesOrderLine>(b =>
        {
            b.ToTable("sales_order_lines", Schema("commercial"));
            b.HasKey(x => x.Id);
            b.HasMany(x => x.Taxes).WithMany().UsingEntity<Dictionary<string, object>>(
                "sale_order_line_tax_rel",
                r => r.HasOne<Tax>().WithMany().HasForeignKey("TaxId").OnDelete(DeleteBehavior.Cascade),
                l => l.HasOne<SalesOrderLine>().WithMany().HasForeignKey("LineId").OnDelete(DeleteBehavior.Cascade),
                j =>
                {
                    j.ToTable("sale_order_line_tax_rel", Schema("commercial"));
                    j.HasKey("LineId", "TaxId");
                });
            foreach (var n in new[] { "Discount", "PriceTax", "PriceTotal" }) b.Property(n).HasPrecision(18, 4);
            b.Property(x => x.Qty).HasPrecision(18, 4);
            b.Property(x => x.UnitPrice).HasPrecision(18, 4);
            b.Property(x => x.Subtotal).HasPrecision(18, 4);
        });

        modelBuilder.Entity<DeliveryOrder>(b =>
        {
            b.ToTable("delivery_orders", Schema("commercial"));
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.CompanyId, x.Number }).IsUnique();
            b.HasMany(x => x.Items).WithOne().HasForeignKey(l => l.DeliveryOrderId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<DeliveryOrderLine>(b =>
        {
            b.ToTable("delivery_order_lines", Schema("commercial"));
            b.HasKey(x => x.Id);
            b.Property(x => x.Qty).HasPrecision(18, 4);
            b.Property(x => x.QtyDone).HasPrecision(18, 4);
        });

        modelBuilder.Entity<PurchaseOrder>(b =>
        {
            b.ToTable("purchase_orders", Schema("commercial"));
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.CompanyId, x.OrderNumber }).IsUnique();
            b.Property(x => x.Subtotal).HasPrecision(18, 4);
            b.Property(x => x.TaxAmount).HasPrecision(18, 4);
            b.Property(x => x.GrandTotal).HasPrecision(18, 4);
            b.HasMany(x => x.Lines).WithOne().HasForeignKey(l => l.PurchaseOrderId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<PurchaseOrderLine>(b =>
        {
            b.ToTable("purchase_order_lines", Schema("commercial"));
            b.HasKey(x => x.Id);
            b.HasMany(x => x.Taxes).WithMany().UsingEntity<Dictionary<string, object>>(
                "purchase_order_line_tax_rel",
                r => r.HasOne<Tax>().WithMany().HasForeignKey("TaxId").OnDelete(DeleteBehavior.Cascade),
                l => l.HasOne<PurchaseOrderLine>().WithMany().HasForeignKey("LineId").OnDelete(DeleteBehavior.Cascade),
                j =>
                {
                    j.ToTable("purchase_order_line_tax_rel", Schema("commercial"));
                    j.HasKey("LineId", "TaxId");
                });
            foreach (var n in new[] { "Discount", "PriceTax", "PriceTotal" }) b.Property(n).HasPrecision(18, 4);
            b.Property(x => x.Qty).HasPrecision(18, 4);
            b.Property(x => x.UnitCost).HasPrecision(18, 4);
            b.Property(x => x.Subtotal).HasPrecision(18, 4);
        });

        modelBuilder.Entity<GoodsReceipt>(b =>
        {
            b.ToTable("goods_receipts", Schema("commercial"));
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.CompanyId, x.Number }).IsUnique();
            b.HasMany(x => x.Items).WithOne().HasForeignKey(l => l.GoodsReceiptId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<GoodsReceiptLine>(b =>
        {
            b.ToTable("goods_receipt_lines", Schema("commercial"));
            b.HasKey(x => x.Id);
            b.Property(x => x.Qty).HasPrecision(18, 4);
            b.Property(x => x.QtyDone).HasPrecision(18, 4);
            b.Property(x => x.UnitCost).HasPrecision(18, 4);
        });

        modelBuilder.Entity<Payment>(b =>
        {
            b.ToTable("payments", Schema("commercial"));
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.CompanyId, x.Number }).IsUnique();
            b.HasIndex(x => x.InvoiceId);
            b.Property(x => x.Amount).HasPrecision(18, 4);
        });

        modelBuilder.Entity<InternalTransfer>(b =>
        {
            b.ToTable("internal_transfers", Schema("inventory"));
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.CompanyId, x.Number }).IsUnique();
            b.HasMany(x => x.Items).WithOne().HasForeignKey(l => l.InternalTransferId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<InternalTransferLine>(b =>
        {
            b.ToTable("internal_transfer_lines", Schema("inventory"));
            b.HasKey(x => x.Id);
            b.Property(x => x.Qty).HasPrecision(18, 4);
            b.Property(x => x.QtyDone).HasPrecision(18, 4);
        });

        modelBuilder.Entity<Invoice>(b =>
        {
            b.ToTable("invoices", Schema("commercial"));
            b.HasKey(x => x.Id);
            b.Property(x => x.Subtotal).HasPrecision(18, 4);
            b.Property(x => x.TaxAmount).HasPrecision(18, 4);
            b.Property(x => x.GrandTotal).HasPrecision(18, 4);
            b.Property(x => x.AmountResidual).HasPrecision(18, 4);
            b.Property(x => x.ReconciledWithOrigin).HasPrecision(18, 4);
            b.Ignore(x => x.IsRefund);
            b.Ignore(x => x.IsCustomer);
        });

        modelBuilder.Entity<InvoiceLine>(b =>
        {
            b.ToTable("invoice_lines", Schema("commercial"));
            b.HasKey(x => x.Id);
            b.HasMany(x => x.Taxes).WithMany().UsingEntity<Dictionary<string, object>>(
                "account_move_line_tax_rel",
                r => r.HasOne<Tax>().WithMany().HasForeignKey("TaxId").OnDelete(DeleteBehavior.Cascade),
                l => l.HasOne<InvoiceLine>().WithMany().HasForeignKey("LineId").OnDelete(DeleteBehavior.Cascade),
                j =>
                {
                    j.ToTable("account_move_line_tax_rel", Schema("commercial"));
                    j.HasKey("LineId", "TaxId");
                });
            foreach (var n in new[] { "Discount", "PriceTax", "PriceTotal" }) b.Property(n).HasPrecision(18, 4);
            b.HasIndex(x => x.InvoiceId);
            b.HasOne<Invoice>().WithMany().HasForeignKey(x => x.InvoiceId).OnDelete(DeleteBehavior.Cascade);
            foreach (var n in new[] { nameof(InvoiceLine.Qty), nameof(InvoiceLine.UnitPrice), nameof(InvoiceLine.TaxRate), nameof(InvoiceLine.Subtotal) })
                b.Property(n).HasPrecision(18, 4);
        });

        // SQLite tidak mendukung ORDER BY DateTimeOffset secara native tanpa converter
        if (!isPostgres)
        {
            var dtoConverter = new Microsoft.EntityFrameworkCore.Storage.ValueConversion.DateTimeOffsetToBinaryConverter();
            foreach (var entityType in modelBuilder.Model.GetEntityTypes())
            {
                foreach (var property in entityType.GetProperties())
                {
                    if (property.ClrType == typeof(DateTimeOffset) || property.ClrType == typeof(DateTimeOffset?))
                    {
                        property.SetValueConverter(dtoConverter);
                    }
                }
            }
        }
    }
}
