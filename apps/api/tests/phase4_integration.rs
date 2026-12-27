use std::time::Instant;

use axum::{
    body::Body,
    http::{header, Request, StatusCode},
};
use http_body_util::BodyExt;
use raptor_api::{
    build_router,
    config::AppConfig,
    infrastructure::{db::begin_tenant_tx, rabbitmq::RabbitMqAdapter, redis::RedisAdapter},
    modules::connect::{sign_webhook_payload, validate_webhook_url},
    state::AppState,
};
use serde_json::{json, Value};
use sqlx::postgres::PgPoolOptions;
use tower::ServiceExt;
use uuid::Uuid;

#[test]
fn ssrf_blocks_private_and_loopback_urls() {
    assert!(validate_webhook_url("http://127.0.0.1:8080/hook").is_err());
    assert!(validate_webhook_url("http://localhost/admin").is_err());
    assert!(validate_webhook_url("http://169.254.169.254/latest/meta-data").is_err());
    assert!(validate_webhook_url("http://10.0.0.5/internal").is_err());
    assert!(validate_webhook_url("http://192.168.1.1/router").is_err());
    assert!(validate_webhook_url("ftp://example.com/file").is_err());
    assert!(validate_webhook_url("https://hooks.example.com/raptor").is_ok());
}

#[test]
fn webhook_hmac_signature_is_deterministic() {
    let s1 = sign_webhook_payload("secret", 1700000000, b"{\"ok\":true}");
    let s2 = sign_webhook_payload("secret", 1700000000, b"{\"ok\":true}");
    let s3 = sign_webhook_payload("other", 1700000000, b"{\"ok\":true}");
    assert_eq!(s1, s2);
    assert_ne!(s1, s3);
    assert_eq!(s1.len(), 64);
}

async fn send_json(
    app: axum::Router,
    method: &str,
    uri: &str,
    auth: Option<&str>,
    body: Option<Value>,
) -> (StatusCode, Value) {
    let mut b = Request::builder().method(method).uri(uri);
    if let Some(a) = auth {
        b = b.header("authorization", a);
    }
    let req = if let Some(val) = body {
        b.header(header::CONTENT_TYPE, "application/json")
            .body(Body::from(val.to_string()))
            .unwrap()
    } else {
        b.body(Body::empty()).unwrap()
    };
    let resp = app.oneshot(req).await.unwrap();
    let st = resp.status();
    let bytes = resp.into_body().collect().await.unwrap().to_bytes();
    let v = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
    (st, v)
}

