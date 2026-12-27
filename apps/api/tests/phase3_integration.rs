use std::time::Instant;

use axum::{
    body::Body,
    http::{header, Request, StatusCode},
};
use http_body_util::BodyExt;
use raptor_api::{
    build_router,
    config::AppConfig,
    crypto::sign_access_token,
    infrastructure::{db::begin_tenant_tx, rabbitmq::RabbitMqAdapter, redis::RedisAdapter},
    modules::{copilot::encrypt_api_key, workflows::evaluate_condition},
    state::AppState,
};
use serde_json::{json, Value};
use sqlx::postgres::PgPoolOptions;
use tower::ServiceExt;
use uuid::Uuid;

#[test]
fn workflow_condition_evaluator_handles_ops() {
    let payload = json!({ "amount": 125000, "zone": "BOSB Otomotiv" });
    assert!(evaluate_condition(&payload, "amount", "gt", &json!(50000)));
    assert!(!evaluate_condition(&payload, "amount", "lt", &json!(50000)));
    assert!(evaluate_condition(&payload, "amount", "gte", &json!(125000)));
    assert!(evaluate_condition(&payload, "amount", "lte", &json!(125000)));
    assert!(evaluate_condition(&payload, "zone", "contains", &json!("bosb")));
    assert!(!evaluate_condition(&payload, "missing", "gt", &json!(0)));
}

