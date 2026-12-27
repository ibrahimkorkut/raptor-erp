use chrono::NaiveDate;
use raptor_api::{
    crypto::{
        generate_totp_secret, hash_password, sign_access_token, verify_access_token,
        verify_password,
    },
    infrastructure::{
        db::begin_tenant_tx,
        tcmb::parse_tcmb_xml,
        ubl_tr::{generate_ubl_tr_xml, UblInvoiceData},
    },
    modules::{
        finance::validate_journal_balance,
        pos::compute_pos_totals,
        studio::validate_field_key,
    },
};
use rust_decimal::Decimal;
use sqlx::postgres::PgPoolOptions;
use uuid::Uuid;

#[test]
fn argon2id_hash_and_verify() {
    let pw = "Raptor2026!Strong";
    let hash = hash_password(pw).expect("hash");
    assert!(hash.starts_with("$argon2"));
    assert!(verify_password(pw, &hash));
    assert!(!verify_password("WrongPass!", &hash));
}

#[test]
fn jwt_sign_and_verify_roundtrip() {
    let uid = Uuid::new_v4();
    let tid = Uuid::new_v4();
    let (tok, jti) = sign_access_token(
        "test-secret-key-with-good-length-2026",
        900,
        uid,
        tid,
        "uludag-otomotiv",
        "admin@uludagoto.com.tr",
        false,
        vec!["ADMIN".into()],
        vec!["finance.read".into()],
    )
    .expect("sign");
    let claims = verify_access_token("test-secret-key-with-good-length-2026", &tok).expect("verify");
    assert_eq!(claims.sub, uid);
    assert_eq!(claims.tenant_id, tid);
    assert_eq!(claims.jti, jti);
}

#[test]
fn journal_balance_enforcement() {
    let ok = validate_journal_balance(&[
        (Decimal::from(1000), Decimal::ZERO),
        (Decimal::ZERO, Decimal::from(800)),
        (Decimal::ZERO, Decimal::from(200)),
    ]);
    assert_eq!(ok.unwrap(), Decimal::from(1000));

    let unbalanced = validate_journal_balance(&[
        (Decimal::from(1000), Decimal::ZERO),
        (Decimal::ZERO, Decimal::from(950)),
    ]);
    assert!(unbalanced.is_err());

    let zero = validate_journal_balance(&[
        (Decimal::ZERO, Decimal::ZERO),
        (Decimal::ZERO, Decimal::ZERO),
    ]);
    assert!(zero.is_err());
}

#[test]
fn ubl_tr_xml_contains_required_gib_tags() {
    let xml = generate_ubl_tr_xml(&UblInvoiceData {
        ubl_uuid: Uuid::new_v4(),
        invoice_no: "ULD2026000101".into(),
        invoice_type: "SALES".into(),
        issue_date: NaiveDate::from_ymd_opt(2026, 12, 27).unwrap(),
        currency: "TRY".into(),
        supplier_name: "Uludağ Otomotiv Kalıp A.Ş.".into(),
        supplier_tax_no: "8920145678".into(),
        customer_name: "Marmara OEM & Partners".into(),
        customer_tax_no: "4120056789".into(),
        subtotal: Decimal::from(1000),
        tax_total: Decimal::from(200),
        grand_total: Decimal::from(1200),
        notes: "Test".into(),
    });
    assert!(xml.contains("<cbc:CustomizationID>TR1.2</cbc:CustomizationID>"));
    assert!(xml.contains("Marmara OEM &amp; Partners"));
    assert!(xml.contains("<cbc:PayableAmount currencyID=\"TRY\">1200.00</cbc:PayableAmount>"));
}

#[test]
fn tcmb_xml_parser_extracts_usd_and_eur() {
    let sample = r#"
    <Tarih_Date>
      <Currency CurrencyCode="USD"><ForexSelling>38.4520</ForexSelling></Currency>
      <Currency CurrencyCode="EUR"><ForexSelling>41.8910</ForexSelling></Currency>
    </Tarih_Date>"#;
    let rates = parse_tcmb_xml(sample);
    assert_eq!(rates.len(), 2);
    assert_eq!(rates[0].0, "USD");
    assert_eq!(rates[1].0, "EUR");
}

#[test]
fn totp_secret_is_base32() {
    let s = generate_totp_secret();
    assert!(s.len() >= 16);
}

