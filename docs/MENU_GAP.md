# Menu Gap Report — SAKA ERP vs referensi v19 CE

Dihasilkan dari instance referensi v19 Community (Docker/podman, database bersih tanpa demo data) dengan modul bisnis standar terpasang (Sales, Purchase, Inventory, Invoicing, Contacts, CRM, Manufacturing, Project, Employees, Time Off, Recruitment, Attendances, Timesheets, Expenses, Point of Sale, Repairs, Maintenance, Fleet, Website/eCommerce, Email Marketing, Surveys, Calendar, plus purchase_requisition, stock_landed_costs, stock_dropshipping, stock_picking_batch, sale_loyalty). Seluruh `ir.ui.menu` aktif diekspor (path, xml id, tipe action, model/tag, grup) lalu dicocokkan dengan `MenuCatalog.Defaults` (backend/src/Saka.Core.Infrastructure/Persistence/MenuCatalog.cs) dan layar yang dibuka tiap action di `frontend/src`.

**Status:** ✅ exists = menu ada di posisi setara dan membuka layar yang berfungsi · 🟡 partial = menu ada dan layarnya berfungsi, tetapi fiturnya lebih sempit dari referensi (lihat catatan) · ❌ missing = belum ada di SAKA.

**Catatan grup:** kolom "Grup" adalah grup keamanan referensi yang membuat menu tampil; `base.group_no_one` = hanya mode debug, `*.group_*` lainnya = muncul setelah fitur diaktifkan di Settings.

Bagian pertama membandingkan edisi **Community (CE)**; bagian **Enterprise (EE) → SAKA Prime** di akhir dokumen memetakan app/menu Enterprise, yang di SAKA menjadi modul Prime.

## Ringkasan (CE)

| App | Menu referensi | ✅ | 🟡 | ❌ |
|---|---:|---:|---:|---:|
| Sales **(inti)** | 42 | 20 | 20 | 2 |
| Purchase **(inti)** | 18 | 13 | 5 | 0 |
| Inventory **(inti)** | 49 | 24 | 20 | 5 |
| Invoicing **(inti)** | 58 | 30 | 17 | 11 |
| Apps | 9 | 3 | 0 | 6 |
| Attendances | 13 | 0 | 0 | 13 |
| CRM | 29 | 0 | 0 | 29 |
| Calendar | 5 | 0 | 0 | 5 |
| Contacts | 12 | 6 | 0 | 6 |
| Dashboards | 4 | 2 | 0 | 2 |
| Discuss | 10 | 0 | 0 | 10 |
| Email Marketing | 17 | 0 | 0 | 17 |
| Employees | 31 | 0 | 0 | 31 |
| Expenses | 10 | 0 | 0 | 10 |
| Fleet | 21 | 0 | 0 | 21 |
| Link Tracker | 6 | 0 | 0 | 6 |
| Maintenance | 17 | 0 | 0 | 17 |
| Manufacturing | 20 | 19 | 0 | 1 |
| Point of Sale | 31 | 0 | 0 | 31 |
| Project | 19 | 0 | 0 | 19 |
| Recruitment | 28 | 0 | 0 | 28 |
| Repairs | 8 | 0 | 0 | 8 |
| Settings | 116 | 31 | 6 | 79 |
| Surveys | 7 | 0 | 0 | 7 |
| Tests | 1 | 0 | 0 | 1 |
| Time Off | 19 | 0 | 0 | 19 |
| Timesheets | 13 | 0 | 0 | 13 |
| To-do | 1 | 0 | 0 | 1 |
| Website | 52 | 0 | 0 | 52 |

Empat app inti (Sales, Purchase, Inventory, Invoicing) sudah diselaraskan strukturnya; menu yang masih ❌ di app inti adalah yang membutuhkan modul yang belum ada (Expenses, dropship, payment online) atau menu debug-only — dicantumkan alasannya. Manufacturing kini app Prime penuh (lihat bagian EE). App lain (CRM, Project, HR, POS, dst.) baru dipetakan; implementasinya tahap berikutnya.

### Catatan implementasi SAKA

- Menu baru memakai action yang sudah ada (`sales:*`, `purchase:*`, `inventory:*`, `invoicing:*`, `settings:<app>`) atau list/form ORM generik `technical:model:<model>`; action generik kini mendukung domain + default, mis. `technical:model:loyalty.program?program_type=GIFT_CARD,EWALLET`.
- 42 model master data baru (`ConfigEntities.cs`): crm.team, crm.tag, product.pricelist, loyalty.program, sale.order.template, quotation.document, delivery.carrier, mail.activity.type/plan, product.attribute/combo/tag, uom.uom, payment.provider/method, purchase.requisition, product.supplierinfo, stock.picking.type/location/route/rule/storage.category/putaway.rule/package.type/package/lot/picking.batch/scrap/landed.cost/warehouse.orderpoint, res.currency, account.tax(.group)/journal(.group)/fiscal.position/cash.rounding/payment.term/incoterms/analytic.plan/account/distribution.model. Default data (UoM, PPN, jurnal, termin, Incoterms, lokasi & operation type per gudang, dll.) dibuat saat sinkron menu bila tabel masih kosong.
- Layar baru: Quotations / Orders / Orders to Upsell (filter bawaan), Sales Analysis (Sales/Salespersons/Products/Customers, graph & pivot), Purchase Orders + Purchase Analysis, Physical Inventory, Locations, Moves Analysis, Invoicing Dashboard, Journal Items, Invoice Analysis. Settings tiap app kini membuka tab Settings app tersebut.
- DB lama ikut diperbarui oleh `MenuCatalog.SyncAsync`: action, parent, nama dan urutan yang berubah hanya diganti selama masih bernilai default lama (editan user dipertahankan).
- Perbedaan xml id yang disengaja: folder Inventory › Configuration › Delivery memakai `stock.menu_delivery_config` karena `stock.menu_delivery` sudah dipakai SAKA untuk menu Deliveries; Receipts/Deliveries memakai `stock.menu_receipts`/`stock.menu_delivery` (referensi: `stock.in_picking`/`stock.out_picking`).

## Sales

| Menu referensi | xml id | Action referensi | Grup | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Sales | `sale.sale_menu_root` | folder |  | Sales → `app:sales` | ✅ exists |  |
| Sales / Orders | `sale.sale_order_menu` | folder |  | Sales / Orders → `folder` | ✅ exists |  |
| Sales / Orders / Quotations | `sale.menu_sale_quotations` | act_window: sale.order | sales_team.group_sale_salesman | Sales / Orders / Quotations → `sales:quotations` | ✅ exists |  |
| Sales / Orders / Orders | `sale.menu_sale_order` | act_window: sale.order | sales_team.group_sale_salesman | Sales / Orders / Orders → `sales:orders` | ✅ exists |  |
| Sales / Orders / Sales Teams | `sale.report_sales_team` | act_window: crm.team | sales_team.group_sale_manager | Sales / Orders / Sales Teams → `technical:model:crm.team` | 🟡 partial | Master data tim sales; order belum otomatis di-assign ke tim. |
| Sales / Orders / Customers | `sale.res_partner_menu` | act_window: res.partner | sales_team.group_sale_salesman | Sales / Orders / Customers → `app:crm` | ✅ exists |  |
| Sales / To Invoice | `sale.menu_sale_invoicing` | folder | sales_team.group_sale_salesman | Sales / To Invoice → `folder` | ✅ exists |  |
| Sales / To Invoice / Orders to Invoice | `sale.menu_sale_order_invoice` | act_window: sale.order |  | Sales / To Invoice / Orders to Invoice → `sales:to-invoice` | ✅ exists |  |
| Sales / To Invoice / Orders to Upsell | `sale.menu_sale_order_upselling` | act_window: sale.order |  | Sales / To Invoice / Orders to Upsell → `sales:upsell` | 🟡 partial | Dihitung dari qty terkirim > qty dipesan. |
| Sales / Products | `sale.product_menu_catalog` | folder | sales_team.group_sale_salesman | Sales / Products → `folder` | ✅ exists |  |
| Sales / Products / Products | `sale.menu_product_template_action` | act_window: product.template |  | Sales / Products / Products → `inventory:products` | ✅ exists |  |
| Sales / Products / Product Variants | `sale.menu_products` | act_window: product.product | product.group_product_variant | Sales / Products / Product Variants → `technical:model:product.product` | 🟡 partial | SAKA belum punya varian; menampilkan daftar product.product (generic). |
| Sales / Products / Pricelists | `sale.menu_product_pricelist_main` | act_window: product.pricelist | product.group_product_pricelist | Sales / Products / Pricelists → `technical:model:product.pricelist` | 🟡 partial | Master data pricelist (diskon %); belum dipakai saat hitung harga SO. |
| Sales / Products / Discount & Loyalty | `sale_loyalty.menu_discount_loyalty_type_config` | act_window: loyalty.program | sales_team.group_sale_manager | Sales / Products / Discount & Loyalty → `technical:model:loyalty.program?program_type=COUPONS,PROMOTION,PROMO_CODE,LOYALTY,BUY_X_GET_Y,NEXT_ORDER` | 🟡 partial | Master data program; belum diterapkan otomatis di SO. |
| Sales / Products / Gift cards & eWallet | `sale_loyalty.menu_gift_ewallet_type_config` | act_window: loyalty.program | sales_team.group_sale_manager | Sales / Products / Gift cards & eWallet → `technical:model:loyalty.program?program_type=GIFT_CARD,EWALLET` | 🟡 partial | Master data program (filter Gift Card/eWallet); belum ada saldo kartu. |
| Sales / Reporting | `sale.menu_sale_report` | folder | sales_team.group_sale_manager | Sales / Reporting → `folder` | ✅ exists |  |
| Sales / Reporting / Sales | `sale.menu_reporting_sales` | act_window: sale.report |  | Sales / Reporting / Sales → `sales:report` | ✅ exists |  |
| Sales / Reporting / Salespersons | `sale.menu_reporting_salespeople` | act_window: sale.report |  | Sales / Reporting / Salespersons → `sales:report-salesperson` | 🟡 partial | Salesperson baru terisi untuk SO yang dibuat setelah update ini (SO lama: "—"). |
| Sales / Reporting / Products | `sale.menu_reporting_product` | act_window: sale.report |  | Sales / Reporting / Products → `sales:report-product` | ✅ exists |  |
| Sales / Reporting / Customers | `sale.menu_reporting_customer` | act_window: sale.report |  | Sales / Reporting / Customers → `sales:report-customer` | ✅ exists |  |
| Sales / Configuration | `sale.menu_sale_config` | folder | sales_team.group_sale_manager | Sales / Configuration → `folder` | ✅ exists |  |
| Sales / Configuration / Settings | `sale.menu_sale_general_settings` | act_window: res.config.settings | base.group_system | Sales / Configuration / Settings → `settings:sales` | ✅ exists |  |
| Sales / Configuration / Sales Teams | `sale.sales_team_config` | act_window: crm.team |  | Sales / Configuration / Sales Teams → `technical:model:crm.team` | 🟡 partial | Master data tim sales; order belum otomatis di-assign ke tim. |
| Sales / Configuration / Sales Orders | `sale.menu_sales_config` | folder |  | Sales / Configuration / Sales Orders → `folder` | ✅ exists |  |
| Sales / Configuration / Sales Orders / Quotation Templates | `sale_management.sale_order_template_menu` | act_window: sale.order.template | sale_management.group_sale_order_template | Sales / Configuration / Sales Orders / Quotation Templates → `technical:model:sale.order.template` | 🟡 partial | Master data template; belum dipakai saat buat quotation. |
| Sales / Configuration / Sales Orders / Headers/Footers | `sale_pdf_quote_builder.sale_menu_quotation_document_action` | act_window: quotation.document |  | Sales / Configuration / Sales Orders / Headers/Footers → `technical:model:quotation.document` | 🟡 partial | Teks header/footer; belum disisipkan ke PDF quotation. |
| Sales / Configuration / Sales Orders / Delivery Methods | `delivery.sale_menu_action_delivery_carrier_form` | act_window: delivery.carrier |  | Sales / Configuration / Sales Orders / Delivery Methods → `technical:model:delivery.carrier` | 🟡 partial | Master data metode kirim; belum menambah baris ongkir di SO. |
| Sales / Configuration / Sales Orders / Tags | `sale.menu_tag_config` | act_window: crm.tag |  | Sales / Configuration / Sales Orders / Tags → `technical:model:crm.tag` | 🟡 partial | Master data tag; belum ada field tag di SO. |
| Sales / Configuration / Products | `sale.prod_config_main` | folder |  | Sales / Configuration / Products → `folder` | ✅ exists |  |
| Sales / Configuration / Products / Attributes | `sale.menu_product_attribute_action` | act_window: product.attribute | product.group_product_variant | Sales / Configuration / Products / Attributes → `technical:model:product.attribute` | 🟡 partial | Master data atribut (nilai dipisah koma); belum generate varian. |
| Sales / Configuration / Products / Combo Choices | `sale.menu_product_combos` | act_window: product.combo |  | Sales / Configuration / Products / Combo Choices → `technical:model:product.combo` | 🟡 partial | Master data combo; belum dipakai di baris SO. |
| Sales / Configuration / Products / Categories | `sale.menu_product_categories` | act_window: product.category |  | Sales / Configuration / Products / Categories → `technical:model:product.category` | ✅ exists |  |
| Sales / Configuration / Products / Product Tags | `sale.menu_product_tags` | act_window: product.tag |  | Sales / Configuration / Products / Product Tags → `technical:model:product.tag` | 🟡 partial | Master data tag produk; belum ada field tag di produk. |
| Sales / Configuration / Products / Units & Packagings | `sale.menu_product_uom_form_action` | act_window: uom.uom | uom.group_uom | Sales / Configuration / Products / Units & Packagings → `technical:model:uom.uom` | 🟡 partial | Master data UoM + packaging; produk masih memakai UoM teks. |
| Sales / Configuration / Online Payments | `sale.payment_menu` | folder | base.group_system | Sales / Configuration / Online Payments → `folder` | ✅ exists |  |
| Sales / Configuration / Online Payments / Payment Providers | `sale.payment_provider_menu` | act_window: payment.provider |  | Sales / Configuration / Online Payments / Payment Providers → `technical:model:payment.provider` | 🟡 partial | Master data provider; belum ada payment link online. |
| Sales / Configuration / Online Payments / Payment Methods | `sale.payment_method_menu` | act_window: payment.method |  | Sales / Configuration / Online Payments / Payment Methods → `technical:model:payment.method` | 🟡 partial | Master data metode bayar. |
| Sales / Configuration / Online Payments / Payment Tokens | `sale.payment_token_menu` | act_window: payment.token | debug |  | ❌ missing | Debug-only; belum ada payment online. |
| Sales / Configuration / Online Payments / Payment Transactions | `sale.payment_transaction_menu` | act_window: payment.transaction | debug |  | ❌ missing | Debug-only; belum ada payment online. |
| Sales / Configuration / Activities | `sale.sale_menu_config_activities` | folder |  | Sales / Configuration / Activities → `folder` | ✅ exists |  |
| Sales / Configuration / Activities / Activity Types | `sale.sale_menu_config_activity_type` | act_window: mail.activity.type | debug | Sales / Configuration / Activities / Activity Types → `technical:model:mail.activity.type` | 🟡 partial | Master data jenis aktivitas; chatter SAKA belum menjadwalkan aktivitas. |
| Sales / Configuration / Activities / Activity Plans | `sale.sale_menu_config_activity_plan` | act_window: mail.activity.plan | sales_team.group_sale_manager | Sales / Configuration / Activities / Activity Plans → `technical:model:mail.activity.plan` | 🟡 partial | Master data rencana aktivitas. |

## Purchase

| Menu referensi | xml id | Action referensi | Grup | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Purchase | `purchase.menu_purchase_root` | folder | purchase.group_purchase_manager purchase.group_purchase_user | Purchase → `app:purchase` | ✅ exists |  |
| Purchase / Orders | `purchase.menu_procurement_management` | folder |  | Purchase / Orders → `folder` | ✅ exists |  |
| Purchase / Orders / Requests for Quotation | `purchase.menu_purchase_rfq` | act_window: purchase.order |  | Purchase / Orders / Requests for Quotation → `purchase:rfq` | ✅ exists |  |
| Purchase / Orders / Purchase Orders | `purchase.menu_purchase_form_action` | act_window: purchase.order |  | Purchase / Orders / Purchase Orders → `purchase:orders` | ✅ exists |  |
| Purchase / Orders / Purchase Agreements | `purchase_requisition.menu_purchase_requisition_pro_mgt` | act_window: purchase.requisition |  | Purchase / Orders / Purchase Agreements → `technical:model:purchase.requisition` | 🟡 partial | Master data perjanjian (blanket/template); belum membuat RFQ dari perjanjian. |
| Purchase / Orders / Vendors | `purchase.menu_procurement_management_supplier_name` | act_window: res.partner |  | Purchase / Orders / Vendors → `app:crm` | ✅ exists |  |
| Purchase / Products | `purchase.menu_purchase_products` | folder |  | Purchase / Products → `folder` | ✅ exists |  |
| Purchase / Products / Products | `purchase.menu_procurement_partner_contact_form` | act_window: product.template |  | Purchase / Products / Products → `inventory:products` | ✅ exists |  |
| Purchase / Products / Product Variants | `purchase.product_product_menu` | act_window: product.product | product.group_product_variant | Purchase / Products / Product Variants → `technical:model:product.product` | 🟡 partial | SAKA belum punya varian; menampilkan daftar product.product (generic). |
| Purchase / Reporting | `purchase.purchase_report_main` | folder | purchase.group_purchase_manager | Purchase / Reporting → `folder` | ✅ exists |  |
| Purchase / Reporting / Purchase | `purchase.purchase_report` | act_window: purchase.report | purchase.group_purchase_manager | Purchase / Reporting / Purchase → `purchase:report` | ✅ exists |  |
| Purchase / Configuration | `purchase.menu_purchase_config` | folder | purchase.group_purchase_manager | Purchase / Configuration → `folder` | ✅ exists |  |
| Purchase / Configuration / Settings | `purchase.menu_purchase_general_settings` | act_window: res.config.settings | base.group_system | Purchase / Configuration / Settings → `settings:purchase` | ✅ exists |  |
| Purchase / Configuration / Vendor Pricelists | `purchase.menu_product_pricelist_action2_purchase` | act_window: product.supplierinfo |  | Purchase / Configuration / Vendor Pricelists → `technical:model:product.supplierinfo` | 🟡 partial | Master data harga vendor; belum mengisi harga PO otomatis. |
| Purchase / Configuration / Products | `purchase.menu_product_in_config_purchase` | folder |  | Purchase / Configuration / Products → `folder` | ✅ exists |  |
| Purchase / Configuration / Products / Attributes | `purchase.menu_product_attribute_action` | act_window: product.attribute | product.group_product_variant | Purchase / Configuration / Products / Attributes → `technical:model:product.attribute` | 🟡 partial | Master data atribut; belum generate varian. |
| Purchase / Configuration / Products / Categories | `purchase.menu_product_category_config_purchase` | act_window: product.category |  | Purchase / Configuration / Products / Categories → `technical:model:product.category` | ✅ exists |  |
| Purchase / Configuration / Products / Units & Packagings | `purchase.menu_purchase_uom_form_action` | act_window: uom.uom | uom.group_uom | Purchase / Configuration / Products / Units & Packagings → `technical:model:uom.uom` | 🟡 partial | Master data UoM + packaging; produk masih memakai UoM teks. |

## Inventory

