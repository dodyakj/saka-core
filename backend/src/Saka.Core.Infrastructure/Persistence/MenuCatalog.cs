using Microsoft.EntityFrameworkCore;

namespace Saka.Core.Infrastructure.Persistence;

/// <summary>A menu declared by a module (&lt;menuitem/&gt;).</summary>
public sealed record MenuDef(
    string XmlId,
    string? Parent,
    string Name,
    int Sequence,
    string? Action,
    string Module,
    string Edition = "CORE",
    string? Permission = null,
    bool DebugOnly = false);

/// <summary>
/// Default menu tree, modelled on 18/19 (base CE first, then CE apps, then EE apps).
/// Synced with noupdate semantics: missing XML ids are inserted, existing records (user edits) are left alone.
/// Action keys are interpreted by the web client (see frontend/src/menuActions.ts).
/// </summary>
public static class MenuCatalog
{
    private const string P = "technical:page:";

    /// <summary>Menus whose default action changed: (xml id, previous default).</summary>
    private static readonly (string XmlId, string OldAction)[] MovedActions =
    [
        ("base.menu_action_res_company_form", "settings:superadmin"),
        ("stock.stock_picking_type_menu", "app:inventory"),
        ("stock.menu_delivery", "app:sales"),
        ("stock.menu_receipts", "app:purchase"),
        ("stock.menu_product_variant_config_stock", "app:inventory")
    ]; // not implemented yet → placeholder page
    private const string M = "technical:model:";

