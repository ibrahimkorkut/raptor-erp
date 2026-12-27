use std::time::Instant;

use axum::{
    body::Body,
    http::{header, Request, StatusCode},
};
use http_body_util::BodyExt;
use raptor_api::{
    build_router,
    config::{validate_production_secrets, AppConfig},
    crypto::sign_access_token,
    infrastructure::{
        db::{begin_tenant_tx, sanitize_audit_json},
        rabbitmq::RabbitMqAdapter,
        redis::RedisAdapter,
    },
    middleware::auth::expand_api_key_scopes,
    state::AppState,
};
use serde_json::{json, Value};
use sqlx::postgres::PgPoolOptions;
use tower::ServiceExt;
use uuid::Uuid;

#[test]
fn production_rejects_default_or_short_jwt_secrets() {
    assert!(validate_production_secrets(
        "production",
        "dev-only-change-in-production-access-secret-key-2026",
        "a-very-strong-unique-refresh-secret-key-that-exceeds-32-chars"
    )
    .is_err());
    assert!(validate_production_secrets(
        "production",
        "short-key",
        "a-very-strong-unique-refresh-secret-key-that-exceeds-32-chars"
    )
    .is_err());
    assert!(validate_production_secrets(
        "production",
        "same-strong-secret-key-value-exceeding-32-characters-2026",
        "same-strong-secret-key-value-exceeding-32-characters-2026"
    )
    .is_err());
    assert!(validate_production_secrets(
        "production",
        "unique-strong-access-secret-key-exceeding-32-characters-2026",
        "unique-strong-refresh-secret-key-exceeding-32-characters-2026"
    )
    .is_ok());
    assert!(validate_production_secrets("development", "dev", "dev").is_ok());
}

#[test]
fn audit_sanitizer_strips_sensitive_fields() {
    let input = json!({
        "email": "user@example.com",
        "password_hash": "argon2$secret",
        "totp_secret": "BASE32SECRET",
        "nested": {
            "refresh_token": "jwt.xyz",
            "api_key": "rpt_live_123",
            "safe_note": "ok"
        }
    });
    let clean = sanitize_audit_json(input);
    assert_eq!(clean["email"], "user@example.com");
    assert_eq!(clean["password_hash"], "[REDACTED]");
    assert_eq!(clean["totp_secret"], "[REDACTED]");
    assert_eq!(clean["nested"]["refresh_token"], "[REDACTED]");
    assert_eq!(clean["nested"]["api_key"], "[REDACTED]");
    assert_eq!(clean["nested"]["safe_note"], "ok");
}

#[test]
fn api_key_scope_mapping_works() {
    let (roles, perms) = expand_api_key_scopes(&["read".into(), "sensors.write".into()]);
    assert!(roles.is_empty());
    assert!(perms.contains(&"inventory.read".to_string()));
    assert!(perms.contains(&"sensors.write".to_string()));
    assert!(!perms.contains(&"inventory.write".to_string()));

    let (admin_roles, _) = expand_api_key_scopes(&["*".into()]);
    assert!(admin_roles.contains(&"ADMIN".to_string()));
}

async fn send_json(
    app: axum::Router,
    method: &str,
    uri: &str,
    headers: Vec<(&str, &str)>,
    body: Option<Value>,
) -> (StatusCode, axum::http::HeaderMap, Value) {
    let mut builder = Request::builder().method(method).uri(uri);
    for (k, v) in headers {
        builder = builder.header(k, v);
    }
    let req = if let Some(b) = body {
        builder
            .header(header::CONTENT_TYPE, "application/json")
            .body(Body::from(b.to_string()))
            .unwrap()
    } else {
        builder.body(Body::empty()).unwrap()
    };
    let resp = app.oneshot(req).await.unwrap();
    let status = resp.status();
    let resp_headers = resp.headers().clone();
    let bytes = resp.into_body().collect().await.unwrap().to_bytes();
    let val = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
    (status, resp_headers, val)
}

