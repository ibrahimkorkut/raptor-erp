use chrono::NaiveDate;
use rust_decimal::Decimal;
use sqlx::postgres::PgPoolOptions;
use uuid::Uuid;

use raptor_api::{
    config::AppConfig,
    crypto::hash_password,
    infrastructure::db::begin_tenant_tx,
};

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let config = AppConfig::from_env()?;
    let pool = PgPoolOptions::new()
        .max_connections(5)
        .connect(&config.database_url)
        .await?;

    println!("Connected to PostgreSQL. Seeding RAPTOR ERP Bursa demo tenants...");

    // Global FX rates (non-RLS table)
    for (base, rate) in [("USD", 38.4520_f64), ("EUR", 41.8910_f64), ("GBP", 48.9250_f64)] {
        sqlx::query(
            r#"
            INSERT INTO exchange_rates (base_currency, quote_currency, rate, source, effective_date)
            VALUES ($1, 'TRY', $2, 'TCMB_REFERENCE', CURRENT_DATE)
            ON CONFLICT (base_currency, quote_currency, effective_date) DO NOTHING
            "#,
        )
        .bind(base)
        .bind(Decimal::try_from(rate)?)
        .execute(&pool)
        .await?;
    }

    seed_uludag(&pool, config.db_use_set_local_role).await?;
    seed_ipekyolu(&pool, config.db_use_set_local_role).await?;
    seed_odoo_suite_for_tenants(&pool, config.db_use_set_local_role).await?;

    println!("RAPTOR ERP Bursa demo seed completed cleanly.");
    Ok(())
}