| Menu referensi | xml id | Action referensi | Grup | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Inventory | `stock.menu_stock_root` | folder | stock.group_stock_manager stock.group_stock_user | Inventory → `app:inventory` | ✅ exists |  |
| Inventory / Overview | `stock.stock_picking_type_menu` | act_window: stock.picking.type |  | Inventory / Overview → `inventory:overview` | ✅ exists |  |
| Inventory / Operations | `stock.menu_stock_warehouse_mgmt` | folder |  | Inventory / Operations → `folder` | ✅ exists |  |
| Inventory / Operations / Transfers | `stock.menu_stock_transfers` | folder |  | Inventory / Operations / Transfers → `folder` | ✅ exists |  |
| Inventory / Operations / Transfers / Receipts | `stock.in_picking` | server:  | stock.group_stock_manager stock.group_stock_user | Inventory / Operations / Transfers / Receipts → `inventory:in` | ✅ exists |  |
| Inventory / Operations / Transfers / Deliveries | `stock.out_picking` | server:  | stock.group_stock_manager stock.group_stock_user | Inventory / Operations / Transfers / Deliveries → `inventory:out` | ✅ exists |  |
| Inventory / Operations / Transfers / Internal | `stock.int_picking` | server:  | stock.group_stock_multi_locations | Inventory / Operations / Transfers / Internal → `inventory:internal` | ✅ exists |  |
| Inventory / Operations / Transfers / Manufacturings | `mrp.mrp_operation_picking` | act_window: mrp.production | stock.group_stock_manager stock.group_stock_user | Inventory / Operations / Transfers / Manufacturings → `technical:model:mrp.production` | ✅ exists |  |
| Inventory / Operations / Transfers / Dropships | `stock_dropshipping.dropship_picking` | act_window: stock.picking | stock.group_stock_manager stock.group_stock_user |  | ❌ missing | SAKA belum punya alur dropship (SO→PO langsung ke customer). |
| Inventory / Operations / Jobs | `stock_picking_batch.menu_stock_jobs` | folder |  | Inventory / Operations / Jobs → `folder` | ✅ exists |  |
| Inventory / Operations / Jobs / Batch Transfers | `stock_picking_batch.stock_picking_batch_menu` | act_window: stock.picking.batch |  | Inventory / Operations / Jobs / Batch Transfers → `technical:model:stock.picking.batch?is_wave=false` | 🟡 partial | Dokumen batch (nomor transfer sebagai teks); belum memproses transfer massal. |
| Inventory / Operations / Jobs / Wave Transfers | `stock_picking_batch.stock_picking_wave_menu` | act_window: stock.picking.batch |  | Inventory / Operations / Jobs / Wave Transfers → `technical:model:stock.picking.batch?is_wave=true` | 🟡 partial | Dokumen wave (is_wave=true); belum memproses transfer massal. |
| Inventory / Operations / Adjustments | `stock.menu_stock_adjustments` | folder |  | Inventory / Operations / Adjustments → `folder` | ✅ exists |  |
| Inventory / Operations / Adjustments / Physical Inventory | `stock.menu_action_inventory_tree` | server:  |  | Inventory / Operations / Adjustments / Physical Inventory → `inventory:physical` | 🟡 partial | Daftar stok per gudang + tombol Adjust (stock opname) per baris; belum ada kolom counted qty massal. |
| Inventory / Operations / Adjustments / Scrap | `stock.menu_stock_scrap` | act_window: stock.scrap |  | Inventory / Operations / Adjustments / Scrap → `technical:model:stock.scrap` | 🟡 partial | Dokumen scrap; belum mengurangi stok otomatis (pakai Adjust). |
| Inventory / Operations / Adjustments / Landed Costs | `stock_landed_costs.menu_stock_landed_cost` | act_window: stock.landed.cost |  | Inventory / Operations / Adjustments / Landed Costs → `technical:model:stock.landed.cost` | 🟡 partial | Dokumen landed cost; belum mengalokasikan ke valuasi. |
| Inventory / Operations / Procurement | `stock.menu_stock_procurement` | folder |  | Inventory / Operations / Procurement → `folder` | ✅ exists |  |
| Inventory / Operations / Procurement / Replenishment | `stock.menu_reordering_rules_replenish` | server:  | stock.group_stock_manager | Inventory / Operations / Procurement / Replenishment → `technical:model:stock.warehouse.orderpoint` | 🟡 partial | Master data reordering rule; belum membuat RFQ otomatis. |
| Inventory / Operations / Procurement / References | `stock.menu_stock_references` | act_window: stock.reference | debug |  | ❌ missing | Debug-only; SAKA belum punya procurement group. |
| Inventory / Operations / Procurement: run scheduler | `stock.menu_procurement_compute` | server:  | debug |  | ❌ missing | Debug-only; belum ada scheduler procurement. |
| Inventory / Products | `stock.menu_stock_inventory_control` | folder |  | Inventory / Products → `folder` | ✅ exists |  |
| Inventory / Products / Products | `stock.menu_product_variant_config_stock` | act_window: product.template |  | Inventory / Products / Products → `inventory:products` | ✅ exists |  |
| Inventory / Products / Product Variants | `stock.product_product_menu` | act_window: product.product | product.group_product_variant | Inventory / Products / Product Variants → `technical:model:product.product` | 🟡 partial | SAKA belum punya varian; menampilkan daftar product.product (generic). |
| Inventory / Products / Lots / Serial Numbers | `stock.menu_action_production_lot_form` | act_window: stock.lot | stock.group_production_lot | Inventory / Products / Lots / Serial Numbers → `technical:model:stock.lot` | 🟡 partial | Master data lot/serial; transfer belum melacak lot. |
| Inventory / Products / Packages | `stock.menu_package` | act_window: stock.package | stock.group_tracking_lot | Inventory / Products / Packages → `technical:model:stock.package` | 🟡 partial | Master data package. |
| Inventory / Reporting | `stock.menu_warehouse_report` | folder | stock.group_stock_manager | Inventory / Reporting → `folder` | ✅ exists |  |
| Inventory / Reporting / Stock | `stock.menu_product_stock` | act_window: product.product |  | Inventory / Reporting / Stock → `inventory:products` | ✅ exists |  |
| Inventory / Reporting / Locations | `stock.menu_valuation` | server:  | stock.group_stock_multi_locations stock.group_tracking_owner debug | Inventory / Reporting / Locations → `inventory:locations` | 🟡 partial | Stok per gudang (group by Warehouse); SAKA belum punya sub-lokasi. |
| Inventory / Reporting / Moves History | `stock.stock_move_line_menu` | act_window: stock.move.line |  | Inventory / Reporting / Moves History → `inventory:moves` | ✅ exists |  |
| Inventory / Reporting / Moves Analysis | `stock.stock_move_menu` | act_window: stock.move |  | Inventory / Reporting / Moves Analysis → `inventory:moves-analysis` | ✅ exists |  |
| Inventory / Configuration | `stock.menu_stock_config_settings` | folder | stock.group_stock_manager | Inventory / Configuration → `folder` | ✅ exists |  |
| Inventory / Configuration / Settings | `stock.menu_stock_general_settings` | act_window: res.config.settings | base.group_system | Inventory / Configuration / Settings → `settings:inventory` | ✅ exists |  |
| Inventory / Configuration / Warehouse Management | `stock.menu_warehouse_config` | folder | stock.group_stock_manager | Inventory / Configuration / Warehouse Management → `folder` | ✅ exists |  |
| Inventory / Configuration / Warehouse Management / Warehouses | `stock.menu_action_warehouse_form` | act_window: stock.warehouse |  | Inventory / Configuration / Warehouse Management / Warehouses → `technical:model:stock.warehouse` | ✅ exists |  |
| Inventory / Configuration / Warehouse Management / Operations Types | `stock.menu_pickingtype` | act_window: stock.picking.type |  | Inventory / Configuration / Warehouse Management / Operations Types → `technical:model:stock.picking.type` | 🟡 partial | Master data operation type (diisi per gudang); transfer SAKA memakai tipe tetap in/out/internal. |
| Inventory / Configuration / Warehouse Management / Locations | `stock.menu_action_location_form` | act_window: stock.location | stock.group_stock_multi_locations | Inventory / Configuration / Warehouse Management / Locations → `technical:model:stock.location` | 🟡 partial | Master data lokasi; saldo stok masih per gudang. |
| Inventory / Configuration / Warehouse Management / Routes | `stock.menu_routes_config` | act_window: stock.route | stock.group_adv_location | Inventory / Configuration / Warehouse Management / Routes → `technical:model:stock.route` | 🟡 partial | Master data route. |
| Inventory / Configuration / Warehouse Management / Rules | `stock.menu_action_rules_form` | act_window: stock.rule | stock.group_adv_location | Inventory / Configuration / Warehouse Management / Rules → `technical:model:stock.rule` | 🟡 partial | Master data rule. |
| Inventory / Configuration / Warehouse Management / Storage Categories | `stock.menu_storage_categoty_config` | act_window: stock.storage.category | stock.group_stock_multi_locations | Inventory / Configuration / Warehouse Management / Storage Categories → `technical:model:stock.storage.category` | 🟡 partial | Master data. |
| Inventory / Configuration / Warehouse Management / Putaway Rules | `stock.menu_putaway` | act_window: stock.putaway.rule | stock.group_stock_multi_locations | Inventory / Configuration / Warehouse Management / Putaway Rules → `technical:model:stock.putaway.rule` | 🟡 partial | Master data putaway. |
| Inventory / Configuration / Products | `stock.menu_product_in_config_stock` | folder |  | Inventory / Configuration / Products → `folder` | ✅ exists |  |
| Inventory / Configuration / Products / Categories | `stock.menu_product_category_config_stock` | act_window: product.category |  | Inventory / Configuration / Products / Categories → `technical:model:product.category` | ✅ exists |  |
| Inventory / Configuration / Products / Attributes | `stock.menu_attribute_action` | act_window: product.attribute | product.group_product_variant | Inventory / Configuration / Products / Attributes → `technical:model:product.attribute` | 🟡 partial | Master data atribut; belum generate varian. |
| Inventory / Configuration / Products / Units & Packagings | `stock.menu_stock_uom_form_action` | act_window: uom.uom | uom.group_uom | Inventory / Configuration / Products / Units & Packagings → `technical:model:uom.uom` | 🟡 partial | Master data UoM + packaging; produk masih memakai UoM teks. |
| Inventory / Configuration / Products / Barcode Nomenclatures | `stock.menu_wms_barcode_nomenclature_all` | act_window: barcode.nomenclature | debug |  | ❌ missing | Debug-only; belum ada modul barcode. |
| Inventory / Configuration / Delivery | `stock.menu_delivery` | folder | stock.group_stock_manager | Inventory / Operations / Transfers / Deliveries → `inventory:out` | ✅ exists |  |
| Inventory / Configuration / Delivery / Delivery Methods | `stock_delivery.menu_action_delivery_carrier_form` | act_window: delivery.carrier |  | Inventory / Configuration / Delivery / Delivery Methods → `technical:model:delivery.carrier` | 🟡 partial | Master data metode kirim; belum menambah baris ongkir di SO. |
| Inventory / Configuration / Delivery / Package Types | `stock.menu_packaging_types` | act_window: stock.package.type | stock.group_tracking_lot | Inventory / Configuration / Delivery / Package Types → `technical:model:stock.package.type` | 🟡 partial | Master data. |
| Inventory / Configuration / Delivery / Zip Prefix | `stock_delivery.menu_delivery_zip_prefix` | act_window: delivery.zip.prefix | debug |  | ❌ missing | Debug-only. |

## Invoicing

| Menu referensi | xml id | Action referensi | Grup | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Invoicing | `account.menu_finance` | folder | account.group_account_readonly account.group_account_invoice | Invoicing → `app:invoicing` | ✅ exists |  |
| Invoicing / Dashboard | `account.menu_board_journal_1` | act_window: account.journal | account.group_account_basic | Invoicing / Dashboard → `invoicing:dashboard` | 🟡 partial | Kartu per jenis dokumen (open / jatuh tempo / draft), bukan per jurnal. |
| Invoicing / Customers | `account.menu_finance_receivables` | folder |  | Invoicing / Customers → `folder` | ✅ exists |  |
| Invoicing / Customers / Invoices | `account.menu_action_move_out_invoice_type` | act_window: account.move |  | Invoicing / Customers / Invoices → `invoicing:customer` | ✅ exists |  |
| Invoicing / Customers / Credit Notes | `account.menu_action_move_out_refund_type` | act_window: account.move |  | Invoicing / Customers / Credit Notes → `invoicing:customer_refund` | ✅ exists |  |
| Invoicing / Customers / Payments | `account.menu_action_account_payments_receivable` | act_window: account.payment |  | Invoicing / Customers / Payments → `invoicing:payments_in` | ✅ exists |  |
| Invoicing / Customers / Products | `account.product_product_menu_sellable` | act_window: product.template |  | Invoicing / Customers / Products → `inventory:products` | ✅ exists |  |
| Invoicing / Customers / Customers | `account.menu_account_customer` | act_window: res.partner |  | Invoicing / Customers / Customers → `app:crm` | ✅ exists |  |
| Invoicing / Vendors | `account.menu_finance_payables` | folder |  | Invoicing / Vendors → `folder` | ✅ exists |  |
| Invoicing / Vendors / Bills | `account.menu_action_move_in_invoice_type` | act_window: account.move |  | Invoicing / Vendors / Bills → `invoicing:vendor` | ✅ exists |  |
| Invoicing / Vendors / Refunds | `account.menu_action_move_in_refund_type` | act_window: account.move |  | Invoicing / Vendors / Refunds → `invoicing:vendor_refund` | ✅ exists |  |
| Invoicing / Vendors / Payments | `account.menu_action_account_payments_payable` | act_window: account.payment |  | Invoicing / Vendors / Payments → `invoicing:payments_out` | ✅ exists |  |
| Invoicing / Vendors / Employee Expenses | `hr_expense.menu_hr_expense_account_employee_expenses` | act_window: hr.expense | hr_expense.group_hr_expense_user |  | ❌ missing | Butuh modul Expenses/HR (belum ada di SAKA). |
| Invoicing / Vendors / Products | `account.product_product_menu_purchasable` | act_window: product.template |  | Invoicing / Vendors / Products → `inventory:products` | ✅ exists |  |
| Invoicing / Vendors / Vendors | `account.menu_account_supplier` | act_window: res.partner |  | Invoicing / Vendors / Vendors → `app:crm` | ✅ exists |  |
| Invoicing / Accounting | `account.menu_finance_entries` | folder | account.group_account_readonly | Invoicing / Accounting → `folder` | ✅ exists |  |
| Invoicing / Accounting / Transactions | `account.account_transactions_menu` | folder | account.group_account_readonly | Invoicing / Accounting / Transactions → `folder` | ✅ exists |  |
| Invoicing / Accounting / Transactions / Journal Entries | `account.menu_action_move_journal_line_form` | act_window: account.move | account.group_account_readonly | Invoicing / Accounting / Transactions / Journal Entries → `invoicing:journals` | ✅ exists |  |
| Invoicing / Accounting / Transactions / Analytic Items | `account.menu_action_analytic_lines_tree` | act_window: account.analytic.line | analytic.group_analytic_accounting |  | ❌ missing | Belum ada analytic line pada journal item. |
| Invoicing / Accounting / Closing | `account.account_closing_menu` | folder | account.group_account_readonly |  | ❌ missing | Folder hanya berisi Secure Entries (debug-only). |
| Invoicing / Accounting / Closing / Secure Entries | `account.menu_action_secure_entries` | act_window: account.secure.entries.wizard | debug account.group_account_secured |  | ❌ missing | Debug-only wizard hash/lock entries. |
| Invoicing / Review | `account.account_audit_menu` | folder | account.group_account_readonly | Invoicing / Review → `folder` | ✅ exists |  |
| Invoicing / Review / Control | `account.account_audit_control_menu` | folder | account.group_account_readonly | Invoicing / Review / Control → `folder` | ✅ exists |  |
| Invoicing / Review / Control / Journal Items | `account.menu_action_account_moves_all` | act_window: account.move.line | account.group_account_readonly | Invoicing / Review / Control / Journal Items → `invoicing:journal_items` | 🟡 partial | Journal items dari journal entries (read-only). |
| Invoicing / Review / Logs | `account.account_logs_menu` | folder |  | Invoicing / Review / Logs → `folder` | ✅ exists |  |
| Invoicing / Review / Logs / Audit Trail | `account.account_audit_trail_menu` | act_window: mail.message |  | Invoicing / Review / Logs / Audit Trail → `technical:model:saka.audit.log` | 🟡 partial | Audit log SAKA (saka.audit.log). |
| Invoicing / Reporting | `account.menu_finance_reports` | folder | account.group_account_readonly account.group_account_invoice | Invoicing / Reporting → `folder` | ✅ exists |  |
| Invoicing / Reporting / Statement Reports | `account.account_reports_legal_statements_menu` | folder | account.group_account_readonly account.group_account_basic |  | ❌ missing | Folder kosong di edisi CE (diisi laporan Prime). SAKA: Accounting (Prime) → Balance Sheet. |
| Invoicing / Reporting / Partner Reports | `account.account_reports_partners_reports_menu` | folder |  |  | ❌ missing | Folder kosong di edisi CE. |
| Invoicing / Reporting / Taxes & Fiscal | `account.account_reports_taxes_and_fiscal_menu` | folder |  |  | ❌ missing | Folder kosong di edisi CE. |
| Invoicing / Reporting / Management | `account.account_reports_management_menu` | folder |  | Invoicing / Reporting / Management → `folder` | ✅ exists |  |
| Invoicing / Reporting / Management / Invoice Analysis | `account.menu_action_account_invoice_report_all` | act_window: account.invoice.report |  | Invoicing / Reporting / Management / Invoice Analysis → `invoicing:analysis` | ✅ exists |  |
| Invoicing / Reporting / Management / Analytic Report | `account.menu_action_analytic_reporting` | act_window: account.analytic.line | account.group_account_readonly |  | ❌ missing | Belum ada analytic line. |
| Invoicing / Configuration | `account.menu_finance_configuration` | folder | account.group_account_manager | Invoicing / Configuration → `folder` | ✅ exists |  |
| Invoicing / Configuration / Settings | `account.menu_account_config` | act_window: res.config.settings | base.group_system | Invoicing / Configuration / Settings → `settings:invoicing` | ✅ exists |  |
| Invoicing / Configuration / Accounting | `account.account_account_menu` | folder | account.group_account_manager | Invoicing / Configuration / Accounting → `folder` | ✅ exists |  |
| Invoicing / Configuration / Accounting / Chart of Accounts | `account.menu_action_account_form` | act_window: account.account | account.group_account_readonly | Invoicing / Configuration / Accounting / Chart of Accounts → `invoicing:coa` | ✅ exists |  |
| Invoicing / Configuration / Accounting / Taxes | `account.menu_action_tax_form` | act_window: account.tax |  | Invoicing / Configuration / Accounting / Taxes → `technical:model:account.tax` | 🟡 partial | Master data pajak; tarif invoice masih dari setting/produk. |
| Invoicing / Configuration / Accounting / Journals | `account.menu_action_account_journal_form` | act_window: account.journal | account.group_account_manager | Invoicing / Configuration / Accounting / Journals → `technical:model:account.journal` | 🟡 partial | Master data jurnal; posting masih memakai jurnal bawaan. |
| Invoicing / Configuration / Accounting / Reporting | `account.account_report_folder` | folder | account.group_account_readonly |  | ❌ missing | Folder kosong di edisi CE. |
| Invoicing / Configuration / Accounting / Currencies | `account.menu_action_currency_form` | act_window: res.currency |  | Invoicing / Configuration / Accounting / Currencies → `technical:model:res.currency` | 🟡 partial | Master data kurs; transaksi masih IDR. |
| Invoicing / Configuration / Accounting / Fiscal Positions | `account.menu_action_account_fiscal_position_form` | act_window: account.fiscal.position |  | Invoicing / Configuration / Accounting / Fiscal Positions → `technical:model:account.fiscal.position` | 🟡 partial | Master data; pemetaan pajak teks. |
| Invoicing / Configuration / Accounting / Multi-Ledger | `account.menu_action_account_journal_group_list` | act_window: account.journal.group | account.group_account_readonly | Invoicing / Configuration / Accounting / Multi-Ledger → `technical:model:account.journal.group` | 🟡 partial | Master data. |
| Invoicing / Configuration / Accounting / Tax Groups | `account.menu_action_tax_group` | act_window: account.tax.group | debug | Invoicing / Configuration / Accounting / Tax Groups → `technical:model:account.tax.group` | 🟡 partial | Master data. |
| Invoicing / Configuration / Accounting / Cash Roundings | `account.menu_action_rounding_form_view` | act_window: account.cash.rounding | account.group_cash_rounding | Invoicing / Configuration / Accounting / Cash Roundings → `technical:model:account.cash.rounding` | 🟡 partial | Master data; belum dipakai di invoice. |
| Invoicing / Configuration / Invoicing | `account.account_invoicing_menu` | folder | account.group_account_invoice account.group_account_readonly | Invoicing / Configuration / Invoicing → `folder` | ✅ exists |  |
| Invoicing / Configuration / Invoicing / Payment Terms | `account.menu_action_payment_term_form` | act_window: account.payment.term |  | Invoicing / Configuration / Invoicing / Payment Terms → `technical:model:account.payment.term` | 🟡 partial | Master data; jatuh tempo masih dari hari termin partner. |
| Invoicing / Configuration / Invoicing / Incoterms | `account.menu_action_incoterm_open` | act_window: account.incoterms | debug | Invoicing / Configuration / Invoicing / Incoterms → `technical:model:account.incoterms` | 🟡 partial | Master data Incoterms 2020. |
| Invoicing / Configuration / Invoicing / Product Categories | `account.menu_product_product_categories` | act_window: product.category |  | Invoicing / Configuration / Invoicing / Product Categories → `technical:model:product.category` | ✅ exists |  |
| Invoicing / Configuration / Online Payments | `account.root_payment_menu` | folder | account.group_account_manager | Invoicing / Configuration / Online Payments → `folder` | ✅ exists |  |
| Invoicing / Configuration / Online Payments / Payment Providers | `account_payment.payment_provider_menu` | act_window: payment.provider |  | Invoicing / Configuration / Online Payments / Payment Providers → `technical:model:payment.provider` | 🟡 partial | Master data provider; belum ada payment link online. |
| Invoicing / Configuration / Online Payments / Payment Methods | `account_payment.payment_method_menu` | act_window: payment.method |  | Invoicing / Configuration / Online Payments / Payment Methods → `technical:model:payment.method` | 🟡 partial | Master data metode bayar. |
| Invoicing / Configuration / Online Payments / Payment Tokens | `account_payment.payment_token_menu` | act_window: payment.token | debug |  | ❌ missing | Debug-only; belum ada payment online. |
| Invoicing / Configuration / Online Payments / Payment Transactions | `account_payment.payment_transaction_menu` | act_window: payment.transaction | debug |  | ❌ missing | Debug-only; belum ada payment online. |
| Invoicing / Configuration / Analytic Accounting | `account.menu_analytic_accounting` | folder | analytic.group_analytic_accounting | Invoicing / Configuration / Analytic Accounting → `folder` | ✅ exists |  |
| Invoicing / Configuration / Analytic Accounting / Analytic Distribution Models | `account.menu_analytic__distribution_model` | act_window: account.analytic.distribution.model | analytic.group_analytic_accounting | Invoicing / Configuration / Analytic Accounting / Analytic Distribution Models → `technical:model:account.analytic.distribution.model` | 🟡 partial | Master data. |
| Invoicing / Configuration / Analytic Accounting / Analytic Accounts | `account.account_analytic_def_account` | act_window: account.analytic.account | analytic.group_analytic_accounting | Invoicing / Configuration / Analytic Accounting / Analytic Accounts → `technical:model:account.analytic.account` | 🟡 partial | Master data. |
| Invoicing / Configuration / Analytic Accounting / Analytic Plans | `account.account_analytic_plan_menu` | act_window: account.analytic.plan | analytic.group_analytic_accounting | Invoicing / Configuration / Analytic Accounting / Analytic Plans → `technical:model:account.analytic.plan` | 🟡 partial | Master data. |

## Apps

| Menu referensi | xml id | Action referensi | Grup | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Apps | `base.menu_management` | folder |  | Apps → `app:addons` | ✅ exists |  |
| Apps / Apps | `base.menu_apps` | folder |  | Apps → `app:addons` | ✅ exists |  |
| Apps / Apps / Main Apps | `base.menu_module_tree` | act_window: ir.module.module |  | Apps / Apps → `app:addons` | ✅ exists |  |
| Apps / Apps / Theme Store | `base.menu_theme_store` | act_url:  |  |  | ❌ missing |  |
| Apps / Apps / Theme Store | `base.theme_store` | folder |  |  | ❌ missing |  |
| Apps / Apps / Third-Party Apps | `base.menu_third_party` | act_url:  |  |  | ❌ missing |  |
| Apps / Update Apps List | `base.menu_view_base_module_update` | act_window: base.module.update | debug |  | ❌ missing |  |
| Apps / Apply Scheduled Upgrades | `base.menu_view_base_module_upgrade` | act_window: base.module.upgrade | debug |  | ❌ missing |  |
| Apps / Import Module | `base_import_module.menu_view_base_module_import` | act_window: base.import.module | debug |  | ❌ missing |  |

## Attendances

| Menu referensi | xml id | Action referensi | Grup | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Attendances | `hr_attendance.menu_hr_attendance_root` | folder | hr_attendance.group_hr_attendance_officer |  | ❌ missing |  |
| Attendances / Overview | `hr_attendance.menu_hr_attendance_overview` | folder | hr_attendance.group_hr_attendance_officer |  | ❌ missing |  |
| Attendances / Overview / Dashboard | `hr_attendance.menu_hr_attendance_view_dashboard` | act_window: hr.attendance |  |  | ❌ missing |  |
| Attendances / Overview / Employees | `hr_attendance.menu_hr_attendance_employee` | act_window: hr.employee.public | hr_attendance.group_hr_attendance_officer |  | ❌ missing |  |
| Attendances / Management | `hr_attendance.menu_hr_attendance_view_attendances_management` | act_window: hr.attendance | hr_attendance.group_hr_attendance_officer |  | ❌ missing |  |
| Attendances / Kiosk Mode | `hr_attendance.menu_action_open_form` | server:  | hr_attendance.group_hr_attendance_user |  | ❌ missing |  |
| Attendances / Reporting | `hr_attendance.menu_hr_attendance_reporting` | folder | hr_attendance.group_hr_attendance_officer |  | ❌ missing |  |
| Attendances / Reporting / Attendances | `hr_attendance.menu_hr_attendance_attendance_reporting` | act_window: hr.attendance |  |  | ❌ missing |  |
| Attendances / Reporting / Time Off Ledger | `hr_holidays_attendance.hr_leave_attendance_report` | act_window: hr.leave.attendance.report |  |  | ❌ missing |  |
| Attendances / Configuration | `hr_attendance.menu_hr_attendance_configuration` | folder | hr_attendance.group_hr_attendance_manager |  | ❌ missing |  |
| Attendances / Configuration / Settings | `hr_attendance.menu_hr_attendance_settings` | act_window: res.config.settings | hr_attendance.group_hr_attendance_manager |  | ❌ missing |  |
| Attendances / Configuration / Onboarding | `hr_attendance.menu_hr_attendance_onboarding` | server:  | hr.group_hr_user |  | ❌ missing |  |
| Attendances / Configuration / Overtime Rulesets | `hr_attendance.menu_hr_attendance_overtime_rulesets` | act_window: hr.attendance.overtime.ruleset | hr_attendance.group_hr_attendance_manager |  | ❌ missing |  |

## CRM

| Menu referensi | xml id | Action referensi | Grup | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| CRM | `crm.crm_menu_root` | folder | sales_team.group_sale_salesman sales_team.group_sale_manager |  | ❌ missing |  |
| CRM / Sales | `crm.crm_menu_sales` | folder |  |  | ❌ missing |  |
| CRM / Sales / My Pipeline | `crm.menu_crm_opportunities` | server:  |  |  | ❌ missing |  |
| CRM / Sales / My Activities | `crm.crm_lead_menu_my_activities` | act_window: crm.lead | sales_team.group_sale_salesman |  | ❌ missing |  |
| CRM / Sales / My Quotations | `sale_crm.sale_order_menu_quotations_crm` | act_window: sale.order |  |  | ❌ missing |  |
| CRM / Sales / Teams | `crm.sales_team_menu_team_pipeline` | act_window: crm.team |  |  | ❌ missing |  |
| CRM / Sales / Customers | `crm.res_partner_menu_customer` | act_window: res.partner |  |  | ❌ missing |  |
| CRM / Leads | `crm.crm_menu_leads` | act_window: crm.lead | crm.group_use_lead |  | ❌ missing |  |
| CRM / Import & Synchronize | `crm.menu_import_crm` | folder |  |  | ❌ missing |  |
| CRM / Reporting | `crm.crm_menu_report` | folder | sales_team.group_sale_salesman |  | ❌ missing |  |
| CRM / Reporting / Forecast | `crm.crm_menu_forecast` | server:  |  |  | ❌ missing |  |
| CRM / Reporting / Pipeline | `crm.crm_opportunity_report_menu` | act_window: crm.lead |  |  | ❌ missing |  |
| CRM / Reporting / Leads | `crm.crm_opportunity_report_menu_lead` | act_window: crm.lead |  |  | ❌ missing |  |
| CRM / Reporting / Activities | `crm.crm_activity_report_menu` | act_window: crm.activity.report |  |  | ❌ missing |  |
| CRM / Configuration | `crm.crm_menu_config` | server:  | sales_team.group_sale_manager |  | ❌ missing |  |
| CRM / Configuration / Settings | `crm.crm_config_settings_menu` | act_window: res.config.settings | base.group_system |  | ❌ missing |  |
| CRM / Configuration / Opportunities | `crm.menu_crm_config_opportunity` | folder | sales_team.group_sale_manager |  | ❌ missing |  |
| CRM / Configuration / Sales Teams | `crm.crm_team_config` | act_window: crm.team |  |  | ❌ missing |  |
| CRM / Configuration / Teams Members | `crm.crm_team_member_config` | act_window: crm.team.member | debug |  | ❌ missing |  |
| CRM / Configuration / Activities | `crm.crm_team_menu_config_activities` | folder |  |  | ❌ missing |  |
| CRM / Configuration / Activities / Activity Types | `crm.crm_team_menu_config_activity_types` | act_window: mail.activity.type |  |  | ❌ missing |  |
| CRM / Configuration / Activities / Activity Plans | `crm.mail_activity_plan_menu_config_lead` | act_window: mail.activity.plan | sales_team.group_sale_manager |  | ❌ missing |  |
| CRM / Configuration / Recurring Plans | `crm.crm_recurring_plan_menu_config` | act_window: crm.recurring.plan | crm.group_use_recurring_revenues |  | ❌ missing |  |
| CRM / Configuration / Pipeline | `crm.menu_crm_config_lead` | folder | sales_team.group_sale_manager |  | ❌ missing |  |
| CRM / Configuration / Pipeline / Stages | `crm.menu_crm_lead_stage_act` | act_window: crm.stage | debug |  | ❌ missing |  |
| CRM / Configuration / Pipeline / Tags | `crm.menu_crm_lead_categ` | act_window: crm.tag |  |  | ❌ missing |  |
| CRM / Configuration / Pipeline / Lost Reasons | `crm.menu_crm_lost_reason` | act_window: crm.lost.reason |  |  | ❌ missing |  |
| CRM / Configuration / Lead Generation | `crm_iap_mine.crm_menu_lead_generation` | folder |  |  | ❌ missing |  |
| CRM / Configuration / Lead Generation / Lead Mining Requests | `crm_iap_mine.crm_iap_lead_mining_request_menu_action` | act_window: crm.iap.lead.mining.request |  |  | ❌ missing |  |