#[test]
fn copilot_key_encryption_hides_plaintext() {
    let raw = "sk-test-secret-key-9876";
    let (enc, last4) = encrypt_api_key("master-secret-2026", raw);
    assert_eq!(last4, "9876");
    assert!(!enc.contains(raw));
    assert!(enc.starts_with("v1:"));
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
async fn phase3_flow_copilot_bi_rls_e2e() {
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

    let (st_a, login_a) = send_json(
        app.clone(),
        "POST",
        "/api/v1/auth/login",
        None,
        Some(json!({ "tenant_slug": "uludag-otomotiv", "email": "admin@uludagoto.com.tr", "password": "Raptor2026!" })),
    )
    .await;
    assert_eq!(st_a, StatusCode::OK);
    let bearer_a = format!("Bearer {}", login_a["access_token"].as_str().unwrap());
    let tid_a = Uuid::parse_str(login_a["user"]["tenant_id"].as_str().unwrap()).unwrap();
    let uid_a = Uuid::parse_str(login_a["user"]["id"].as_str().unwrap()).unwrap();

    let (st_b, login_b) = send_json(
        app.clone(),
        "POST",
        "/api/v1/auth/login",
        None,
        Some(json!({ "tenant_slug": "ipekyolu-tekstil", "email": "admin@ipekyolutekstil.com.tr", "password": "Raptor2026!" })),
    )
    .await;
    assert_eq!(st_b, StatusCode::OK);
    let bearer_b = format!("Bearer {}", login_b["access_token"].as_str().unwrap());

    // 1. RAPTOR Flow: Run seeded PO workflow TRUE branch (>50k) & FALSE branch (<=50k)
    let (st_w, wfs) = send_json(app.clone(), "GET", "/api/v1/workflows", Some(&bearer_a), None).await;
    assert_eq!(st_w, StatusCode::OK);
    let po_wf = wfs
        .as_array()
        .unwrap()
        .iter()
        .find(|w| w["trigger_event"] == "purchasing.order.created")
        .expect("seeded PO workflow");
    let wf_id = po_wf["id"].as_str().unwrap();

    let (st_r1, run_true) = send_json(
        app.clone(),
        "POST",
        &format!("/api/v1/workflows/{wf_id}/run"),
        Some(&bearer_a),
        Some(json!({ "payload": { "amount": 125000, "ref": "PO-FLOW-TRUE" } })),
    )
    .await;
    assert_eq!(st_r1, StatusCode::OK, "run true failed: {run_true}");
    assert_eq!(run_true["status"], "COMPLETED");
    assert!(run_true["steps"].as_array().unwrap().iter().any(|s| s["node_type"] == "APPROVAL"));

    let (st_r2, run_false) = send_json(
        app.clone(),
        "POST",
        &format!("/api/v1/workflows/{wf_id}/run"),
        Some(&bearer_a),
        Some(json!({ "payload": { "amount": 12000, "ref": "PO-FLOW-FALSE" } })),
    )
    .await;
    assert_eq!(st_r2, StatusCode::OK);
    assert!(!run_false["steps"].as_array().unwrap().iter().any(|s| s["node_type"] == "APPROVAL"));

    // Tenant B must see 0 of Tenant A's workflows
    let (_, wfs_b) = send_json(app.clone(), "GET", "/api/v1/workflows", Some(&bearer_b), None).await;
    assert!(!wfs_b.as_array().unwrap().iter().any(|w| w["id"] == wf_id));

    // 2. RAPTOR Copilot: RBAC refusal, tenant isolation, 2-phase confirmation, masked provider key
    let (copilot_only_tok, _) = sign_access_token(
        &config.jwt_secret,
        300,
        uid_a,
        tid_a,
        "uludag-otomotiv",
        "no-fin@uludagoto.com.tr",
        false,
        vec!["BASIC".into()],
        vec!["copilot.use".into()],
    )
    .unwrap();
    let (_, denied_chat) = send_json(
        app.clone(),
        "POST",
        "/api/v1/copilot/chat",
        Some(&format!("Bearer {copilot_only_tok}")),
        Some(json!({ "message": "Aylık finansal rapor hazırla" })),
    )
    .await;
    assert!(denied_chat["reply"].as_str().unwrap().contains("Yetkiniz yok"), "RBAC leak: {denied_chat}");
    assert!(denied_chat["data_cards"].as_array().unwrap().is_empty());

    let (st_c, chat_a) = send_json(
        app.clone(),
        "POST",
        "/api/v1/copilot/chat",
        Some(&bearer_a),
        Some(json!({ "message": "Aylık finansal rapor hazırla" })),
    )
    .await;
    assert_eq!(st_c, StatusCode::OK);
    assert!(!chat_a["data_cards"].as_array().unwrap().is_empty());

    let (_, chat_b_stock) = send_json(
        app.clone(),
        "POST",
        "/api/v1/copilot/chat",
        Some(&bearer_b),
        Some(json!({ "message": "Hangi ürünler azalıyor?" })),
    )
    .await;
    assert!(!chat_b_stock["reply"].as_str().unwrap().contains("AKS-115"), "Tenant B Copilot leaked Tenant A stock!");

    // Proposal requires valid confirmation_token
    let (_, prop_resp) = send_json(
        app.clone(),
        "POST",
        "/api/v1/copilot/chat",
        Some(&bearer_a),
        Some(json!({ "message": "Kritik stok bildirimi oluştur" })),
    )
    .await;
    let action_id = prop_resp["proposal"]["action_id"].as_str().unwrap();
    let ctok = prop_resp["proposal"]["confirmation_token"].as_str().unwrap();

    let (st_bad_tok, _) = send_json(
        app.clone(),
        "POST",
        &format!("/api/v1/copilot/actions/{action_id}/confirm"),
        Some(&bearer_a),
        Some(json!({ "confirmation_token": "wrong-token" })),
    )
    .await;
    assert_eq!(st_bad_tok, StatusCode::FORBIDDEN);

    let (st_ok_tok, _) = send_json(
        app.clone(),
        "POST",
        &format!("/api/v1/copilot/actions/{action_id}/confirm"),
        Some(&bearer_a),
        Some(json!({ "confirmation_token": ctok })),
    )
    .await;
    assert_eq!(st_ok_tok, StatusCode::OK);

    // Provider API key must never return plaintext
    let secret_raw = "sk-phase3-very-secret-key-4321";
    let (st_p, prov) = send_json(
        app.clone(),
        "POST",
        "/api/v1/copilot/providers",
        Some(&bearer_a),
        Some(json!({ "provider": "GEMINI", "model_name": "gemini-2.5-flash", "api_key": secret_raw })),
    )
    .await;
    assert_eq!(st_p, StatusCode::OK);
    assert_eq!(prov["key_last4"], "4321");
    assert!(!prov.to_string().contains(secret_raw));

    // 3. Advanced BI: Analytics, dashboards & saved reports + RLS
    let (st_bi, bi_fin) = send_json(app.clone(), "GET", "/api/v1/bi/analytics?domain=FINANCE", Some(&bearer_a), None).await;
    assert_eq!(st_bi, StatusCode::OK);
    assert_eq!(bi_fin["domain"], "FINANCE");

    let (st_dr, reps_a) = send_json(app.clone(), "GET", "/api/v1/bi/reports", Some(&bearer_a), None).await;
    assert_eq!(st_dr, StatusCode::OK);
    let rep_id = reps_a[0]["id"].as_str().unwrap();
    let (st_run_rep, run_rep) = send_json(app.clone(), "POST", &format!("/api/v1/bi/reports/{rep_id}/run"), Some(&bearer_a), None).await;
    assert_eq!(st_run_rep, StatusCode::OK);
    assert!(run_rep["result"]["rows"].is_array());

    let (_, reps_b) = send_json(app.clone(), "GET", "/api/v1/bi/reports", Some(&bearer_b), None).await;
    assert!(!reps_b.as_array().unwrap().iter().any(|r| r["id"] == rep_id));

    // Cleanup test records
    let mut tx = begin_tenant_tx(&pool, tid_a, false).await.unwrap();
    let _ = sqlx::query("DELETE FROM approval_requests WHERE entity_ref IN ('PO-FLOW-TRUE','PO-FLOW-FALSE')").execute(&mut *tx).await;
    let _ = sqlx::query("DELETE FROM ai_provider_configs WHERE key_last4 = '4321'").execute(&mut *tx).await;
    let _ = sqlx::query("DELETE FROM workflow_runs WHERE trigger_payload->>'ref' IN ('PO-FLOW-TRUE','PO-FLOW-FALSE')").execute(&mut *tx).await;
    let _ = tx.commit().await;
}