async fn seed_odoo_suite_for_tenants(pool: &sqlx::PgPool, use_local_role: bool) -> anyhow::Result<()> {
    let tid_u: Option<Uuid> = sqlx::query_scalar("SELECT tenant_id FROM public.lookup_user_for_login('uludag-otomotiv', 'admin@uludagoto.com.tr')")
        .fetch_optional(pool).await?;
    let tid_i: Option<Uuid> = sqlx::query_scalar("SELECT tenant_id FROM public.lookup_user_for_login('ipekyolu-tekstil', 'admin@ipekyolutekstil.com.tr')")
        .fetch_optional(pool).await?;

    for (tid_opt, is_uludag) in [(tid_u, true), (tid_i, false)] {
        let Some(tid) = tid_opt else { continue; };
        let mut tx = begin_tenant_tx(pool, tid, use_local_role).await?;

        // Grant all new Odoo permissions to ADMIN role
        sqlx::query(
            "INSERT INTO role_permissions (tenant_id, role_id, permission_id) SELECT $1, r.id, p.id FROM roles r CROSS JOIN permissions p WHERE r.code='ADMIN' AND p.key <> 'admin.tenants' ON CONFLICT DO NOTHING",
        )
        .bind(tid).execute(&mut *tx).await?;

        for mkey in ["pos", "projects", "helpdesk", "maintenance", "quality", "documents", "studio"] {
            sqlx::query("INSERT INTO tenant_modules (tenant_id, module_key, enabled) VALUES ($1, $2, TRUE) ON CONFLICT (tenant_id, module_key) DO NOTHING")
                .bind(tid).bind(mkey).execute(&mut *tx).await?;
        }

        let existing_proj: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM projects").fetch_one(&mut *tx).await?;
        if existing_proj > 0 {
            tx.commit().await?;
            continue;
        }

        if is_uludag {
            let prj = Uuid::new_v4();
            sqlx::query("INSERT INTO projects (id, tenant_id, code, name, customer_name, manager_name, budget, deadline) VALUES ($1,$2,'PRJ-EV27','EV Batarya Muhafaza Kalıp Projesi','Marmara OEM Araç Montaj A.Ş.','Ahmet Yılmaz',1850000,'2027-03-15')")
                .bind(prj).bind(tid).execute(&mut *tx).await?;
            let t1 = Uuid::new_v4();
            sqlx::query("INSERT INTO project_tasks (id, tenant_id, project_id, title, assignee_name, stage, priority, planned_hours, logged_hours) VALUES ($1,$2,$3,'3D CAD Kalıp Akış Simülasyonu','Mehmet Aydın','IN_PROGRESS','HIGH',24,14),($4,$2,$3,'IATF 16949 PPAP Dokümantasyonu','Zeynep Çelik','REVIEW','URGENT',16,12),($5,$2,$3,'T1 İlk Deneme Baskısı (BOSB-PRES-02)','Emre Koç','BACKLOG','MEDIUM',12,0),($6,$2,$3,'Hammadde ST37 Sac Tedarik Onayı','Ahmet Yılmaz','DONE','LOW',6,6)")
                .bind(t1).bind(tid).bind(prj).bind(Uuid::new_v4()).bind(Uuid::new_v4()).bind(Uuid::new_v4()).execute(&mut *tx).await?;
            sqlx::query("INSERT INTO timesheets (tenant_id, project_id, task_id, employee_name, hours, description) VALUES ($1,$2,$3,'Mehmet Aydın',6.5,'Sonlu elemanlar akış ve gerilme analizi')")
                .bind(tid).bind(prj).bind(t1).execute(&mut *tx).await?;
            sqlx::query("INSERT INTO helpdesk_tickets (tenant_id, ticket_no, subject, customer_name, category, priority, stage, sla_deadline, assignee_name) VALUES ($1,'HD-BOSB01','Şasi Braketi yüzey pürüzlülük raporu talebi','Marmara OEM Araç Montaj A.Ş.','QUALITY','HIGH','IN_PROGRESS',NOW() + INTERVAL '8 hours','Zeynep Çelik'),($1,'HD-BOSB02','Gemlik e-İrsaliye barkod okuma senkronu','RheinAuto Zulieferer GmbH','TECHNICAL','URGENT','NEW',NOW() + INTERVAL '3 hours','Ahmet Yılmaz'),($1,'HD-BOSB03','Yıllık çerçeve sözleşme revizyonu','Nilüfer Otomotiv Sistemleri Ltd.','BILLING','MEDIUM','WAITING_CUSTOMER',NOW() + INTERVAL '24 hours','Emre Koç')")
                .bind(tid).execute(&mut *tx).await?;
            let eq1 = Uuid::new_v4();
            sqlx::query("INSERT INTO equipment (id, tenant_id, code, name, category, serial_no, work_center, health_score, next_service_date, status) VALUES ($1,$2,'EQ-PRS02','800 Ton Hidrolik Eksantrik Pres','PRESS','SN-BOSB-8821','BOSB-PRES-02',92,'2027-01-20','OPERATIONAL'),($3,$2,'EQ-CNC01','5 Eksen CNC Dik İşleme Merkezi','CNC','SN-BOSB-4410','BOSB-CNC-01',68,'2026-12-30','MAINTENANCE')")
                .bind(eq1).bind(tid).bind(Uuid::new_v4()).execute(&mut *tx).await?;
            sqlx::query("INSERT INTO maintenance_requests (tenant_id, req_no, equipment_id, title, maintenance_type, priority, stage, technician_name, scheduled_date) VALUES ($1,'MNT-101',$2,'Hidrolik yağ basıncı periyodik kontrolü','PREVENTIVE','MEDIUM','NEW','Mehmet Aydın','2026-12-30'),($1,'MNT-102',$2,'Spindle rulman titreşim kalibrasyonu','CORRECTIVE','HIGH','IN_PROGRESS','Emre Koç','2026-12-27')")
                .bind(tid).bind(eq1).execute(&mut *tx).await?;
            sqlx::query("INSERT INTO fleet_vehicles (tenant_id, plate_no, model, driver_name, vehicle_type, odometer_km, status, next_inspection_date) VALUES ($1,'16 BOS 401','Mercedes Actros 1848 (Gemlik Liman Hattı)','Kemal Kaya','TIR',184200,'ACTIVE','2027-06-15'),($1,'16 ULD 208','Ford Transit Cargo (OSB Dağıtım)','Hasan Öztürk','VAN',76500,'ACTIVE','2027-03-22')")
                .bind(tid).execute(&mut *tx).await?;
            sqlx::query("INSERT INTO quality_checks (tenant_id, check_no, product_name, lot_number, control_point, measured_value, tolerance, result, inspector_name) VALUES ($1,'QC-2601','Şasi Ön Bağlantı Braketi (Tier-1)','LOT-26-BRK41','Delik Ekseni CMM Ölçümü','12.02 mm','12.00 ± 0.05 mm','PASS','Zeynep Çelik'),($1,'QC-2602','Süspansiyon Salıncak Kolu Sol','LOT-26-AKS11','Kaynak Nüfuziyet Testi','2.8 mm','>= 3.0 mm','FAIL','Zeynep Çelik'),($1,'QC-2603','Alüminyum Döküm Motor Gövdesi','LOT-26-GVN09','Sızdırmazlık Basınç Testi','6.0 bar','6.0 bar / 60s','PENDING','Zeynep Çelik')")
                .bind(tid).execute(&mut *tx).await?;
            sqlx::query("INSERT INTO quality_alerts (tenant_id, alert_no, title, product_name, severity, stage, root_cause) VALUES ($1,'NCR-2601','Kaynak robotu tel besleme sapması','Süspansiyon Salıncak Kolu Sol','CRITICAL','INVESTIGATION','Gaz nozulu aşınması')")
                .bind(tid).execute(&mut *tx).await?;
            sqlx::query("INSERT INTO enterprise_documents (tenant_id, folder, title, doc_type, owner_name, tags, sign_status, file_size_kb) VALUES ($1,'Sözleşmeler','2027 Marmara OEM Çerçeve Tedarik Sözleşmesi','PDF','admin@uludagoto.com.tr',ARRAY['OEM','Hukuk'],'SENT',1420),($1,'IATF Kalite','IATF 16949 İç Tetkik Raporu Q4-2026','PDF','z.celik@uludagoto.com.tr',ARRAY['IATF','Denetim'],'SIGNED',890),($1,'Gümrük / ATR','RheinAuto Stuttgart ATR.1 İhracat Belgesi','PDF','e.koc@uludagoto.com.tr',ARRAY['Gemlik','İhracat'],'DRAFT',310)")
                .bind(tid).execute(&mut *tx).await?;
            sqlx::query("INSERT INTO studio_custom_fields (tenant_id, model_name, field_key, label, field_type, required) VALUES ($1,'product','x_oem_part_no','OEM Parça Kodu','TEXT',FALSE),($1,'sales_order','x_edi_ref','EDI Referans No','TEXT',FALSE),($1,'work_order','x_mold_cavity','Kalıp Göz Sayısı','NUMBER',FALSE)")
                .bind(tid).execute(&mut *tx).await?;
            sqlx::query("INSERT INTO automation_rules (tenant_id, name, trigger_event, action_type, enabled, run_count) VALUES ($1,'Kritik Stok → Satınalma Taslağı','inventory.low_stock','CREATE_PURCHASE_REQUEST',TRUE,14),($1,'Fatura Kesilince → RabbitMQ & Bildirim','finance.invoice.issued','PUBLISH_WEBHOOK',TRUE,38),($1,'QC Fail → Otomatik NCR Uyarısı','quality.check.failed','CREATE_QUALITY_ALERT',TRUE,5)")
                .bind(tid).execute(&mut *tx).await?;
            sqlx::query("INSERT INTO chatter_messages (tenant_id, entity_type, entity_id, author_name, message_type, body) VALUES ($1,'sales_order','global','Ahmet Yılmaz (Genel Müdür)','COMMENT','Q4 OEM sevkiyat takvimi Gemlik liman planıyla senkronize edildi.'),($1,'sales_order','global','Zeynep Çelik','INTERNAL_NOTE','IATF 16949 lot etiketleri BOSB-ANA depoda hazır.')")
                .bind(tid).execute(&mut *tx).await?;
        } else {
            sqlx::query("INSERT INTO projects (tenant_id, code, name, customer_name, manager_name, budget) VALUES ($1,'PRJ-DOS27','2027 Milano İpek Koleksiyonu','Milano Moda Tessile S.r.l.','Fatma Aksoy',620000)")
                .bind(tid).execute(&mut *tx).await?;
            sqlx::query("INSERT INTO helpdesk_tickets (tenant_id, ticket_no, subject, customer_name, category, priority, stage, sla_deadline, assignee_name) VALUES ($1,'HD-DOS01','Pantone renk lot onay talebi','Milano Moda Tessile S.r.l.','QUALITY','MEDIUM','NEW',NOW() + INTERVAL '24 hours','Fatma Aksoy')")
                .bind(tid).execute(&mut *tx).await?;
            sqlx::query("INSERT INTO chatter_messages (tenant_id, entity_type, entity_id, author_name, message_type, body) VALUES ($1,'sales_order','global','Fatma Aksoy','INTERNAL_NOTE','DOSAB boyahane parti #18 onaylandı.')")
                .bind(tid).execute(&mut *tx).await?;
        }

        tx.commit().await?;
        println!("Seeded Odoo 18 Enterprise suite for tenant {tid}");
    }
    Ok(())
}