    public static readonly IReadOnlyList<MenuDef> Defaults =
    [
        // ======================= base (CE) — Settings =======================
        new("base.menu_administration", null, "Settings", 1000, "app:settings", "settings"),
        new("base.menu_general_settings", "base.menu_administration", "General Settings", 1, null, "settings"),
        new("base.menu_settings_home", "base.menu_general_settings", "Settings", 0, "settings:home", "settings"),
        new("base.menu_settings_ai", "base.menu_general_settings", "SAKA-AI", 1, "settings:ai", "settings", Permission: "ai.chat.use"),
        new("base.menu_settings_storage", "base.menu_general_settings", "Storage (Lampiran)", 2, "settings:storage", "settings", Permission: "apps.manage"),
        new("base.menu_settings_developer", "base.menu_general_settings", "Developer Tools & License", 3, "settings:general", "settings"),
        new("base.menu_settings_security", "base.menu_general_settings", "Security Policy", 4, "settings:security", "settings"),
        new("base.menu_users", "base.menu_administration", "Users & Companies", 5, null, "settings"),
        new("base.menu_action_res_users", "base.menu_users", "Users", 1, "settings:superadmin", "settings"),
        new("base.menu_action_res_company_form", "base.menu_users", "Companies", 2, "settings:companies", "settings"),
        new("base.menu_action_res_groups", "base.menu_users", "Groups", 3, "settings:groups", "settings"),
        new("base.menu_translation", "base.menu_administration", "Translations", 10, null, "settings"),
        new("base.menu_res_lang_act_window", "base.menu_translation", "Languages", 1, P + "languages", "settings"),
        new("base.menu_translation_terms", "base.menu_translation", "Translated Terms", 2, P + "translations", "settings", DebugOnly: true),
        new("base.menu_database_manager", "base.menu_administration", "Database Manager", 20, "dbmanager", "settings", Permission: "apps.manage"),

        // ---- Technical (debug mode only) ----
        new("base.menu_custom", "base.menu_administration", "Technical", 100, null, "settings", DebugOnly: true),
        new("mail.menu_discuss", "base.menu_custom", "Discuss", 1, null, "settings", DebugOnly: true),
        new("mail.menu_messages", "mail.menu_discuss", "Messages", 1, P + "messages", "settings", DebugOnly: true),
        new("mail.menu_channels", "mail.menu_discuss", "Channels", 2, P + "channels", "settings", DebugOnly: true),
        new("mail.menu_activities", "base.menu_custom", "Activities", 2, null, "settings", DebugOnly: true),
        new("mail.menu_activity_types", "mail.menu_activities", "Activity Types", 1, P + "activity-types", "settings", DebugOnly: true),
        new("base.menu_email", "base.menu_custom", "Email", 3, null, "settings", DebugOnly: true),
        new("mail.menu_mail_mail", "base.menu_email", "Emails", 1, P + "emails", "settings", DebugOnly: true),
        new("mail.menu_email_templates", "base.menu_email", "Email Templates", 2, M + "mail.template", "settings", DebugOnly: true),
        new("base.menu_mail_servers", "base.menu_email", "Outgoing Mail Servers", 3, P + "mail-servers", "settings", DebugOnly: true),
        new("sms.menu_sms", "base.menu_custom", "Phone / SMS", 3, null, "settings", DebugOnly: true),
        new("sms.menu_sms_sms", "sms.menu_sms", "SMS", 1, P + "sms", "settings", DebugOnly: true),
        new("base.menu_actions", "base.menu_custom", "Actions", 5, null, "settings", DebugOnly: true),
        new("base.menu_ir_actions", "base.menu_actions", "Actions", 1, P + "actions", "settings", DebugOnly: true),
        new("base.menu_server_action", "base.menu_actions", "Server Actions", 2, P + "server-actions", "settings", DebugOnly: true),
        new("base.menu_ir_cron", "base.menu_actions", "Scheduled Actions", 3, M + "ir.cron", "settings", DebugOnly: true),
        new("iap.menu_iap", "base.menu_custom", "IAP", 5, null, "settings", DebugOnly: true),
        new("iap.menu_iap_account", "iap.menu_iap", "IAP Accounts", 1, P + "iap", "settings", DebugOnly: true),
        new("base.next_id_2", "base.menu_custom", "User Interface", 10, null, "settings", DebugOnly: true),
        new("base.menu_grouping", "base.next_id_2", "Menu Items", 1, M + "ir.ui.menu", "settings", DebugOnly: true),
        new("base.menu_action_ui_view", "base.next_id_2", "Views", 2, P + "views", "settings", DebugOnly: true),
        new("base.next_id_9", "base.menu_custom", "Database Structure", 10, null, "settings", DebugOnly: true),
        new("base.ir_model_model_menu", "base.next_id_9", "Models", 1, "technical:models", "settings", DebugOnly: true),
        new("base.ir_model_model_fields", "base.next_id_9", "Fields", 2, "technical:models", "settings", DebugOnly: true),
        new("base.menu_action_attachment", "base.next_id_9", "Attachments", 3, "settings:storage", "settings", DebugOnly: true),
        new("base_automation.menu_automation", "base.menu_custom", "Automation", 10, null, "settings", DebugOnly: true),
        new("base_automation.menu_base_automation", "base_automation.menu_automation", "Automation Rules", 1, P + "automation", "settings", DebugOnly: true),
        new("base.reporting_menuitem", "base.menu_custom", "Reporting", 15, null, "settings", DebugOnly: true),
        new("base.menu_report_action", "base.reporting_menuitem", "Reports", 1, P + "reports", "settings", DebugOnly: true),
        new("base.next_id_5", "base.menu_custom", "Sequences & Identifiers", 21, null, "settings", DebugOnly: true),
        new("base.menu_ir_sequence", "base.next_id_5", "Sequences", 1, M + "ir.sequence", "settings", DebugOnly: true),
        new("base.menu_ir_model_data", "base.next_id_5", "External Identifiers", 2, P + "external-ids", "settings", DebugOnly: true),
        new("base.menu_ir_config", "base.menu_custom", "Parameters", 24, null, "settings", DebugOnly: true),
        new("base.ir_config_menu", "base.menu_ir_config", "System Parameters", 1, M + "ir.config_parameter", "settings", DebugOnly: true),
        new("base.menu_security", "base.menu_custom", "Security", 25, null, "settings", DebugOnly: true),
        new("base.menu_ir_access_act", "base.menu_security", "Access Rights", 1, "settings:groups", "settings", DebugOnly: true),
        new("base.menu_ir_rule", "base.menu_security", "Record Rules", 2, P + "record-rules", "settings", DebugOnly: true),
        new("base.menu_audit_log", "base.menu_security", "Audit Logs", 3, M + "saka.audit.log", "settings", Permission: "audit.read", DebugOnly: true),
        new("privacy.menu_privacy", "base.menu_custom", "Privacy", 26, null, "settings", DebugOnly: true),
        new("privacy.menu_privacy_log", "privacy.menu_privacy", "Privacy Logs", 1, P + "privacy", "settings", DebugOnly: true),
        new("resource.menu_resource_config", "base.menu_custom", "Resource", 30, null, "settings", DebugOnly: true),
        new("resource.menu_resource_calendar", "resource.menu_resource_config", "Working Schedules", 1, P + "working-schedules", "settings", DebugOnly: true),
        new("calendar.menu_calendar_technical", "base.menu_custom", "Calendar", 30, null, "settings", DebugOnly: true),
        new("calendar.menu_calendar_event", "calendar.menu_calendar_technical", "Calendar Events", 1, P + "calendar", "settings", DebugOnly: true),

        // ======================= Apps (CE) =======================
        new("sale.sale_menu_root", null, "Sales", 10, "app:sales", "sales", Permission: "sales.order.read"),
        new("sale.sale_order_menu", "sale.sale_menu_root", "Orders", 1, null, "sales"),
        new("sale.menu_sale_quotations", "sale.sale_order_menu", "Quotations & Orders", 1, "sales:orders", "sales"),
        new("sale.res_partner_menu", "sale.sale_order_menu", "Customers", 3, "app:crm", "sales"),
        new("sale.menu_sale_invoicing", "sale.sale_menu_root", "To Invoice", 2, null, "sales"),
        new("sale.menu_sale_order_invoice", "sale.menu_sale_invoicing", "Orders to Invoice", 1, "sales:to-invoice", "sales"),
        new("sale.product_menu_catalog", "sale.sale_menu_root", "Products", 3, null, "sales"),
        new("sale.menu_product_template_action", "sale.product_menu_catalog", "Products", 1, "app:inventory", "sales"),
        new("sale.menu_sale_report", "sale.sale_menu_root", "Reporting", 4, null, "sales"),
        new("sale.menu_report_product_all", "sale.menu_sale_report", "Sales Analysis (Pivot)", 1, "sales:orders", "sales"),
        new("sale.menu_sale_config", "sale.sale_menu_root", "Configuration", 5, null, "sales", Permission: "apps.manage"),
        new("sale.menu_sale_general_settings", "sale.menu_sale_config", "Settings", 1, "settings:general", "sales", Permission: "apps.manage"),

        new("purchase.menu_purchase_root", null, "Purchase", 20, "app:purchase", "purchase", Permission: "purchase.order.read"),
        new("purchase.menu_procurement_management", "purchase.menu_purchase_root", "Orders", 1, null, "purchase"),
        new("purchase.menu_purchase_rfq", "purchase.menu_procurement_management", "Requests for Quotation", 1, "app:purchase", "purchase"),
        new("purchase.menu_procurement_management_supplier_name", "purchase.menu_procurement_management", "Vendors", 3, "app:crm", "purchase"),
        new("purchase.menu_purchase_products", "purchase.menu_purchase_root", "Products", 2, null, "purchase"),
        new("purchase.menu_procurement_partner_contact_form", "purchase.menu_purchase_products", "Products", 1, "app:inventory", "purchase"),
        new("purchase.menu_purchase_config", "purchase.menu_purchase_root", "Configuration", 4, null, "purchase", Permission: "apps.manage"),
        new("purchase.menu_purchase_general_settings", "purchase.menu_purchase_config", "Settings", 1, "settings:general", "purchase", Permission: "apps.manage"),

        new("stock.menu_stock_root", null, "Inventory", 30, "app:inventory", "inventory", Permission: "inventory.stock.read"),
        new("stock.stock_picking_type_menu", "stock.menu_stock_root", "Overview", 1, "inventory:overview", "inventory"),
        new("stock.menu_stock_warehouse_mgmt", "stock.menu_stock_root", "Operations", 2, null, "inventory"),
        new("stock.menu_receipts", "stock.menu_stock_warehouse_mgmt", "Receipts", 1, "inventory:in", "inventory"),
        new("stock.menu_delivery", "stock.menu_stock_warehouse_mgmt", "Deliveries", 2, "inventory:out", "inventory"),
        new("stock.int_picking", "stock.menu_stock_warehouse_mgmt", "Internal", 3, "inventory:internal", "inventory"),
        new("stock.all_picking", "stock.menu_stock_warehouse_mgmt", "All Transfers", 4, "inventory:all", "inventory"),
        new("stock.menu_stock_inventory_control", "stock.menu_stock_root", "Products", 3, null, "inventory"),
        new("stock.menu_product_variant_config_stock", "stock.menu_stock_inventory_control", "Products", 1, "inventory:products", "inventory"),
        new("stock.menu_warehouse_report", "stock.menu_stock_root", "Reporting", 4, null, "inventory"),
        new("stock.menu_valuation", "stock.menu_warehouse_report", "Stock", 1, "inventory:products", "inventory"),
        new("stock.stock_move_line_menu", "stock.menu_warehouse_report", "Moves History", 2, "inventory:moves", "inventory"),
        new("stock.menu_stock_config_settings", "stock.menu_stock_root", "Configuration", 5, null, "inventory", Permission: "apps.manage"),
        new("stock.menu_warehouse_config", "stock.menu_stock_config_settings", "Warehouses", 1, M + "stock.warehouse", "inventory", Permission: "apps.manage"),
        new("stock.menu_product_category_config_stock", "stock.menu_stock_config_settings", "Product Categories", 2, M + "product.category", "inventory", Permission: "apps.manage"),

        new("account.menu_finance", null, "Invoicing", 40, "app:invoicing", "invoicing", Permission: "invoicing.invoice.read"),
        new("account.menu_finance_receivables", "account.menu_finance", "Customers", 1, null, "invoicing"),
        new("account.menu_action_move_out_invoice_type", "account.menu_finance_receivables", "Invoices", 1, "invoicing:customer", "invoicing"),
        new("account.menu_action_move_out_refund_type", "account.menu_finance_receivables", "Credit Notes", 2, "invoicing:customer_refund", "invoicing"),
        new("account.menu_action_account_payments_receivable", "account.menu_finance_receivables", "Payments", 3, "invoicing:payments_in", "invoicing"),
        new("account.menu_account_customer", "account.menu_finance_receivables", "Customers", 5, "app:crm", "invoicing"),
        new("account.menu_finance_payables", "account.menu_finance", "Vendors", 2, null, "invoicing"),
        new("account.menu_action_move_in_invoice_type", "account.menu_finance_payables", "Bills", 1, "invoicing:vendor", "invoicing"),
        new("account.menu_action_move_in_refund_type", "account.menu_finance_payables", "Refunds", 2, "invoicing:vendor_refund", "invoicing"),
        new("account.menu_action_account_payments_payable", "account.menu_finance_payables", "Payments", 3, "invoicing:payments_out", "invoicing"),
        new("account.menu_account_supplier", "account.menu_finance_payables", "Vendors", 5, "app:crm", "invoicing"),
        new("account.menu_finance_entries", "account.menu_finance", "Accounting", 3, null, "invoicing"),
        new("account.menu_action_move_journal_line_form", "account.menu_finance_entries", "Journal Entries", 1, "invoicing:journals", "invoicing"),
        new("account.menu_finance_configuration", "account.menu_finance", "Configuration", 5, null, "invoicing"),
        new("account.menu_action_account_form", "account.menu_finance_configuration", "Chart of Accounts", 1, "invoicing:coa", "invoicing"),

        new("contacts.menu_contacts", null, "Contacts", 50, "app:crm", "crm", Permission: "partners.read"),
        new("contacts.res_partner_menu_contacts", "contacts.menu_contacts", "Contacts", 1, "app:crm", "crm"),
        new("contacts.res_partner_menu_config", "contacts.menu_contacts", "Configuration", 2, null, "crm"),
        new("contacts.menu_partner_category_form", "contacts.res_partner_menu_config", "Contact Tags", 1, M + "res.partner.category", "crm", Permission: "partners.write"),
        new("contacts.menu_partner_bank", "contacts.res_partner_menu_config", "Bank Accounts", 2, M + "res.partner.bank", "crm", Permission: "partners.write"),

        new("saka_ai.menu_root", null, "SAKA AI Chat", 60, "app:ai-chat", "ai-chat", Permission: "ai.chat.use"),
        new("saka_ai.menu_chat", "saka_ai.menu_root", "Ask SAKA-AI", 1, "app:ai-chat", "ai-chat"),
        new("saka_ai.menu_config", "saka_ai.menu_root", "Configuration", 2, null, "ai-chat", Permission: "apps.manage"),
        new("saka_ai.menu_settings", "saka_ai.menu_config", "AI Model & API Key", 1, "settings:ai", "ai-chat", Permission: "apps.manage"),

        new("base.menu_management", null, "Apps", 900, "app:addons", "addons", Permission: "apps.manage"),
        new("base.menu_module_tree", "base.menu_management", "Apps", 1, "app:addons", "addons"),
        new("base.menu_upgrade_prime", "base.menu_management", "Upgrade to Prime", 2, "settings:general", "addons"),

        // ======================= Apps (EE / Prime) =======================
        new("accountant.menu_accounting", null, "Accounting", 41, "app:accounting", "accounting", "PRIME", "accounting.journal.read"),
        new("accountant.menu_dashboard", "accountant.menu_accounting", "Dashboard", 1, "accounting:dashboard", "accounting", "PRIME"),
        new("accountant.menu_accounting_entries", "accountant.menu_accounting", "Accounting", 2, null, "accounting", "PRIME"),
        new("accountant.menu_journals", "accountant.menu_accounting_entries", "Journal Entries", 1, "accounting:journals", "accounting", "PRIME"),
        new("accountant.menu_invoices", "accountant.menu_accounting_entries", "Invoices & Bills", 2, "accounting:invoices", "accounting", "PRIME"),
        new("accountant.menu_reporting", "accountant.menu_accounting", "Reporting", 3, null, "accounting", "PRIME"),
        new("accountant.menu_balance_sheet", "accountant.menu_reporting", "Balance Sheet", 1, "accounting:balance-sheet", "accounting", "PRIME"),
        new("accountant.menu_configuration", "accountant.menu_accounting", "Configuration", 4, null, "accounting", "PRIME"),
        new("accountant.menu_coa", "accountant.menu_configuration", "Chart of Accounts", 1, "accounting:coa", "accounting", "PRIME"),

        new("mrp.menu_mrp_root", null, "Manufacturing", 35, "app:mrp", "mrp", "PRIME"),
        new("mrp.menu_mrp_overview", "mrp.menu_mrp_root", "Overview", 1, "app:mrp", "mrp", "PRIME"),
        new("consolidation.menu_root", null, "Consolidation", 42, "app:consolidation", "consolidation", "PRIME"),
        new("consolidation.menu_overview", "consolidation.menu_root", "Overview", 1, "app:consolidation", "consolidation", "PRIME"),
        new("web_studio.menu_root", null, "Studio", 950, "app:studio", "studio", "PRIME"),
        new("web_studio.menu_overview", "web_studio.menu_root", "Custom Models", 1, "app:studio", "studio", "PRIME"),
        new("spreadsheet_dashboard.menu_root", null, "SAKA Insight", 70, "app:insight", "insight", "PRIME"),
        new("spreadsheet_dashboard.menu_overview", "spreadsheet_dashboard.menu_root", "Dashboards", 1, "app:insight", "insight", "PRIME"),
        new("l10n_id_efaktur.menu_root", null, "Coretax & Bank H2H", 43, "app:indonesia-pack", "indonesia-pack", "PRIME"),
        new("l10n_id_efaktur.menu_overview", "l10n_id_efaktur.menu_root", "Connectors", 1, "app:indonesia-pack", "indonesia-pack", "PRIME"),
        new("helpdesk.menu_root", null, "Helpdesk & Sign", 80, "app:helpdesk-sign", "helpdesk-sign", "PRIME"),
        new("helpdesk.menu_overview", "helpdesk.menu_root", "Overview", 1, "app:helpdesk-sign", "helpdesk-sign", "PRIME")
    ];