## Calendar

| Menu referensi | xml id | Action referensi | Grup | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Calendar | `calendar.mail_menu_calendar` | folder | base.group_user |  | ❌ missing |  |
| Calendar / Calendar | `calendar.calendar_event_menu` | act_window: calendar.event | base.group_user |  | ❌ missing |  |
| Calendar / Configuration | `calendar.calendar_menu_config` | act_window: calendar.event | base.group_system debug |  | ❌ missing |  |
| Calendar / Configuration / Settings | `calendar.menu_calendar_settings` | act_window: res.config.settings | base.group_system |  | ❌ missing |  |
| Calendar / Configuration / Reminders | `calendar.calendar_submenu_reminders` | act_window: calendar.alarm | debug |  | ❌ missing |  |

## Contacts

| Menu referensi | xml id | Action referensi | Grup | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Contacts | `contacts.menu_contacts` | folder | base.group_user base.group_partner_manager | Contacts → `app:crm` | ✅ exists |  |
| Contacts / Contacts | `contacts.res_partner_menu_contacts` | act_window: res.partner |  | Contacts / Contacts → `app:crm` | ✅ exists |  |
| Contacts / Configuration | `contacts.res_partner_menu_config` | folder | base.group_system sales_team.group_sale_manager | Contacts / Configuration → `folder` | ✅ exists |  |
| Contacts / Configuration / Contact Tags | `contacts.menu_partner_category_form` | act_window: res.partner.category |  | Contacts / Configuration / Contact Tags → `technical:model:res.partner.category` | ✅ exists |  |
| Contacts / Configuration / Industries | `contacts.res_partner_industry_menu` | act_window: res.partner.industry |  |  | ❌ missing |  |
| Contacts / Configuration / Localization | `contacts.menu_localisation` | folder |  |  | ❌ missing |  |
| Contacts / Configuration / Localization / Countries | `contacts.menu_country_partner` | act_window: res.country |  |  | ❌ missing |  |
| Contacts / Configuration / Localization / Fed. States | `contacts.menu_country_state_partner` | act_window: res.country.state |  |  | ❌ missing |  |
| Contacts / Configuration / Localization / Country Group | `contacts.menu_country_group` | act_window: res.country.group |  |  | ❌ missing |  |
| Contacts / Configuration / Bank Accounts | `contacts.menu_config_bank_accounts` | folder |  | Contacts / Configuration → `folder` | ✅ exists |  |
| Contacts / Configuration / Bank Accounts / Banks | `contacts.menu_action_res_bank_form` | act_window: res.bank |  |  | ❌ missing |  |
| Contacts / Configuration / Bank Accounts / Bank Accounts | `contacts.menu_action_res_partner_bank_form` | act_window: res.partner.bank |  | Contacts / Configuration / Bank Accounts → `technical:model:res.partner.bank` | ✅ exists |  |

## Dashboards

| Menu referensi | xml id | Action referensi | Grup | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Dashboards | `spreadsheet_dashboard.spreadsheet_dashboard_menu_root` | client: action_spreadsheet_dashboard |  | SAKA Insight → `app:insight` | ✅ exists |  |
| Dashboards / Dashboards | `spreadsheet_dashboard.spreadsheet_dashboard_menu_dashboard` | client: action_spreadsheet_dashboard |  | SAKA Insight / Dashboards → `app:insight` | ✅ exists |  |
| Dashboards / Configuration | `spreadsheet_dashboard.spreadsheet_dashboard_menu_configuration` | folder |  |  | ❌ missing |  |
| Dashboards / Configuration / Dashboards | `spreadsheet_dashboard.spreadsheet_dashboard_menu_configuration_dashboards` | act_window: spreadsheet.dashboard.group |  |  | ❌ missing |  |

## Discuss

| Menu referensi | xml id | Action referensi | Grup | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Discuss | `mail.menu_root_discuss` | client: mail.action_discuss | base.group_user |  | ❌ missing |  |
| Discuss / Discuss | `mail.main_menu_discuss` | client: mail.action_discuss |  |  | ❌ missing |  |
| Discuss / Channels | `mail.menu_channel` | act_window: discuss.channel |  |  | ❌ missing |  |
| Discuss / Configuration | `mail.menu_configuration` | folder |  |  | ❌ missing |  |
| Discuss / Configuration / Notifications | `mail.menu_notification_settings` | client: mail.discuss_notification_settings_action |  |  | ❌ missing |  |
| Discuss / Configuration / Voice & Video | `mail.menu_call_settings` | client: mail.discuss_call_settings_action |  |  | ❌ missing |  |
| Discuss / Configuration / Canned Responses | `mail.menu_canned_responses` | act_window: mail.canned.response |  |  | ❌ missing |  |
| Discuss / Configuration / Roles | `mail.menu_roles` | act_window: res.role |  |  | ❌ missing |  |
| Discuss / Technical | `mail.discuss_technical` | folder | debug |  | ❌ missing |  |
| Discuss / Technical / Call History | `mail.discuss_call_history_menu` | act_window: discuss.call.history |  |  | ❌ missing |  |

## Email Marketing

| Menu referensi | xml id | Action referensi | Grup | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Email Marketing | `mass_mailing.mass_mailing_menu_root` | folder | mass_mailing.group_mass_mailing_user |  | ❌ missing |  |
| Email Marketing / Mailings | `mass_mailing.mass_mailing_menu` | act_window: mailing.mailing |  |  | ❌ missing |  |
| Email Marketing / Mailing Lists | `mass_mailing.mass_mailing_mailing_list_menu` | folder |  |  | ❌ missing |  |
| Email Marketing / Mailing Lists / Mailing Lists | `mass_mailing.menu_email_mass_mailing_lists` | act_window: mailing.list |  |  | ❌ missing |  |
| Email Marketing / Mailing Lists / Mailing List Contacts | `mass_mailing.menu_email_mass_mailing_contacts` | act_window: mailing.contact |  |  | ❌ missing |  |
| Email Marketing / Campaigns | `mass_mailing.menu_email_campaigns` | act_window: utm.campaign | mass_mailing.group_mass_mailing_campaign |  | ❌ missing |  |
| Email Marketing / Reporting | `mass_mailing.menu_mass_mailing_report` | folder |  |  | ❌ missing |  |
| Email Marketing / Reporting / Mass Mailing Analysis | `mass_mailing.mailing_menu_report_mailing` | act_window: mailing.trace.report |  |  | ❌ missing |  |
| Email Marketing / Reporting / Opt-Out Report | `mass_mailing.mailing_menu_report_subscribe_reason` | act_window: mailing.subscription |  |  | ❌ missing |  |
| Email Marketing / Configuration | `mass_mailing.mass_mailing_configuration` | folder |  |  | ❌ missing |  |
| Email Marketing / Configuration / Settings | `mass_mailing.menu_mass_mailing_global_settings` | act_window: res.config.settings | base.group_system |  | ❌ missing |  |
| Email Marketing / Configuration / Campaign Stages | `mass_mailing.menu_view_mass_mailing_stages` | act_window: utm.stage | mass_mailing.group_mass_mailing_campaign |  | ❌ missing |  |
| Email Marketing / Configuration / Campaign Tags | `mass_mailing.mass_mailing_tag_menu` | act_window: utm.tag | mass_mailing.group_mass_mailing_campaign |  | ❌ missing |  |
| Email Marketing / Configuration / Link Tracker | `mass_mailing.link_tracker_menu_mass_mailing` | act_window: link.tracker |  |  | ❌ missing |  |
| Email Marketing / Configuration / Blacklisted Email Addresses | `mass_mailing.mail_blacklist_mm_menu` | act_window: mail.blacklist |  |  | ❌ missing |  |
| Email Marketing / Configuration / Optout Reasons | `mass_mailing.mailing_subscription_optout_menu` | act_window: mailing.subscription.optout |  |  | ❌ missing |  |
| Email Marketing / Configuration / Favorite Filters | `mass_mailing.mailing_filter_menu_action` | act_window: mailing.filter |  |  | ❌ missing |  |

## Employees

| Menu referensi | xml id | Action referensi | Grup | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Employees | `hr.menu_hr_root` | folder | hr.group_hr_manager hr.group_hr_user base.group_user |  | ❌ missing |  |
| Employees / Human Resources | `hr.menu_hr_main` | folder |  |  | ❌ missing |  |
| Employees / Employees | `hr.menu_hr_employee_payroll` | act_window: hr.employee | hr.group_hr_user |  | ❌ missing |  |
| Employees / Directory | `hr.menu_hr_employee` | act_window: hr.employee.public |  |  | ❌ missing |  |
| Employees / Departments | `hr.menu_hr_department_kanban` | act_window: hr.department | base.group_user |  | ❌ missing |  |
| Employees / Learning | `hr_skills.hr_skill_learning_menu` | folder | hr.group_hr_user |  | ❌ missing |  |
| Employees / Learning / Certifications | `hr_skills.hr_certification_menu` | act_window: hr.employee.skill |  |  | ❌ missing |  |
| Employees / Learning / Training Attendances | `hr_skills.menu_learnings_training_attendances` | act_window: hr.resume.line |  |  | ❌ missing |  |
| Employees / Reporting | `hr.hr_menu_hr_reports` | folder | hr.group_hr_user |  | ❌ missing |  |
| Employees / Reporting / Skills | `hr_skills.hr_employee_skill_report_menu` | folder |  |  | ❌ missing |  |
| Employees / Reporting / Skills / Skills Inventory | `hr_skills.hr_employee_skill_inventory_report_menu` | act_window: hr.employee.skill.report |  |  | ❌ missing |  |
| Employees / Reporting / Skills / Certifications | `hr_skills.hr_employee_certification_report_menu` | act_window: hr.employee.certification.report |  |  | ❌ missing |  |
| Employees / Configuration | `hr.menu_human_resources_configuration` | folder | hr.group_hr_manager |  | ❌ missing |  |
| Employees / Configuration / Settings | `hr.hr_menu_configuration` | act_window: res.config.settings | base.group_system |  | ❌ missing |  |
| Employees / Configuration / Employee | `hr.menu_config_employee` | folder |  |  | ❌ missing |  |
| Employees / Configuration / Employee / Onboarding / Offboarding | `hr.menu_config_plan_plan` | act_window: mail.activity.plan |  |  | ❌ missing |  |
| Employees / Configuration / Employee / Work Locations | `hr.menu_hr_work_location_tree` | act_window: hr.work.location |  |  | ❌ missing |  |
| Employees / Configuration / Employee / Working Schedules | `hr.menu_resource_calendar_view` | act_window: resource.calendar |  |  | ❌ missing |  |
| Employees / Configuration / Employee / Departure Reasons | `hr.menu_hr_departure_reason_tree` | act_window: hr.departure.reason |  |  | ❌ missing |  |
| Employees / Configuration / Employee / Skill Types | `hr_skills.hr_skill_type_menu` | act_window: hr.skill.type | hr.group_hr_user |  | ❌ missing |  |
| Employees / Configuration / Employee / Tags | `hr.menu_view_employee_category_form` | act_window: hr.employee.category | debug |  | ❌ missing |  |
| Employees / Configuration / Resume | `hr_skills.menu_human_resources_configuration_resume` | folder | debug |  | ❌ missing |  |
| Employees / Configuration / Resume / Sections | `hr_skills.hr_resume_line_type_menu` | act_window: hr.resume.line.type | debug |  | ❌ missing |  |
| Employees / Configuration / Recruitment | `hr.menu_config_recruitment` | folder |  |  | ❌ missing |  |
| Employees / Configuration / Recruitment / Job Positions | `hr.menu_view_hr_job` | act_window: hr.job |  |  | ❌ missing |  |
| Employees / Configuration / Recruitment / Contract Templates | `hr.menu_hr_employee_contract_templates` | act_window: hr.version | hr.group_hr_manager |  | ❌ missing |  |
| Employees / Configuration / Recruitment / Employment Types | `hr.menu_view_hr_contract_type` | act_window: hr.contract.type | hr.group_hr_user |  | ❌ missing |  |
| Employees / Configuration / Challenges | `hr_gamification.menu_hr_gamification` | folder |  |  | ❌ missing |  |
| Employees / Configuration / Challenges / Badges | `hr_gamification.gamification_badge_menu_hr` | act_window: gamification.badge |  |  | ❌ missing |  |
| Employees / Configuration / Challenges / Challenges | `hr_gamification.gamification_challenge_menu_hr` | act_window: gamification.challenge | hr.group_hr_user |  | ❌ missing |  |
| Employees / Configuration / Challenges / Goals History | `hr_gamification.gamification_goal_menu_hr` | act_window: gamification.goal | hr.group_hr_user |  | ❌ missing |  |

## Expenses

| Menu referensi | xml id | Action referensi | Grup | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Expenses | `hr_expense.menu_hr_expense_root` | folder |  |  | ❌ missing |  |
| Expenses / My Expenses | `hr_expense.menu_hr_expense_my_expenses` | folder | base.group_user |  | ❌ missing |  |
| Expenses / My Expenses / My Expenses | `hr_expense.menu_hr_expense_my_expenses_all` | act_window: hr.expense |  |  | ❌ missing |  |
| Expenses / My Expenses / Expenses to Process | `hr_expense.menu_hr_expense_expenses_to_process` | act_window: hr.expense | base.group_user |  | ❌ missing |  |
| Expenses / Reporting | `hr_expense.menu_hr_expense_reports` | folder | base.group_user |  | ❌ missing |  |
| Expenses / Reporting / Expenses Analysis | `hr_expense.menu_hr_expense_all_expenses` | act_window: hr.expense |  |  | ❌ missing |  |
| Expenses / Configuration | `hr_expense.menu_hr_expense_configuration` | folder |  |  | ❌ missing |  |
| Expenses / Configuration / Settings | `hr_expense.menu_hr_expense_global_settings` | act_window: res.config.settings | base.group_system |  | ❌ missing |  |
| Expenses / Configuration / Expense Categories | `hr_expense.menu_hr_product` | act_window: product.product | hr_expense.group_hr_expense_manager |  | ❌ missing |  |
| Expenses / Configuration / Activity Types | `hr_expense.hr_expense_menu_config_activity_type` | act_window: mail.activity.type | debug |  | ❌ missing |  |

## Fleet

| Menu referensi | xml id | Action referensi | Grup | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Fleet | `fleet.menu_root` | folder | fleet.fleet_group_user |  | ❌ missing |  |
| Fleet / Fleet | `fleet.fleet_vehicles` | folder | fleet.fleet_group_user |  | ❌ missing |  |
| Fleet / Fleet / Fleet | `fleet.fleet_vehicle_menu` | act_window: fleet.vehicle | fleet.fleet_group_user |  | ❌ missing |  |
| Fleet / Fleet / Contracts | `fleet.fleet_vehicle_log_contract_menu` | act_window: fleet.vehicle.log.contract | fleet.fleet_group_user |  | ❌ missing |  |
| Fleet / Fleet / Services | `fleet.fleet_vehicle_log_services_menu` | act_window: fleet.vehicle.log.services | fleet.fleet_group_user |  | ❌ missing |  |
| Fleet / Fleet / Odometers | `fleet.fleet_vehicle_odometer_menu` | act_window: fleet.vehicle.odometer | fleet.fleet_group_user |  | ❌ missing |  |
| Fleet / Reporting | `fleet.menu_fleet_reporting` | folder | fleet.fleet_group_manager |  | ❌ missing |  |
| Fleet / Reporting / Costs | `fleet.menu_fleet_reporting_costs` | act_window: fleet.vehicle.cost.report | fleet.fleet_group_manager |  | ❌ missing |  |
| Fleet / Reporting / Odometers | `fleet.menu_fleet_odometer_reporting_odometer` | act_window: fleet.vehicle.odometer.report | fleet.fleet_group_manager |  | ❌ missing |  |
| Fleet / Configuration | `fleet.fleet_configuration` | folder | fleet.fleet_group_manager |  | ❌ missing |  |
| Fleet / Configuration / Settings | `fleet.fleet_config_settings_menu` | act_window: res.config.settings | base.group_system |  | ❌ missing |  |
| Fleet / Configuration / Models | `fleet.fleet_models_configuration` | folder | fleet.fleet_group_manager |  | ❌ missing |  |
| Fleet / Configuration / Models / Manufacturers | `fleet.fleet_vehicle_model_brand_menu` | act_window: fleet.vehicle.model.brand |  |  | ❌ missing |  |
| Fleet / Configuration / Models / Models | `fleet.fleet_vehicle_model_menu` | act_window: fleet.vehicle.model |  |  | ❌ missing |  |
| Fleet / Configuration / Models / Categories | `fleet.fleet_vehicle_model_category_menu` | act_window: fleet.vehicle.model.category |  |  | ❌ missing |  |
| Fleet / Configuration / Services | `fleet.fleet_services_configuration` | folder | debug |  | ❌ missing |  |
| Fleet / Configuration / Services / Types | `fleet.fleet_vehicle_service_types_menu` | act_window: fleet.service.type | debug |  | ❌ missing |  |
| Fleet / Configuration / Vehicle | `fleet.fleet_vehicles_configuration` | folder | debug |  | ❌ missing |  |
| Fleet / Configuration / Vehicle / Status | `fleet.fleet_vehicle_state_menu` | act_window: fleet.vehicle.state | debug |  | ❌ missing |  |
| Fleet / Configuration / Vehicle / Tags | `fleet.fleet_vehicle_tag_menu` | act_window: fleet.vehicle.tag | debug |  | ❌ missing |  |
| Fleet / Configuration / Activity Types | `fleet.fleet_menu_config_activity_type` | act_window: mail.activity.type | debug |  | ❌ missing |  |

## Link Tracker

| Menu referensi | xml id | Action referensi | Grup | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Link Tracker | `utm.menu_link_tracker_root` | folder | debug |  | ❌ missing |  |
| Link Tracker / Link Tracker | `link_tracker.link_tracker_menu_main` | act_window: link.tracker | debug |  | ❌ missing |  |
| Link Tracker / UTMs | `utm.marketing_utm` | folder | debug |  | ❌ missing |  |
| Link Tracker / UTMs / Campaigns | `utm.menu_utm_campaign_act` | act_window: utm.campaign | debug |  | ❌ missing |  |
| Link Tracker / UTMs / Mediums | `utm.menu_utm_medium` | act_window: utm.medium | debug |  | ❌ missing |  |
| Link Tracker / UTMs / Sources | `utm.menu_utm_source` | act_window: utm.source | debug |  | ❌ missing |  |

## Maintenance

| Menu referensi | xml id | Action referensi | Grup | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Maintenance | `maintenance.menu_maintenance_title` | folder |  |  | ❌ missing |  |
| Maintenance / Dashboard | `maintenance.menu_m_dashboard` | act_window: maintenance.team | maintenance.group_equipment_manager base.group_user |  | ❌ missing |  |
| Maintenance / Maintenance | `maintenance.menu_m_request` | folder | maintenance.group_equipment_manager base.group_user |  | ❌ missing |  |
| Maintenance / Maintenance / Maintenance Requests | `maintenance.menu_m_request_form` | act_window: maintenance.request | maintenance.group_equipment_manager base.group_user |  | ❌ missing |  |
| Maintenance / Maintenance / Maintenance Calendar | `maintenance.menu_m_request_calendar` | act_window: maintenance.request | maintenance.group_equipment_manager base.group_user |  | ❌ missing |  |
| Maintenance / Equipment | `maintenance.menu_equipment_form` | act_window: maintenance.equipment | maintenance.group_equipment_manager base.group_user |  | ❌ missing |  |
| Maintenance / Reporting | `maintenance.menu_m_reports` | folder | maintenance.group_equipment_manager base.group_user |  | ❌ missing |  |
| Maintenance / Reporting / Overall Equipment Effectiveness (OEE) | `maintenance.menu_m_reports_oee` | folder | maintenance.group_equipment_manager base.group_user |  | ❌ missing |  |
| Maintenance / Reporting / Losses Analysis | `maintenance.menu_m_reports_losses` | folder | maintenance.group_equipment_manager base.group_user |  | ❌ missing |  |
| Maintenance / Reporting | `maintenance.maintenance_reporting` | folder |  |  | ❌ missing |  |
| Maintenance / Reporting / Maintenance Requests Analysis | `maintenance.maintenance_request_reporting` | act_window: maintenance.request |  |  | ❌ missing |  |
| Maintenance / Configuration | `maintenance.menu_maintenance_configuration` | folder | maintenance.group_equipment_manager |  | ❌ missing |  |
| Maintenance / Configuration / Settings | `maintenance.menu_maintenance_config` | act_window: res.config.settings | base.group_system |  | ❌ missing |  |
| Maintenance / Configuration / Maintenance Teams | `maintenance.menu_maintenance_teams` | act_window: maintenance.team | maintenance.group_equipment_manager |  | ❌ missing |  |
| Maintenance / Configuration / Equipment Categories | `maintenance.menu_maintenance_cat` | act_window: maintenance.equipment.category |  |  | ❌ missing |  |
| Maintenance / Configuration / Maintenance Stages | `maintenance.menu_maintenance_stage_configuration` | act_window: maintenance.stage | debug |  | ❌ missing |  |
| Maintenance / Configuration / Activity Types | `maintenance.maintenance_menu_config_activity_type` | act_window: mail.activity.type | debug |  | ❌ missing |  |

## Manufacturing

| Menu referensi | xml id | Action referensi | Grup | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Manufacturing | `mrp.menu_mrp_root` | folder | mrp.group_mrp_user mrp.group_mrp_manager | Manufacturing → `app:mrp` | ✅ exists |  |
| Manufacturing / Operations | `mrp.menu_mrp_manufacturing` | folder |  | Manufacturing / Operations → `folder` | ✅ exists |  |
| Manufacturing / Operations / Manufacturing Orders | `mrp.menu_mrp_production_action` | act_window: mrp.production |  | Manufacturing / Operations / Manufacturing Orders → `technical:model:mrp.production` | ✅ exists |  |
| Manufacturing / Operations / Work Orders | `mrp.menu_mrp_workorder_todo` | act_window: mrp.workorder | mrp.group_mrp_routings | Manufacturing / Operations / Work Orders → `technical:model:mrp.workorder` | ✅ exists |  |
| Manufacturing / Operations / Unbuild Orders | `mrp.menu_mrp_unbuild` | act_window: mrp.unbuild |  | Manufacturing / Operations / Unbuild Orders → `technical:model:mrp.unbuild` | ✅ exists |  |
| Manufacturing / Operations / Scrap | `mrp.menu_mrp_scrap` | act_window: stock.scrap |  | Manufacturing / Operations / Scrap → `technical:model:stock.scrap` | ✅ exists |  |
| Manufacturing / Planning | `mrp.mrp_planning_menu_root` | folder |  | Manufacturing / Planning → `folder` | ✅ exists |  |
| Manufacturing / Planning / Procurement: run scheduler | `mrp.menu_procurement_compute_mrp` | server:  | debug |  | ❌ missing | Debug-only; SAKA belum punya scheduler procurement — kebutuhan produksi diisi lewat MPS (Replenish). |
| Manufacturing / Products | `mrp.menu_mrp_bom` | folder |  | Manufacturing / Products → `folder` | ✅ exists |  |
| Manufacturing / Products / Products | `mrp.menu_mrp_product_form` | act_window: product.template |  | Manufacturing / Products / Products → `inventory:products` | ✅ exists |  |
| Manufacturing / Products / Product Variants | `mrp.product_variant_mrp` | act_window: product.product | product.group_product_variant | Manufacturing / Products / Product Variants → `technical:model:product.product` | ✅ exists |  |
| Manufacturing / Products / Bills of Materials | `mrp.menu_mrp_bom_form_action` | act_window: mrp.bom |  | Manufacturing / Products / Bills of Materials → `technical:model:mrp.bom` | ✅ exists |  |
| Manufacturing / Products / Lots/Serial Numbers | `mrp.menu_mrp_traceability` | act_window: stock.lot | stock.group_production_lot | Manufacturing / Products / Lots/Serial Numbers → `technical:model:stock.lot` | ✅ exists |  |
| Manufacturing / Reporting | `mrp.menu_mrp_reporting` | folder |  | Manufacturing / Reporting → `folder` | ✅ exists |  |
| Manufacturing / Reporting / Work Orders | `mrp.menu_mrp_work_order_report` | act_window: mrp.workorder | mrp.group_mrp_routings | Manufacturing / Reporting / Work Orders → `technical:model:mrp.workorder?state=DONE` | ✅ exists |  |
| Manufacturing / Reporting / Overall Equipment Effectiveness | `mrp.menu_mrp_workcenter_productivity_report` | act_window: mrp.workcenter.productivity | mrp.group_mrp_routings | Manufacturing / Reporting / Overall Equipment Effectiveness → `mrp:oee` | ✅ exists |  |
| Manufacturing / Configuration | `mrp.menu_mrp_configuration` | folder | mrp.group_mrp_manager | Manufacturing / Configuration → `folder` | ✅ exists |  |
| Manufacturing / Configuration / Settings | `mrp.menu_mrp_config` | act_window: res.config.settings | base.group_system | Manufacturing / Configuration / Settings → `mrp:settings` | ✅ exists |  |
| Manufacturing / Configuration / Work Centers | `mrp.menu_view_resource_search_mrp` | act_window: mrp.workcenter | mrp.group_mrp_routings | Manufacturing / Configuration / Work Centers → `technical:model:mrp.workcenter` | ✅ exists |  |
| Manufacturing / Configuration / Operations | `mrp.menu_mrp_routing_action` | act_window: mrp.routing.workcenter | mrp.group_mrp_routings | Manufacturing / Configuration / Operations → `technical:model:mrp.routing.workcenter` | ✅ exists |  |