async fn ensure_base_roles_and_modules(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    tenant_id: Uuid,
    is_super_admin: bool,
    admin_email: &str,
    admin_name: &str,
    password: &str,
) -> anyhow::Result<Uuid> {
    let role_id = Uuid::new_v4();
    sqlx::query(
        "INSERT INTO roles (id, tenant_id, code, name, description, is_system) VALUES ($1, $2, 'ADMIN', 'Yönetici', 'Tam yetkili şirket yöneticisi', TRUE)",
    )
    .bind(role_id)
    .bind(tenant_id)
    .execute(&mut **tx)
    .await?;

    sqlx::query(
        "INSERT INTO role_permissions (tenant_id, role_id, permission_id) SELECT $1, $2, id FROM permissions WHERE key <> 'admin.tenants'",
    )
    .bind(tenant_id)
    .bind(role_id)
    .execute(&mut **tx)
    .await?;

    let ops_role = Uuid::new_v4();
    sqlx::query(
        "INSERT INTO roles (id, tenant_id, code, name, description, is_system) VALUES ($1, $2, 'OPERATOR', 'Üretim & Depo Operatörü', 'Stok ve iş emri yönetimi', FALSE)",
    )
    .bind(ops_role)
    .bind(tenant_id)
    .execute(&mut **tx)
    .await?;

    sqlx::query(
        "INSERT INTO role_permissions (tenant_id, role_id, permission_id) SELECT $1, $2, id FROM permissions WHERE key IN ('dashboard.read','inventory.read','inventory.write','manufacturing.read','manufacturing.write')",
    )
    .bind(tenant_id)
    .bind(ops_role)
    .execute(&mut **tx)
    .await?;

    let pw_hash = hash_password(password)?;
    let user_id = Uuid::new_v4();
    sqlx::query(
        "INSERT INTO users (id, tenant_id, email, password_hash, full_name, locale, is_super_admin) VALUES ($1, $2, $3, $4, $5, 'tr-TR', $6)",
    )
    .bind(user_id)
    .bind(tenant_id)
    .bind(admin_email)
    .bind(&pw_hash)
    .bind(admin_name)
    .bind(is_super_admin)
    .execute(&mut **tx)
    .await?;

    sqlx::query("INSERT INTO user_roles (tenant_id, user_id, role_id) VALUES ($1, $2, $3)")
        .bind(tenant_id)
        .bind(user_id)
        .bind(role_id)
        .execute(&mut **tx)
        .await?;

    for mkey in ["finance", "sales", "purchasing", "inventory", "crm", "hr", "reports", "integrations", "manufacturing"] {
        sqlx::query("INSERT INTO tenant_modules (tenant_id, module_key, enabled) VALUES ($1, $2, TRUE)")
            .bind(tenant_id)
            .bind(mkey)
            .execute(&mut **tx)
            .await?;
    }

    for (code, name, rate, def) in [
        ("KDV20", "KDV %20 (Standart)", 20.0_f64, true),
        ("KDV10", "KDV %10 (İndirimli)", 10.0_f64, false),
        ("KDV0", "KDV %0 (İhracat İstisnası)", 0.0_f64, false),
    ] {
        sqlx::query("INSERT INTO tax_rates (tenant_id, code, name, rate, country_code, is_default) VALUES ($1, $2, $3, $4, 'TR', $5)")
            .bind(tenant_id)
            .bind(code)
            .bind(name)
            .bind(Decimal::try_from(rate)?)
            .bind(def)
            .execute(&mut **tx)
            .await?;
    }

    Ok(user_id)
}

