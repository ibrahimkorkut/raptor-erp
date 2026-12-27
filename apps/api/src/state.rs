use std::time::Instant;

use sqlx::PgPool;

use crate::{
    config::AppConfig,
    infrastructure::{rabbitmq::RabbitMqAdapter, redis::RedisAdapter},
};

#[derive(Clone)]
pub struct AppState {
    pub pool: PgPool,
    pub redis: RedisAdapter,
    pub mq: RabbitMqAdapter,
    pub config: AppConfig,
    pub started_at: Instant,
}