## Point of Sale

| Menu referensi | xml id | Action referensi | Grup | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Point of Sale | `point_of_sale.menu_point_root` | folder | point_of_sale.group_pos_manager point_of_sale.group_pos_user |  | ❌ missing |  |
| Point of Sale / Dashboard | `point_of_sale.menu_pos_dashboard` | act_window: pos.config |  |  | ❌ missing |  |
| Point of Sale / Orders | `point_of_sale.menu_point_of_sale` | folder |  |  | ❌ missing |  |
| Point of Sale / Orders / Orders | `point_of_sale.menu_point_ofsale` | act_window: pos.order | point_of_sale.group_pos_manager point_of_sale.group_pos_user |  | ❌ missing |  |
| Point of Sale / Orders / Sessions | `point_of_sale.menu_pos_session_all` | act_window: pos.session | point_of_sale.group_pos_user |  | ❌ missing |  |
| Point of Sale / Orders / Payments | `point_of_sale.menu_pos_payment` | act_window: pos.payment | point_of_sale.group_pos_manager point_of_sale.group_pos_user |  | ❌ missing |  |
| Point of Sale / Orders / Preparation Printers | `point_of_sale.menu_pos_preparation_printer` | act_window: pos.printer |  |  | ❌ missing |  |
| Point of Sale / Orders / Customers | `point_of_sale.menu_point_of_sale_customer` | act_window: res.partner |  |  | ❌ missing |  |
| Point of Sale / Products | `point_of_sale.pos_config_menu_catalog` | folder |  |  | ❌ missing |  |
| Point of Sale / Products / Products | `point_of_sale.menu_pos_products` | act_window: product.template |  |  | ❌ missing |  |
| Point of Sale / Products / Product Variants | `point_of_sale.pos_config_menu_action_product_product` | act_window: product.product | product.group_product_variant |  | ❌ missing |  |
| Point of Sale / Products / Combo Choices | `point_of_sale.menu_product_combo` | act_window: product.combo |  |  | ❌ missing |  |
| Point of Sale / Products / Pricelists | `point_of_sale.pos_config_menu_action_product_pricelist` | act_window: product.pricelist | product.group_product_pricelist |  | ❌ missing |  |
| Point of Sale / Products / Discount & Loyalty | `pos_loyalty.menu_discount_loyalty_type_config` | act_window: loyalty.program | point_of_sale.group_pos_manager |  | ❌ missing |  |
| Point of Sale / Products / Gift cards & eWallet | `pos_loyalty.menu_gift_ewallet_type_config` | act_window: loyalty.program | point_of_sale.group_pos_manager |  | ❌ missing |  |
| Point of Sale / Reporting | `point_of_sale.menu_point_rep` | folder |  |  | ❌ missing |  |
| Point of Sale / Reporting / Orders | `point_of_sale.menu_report_pos_order_all` | act_window: report.pos.order |  |  | ❌ missing |  |
| Point of Sale / Reporting / Sales Details | `point_of_sale.menu_report_order_details` | act_window: pos.details.wizard |  |  | ❌ missing |  |
| Point of Sale / Reporting / Session Report | `point_of_sale.menu_report_daily_details` | act_window: pos.daily.sales.reports.wizard |  |  | ❌ missing |  |
| Point of Sale / Configuration | `point_of_sale.menu_point_config_product` | folder | point_of_sale.group_pos_manager |  | ❌ missing |  |
| Point of Sale / Configuration / Settings | `point_of_sale.menu_pos_global_settings` | act_window: res.config.settings | base.group_system |  | ❌ missing |  |
| Point of Sale / Configuration / Payment Methods | `point_of_sale.menu_pos_payment_method` | act_window: pos.payment.method | point_of_sale.group_pos_manager point_of_sale.group_pos_user |  | ❌ missing |  |
| Point of Sale / Configuration / Presets | `point_of_sale.menu_pos_preset` | act_window: pos.preset | point_of_sale.group_pos_preset |  | ❌ missing |  |
| Point of Sale / Configuration / Coins/Bills | `point_of_sale.menu_pos_bill` | act_window: pos.bill | point_of_sale.group_pos_manager |  | ❌ missing |  |
| Point of Sale / Configuration / Point of Sales | `point_of_sale.menu_point_of_sale_list` | act_window: pos.config |  |  | ❌ missing |  |
| Point of Sale / Configuration / Note Models | `point_of_sale.menu_pos_note_model` | act_window: pos.note |  |  | ❌ missing |  |
| Point of Sale / Configuration / Products | `point_of_sale.pos_menu_products_configuration` | folder |  |  | ❌ missing |  |
| Point of Sale / Configuration / Products / PoS Product Categories | `point_of_sale.menu_products_pos_category` | act_window: pos.category |  |  | ❌ missing |  |
| Point of Sale / Configuration / Products / Attributes | `point_of_sale.pos_menu_products_attribute_action` | act_window: product.attribute | product.group_product_variant |  | ❌ missing |  |
| Point of Sale / Configuration / Products / Product Tags | `point_of_sale.pos_menu_products_tag_action` | act_window: product.tag |  |  | ❌ missing |  |
| Point of Sale / Configuration / Taxes | `point_of_sale.menu_action_tax_form_open` | act_window: account.tax | debug |  | ❌ missing |  |

## Project

| Menu referensi | xml id | Action referensi | Grup | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Project | `project.menu_main_pm` | folder | project.group_project_manager project.group_project_user |  | ❌ missing |  |
| Project / Projects | `project.menu_projects` | act_window: project.project |  |  | ❌ missing |  |
| Project / Projects | `project.menu_projects_group_stage` | act_window: project.project | project.group_project_stages |  | ❌ missing |  |
| Project / Tasks | `project.menu_project_management` | folder |  |  | ❌ missing |  |
| Project / Tasks / My Tasks | `project.menu_project_management_my_tasks` | act_window: project.task |  |  | ❌ missing |  |
| Project / Tasks / All Tasks | `project.menu_project_management_all_tasks` | act_window: project.task |  |  | ❌ missing |  |
| Project / Reporting | `project.menu_project_report` | folder |  |  | ❌ missing |  |
| Project / Reporting / Tasks Analysis | `project.menu_project_report_task_analysis` | act_window: report.project.task.user |  |  | ❌ missing |  |
| Project / Reporting / Customer Ratings | `project.rating_rating_menu_project` | act_window: rating.rating |  |  | ❌ missing |  |
| Project / Configuration | `project.menu_project_config` | folder | project.group_project_manager |  | ❌ missing |  |
| Project / Configuration / Settings | `project.project_config_settings_menu_action` | act_window: res.config.settings | base.group_system |  | ❌ missing |  |
| Project / Configuration / Projects | `project.menu_projects_config_group_stage` | act_window: project.project | project.group_project_stages |  | ❌ missing |  |
| Project / Configuration / Projects | `project.menu_projects_config` | act_window: project.project |  |  | ❌ missing |  |
| Project / Configuration / Project Stages | `project.menu_project_config_project_stage` | act_window: project.project.stage | project.group_project_stages |  | ❌ missing |  |
| Project / Configuration / Task Stages | `project.menu_project_config_project` | act_window: project.task.type | debug |  | ❌ missing |  |
| Project / Configuration / Tags | `project.menu_project_tags_act` | act_window: project.tags |  |  | ❌ missing |  |
| Project / Configuration / Project Roles | `project.project_menu_config_project_roles` | act_window: project.role |  |  | ❌ missing |  |
| Project / Configuration / Activity Types | `project.project_menu_config_activity_type` | act_window: mail.activity.type |  |  | ❌ missing |  |
| Project / Configuration / Activity Plans | `project.mail_activity_plan_menu_config_project` | act_window: mail.activity.plan |  |  | ❌ missing |  |

## Recruitment

| Menu referensi | xml id | Action referensi | Grup | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Recruitment | `hr_recruitment.menu_hr_recruitment_root` | folder | hr_recruitment.group_hr_recruitment_user hr_recruitment.group_hr_recruitment_interviewer |  | ❌ missing |  |
| Recruitment / Applications | `hr_recruitment.menu_crm_case_categ0_act_job` | folder |  |  | ❌ missing |  |
| Recruitment / Applications / By Job Positions | `hr_recruitment.menu_hr_job_position` | act_window: hr.job | hr_recruitment.group_hr_recruitment_user |  | ❌ missing |  |
| Recruitment / Applications / By Job Positions | `hr_recruitment.menu_hr_job_position_interviewer` | act_window: hr.job | hr_recruitment.group_hr_recruitment_interviewer |  | ❌ missing |  |
| Recruitment / Applications / By Talent Pools | `hr_recruitment.menu_hr_talent_pools` | act_window: hr.talent.pool | hr_recruitment.group_hr_recruitment_user |  | ❌ missing |  |
| Recruitment / Applications / All Applications | `hr_recruitment.menu_crm_case_categ_all_app` | act_window: hr.applicant |  |  | ❌ missing |  |
| Recruitment / Reporting | `hr_recruitment.report_hr_recruitment` | folder | hr_recruitment.group_hr_recruitment_user |  | ❌ missing |  |
| Recruitment / Reporting / Recruitment Analysis | `hr_recruitment.hr_applicant_report_menu` | act_window: hr.applicant |  |  | ❌ missing |  |
| Recruitment / Configuration | `hr_recruitment.menu_hr_recruitment_configuration` | folder | hr_recruitment.group_hr_recruitment_user |  | ❌ missing |  |
| Recruitment / Configuration / Settings | `hr_recruitment.menu_hr_recruitment_global_settings` | act_window: res.config.settings | base.group_system |  | ❌ missing |  |
| Recruitment / Configuration / Job Positions | `hr_recruitment.menu_hr_recruitment_config_jobs` | folder |  |  | ❌ missing |  |
| Recruitment / Configuration / Job Positions / Stages | `hr_recruitment.menu_hr_recruitment_stage` | act_window: hr.recruitment.stage | debug |  | ❌ missing |  |
| Recruitment / Configuration / Job Positions / Employment Types | `hr_recruitment.menu_hr_recruitment_contract_type` | act_window: hr.contract.type | hr.group_hr_user |  | ❌ missing |  |
| Recruitment / Configuration / UTMs | `hr_recruitment.menu_hr_recruitment_utm` | folder | debug |  | ❌ missing |  |
| Recruitment / Configuration / UTMs / Sources | `hr_recruitment.menu_hr_recruitment_utm_sources` | act_window: utm.source | debug |  | ❌ missing |  |
| Recruitment / Configuration / UTMs / Mediums | `hr_recruitment.menu_hr_recruitment_utm_mediums` | act_window: utm.medium | debug |  | ❌ missing |  |
| Recruitment / Configuration / Applications | `hr_recruitment.menu_hr_recruitment_config_applications` | folder |  |  | ❌ missing |  |
| Recruitment / Configuration / Applications / Degrees | `hr_recruitment.menu_hr_recruitment_degree` | act_window: hr.recruitment.degree |  |  | ❌ missing |  |
| Recruitment / Configuration / Applications / Refuse Reasons | `hr_recruitment.menu_hr_applicant_refuse_reason` | act_window: hr.applicant.refuse.reason |  |  | ❌ missing |  |
| Recruitment / Configuration / Applications / Tags | `hr_recruitment.hr_applicant_category_menu` | act_window: hr.applicant.category |  |  | ❌ missing |  |
| Recruitment / Configuration / Employees | `hr_recruitment.menu_hr_recruitment_config_employees` | folder |  |  | ❌ missing |  |
| Recruitment / Configuration / Employees / Departments | `hr_recruitment.menu_hr_department` | act_window: hr.department |  |  | ❌ missing |  |
| Recruitment / Configuration / Employees / Skill Types | `hr_recruitment_skills.hr_recruitment_skill_type_menu` | act_window: hr.skill.type |  |  | ❌ missing |  |
| Recruitment / Configuration / Activities | `hr_recruitment.menu_hr_recruitment_config_activities` | folder |  |  | ❌ missing |  |
| Recruitment / Configuration / Activities / Activity Types | `hr_recruitment.hr_recruitment_menu_config_activity_type` | act_window: mail.activity.type |  |  | ❌ missing |  |
| Recruitment / Configuration / Activities / Activity Plans | `hr_recruitment.hr_recruitment_menu_config_activity_plan` | act_window: mail.activity.plan | hr_recruitment.group_hr_recruitment_manager |  | ❌ missing |  |
| Recruitment / Configuration / Job Boards | `hr_recruitment.menu_hr_job_boards` | folder |  |  | ❌ missing |  |
| Recruitment / Configuration / Job Boards / Emails | `hr_recruitment.menu_hr_recruitment_emails` | act_window: hr.job.platform |  |  | ❌ missing |  |

## Repairs

| Menu referensi | xml id | Action referensi | Grup | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Repairs | `repair.menu_repair_order` | folder | stock.group_stock_user |  | ❌ missing |  |
| Repairs / Orders | `repair.repair_order_menu` | act_window: repair.order | stock.group_stock_user |  | ❌ missing |  |
| Repairs / Reporting | `repair.repair_menu_reporting` | folder | stock.group_stock_manager |  | ❌ missing |  |
| Repairs / Reporting / Repairs | `repair.repair_menu` | act_window: repair.order |  |  | ❌ missing |  |
| Repairs / Configuration | `repair.repair_menu_config` | folder | stock.group_stock_manager |  | ❌ missing |  |
| Repairs / Configuration / Products | `repair.repair_menu_product_template` | act_window: product.template |  |  | ❌ missing |  |
| Repairs / Configuration / Product Variants | `repair.repair_menu_product_product` | act_window: product.product | product.group_product_variant |  | ❌ missing |  |
| Repairs / Configuration / Repair Orders Tags | `repair.repair_menu_tag` | act_window: repair.tags | debug |  | ❌ missing |  |

## Settings

| Menu referensi | xml id | Action referensi | Grup | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Settings | `base.menu_administration` | folder | base.group_erp_manager base.group_system | Settings → `app:settings` | ✅ exists |  |
| Settings / General Settings | `base_setup.menu_config` | act_window: res.config.settings | base.group_system | Settings / General Settings / Settings → `settings:home` | ✅ exists |  |
| Settings / Users & Companies | `base.menu_users` | folder |  | Settings / Users & Companies → `folder` | ✅ exists |  |
| Settings / Users & Companies / Users | `base.menu_action_res_users` | act_window: res.users |  | Settings / Users & Companies / Users → `settings:superadmin` | ✅ exists |  |
| Settings / Users & Companies / Groups | `base.menu_action_res_groups` | act_window: res.groups | debug | Settings / Users & Companies / Groups → `settings:groups` | ✅ exists |  |
| Settings / Users & Companies / Privileges | `base.menu_action_res_groups_privilege` | act_window: res.groups.privilege | debug |  | ❌ missing |  |
| Settings / Users & Companies / Companies | `base.menu_action_res_company_form` | act_window: res.company |  | Settings / Users & Companies / Companies → `settings:companies` | ✅ exists |  |
| Settings / Translations | `base.menu_translation` | folder | debug | Settings / Translations → `folder` | ✅ exists |  |
| Settings / Translations / Languages | `base.menu_res_lang_act_window` | act_window: res.lang |  | Settings / Translations / Languages → `technical:page:languages` | 🟡 partial | Menu terdaftar, halaman masih placeholder. |
| Settings / Translations / Import / Export | `base.menu_translation_export` | folder | debug |  | ❌ missing |  |
| Settings / Translations / Import / Export / Import Translation | `base.menu_view_base_import_language` | act_window: base.language.import |  |  | ❌ missing |  |
| Settings / Translations / Import / Export / Export Translation | `base.menu_wizard_lang_export` | act_window: base.language.export |  |  | ❌ missing |  |
| Settings / Translations / Application Terms | `base.menu_translation_app` | folder | debug |  | ❌ missing |  |
| Settings / General Settings | `base.menu_config` | folder |  | Settings / General Settings → `folder` | ✅ exists |  |
| Settings / Gamification Tools | `gamification.gamification_menu` | folder | debug |  | ❌ missing |  |
| Settings / Gamification Tools / Challenges | `gamification.gamification_challenge_menu` | act_window: gamification.challenge |  |  | ❌ missing |  |
| Settings / Gamification Tools / Goals | `gamification.gamification_goal_menu` | act_window: gamification.goal |  |  | ❌ missing |  |
| Settings / Gamification Tools / Goal Definitions | `gamification.gamification_definition_menu` | act_window: gamification.goal.definition |  |  | ❌ missing |  |
| Settings / Gamification Tools / Badges | `gamification.gamification_badge_menu` | act_window: gamification.badge |  |  | ❌ missing |  |
| Settings / Gamification Tools / Ranks | `gamification.gamification_karma_ranks_menu` | act_window: gamification.karma.rank |  |  | ❌ missing |  |
| Settings / Gamification Tools / Karma Tracking | `gamification.gamification_karma_tracking_menu` | act_window: gamification.karma.tracking |  |  | ❌ missing |  |
| Settings / Custom Shortcuts | `base.menu_administration_shortcut` | folder |  |  | ❌ missing |  |
| Settings / Technical | `base.menu_custom` | folder | debug | Settings / Technical → `folder` | ✅ exists |  |
| Settings / Technical / Discuss | `mail.mail_menu_technical` | folder |  | Settings / Technical / Discuss → `folder` | ✅ exists |  |
| Settings / Technical / Discuss / Messages | `mail.menu_mail_message` | act_window: mail.message |  |  | ❌ missing |  |
| Settings / Technical / Discuss / Scheduled Messages | `mail.mail_message_schedule_menu` | act_window: mail.message.schedule |  |  | ❌ missing |  |
| Settings / Technical / Discuss / Subtypes | `mail.menu_message_subtype` | act_window: mail.message.subtype |  |  | ❌ missing |  |
| Settings / Technical / Discuss / Tracking Values | `mail.menu_mail_tracking_value` | act_window: mail.tracking.value |  |  | ❌ missing |  |
| Settings / Technical / Discuss / Notifications | `mail.mail_notification_menu` | act_window: mail.notification | debug |  | ❌ missing |  |
| Settings / Technical / Discuss / Followers | `mail.menu_email_followers` | act_window: mail.followers | debug |  | ❌ missing |  |
| Settings / Technical / Discuss / Email Blacklist | `mail.mail_blacklist_menu` | act_window: mail.blacklist |  |  | ❌ missing |  |
| Settings / Technical / Discuss / Ratings | `rating.rating_rating_menu_technical` | act_window: rating.rating |  |  | ❌ missing |  |
| Settings / Technical / Discuss / User Settings | `mail.res_users_settings_menu` | act_window: res.users.settings |  |  | ❌ missing |  |
| Settings / Technical / Discuss / Guests | `mail.mail_guest_menu` | act_window: mail.guest |  |  | ❌ missing |  |
| Settings / Technical / Discuss / RTC sessions | `mail.discuss_channel_rtc_session_menu` | act_window: discuss.channel.rtc.session |  |  | ❌ missing |  |
| Settings / Technical / Discuss / ICE Servers | `mail.ice_servers_menu` | act_window: mail.ice.server |  |  | ❌ missing |  |
| Settings / Technical / Discuss / Message Reactions | `mail.mail_message_reaction_menu` | act_window: mail.message.reaction |  |  | ❌ missing |  |
| Settings / Technical / Discuss / Link Previews | `mail.mail_link_preview_menu` | act_window: mail.link.preview |  |  | ❌ missing |  |
| Settings / Technical / Discuss / GIF favorite | `mail.discuss_gif_favorite_menu` | act_window: discuss.gif.favorite |  |  | ❌ missing |  |
| Settings / Technical / Activities | `mail.menu_mail_activities_section` | folder |  | Settings / Technical / Activities → `folder` | ✅ exists |  |
| Settings / Technical / Activities / Activity Overview | `mail.menu_mail_activities` | act_window: mail.activity |  |  | ❌ missing |  |
| Settings / Technical / Activities / Activity Types | `mail.menu_mail_activity_type` | act_window: mail.activity.type |  |  | ❌ missing |  |
| Settings / Technical / Activities / Activity Plans | `mail.menu_mail_activity_plan` | act_window: mail.activity.plan |  |  | ❌ missing |  |
| Settings / Technical / Email | `base.menu_email` | folder |  | Settings / Technical / Email → `folder` | ✅ exists |  |
| Settings / Technical / Email / Emails | `mail.menu_mail_mail` | act_window: mail.mail |  | Settings / Technical / Email / Emails → `technical:page:emails` | 🟡 partial | Menu terdaftar, halaman masih placeholder. |
| Settings / Technical / Email / Outgoing Mail Servers | `base.menu_mail_servers` | act_window: ir.mail_server | debug | Settings / Technical / Email / Outgoing Mail Servers → `technical:page:mail-servers` | 🟡 partial | Menu terdaftar, halaman masih placeholder. |
| Settings / Technical / Email / Incoming Mail Servers | `mail.menu_action_fetchmail_server_tree` | act_window: fetchmail.server | debug |  | ❌ missing |  |
| Settings / Technical / Email / Email Templates | `mail.menu_email_templates` | act_window: mail.template |  | Settings / Technical / Email / Email Templates → `technical:model:mail.template` | ✅ exists |  |
| Settings / Technical / Email / Aliases | `mail.mail_alias_menu` | act_window: mail.alias | debug |  | ❌ missing |  |
| Settings / Technical / Email / Alias Domains | `mail.mail_alias_domain_menu` | act_window: mail.alias.domain | debug |  | ❌ missing |  |
| Settings / Technical / Email / Channels | `mail.discuss_channel_menu_settings` | act_window: discuss.channel | debug |  | ❌ missing |  |
| Settings / Technical / Email / Channels/Members | `mail.discuss_channel_member_menu` | act_window: discuss.channel.member | debug |  | ❌ missing |  |
| Settings / Technical / Email / Mail Gateway Allowed | `mail.mail_gateway_allowed_menu` | act_window: mail.gateway.allowed | debug |  | ❌ missing |  |
| Settings / Technical / Email / Snailmail Letters | `snailmail.menu_snailmail_letters` | act_window: snailmail.letter |  |  | ❌ missing |  |
| Settings / Technical / Email / Digest Emails | `digest.digest_menu` | act_window: digest.digest | base.group_erp_manager |  | ❌ missing |  |
| Settings / Technical / Email / Digest Tips | `digest.digest_tip_menu` | act_window: digest.tip | base.group_erp_manager |  | ❌ missing |  |
| Settings / Technical / Phone / SMS | `phone_validation.phone_menu_main` | folder |  | Settings / Technical / Phone / SMS → `folder` | ✅ exists |  |
| Settings / Technical / Phone / SMS / SMS | `sms.sms_sms_menu` | act_window: sms.sms |  |  | ❌ missing |  |
| Settings / Technical / Phone / SMS / SMS Templates | `sms.sms_template_menu` | act_window: sms.template |  |  | ❌ missing |  |
| Settings / Technical / Phone / SMS / Phone Blacklist | `phone_validation.phone_blacklist_menu` | act_window: phone.blacklist |  |  | ❌ missing |  |
| Settings / Technical / Mass Mailing | `mass_mailing.mailing_mailing_menu_technical` | folder |  |  | ❌ missing |  |
| Settings / Technical / Mass Mailing / Mailing Traces | `mass_mailing.menu_email_statistics` | act_window: mailing.trace |  |  | ❌ missing |  |
| Settings / Technical / Actions | `base.next_id_6` | folder |  | Settings / Technical / Actions → `folder` | ✅ exists |  |
| Settings / Technical / Actions / Actions | `base.menu_ir_sequence_actions` | act_window: ir.actions.actions |  |  | ❌ missing |  |
| Settings / Technical / Actions / Reports | `base.menu_ir_action_report` | act_window: ir.actions.report |  |  | ❌ missing |  |
| Settings / Technical / Actions / Window Actions | `base.menu_ir_action_window` | act_window: ir.actions.act_window |  |  | ❌ missing |  |
| Settings / Technical / Actions / Client Actions | `base.menu_ir_client_actions_report` | act_window: ir.actions.client |  |  | ❌ missing |  |
| Settings / Technical / Actions / Server Actions | `base.menu_server_action` | act_window: ir.actions.server |  | Settings / Technical / Actions / Server Actions → `technical:page:server-actions` | 🟡 partial | Menu terdaftar, halaman masih placeholder. |
| Settings / Technical / Actions / Embedded Actions | `base.menu_ir_embedded_action` | act_window: ir.embedded.actions |  |  | ❌ missing |  |
| Settings / Technical / Actions / Configuration Wizards | `base.menu_ir_actions_todo_form` | act_window: ir.actions.todo |  |  | ❌ missing |  |
| Settings / Technical / Actions / User-defined Defaults | `base.ir_default_menu` | act_window: ir.default |  |  | ❌ missing |  |
| Settings / Technical / IAP | `iap.iap_root_menu` | folder |  | Settings / Technical / IAP → `folder` | ✅ exists |  |
| Settings / Technical / IAP / IAP Accounts | `iap.iap_account_menu` | act_window: iap.account |  |  | ❌ missing |  |
| Settings / Technical / User Interface | `base.next_id_2` | folder |  | Settings / Technical / User Interface → `folder` | ✅ exists |  |
| Settings / Technical / User Interface / Menu Items | `base.menu_grant_menu_access` | act_window: ir.ui.menu |  |  | ❌ missing |  |
| Settings / Technical / User Interface / Onboardings | `onboarding.menu_onboarding` | act_window: onboarding.onboarding |  |  | ❌ missing |  |
| Settings / Technical / User Interface / Onboardings Steps | `onboarding.menu_onboarding_step` | act_window: onboarding.onboarding.step |  |  | ❌ missing |  |
| Settings / Technical / User Interface / Views | `base.menu_action_ui_view` | act_window: ir.ui.view |  | Settings / Technical / User Interface / Views → `technical:page:views` | 🟡 partial | Menu terdaftar, halaman masih placeholder. |
| Settings / Technical / User Interface / Customized Views | `base.menu_action_ui_view_custom` | act_window: ir.ui.view.custom |  |  | ❌ missing |  |
| Settings / Technical / User Interface / User-defined Filters | `base.menu_ir_filters` | act_window: ir.filters |  |  | ❌ missing |  |
| Settings / Technical / User Interface / Tours | `web_tour.menu_tour_action` | act_window: web_tour.tour |  |  | ❌ missing |  |
| Settings / Technical / Database Structure | `base.next_id_9` | folder |  | Settings / Technical / Database Structure → `folder` | ✅ exists |  |
| Settings / Technical / Database Structure / Decimal Accuracy | `base.menu_decimal_precision_form` | act_window: decimal.precision |  |  | ❌ missing |  |
| Settings / Technical / Database Structure / Assets | `base.menu_action_asset` | act_window: ir.asset |  |  | ❌ missing |  |
| Settings / Technical / Database Structure / Models | `base.ir_model_model_menu` | act_window: ir.model |  | Settings / Technical / Database Structure / Models → `technical:models` | ✅ exists |  |
| Settings / Technical / Database Structure / Fields | `base.ir_model_model_fields` | act_window: ir.model.fields |  | Settings / Technical / Database Structure / Fields → `technical:models` | ✅ exists |  |
| Settings / Technical / Database Structure / Fields Selection | `base.ir_model_model_fields_selection` | act_window: ir.model.fields.selection |  |  | ❌ missing |  |
| Settings / Technical / Database Structure / Model Constraints | `base.ir_model_constraint_menu` | act_window: ir.model.constraint | debug |  | ❌ missing |  |
| Settings / Technical / Database Structure / ManyToMany Relations | `base.ir_model_relation_menu` | act_window: ir.model.relation | debug |  | ❌ missing |  |
| Settings / Technical / Database Structure / Attachments | `base.menu_action_attachment` | act_window: ir.attachment |  | Settings / Technical / Database Structure / Attachments → `settings:storage` | ✅ exists |  |
| Settings / Technical / Database Structure / Logging | `base.ir_logging_all_menu` | act_window: ir.logging |  |  | ❌ missing |  |
| Settings / Technical / Database Structure / Profiling | `base.menu_ir_profile` | act_window: ir.profile |  |  | ❌ missing |  |
| Settings / Technical / Automation | `base.menu_automation` | folder |  | Settings / Technical / Automation → `folder` | ✅ exists |  |
| Settings / Technical / Automation / Scheduled Actions | `base.menu_ir_cron_act` | act_window: ir.cron |  |  | ❌ missing |  |
| Settings / Technical / Automation / Scheduled Actions Triggers | `base.ir_cron_trigger_menu` | act_window: ir.cron.trigger |  |  | ❌ missing |  |
| Settings / Technical / Reporting | `base.reporting_menuitem` | folder | debug | Settings / Technical / Reporting → `folder` | ✅ exists |  |
| Settings / Technical / Reporting / Paper Format | `base.paper_format_menuitem` | act_window: report.paperformat | debug |  | ❌ missing |  |
| Settings / Technical / Reporting / Reports | `base.reports_menuitem` | act_window: ir.actions.report | debug |  | ❌ missing |  |
| Settings / Technical / Sequences & Identifiers | `base.next_id_5` | folder | debug | Settings / Technical / Sequences & Identifiers → `folder` | ✅ exists |  |
| Settings / Technical / Sequences & Identifiers / External Identifiers | `base.ir_model_data_menu` | act_window: ir.model.data | debug |  | ❌ missing |  |
| Settings / Technical / Sequences & Identifiers / Sequences | `base.menu_ir_sequence_form` | act_window: ir.sequence |  |  | ❌ missing |  |
| Settings / Technical / Parameters | `base.menu_ir_property` | folder |  | Settings / Technical / Parameters → `folder` | ✅ exists |  |
| Settings / Technical / Parameters / System Parameters | `base.ir_config_menu` | act_window: ir.config_parameter |  | Settings / Technical / Parameters / System Parameters → `technical:model:ir.config_parameter` | ✅ exists |  |
| Settings / Technical / Security | `base.menu_security` | folder |  | Settings / Technical / Security → `folder` | ✅ exists |  |
| Settings / Technical / Security / Record Rules | `base.menu_action_rule` | act_window: ir.rule |  |  | ❌ missing |  |
| Settings / Technical / Security / Access Rights | `base.menu_ir_access_act` | act_window: ir.model.access |  | Settings / Technical / Security / Access Rights → `settings:groups` | ✅ exists |  |
| Settings / Technical / Security / User Devices | `base.menu_action_user_device` | act_window: res.device |  |  | ❌ missing |  |
| Settings / Technical / Privacy | `privacy_lookup.privacy_menu` | folder |  | Settings / Technical / Privacy → `folder` | ✅ exists |  |
| Settings / Technical / Privacy / Privacy Logs | `privacy_lookup.pricacy_log_menu` | act_window: privacy.log |  |  | ❌ missing |  |
| Settings / Technical / Resource | `resource.menu_resource_config` | folder |  | Settings / Technical / Resource → `folder` | ✅ exists |  |
| Settings / Technical / Resource / Working Schedules | `resource.menu_resource_calendar` | act_window: resource.calendar |  | Settings / Technical / Resource / Working Schedules → `technical:page:working-schedules` | 🟡 partial | Menu terdaftar, halaman masih placeholder. |
| Settings / Technical / Resource / Resource Time Off | `resource.menu_view_resource_calendar_leaves_search` | act_window: resource.calendar.leaves |  |  | ❌ missing |  |
| Settings / Technical / Resource / Resources | `resource.menu_resource_resource` | act_window: resource.resource |  |  | ❌ missing |  |
| Settings / Technical / Calendar | `calendar.menu_calendar_configuration` | folder | debug | Settings / Technical / Calendar → `folder` | ✅ exists |  |
| Settings / Technical / Calendar / Meeting Types | `calendar.menu_calendar_event_type` | act_window: calendar.event.type | debug |  | ❌ missing |  |
| Settings / Technical / Calendar / Calendar Alarm | `calendar.menu_calendar_alarm` | act_window: calendar.alarm | debug |  | ❌ missing |  |

