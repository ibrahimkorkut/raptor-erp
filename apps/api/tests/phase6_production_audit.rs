use std::time::Instant;

use axum::{body::Body, http::Request};
use http_body_util::BodyExt;
use raptor_api::{
    build_router,
    config::AppConfig,
    infrastructure::{rabbitmq::RabbitMqAdapter, redis::RedisAdapter},
    state::AppState,
};
use sqlx::postgres::PgPoolOptions;
use tower::ServiceExt;

#[tokio::test]
#[ignore = "Requires live DATABASE_URL pointing to seeded Supabase PostgreSQL"]
async fn phase6_all_tenant_tables_enforce_force_rls_and_metrics_ok() {
    let _ = dotenvy::from_filename("apps/api/.env");
    let _ = dotenvy::dotenv();
    let config = AppConfig::from_env().expect("config");
    let pool = PgPoolOptions::new()
        .max_connections(3)
        .connect(&config.database_url)
        .await
        .expect("connect");

    let rows: Vec<(String, bool, bool, i64)> = sqlx::query_as(
        r#"SELECT c.relname::text, c.relrowsecurity, c.relforcerowsecurity,
                  (SELECT count(*) FROM pg_policy p WHERE p.polrelid = c.oid)
           FROM pg_class c
           JOIN pg_namespace n ON n.oid = c.relnamespace
           JOIN information_schema.columns col
             ON col.table_schema = 'public' AND col.table_name = c.relname AND col.column_name = 'tenant_id'
           WHERE n.nspname = 'public' AND c.relkind = 'r'
           ORDER BY c.relname"#,
    )
    .fetch_all(&pool)
    .await
    .expect("rls audit query");

    let bad: Vec<&str> = rows
        .iter()
        .filter(|(_, rls, force, pol)| !(*rls && *force && *pol >= 1))
        .map(|(n, _, _, _)| n.as_str())
        .collect();
    println!("tenant_id tables audited: {}, violations: {:?}", rows.len(), bad);
    assert!(!rows.is_empty());
    assert!(bad.is_empty(), "tables missing FORCE RLS/policy: {bad:?}");

    let state = AppState {
        pool,
        redis: RedisAdapter::connect(None).await,
        mq: RabbitMqAdapter::connect(None).await,
        config,
        started_at: Instant::now(),
    };
    let app = build_router(state);

    let resp = app
        .clone()
        .oneshot(Request::builder().uri("/api/v1/metrics").body(Body::empty()).unwrap())
        .await
        .unwrap();
    assert_eq!(resp.status(), 200);
    let text = String::from_utf8(resp.into_body().collect().await.unwrap().to_bytes().to_vec()).unwrap();
    assert!(text.contains("raptor_uptime_seconds"));
    assert!(text.contains("raptor_db_pool_size"));

    let resp = app
        .oneshot(Request::builder().uri("/api/openapi.json").body(Body::empty()).unwrap())
        .await
        .unwrap();
    assert_eq!(resp.status(), 200);
}