#[tokio::test]
#[ignore = "Requires live DATABASE_URL pointing to seeded Supabase PostgreSQL"]
async fn phase4_studio_connect_docs_packs_rls_e2e() {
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
        config,
        started_at: Instant::now(),
    };
    let app = build_router(state);

    let (_, login_a) = send_json(app.clone(), "POST", "/api/v1/auth/login", None, Some(json!({ "tenant_slug": "uludag-otomotiv", "email": "admin@uludagoto.com.tr", "password": "Raptor2026!" }))).await;
    let bearer_a = format!("Bearer {}", login_a["access_token"].as_str().unwrap());
    let tid_a = Uuid::parse_str(login_a["user"]["tenant_id"].as_str().unwrap()).unwrap();

    let (_, login_b) = send_json(app.clone(), "POST", "/api/v1/auth/login", None, Some(json!({ "tenant_slug": "ipekyolu-tekstil", "email": "admin@ipekyolutekstil.com.tr", "password": "Raptor2026!" }))).await;
    let bearer_b = format!("Bearer {}", login_b["access_token"].as_str().unwrap());

    // 1. Studio 2.0 custom model + record + RLS
    let (st_m, model) = send_json(app.clone(), "POST", "/api/v1/studio/models", Some(&bearer_a), Some(json!({ "model_key": "x_ph4_test", "display_name": "Phase 4 Test Model", "fields_schema": [{"key":"x_note","label":"Note","type":"TEXT"}] }))).await;
    assert_eq!(st_m, StatusCode::OK, "model create failed: {model}");
    let mid = model["id"].as_str().unwrap();

    let (st_rec, _) = send_json(app.clone(), "POST", &format!("/api/v1/studio/models/{mid}/records"), Some(&bearer_a), Some(json!({ "data": { "x_note": "secret-a" } }))).await;
    assert_eq!(st_rec, StatusCode::OK);

    let (_, models_b) = send_json(app.clone(), "GET", "/api/v1/studio/models", Some(&bearer_b), None).await;
    assert!(!models_b.as_array().unwrap().iter().any(|m| m["id"] == mid));

    // 2. Connect: SSRF reject + valid webhook + test delivery + retry + masked secret
    let (st_ssrf, _) = send_json(app.clone(), "POST", "/api/v1/connect/webhooks", Some(&bearer_a), Some(json!({ "name": "Bad", "target_url": "http://127.0.0.1:8080/x", "signing_secret": "123456789" }))).await;
    assert_eq!(st_ssrf, StatusCode::BAD_REQUEST);

    let (st_wh, wh) = send_json(app.clone(), "POST", "/api/v1/connect/webhooks", Some(&bearer_a), Some(json!({ "name": "PH4 Hook", "target_url": "https://hooks.example.com/ph4", "signing_secret": "super-secret-hmac-key" }))).await;
    assert_eq!(st_wh, StatusCode::OK);
    let wh_id = wh["id"].as_str().unwrap();

    let (st_d, deliv) = send_json(app.clone(), "POST", &format!("/api/v1/connect/webhooks/{wh_id}/test"), Some(&bearer_a), None).await;
    assert_eq!(st_d, StatusCode::OK);
    let did = deliv["id"].as_str().unwrap();

    let (st_rt, retried) = send_json(app.clone(), "POST", &format!("/api/v1/connect/deliveries/{did}/retry"), Some(&bearer_a), None).await;
    assert_eq!(st_rt, StatusCode::OK);
    assert_eq!(retried["attempts"], 2);

    let (st_int, saved_int) = send_json(app.clone(), "POST", "/api/v1/connect/integrations", Some(&bearer_a), Some(json!({ "category": "CARGO", "provider_code": "PH4_CARGO", "display_name": "PH4 Cargo", "base_url": "https://cargo.example.com", "secret": "cargo-secret-7788" }))).await;
    assert_eq!(st_int, StatusCode::OK);
    assert_eq!(saved_int["secret_last4"], "7788");
    assert!(!saved_int.to_string().contains("cargo-secret-7788"));

    let (_, whs_b) = send_json(app.clone(), "GET", "/api/v1/connect/webhooks", Some(&bearer_b), None).await;
    assert!(!whs_b.as_array().unwrap().iter().any(|w| w["id"] == wh_id));

    // 3. Document Versioning (v1 & v2)
    let (_, docs) = send_json(app.clone(), "GET", "/api/v1/documents", Some(&bearer_a), None).await;
    let doc_id = docs[0]["id"].as_str().unwrap();
    let (st_v1, v1) = send_json(app.clone(), "POST", &format!("/api/v1/documents/{doc_id}/versions"), Some(&bearer_a), Some(json!({ "content_base64_or_text": "doc-v1", "notes": "v1" }))).await;
    let (st_v2, v2) = send_json(app.clone(), "POST", &format!("/api/v1/documents/{doc_id}/versions"), Some(&bearer_a), Some(json!({ "content_base64_or_text": "doc-v2", "notes": "v2" }))).await;
    assert_eq!(st_v1, StatusCode::OK);
    assert_eq!(st_v2, StatusCode::OK);
    assert!(v2["version_no"].as_i64().unwrap() > v1["version_no"].as_i64().unwrap());
    assert_ne!(v1["sha256_checksum"], v2["sha256_checksum"]);

    // 4. Industry Packs (idempotent install + tenant isolation)
    let (st_p1, _) = send_json(app.clone(), "POST", "/api/v1/industry-packs/AUTOMOTIVE_OSB/install", Some(&bearer_a), None).await;
    let (st_p2, p2) = send_json(app.clone(), "POST", "/api/v1/industry-packs/AUTOMOTIVE_OSB/install", Some(&bearer_a), None).await;
    assert_eq!(st_p1, StatusCode::OK);
    assert_eq!(st_p2, StatusCode::OK);
    assert_eq!(p2["summary"]["fields_added"], 0, "Second install must be idempotent");

    let (_, fields_a) = send_json(app.clone(), "GET", "/api/v1/studio/fields", Some(&bearer_a), None).await;
    let (_, fields_b) = send_json(app.clone(), "GET", "/api/v1/studio/fields", Some(&bearer_b), None).await;
    assert!(fields_a.as_array().unwrap().iter().any(|f| f["field_key"] == "x_ppap_level"));
    assert!(!fields_b.as_array().unwrap().iter().any(|f| f["field_key"] == "x_ppap_level"));

    // Cleanup test records
    let mut tx = begin_tenant_tx(&pool, tid_a, false).await.unwrap();
    let _ = sqlx::query("DELETE FROM studio_models WHERE model_key = 'x_ph4_test'").execute(&mut *tx).await;
    let _ = sqlx::query("DELETE FROM connect_webhooks WHERE name = 'PH4 Hook'").execute(&mut *tx).await;
    let _ = sqlx::query("DELETE FROM connect_integrations WHERE provider_code = 'PH4_CARGO'").execute(&mut *tx).await;
    let _ = sqlx::query("DELETE FROM document_versions WHERE id IN ($1, $2)").bind(Uuid::parse_str(v1["id"].as_str().unwrap()).unwrap()).bind(Uuid::parse_str(v2["id"].as_str().unwrap()).unwrap()).execute(&mut *tx).await;
    let _ = tx.commit().await;
}