## Surveys

| Menu referensi | xml id | Action referensi | Grup | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Surveys | `survey.menu_surveys` | folder | survey.group_survey_user |  | ❌ missing |  |
| Surveys / Surveys | `survey.menu_survey_form` | act_window: survey.survey |  |  | ❌ missing |  |
| Surveys / Participants | `survey.menu_survey_type_form1` | act_window: survey.user_input |  |  | ❌ missing |  |
| Surveys / Questions & Answers | `survey.survey_menu_questions` | folder |  |  | ❌ missing |  |
| Surveys / Questions & Answers / Questions | `survey.menu_survey_question_form1` | act_window: survey.question |  |  | ❌ missing |  |
| Surveys / Questions & Answers / Suggested Values | `survey.menu_survey_label_form1` | act_window: survey.question.answer |  |  | ❌ missing |  |
| Surveys / Questions & Answers / Detailed Answers | `survey.menu_survey_response_line_form` | act_window: survey.user_input.line |  |  | ❌ missing |  |

## Tests

| Menu referensi | xml id | Action referensi | Grup | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Tests | `base.menu_tests` | folder |  |  | ❌ missing |  |

## Time Off

| Menu referensi | xml id | Action referensi | Grup | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Time Off | `hr_holidays.menu_hr_holidays_root` | folder | base.group_user |  | ❌ missing |  |
| Time Off / My Time | `hr_holidays.menu_hr_holidays_my_leaves` | folder |  |  | ❌ missing |  |
| Time Off / My Time / Dashboard | `hr_holidays.hr_leave_menu_new_request` | act_window: hr.leave |  |  | ❌ missing |  |
| Time Off / My Time / My Time Off | `hr_holidays.hr_leave_menu_my` | act_window: hr.leave |  |  | ❌ missing |  |
| Time Off / My Time / My Allocations | `hr_holidays.menu_open_allocation` | act_window: hr.leave.allocation |  |  | ❌ missing |  |
| Time Off / Overview | `hr_holidays.menu_hr_holidays_dashboard` | act_window: hr.leave.report.calendar |  |  | ❌ missing |  |
| Time Off / Management | `hr_holidays.menu_hr_holidays_management` | folder | hr_holidays.group_hr_holidays_responsible |  | ❌ missing |  |
| Time Off / Management / Time Off | `hr_holidays.menu_open_department_leave_approve` | act_window: hr.leave |  |  | ❌ missing |  |
| Time Off / Management / Allocations | `hr_holidays.hr_holidays_menu_manager_approve_allocations` | act_window: hr.leave.allocation |  |  | ❌ missing |  |
| Time Off / Reporting | `hr_holidays.menu_hr_holidays_report` | folder | hr_holidays.group_hr_holidays_user |  | ❌ missing |  |
| Time Off / Reporting / by Employee | `hr_holidays.menu_hr_available_holidays_report_tree` | act_window: hr.leave |  |  | ❌ missing |  |
| Time Off / Reporting / by Type | `hr_holidays.menu_hr_holidays_summary_all` | act_window: hr.leave.report |  |  | ❌ missing |  |
| Time Off / Reporting / Balance | `hr_holidays.menu_hr_holidays_balance` | server:  | hr_holidays.group_hr_holidays_manager |  | ❌ missing |  |
| Time Off / Configuration | `hr_holidays.menu_hr_holidays_configuration` | folder | hr_holidays.group_hr_holidays_manager |  | ❌ missing |  |
| Time Off / Configuration / Time Off Types | `hr_holidays.hr_holidays_status_menu_configuration` | act_window: hr.leave.type | hr_holidays.group_hr_holidays_manager |  | ❌ missing |  |
| Time Off / Configuration / Accrual Plans | `hr_holidays.hr_holidays_accrual_menu_configuration` | act_window: hr.leave.accrual.plan | hr_holidays.group_hr_holidays_manager |  | ❌ missing |  |
| Time Off / Configuration / Public Holidays | `hr_holidays.hr_holidays_public_time_off_menu_configuration` | act_window: resource.calendar.leaves | hr_holidays.group_hr_holidays_manager |  | ❌ missing |  |
| Time Off / Configuration / Mandatory Days | `hr_holidays.hr_holidays_mandatory_day_menu_configuration` | act_window: hr.leave.mandatory.day | hr_holidays.group_hr_holidays_manager |  | ❌ missing |  |
| Time Off / Configuration / Activity Types | `hr_holidays.hr_holidays_menu_config_activity_type` | act_window: mail.activity.type | debug |  | ❌ missing |  |

## Timesheets

| Menu referensi | xml id | Action referensi | Grup | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Timesheets | `hr_timesheet.timesheet_menu_root` | folder | hr_timesheet.group_hr_timesheet_user |  | ❌ missing |  |
| Timesheets / Timesheets | `hr_timesheet.menu_hr_time_tracking` | folder | hr_timesheet.group_hr_timesheet_approver |  | ❌ missing |  |
| Timesheets / Timesheets / My Timesheets | `hr_timesheet.timesheet_menu_activity_mine` | act_window: account.analytic.line | hr_timesheet.group_hr_timesheet_approver |  | ❌ missing |  |
| Timesheets / Timesheets / All Timesheets | `hr_timesheet.timesheet_menu_activity_all` | act_window: account.analytic.line | hr_timesheet.group_hr_timesheet_approver |  | ❌ missing |  |
| Timesheets / My Timesheets | `hr_timesheet.timesheet_menu_activity_user` | act_window: account.analytic.line | hr_timesheet.group_hr_timesheet_user |  | ❌ missing |  |
| Timesheets / Reporting | `hr_timesheet.menu_timesheets_reports` | folder | hr_timesheet.group_hr_timesheet_approver |  | ❌ missing |  |
| Timesheets / Reporting / Timesheets | `hr_timesheet.menu_timesheets_reports_timesheet` | folder |  |  | ❌ missing |  |
| Timesheets / Reporting / Timesheets / By Employee | `hr_timesheet.menu_hr_activity_analysis` | act_window: timesheets.analysis.report | hr_timesheet.group_hr_timesheet_approver |  | ❌ missing |  |
| Timesheets / Reporting / Timesheets / By Project | `hr_timesheet.timesheet_menu_report_timesheet_by_project` | act_window: timesheets.analysis.report |  |  | ❌ missing |  |
| Timesheets / Reporting / Timesheets / By Task | `hr_timesheet.timesheet_menu_report_timesheet_by_task` | act_window: timesheets.analysis.report |  |  | ❌ missing |  |
| Timesheets / Reporting / Timesheets / By Billing Type | `sale_timesheet.menu_timesheet_billing_analysis` | act_window: timesheets.analysis.report |  |  | ❌ missing |  |
| Timesheets / Reporting / Timesheets / Attendance Analysis | `hr_timesheet_attendance.menu_hr_timesheet_attendance_report` | act_window: hr.timesheet.attendance.report |  |  | ❌ missing |  |
| Timesheets / Configuration | `hr_timesheet.hr_timesheet_menu_configuration` | act_window: res.config.settings | base.group_system |  | ❌ missing |  |

## To-do

| Menu referensi | xml id | Action referensi | Grup | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| To-do | `project_todo.menu_todo_todos` | act_window: project.task |  |  | ❌ missing |  |

## Website

| Menu referensi | xml id | Action referensi | Grup | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Website | `website.menu_website_configuration` | folder | base.group_user |  | ❌ missing |  |
| Website / Site | `website.menu_site` | folder |  |  | ❌ missing |  |
| Website / Site / Homepage | `website.menu_website_preview` | client: website_preview |  |  | ❌ missing |  |
| Website / Site / Menu Editor | `website.menu_edit_menu` | client: website_preview |  |  | ❌ missing |  |
| Website / Site / Content | `website.menu_content` | folder |  |  | ❌ missing |  |
| Website / Site / Content / Pages | `website.menu_website_pages_list` | act_window: website.page |  |  | ❌ missing |  |
| Website / Site / Content / Products | `website_sale.menu_product_pages` | act_window: product.template |  |  | ❌ missing |  |
| Website / Site / Content / Jobs | `website_hr_recruitment.menu_job_pages` | act_window: hr.job | hr_recruitment.group_hr_recruitment_interviewer |  | ❌ missing |  |
| Website / Site / Content / Technical Pages | `website.menu_website_technical_pages` | act_window: website.technical.page |  |  | ❌ missing |  |
| Website / Site / This page | `website.menu_current_page` | folder |  |  | ❌ missing |  |
| Website / Site / This page / Properties | `website.menu_page_properties` | client: website_preview |  |  | ❌ missing |  |
| Website / Site / This page / Optimize SEO | `website.menu_optimize_seo` | client: website_preview |  |  | ❌ missing |  |
| Website / Site / This page / Link Tracker | `website_links.menu_link_tracker` | client: website_preview |  |  | ❌ missing |  |
| Website / Site / This page / HTML / CSS Editor | `website.menu_ace_editor` | client: website_preview |  |  | ❌ missing |  |
| Website / Site / This page / Edit Menu | `website.custom_menu_edit_menu` | client: website_preview |  |  | ❌ missing |  |
| Website / eCommerce | `website_sale.menu_ecommerce` | folder | sales_team.group_sale_salesman |  | ❌ missing |  |
| Website / eCommerce / Orders | `website_sale.menu_orders` | folder |  |  | ❌ missing |  |
| Website / eCommerce / Orders / Orders | `website_sale.menu_orders_orders` | act_window: sale.order |  |  | ❌ missing |  |
| Website / eCommerce / Orders / Unpaid Orders | `website_sale.menu_orders_unpaid_orders` | act_window: sale.order |  |  | ❌ missing |  |
| Website / eCommerce / Orders / Abandoned Carts | `website_sale.menu_orders_abandoned_orders` | act_window: sale.order |  |  | ❌ missing |  |
| Website / eCommerce / Orders / Customers | `website_sale.menu_orders_customers` | act_window: res.partner |  |  | ❌ missing |  |
| Website / eCommerce / Products | `website_sale.menu_catalog` | folder |  |  | ❌ missing |  |
| Website / eCommerce / Products / Products | `website_sale.menu_catalog_products` | act_window: product.template |  |  | ❌ missing |  |
| Website / eCommerce / Products / Pricelists | `website_sale.menu_catalog_pricelists` | act_window: product.pricelist | product.group_product_pricelist |  | ❌ missing |  |
| Website / eCommerce / Products / eCommerce Categories | `website_sale.menu_catalog_categories` | act_window: product.public.category |  |  | ❌ missing |  |
| Website / eCommerce / Products / Attributes | `website_sale.menu_product_attribute_action` | act_window: product.attribute | product.group_product_variant |  | ❌ missing |  |
| Website / eCommerce / Products / Combo Choices | `website_sale.menu_product_combos` | act_window: product.combo |  |  | ❌ missing |  |
| Website / eCommerce / Products / Product Tags | `website_sale.product_catalog_product_tags` | act_window: product.tag |  |  | ❌ missing |  |
| Website / eCommerce / Products / Product Ribbons | `website_sale.product_catalog_product_ribbons` | act_window: product.ribbon |  |  | ❌ missing |  |
| Website / eCommerce / Products / Attribute Categories | `website_sale_comparison.menu_attribute_category_action` | act_window: product.attribute.category | debug |  | ❌ missing |  |
| Website / eCommerce / Loyalty | `website_sale_loyalty.menu_loyalty` | folder | sales_team.group_sale_manager |  | ❌ missing |  |
| Website / eCommerce / Loyalty / Discount & Loyalty | `website_sale_loyalty.menu_discount_loyalty_type_config` | act_window: loyalty.program |  |  | ❌ missing |  |
| Website / eCommerce / Loyalty / Gift cards & eWallet | `website_sale_loyalty.menu_gift_ewallet_type_config` | act_window: loyalty.program |  |  | ❌ missing |  |
| Website / Reporting | `website.menu_reporting` | folder |  |  | ❌ missing |  |
| Website / Reporting / Analytics | `website.menu_website_analytics` | server:  |  |  | ❌ missing |  |
| Website / Reporting / Online Sales | `website_sale.menu_report_sales` | act_window: sale.report | sales_team.group_sale_manager |  | ❌ missing |  |
| Website / Reporting / Visitors | `website.website_visitor_menu` | act_window: website.visitor |  |  | ❌ missing |  |
| Website / Reporting / Page Views | `website.menu_visitor_view_menu` | act_window: website.track |  |  | ❌ missing |  |
| Website / Configuration | `website.menu_website_global_configuration` | folder | base.group_system |  | ❌ missing |  |
| Website / Configuration / Settings | `website.menu_website_website_settings` | act_window: res.config.settings | base.group_system |  | ❌ missing |  |
| Website / Configuration / Websites | `website.menu_website_websites_list` | act_window: website | debug |  | ❌ missing |  |
| Website / Configuration / Apps | `website.menu_website_add_features` | act_window: ir.module.module | base.group_system |  | ❌ missing |  |
| Website / Configuration / Redirects | `website.menu_website_rewrite` | act_window: website.rewrite | debug |  | ❌ missing |  |
| Website / Configuration / Menus | `website.menu_website_menu_list` | act_window: website.menu | debug |  | ❌ missing |  |
| Website / Configuration / eCommerce | `website_sale.menu_ecommerce_settings` | folder |  |  | ❌ missing |  |
| Website / Configuration / eCommerce / Payment Providers | `website_sale.menu_ecommerce_payment_providers` | act_window: payment.provider |  |  | ❌ missing |  |
| Website / Configuration / eCommerce / Payment Methods | `website_sale.menu_ecommerce_payment_methods` | act_window: payment.method |  |  | ❌ missing |  |
| Website / Configuration / eCommerce / Payment Tokens | `website_sale.menu_ecommerce_payment_tokens` | act_window: payment.token | debug |  | ❌ missing |  |
| Website / Configuration / eCommerce / Payment Transactions | `website_sale.menu_ecommerce_payment_transactions` | act_window: payment.transaction | debug |  | ❌ missing |  |
| Website / Configuration / eCommerce / Delivery Methods | `website_sale.menu_ecommerce_delivery` | act_window: delivery.carrier |  |  | ❌ missing |  |
| Website / Configuration / eCommerce / Zip Prefix | `website_sale.menu_delivery_zip_prefix` | act_window: delivery.zip.prefix | debug |  | ❌ missing |  |
| Website / Configuration / eCommerce / Product Feeds | `website_sale.menu_product_feeds` | act_window: product.feed | website_sale.group_product_feed |  | ❌ missing |  |

## Enterprise (EE) → SAKA Prime

Kebijakan: **semua modul Enterprise referensi menjadi modul SAKA Prime** (`Edition = PRIME` di `MenuCatalog`, aktif dengan lisensi Prime). Instance referensi yang sama dipasangi addon Enterprise v19 (31 app: Accounting, Accounting Reports, Assets, Budget, Helpdesk, Sign, Planning, Documents, Knowledge, Shop Floor, Quality, PLM, MPS, Subscriptions, Rental, Approvals, Studio, Dashboards (edition), Payroll, Appraisals, Referrals, Appointments, Field Service, Marketing Automation, Barcode, Phone/VoIP, WhatsApp, Planning forecast, Timesheets grid, Coretax). Satu bridge (`account_asset_fleet`) dilewati karena versinya tidak cocok dengan image.

Catatan penting: di edisi EE, app **Invoicing berganti menjadi Accounting** — root `accountant.menu_accounting` mengambil alih seluruh menu Invoicing (CE) lalu menambah menu EE. SAKA memisahkannya: **Invoicing (CORE)** tetap ada untuk semua edisi, dan **Accounting (Prime)** berisi fitur akuntansi lanjutan.

App Prime yang sudah ada di SAKA saat ini: Accounting (struktur penuh: Customers/Vendors, Transactions, Assets, Closing & Lock Dates, Review, 16 laporan keuangan, konfigurasi), Manufacturing (MO dengan jurnal biaya produksi, Work Orders, Unbuild, BoM bertingkat/kit & by-product, Planning Gantt, MPS, OEE, Settings) + Shop Floor, Consolidation, Studio, SAKA Insight (dashboards), Coretax & Bank H2H, Helpdesk & Sign (Overview). Studio di referensi tidak punya menu (mode edit di toolbar), Consolidation tidak tersedia di folder Enterprise lokal.