#[tokio::test]
#[ignore = "Requires live DATABASE_URL pointing to seeded Supabase PostgreSQL"]
async fn phase2_security_rbac_apikey_audit_approvals_search_rls_e2e() {
    let _ = dotenvy::from_filename("apps/api/.env");
    let _ = dotenvy::dotenv();
    let config = AppConfig::from_env().expect("config");
    let pool = PgPoolOptions::new()
        .max_connections(5)
        .connect(&config.database_url)
        .await
        .expect("connect");

    let state = AppState {
        pool: pool.clone(),
        redis: RedisAdapter::connect(None).await,
        mq: RabbitMqAdapter::connect(None).await,
        config: config.clone(),
        started_at: Instant::now(),
    };
    let app = build_router(state);

    // 1. SEC-06: Health endpoint must NOT emit x-powered-by stack fingerprint
    let (st, hdrs, _) = send_json(app.clone(), "GET", "/api/v1/health", vec![], None).await;
    assert_eq!(st, StatusCode::OK);
    assert!(hdrs.get("x-powered-by").is_none(), "x-powered-by must be stripped!");

    // 2. Authenticate Tenant A (uludag-otomotiv) & Tenant B (ipekyolu-tekstil)
    let (st_a, _, login_a) = send_json(
        app.clone(),
        "POST",
        "/api/v1/auth/login",
        vec![],
        Some(json!({
            "tenant_slug": "uludag-otomotiv",
            "email": "admin@uludagoto.com.tr",
            "password": "Raptor2026!"
        })),
    )
    .await;
    assert_eq!(st_a, StatusCode::OK, "login A failed: {login_a}");
    let tok_a = login_a["access_token"].as_str().unwrap().to_string();
    let tid_a = Uuid::parse_str(login_a["user"]["tenant_id"].as_str().unwrap()).unwrap();
    let uid_a = Uuid::parse_str(login_a["user"]["id"].as_str().unwrap()).unwrap();
    let bearer_a = format!("Bearer {tok_a}");

    let (st_b, _, login_b) = send_json(
        app.clone(),
        "POST",
        "/api/v1/auth/login",
        vec![],
        Some(json!({
            "tenant_slug": "ipekyolu-tekstil",
            "email": "admin@ipekyolutekstil.com.tr",
            "password": "Raptor2026!"
        })),
    )
    .await;
    assert_eq!(st_b, StatusCode::OK, "login B failed: {login_b}");
    let tok_b = login_b["access_token"].as_str().unwrap().to_string();
    let bearer_b = format!("Bearer {tok_b}");

    // 3. SEC-03: Low-privilege VIEWER token must receive 403 on ALL previously unprotected write routes
    let (viewer_tok, _) = sign_access_token(
        &config.jwt_secret,
        300,
        uid_a,
        tid_a,
        "uludag-otomotiv",
        "viewer@uludagoto.com.tr",
        false,
        vec!["VIEWER".into()],
        vec!["dashboard.read".into()],
    )
    .unwrap();
    let viewer_auth = format!("Bearer {viewer_tok}");
    for (m, path, body) in [
        ("POST", "/api/v1/calendar/events", json!({"title":"Test","event_date":"2026-12-28"})),
        ("POST", "/api/v1/discuss/channels", json!({"name":"secret"})),
        ("POST", "/api/v1/hr/expenses", json!({"employee_name":"X","description":"Y","amount":10})),
        ("POST", "/api/v1/marketing/campaigns", json!({"name":"X","subject":"Y"})),
        ("POST", "/api/v1/repairs/orders", json!({"customer_name":"X","product_name":"Y","issue_desc":"Z"})),
        ("POST", "/api/v1/events/list", json!({"title":"X","location":"Bursa","event_date":"2026-12-30"})),
        ("POST", "/api/v1/ecommerce/checkout", json!({"items":[]})),
        ("POST", "/api/v1/approvals/chains", json!({"name":"X","entity_type":"PO","steps":[{"level":1,"role":"M"}]})),
        ("GET", "/api/v1/search?q=BRK", Value::Null),
    ] {
        let b = if m == "GET" { None } else { Some(body) };
        let (st, _, _) = send_json(app.clone(), m, path, vec![("authorization", &viewer_auth)], b).await;
        assert_eq!(st, StatusCode::FORBIDDEN, "RBAC breach on {m} {path}");
    }

    // 4. SEC-05: API Key auth (read scope allowed GET, denied POST, revoked denied 401)
    let (st_k, _, created_key) = send_json(
        app.clone(),
        "POST",
        "/api/v1/integrations/api-keys",
        vec![("authorization", &bearer_a)],
        Some(json!({ "name": "Phase2 E2E Read Key", "scopes": ["read"] })),
    )
    .await;
    assert_eq!(st_k, StatusCode::OK, "create key failed: {created_key}");
    let key_id = created_key["id"].as_str().unwrap().to_string();
    let raw_key = created_key["secret_key"].as_str().unwrap().to_string();

    let (st_ok, _, _) = send_json(
        app.clone(),
        "GET",
        "/api/v1/inventory/products",
        vec![("x-api-key", &raw_key)],
        None,
    )
    .await;
    assert_eq!(st_ok, StatusCode::OK, "Valid read API key should access GET products");

    let (st_deny, _, _) = send_json(
        app.clone(),
        "POST",
        "/api/v1/calendar/events",
        vec![("x-api-key", &raw_key)],
        Some(json!({"title":"NoWrite","event_date":"2026-12-28"})),
    )
    .await;
    assert_eq!(st_deny, StatusCode::FORBIDDEN, "Read-only API key must be denied write");

    let (st_rev, _, _) = send_json(
        app.clone(),
        "DELETE",
        &format!("/api/v1/integrations/api-keys/{key_id}"),
        vec![("authorization", &bearer_a)],
        None,
    )
    .await;
    assert_eq!(st_rev, StatusCode::OK);

    let (st_after, _, _) = send_json(
        app.clone(),
        "GET",
        "/api/v1/inventory/products",
        vec![("x-api-key", &raw_key)],
        None,
    )
    .await;
    assert_eq!(st_after, StatusCode::UNAUTHORIZED, "Revoked API key must return 401");

    // 5. SEC-08: Audit immutability trigger + Sessions + Login history + CSV export
    let (st_sess, _, sess) = send_json(app.clone(), "GET", "/api/v1/auth/sessions", vec![("authorization", &bearer_a)], None).await;
    assert_eq!(st_sess, StatusCode::OK);
    assert!(!sess.as_array().unwrap().is_empty());

    let (st_lh, _, lh) = send_json(app.clone(), "GET", "/api/v1/auth/login-history", vec![("authorization", &bearer_a)], None).await;
    assert_eq!(st_lh, StatusCode::OK);
    assert!(!lh.as_array().unwrap().is_empty());

    let mut tx_a = begin_tenant_tx(&pool, tid_a, false).await.unwrap();
    let upd = sqlx::query("UPDATE audit_logs SET action = 'tampered' WHERE id = (SELECT id FROM audit_logs LIMIT 1)")
        .execute(&mut *tx_a)
        .await;
    assert!(upd.is_err(), "audit_logs UPDATE must be blocked by immutability trigger!");
    let _ = tx_a.rollback().await;

    let mut tx_a2 = begin_tenant_tx(&pool, tid_a, false).await.unwrap();
    let del = sqlx::query("DELETE FROM audit_logs WHERE id = (SELECT id FROM audit_logs LIMIT 1)")
        .execute(&mut *tx_a2)
        .await;
    assert!(del.is_err(), "audit_logs DELETE must be blocked by immutability trigger!");
    let _ = tx_a2.rollback().await;

    // 6. Approvals 2-level workflow + Notifications + Global Search + Cross-Tenant RLS
    let (st_ap, _, ap_req) = send_json(
        app.clone(),
        "POST",
        "/api/v1/approvals/requests",
        vec![("authorization", &bearer_a)],
        Some(json!({
            "entity_type": "PURCHASE_ORDER",
            "entity_id": "po-phase2-test",
            "entity_ref": "PO-PH2-TEST",
            "title": "Phase 2 Multi-Level Approval Test",
            "amount": 120000,
            "currency": "TRY"
        })),
    )
    .await;
    assert_eq!(st_ap, StatusCode::OK, "approval create failed: {ap_req}");
    let ap_id = ap_req["id"].as_str().unwrap().to_string();
    assert_eq!(ap_req["total_levels"], 2);
    assert_eq!(ap_req["status"], "PENDING");

    // Step 1 -> advances to Level 2 (still PENDING)
    let (st_d1, _, d1) = send_json(
        app.clone(),
        "POST",
        &format!("/api/v1/approvals/requests/{ap_id}/decide"),
        vec![("authorization", &bearer_a)],
        Some(json!({ "decision": "APPROVED", "comment": "Manager OK" })),
    )
    .await;
    assert_eq!(st_d1, StatusCode::OK);
    assert_eq!(d1["status"], "PENDING");
    assert_eq!(d1["current_level"], 2);

    // Step 2 -> finalizes APPROVED
    let (st_d2, _, d2) = send_json(
        app.clone(),
        "POST",
        &format!("/api/v1/approvals/requests/{ap_id}/decide"),
        vec![("authorization", &bearer_a)],
        Some(json!({ "decision": "APPROVED", "comment": "Finance OK" })),
    )
    .await;
    assert_eq!(st_d2, StatusCode::OK);
    assert_eq!(d2["status"], "APPROVED");

    // Tenant B MUST NOT see Tenant A's approval request or BRK-401 search hit
    let (st_b_ap, _, b_aps) = send_json(app.clone(), "GET", "/api/v1/approvals/requests", vec![("authorization", &bearer_b)], None).await;
    assert_eq!(st_b_ap, StatusCode::OK);
    assert!(
        !b_aps.as_array().unwrap().iter().any(|x| x["entity_ref"] == "PO-PH2-TEST"),
        "RLS VIOLATION: Tenant B saw Tenant A's approval request!"
    );

    let (st_srch_a, _, hits_a) = send_json(app.clone(), "GET", "/api/v1/search?q=BRK-401", vec![("authorization", &bearer_a)], None).await;
    assert_eq!(st_srch_a, StatusCode::OK);
    assert!(!hits_a.as_array().unwrap().is_empty(), "Tenant A search must find BRK-401");

    let (st_srch_b, _, hits_b) = send_json(app.clone(), "GET", "/api/v1/search?q=BRK-401", vec![("authorization", &bearer_b)], None).await;
    assert_eq!(st_srch_b, StatusCode::OK);
    assert!(hits_b.as_array().unwrap().is_empty(), "RLS VIOLATION: Tenant B search found BRK-401!");

    // Notifications live check
    let (st_n, _, notif) = send_json(app.clone(), "GET", "/api/v1/notifications", vec![("authorization", &bearer_a)], None).await;
    assert_eq!(st_n, StatusCode::OK);
    assert!(notif["items"].as_array().unwrap().len() >= 1);

    // Cleanup test approval request & outbox rows we created (keep DB tidy)
    let mut tx_clean = begin_tenant_tx(&pool, tid_a, false).await.unwrap();
    let _ = sqlx::query("DELETE FROM approval_requests WHERE entity_ref = 'PO-PH2-TEST'")
        .execute(&mut *tx_clean)
        .await;
    let _ = sqlx::query("DELETE FROM notifications WHERE body LIKE '%PO-PH2-TEST%' OR title LIKE '%PO-PH2-TEST%'")
        .execute(&mut *tx_clean)
        .await;
    let _ = tx_clean.commit().await;

    // 7. SEC-01: Verify TOTP enforcement using a temporary test user (cleaned up right after)
    let tmp_email = format!("totp-test-{}@uludagoto.com.tr", &Uuid::new_v4().to_string()[..6]);
    let secret = raptor_api::crypto::generate_totp_secret();
    let pw_hash = raptor_api::crypto::hash_password("TotpPass2026!").unwrap();
    let mut tx_u = begin_tenant_tx(&pool, tid_a, false).await.unwrap();
    let tmp_uid: Uuid = sqlx::query_scalar(
        "INSERT INTO users (tenant_id, email, password_hash, full_name, totp_secret, totp_enabled) VALUES ($1, $2, $3, 'TOTP Test', $4, TRUE) RETURNING id",
    )
    .bind(tid_a)
    .bind(&tmp_email)
    .bind(&pw_hash)
    .bind(&secret)
    .fetch_one(&mut *tx_u)
    .await
    .unwrap();
    tx_u.commit().await.unwrap();

    // Missing TOTP code MUST be rejected with 401 TOTP_REQUIRED
    let (st_no_totp, _, no_totp_body) = send_json(
        app.clone(),
        "POST",
        "/api/v1/auth/login",
        vec![],
        Some(json!({ "tenant_slug": "uludag-otomotiv", "email": tmp_email, "password": "TotpPass2026!" })),
    )
    .await;
    assert_eq!(st_no_totp, StatusCode::UNAUTHORIZED);
    assert!(no_totp_body.to_string().contains("TOTP_REQUIRED"), "Expected TOTP_REQUIRED, got {no_totp_body}");

    // Bad TOTP code MUST be rejected
    let (st_bad_totp, _, _) = send_json(
        app.clone(),
        "POST",
        "/api/v1/auth/login",
        vec![],
        Some(json!({ "tenant_slug": "uludag-otomotiv", "email": tmp_email, "password": "TotpPass2026!", "totp_code": "000000" })),
    )
    .await;
    assert_eq!(st_bad_totp, StatusCode::UNAUTHORIZED);

    // Cleanup temporary TOTP user (login_history FK is ON DELETE SET NULL)
    let mut tx_del = begin_tenant_tx(&pool, tid_a, false).await.unwrap();
    let _ = sqlx::query("DELETE FROM users WHERE id = $1").bind(tmp_uid).execute(&mut *tx_del).await;
    let _ = tx_del.commit().await;
}