    /// <summary>Insert missing menus (user edits are kept) and upgrade placeholder actions. Returns the number of changes.</summary>
    public static async Task<int> SyncAsync(SakaDbContext db, IEnumerable<MenuDef> defs, CancellationToken ct = default)
    {
        var all = defs.ToList();
        var existing = await db.UiMenus.ToDictionaryAsync(m => m.XmlId, m => m.Id, StringComparer.OrdinalIgnoreCase, ct);
        var inserted = 0;

        // placeholder menus get their real action once the feature ships (user-set actions are never touched)
        var byXml = all.ToDictionary(d => d.XmlId, StringComparer.OrdinalIgnoreCase);
        var placeholders = await db.UiMenus.Where(m => m.Action != null && m.Action.StartsWith("technical:page:")).ToListAsync(ct);
        foreach (var m in placeholders)
            if (byXml.TryGetValue(m.XmlId, out var d) && d.Action is { } a && !a.StartsWith("technical:page:"))
            {
                m.Action = a;
                inserted++;
            }
        // default actions that moved (only when still at the old default — user changes are kept)
        foreach (var (xmlId, oldAction) in MovedActions)
        {
            var m = await db.UiMenus.FirstOrDefaultAsync(x => x.XmlId == xmlId && x.Action == oldAction, ct);
            if (m is not null && byXml.TryGetValue(xmlId, out var d2) && d2.Action != oldAction)
            {
                m.Action = d2.Action;
                inserted++;
            }
        }
        // parents before children: keep looping while progress is made
        var pending = all.Where(d => !existing.ContainsKey(d.XmlId)).ToList();
        while (pending.Count > 0)
        {
            var ready = pending.Where(d => d.Parent is null || existing.ContainsKey(d.Parent)).ToList();
            if (ready.Count == 0) break; // orphan parents (e.g. addon pointing to unknown menu) are skipped
            foreach (var d in ready)
            {
                var menu = new UiMenu
                {
                    XmlId = d.XmlId,
                    Name = d.Name,
                    ParentId = d.Parent is null ? null : existing[d.Parent],
                    Sequence = d.Sequence,
                    Action = d.Action,
                    ModuleId = d.Module,
                    Edition = d.Edition,
                    Permission = d.Permission,
                    DebugOnly = d.DebugOnly
                };
                db.UiMenus.Add(menu);
                existing[d.XmlId] = menu.Id;
                inserted++;
            }
            pending = pending.Except(ready).ToList();
        }
        if (inserted > 0) await db.SaveChangesAsync(ct);
        return inserted;
    }
}