### Ringkasan EE

| App (EE) | Menu | ✅ | 🟡 | ❌ | ➖ |
|---|---:|---:|---:|---:|---:|
| Appointments | 14 | 0 | 0 | 14 | 0 |
| Knowledge | 8 | 0 | 0 | 8 | 0 |
| Subscriptions | 22 | 0 | 0 | 22 | 0 |
| Rental | 14 | 0 | 0 | 14 | 0 |
| Accounting | 105 | 65 | 21 | 17 | 2 |
| Documents | 10 | 0 | 0 | 10 | 0 |
| Field Service | 21 | 0 | 0 | 21 | 0 |
| Planning | 17 | 0 | 0 | 17 | 0 |
| Helpdesk | 16 | 0 | 1 | 15 | 0 |
| Marketing Automation | 8 | 0 | 0 | 8 | 0 |
| Shop Floor | 2 | 1 | 1 | 0 | 0 |
| Quality | 18 | 0 | 0 | 18 | 0 |
| Barcode | 1 | 0 | 0 | 1 | 0 |
| PLM | 14 | 0 | 0 | 14 | 0 |
| Sign | 11 | 0 | 1 | 10 | 0 |
| Payroll | 34 | 0 | 0 | 34 | 0 |
| Appraisals | 15 | 0 | 0 | 15 | 0 |
| Referrals | 14 | 0 | 0 | 14 | 0 |
| Approvals | 12 | 0 | 0 | 12 | 0 |
| WhatsApp | 5 | 0 | 0 | 5 | 0 |
| Phone | 4 | 0 | 0 | 4 | 0 |
| *Menu EE di app CE* | 31 | 3 | 4 | 24 | 0 |

Untuk Accounting, baris "Menu CE" adalah menu Invoicing yang ikut pindah ke app Accounting; statusnya mengikuti padanan di SAKA Invoicing. Menu yang benar-benar baru di EE (lisensi OEEL) semuanya target Prime.

### Appointments (EE → Prime)

| Menu referensi | xml id | Edisi | Action referensi | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Appointments | `appointment.main_menu_appointments` | EE | act_window: appointment.type |  | ❌ missing | Target: SAKA Prime. |
| Appointments / Appointments | `appointment.appointment_type_menu` | EE | act_window: appointment.type |  | ❌ missing | Target: SAKA Prime. |
| Appointments / Shared Links | `appointment.menu_appointment_invite` | EE | act_window: appointment.invite |  | ❌ missing | Target: SAKA Prime. |
| Appointments / Schedule | `appointment.menu_appointment_schedule_resources` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Appointments / Schedule / Resources Bookings | `appointment.menu_appointment_schedule_resource_booking` | EE | server:  |  | ❌ missing | Target: SAKA Prime. |
| Appointments / Schedule / Staff Bookings | `appointment.menu_appointment_schedule_staff_appointment` | EE | server:  |  | ❌ missing | Target: SAKA Prime. |
| Appointments / Reporting | `appointment.menu_appointment_reporting` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Appointments / Reporting / Bookings | `appointment.menu_appointment_reporting_bookings` | EE | act_window: calendar.event |  | ❌ missing | Target: SAKA Prime. |
| Appointments / Reporting / Answers | `appointment.menu_appointment_reporting_answers` | EE | act_window: appointment.answer.input |  | ❌ missing | Target: SAKA Prime. |
| Appointments / Configuration | `appointment.appointment_menu_config` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Appointments / Configuration / Questions | `appointment.menu_appointment_questions` | EE | act_window: appointment.question |  | ❌ missing | Target: SAKA Prime. |
| Appointments / Configuration / Reminders | `appointment.menu_appointment_reminders` | EE | act_window: calendar.alarm |  | ❌ missing | Target: SAKA Prime. |
| Appointments / Configuration / Resources | `appointment.menu_appointment_resource` | EE | act_window: appointment.resource |  | ❌ missing | Target: SAKA Prime. |
| Appointments / Configuration / Resource Leaves | `appointment.menu_appointment_resource_leaves` | EE | server:  |  | ❌ missing | Target: SAKA Prime. |

### Knowledge (EE → Prime)

| Menu referensi | xml id | Edisi | Action referensi | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Knowledge | `knowledge.knowledge_menu_root` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Knowledge / Home | `knowledge.knowledge_menu_home` | EE | server:  |  | ❌ missing | Target: SAKA Prime. |
| Knowledge / Articles | `knowledge.knowledge_menu_article` | EE | act_window: knowledge.article |  | ❌ missing | Target: SAKA Prime. |
| Knowledge / Configuration | `knowledge.knowledge_menu_configuration` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Knowledge / Configuration / Members | `knowledge.knowledge_article_member_menu` | EE | act_window: knowledge.article.member |  | ❌ missing | Target: SAKA Prime. |
| Knowledge / Configuration / Favorites | `knowledge.knowledge_article_favorite_menu` | EE | act_window: knowledge.article.favorite |  | ❌ missing | Target: SAKA Prime. |
| Knowledge / Configuration / Trashed | `knowledge.knowledge_article_menu_trashed` | EE | act_window: knowledge.article |  | ❌ missing | Target: SAKA Prime. |
| Knowledge / Configuration / Stages | `knowledge.knowledge_article_stage_menu` | EE | act_window: knowledge.article.stage |  | ❌ missing | Target: SAKA Prime. |

### Subscriptions (EE → Prime)

| Menu referensi | xml id | Edisi | Action referensi | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Subscriptions | `sale_subscription.menu_sale_subscription_root` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Subscriptions / Subscriptions | `sale_subscription.menu_sale_subscription` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Subscriptions / Subscriptions / Subscriptions | `sale_subscription.menu_sale_subscription_action` | EE | act_window: sale.order |  | ❌ missing | Target: SAKA Prime. |
| Subscriptions / Subscriptions / Quotations | `sale_subscription.menu_sale_subscription_quotes` | EE | act_window: sale.order |  | ❌ missing | Target: SAKA Prime. |
| Subscriptions / Subscriptions / To Renew | `sale_subscription.menu_sale_subscription_pending` | EE | act_window: sale.order |  | ❌ missing | Target: SAKA Prime. |
| Subscriptions / Subscriptions / Upsells | `sale_subscription.menu_sale_subscription_upsell` | EE | act_window: sale.order |  | ❌ missing | Target: SAKA Prime. |
| Subscriptions / Subscriptions / Customers | `sale_subscription.menu_orders_customers` | EE | act_window: res.partner |  | ❌ missing | Target: SAKA Prime. |
| Subscriptions / Products | `sale_subscription.product_menu_catalog` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Subscriptions / Products / Products | `sale_subscription.menu_sale_subscription_product` | EE | act_window: product.template |  | ❌ missing | Target: SAKA Prime. |
| Subscriptions / Products / Pricelists | `sale_subscription.menu_sale_subscription_pricelist` | EE | act_window: product.pricelist |  | ❌ missing | Target: SAKA Prime. |
| Subscriptions / Reporting | `sale_subscription.menu_sale_subscription_report` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Subscriptions / Reporting / Subscriptions | `sale_subscription.menu_sale_subscription_analysis` | EE | act_window: sale.subscription.report |  | ❌ missing | Target: SAKA Prime. |
| Subscriptions / Reporting / Retention | `sale_subscription.menu_sale_subscription_report_cohort` | EE | act_window: sale.order |  | ❌ missing | Target: SAKA Prime. |
| Subscriptions / Reporting / MRR Breakdown | `sale_subscription.menu_sale_order_log_growth_report` | EE | act_window: sale.order.log.report |  | ❌ missing | Target: SAKA Prime. |
| Subscriptions / Reporting / MRR Timeline | `sale_subscription.menu_sale_order_log_analysis_report` | EE | act_window: sale.order.log.report |  | ❌ missing | Target: SAKA Prime. |
| Subscriptions / Configuration | `sale_subscription.menu_sale_subscription_config` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Subscriptions / Configuration / Settings | `sale_subscription.menu_sale_subscription_settings` | EE | act_window: res.config.settings |  | ❌ missing | Target: SAKA Prime. |
| Subscriptions / Configuration / Recurring Plans | `sale_subscription.menu_sale_subscription_plans` | EE | act_window: sale.subscription.plan |  | ❌ missing | Target: SAKA Prime. |
| Subscriptions / Configuration / Quotation Templates | `sale_subscription.menu_template_of_subscription` | EE | act_window: sale.order.template |  | ❌ missing | Target: SAKA Prime. |
| Subscriptions / Configuration / Close Reasons | `sale_subscription.menu_sale_subscription_close_reason_action` | EE | act_window: sale.order.close.reason |  | ❌ missing | Target: SAKA Prime. |
| Subscriptions / Configuration / Activity Types | `sale_subscription.subscription_menu_config_activity_type` | EE | act_window: mail.activity.type |  | ❌ missing | Target: SAKA Prime. |
| Subscriptions / Configuration / Activity Plans | `sale_subscription.mail_activity_plan_menu_config_subscription` | EE | act_window: mail.activity.plan |  | ❌ missing | Target: SAKA Prime. |

### Rental (EE → Prime)

| Menu referensi | xml id | Edisi | Action referensi | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Rental | `sale_renting.rental_menu_root` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Rental / Orders | `sale_renting.rental_order_menu` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Rental / Orders / Orders | `sale_renting.rental_orders_all` | EE | act_window: sale.order |  | ❌ missing | Target: SAKA Prime. |
| Rental / Orders / Customers | `sale_renting.menu_orders_customers` | EE | act_window: res.partner |  | ❌ missing | Target: SAKA Prime. |
| Rental / Orders / To Do Today | `sale_renting.rental_orders_today` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Rental / Orders / To Do Today / Pickup | `sale_renting.rental_orders_pickup` | EE | act_window: sale.order |  | ❌ missing | Target: SAKA Prime. |
| Rental / Orders / To Do Today / Return | `sale_renting.rental_orders_return` | EE | act_window: sale.order |  | ❌ missing | Target: SAKA Prime. |
| Rental / Schedule | `sale_renting.menu_rental_schedule` | EE | act_window: sale.order.line |  | ❌ missing | Target: SAKA Prime. |
| Rental / Products | `sale_renting.menu_rental_products` | EE | act_window: product.template |  | ❌ missing | Target: SAKA Prime. |
| Rental / Reporting | `sale_renting.menu_rental_reporting` | EE | act_window: sale.rental.report |  | ❌ missing | Target: SAKA Prime. |
| Rental / Configuration | `sale_renting.menu_rental_config` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Rental / Configuration / Settings | `sale_renting.menu_rental_settings` | EE | act_window: res.config.settings |  | ❌ missing | Target: SAKA Prime. |
| Rental / Configuration / Rental periods | `sale_renting.menu_sale_renting_periods` | EE | act_window: sale.temporal.recurrence |  | ❌ missing | Target: SAKA Prime. |
| Rental / Configuration / Quotation Templates | `sale_management_renting.menu_quotation_template` | EE | act_window: sale.order.template |  | ❌ missing | Target: SAKA Prime. |

### Accounting (EE → Prime)

| Menu referensi | xml id | Edisi | Action referensi | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Accounting | `accountant.menu_accounting` | EE | folder | Accounting → `app:accounting` | ✅ exists |  |
| Accounting / Dashboard | `account.menu_board_journal_1` | CE | act_window: account.journal | Accounting / Dashboard → `accounting:dashboard` | 🟡 partial | Dashboard Prime (KPI akuntansi), bukan kartu per jurnal. |
| Accounting / Customers | `account.menu_finance_receivables` | CE | folder | Accounting / Customers → `folder` | ✅ exists |  |
| Accounting / Customers / Invoices | `account.menu_action_move_out_invoice_type` | CE | act_window: account.move | Accounting / Customers / Invoices → `accounting:inv/customer` | ✅ exists |  |
| Accounting / Customers / Credit Notes | `account.menu_action_move_out_refund_type` | CE | act_window: account.move | Accounting / Customers / Credit Notes → `accounting:inv/customer_refund` | ✅ exists |  |
| Accounting / Customers / Payments | `account.menu_action_account_payments_receivable` | CE | act_window: account.payment | Accounting / Customers / Payments → `accounting:inv/payments_in` | ✅ exists |  |
| Accounting / Customers / Products | `account.product_product_menu_sellable` | CE | act_window: product.template | Accounting / Customers / Products → `inventory:products` | ✅ exists |  |
| Accounting / Customers / Customers | `account.menu_account_customer` | CE | act_window: res.partner | Accounting / Customers / Customers → `app:crm` | ✅ exists |  |
| Accounting / Vendors | `account.menu_finance_payables` | CE | folder | Accounting / Vendors → `folder` | ✅ exists |  |
| Accounting / Vendors / Bills | `account.menu_action_move_in_invoice_type` | CE | act_window: account.move | Accounting / Vendors / Bills → `accounting:inv/vendor` | ✅ exists |  |
| Accounting / Vendors / Refunds | `account.menu_action_move_in_refund_type` | CE | act_window: account.move | Accounting / Vendors / Refunds → `accounting:inv/vendor_refund` | ✅ exists |  |
| Accounting / Vendors / Payments | `account.menu_action_account_payments_payable` | CE | act_window: account.payment | Accounting / Vendors / Payments → `accounting:inv/payments_out` | ✅ exists |  |
| Accounting / Vendors / Employee Expenses | `hr_expense.menu_hr_expense_account_employee_expenses` | CE | act_window: hr.expense |  | ❌ missing | Butuh modul Expenses/HR (belum ada di SAKA). |
| Accounting / Vendors / Products | `account.product_product_menu_purchasable` | CE | act_window: product.template | Accounting / Vendors / Products → `inventory:products` | ✅ exists |  |
| Accounting / Vendors / Vendors | `account.menu_account_supplier` | CE | act_window: res.partner | Accounting / Vendors / Vendors → `app:crm` | ✅ exists |  |
| Accounting / Accounting | `account.menu_finance_entries` | CE | folder | Accounting / Accounting → `folder` | ✅ exists |  |
| Accounting / Accounting / Transactions | `account.account_transactions_menu` | CE | folder | Accounting / Accounting / Transactions → `folder` | ✅ exists |  |
| Accounting / Accounting / Transactions / Journal Entries | `account.menu_action_move_journal_line_form` | CE | act_window: account.move | Accounting / Accounting / Transactions / Journal Entries → `accounting:journals` | ✅ exists |  |
| Accounting / Accounting / Transactions / Analytic Items | `account.menu_action_analytic_lines_tree` | CE | act_window: account.analytic.line |  | ❌ missing | Belum ada analytic line pada journal item. |
| Accounting / Accounting / Transactions / Analytic Budget | `account_budget.menu_act_budget_analytic_view` | EE | act_window: budget.analytic | Accounting / Accounting / Transactions / Analytic Budget → `technical:model:account.budget?budget_type=ANALYTIC` | 🟡 partial | Budget + baris per akun; aktual dihitung di Budget Report. |
| Accounting / Accounting / Assets & Liabilities | `accountant.account_assets_liabilities_menu` | EE | folder | Accounting / Accounting / Assets & Liabilities → `folder` | ✅ exists |  |
| Accounting / Accounting / Assets & Liabilities / Assets | `account_asset.menu_action_account_asset_form` | EE | act_window: account.asset | Accounting / Accounting / Assets & Liabilities / Assets → `technical:model:account.asset?state=DRAFT,OPEN,CLOSE` | 🟡 partial | Aset dengan Confirm + Post Depreciation (jurnal otomatis), metode garis lurus / saldo menurun. |
| Accounting / Accounting / Assets & Liabilities / Fleet | `accountant_fleet.menu_action_audit_inventory_fleet` | EE | act_window: fleet.vehicle |  | ❌ missing | Target Prime; butuh app Fleet. |
| Accounting / Accounting / Closing | `account.account_closing_menu` | CE | folder | Accounting / Accounting / Closing → `folder` | ✅ exists |  |
| Accounting / Accounting / Closing / Reconcile | `account_accountant.menu_account_reconcile` | EE | act_window: account.move.line | Accounting / Accounting / Closing / Reconcile → `accounting:report/reconcile` | 🟡 partial | Daftar open items (invoice/bill belum lunas) per partner; pelunasan lewat Register Payment, belum ada widget rekonsiliasi bank. |
| Accounting / Accounting / Closing / Tax Returns | `account_reports.menu_action_account_return` | EE | server:  | Accounting / Accounting / Closing / Tax Returns → `accounting:report/tax-returns` | 🟡 partial | SPT Masa PPN per bulan dihitung dari faktur, status ikut Tax Lock Date; belum ada alur submit/lampiran. |
| Accounting / Accounting / Closing / Lock Dates… | `account_accountant.menu_action_change_lock_date` | EE | act_window: account.change.lock.date | Accounting / Accounting / Closing / Lock Dates → `accounting:lock-dates` | ✅ exists |  |
| Accounting / Accounting / Closing / Secure Entries | `account.menu_action_secure_entries` | CE | act_window: account.secure.entries.wizard |  | ❌ missing | Debug-only wizard hash/lock entries. |
| Accounting / Review | `account.account_audit_menu` | CE | folder | Accounting / Review → `folder` | ✅ exists |  |
| Accounting / Review / Control | `account.account_audit_control_menu` | CE | folder | Accounting / Review / Control → `folder` | ✅ exists |  |
| Accounting / Review / Control / Journal Items | `account.menu_action_account_moves_all` | CE | act_window: account.move.line | Accounting / Review / Control / Journal Items → `accounting:journal-items` | ✅ exists | Journal items dari journal entries (read-only). |
| Accounting / Review / Control / Journal Audit | `account_reports.menu_action_account_report_ja` | EE | client: account_report | Accounting / Review / Control / Journal Audit → `accounting:report/journal-audit` | 🟡 partial | Dikelompokkan per jenis dokumen sumber (INV, BILL, DO, GR, JRN). |
| Accounting / Review / Audit | `account_reports.account_audit_working_file_menu` | EE | folder |  | ❌ missing | Target Prime; alur audit (working files) butuh Documents/Knowledge. |
| Accounting / Review / Audit / Working Files | `account_reports.menu_action_working_files` | EE | act_window: account.return |  | ❌ missing | Target Prime; butuh Documents. |
| Accounting / Review / Audit / Annual Report | `accountant_knowledge.menu_action_accountant_audit_report` | EE | act_window: audit.report |  | ❌ missing | Target Prime; butuh Knowledge. |
| Accounting / Review / Inventory | `account_reports.account_audit_inventory_entries_menu` | EE | folder | Accounting / Review / Inventory → `folder` | ✅ exists |  |
| Accounting / Review / Inventory / Inventory Valuation | `stock_accountant.menu_action_stock_account_report_stock_valuation` | EE | client: stock_valuation_report | Accounting / Review / Inventory / Inventory Valuation → `accounting:report/inventory-valuation` | 🟡 partial | Nilai stok saat ini vs saldo akun Persediaan; belum historis per tanggal. |
| Accounting / Review / Inventory / Depreciation Schedule | `account_asset.menu_action_account_report_assets` | EE | client: account_report | Accounting / Review / Inventory / Depreciation Schedule → `accounting:report/depreciation-schedule` | ✅ exists |  |
| Accounting / Review / Regularization Entries | `account_reports.account_audit_regularization_entries_menu` | EE | folder |  | ❌ missing | Target Prime; menunggu multi-currency & deferral. |
| Accounting / Review / Regularization Entries / Currencies | `account_reports.menu_action_account_report_multicurrency_revaluation` | EE | client: account_report |  | ❌ missing | Target Prime; transaksi SAKA masih IDR saja (belum ada selisih kurs). |
| Accounting / Review / Regularization Entries / Deferred Revenues | `account_reports.menu_action_account_report_deferred_revenue` | EE | client: account_report |  | ❌ missing | Target Prime; baris invoice belum punya tanggal mulai/akhir deferral. |
| Accounting / Review / Regularization Entries / Deferred Expenses | `account_reports.menu_action_account_report_deferred_expense` | EE | client: account_report |  | ❌ missing | Target Prime; baris bill belum punya tanggal mulai/akhir deferral. |
| Accounting / Review / Logs | `account.account_logs_menu` | CE | folder | Accounting / Review / Logs → `folder` | ✅ exists |  |
| Accounting / Review / Logs / Audit Trail | `account.account_audit_trail_menu` | CE | act_window: mail.message | Accounting / Review / Logs / Audit Trail → `technical:model:saka.audit.log` | ✅ exists | Audit log SAKA (saka.audit.log). |
| Accounting / Reporting | `account.menu_finance_reports` | CE | folder | Accounting / Reporting → `folder` | ✅ exists |  |
| Accounting / Reporting / Statement Reports | `account.account_reports_legal_statements_menu` | CE | folder | Accounting / Reporting / Statement Reports → `folder` | ✅ exists |  |
| Accounting / Reporting / Statement Reports / Balance Sheet | `account_reports.menu_action_account_report_balance_sheet` | EE | client: account_report | Accounting / Reporting / Statement Reports / Balance Sheet → `accounting:report/balance-sheet` | ✅ exists |  |
| Accounting / Reporting / Statement Reports / Profit and Loss | `account_reports.menu_action_account_report_profit_and_loss` | EE | client: account_report | Accounting / Reporting / Statement Reports / Profit and Loss → `accounting:report/profit-loss` | ✅ exists |  |
| Accounting / Reporting / Statement Reports / Cash Flow Statement | `account_reports.menu_action_account_report_cash_flow` | EE | client: account_report | Accounting / Reporting / Statement Reports / Cash Flow Statement → `accounting:report/cash-flow` | ✅ exists |  |
| Accounting / Reporting / Ledgers | `account_reports.account_reports_audit_menu` | EE | folder | Accounting / Reporting / Ledgers → `folder` | ✅ exists |  |
| Accounting / Reporting / Ledgers / Trial Balance | `account_reports.menu_action_account_report_coa` | EE | client: account_report | Accounting / Reporting / Ledgers / Trial Balance → `accounting:report/trial-balance` | ✅ exists |  |
| Accounting / Reporting / Ledgers / General Ledger | `account_reports.menu_action_account_report_general_ledger` | EE | client: account_report | Accounting / Reporting / Ledgers / General Ledger → `accounting:report/general-ledger` | ✅ exists |  |
| Accounting / Reporting / Partner Reports | `account.account_reports_partners_reports_menu` | CE | folder | Accounting / Reporting / Partner Reports → `folder` | ✅ exists |  |
| Accounting / Reporting / Partner Reports / Partner Ledger | `account_reports.menu_action_account_report_partner_ledger` | EE | client: account_report | Accounting / Reporting / Partner Reports / Partner Ledger → `accounting:report/partner-ledger` | ✅ exists |  |
| Accounting / Reporting / Partner Reports / Aged Receivable | `account_reports.menu_action_account_report_aged_receivable` | EE | client: account_report | Accounting / Reporting / Partner Reports / Aged Receivable → `accounting:report/aged-receivable` | ✅ exists |  |
| Accounting / Reporting / Partner Reports / Aged Payable | `account_reports.menu_action_account_report_aged_payable` | EE | client: account_report | Accounting / Reporting / Partner Reports / Aged Payable → `accounting:report/aged-payable` | ✅ exists |  |
| Accounting / Reporting / Taxes & Fiscal | `account.account_reports_taxes_and_fiscal_menu` | CE | folder | Accounting / Reporting / Taxes & Fiscal → `folder` | ✅ exists |  |
| Accounting / Reporting / Taxes & Fiscal / Tax Report | `account_reports.menu_action_account_report_gt` | EE | client: account_report | Accounting / Reporting / Taxes & Fiscal / Tax Report → `accounting:report/tax-report` | 🟡 partial | Dari faktur terposting, per tarif PPN. |
| Accounting / Reporting / Taxes & Fiscal / Fiscal Report | `account_fiscal_categories.menu_action_account_fiscal_report` | EE | client: account_report |  | ❌ missing | Target Prime; laporan per Fiscal Category (master data sudah ada). |
| Accounting / Reporting / Taxes & Fiscal / 1099 Report… | `l10n_us_1099.menu_action_view_l10n_us_1099_wizard` | EE | act_window: l10n_us_1099.wizard |  | ➖ n/a | Lokalisasi Amerika (ikut terpasang otomatis) — tidak relevan untuk SAKA. |
| Accounting / Reporting / Management | `account.account_reports_management_menu` | CE | folder | Accounting / Reporting / Management → `folder` | ✅ exists |  |
| Accounting / Reporting / Management / Invoice Analysis | `account.menu_action_account_invoice_report_all` | CE | act_window: account.invoice.report | Accounting / Reporting / Management / Invoice Analysis → `accounting:inv/analysis` | ✅ exists |  |
| Accounting / Reporting / Management / Analytic Report | `account.menu_action_analytic_reporting` | CE | act_window: account.analytic.line |  | ❌ missing | Belum ada analytic line. |
| Accounting / Reporting / Management / Executive Summary | `account_reports.menu_action_account_report_exec_summary` | EE | client: account_report | Accounting / Reporting / Management / Executive Summary → `accounting:report/executive-summary` | ✅ exists |  |
| Accounting / Reporting / Management / Budget Report | `account_budget.budget_report_menu` | EE | act_window: budget.report | Accounting / Reporting / Management / Budget Report → `accounting:report/budget-report` | ✅ exists |  |
| Accounting / Configuration | `account.menu_finance_configuration` | CE | folder | Accounting / Configuration → `folder` | ✅ exists |  |
| Accounting / Configuration / Settings | `account.menu_account_config` | CE | act_window: res.config.settings | Accounting / Configuration / Settings → `settings:invoicing` | ✅ exists |  |
| Accounting / Configuration / Accounting | `account.account_account_menu` | CE | folder | Accounting / Configuration / Accounting → `folder` | ✅ exists |  |
| Accounting / Configuration / Accounting / Chart of Accounts | `account.menu_action_account_form` | CE | act_window: account.account | Accounting / Configuration / Accounting / Chart of Accounts → `accounting:coa` | ✅ exists |  |
| Accounting / Configuration / Accounting / Taxes | `account.menu_action_tax_form` | CE | act_window: account.tax | Accounting / Configuration / Accounting / Taxes → `technical:model:account.tax` | ✅ exists | Master data pajak; tarif invoice masih dari setting/produk. |
| Accounting / Configuration / Accounting / Journals | `account.menu_action_account_journal_form` | CE | act_window: account.journal | Accounting / Configuration / Accounting / Journals → `technical:model:account.journal` | ✅ exists | Master data jurnal; posting masih memakai jurnal bawaan. |
| Accounting / Configuration / Accounting / Reporting | `account.account_report_folder` | CE | folder |  | ❌ missing | Folder kosong di edisi CE. |
| Accounting / Configuration / Accounting / Currencies | `account.menu_action_currency_form` | CE | act_window: res.currency | Accounting / Configuration / Accounting / Currencies → `technical:model:res.currency` | ✅ exists | Master data kurs; transaksi masih IDR. |
| Accounting / Configuration / Accounting / Fiscal Positions | `account.menu_action_account_fiscal_position_form` | CE | act_window: account.fiscal.position | Accounting / Configuration / Accounting / Fiscal Positions → `technical:model:account.fiscal.position` | ✅ exists | Master data; pemetaan pajak teks. |
| Accounting / Configuration / Accounting / Multi-Ledger | `account.menu_action_account_journal_group_list` | CE | act_window: account.journal.group | Accounting / Configuration / Accounting / Multi-Ledger → `technical:model:account.journal.group` | ✅ exists | Master data. |
| Accounting / Configuration / Accounting / Tax Groups | `account.menu_action_tax_group` | CE | act_window: account.tax.group | Accounting / Configuration / Accounting / Tax Groups → `technical:model:account.tax.group` | ✅ exists | Master data. |
| Accounting / Configuration / Accounting / Tax Units | `account_reports.menu_view_tax_units` | EE | act_window: account.tax.unit | Accounting / Configuration / Accounting / Tax Units → `technical:model:account.tax.unit` | 🟡 partial | Master data. |
| Accounting / Configuration / Accounting / Cash Roundings | `account.menu_action_rounding_form_view` | CE | act_window: account.cash.rounding | Accounting / Configuration / Accounting / Cash Roundings → `technical:model:account.cash.rounding` | ✅ exists | Master data; belum dipakai di invoice. |
| Accounting / Configuration / Accounting / Account Tags | `account_accountant.account_tag_menu` | EE | act_window: account.account.tag | Accounting / Configuration / Accounting / Account Tags → `technical:model:account.account.tag` | 🟡 partial | Master data. |
| Accounting / Configuration / Accounting / Account Groups | `account_accountant.menu_account_group` | EE | act_window: account.group | Accounting / Configuration / Accounting / Account Groups → `technical:model:account.group` | 🟡 partial | Master data (diisi grup per prefix kode); laporan memakai prefix kode akun. |
| Accounting / Configuration / Accounting / Fiscal Years | `account_accountant.menu_account_fiscal_year` | EE | act_window: account.fiscal.year | Accounting / Configuration / Accounting / Fiscal Years → `technical:model:account.fiscal.year` | 🟡 partial | Master data; filter laporan memakai tahun kalender. |
| Accounting / Configuration / Accounting / Accounting Reports | `account_reports.menu_action_account_report_tree` | EE | act_window: account.report | Accounting / Configuration / Accounting / Accounting Reports → `technical:model:account.report` | 🟡 partial | Daftar laporan bawaan SAKA (bukan editor baris laporan). |
| Accounting / Configuration / Accounting / Horizontal Groups | `account_reports.menu_action_account_report_horizontal_groups` | EE | act_window: account.report.horizontal.group | Accounting / Configuration / Accounting / Horizontal Groups → `technical:model:account.report.horizontal.group` | 🟡 partial | Master data; belum dipakai untuk kolom laporan. |
| Accounting / Configuration / Accounting / Checks | `account_reports.menu_action_return_check_templates` | EE | act_window: account.return.check.template | Accounting / Configuration / Accounting / Checks → `technical:model:account.return.check.template` | 🟡 partial | Master data checklist. |
| Accounting / Configuration / Accounting / 1099 Boxes | `l10n_us_1099.box_1099_menu` | EE | act_window: l10n_us.1099_box |  | ➖ n/a | Lokalisasi Amerika (ikut terpasang otomatis) — tidak relevan untuk SAKA. |
| Accounting / Configuration / Accounting / Fiscal Categories | `account_fiscal_categories.menu_action_account_fiscal_category_list` | EE | act_window: account.fiscal.category | Accounting / Configuration / Accounting / Fiscal Categories → `technical:model:account.fiscal.category` | 🟡 partial | Master data. |
| Accounting / Configuration / Accounting / Asset Models | `account_asset.menu_action_account_asset_model_form` | EE | act_window: account.asset | Accounting / Configuration / Accounting / Asset Models → `technical:model:account.asset?state=MODEL` | 🟡 partial | Model aset (state=MODEL) mengisi akun & metode saat Confirm. |
| Accounting / Configuration / Accounting / Return Types | `account_reports.menu_action_return_types` | EE | act_window: account.return.type | Accounting / Configuration / Accounting / Return Types → `technical:model:account.return.type` | 🟡 partial | Master data jenis SPT. |
| Accounting / Configuration / Accounting / Financial Budgets | `account_reports.menu_action_account_report_budget_tree` | EE | act_window: account.report.budget | Accounting / Configuration / Accounting / Financial Budgets → `technical:model:account.budget?budget_type=FINANCIAL` | 🟡 partial | Model budget yang sama (tipe Financial). |
| Accounting / Configuration / Accounting / Online Synchronization | `account_online_synchronization.menu_action_online_link_account` | EE | act_window: account.online.link | Accounting / Configuration / Accounting / Online Synchronization → `technical:model:account.online.link` | 🟡 partial | Master data koneksi bank; sinkronisasi lewat konektor Bank H2H Prime. |
| Accounting / Configuration / Invoicing | `account.account_invoicing_menu` | CE | folder | Accounting / Configuration / Invoicing → `folder` | ✅ exists |  |
| Accounting / Configuration / Invoicing / Payment Terms | `account.menu_action_payment_term_form` | CE | act_window: account.payment.term | Accounting / Configuration / Invoicing / Payment Terms → `technical:model:account.payment.term` | ✅ exists | Master data; jatuh tempo masih dari hari termin partner. |
| Accounting / Configuration / Invoicing / Follow-up Levels | `account_followup.account_followup_menu` | EE | act_window: account_followup.followup.line | Accounting / Configuration / Invoicing / Follow-up Levels → `technical:model:account_followup.followup.line` | 🟡 partial | Master data level follow-up; belum mengirim email otomatis. |
| Accounting / Configuration / Invoicing / Incoterms | `account.menu_action_incoterm_open` | CE | act_window: account.incoterms | Accounting / Configuration / Invoicing / Incoterms → `technical:model:account.incoterms` | ✅ exists | Master data Incoterms 2020. |
| Accounting / Configuration / Invoicing / Product Categories | `account.menu_product_product_categories` | CE | act_window: product.category | Accounting / Configuration / Invoicing / Product Categories → `technical:model:product.category` | ✅ exists |  |
| Accounting / Configuration / Assets and Revenues | `account_asset.menu_finance_config_assets` | EE | folder |  | ❌ missing | Folder kosong di referensi. |
| Accounting / Configuration / Online Payments | `account.root_payment_menu` | CE | folder | Accounting / Configuration / Online Payments → `folder` | ✅ exists |  |
| Accounting / Configuration / Online Payments / Payment Providers | `account_payment.payment_provider_menu` | CE | act_window: payment.provider | Accounting / Configuration / Online Payments / Payment Providers → `technical:model:payment.provider` | ✅ exists | Master data provider; belum ada payment link online. |
| Accounting / Configuration / Online Payments / Payment Methods | `account_payment.payment_method_menu` | CE | act_window: payment.method | Accounting / Configuration / Online Payments / Payment Methods → `technical:model:payment.method` | ✅ exists | Master data metode bayar. |
| Accounting / Configuration / Online Payments / Payment Tokens | `account_payment.payment_token_menu` | CE | act_window: payment.token |  | ❌ missing | Debug-only; belum ada payment online. |
| Accounting / Configuration / Online Payments / Payment Transactions | `account_payment.payment_transaction_menu` | CE | act_window: payment.transaction |  | ❌ missing | Debug-only; belum ada payment online. |
| Accounting / Configuration / Analytic Accounting | `account.menu_analytic_accounting` | CE | folder | Accounting / Configuration / Analytic Accounting → `folder` | ✅ exists |  |
| Accounting / Configuration / Analytic Accounting / Analytic Distribution Models | `account.menu_analytic__distribution_model` | CE | act_window: account.analytic.distribution.model | Accounting / Configuration / Analytic Accounting / Analytic Distribution Models → `technical:model:account.analytic.distribution.model` | ✅ exists | Master data. |
| Accounting / Configuration / Analytic Accounting / Analytic Accounts | `account.account_analytic_def_account` | CE | act_window: account.analytic.account | Accounting / Configuration / Analytic Accounting / Analytic Accounts → `technical:model:account.analytic.account` | ✅ exists | Master data. |
| Accounting / Configuration / Analytic Accounting / Analytic Plans | `account.account_analytic_plan_menu` | CE | act_window: account.analytic.plan | Accounting / Configuration / Analytic Accounting / Analytic Plans → `technical:model:account.analytic.plan` | ✅ exists | Master data. |

