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
        ("stock.menu_product_variant_config_stock", "app:inventory"),
        ("sale.menu_sale_quotations", "sales:orders"),
        ("sale.menu_product_template_action", "app:inventory"),
        ("sale.menu_report_product_all", "sales:orders"),
        ("sale.menu_sale_general_settings", "settings:general"),
        ("purchase.menu_purchase_rfq", "app:purchase"),
        ("purchase.menu_procurement_partner_contact_form", "app:inventory"),
        ("purchase.menu_purchase_general_settings", "settings:general"),
        ("stock.menu_valuation", "inventory:products"),
        ("stock.menu_warehouse_config", "technical:model:stock.warehouse"),
        ("accountant.menu_balance_sheet", "accounting:balance-sheet"),
        ("mrp.menu_mrp_overview", "app:mrp")
    ];

    /// <summary>
    /// Menus moved / renamed / reordered when the tree was aligned with the reference structure:
    /// each value is applied only while the record still holds the previous default (user edits are kept).
    /// </summary>
    private static readonly (string XmlId, string? OldParent, string? OldName, int? OldSequence)[] Restructured =
    [
        ("sale.menu_sale_quotations", null, "Quotations & Orders", null),
        ("sale.res_partner_menu", null, null, 3),
        ("sale.menu_report_product_all", null, "Sales Analysis (Pivot)", null),
        ("purchase.menu_procurement_management_supplier_name", null, null, 3),
        ("stock.menu_receipts", "stock.menu_stock_warehouse_mgmt", null, null),
        ("stock.menu_delivery", "stock.menu_stock_warehouse_mgmt", null, null),
        ("stock.int_picking", "stock.menu_stock_warehouse_mgmt", null, null),
        ("stock.all_picking", "stock.menu_stock_warehouse_mgmt", null, null),
        ("stock.menu_valuation", null, "Stock", 1),
        ("stock.stock_move_line_menu", null, null, 2),
        ("stock.menu_warehouse_config", null, "Warehouses", null),
        ("stock.menu_product_category_config_stock", "stock.menu_stock_config_settings", "Product Categories", 2),
        ("account.menu_action_move_journal_line_form", "account.menu_finance_entries", null, null),
        ("account.menu_finance_configuration", null, null, 5),
        ("account.menu_action_account_form", "account.menu_finance_configuration", null, null),
        ("accountant.menu_dashboard", null, null, 1),
        ("accountant.menu_accounting_entries", null, null, 2),
        ("accountant.menu_journals", "accountant.menu_accounting_entries", null, null),
        ("accountant.menu_invoices", "accountant.menu_accounting_entries", null, null),
        ("accountant.menu_reporting", null, null, 3),
        ("accountant.menu_balance_sheet", "accountant.menu_reporting", null, null),
        ("accountant.menu_configuration", null, null, 4),
        ("accountant.menu_coa", "accountant.menu_configuration", null, null)
    ];
    // not implemented yet → placeholder page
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
        // ---- Sales ----
        new("sale.sale_menu_root", null, "Sales", 10, "app:sales", "sales", Permission: "sales.order.read"),
        new("sale.sale_order_menu", "sale.sale_menu_root", "Orders", 1, null, "sales"),
        new("sale.menu_sale_quotations", "sale.sale_order_menu", "Quotations", 1, "sales:quotations", "sales"),
        new("sale.menu_sale_order", "sale.sale_order_menu", "Orders", 2, "sales:orders", "sales"),
        new("sale.report_sales_team", "sale.sale_order_menu", "Sales Teams", 3, M + "crm.team", "sales"),
        new("sale.res_partner_menu", "sale.sale_order_menu", "Customers", 4, "app:crm", "sales"),
        new("sale.menu_sale_invoicing", "sale.sale_menu_root", "To Invoice", 2, null, "sales"),
        new("sale.menu_sale_order_invoice", "sale.menu_sale_invoicing", "Orders to Invoice", 1, "sales:to-invoice", "sales"),
        new("sale.menu_sale_order_upselling", "sale.menu_sale_invoicing", "Orders to Upsell", 2, "sales:upsell", "sales"),
        new("sale.product_menu_catalog", "sale.sale_menu_root", "Products", 3, null, "sales"),
        new("sale.menu_product_template_action", "sale.product_menu_catalog", "Products", 1, "inventory:products", "sales"),
        new("sale.menu_products", "sale.product_menu_catalog", "Product Variants", 2, M + "product.product", "sales"),
        new("sale.menu_product_pricelist_main", "sale.product_menu_catalog", "Pricelists", 3, M + "product.pricelist", "sales"),
        new("sale_loyalty.menu_discount_loyalty_type_config", "sale.product_menu_catalog", "Discount & Loyalty", 4, M + "loyalty.program?program_type=COUPONS,PROMOTION,PROMO_CODE,LOYALTY,BUY_X_GET_Y,NEXT_ORDER", "sales"),
        new("sale_loyalty.menu_gift_ewallet_type_config", "sale.product_menu_catalog", "Gift cards & eWallet", 5, M + "loyalty.program?program_type=GIFT_CARD,EWALLET", "sales"),
        new("sale.menu_sale_report", "sale.sale_menu_root", "Reporting", 4, null, "sales"),
        new("sale.menu_report_product_all", "sale.menu_sale_report", "Sales", 1, "sales:report", "sales"),
        new("sale.menu_reporting_salespeople", "sale.menu_sale_report", "Salespersons", 2, "sales:report-salesperson", "sales"),
        new("sale.menu_reporting_product", "sale.menu_sale_report", "Products", 3, "sales:report-product", "sales"),
        new("sale.menu_reporting_customer", "sale.menu_sale_report", "Customers", 4, "sales:report-customer", "sales"),
        new("sale.menu_sale_config", "sale.sale_menu_root", "Configuration", 5, null, "sales", Permission: "apps.manage"),
        new("sale.menu_sale_general_settings", "sale.menu_sale_config", "Settings", 1, "settings:sales", "sales", Permission: "apps.manage"),
        new("sale.sales_team_config", "sale.menu_sale_config", "Sales Teams", 2, M + "crm.team", "sales"),
        new("sale.menu_sales_config", "sale.menu_sale_config", "Sales Orders", 3, null, "sales"),
        new("sale_management.sale_order_template_menu", "sale.menu_sales_config", "Quotation Templates", 1, M + "sale.order.template", "sales"),
        new("sale_pdf_quote_builder.sale_menu_quotation_document_action", "sale.menu_sales_config", "Headers/Footers", 2, M + "quotation.document", "sales"),
        new("delivery.sale_menu_action_delivery_carrier_form", "sale.menu_sales_config", "Delivery Methods", 3, M + "delivery.carrier", "sales"),
        new("sale.menu_tag_config", "sale.menu_sales_config", "Tags", 4, M + "crm.tag", "sales"),
        new("sale.prod_config_main", "sale.menu_sale_config", "Products", 4, null, "sales"),
        new("sale.menu_product_attribute_action", "sale.prod_config_main", "Attributes", 1, M + "product.attribute", "sales"),
        new("sale.menu_product_combos", "sale.prod_config_main", "Combo Choices", 2, M + "product.combo", "sales"),
        new("sale.menu_product_categories", "sale.prod_config_main", "Categories", 3, M + "product.category", "sales"),
        new("sale.menu_product_tags", "sale.prod_config_main", "Product Tags", 4, M + "product.tag", "sales"),
        new("sale.menu_product_uom_form_action", "sale.prod_config_main", "Units & Packagings", 5, M + "uom.uom", "sales"),
        new("sale.payment_menu", "sale.menu_sale_config", "Online Payments", 5, null, "sales"),
        new("sale.payment_provider_menu", "sale.payment_menu", "Payment Providers", 1, M + "payment.provider", "sales"),
        new("sale.payment_method_menu", "sale.payment_menu", "Payment Methods", 2, M + "payment.method", "sales"),
        new("sale.sale_menu_config_activities", "sale.menu_sale_config", "Activities", 6, null, "sales"),
        new("sale.sale_menu_config_activity_type", "sale.sale_menu_config_activities", "Activity Types", 1, M + "mail.activity.type", "sales"),
        new("sale.sale_menu_config_activity_plan", "sale.sale_menu_config_activities", "Activity Plans", 2, M + "mail.activity.plan", "sales"),

        // ---- Purchase ----
        new("purchase.menu_purchase_root", null, "Purchase", 20, "app:purchase", "purchase", Permission: "purchase.order.read"),
        new("purchase.menu_procurement_management", "purchase.menu_purchase_root", "Orders", 1, null, "purchase"),
        new("purchase.menu_purchase_rfq", "purchase.menu_procurement_management", "Requests for Quotation", 1, "purchase:rfq", "purchase"),
        new("purchase.menu_purchase_form_action", "purchase.menu_procurement_management", "Purchase Orders", 2, "purchase:orders", "purchase"),
        new("purchase_requisition.menu_purchase_requisition_pro_mgt", "purchase.menu_procurement_management", "Purchase Agreements", 3, M + "purchase.requisition", "purchase"),
        new("purchase.menu_procurement_management_supplier_name", "purchase.menu_procurement_management", "Vendors", 4, "app:crm", "purchase"),
        new("purchase.menu_purchase_products", "purchase.menu_purchase_root", "Products", 2, null, "purchase"),
        new("purchase.menu_procurement_partner_contact_form", "purchase.menu_purchase_products", "Products", 1, "inventory:products", "purchase"),
        new("purchase.product_product_menu", "purchase.menu_purchase_products", "Product Variants", 2, M + "product.product", "purchase"),
        new("purchase.purchase_report_main", "purchase.menu_purchase_root", "Reporting", 3, null, "purchase"),
        new("purchase.purchase_report", "purchase.purchase_report_main", "Purchase", 1, "purchase:report", "purchase"),
        new("purchase.menu_purchase_config", "purchase.menu_purchase_root", "Configuration", 4, null, "purchase", Permission: "apps.manage"),
        new("purchase.menu_purchase_general_settings", "purchase.menu_purchase_config", "Settings", 1, "settings:purchase", "purchase", Permission: "apps.manage"),
        new("purchase.menu_product_pricelist_action2_purchase", "purchase.menu_purchase_config", "Vendor Pricelists", 2, M + "product.supplierinfo", "purchase"),
        new("purchase.menu_product_in_config_purchase", "purchase.menu_purchase_config", "Products", 3, null, "purchase"),
        new("purchase.menu_product_attribute_action", "purchase.menu_product_in_config_purchase", "Attributes", 1, M + "product.attribute", "purchase"),
        new("purchase.menu_product_category_config_purchase", "purchase.menu_product_in_config_purchase", "Categories", 2, M + "product.category", "purchase"),
        new("purchase.menu_purchase_uom_form_action", "purchase.menu_product_in_config_purchase", "Units & Packagings", 3, M + "uom.uom", "purchase"),

        // ---- Inventory ----
        new("stock.menu_stock_root", null, "Inventory", 30, "app:inventory", "inventory", Permission: "inventory.stock.read"),
        new("stock.stock_picking_type_menu", "stock.menu_stock_root", "Overview", 1, "inventory:overview", "inventory"),
        new("stock.menu_stock_warehouse_mgmt", "stock.menu_stock_root", "Operations", 2, null, "inventory"),
        new("stock.menu_stock_transfers", "stock.menu_stock_warehouse_mgmt", "Transfers", 1, null, "inventory"),
        new("stock.menu_receipts", "stock.menu_stock_transfers", "Receipts", 1, "inventory:in", "inventory"),
        new("stock.menu_delivery", "stock.menu_stock_transfers", "Deliveries", 2, "inventory:out", "inventory"),
        new("stock.int_picking", "stock.menu_stock_transfers", "Internal", 3, "inventory:internal", "inventory"),
        new("stock.all_picking", "stock.menu_stock_transfers", "All Transfers", 4, "inventory:all", "inventory"),
        new("mrp.mrp_operation_picking", "stock.menu_stock_transfers", "Manufacturings", 5, M + "mrp.production", "mrp", "PRIME"),
        new("stock_picking_batch.menu_stock_jobs", "stock.menu_stock_warehouse_mgmt", "Jobs", 2, null, "inventory"),
        new("stock_picking_batch.stock_picking_batch_menu", "stock_picking_batch.menu_stock_jobs", "Batch Transfers", 1, M + "stock.picking.batch?is_wave=false", "inventory"),
        new("stock_picking_batch.stock_picking_wave_menu", "stock_picking_batch.menu_stock_jobs", "Wave Transfers", 2, M + "stock.picking.batch?is_wave=true", "inventory"),
        new("stock.menu_stock_adjustments", "stock.menu_stock_warehouse_mgmt", "Adjustments", 3, null, "inventory"),
        new("stock.menu_action_inventory_tree", "stock.menu_stock_adjustments", "Physical Inventory", 1, "inventory:physical", "inventory"),
        new("stock.menu_stock_scrap", "stock.menu_stock_adjustments", "Scrap", 2, M + "stock.scrap", "inventory"),
        new("stock_landed_costs.menu_stock_landed_cost", "stock.menu_stock_adjustments", "Landed Costs", 3, M + "stock.landed.cost", "inventory"),
        new("stock.menu_stock_procurement", "stock.menu_stock_warehouse_mgmt", "Procurement", 4, null, "inventory"),
        new("stock.menu_reordering_rules_replenish", "stock.menu_stock_procurement", "Replenishment", 1, M + "stock.warehouse.orderpoint", "inventory"),
        new("mrp_mps.stock_mrp_mps_report_menu", "stock.menu_stock_procurement", "Master Production Schedule", 2, "mrp:mps", "mrp", "PRIME"),
        new("stock.menu_stock_inventory_control", "stock.menu_stock_root", "Products", 3, null, "inventory"),
        new("stock.menu_product_variant_config_stock", "stock.menu_stock_inventory_control", "Products", 1, "inventory:products", "inventory"),
        new("stock.product_product_menu", "stock.menu_stock_inventory_control", "Product Variants", 2, M + "product.product", "inventory"),
        new("stock.menu_action_production_lot_form", "stock.menu_stock_inventory_control", "Lots / Serial Numbers", 3, M + "stock.lot", "inventory"),
        new("stock.menu_package", "stock.menu_stock_inventory_control", "Packages", 4, M + "stock.package", "inventory"),
        new("stock.menu_warehouse_report", "stock.menu_stock_root", "Reporting", 4, null, "inventory"),
        new("stock.menu_product_stock", "stock.menu_warehouse_report", "Stock", 1, "inventory:products", "inventory"),
        new("stock.menu_valuation", "stock.menu_warehouse_report", "Locations", 2, "inventory:locations", "inventory"),
        new("stock.stock_move_line_menu", "stock.menu_warehouse_report", "Moves History", 3, "inventory:moves", "inventory"),
        new("stock.stock_move_menu", "stock.menu_warehouse_report", "Moves Analysis", 4, "inventory:moves-analysis", "inventory"),
        new("stock.menu_stock_config_settings", "stock.menu_stock_root", "Configuration", 5, null, "inventory", Permission: "apps.manage"),
        new("stock.menu_stock_general_settings", "stock.menu_stock_config_settings", "Settings", 0, "settings:inventory", "inventory", Permission: "apps.manage"),
        new("stock.menu_warehouse_config", "stock.menu_stock_config_settings", "Warehouse Management", 1, null, "inventory", Permission: "apps.manage"),
        new("stock.menu_action_warehouse_form", "stock.menu_warehouse_config", "Warehouses", 1, M + "stock.warehouse", "inventory"),
        new("stock.menu_pickingtype", "stock.menu_warehouse_config", "Operations Types", 2, M + "stock.picking.type", "inventory"),
        new("stock.menu_action_location_form", "stock.menu_warehouse_config", "Locations", 3, M + "stock.location", "inventory"),
        new("stock.menu_routes_config", "stock.menu_warehouse_config", "Routes", 4, M + "stock.route", "inventory"),
        new("stock.menu_action_rules_form", "stock.menu_warehouse_config", "Rules", 5, M + "stock.rule", "inventory"),
        new("stock.menu_storage_categoty_config", "stock.menu_warehouse_config", "Storage Categories", 6, M + "stock.storage.category", "inventory"),
        new("stock.menu_putaway", "stock.menu_warehouse_config", "Putaway Rules", 7, M + "stock.putaway.rule", "inventory"),
        new("stock.menu_product_in_config_stock", "stock.menu_stock_config_settings", "Products", 2, null, "inventory"),
        new("stock.menu_product_category_config_stock", "stock.menu_product_in_config_stock", "Categories", 1, M + "product.category", "inventory", Permission: "apps.manage"),
        new("stock.menu_attribute_action", "stock.menu_product_in_config_stock", "Attributes", 2, M + "product.attribute", "inventory"),
        new("stock.menu_stock_uom_form_action", "stock.menu_product_in_config_stock", "Units & Packagings", 3, M + "uom.uom", "inventory"),
        // folder id differs from the reference (stock.menu_delivery is SAKA's Deliveries action)
        new("stock.menu_delivery_config", "stock.menu_stock_config_settings", "Delivery", 3, null, "inventory"),
        new("stock_delivery.menu_action_delivery_carrier_form", "stock.menu_delivery_config", "Delivery Methods", 1, M + "delivery.carrier", "inventory"),
        new("stock.menu_packaging_types", "stock.menu_delivery_config", "Package Types", 2, M + "stock.package.type", "inventory"),

        // ---- Invoicing ----
        new("account.menu_finance", null, "Invoicing", 40, "app:invoicing", "invoicing", Permission: "invoicing.invoice.read"),
        new("account.menu_board_journal_1", "account.menu_finance", "Dashboard", 0, "invoicing:dashboard", "invoicing"),
        new("account.menu_finance_receivables", "account.menu_finance", "Customers", 1, null, "invoicing"),
        new("account.menu_action_move_out_invoice_type", "account.menu_finance_receivables", "Invoices", 1, "invoicing:customer", "invoicing"),
        new("account.menu_action_move_out_refund_type", "account.menu_finance_receivables", "Credit Notes", 2, "invoicing:customer_refund", "invoicing"),
        new("account.menu_action_account_payments_receivable", "account.menu_finance_receivables", "Payments", 3, "invoicing:payments_in", "invoicing"),
        new("account.product_product_menu_sellable", "account.menu_finance_receivables", "Products", 4, "inventory:products", "invoicing"),
        new("account.menu_account_customer", "account.menu_finance_receivables", "Customers", 5, "app:crm", "invoicing"),
        new("account.menu_finance_payables", "account.menu_finance", "Vendors", 2, null, "invoicing"),
        new("account.menu_action_move_in_invoice_type", "account.menu_finance_payables", "Bills", 1, "invoicing:vendor", "invoicing"),
        new("account.menu_action_move_in_refund_type", "account.menu_finance_payables", "Refunds", 2, "invoicing:vendor_refund", "invoicing"),
        new("account.menu_action_account_payments_payable", "account.menu_finance_payables", "Payments", 3, "invoicing:payments_out", "invoicing"),
        new("account.product_product_menu_purchasable", "account.menu_finance_payables", "Products", 4, "inventory:products", "invoicing"),
        new("account.menu_account_supplier", "account.menu_finance_payables", "Vendors", 5, "app:crm", "invoicing"),
        new("account.menu_finance_entries", "account.menu_finance", "Accounting", 3, null, "invoicing"),
        new("account.account_transactions_menu", "account.menu_finance_entries", "Transactions", 1, null, "invoicing"),
        new("account.menu_action_move_journal_line_form", "account.account_transactions_menu", "Journal Entries", 1, "invoicing:journals", "invoicing"),
        new("account.account_audit_menu", "account.menu_finance", "Review", 4, null, "invoicing"),
        new("account.account_audit_control_menu", "account.account_audit_menu", "Control", 1, null, "invoicing"),
        new("account.menu_action_account_moves_all", "account.account_audit_control_menu", "Journal Items", 1, "invoicing:journal_items", "invoicing"),
        new("account.account_logs_menu", "account.account_audit_menu", "Logs", 2, null, "invoicing"),
        new("account.account_audit_trail_menu", "account.account_logs_menu", "Audit Trail", 1, M + "saka.audit.log", "invoicing", Permission: "audit.read"),
        new("account.menu_finance_reports", "account.menu_finance", "Reporting", 5, null, "invoicing"),
        new("account.account_reports_management_menu", "account.menu_finance_reports", "Management", 1, null, "invoicing"),
        new("account.menu_action_account_invoice_report_all", "account.account_reports_management_menu", "Invoice Analysis", 1, "invoicing:analysis", "invoicing"),
        new("account.menu_finance_configuration", "account.menu_finance", "Configuration", 6, null, "invoicing"),
        new("account.menu_account_config", "account.menu_finance_configuration", "Settings", 0, "settings:invoicing", "invoicing", Permission: "apps.manage"),
        new("account.account_account_menu", "account.menu_finance_configuration", "Accounting", 1, null, "invoicing"),
        new("account.menu_action_account_form", "account.account_account_menu", "Chart of Accounts", 1, "invoicing:coa", "invoicing"),
        new("account.menu_action_tax_form", "account.account_account_menu", "Taxes", 2, M + "account.tax", "invoicing"),
        new("account.menu_action_account_journal_form", "account.account_account_menu", "Journals", 3, M + "account.journal", "invoicing"),
        new("account.menu_action_currency_form", "account.account_account_menu", "Currencies", 4, M + "res.currency", "invoicing"),
        new("account.menu_action_account_fiscal_position_form", "account.account_account_menu", "Fiscal Positions", 5, M + "account.fiscal.position", "invoicing"),
        new("account.menu_action_account_journal_group_list", "account.account_account_menu", "Multi-Ledger", 6, M + "account.journal.group", "invoicing"),
        new("account.menu_action_tax_group", "account.account_account_menu", "Tax Groups", 7, M + "account.tax.group", "invoicing", DebugOnly: true),
        new("account.menu_action_rounding_form_view", "account.account_account_menu", "Cash Roundings", 8, M + "account.cash.rounding", "invoicing"),
        new("account.account_invoicing_menu", "account.menu_finance_configuration", "Invoicing", 2, null, "invoicing"),
        new("account.menu_action_payment_term_form", "account.account_invoicing_menu", "Payment Terms", 1, M + "account.payment.term", "invoicing"),
        new("account.menu_action_incoterm_open", "account.account_invoicing_menu", "Incoterms", 2, M + "account.incoterms", "invoicing", DebugOnly: true),
        new("account.menu_product_product_categories", "account.account_invoicing_menu", "Product Categories", 3, M + "product.category", "invoicing"),
        new("account.root_payment_menu", "account.menu_finance_configuration", "Online Payments", 3, null, "invoicing"),
        new("account_payment.payment_provider_menu", "account.root_payment_menu", "Payment Providers", 1, M + "payment.provider", "invoicing"),
        new("account_payment.payment_method_menu", "account.root_payment_menu", "Payment Methods", 2, M + "payment.method", "invoicing"),
        new("account.menu_analytic_accounting", "account.menu_finance_configuration", "Analytic Accounting", 4, null, "invoicing"),
        new("account.menu_analytic__distribution_model", "account.menu_analytic_accounting", "Analytic Distribution Models", 1, M + "account.analytic.distribution.model", "invoicing"),
        new("account.account_analytic_def_account", "account.menu_analytic_accounting", "Analytic Accounts", 2, M + "account.analytic.account", "invoicing"),
        new("account.account_analytic_plan_menu", "account.menu_analytic_accounting", "Analytic Plans", 3, M + "account.analytic.plan", "invoicing"),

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
        // ---- Accounting (Prime): full accounting on top of Invoicing; same structure as the reference Enterprise app ----
        new("accountant.menu_accounting", null, "Accounting", 41, "app:accounting", "accounting", "PRIME", "accounting.journal.read"),
        new("accountant.menu_dashboard", "accountant.menu_accounting", "Dashboard", 0, "accounting:dashboard", "accounting", "PRIME"),
        new("accountant.menu_finance_receivables", "accountant.menu_accounting", "Customers", 1, null, "accounting", "PRIME"),
        new("accountant.menu_action_move_out_invoice_type", "accountant.menu_finance_receivables", "Invoices", 1, "accounting:inv/customer", "accounting", "PRIME"),
        new("accountant.menu_action_move_out_refund_type", "accountant.menu_finance_receivables", "Credit Notes", 2, "accounting:inv/customer_refund", "accounting", "PRIME"),
        new("accountant.menu_action_account_payments_receivable", "accountant.menu_finance_receivables", "Payments", 3, "accounting:inv/payments_in", "accounting", "PRIME"),
        new("accountant.product_product_menu_sellable", "accountant.menu_finance_receivables", "Products", 4, "inventory:products", "accounting", "PRIME"),
        new("accountant.menu_account_customer", "accountant.menu_finance_receivables", "Customers", 5, "app:crm", "accounting", "PRIME"),
        new("accountant.menu_finance_payables", "accountant.menu_accounting", "Vendors", 2, null, "accounting", "PRIME"),
        new("accountant.menu_action_move_in_invoice_type", "accountant.menu_finance_payables", "Bills", 1, "accounting:inv/vendor", "accounting", "PRIME"),
        new("accountant.menu_action_move_in_refund_type", "accountant.menu_finance_payables", "Refunds", 2, "accounting:inv/vendor_refund", "accounting", "PRIME"),
        new("accountant.menu_action_account_payments_payable", "accountant.menu_finance_payables", "Payments", 3, "accounting:inv/payments_out", "accounting", "PRIME"),
        new("accountant.product_product_menu_purchasable", "accountant.menu_finance_payables", "Products", 4, "inventory:products", "accounting", "PRIME"),
        new("accountant.menu_account_supplier", "accountant.menu_finance_payables", "Vendors", 5, "app:crm", "accounting", "PRIME"),
        new("accountant.menu_accounting_entries", "accountant.menu_accounting", "Accounting", 3, null, "accounting", "PRIME"),
        new("accountant.account_transactions_menu", "accountant.menu_accounting_entries", "Transactions", 1, null, "accounting", "PRIME"),
        new("accountant.menu_journals", "accountant.account_transactions_menu", "Journal Entries", 1, "accounting:journals", "accounting", "PRIME"),
        new("account_budget.menu_act_budget_analytic_view", "accountant.account_transactions_menu", "Analytic Budget", 3, M + "account.budget?budget_type=ANALYTIC", "accounting", "PRIME"),
        new("accountant.account_assets_liabilities_menu", "accountant.menu_accounting_entries", "Assets & Liabilities", 2, null, "accounting", "PRIME"),
        new("account_asset.menu_action_account_asset_form", "accountant.account_assets_liabilities_menu", "Assets", 1, M + "account.asset?state=DRAFT,OPEN,CLOSE", "accounting", "PRIME"),
        new("accountant.account_closing_menu", "accountant.menu_accounting_entries", "Closing", 3, null, "accounting", "PRIME"),
        new("account_accountant.menu_account_reconcile", "accountant.account_closing_menu", "Reconcile", 1, "accounting:report/reconcile", "accounting", "PRIME"),
        new("account_reports.menu_action_account_return", "accountant.account_closing_menu", "Tax Returns", 2, "accounting:report/tax-returns", "accounting", "PRIME"),
        new("account_accountant.menu_action_change_lock_date", "accountant.account_closing_menu", "Lock Dates", 3, "accounting:lock-dates", "accounting", "PRIME"),
        new("accountant.account_audit_menu", "accountant.menu_accounting", "Review", 4, null, "accounting", "PRIME"),
        new("accountant.account_audit_control_menu", "accountant.account_audit_menu", "Control", 1, null, "accounting", "PRIME"),
        new("accountant.menu_action_account_moves_all", "accountant.account_audit_control_menu", "Journal Items", 1, "accounting:journal-items", "accounting", "PRIME"),
        new("account_reports.menu_action_account_report_ja", "accountant.account_audit_control_menu", "Journal Audit", 2, "accounting:report/journal-audit", "accounting", "PRIME"),
        new("accountant.menu_invoices", "accountant.account_audit_control_menu", "Invoices & Bills", 3, "accounting:invoices", "accounting", "PRIME"),
        new("account_reports.account_audit_inventory_entries_menu", "accountant.account_audit_menu", "Inventory", 2, null, "accounting", "PRIME"),
        new("stock_accountant.menu_action_stock_account_report_stock_valuation", "account_reports.account_audit_inventory_entries_menu", "Inventory Valuation", 1, "accounting:report/inventory-valuation", "accounting", "PRIME"),
        new("account_asset.menu_action_account_report_assets", "account_reports.account_audit_inventory_entries_menu", "Depreciation Schedule", 2, "accounting:report/depreciation-schedule", "accounting", "PRIME"),
        new("accountant.account_logs_menu", "accountant.account_audit_menu", "Logs", 4, null, "accounting", "PRIME"),
        new("accountant.account_audit_trail_menu", "accountant.account_logs_menu", "Audit Trail", 1, M + "saka.audit.log", "accounting", "PRIME", "audit.read"),
        new("accountant.menu_reporting", "accountant.menu_accounting", "Reporting", 5, null, "accounting", "PRIME"),
        new("accountant.account_reports_legal_statements_menu", "accountant.menu_reporting", "Statement Reports", 1, null, "accounting", "PRIME"),
        new("accountant.menu_balance_sheet", "accountant.account_reports_legal_statements_menu", "Balance Sheet", 1, "accounting:report/balance-sheet", "accounting", "PRIME"),
        new("account_reports.menu_action_account_report_profit_and_loss", "accountant.account_reports_legal_statements_menu", "Profit and Loss", 2, "accounting:report/profit-loss", "accounting", "PRIME"),
        new("account_reports.menu_action_account_report_cash_flow", "accountant.account_reports_legal_statements_menu", "Cash Flow Statement", 3, "accounting:report/cash-flow", "accounting", "PRIME"),
        new("account_reports.account_reports_audit_menu", "accountant.menu_reporting", "Ledgers", 2, null, "accounting", "PRIME"),
        new("account_reports.menu_action_account_report_coa", "account_reports.account_reports_audit_menu", "Trial Balance", 1, "accounting:report/trial-balance", "accounting", "PRIME"),
        new("account_reports.menu_action_account_report_general_ledger", "account_reports.account_reports_audit_menu", "General Ledger", 2, "accounting:report/general-ledger", "accounting", "PRIME"),
        new("accountant.account_reports_partners_reports_menu", "accountant.menu_reporting", "Partner Reports", 3, null, "accounting", "PRIME"),
        new("account_reports.menu_action_account_report_partner_ledger", "accountant.account_reports_partners_reports_menu", "Partner Ledger", 1, "accounting:report/partner-ledger", "accounting", "PRIME"),
        new("account_reports.menu_action_account_report_aged_receivable", "accountant.account_reports_partners_reports_menu", "Aged Receivable", 2, "accounting:report/aged-receivable", "accounting", "PRIME"),
        new("account_reports.menu_action_account_report_aged_payable", "accountant.account_reports_partners_reports_menu", "Aged Payable", 3, "accounting:report/aged-payable", "accounting", "PRIME"),
        new("accountant.account_reports_taxes_and_fiscal_menu", "accountant.menu_reporting", "Taxes & Fiscal", 4, null, "accounting", "PRIME"),
        new("account_reports.menu_action_account_report_gt", "accountant.account_reports_taxes_and_fiscal_menu", "Tax Report", 1, "accounting:report/tax-report", "accounting", "PRIME"),
        new("accountant.account_reports_management_menu", "accountant.menu_reporting", "Management", 5, null, "accounting", "PRIME"),
        new("accountant.menu_action_account_invoice_report_all", "accountant.account_reports_management_menu", "Invoice Analysis", 1, "accounting:inv/analysis", "accounting", "PRIME"),
        new("account_reports.menu_action_account_report_exec_summary", "accountant.account_reports_management_menu", "Executive Summary", 2, "accounting:report/executive-summary", "accounting", "PRIME"),
        new("account_budget.budget_report_menu", "accountant.account_reports_management_menu", "Budget Report", 3, "accounting:report/budget-report", "accounting", "PRIME"),
        new("accountant.menu_configuration", "accountant.menu_accounting", "Configuration", 6, null, "accounting", "PRIME", "apps.manage"),
        new("accountant.menu_account_config", "accountant.menu_configuration", "Settings", 0, "settings:invoicing", "accounting", "PRIME", "apps.manage"),
        new("accountant.account_account_menu", "accountant.menu_configuration", "Accounting", 1, null, "accounting", "PRIME"),
        new("accountant.menu_coa", "accountant.account_account_menu", "Chart of Accounts", 1, "accounting:coa", "accounting", "PRIME"),
        new("accountant.menu_action_tax_form", "accountant.account_account_menu", "Taxes", 2, M + "account.tax", "accounting", "PRIME"),
        new("accountant.menu_action_account_journal_form", "accountant.account_account_menu", "Journals", 3, M + "account.journal", "accounting", "PRIME"),
        new("accountant.menu_action_currency_form", "accountant.account_account_menu", "Currencies", 4, M + "res.currency", "accounting", "PRIME"),
        new("accountant.menu_action_account_fiscal_position_form", "accountant.account_account_menu", "Fiscal Positions", 5, M + "account.fiscal.position", "accounting", "PRIME"),
        new("accountant.menu_action_account_journal_group_list", "accountant.account_account_menu", "Multi-Ledger", 6, M + "account.journal.group", "accounting", "PRIME"),
        new("accountant.menu_action_tax_group", "accountant.account_account_menu", "Tax Groups", 7, M + "account.tax.group", "accounting", "PRIME", DebugOnly: true),
        new("account_reports.menu_view_tax_units", "accountant.account_account_menu", "Tax Units", 8, M + "account.tax.unit", "accounting", "PRIME"),
        new("accountant.menu_action_rounding_form_view", "accountant.account_account_menu", "Cash Roundings", 9, M + "account.cash.rounding", "accounting", "PRIME"),
        new("account_accountant.account_tag_menu", "accountant.account_account_menu", "Account Tags", 10, M + "account.account.tag", "accounting", "PRIME"),
        new("account_accountant.menu_account_group", "accountant.account_account_menu", "Account Groups", 11, M + "account.group", "accounting", "PRIME"),
        new("account_accountant.menu_account_fiscal_year", "accountant.account_account_menu", "Fiscal Years", 12, M + "account.fiscal.year", "accounting", "PRIME"),
        new("account_reports.menu_action_account_report_tree", "accountant.account_account_menu", "Accounting Reports", 13, M + "account.report", "accounting", "PRIME"),
        new("account_reports.menu_action_account_report_horizontal_groups", "accountant.account_account_menu", "Horizontal Groups", 14, M + "account.report.horizontal.group", "accounting", "PRIME"),
        new("account_reports.menu_action_return_check_templates", "accountant.account_account_menu", "Checks", 15, M + "account.return.check.template", "accounting", "PRIME"),
        new("account_fiscal_categories.menu_action_account_fiscal_category_list", "accountant.account_account_menu", "Fiscal Categories", 16, M + "account.fiscal.category", "accounting", "PRIME"),
        new("account_asset.menu_action_account_asset_model_form", "accountant.account_account_menu", "Asset Models", 17, M + "account.asset?state=MODEL", "accounting", "PRIME"),
        new("account_reports.menu_action_return_types", "accountant.account_account_menu", "Return Types", 18, M + "account.return.type", "accounting", "PRIME"),
        new("account_reports.menu_action_account_report_budget_tree", "accountant.account_account_menu", "Financial Budgets", 19, M + "account.budget?budget_type=FINANCIAL", "accounting", "PRIME"),
        new("account_online_synchronization.menu_action_online_link_account", "accountant.account_account_menu", "Online Synchronization", 20, M + "account.online.link", "accounting", "PRIME"),
        new("accountant.account_invoicing_menu", "accountant.menu_configuration", "Invoicing", 2, null, "accounting", "PRIME"),
        new("accountant.menu_action_payment_term_form", "accountant.account_invoicing_menu", "Payment Terms", 1, M + "account.payment.term", "accounting", "PRIME"),
        new("account_followup.account_followup_menu", "accountant.account_invoicing_menu", "Follow-up Levels", 2, M + "account_followup.followup.line", "accounting", "PRIME"),
        new("accountant.menu_action_incoterm_open", "accountant.account_invoicing_menu", "Incoterms", 3, M + "account.incoterms", "accounting", "PRIME", DebugOnly: true),
        new("accountant.menu_product_product_categories", "accountant.account_invoicing_menu", "Product Categories", 4, M + "product.category", "accounting", "PRIME"),
        new("accountant.root_payment_menu", "accountant.menu_configuration", "Online Payments", 3, null, "accounting", "PRIME"),
        new("accountant.payment_provider_menu", "accountant.root_payment_menu", "Payment Providers", 1, M + "payment.provider", "accounting", "PRIME"),
        new("accountant.payment_method_menu", "accountant.root_payment_menu", "Payment Methods", 2, M + "payment.method", "accounting", "PRIME"),
        new("accountant.menu_analytic_accounting", "accountant.menu_configuration", "Analytic Accounting", 4, null, "accounting", "PRIME"),
        new("accountant.menu_analytic__distribution_model", "accountant.menu_analytic_accounting", "Analytic Distribution Models", 1, M + "account.analytic.distribution.model", "accounting", "PRIME"),
        new("accountant.account_analytic_def_account", "accountant.menu_analytic_accounting", "Analytic Accounts", 2, M + "account.analytic.account", "accounting", "PRIME"),
        new("accountant.account_analytic_plan_menu", "accountant.menu_analytic_accounting", "Analytic Plans", 3, M + "account.analytic.plan", "accounting", "PRIME"),

        // ---- Manufacturing (Prime) ----
        new("mrp.menu_mrp_root", null, "Manufacturing", 35, "app:mrp", "mrp", "PRIME"),
        new("mrp.menu_mrp_overview", "mrp.menu_mrp_root", "Overview", 1, "mrp:overview", "mrp", "PRIME"),
        new("mrp.menu_mrp_manufacturing", "mrp.menu_mrp_root", "Operations", 2, null, "mrp", "PRIME"),
        new("mrp.menu_mrp_production_action", "mrp.menu_mrp_manufacturing", "Manufacturing Orders", 1, M + "mrp.production", "mrp", "PRIME"),
        new("mrp.menu_mrp_workorder_todo", "mrp.menu_mrp_manufacturing", "Work Orders", 2, M + "mrp.workorder", "mrp", "PRIME"),
        new("mrp.menu_mrp_unbuild", "mrp.menu_mrp_manufacturing", "Unbuild Orders", 3, M + "mrp.unbuild", "mrp", "PRIME"),
        new("mrp.menu_mrp_scrap", "mrp.menu_mrp_manufacturing", "Scrap", 4, M + "stock.scrap", "mrp", "PRIME"),
        new("mrp.mrp_planning_menu_root", "mrp.menu_mrp_root", "Planning", 3, null, "mrp", "PRIME"),
        new("mrp_workorder.mrp_workorder_menu_planning", "mrp.mrp_planning_menu_root", "Work Orders", 1, null, "mrp", "PRIME"),
        new("mrp_workorder.menu_mrp_workorder_production", "mrp_workorder.mrp_workorder_menu_planning", "Planning by Production", 1, "mrp:planning/production", "mrp", "PRIME"),
        new("mrp_workorder.menu_mrp_workorder_workcenter", "mrp_workorder.mrp_workorder_menu_planning", "Planning by Workcenter", 2, "mrp:planning/workcenter", "mrp", "PRIME"),
        new("mrp_mps.mrp_mps_menu_planning", "mrp.mrp_planning_menu_root", "MPS", 2, null, "mrp", "PRIME"),
        new("mrp_mps.mrp_mps_report_menu", "mrp_mps.mrp_mps_menu_planning", "Master Production Schedule", 1, "mrp:mps", "mrp", "PRIME"),
        new("mrp.menu_mrp_bom", "mrp.menu_mrp_root", "Products", 4, null, "mrp", "PRIME"),
        new("mrp.menu_mrp_product_form", "mrp.menu_mrp_bom", "Products", 1, "inventory:products", "mrp", "PRIME"),
        new("mrp.product_variant_mrp", "mrp.menu_mrp_bom", "Product Variants", 2, M + "product.product", "mrp", "PRIME", DebugOnly: true),
        new("mrp.menu_mrp_bom_form_action", "mrp.menu_mrp_bom", "Bills of Materials", 3, M + "mrp.bom", "mrp", "PRIME"),
        new("mrp.menu_mrp_traceability", "mrp.menu_mrp_bom", "Lots/Serial Numbers", 4, M + "stock.lot", "mrp", "PRIME"),
        new("mrp.menu_mrp_reporting", "mrp.menu_mrp_root", "Reporting", 5, null, "mrp", "PRIME"),
        new("mrp.menu_mrp_production_report", "mrp.menu_mrp_reporting", "Manufacturing Orders", 1, M + "mrp.production?state=DONE", "mrp", "PRIME"),
        new("mrp.menu_mrp_work_order_report", "mrp.menu_mrp_reporting", "Work Orders", 2, M + "mrp.workorder?state=DONE", "mrp", "PRIME"),
        new("mrp.menu_mrp_workcenter_productivity_report", "mrp.menu_mrp_reporting", "Overall Equipment Effectiveness", 3, "mrp:oee", "mrp", "PRIME"),
        new("mrp.menu_mrp_configuration", "mrp.menu_mrp_root", "Configuration", 6, null, "mrp", "PRIME"),
        new("mrp.menu_mrp_config", "mrp.menu_mrp_configuration", "Settings", 1, "mrp:settings", "mrp", "PRIME", Permission: "apps.manage"),
        new("mrp.menu_view_resource_search_mrp", "mrp.menu_mrp_configuration", "Work Centers", 2, M + "mrp.workcenter", "mrp", "PRIME"),
        new("mrp.menu_mrp_routing_action", "mrp.menu_mrp_configuration", "Operations", 3, M + "mrp.routing.workcenter", "mrp", "PRIME"),
        new("mrp.menu_mrp_workcenter_productivity_loss", "mrp.menu_mrp_configuration", "Productivity Losses", 4, M + "mrp.workcenter.productivity.loss", "mrp", "PRIME"),
        new("mrp.menu_mrp_workcenter_productivity", "mrp.menu_mrp_configuration", "Time Tracking", 5, M + "mrp.workcenter.productivity", "mrp", "PRIME", DebugOnly: true),
        new("mrp_workorder.menu_mrp_workorder_root", null, "Shop Floor", 36, "app:shop-floor", "mrp", "PRIME"),
        new("mrp_workorder.menu_shop_floor", "mrp_workorder.menu_mrp_workorder_root", "Shop Floor", 1, "app:shop-floor", "mrp", "PRIME"),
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
        // parents before children: keep looping while progress is made (restructure runs after, so new folders exist)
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

        // tree restructure (parent / name / sequence), only where the old default is still in place
        var restructured = 0;
        foreach (var (xmlId, oldParent, oldName, oldSeq) in Restructured)
        {
            if (!byXml.TryGetValue(xmlId, out var d)) continue;
            var m = await db.UiMenus.FirstOrDefaultAsync(x => x.XmlId == xmlId, ct);
            if (m is null) continue;
            if (oldParent is not null && d.Parent is not null && existing.TryGetValue(oldParent, out var oldPid) && m.ParentId == oldPid
                && existing.TryGetValue(d.Parent, out var newPid) && newPid != oldPid)
            {
                m.ParentId = newPid;
                restructured++;
            }
            if (oldName is not null && m.Name == oldName && d.Name != oldName)
            {
                m.Name = d.Name;
                restructured++;
            }
            if (oldSeq is not null && m.Sequence == oldSeq && d.Sequence != oldSeq)
            {
                m.Sequence = d.Sequence;
                restructured++;
            }
        }
        if (restructured > 0) await db.SaveChangesAsync(ct);
        return inserted + restructured;
    }
}
