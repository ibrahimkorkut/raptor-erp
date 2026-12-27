use std::{net::SocketAddr, time::Instant};

use sqlx::postgres::PgPoolOptions;
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};

use raptor_api::{
    build_router,
    config::AppConfig,
    infrastructure::{outbox::spawn_outbox_worker, rabbitmq::RabbitMqAdapter, redis::RedisAdapter},
    state::AppState,
};

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::registry()
        .with(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "info,raptor_api=debug".into()),
        )
        .with(tracing_subscriber::fmt::layer())
        .init();

    let config = AppConfig::from_env()?;
    tracing::info!(
        environment = %config.environment,
        port = config.port,
        "Starting RAPTOR ERP 2.0 Rust API (Engineered in Bursa)"
    );

    let pool = PgPoolOptions::new()
        .max_connections(10)
        .connect(&config.database_url)
        .await?;

    // SEC-02: In production, fail fast if the DB role bypasses PostgreSQL RLS.
    if config.environment.eq_ignore_ascii_case("production") {
        let mut tx = pool.begin().await?;
        if config.db_use_set_local_role {
            sqlx::query("SET LOCAL ROLE raptor_app").execute(&mut *tx).await?;
        }
        let bypass: bool = sqlx::query_scalar(
            "SELECT rolbypassrls FROM pg_roles WHERE rolname = current_user",
        )
        .fetch_one(&mut *tx)
        .await?;
        tx.rollback().await?;
        if bypass {
            anyhow::bail!(
                "SECURITY VIOLATION: Active DB role has rolbypassrls=true in production. Enable DB_USE_SET_LOCAL_ROLE=true with raptor_app."
            );
        }
        tracing::info!("Verified PostgreSQL RLS enforcement (rolbypassrls=false)");
    }

    let redis = RedisAdapter::connect(config.redis_url.as_deref()).await;
    let mq = RabbitMqAdapter::connect(config.rabbitmq_url.as_deref()).await;

    let state = AppState {
        pool,
        redis,
        mq,
        config: config.clone(),
        started_at: Instant::now(),
    };

    // Start reliable transactional outbox relay worker
    spawn_outbox_worker(state.clone());

    let app = build_router(state);
    let addr: SocketAddr = format!("{}:{}", config.host, config.port).parse()?;
    tracing::info!("RAPTOR ERP API listening on http://{addr} (Swagger: http://{addr}/api/docs)");

    let listener = tokio::net::TcpListener::bind(addr).await?;
    axum::serve(listener, app).await?;
    Ok(())
}