### Documents (EE → Prime)

| Menu referensi | xml id | Edisi | Action referensi | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Documents | `documents.menu_root` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Documents / Documents | `documents.dashboard` | EE | client: document_action_preference |  | ❌ missing | Target: SAKA Prime. |
| Documents / Configuration | `documents.Config` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Documents / Configuration / Settings | `documents.settings_menu` | EE | act_window: res.config.settings |  | ❌ missing | Target: SAKA Prime. |
| Documents / Configuration / Spreadsheet Templates | `documents_spreadsheet.menu_technical_spreadsheet_template` | EE | act_window: spreadsheet.template |  | ❌ missing | Target: SAKA Prime. |
| Documents / Configuration / Structure | `documents.structure` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Documents / Configuration / Structure / Tags | `documents.category_menu` | EE | act_window: documents.tag |  | ❌ missing | Target: SAKA Prime. |
| Documents / Configuration / Activities | `documents.mail_activities` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Documents / Configuration / Activities / Activity Types | `documents.mail_activity_type_menu` | EE | act_window: mail.activity.type |  | ❌ missing | Target: SAKA Prime. |
| Documents / Configuration / Activities / Activity Plans | `documents.mail_activity_plan_menu` | EE | act_window: mail.activity.plan |  | ❌ missing | Target: SAKA Prime. |

### Field Service (EE → Prime)

| Menu referensi | xml id | Edisi | Action referensi | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Field Service | `industry_fsm.fsm_menu_root` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Field Service / My Tasks | `industry_fsm.fsm_tasks_menu` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Field Service / My Tasks / Tasks | `industry_fsm.fsm_menu_tasks_kanban` | EE | server:  |  | ❌ missing | Target: SAKA Prime. |
| Field Service / My Tasks / Map | `industry_fsm.fsm_menu_tasks_map` | EE | server:  |  | ❌ missing | Target: SAKA Prime. |
| Field Service / All Tasks | `industry_fsm.fsm_menu_all_tasks_root` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Field Service / All Tasks / All Tasks | `industry_fsm.fsm_menu_all_tasks_todo` | EE | server:  |  | ❌ missing | Target: SAKA Prime. |
| Field Service / All Tasks / To Schedule | `industry_fsm.fsm_menu_all_tasks_schedule` | EE | server:  |  | ❌ missing | Target: SAKA Prime. |
| Field Service / Planning | `industry_fsm.fsm_menu_planning` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Field Service / Planning / By User | `industry_fsm.project_task_menu_planning_by_user_fsm` | EE | server:  |  | ❌ missing | Target: SAKA Prime. |
| Field Service / Planning / By Project | `industry_fsm.project_task_menu_planning_by_project_fsm` | EE | server:  |  | ❌ missing | Target: SAKA Prime. |
| Field Service / Planning / By Location | `industry_fsm.project_task_menu_planning_by_location_fsm` | EE | server:  |  | ❌ missing | Target: SAKA Prime. |
| Field Service / Reporting | `industry_fsm.fsm_menu_reporting` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Field Service / Reporting / Tasks Analysis | `industry_fsm.fsm_menu_reporting_task_analysis` | EE | act_window: report.project.task.user.fsm |  | ❌ missing | Target: SAKA Prime. |
| Field Service / Reporting / Customer Ratings | `industry_fsm.fsm_menu_reporting_customer_ratings` | EE | act_window: rating.rating |  | ❌ missing | Target: SAKA Prime. |
| Field Service / Configuration | `industry_fsm.fsm_menu_settings` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Field Service / Configuration / Settings | `industry_fsm.fsm_menu_settings_res_config` | EE | act_window: res.config.settings |  | ❌ missing | Target: SAKA Prime. |
| Field Service / Configuration / Projects | `industry_fsm.fsm_menu_settings_project` | EE | act_window: project.project |  | ❌ missing | Target: SAKA Prime. |
| Field Service / Configuration / Stages | `industry_fsm.fsm_menu_settings_stage` | EE | act_window: project.task.type |  | ❌ missing | Target: SAKA Prime. |
| Field Service / Configuration / Tags | `industry_fsm.menu_project_tags_act` | EE | act_window: project.tags |  | ❌ missing | Target: SAKA Prime. |
| Field Service / Configuration / Activity Types | `industry_fsm.fsm_menu_config_activity_type` | EE | act_window: mail.activity.type |  | ❌ missing | Target: SAKA Prime. |
| Field Service / Configuration / Activity Plans | `industry_fsm.mail_activity_plan_menu_config_task` | EE | act_window: mail.activity.plan |  | ❌ missing | Target: SAKA Prime. |

### Planning (EE → Prime)

| Menu referensi | xml id | Edisi | Action referensi | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Planning | `planning.planning_menu_root` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Planning / Schedule | `planning.planning_menu_schedule` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Planning / Schedule / By Resource | `planning.planning_menu_schedule_by_resource` | EE | act_window: planning.slot |  | ❌ missing | Target: SAKA Prime. |
| Planning / Schedule / By Role | `planning.planning_menu_schedule_by_role` | EE | act_window: planning.slot |  | ❌ missing | Target: SAKA Prime. |
| Planning / Schedule / By Project | `project_forecast.planning_menu_schedule_by_project` | EE | act_window: planning.slot |  | ❌ missing | Target: SAKA Prime. |
| Planning / Open Shifts | `planning.planning_menu_open_shifts` | EE | act_window: planning.slot |  | ❌ missing | Target: SAKA Prime. |
| Planning / My Planning | `planning.planning_menu_my_planning` | EE | act_window: planning.slot |  | ❌ missing | Target: SAKA Prime. |
| Planning / Reporting | `planning.planning_menu_reporting` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Planning / Reporting / Planning Analysis | `planning.planning_menu_planning_analysis` | EE | act_window: planning.analysis.report |  | ❌ missing | Target: SAKA Prime. |
| Planning / Reporting / Planning / Timesheets Analysis | `project_timesheet_forecast.menu_project_timesheet_forecast_report_analysis` | EE | act_window: project.timesheet.forecast.report.analysis |  | ❌ missing | Target: SAKA Prime. |
| Planning / Reporting / Planning / Attendance Analysis | `planning_attendance.menu_planning_attendance_analysis_report` | EE | act_window: planning.attendance.analysis.report |  | ❌ missing | Target: SAKA Prime. |
| Planning / Configuration | `planning.planning_menu_settings` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Planning / Configuration / Settings | `planning.planning_menu_settings_config` | EE | act_window: res.config.settings |  | ❌ missing | Target: SAKA Prime. |
| Planning / Configuration / Employees | `planning.planning_menu_settings_employee` | EE | act_window: hr.employee |  | ❌ missing | Target: SAKA Prime. |
| Planning / Configuration / Materials | `planning.planning_menu_settings_resource` | EE | act_window: resource.resource |  | ❌ missing | Target: SAKA Prime. |
| Planning / Configuration / Roles | `planning.planning_menu_settings_role` | EE | act_window: planning.role |  | ❌ missing | Target: SAKA Prime. |
| Planning / Configuration / Shift Templates | `planning.planning_menu_settings_shift_template` | EE | act_window: planning.slot.template |  | ❌ missing | Target: SAKA Prime. |

### Helpdesk (EE → Prime)

| Menu referensi | xml id | Edisi | Action referensi | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Helpdesk | `helpdesk.menu_helpdesk_root` | EE | folder | Helpdesk & Sign → `app:helpdesk-sign` | 🟡 partial | App gabungan "Helpdesk & Sign" baru berisi Overview. |
| Helpdesk / Overview | `helpdesk.helpdesk_menu_team_dashboard` | EE | act_window: helpdesk.team |  | ❌ missing | Target: SAKA Prime. |
| Helpdesk / Tickets | `helpdesk.helpdesk_ticket_menu_main` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Helpdesk / Tickets / My Tickets | `helpdesk.helpdesk_ticket_menu_my` | EE | act_window: helpdesk.ticket |  | ❌ missing | Target: SAKA Prime. |
| Helpdesk / Tickets / All Tickets | `helpdesk.helpdesk_ticket_menu_all` | EE | act_window: helpdesk.ticket |  | ❌ missing | Target: SAKA Prime. |
| Helpdesk / Reporting | `helpdesk.helpdesk_ticket_report_menu_main` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Helpdesk / Reporting / Tickets Analysis | `helpdesk.helpdesk_ticket_report_menu` | EE | act_window: helpdesk.ticket.report.analysis |  | ❌ missing | Target: SAKA Prime. |
| Helpdesk / Reporting / SLA Status Analysis | `helpdesk.helpdesk_ticket_report_menu_sla_analysis` | EE | act_window: helpdesk.sla.report.analysis |  | ❌ missing | Target: SAKA Prime. |
| Helpdesk / Reporting / Customer Ratings | `helpdesk.helpdesk_ticket_report_menu_ratings` | EE | act_window: rating.rating |  | ❌ missing | Target: SAKA Prime. |
| Helpdesk / Configuration | `helpdesk.helpdesk_menu_config` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Helpdesk / Configuration / Helpdesk Teams | `helpdesk.helpdesk_team_menu` | EE | act_window: helpdesk.team |  | ❌ missing | Target: SAKA Prime. |
| Helpdesk / Configuration / Stages | `helpdesk.helpdesk_stage_menu` | EE | act_window: helpdesk.stage |  | ❌ missing | Target: SAKA Prime. |
| Helpdesk / Configuration / SLA Policies | `helpdesk.helpdesk_sla_menu_main` | EE | act_window: helpdesk.sla |  | ❌ missing | Target: SAKA Prime. |
| Helpdesk / Configuration / Tags | `helpdesk.helpdesk_tag_menu` | EE | act_window: helpdesk.tag |  | ❌ missing | Target: SAKA Prime. |
| Helpdesk / Configuration / Canned Responses | `helpdesk.helpdesk_team_canned_response_menu` | EE | act_window: mail.canned.response |  | ❌ missing | Target: SAKA Prime. |
| Helpdesk / Configuration / Activity Types | `helpdesk.helpdesk_menu_config_activity_type` | EE | act_window: mail.activity.type |  | ❌ missing | Target: SAKA Prime. |

### Marketing Automation (EE → Prime)

| Menu referensi | xml id | Edisi | Action referensi | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Marketing Automation | `marketing_automation.marketing_automation_menu` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Marketing Automation / Campaigns | `marketing_automation.marketing_campaign_menu` | EE | act_window: marketing.campaign |  | ❌ missing | Target: SAKA Prime. |
| Marketing Automation / Reporting | `marketing_automation.marketing_automation_reporting_menu` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Marketing Automation / Reporting / Link Tracker | `marketing_automation.link_tracker_menu_reporting_marketing_automation` | EE | act_window: link.tracker |  | ❌ missing | Target: SAKA Prime. |
| Marketing Automation / Reporting / Traces | `marketing_automation.marketing_trace_menu` | EE | act_window: marketing.trace |  | ❌ missing | Target: SAKA Prime. |
| Marketing Automation / Reporting / Participants | `marketing_automation.marketing_participants_menu` | EE | act_window: marketing.participant |  | ❌ missing | Target: SAKA Prime. |
| Marketing Automation / Configuration | `marketing_automation.marketing_automation_menu_configuration` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Marketing Automation / Configuration / Favorite Filters | `marketing_automation.mailing_filter_menu_action_marketing_automaion` | EE | act_window: mailing.filter |  | ❌ missing | Target: SAKA Prime. |

### Shop Floor (EE → Prime)

| Menu referensi | xml id | Edisi | Action referensi | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Shop Floor | `mrp_workorder.menu_mrp_workorder_root` | EE | folder | Shop Floor → `app:shop-floor` | ✅ exists |  |
| Shop Floor / Shop Floor | `mrp_workorder.menu_shop_floor` | EE | client: mrp_display | Shop Floor / Shop Floor → `app:shop-floor` | 🟡 partial | Kartu work order per work center: Start / Pause / Done dengan timer, instruksi & komponen, blokir work center (OEE), Mark as Done MO; belum ada langkah quality check & login operator per PIN. |

### Quality (EE → Prime)

| Menu referensi | xml id | Edisi | Action referensi | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Quality | `quality_control.menu_quality_root` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Quality / Overview | `quality_control.menu_quality_dashboard` | EE | act_window: quality.alert.team |  | ❌ missing | Target: SAKA Prime. |
| Quality / Quality Control | `quality_control.menu_quality_control` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Quality / Quality Control / Control Points | `quality_control.menu_quality_control_points` | EE | act_window: quality.point |  | ❌ missing | Target: SAKA Prime. |
| Quality / Quality Control / Quality Checks | `quality_control.menu_quality_checks` | EE | act_window: quality.check |  | ❌ missing | Target: SAKA Prime. |
| Quality / Quality Control / Quality Alerts | `quality_control.menu_quality_alert` | EE | act_window: quality.alert |  | ❌ missing | Target: SAKA Prime. |
| Quality / Products | `quality_control.quality_control_menu_product` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Quality / Products / Products | `quality_control.quality_product_menu_product_template` | EE | act_window: product.template |  | ❌ missing | Target: SAKA Prime. |
| Quality / Products / Product Variants | `quality_control.quality_control_menu_product_variant` | EE | act_window: product.product |  | ❌ missing | Target: SAKA Prime. |
| Quality / Products / Lots/Serial Numbers | `quality_control.quality_control_menu_traceability` | EE | act_window: stock.lot |  | ❌ missing | Target: SAKA Prime. |
| Quality / Reporting | `quality_control.menu_quality_reporting` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Quality / Reporting / Quality Check Analysis | `quality_control.menu_quality_check_report` | EE | act_window: quality.check |  | ❌ missing | Target: SAKA Prime. |
| Quality / Reporting / Quality Alerts Analysis | `quality_control.menu_quality_alert_report` | EE | act_window: quality.alert |  | ❌ missing | Target: SAKA Prime. |
| Quality / Configuration | `quality_control.menu_quality_configuration` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Quality / Configuration / Quality Teams | `quality_control.menu_quality_config_alert_team` | EE | act_window: quality.alert.team |  | ❌ missing | Target: SAKA Prime. |
| Quality / Configuration / Quality Alert Stages | `quality_control.menu_quality_config_alert_stage` | EE | act_window: quality.alert.stage |  | ❌ missing | Target: SAKA Prime. |
| Quality / Configuration / Quality Tags | `quality_control.menu_config_quality_tags` | EE | act_window: quality.tag |  | ❌ missing | Target: SAKA Prime. |
| Quality / Configuration / Quality Spreadsheet Templates | `quality_control.menu_config_quality_spreadsheet_template` | EE | act_window: quality.spreadsheet.template |  | ❌ missing | Target: SAKA Prime. |

