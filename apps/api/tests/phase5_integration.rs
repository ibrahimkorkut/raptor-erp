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
    modules::industrial::{compute_failure_risk, compute_oee},
    state::AppState,
};
use serde_json::{json, Value};
use sqlx::postgres::PgPoolOptions;
use tower::ServiceExt;
use uuid::Uuid;

#[test]
fn oee_calculation_accuracy() {
    let m = compute_oee(480.0, 48.0, 60.0, 380.0, 20.0);
    // Availability = 432/480 = 90.00%
    // Performance = (60*400)/(432*60) = 400/432 = 92.59%
    // Quality = 380/400 = 95.00%
    // OEE = 0.9 * (400/432) * 0.95 = 79.17%
    assert!((m.availability_pct - 90.0).abs() < 0.01);
    assert!((m.performance_pct - 92.59).abs() < 0.02);
    assert!((m.quality_pct - 95.0).abs() < 0.01);
    assert!((m.oee_pct - 79.17).abs() < 0.02);
}

#[test]
fn predictive_risk_scoring_boundaries() {
    assert_eq!(compute_failure_risk(0.0, 8.0), 0);
    assert!(compute_failure_risk(6.0, 8.0) < 80);
    assert!(compute_failure_risk(8.0, 8.0) >= 80);
    assert_eq!(compute_failure_risk(12.0, 8.0), 98);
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
async fn phase5_mes_oee_predictive_planning_traceability_rls_e2e() {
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

    // 1. MES & OEE
    let (st_wc, wcs) = send_json(app.clone(), "GET", "/api/v1/industrial/work-centers", Some(&bearer_a), None).await;
    assert_eq!(st_wc, StatusCode::OK);
    assert!(wcs.as_array().unwrap().len() >= 3);

    let (st_oee, oee) = send_json(app.clone(), "GET", "/api/v1/industrial/oee", Some(&bearer_a), None).await;
    assert_eq!(st_oee, StatusCode::OK);
    assert!(oee["factory"]["oee_pct"].as_f64().unwrap() > 0.0);

    // 2. Predictive Maintenance sensor alert trigger
    let (st_s, sensor) = send_json(app.clone(), "POST", "/api/v1/industrial/sensors", Some(&bearer_a), Some(json!({ "equipment_name": "BOSB-PRES-01", "metric_name": "vibration_mm_s", "metric_value": 12.5, "threshold_high": 8.0 }))).await;
    assert_eq!(st_s, StatusCode::OK);
    assert!(sensor["risk_score"].as_i64().unwrap() >= 80);

    // 3. Planning Gantt & Bottlenecks
    let (st_pl, plan) = send_json(app.clone(), "GET", "/api/v1/industrial/planning", Some(&bearer_a), None).await;
    assert_eq!(st_pl, StatusCode::OK);
    assert!(plan["bottleneck_count"].as_i64().unwrap() >= 1);

    // 4. Bidirectional Recursive-CTE Traceability
    let (st_tr, graph) = send_json(app.clone(), "GET", "/api/v1/industrial/traceability/graph/LOT-WO-401", Some(&bearer_a), None).await;
    assert_eq!(st_tr, StatusCode::OK, "graph failed: {graph}");
    assert!(graph["upstream"].as_array().unwrap().iter().any(|l| l["lot_code"] == "RAW-ST37-2026A"));
    assert!(graph["downstream"].as_array().unwrap().iter().any(|l| l["lot_code"] == "SHP-MARMARA-901"));

    // 5. Cross-Tenant RLS
    let (_, wcs_b) = send_json(app.clone(), "GET", "/api/v1/industrial/work-centers", Some(&bearer_b), None).await;
    assert!(wcs_b.as_array().unwrap().is_empty());
    let (st_tr_b, _) = send_json(app.clone(), "GET", "/api/v1/industrial/traceability/graph/LOT-WO-401", Some(&bearer_b), None).await;
    assert_eq!(st_tr_b, StatusCode::NOT_FOUND);

    // Cleanup sensor test record
    let mut tx = begin_tenant_tx(&pool, tid_a, false).await.unwrap();
    let _ = sqlx::query("DELETE FROM iot_sensor_readings WHERE id = $1").bind(Uuid::parse_str(sensor["id"].as_str().unwrap()).unwrap()).execute(&mut *tx).await;
    let _ = sqlx::query("DELETE FROM notifications WHERE title LIKE '%BOSB-PRES-01%'").execute(&mut *tx).await;
    let _ = tx.commit().await;
}