async fn seed_uludag(pool: &sqlx::PgPool, use_local_role: bool) -> anyhow::Result<()> {
    let exists: Option<Uuid> = sqlx::query_scalar("SELECT tenant_id FROM public.lookup_user_for_login('uludag-otomotiv', 'admin@uludagoto.com.tr')")
        .fetch_optional(pool)
        .await?;
    if exists.is_some() {
        println!("Tenant 'uludag-otomotiv' already seeded — skipping.");
        return Ok(());
    }

    let tenant_id = Uuid::new_v4();
    let mut tx = begin_tenant_tx(pool, tenant_id, use_local_role).await?;

    sqlx::query(
        "INSERT INTO tenants (id, slug, name, industry_profile, default_locale, default_currency, is_demo) VALUES ($1, 'uludag-otomotiv', 'Uludağ Otomotiv Kalıp A.Ş.', 'AUTOMOTIVE_OSB', 'tr-TR', 'TRY', TRUE)",
    )
    .bind(tenant_id)
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        "INSERT INTO subscriptions (tenant_id, plan_code, status, max_users, max_companies, max_warehouses, current_period_end) VALUES ($1, 'ENTERPRISE_OSB', 'ACTIVE', 250, 20, 50, NOW() + INTERVAL '365 days')",
    )
    .bind(tenant_id)
    .execute(&mut *tx)
    .await?;

    let admin_id = ensure_base_roles_and_modules(
        &mut tx,
        tenant_id,
        true,
        "admin@uludagoto.com.tr",
        "Ahmet Yılmaz (Genel Müdür)",
        "Raptor2026!",
    )
    .await?;

    // Companies, Branches & Warehouses
    let comp1 = Uuid::new_v4();
    let comp2 = Uuid::new_v4();
    sqlx::query("INSERT INTO companies (id, tenant_id, code, legal_name, tax_number, tax_office, osb_zone, currency) VALUES ($1, $2, 'ULD-BOSB', 'Uludağ Otomotiv Kalıp A.Ş.', '8920145678', 'Nilüfer VD', 'Bursa OSB (BOSB)', 'TRY')")
        .bind(comp1).bind(tenant_id).execute(&mut *tx).await?;
    sqlx::query("INSERT INTO companies (id, tenant_id, code, legal_name, tax_number, tax_office, osb_zone, currency) VALUES ($1, $2, 'ULD-MET', 'Uludağ Metal Yan Sanayi Ltd.', '8920145999', 'Setbaşı VD', 'Hasanağa OSB (HOSAB)', 'EUR')")
        .bind(comp2).bind(tenant_id).execute(&mut *tx).await?;

    let br1 = Uuid::new_v4();
    let br2 = Uuid::new_v4();
    sqlx::query("INSERT INTO branches (id, tenant_id, company_id, code, name, city, district) VALUES ($1, $2, $3, 'BOSB-01', 'BOSB Ana Fabrika', 'Bursa', 'Nilüfer')")
        .bind(br1).bind(tenant_id).bind(comp1).execute(&mut *tx).await?;
    sqlx::query("INSERT INTO branches (id, tenant_id, company_id, code, name, city, district) VALUES ($1, $2, $3, 'HOSAB-01', 'Hasanağa Pres Tesisi', 'Bursa', 'Nilüfer')")
        .bind(br2).bind(tenant_id).bind(comp2).execute(&mut *tx).await?;

    let wh_main = Uuid::new_v4();
    let wh_raw = Uuid::new_v4();
    let wh_ship = Uuid::new_v4();
    sqlx::query("INSERT INTO warehouses (id, tenant_id, company_id, branch_id, code, name, warehouse_type) VALUES ($1, $2, $3, $4, 'BOSB-ANA', 'BOSB Mamul Deposu', 'MAIN')")
        .bind(wh_main).bind(tenant_id).bind(comp1).bind(br1).execute(&mut *tx).await?;
    sqlx::query("INSERT INTO warehouses (id, tenant_id, company_id, branch_id, code, name, warehouse_type) VALUES ($1, $2, $3, $4, 'BOSB-HAM', 'Hammadde Sac & Rulo Deposu', 'RAW_MATERIAL')")
        .bind(wh_raw).bind(tenant_id).bind(comp1).bind(br1).execute(&mut *tx).await?;
    sqlx::query("INSERT INTO warehouses (id, tenant_id, company_id, branch_id, code, name, warehouse_type) VALUES ($1, $2, $3, $4, 'HOSAB-SVK', 'Hasanağa Sevkiyat Deposu', 'DISPATCH')")
        .bind(wh_ship).bind(tenant_id).bind(comp2).bind(br2).execute(&mut *tx).await?;

    // TDHP Accounts
    let mut acct_ids = std::collections::HashMap::new();
    for (code, name, atype) in [
        ("100", "Kasa", "ASSET"),
        ("102", "Bankalar", "ASSET"),
        ("120", "Alıcılar", "ASSET"),
        ("150", "İlk Madde ve Malzeme", "ASSET"),
        ("152", "Mamuller", "ASSET"),
        ("191", "İndirilecek KDV", "ASSET"),
        ("320", "Satıcılar", "LIABILITY"),
        ("391", "Hesaplanan KDV", "LIABILITY"),
        ("500", "Sermaye", "EQUITY"),
        ("600", "Yurtiçi Satışlar", "REVENUE"),
        ("601", "Yurtdışı Satışlar (Gemlik İhracat)", "REVENUE"),
        ("620", "Satılan Mamuller Maliyeti", "EXPENSE"),
        ("770", "Genel Yönetim Giderleri", "EXPENSE"),
    ] {
        let id = Uuid::new_v4();
        acct_ids.insert(code, id);
        sqlx::query("INSERT INTO accounts (id, tenant_id, code, name, account_type, currency, is_system) VALUES ($1, $2, $3, $4, $5, 'TRY', TRUE)")
            .bind(id).bind(tenant_id).bind(code).bind(name).bind(atype).execute(&mut *tx).await?;
    }

    // Bank & Cash
    sqlx::query("INSERT INTO bank_cash_accounts (tenant_id, account_kind, name, bank_name, iban, currency, balance) VALUES ($1, 'BANK', 'BOSB Ticari TL Hesabı', 'Garanti BBVA', 'TR420006200044100006298741', 'TRY', 2485000.00)")
        .bind(tenant_id).execute(&mut *tx).await?;
    sqlx::query("INSERT INTO bank_cash_accounts (tenant_id, account_kind, name, bank_name, iban, currency, balance) VALUES ($1, 'BANK', 'Gemlik İhracat EUR Hesabı', 'İş Bankası', 'TR180006400000222115544332', 'EUR', 142500.00)")
        .bind(tenant_id).execute(&mut *tx).await?;
    sqlx::query("INSERT INTO bank_cash_accounts (tenant_id, account_kind, name, currency, balance) VALUES ($1, 'CASH', 'Merkez Fabrika TL Kasası', 'TRY', 68400.00)")
        .bind(tenant_id).execute(&mut *tx).await?;

    // Categories & Products (2 intentionally low-stock!)
    let cat_mold = Uuid::new_v4();
    let cat_part = Uuid::new_v4();
    let cat_raw = Uuid::new_v4();
    sqlx::query("INSERT INTO product_categories (id, tenant_id, code, name) VALUES ($1,$2,'KALIP','Progresif Pres Kalıpları'),($3,$2,'PARCA','Otomotiv Gövde Parçaları'),($4,$2,'HAM','Sac & Alaşım Hammadde')")
        .bind(cat_mold).bind(tenant_id).bind(cat_part).bind(cat_raw).execute(&mut *tx).await?;

    let products = [
        (cat_part, "BRK-401", "8690001004012", "Şasi Ön Bağlantı Braketi (Tier-1)", "PCS", 185.0, 310.0, 120.0, 540.0, wh_main),
        (cat_part, "GVN-210", "8690001002100", "Alüminyum Döküm Motor Gövdesi", "PCS", 840.0, 1490.0, 40.0, 165.0, wh_main),
        (cat_mold, "KLP-900", "8690001009001", "Progresif Sac Kesme Kalıbı P-900", "SET", 185000.0, 295000.0, 2.0, 4.0, wh_ship),
        (cat_part, "AKS-115", "8690001001158", "Süspansiyon Salıncak Kolu Sol", "PCS", 320.0, 545.0, 80.0, 28.0, wh_main), // LOW STOCK
        (cat_raw, "SAC-37", "8690001000373", "ST37 Soğuk Haddelenmiş Sac Rulo", "KG", 38.5, 48.0, 2000.0, 6450.0, wh_raw),
        (cat_raw, "CNC-08", "8690001000083", "Karbür CNC Kesici Uç (CNMG1204)", "PCS", 215.0, 290.0, 100.0, 24.0, wh_raw), // LOW STOCK
    ];
    let mut prod_ids = Vec::new();
    for (cat, sku, bc, name, unit, cost, sale, min_s, qty, wh) in products {
        let pid = Uuid::new_v4();
        prod_ids.push((pid, sku, Decimal::try_from(cost)?, wh));
        sqlx::query("INSERT INTO products (id, tenant_id, category_id, sku, barcode, name, unit, cost_price, sale_price, min_stock, track_lot) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,TRUE)")
            .bind(pid).bind(tenant_id).bind(cat).bind(sku).bind(bc).bind(name).bind(unit)
            .bind(Decimal::try_from(cost)?).bind(Decimal::try_from(sale)?).bind(Decimal::try_from(min_s)?).execute(&mut *tx).await?;
        sqlx::query("INSERT INTO stock_balances (tenant_id, warehouse_id, product_id, qty_on_hand, avg_cost) VALUES ($1,$2,$3,$4,$5)")
            .bind(tenant_id).bind(wh).bind(pid).bind(Decimal::try_from(qty)?).bind(Decimal::try_from(cost)?).execute(&mut *tx).await?;
        sqlx::query("INSERT INTO stock_movements (tenant_id, company_id, product_id, to_warehouse_id, movement_type, quantity, unit_cost, lot_number, notes, created_by) VALUES ($1,$2,$3,$4,'IN',$5,$6,'LOT-2026-A1','Açılış envanteri',$7)")
            .bind(tenant_id).bind(comp1).bind(pid).bind(wh).bind(Decimal::try_from(qty)?).bind(Decimal::try_from(cost)?).bind(admin_id).execute(&mut *tx).await?;
    }

    // Customers & Suppliers
    let c1 = Uuid::new_v4();
    let c2 = Uuid::new_v4();
    let c3 = Uuid::new_v4();
    sqlx::query("INSERT INTO customers (id, tenant_id, code, name, tax_number, city, segment, currency, credit_limit) VALUES ($1,$4,'MUS-001','Marmara OEM Araç Montaj A.Ş.','4120056789','Bursa','TIER1_OEM','TRY',2500000),($2,$4,'MUS-002','Nilüfer Otomotiv Sistemleri Ltd.','6230098765','Bursa','TIER1_OEM','TRY',950000),($3,$4,'MUS-003','RheinAuto Zulieferer GmbH','DE29874125','Stuttgart','EXPORT','EUR',450000)")
        .bind(c1).bind(c2).bind(c3).bind(tenant_id).execute(&mut *tx).await?;

    let s1 = Uuid::new_v4();
    let s2 = Uuid::new_v4();
    sqlx::query("INSERT INTO suppliers (id, tenant_id, code, name, tax_number, city, currency, payment_terms_days) VALUES ($1,$3,'TED-001','Karabük Yassı Çelik San. A.Ş.','3110045612','Karabük','TRY',45),($2,$3,'TED-002','Bursa CNC Takım & Kalıp Ltd.','5120089412','Bursa','TRY',30)")
        .bind(s1).bind(s2).bind(tenant_id).execute(&mut *tx).await?;

    // Sales & Purchase Orders
    let so1 = Uuid::new_v4();
    let so2 = Uuid::new_v4();
    sqlx::query("INSERT INTO sales_orders (id, tenant_id, company_id, customer_id, warehouse_id, doc_type, order_no, status, currency, subtotal, tax_total, grand_total, notes, created_by) VALUES ($1,$3,$4,$5,$6,'ORDER','SO-BOSB-1041','CONFIRMED','TRY',485000,97000,582000,'Q4 OEM parti sevkiyatı',$7),($2,$3,$4,$8,$6,'QUOTATION','QT-BOSB-1042','DRAFT','EUR',120000,0,120000,'Gemlik Limanı CIF teklif',$7)")
        .bind(so1).bind(so2).bind(tenant_id).bind(comp1).bind(c1).bind(wh_main).bind(admin_id).bind(c3).execute(&mut *tx).await?;
    sqlx::query("INSERT INTO sales_order_lines (tenant_id, sales_order_id, product_id, quantity, unit_price, tax_rate, line_total) VALUES ($1,$2,$3,1000,310,20,310000),($1,$4,$5,80,1490,0,119200)")
        .bind(tenant_id).bind(so1).bind(prod_ids[0].0).bind(so2).bind(prod_ids[1].0).execute(&mut *tx).await?;

    let po1 = Uuid::new_v4();
    sqlx::query("INSERT INTO purchase_orders (id, tenant_id, company_id, supplier_id, warehouse_id, doc_type, order_no, status, currency, subtotal, tax_total, grand_total, notes, created_by) VALUES ($1,$2,$3,$4,$5,'ORDER','PO-HAM-2088','APPROVED','TRY',192500,38500,231000,'5 ton ST37 sac rulo ikmali',$6)")
        .bind(po1).bind(tenant_id).bind(comp1).bind(s1).bind(wh_raw).bind(admin_id).execute(&mut *tx).await?;
    sqlx::query("INSERT INTO purchase_order_lines (tenant_id, purchase_order_id, product_id, quantity, unit_cost, tax_rate, line_total) VALUES ($1,$2,$3,5000,38.5,20,192500)")
        .bind(tenant_id).bind(po1).bind(prod_ids[4].0).execute(&mut *tx).await?;

    // Invoices (clearly flagged is_demo = TRUE)
    for (itype, no, party, dt, sub, tax, gt, paid, status) in [
        ("SALES", "ULD2026000101", "Marmara OEM Araç Montaj A.Ş.", "2026-12-05", 1450000.0, 290000.0, 1740000.0, 1740000.0, "PAID"),
        ("SALES", "ULD2026000102", "Nilüfer Otomotiv Sistemleri Ltd.", "2026-12-14", 680000.0, 136000.0, 816000.0, 400000.0, "PARTIAL"),
        ("SALES", "ULD2026000103", "RheinAuto Zulieferer GmbH", "2026-12-20", 920000.0, 0.0, 920000.0, 0.0, "ISSUED"),
        ("PURCHASE", "KRB2026000845", "Karabük Yassı Çelik San. A.Ş.", "2026-12-08", 940000.0, 188000.0, 1128000.0, 1128000.0, "PAID"),
        ("PURCHASE", "BCN2026000312", "Bursa CNC Takım & Kalıp Ltd.", "2026-12-18", 295000.0, 59000.0, 354000.0, 0.0, "ISSUED"),
    ] {
        sqlx::query("INSERT INTO invoices (tenant_id, company_id, invoice_type, invoice_no, party_name, issue_date, currency, subtotal, tax_total, grand_total, paid_amount, status, is_demo) VALUES ($1,$2,$3,$4,$5,$6,'TRY',$7,$8,$9,$10,$11,TRUE)")
            .bind(tenant_id).bind(comp1).bind(itype).bind(no).bind(party).bind(NaiveDate::parse_from_str(dt, "%Y-%m-%d")?)
            .bind(Decimal::try_from(sub)?).bind(Decimal::try_from(tax)?).bind(Decimal::try_from(gt)?).bind(Decimal::try_from(paid)?).bind(status)
            .execute(&mut *tx).await?;
    }

    // Balanced Double-Entry Journal
    let je1 = Uuid::new_v4();
    sqlx::query("INSERT INTO journal_entries (id, tenant_id, entry_no, entry_date, description, status, created_by) VALUES ($1,$2,'YEV-2026-0001','2026-12-05','Aralık OEM Satış Faturası Tahakkuku (DEMO)','POSTED',$3)")
        .bind(je1).bind(tenant_id).bind(admin_id).execute(&mut *tx).await?;
    sqlx::query("INSERT INTO journal_lines (tenant_id, journal_entry_id, account_id, debit, credit, memo) VALUES ($1,$2,$3,1740000,0,'120 Alıcılar Borç'),($1,$2,$4,0,1450000,'600 Yurtiçi Satışlar'),($1,$2,$5,0,290000,'391 Hesaplanan KDV %20')")
        .bind(tenant_id).bind(je1).bind(acct_ids["120"]).bind(acct_ids["600"]).bind(acct_ids["391"]).execute(&mut *tx).await?;

    let je2 = Uuid::new_v4();
    sqlx::query("INSERT INTO journal_entries (id, tenant_id, entry_no, entry_date, description, status, created_by) VALUES ($1,$2,'YEV-2026-0002','2026-12-08','ST37 Sac Rulo Hammadde Alımı (DEMO)','POSTED',$3)")
        .bind(je2).bind(tenant_id).bind(admin_id).execute(&mut *tx).await?;
    sqlx::query("INSERT INTO journal_lines (tenant_id, journal_entry_id, account_id, debit, credit, memo) VALUES ($1,$2,$3,940000,0,'150 İlk Madde ve Malzeme'),($1,$2,$4,188000,0,'191 İndirilecek KDV %20'),($1,$2,$5,0,1128000,'320 Satıcılar')")
        .bind(tenant_id).bind(je2).bind(acct_ids["150"]).bind(acct_ids["191"]).bind(acct_ids["320"]).execute(&mut *tx).await?;

    // CRM
    sqlx::query("INSERT INTO crm_leads (tenant_id, name, company_name, email, source, segment, status) VALUES ($1,'Selim Kaya','NOSAB Döküm San. A.Ş.','selim@nosabdokum.com.tr','FAIR_WIN','OSB_INDUSTRIAL','QUALIFIED'),($1,'Elena Schmidt','Bavaria E-Drive AG','e.schmidt@bavaria-edrive.de','LINKEDIN','EXPORT','CONTACTED'),($1,'Hakan Demir','Kayapa Makine Ltd.','hakan@kayapamakine.com','REFERRAL','OSB_INDUSTRIAL','NEW')")
        .bind(tenant_id).execute(&mut *tx).await?;
    sqlx::query("INSERT INTO crm_opportunities (tenant_id, title, party_name, stage, expected_value, currency, probability, owner_user_id) VALUES ($1,'EV Batarya Muhafaza Kalıbı (P-2027)','Marmara OEM Araç Montaj A.Ş.','NEGOTIATION',1850000,'TRY',80,$2),($1,'Alüminyum Braket Yıllık Tedarik','RheinAuto Zulieferer GmbH','PROPOSAL',320000,'EUR',60,$2),($1,'Süspansiyon Kolu Faz-2 Hattı','Nilüfer Otomotiv Sistemleri Ltd.','QUALIFIED',740000,'TRY',35,$2),($1,'Pres Kalıp Revizyon Sözleşmesi','NOSAB Döküm San. A.Ş.','NEW',260000,'TRY',15,$2),($1,'Q4 Yedek Parça İhracat Anlaşması','Bavaria E-Drive AG','WON',195000,'EUR',100,$2)")
        .bind(tenant_id).bind(admin_id).execute(&mut *tx).await?;
    sqlx::query("INSERT INTO crm_activities (tenant_id, activity_type, subject) VALUES ($1,'MEETING','Marmara OEM teknik çizim revizyon toplantısı'),($1,'CALL','Gemlik gümrük müşaviri navlun teyidi'),($1,'TASK','IATF 16949 kalite dosya güncellemesi')")
        .bind(tenant_id).execute(&mut *tx).await?;

    // HR
    let d_prod = Uuid::new_v4();
    let d_qc = Uuid::new_v4();
    let d_fin = Uuid::new_v4();
    sqlx::query("INSERT INTO departments (id, tenant_id, code, name) VALUES ($1,$4,'URT','Üretim & Kalıphane'),($2,$4,'KLT','Kalite Güvence (IATF)'),($3,$4,'FIN','Finans & Muhasebe')")
        .bind(d_prod).bind(d_qc).bind(d_fin).bind(tenant_id).execute(&mut *tx).await?;

    let e1 = Uuid::new_v4();
    let e2 = Uuid::new_v4();
    let e3 = Uuid::new_v4();
    let e4 = Uuid::new_v4();
    sqlx::query("INSERT INTO employees (id, tenant_id, employee_no, full_name, email, department_id, base_salary, shift_code, status) VALUES ($1,$5,'EMP-101','Mehmet Aydın','m.aydin@uludagoto.com.tr',$6,62000,'DAY_08_17','ACTIVE'),($2,$5,'EMP-102','Zeynep Çelik','z.celik@uludagoto.com.tr',$7,58000,'SHIFT_A_07_15','ACTIVE'),($3,$5,'EMP-103','Emre Koç','e.koc@uludagoto.com.tr',$8,67000,'DAY_08_17','ACTIVE'),($4,$5,'EMP-104','Ayşe Şahin','a.sahin@uludagoto.com.tr',$6,49000,'SHIFT_B_15_23','ON_LEAVE')")
        .bind(e1).bind(e2).bind(e3).bind(e4).bind(tenant_id).bind(d_prod).bind(d_qc).bind(d_fin).execute(&mut *tx).await?;
    sqlx::query("INSERT INTO leave_requests (tenant_id, employee_id, leave_type, start_date, end_date, days, status, reason) VALUES ($1,$2,'ANNUAL','2026-12-28','2027-01-02',4.0,'PENDING','Yıl sonu yıllık izin talebi'),($1,$3,'SICK','2026-12-22','2026-12-24',2.0,'APPROVED','Sağlık raporu')")
        .bind(tenant_id).bind(e1).bind(e4).execute(&mut *tx).await?;

    // Manufacturing BOM & Work Orders
    let bom1 = Uuid::new_v4();
    sqlx::query("INSERT INTO boms (id, tenant_id, code, product_id, version, industry_profile, notes) VALUES ($1,$2,'BOM-BRK-401',$3,'v2.1','AUTOMOTIVE_OSB','ST37 sac + CNC işlem reçetesi')")
        .bind(bom1).bind(tenant_id).bind(prod_ids[0].0).execute(&mut *tx).await?;
    sqlx::query("INSERT INTO bom_lines (tenant_id, bom_id, component_product_id, quantity, scrap_rate) VALUES ($1,$2,$3,2.45,3.5),($1,$2,$4,0.05,1.0)")
        .bind(tenant_id).bind(bom1).bind(prod_ids[4].0).bind(prod_ids[5].0).execute(&mut *tx).await?;
    sqlx::query("INSERT INTO work_orders (tenant_id, wo_no, bom_id, product_id, warehouse_id, planned_qty, completed_qty, scrap_qty, lot_number, work_center, status, due_date) VALUES ($1,'WO-BOSB-401',$2,$3,$4,1000,640,8,'LOT-26-BRK41','BOSB-PRES-02','IN_PROGRESS','2026-12-30'),($1,'WO-BOSB-402',$2,$3,$4,450,0,0,'LOT-26-BRK42','BOSB-CNC-01','PLANNED','2027-01-06'),($1,'WO-HOSAB-403',NULL,$5,$6,2,2,0,'LOT-26-KLP09','HOSAB-KALIP-01','QC','2026-12-29')")
        .bind(tenant_id).bind(bom1).bind(prod_ids[0].0).bind(wh_main).bind(prod_ids[2].0).bind(wh_ship).execute(&mut *tx).await?;

    sqlx::query("INSERT INTO audit_logs (tenant_id, actor_user_id, action, entity_type, metadata) VALUES ($1,$2,'tenant.seeded','tenant','{\"zone\":\"BOSB\",\"is_demo\":true}'::jsonb)")
        .bind(tenant_id).bind(admin_id).execute(&mut *tx).await?;

    tx.commit().await?;
    println!("Seeded tenant: uludag-otomotiv ({tenant_id})");
    Ok(())
}