### Barcode (EE → Prime)

| Menu referensi | xml id | Edisi | Action referensi | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Barcode | `stock_barcode.stock_barcode_menu` | EE | client: stock_barcode_main_menu |  | ❌ missing | Target: SAKA Prime. |

### PLM (EE → Prime)

| Menu referensi | xml id | Edisi | Action referensi | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| PLM | `mrp_plm.menu_mrp_plm_root` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| PLM / Overview | `mrp_plm.menu_mrp_plm_dashboard` | EE | act_window: mrp.eco.type |  | ❌ missing | Target: SAKA Prime. |
| PLM / Changes | `mrp_plm.menu_mrp_plm_changes` | EE | act_window: mrp.eco |  | ❌ missing | Target: SAKA Prime. |
| PLM / Master Data | `mrp_plm.menu_mrp_plm_master_data` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| PLM / Master Data / Products | `mrp_plm.menu_mrp_plm_products` | EE | act_window: product.template |  | ❌ missing | Target: SAKA Prime. |
| PLM / Master Data / Bill of Materials | `mrp_plm.menu_mrp_plm_boms` | EE | act_window: mrp.bom |  | ❌ missing | Target: SAKA Prime. |
| PLM / Master Data / Work Centers | `mrp_plm.menu_mrp_plm_workcenters` | EE | act_window: mrp.workcenter |  | ❌ missing | Target: SAKA Prime. |
| PLM / Search | `mrp_plm.menu_mrp_plm_search` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| PLM / Reporting | `mrp_plm.menu_mrp_plm_reporting` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| PLM / Reporting / ECOs | `mrp_plm.menu_mrp_plm_eco_report` | EE | act_window: mrp.eco |  | ❌ missing | Target: SAKA Prime. |
| PLM / Configuration | `mrp_plm.menu_mrp_plm_configuration` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| PLM / Configuration / ECO Stages | `mrp_plm.menu_mrp_plm_eco_stages` | EE | act_window: mrp.eco.stage |  | ❌ missing | Target: SAKA Prime. |
| PLM / Configuration / ECO Types | `mrp_plm.menu_mrp_plm_eco_types` | EE | act_window: mrp.eco.type |  | ❌ missing | Target: SAKA Prime. |
| PLM / Configuration / ECO Tags | `mrp_plm.menu_mrp_plm_eco_tag` | EE | act_window: mrp.eco.tag |  | ❌ missing | Target: SAKA Prime. |

### Sign (EE → Prime)

| Menu referensi | xml id | Edisi | Action referensi | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Sign | `sign.menu_document` | EE | folder | Helpdesk & Sign → `app:helpdesk-sign` | 🟡 partial | App gabungan "Helpdesk & Sign" baru berisi Overview. |
| Sign / Documents | `sign.sign_request_menu` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Sign / Documents / My Documents | `sign.sign_request_my_documents` | EE | act_window: sign.request |  | ❌ missing | Target: SAKA Prime. |
| Sign / Documents / All Documents | `sign.sign_request_documents` | EE | act_window: sign.request |  | ❌ missing | Target: SAKA Prime. |
| Sign / Templates | `sign.sign_template_menu` | EE | act_window: sign.template |  | ❌ missing | Target: SAKA Prime. |
| Sign / Reports | `sign.sign_reports` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Sign / Reports / Green Savings | `sign.sign_report_green_savings` | EE | report:  |  | ❌ missing | Target: SAKA Prime. |
| Sign / Configuration | `sign.menu_sign_configuration` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Sign / Configuration / Settings | `sign.sign_item_settings_menu` | EE | act_window: res.config.settings |  | ❌ missing | Target: SAKA Prime. |
| Sign / Configuration / Fields | `sign.sign_item_type_menu` | EE | act_window: sign.item.type |  | ❌ missing | Target: SAKA Prime. |
| Sign / Configuration / Tags | `sign.sign_template_tag_menu` | EE | act_window: sign.template.tag |  | ❌ missing | Target: SAKA Prime. |

### Payroll (EE → Prime)

| Menu referensi | xml id | Edisi | Action referensi | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Payroll | `hr_work_entry_enterprise.menu_hr_payroll_root` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Payroll / Dashboard | `hr_payroll.menu_hr_payroll_dashboard_root` | EE | client: hr_payroll_dashboard |  | ❌ missing | Target: SAKA Prime. |
| Payroll / Employees | `hr_payroll.menu_hr_payroll_employees` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Payroll / Employees / Employees | `hr_payroll.hr_menu_employees` | EE | act_url:  |  | ❌ missing | Target: SAKA Prime. |
| Payroll / Employees / Employee Records | `hr_payroll.hr_menu_versions` | EE | act_window: hr.version |  | ❌ missing | Target: SAKA Prime. |
| Payroll / Employees / Salary Adjustments | `hr_payroll.hr_menu_salary_attachments` | EE | act_window: hr.salary.attachment |  | ❌ missing | Target: SAKA Prime. |
| Payroll / Work Entries | `hr_work_entry_enterprise.menu_hr_payroll_work_entries_root` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Payroll / Work Entries / Work Entries | `hr_work_entry_enterprise.menu_work_entry` | EE | act_window: hr.work.entry |  | ❌ missing | Target: SAKA Prime. |
| Payroll / Work Entries / Time Offs | `hr_payroll_holidays.menu_work_entry_leave_to_approve` | EE | act_window: hr.leave |  | ❌ missing | Target: SAKA Prime. |
| Payroll / Work Entries | `hr_payroll.menu_hr_payroll_work_entries_root` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Payroll / Payslips | `hr_payroll.menu_hr_payroll_payslips` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Payroll / Payslips / Payslips | `hr_payroll.menu_hr_payroll_employee_payslips` | EE | act_window: hr.payslip |  | ❌ missing | Target: SAKA Prime. |
| Payroll / Payslips / Pay Runs | `hr_payroll.menu_hr_payslip_run` | EE | act_window: hr.payslip.run |  | ❌ missing | Target: SAKA Prime. |
| Payroll / Reporting | `hr_payroll.menu_hr_payroll_report` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Payroll / Reporting / Work Entries Analysis | `hr_payroll.menu_hr_work_entry_report` | EE | act_window: hr.work.entry.report |  | ❌ missing | Target: SAKA Prime. |
| Payroll / Reporting / Headcount | `hr_payroll.menu_hr_payroll_headcount_action` | EE | act_window: hr.payroll.headcount |  | ❌ missing | Target: SAKA Prime. |
| Payroll / Reporting / Payslip Lines | `hr_payroll.menu_hr_payslip_line_action_report` | EE | act_window: hr.payslip.line |  | ❌ missing | Target: SAKA Prime. |
| Payroll / Reporting / Payslip Work Days Lines | `hr_payroll.menu_hr_payslip_work_days_action_report` | EE | act_window: hr.payslip.worked_days |  | ❌ missing | Target: SAKA Prime. |
| Payroll / Reporting / Payslip Other Inputs | `hr_payroll.menu_hr_payslip_input_action_report` | EE | act_window: hr.payslip.input |  | ❌ missing | Target: SAKA Prime. |
| Payroll / Configuration | `hr_work_entry_enterprise.menu_hr_payroll_configuration` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Payroll / Configuration / Settings | `hr_payroll.menu_hr_payroll_global_settings` | EE | act_window: res.config.settings |  | ❌ missing | Target: SAKA Prime. |
| Payroll / Configuration / Work Entries | `hr_work_entry_enterprise.menu_hr_work_entry_configuration` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Payroll / Configuration / Work Entries / Work Entry Types | `hr_work_entry_enterprise.menu_hr_work_entry_type_view` | EE | act_window: hr.work.entry.type |  | ❌ missing | Target: SAKA Prime. |
| Payroll / Configuration / Work Entries / Working Schedules | `hr_work_entry_enterprise.menu_resource_calendar_view` | EE | act_window: resource.calendar |  | ❌ missing | Target: SAKA Prime. |
| Payroll / Configuration / Salary | `hr_payroll.menu_hr_salary_configuration` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Payroll / Configuration / Salary / Structure Types | `hr_payroll.menu_hr_payroll_structure_type` | EE | act_window: hr.payroll.structure.type |  | ❌ missing | Target: SAKA Prime. |
| Payroll / Configuration / Salary / Structures | `hr_payroll.menu_hr_payroll_structure_view` | EE | act_window: hr.payroll.structure |  | ❌ missing | Target: SAKA Prime. |
| Payroll / Configuration / Salary / Rules | `hr_payroll.menu_action_hr_salary_rule_form` | EE | act_window: hr.salary.rule |  | ❌ missing | Target: SAKA Prime. |
| Payroll / Configuration / Salary / Salary Input Sections | `hr_payroll.menu_hr_salary_rule_section` | EE | act_window: hr.salary.rule.section |  | ❌ missing | Target: SAKA Prime. |
| Payroll / Configuration / Salary / Rule Parameters | `hr_payroll.menu_action_hr_salary_rule_parameter` | EE | act_window: hr.rule.parameter |  | ❌ missing | Target: SAKA Prime. |
| Payroll / Configuration / Salary / Rule Categories | `hr_payroll.menu_hr_salary_rule_category` | EE | act_window: hr.salary.rule.category |  | ❌ missing | Target: SAKA Prime. |
| Payroll / Configuration / Salary / Other Input Types | `hr_payroll.menu_hr_payslip_entry_type_view` | EE | act_window: hr.payslip.input.type |  | ❌ missing | Target: SAKA Prime. |
| Payroll / Configuration / Dashboard | `hr_payroll.menu_hr_payroll_dashboard_configuration` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Payroll / Configuration / Dashboard / Warnings | `hr_payroll.menu_hr_payroll_dashboard_warning` | EE | act_window: hr.payroll.dashboard.warning |  | ❌ missing | Target: SAKA Prime. |

### Appraisals (EE → Prime)

| Menu referensi | xml id | Edisi | Action referensi | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Appraisals | `hr_appraisal.menu_hr_appraisal_root` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Appraisals / Appraisals | `hr_appraisal.menu_open_view_hr_appraisal_tree` | EE | act_window: hr.appraisal |  | ❌ missing | Target: SAKA Prime. |
| Appraisals / Goals | `hr_appraisal.menu_hr_appraisal_goal` | EE | act_window: hr.appraisal.goal |  | ❌ missing | Target: SAKA Prime. |
| Appraisals / Reporting | `hr_appraisal.menu_hr_appraisal_report` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Appraisals / Reporting / Appraisal Analysis | `hr_appraisal.menu_appraisal_analysis_report` | EE | act_window: hr.appraisal |  | ❌ missing | Target: SAKA Prime. |
| Appraisals / Reporting / Skills Evolution | `hr_appraisal_skills.menu_appraisal_skills_report` | EE | act_window: hr.appraisal.skill.report |  | ❌ missing | Target: SAKA Prime. |
| Appraisals / Configuration | `hr_appraisal.menu_hr_appraisal_configuration` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Appraisals / Configuration / Settings | `hr_appraisal.hr_appraisal_menu_configuration` | EE | act_window: res.config.settings |  | ❌ missing | Target: SAKA Prime. |
| Appraisals / Configuration / Appraisal Templates | `hr_appraisal.hr_appraisal_template_menu` | EE | act_window: hr.appraisal.template |  | ❌ missing | Target: SAKA Prime. |
| Appraisals / Configuration / Evaluation Scale | `hr_appraisal.menu_hr_appraisal_note` | EE | act_window: hr.appraisal.note |  | ❌ missing | Target: SAKA Prime. |
| Appraisals / Configuration / Skills | `hr_appraisal_skills.menu_hr_appraisal_surveys` | EE | act_window: hr.skill.type |  | ❌ missing | Target: SAKA Prime. |
| Appraisals / Configuration / 360 Feedback | `hr_appraisal_survey.menu_hr_appraisal_surveys` | EE | act_window: survey.survey |  | ❌ missing | Target: SAKA Prime. |
| Appraisals / Configuration / Goals | `hr_appraisal.menu_config_goal` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Appraisals / Configuration / Goals / Library | `hr_appraisal.menu_config_goal_template` | EE | act_window: hr.appraisal.goal |  | ❌ missing | Target: SAKA Prime. |
| Appraisals / Configuration / Goals / Tags | `hr_appraisal.menu_config_goal_tags` | EE | act_window: hr.appraisal.goal.tag |  | ❌ missing | Target: SAKA Prime. |

### Referrals (EE → Prime)

| Menu referensi | xml id | Edisi | Action referensi | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Referrals | `hr_referral.menu_hr_referral_root` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Referrals / Dashboard | `hr_referral.menu_hr_applicant_employee_referral_dashboard` | EE | client: hr_referral_welcome |  | ❌ missing | Target: SAKA Prime. |
| Referrals / Reporting | `hr_referral.menu_hr_referral_reporting` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Referrals / Reporting / Referral Analysis | `hr_referral.menu_report_employee_referral_all` | EE | act_window: hr.referral.report |  | ❌ missing | Target: SAKA Prime. |
| Referrals / Reporting / Rewards | `hr_referral.menu_report_employee_referral_reward_all` | EE | act_window: hr.referral.reward.report |  | ❌ missing | Target: SAKA Prime. |
| Referrals / Reporting / Points | `hr_referral.menu_hr_points_referral` | EE | act_window: hr.referral.points |  | ❌ missing | Target: SAKA Prime. |
| Referrals / Configuration | `hr_referral.menu_hr_referral_configuration` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Referrals / Configuration / Settings | `hr_referral.hr_referral_menu_configuration` | EE | act_window: res.config.settings |  | ❌ missing | Target: SAKA Prime. |
| Referrals / Configuration / Job Positions | `hr_referral.menu_hr_referral_job_configuration` | EE | act_window: hr.job |  | ❌ missing | Target: SAKA Prime. |
| Referrals / Configuration / Rewards | `hr_referral.menu_hr_referral_reward_configuration` | EE | act_window: hr.referral.reward |  | ❌ missing | Target: SAKA Prime. |
| Referrals / Configuration / Levels | `hr_referral.menu_hr_referral_level_configuration` | EE | act_window: hr.referral.level |  | ❌ missing | Target: SAKA Prime. |
| Referrals / Configuration / Friends | `hr_referral.menu_hr_referral_friend_configuration` | EE | act_window: hr.referral.friend |  | ❌ missing | Target: SAKA Prime. |
| Referrals / Configuration / Alerts | `hr_referral.menu_hr_referral_alert_configuration` | EE | act_window: hr.referral.alert |  | ❌ missing | Target: SAKA Prime. |
| Referrals / Configuration / Onboarding | `hr_referral.menu_hr_referral_onboarding_configuration` | EE | act_window: hr.referral.onboarding |  | ❌ missing | Target: SAKA Prime. |

### Approvals (EE → Prime)

| Menu referensi | xml id | Edisi | Action referensi | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Approvals | `approvals.approvals_menu_root` | EE | act_window: approval.category |  | ❌ missing | Target: SAKA Prime. |
| Approvals / Dashboard | `approvals.approvals_category_menu_new` | EE | act_window: approval.category |  | ❌ missing | Target: SAKA Prime. |
| Approvals / My Approvals | `approvals.approvals_approval_menu` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Approvals / My Approvals / My Requests | `approvals.approvals_request_menu_my` | EE | act_window: approval.request |  | ❌ missing | Target: SAKA Prime. |
| Approvals / Manager | `approvals.approvals_menu_manager` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Approvals / Manager / Approvals to Review | `approvals.approvals_approval_menu_to_review` | EE | act_window: approval.request |  | ❌ missing | Target: SAKA Prime. |
| Approvals / Manager / All Approvals | `approvals.approvals_approval_menu_all` | EE | act_window: approval.request |  | ❌ missing | Target: SAKA Prime. |
| Approvals / Configuration | `approvals.approvals_menu_config` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Approvals / Configuration / Approval Categories | `approvals.approvals_category_menu_config` | EE | act_window: approval.category |  | ❌ missing | Target: SAKA Prime. |
| Approvals / Configuration / Products | `approvals.approvals_menu_product` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Approvals / Configuration / Products / Products | `approvals.approvals_menu_product_template` | EE | act_window: product.template |  | ❌ missing | Target: SAKA Prime. |
| Approvals / Configuration / Products / Product Variants | `approvals.approvals_menu_product_variant` | EE | act_window: product.product |  | ❌ missing | Target: SAKA Prime. |

### WhatsApp (EE → Prime)

| Menu referensi | xml id | Edisi | Action referensi | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| WhatsApp | `whatsapp.whatsapp_menu_main` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| WhatsApp / Templates | `whatsapp.whatsapp_template_menu` | EE | act_window: whatsapp.template |  | ❌ missing | Target: SAKA Prime. |
| WhatsApp / Messages | `whatsapp.whatsapp_message_menu` | EE | act_window: whatsapp.message |  | ❌ missing | Target: SAKA Prime. |
| WhatsApp / Configuration | `whatsapp.whatsapp_configuration_menu` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| WhatsApp / Configuration / WhatsApp Business Accounts | `whatsapp.whatsapp_account_menu` | EE | act_window: whatsapp.account |  | ❌ missing | Target: SAKA Prime. |

### Phone (EE → Prime)

| Menu referensi | xml id | Edisi | Action referensi | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Phone | `voip.menu_voip_root` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Phone / Calls | `voip.menu_voip_call_view` | EE | act_window: voip.call |  | ❌ missing | Target: SAKA Prime. |
| Phone / Configuration | `voip.menu_voip_call_configuration` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Phone / Configuration / Providers | `voip.voip_provider_view_inner_menu` | EE | act_window: voip.provider |  | ❌ missing | Target: SAKA Prime. |

### Menu EE di app CE (→ Prime)

| Menu referensi | xml id | Edisi | Action referensi | Padanan SAKA | Status | Catatan |
|---|---|---|---|---|---|---|
| Calendar / Appointments | `appointment.appointment_menu_calendar` | EE | act_window: appointment.type |  | ❌ missing | Target: SAKA Prime. |
| Calendar / Reporting | `appointment.reporting_menu_calendar` | EE | act_window: calendar.event |  | ❌ missing | Target: SAKA Prime. |
| Point of Sale / Reporting / Preparation Time | `pos_enterprise.menu_report_preparation_time` | EE | act_window: preparation.time.report |  | ❌ missing | Target: SAKA Prime. |
| Timesheets / To Validate | `timesheet_grid.menu_timesheet_grid_validate` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Timesheets / To Validate / Last Period | `timesheet_grid.menu_timesheet_grid_validate_previous_week` | EE | act_window: account.analytic.line |  | ❌ missing | Target: SAKA Prime. |
| Timesheets / To Validate / All Timesheets | `timesheet_grid.menu_timesheet_grid_validate_all_timesheets` | EE | act_window: account.analytic.line |  | ❌ missing | Target: SAKA Prime. |
| Website / Site / Content / Appointments | `website_appointment.menu_appointment_pages` | EE | act_window: appointment.type |  | ❌ missing | Target: SAKA Prime. |
| Website / Configuration / Appointments | `website_appointment.website_appointment_type_menu` | EE | act_window: appointment.type |  | ❌ missing | Target: SAKA Prime. |
| Inventory / Operations / Procurement / Master Production Schedule | `mrp_mps.stock_mrp_mps_report_menu` | EE | client: mrp_mps_client_action | Inventory / Operations / Procurement / Master Production Schedule → `mrp:mps` | 🟡 partial | Layar MPS yang sama (lihat Manufacturing). |
| Manufacturing / Overview | `mrp_workorder.menu_mrp_dashboard` | EE | act_window: mrp.workcenter | Manufacturing / Overview → `mrp:overview` | ✅ exists |  |
| Manufacturing / Planning / Work Orders | `mrp_workorder.mrp_workorder_menu_planning` | EE | folder | Manufacturing / Planning / Work Orders → `folder` | ✅ exists |  |
| Manufacturing / Planning / Work Orders / Planning by Production | `mrp_workorder.menu_mrp_workorder_production` | EE | server:  | Manufacturing / Planning / Work Orders / Planning by Production → `mrp:planning/production` | 🟡 partial | Gantt 14 hari per MO, geser bar untuk menjadwal ulang; belum memperhitungkan kapasitas & jam kerja work center. |
| Manufacturing / Planning / Work Orders / Planning by Workcenter | `mrp_workorder.menu_mrp_workorder_workcenter` | EE | server:  | Manufacturing / Planning / Work Orders / Planning by Workcenter → `mrp:planning/workcenter` | 🟡 partial | Gantt 14 hari per work center, geser bar ke hari / work center lain; belum memperhitungkan kapasitas & jam kerja. |
| Manufacturing / Planning / MPS | `mrp_mps.mrp_mps_menu_planning` | EE | folder | Manufacturing / Planning / MPS → `folder` | ✅ exists |  |
| Manufacturing / Planning / MPS / Master Production Schedule | `mrp_mps.mrp_mps_report_menu` | EE | client: mrp_mps_client_action | Manufacturing / Planning / MPS / Master Production Schedule → `mrp:mps` | 🟡 partial | Forecast manual per minggu, incoming dari MO, saran & Replenish membuat MO; belum memasukkan permintaan SO aktual dan kebutuhan komponen (indirect demand), produk tanpa BoM belum membuat RFQ. |
| Maintenance / Equipment / Work Centers | `mrp_maintenance.menu_workcenter_tree` | EE | act_window: mrp.workcenter |  | ❌ missing | Target: SAKA Prime. |
| Maintenance / Equipment / Machines & Tools | `mrp_maintenance.menu_equipment_dashboard` | EE | act_window: maintenance.equipment |  | ❌ missing | Target: SAKA Prime. |
| Recruitment / Reporting / Source Analysis | `hr_recruitment_reports.hr_applicant_report_source_menu` | EE | act_window: hr.recruitment.report |  | ❌ missing | Target: SAKA Prime. |
| Recruitment / Reporting / Hiring Velocity | `hr_recruitment_reports.hr_applicant_stage_report_menu` | EE | act_window: hr.recruitment.stage.report |  | ❌ missing | Target: SAKA Prime. |
| Recruitment / Reporting / Team Performance | `hr_recruitment_reports.hr_applicant_report_team_menu` | EE | act_window: hr.recruitment.report |  | ❌ missing | Target: SAKA Prime. |
| Settings / Technical / Phone / SMS / VoIP Providers | `voip.voip_provider_view_menu` | EE | act_window: voip.provider |  | ❌ missing | Target: SAKA Prime. |
| Settings / Technical / Spreadsheet | `spreadsheet_edition.menu_technical_spreadsheet` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Settings / Technical / Spreadsheet / Contributors | `documents_spreadsheet.menu_technical_spreadsheet_contributor` | EE | act_window: spreadsheet.contributor |  | ❌ missing | Target: SAKA Prime. |
| Settings / Technical / Spreadsheet / Revisions | `spreadsheet_edition.menu_technical_spreadsheet_revision` | EE | act_window: spreadsheet.revision |  | ❌ missing | Target: SAKA Prime. |
| Settings / Technical / User Interface / Studio Approval Rules | `web_studio.menu_studio_approval_rule` | EE | act_window: studio.approval.rule |  | ❌ missing | Target: SAKA Prime. |
| Settings / Technical / User Interface / Studio Approval Entries | `web_studio.menu_studio_approval_entry` | EE | act_window: studio.approval.entry |  | ❌ missing | Target: SAKA Prime. |
| Settings / Technical / Database Structure / Studio Export | `web_studio.menu_models_to_export` | EE | act_window: studio.export.model |  | ❌ missing | Target: SAKA Prime. |
| Settings / Technical / Knowledge | `knowledge.knowledge_menu_technical` | EE | folder |  | ❌ missing | Target: SAKA Prime. |
| Settings / Technical / Knowledge / Templates | `knowledge.knowledge_article_template_menu` | EE | act_window: knowledge.article |  | ❌ missing | Target: SAKA Prime. |
| Settings / Technical / Knowledge / Template Categories | `knowledge.knowledge_article_template_category_menu` | EE | act_window: knowledge.article.template.category |  | ❌ missing | Target: SAKA Prime. |
| Settings / Technical / Knowledge / Template Stages | `knowledge.knowledge_article_template_stage_menu` | EE | act_window: knowledge.article.stage |  | ❌ missing | Target: SAKA Prime. |

## Cara memperbarui laporan ini

1. Jalankan instance referensi v19 CE (image resmi tag 19.0, pola compose seperti `~/Documents/yDoD/config/docker-compose.yml`) dengan Postgres terpisah dan instal modul di atas (`-i ... --stop-after-init`).
2. Ekspor menu: query rekursif `ir_ui_menu` (path dari `name->>'en_US'`, xml id dari `ir_model_data`, action dari kolom `action`, grup dari `ir_ui_menu_group_rel`).
3. Untuk EE: pasang addon Enterprise (mount read-only dengan `--security-opt label=disable`, tambahkan ke `--addons-path`), ekspor ulang dengan kolom lisensi modul (`ir_module_module.license`, OEEL = Enterprise).
4. Cocokkan xml id dengan `MenuCatalog.Defaults` (lihat tabel alias di atas untuk id yang berbeda).