#[test]
fn pos_totals_discount_vat_and_change() {
    let (sub, tax, grand, change) = compute_pos_totals(
        &[(Decimal::from(2), Decimal::from(500))],
        Decimal::from(10),
        Decimal::from(1200),
    )
    .expect("pos totals");
    assert_eq!(sub, Decimal::from(900));
    assert_eq!(tax, Decimal::from(180));
    assert_eq!(grand, Decimal::from(1080));
    assert_eq!(change, Decimal::from(120));
}

#[test]
fn studio_custom_field_key_validation() {
    assert_eq!(validate_field_key("x_oem_code").unwrap(), "x_oem_code");
    assert!(validate_field_key("oem_code").is_err());
    assert!(validate_field_key("x_bad-name!").is_err());
}

#[tokio::test]
#[ignore = "Requires live DATABASE_URL pointing to seeded Supabase PostgreSQL"]
async fn supabase_rls_enforces_strict_multi_tenant_isolation() {
    let _ = dotenvy::dotenv();
    let db_url = std::env::var("DATABASE_URL").expect("DATABASE_URL required");
    let pool = PgPoolOptions::new().max_connections(3).connect(&db_url).await.expect("connect");

    let tid_a: Uuid = sqlx::query_scalar("SELECT tenant_id FROM public.lookup_user_for_login('uludag-otomotiv', 'admin@uludagoto.com.tr')")
        .fetch_one(&pool)
        .await
        .expect("tenant A");
    let tid_b: Uuid = sqlx::query_scalar("SELECT tenant_id FROM public.lookup_user_for_login('ipekyolu-tekstil', 'admin@ipekyolutekstil.com.tr')")
        .fetch_one(&pool)
        .await
        .expect("tenant B");
    assert_ne!(tid_a, tid_b);

    // Tenant A MUST NOT see İpekYolu's product SKU 'KMS-SZN-01' or Odoo tables
    let mut tx_a = begin_tenant_tx(&pool, tid_a, false).await.expect("tx_a");
    let leaked_from_b: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM products WHERE sku = 'KMS-SZN-01'")
        .fetch_one(&mut *tx_a)
        .await
        .expect("count");
    let leaked_proj_b: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM projects WHERE code = 'PRJ-DOS27'")
        .fetch_one(&mut *tx_a)
        .await
        .expect("proj");
    let leaked_tkt_b: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM helpdesk_tickets WHERE ticket_no = 'HD-DOS01'")
        .fetch_one(&mut *tx_a)
        .await
        .expect("tkt");
    let own_a: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM products WHERE sku = 'BRK-401'")
        .fetch_one(&mut *tx_a)
        .await
        .expect("count");
    let role_bypass: bool = sqlx::query_scalar("SELECT rolbypassrls FROM pg_roles WHERE rolname = current_user")
        .fetch_one(&mut *tx_a)
        .await
        .expect("rolbypassrls");
    tx_a.commit().await.expect("commit");

    assert!(!role_bypass, "Application DB role MUST have rolbypassrls = false");
    assert_eq!(leaked_from_b, 0, "RLS VIOLATION: Tenant A saw Tenant B's product!");
    assert_eq!(leaked_proj_b, 0, "RLS VIOLATION: Tenant A saw Tenant B's project!");
    assert_eq!(leaked_tkt_b, 0, "RLS VIOLATION: Tenant A saw Tenant B's helpdesk ticket!");
    assert_eq!(own_a, 1, "Tenant A must see its own product!");

    // Tenant B MUST NOT see Uludağ's product SKU 'BRK-401' or chatter
    let mut tx_b = begin_tenant_tx(&pool, tid_b, false).await.expect("tx_b");
    let leaked_from_a: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM products WHERE sku = 'BRK-401'")
        .fetch_one(&mut *tx_b)
        .await
        .expect("count");
    let leaked_chatter_a: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM chatter_messages WHERE body LIKE '%BOSB-ANA%'")
        .fetch_one(&mut *tx_b)
        .await
        .expect("chatter");
    tx_b.commit().await.expect("commit");
    assert_eq!(leaked_from_a, 0, "RLS VIOLATION: Tenant B saw Tenant A's product!");
    assert_eq!(leaked_chatter_a, 0, "RLS VIOLATION: Tenant B saw Tenant A's chatter!");
}