async fn seed_ipekyolu(pool: &sqlx::PgPool, use_local_role: bool) -> anyhow::Result<()> {
    let exists: Option<Uuid> = sqlx::query_scalar("SELECT tenant_id FROM public.lookup_user_for_login('ipekyolu-tekstil', 'admin@ipekyolutekstil.com.tr')")
        .fetch_optional(pool)
        .await?;
    if exists.is_some() {
        println!("Tenant 'ipekyolu-tekstil' already seeded — skipping.");
        return Ok(());
    }

    let tenant_id = Uuid::new_v4();
    let mut tx = begin_tenant_tx(pool, tenant_id, use_local_role).await?;

    sqlx::query(
        "INSERT INTO tenants (id, slug, name, industry_profile, default_locale, default_currency, is_demo) VALUES ($1, 'ipekyolu-tekstil', 'İpekYolu Tekstil San. Tic. A.Ş.', 'TEXTILE_DOSAB', 'tr-TR', 'TRY', TRUE)",
    )
    .bind(tenant_id)
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        "INSERT INTO subscriptions (tenant_id, plan_code, status, max_users, max_companies, max_warehouses, current_period_end) VALUES ($1, 'GROWTH', 'TRIAL', 35, 3, 10, NOW() + INTERVAL '14 days')",
    )
    .bind(tenant_id)
    .execute(&mut *tx)
    .await?;

    let _admin_id = ensure_base_roles_and_modules(
        &mut tx,
        tenant_id,
        false,
        "admin@ipekyolutekstil.com.tr",
        "Fatma Aksoy (Operasyon Direktörü)",
        "Raptor2026!",
    )
    .await?;

    let comp = Uuid::new_v4();
    let br = Uuid::new_v4();
    let wh = Uuid::new_v4();
    sqlx::query("INSERT INTO companies (id, tenant_id, code, legal_name, tax_number, osb_zone, currency) VALUES ($1,$2,'IPK-DOSAB','İpekYolu Tekstil San. Tic. A.Ş.','5240011223','DOSAB (Demirtaş OSB)','TRY')")
        .bind(comp).bind(tenant_id).execute(&mut *tx).await?;
    sqlx::query("INSERT INTO branches (id, tenant_id, company_id, code, name, city, district) VALUES ($1,$2,$3,'DOSAB-01','DOSAB Boyahane & Dokuma','Bursa','Osmangazi')")
        .bind(br).bind(tenant_id).bind(comp).execute(&mut *tx).await?;
    sqlx::query("INSERT INTO warehouses (id, tenant_id, company_id, branch_id, code, name, warehouse_type) VALUES ($1,$2,$3,$4,'DOSAB-KUMAŞ','Kumaş Top Deposu','MAIN')")
        .bind(wh).bind(tenant_id).bind(comp).bind(br).execute(&mut *tx).await?;

    let p1 = Uuid::new_v4();
    sqlx::query("INSERT INTO products (id, tenant_id, sku, barcode, name, unit, cost_price, sale_price, min_stock, track_lot) VALUES ($1,$2,'KMS-SZN-01','8695001001015','Bursa İpek Karışımlı Saten Kumaş (Ekru)','M',145.0,260.0,300.0,TRUE)")
        .bind(p1).bind(tenant_id).execute(&mut *tx).await?;
    sqlx::query("INSERT INTO stock_balances (tenant_id, warehouse_id, product_id, qty_on_hand, avg_cost) VALUES ($1,$2,$3,1420.0,145.0)")
        .bind(tenant_id).bind(wh).bind(p1).execute(&mut *tx).await?;
    sqlx::query("INSERT INTO customers (tenant_id, code, name, city, segment, currency) VALUES ($1,'TEX-01','Milano Moda Tessile S.r.l.','Milano','EXPORT','EUR')")
        .bind(tenant_id).execute(&mut *tx).await?;
    sqlx::query("INSERT INTO invoices (tenant_id, company_id, invoice_type, invoice_no, party_name, currency, subtotal, tax_total, grand_total, paid_amount, status, is_demo) VALUES ($1,$2,'SALES','IPK2026000018','Milano Moda Tessile S.r.l.','TRY',420000,0,420000,420000,'PAID',TRUE)")
        .bind(tenant_id).bind(comp).execute(&mut *tx).await?;

    tx.commit().await?;
    println!("Seeded tenant: ipekyolu-tekstil ({tenant_id})");
    Ok(())
}
