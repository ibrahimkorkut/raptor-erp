use std::{net::SocketAddr, time::Instant};

use sqlx::postgres::PgPoolOptions;
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};

use raptor_api::{
    build_router,
    config::AppConfig,
    infrastructure::{rabbitmq::RabbitMqAdapter, redis::RedisAdapter},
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
        "Starting RAPTOR ERP Rust API (Engineered in Bursa)"
    );

    let pool = PgPoolOptions::new()
        .max_connections(10)
        .connect(&config.database_url)
        .await?;

    let redis = RedisAdapter::connect(config.redis_url.as_deref()).await;
    let mq = RabbitMqAdapter::connect(config.rabbitmq_url.as_deref()).await;

    let state = AppState {
        pool,
        redis,
        mq,
        config: config.clone(),
        started_at: Instant::now(),
    };

    let app = build_router(state);
    let addr: SocketAddr = format!("{}:{}", config.host, config.port).parse()?;
    tracing::info!("RAPTOR ERP API listening on http://{addr} (Swagger: http://{addr}/api/docs)");

    let listener = tokio::net::TcpListener::bind(addr).await?;
    axum::serve(listener, app).await?;
    Ok(())
}
