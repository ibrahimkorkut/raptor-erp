use axum::{extract::State, routing::get, Json, Router};
use serde::Serialize;
use utoipa::ToSchema;

use crate::state::AppState;

#[derive(Serialize, ToSchema)]
pub struct HealthResponse {
    pub status: String,
    pub service: String,
    pub version: String,
    pub environment: String,
    pub uptime_secs: u64,
    pub database: String,
    pub redis_mode: String,
    pub rabbitmq_mode: String,
}

#[utoipa::path(
    get,
    path = "/api/v1/health",
    responses((status = 200, description = "Service health status", body = HealthResponse))
)]
pub async fn health_check(State(state): State<AppState>) -> Json<HealthResponse> {
    let db_ok = sqlx::query_scalar::<_, i32>("SELECT 1")
        .fetch_one(&state.pool)
        .await
        .is_ok();

    Json(HealthResponse {
        status: if db_ok { "ok".to_string() } else { "degraded".to_string() },
        service: "raptor-api-rust".to_string(),
        version: env!("CARGO_PKG_VERSION").to_string(),
        environment: state.config.environment.clone(),
        uptime_secs: state.started_at.elapsed().as_secs(),
        database: if db_ok { "connected".to_string() } else { "unreachable".to_string() },
        redis_mode: state.redis.mode().to_string(),
        rabbitmq_mode: state.mq.mode().to_string(),
    })
}

/// Prometheus text exposition (v0.0.4). No tenant data, no secrets.
pub async fn metrics(State(state): State<AppState>) -> impl axum::response::IntoResponse {
    let db_ok = sqlx::query_scalar::<_, i32>("SELECT 1")
        .fetch_one(&state.pool)
        .await
        .is_ok();
    let redis_connected = (state.redis.mode() != "memory") as i32;
    let mq_connected = (state.mq.mode() != "memory") as i32;
    let body = format!(
        "# HELP raptor_info Build information\n# TYPE raptor_info gauge\nraptor_info{{version=\"{}\"}} 1\n\
# HELP raptor_uptime_seconds Process uptime in seconds\n# TYPE raptor_uptime_seconds counter\nraptor_uptime_seconds {}\n\
# HELP raptor_db_up Database reachable\n# TYPE raptor_db_up gauge\nraptor_db_up {}\n\
# HELP raptor_db_pool_size Open DB pool connections\n# TYPE raptor_db_pool_size gauge\nraptor_db_pool_size {}\n\
# HELP raptor_db_pool_idle Idle DB pool connections\n# TYPE raptor_db_pool_idle gauge\nraptor_db_pool_idle {}\n\
# HELP raptor_redis_connected Redis backend connected (0 = in-memory fallback)\n# TYPE raptor_redis_connected gauge\nraptor_redis_connected {}\n\
# HELP raptor_rabbitmq_connected RabbitMQ connected (0 = in-memory fallback)\n# TYPE raptor_rabbitmq_connected gauge\nraptor_rabbitmq_connected {}\n",
        env!("CARGO_PKG_VERSION"),
        state.started_at.elapsed().as_secs(),
        db_ok as i32,
        state.pool.size(),
        state.pool.num_idle(),
        redis_connected,
        mq_connected,
    );
    (
        [(axum::http::header::CONTENT_TYPE, "text/plain; version=0.0.4; charset=utf-8")],
        body,
    )
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/health", get(health_check))
        .route("/metrics", get(metrics))
}
