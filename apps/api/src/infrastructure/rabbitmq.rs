use std::{collections::VecDeque, sync::Arc, time::Duration};

use chrono::{DateTime, Utc};
use lapin::{
    options::{BasicPublishOptions, ExchangeDeclareOptions},
    types::FieldTable,
    BasicProperties, Channel, Connection, ConnectionProperties, ExchangeKind,
};
use serde::{Deserialize, Serialize};
use tokio::sync::RwLock;
use uuid::Uuid;

pub const EXCHANGE_NAME: &str = "raptor.events";

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct DomainEvent {
    pub id: Uuid,
    pub routing_key: String,
    pub tenant_id: Option<Uuid>,
    pub payload: serde_json::Value,
    pub transport: String,
    pub published_at: DateTime<Utc>,
}

#[derive(Clone)]
pub struct RabbitMqAdapter {
    channel: Option<Arc<Channel>>,
    history: Arc<RwLock<VecDeque<DomainEvent>>>,
}

impl RabbitMqAdapter {
    pub async fn connect(url: Option<&str>) -> Self {
        let mut channel = None;
        if let Some(amqp_url) = url {
            let fut = Connection::connect(amqp_url, ConnectionProperties::default());
            match tokio::time::timeout(Duration::from_secs(2), fut).await {
                Ok(Ok(conn)) => match conn.create_channel().await {
                    Ok(ch) => {
                        let _ = ch
                            .exchange_declare(
                                EXCHANGE_NAME,
                                ExchangeKind::Topic,
                                ExchangeDeclareOptions {
                                    durable: true,
                                    ..Default::default()
                                },
                                FieldTable::default(),
                            )
                            .await;
                        tracing::info!("Connected to RabbitMQ exchange '{}'", EXCHANGE_NAME);
                        channel = Some(Arc::new(ch));
                    }
                    Err(e) => {
                        tracing::warn!(error = %e, "RabbitMQ channel failed — using in-memory ring buffer");
                    }
                },
                Ok(Err(e)) => {
                    tracing::warn!(error = %e, "RabbitMQ unreachable — using in-memory ring buffer");
                }
                Err(_) => {
                    tracing::warn!("RabbitMQ connect timed out — using in-memory ring buffer");
                }
            }
        } else {
            tracing::info!("RABBITMQ_URL not set — using in-memory event ring buffer");
        }

        Self {
            channel,
            history: Arc::new(RwLock::new(VecDeque::with_capacity(200))),
        }
    }

    pub fn mode(&self) -> &'static str {
        if self.channel.is_some() {
            "rabbitmq"
        } else {
            "memory-fallback"
        }
    }

    pub async fn publish(&self, routing_key: &str, tenant_id: Option<Uuid>, payload: serde_json::Value) {
        let mut transport = "memory-fallback".to_string();
        if let Some(ch) = &self.channel {
            let body = serde_json::json!({
                "routing_key": routing_key,
                "tenant_id": tenant_id,
                "payload": payload,
                "published_at": Utc::now().to_rfc3339(),
            });
            if let Ok(bytes) = serde_json::to_vec(&body) {
                let res = ch
                    .basic_publish(
                        EXCHANGE_NAME,
                        routing_key,
                        BasicPublishOptions::default(),
                        &bytes,
                        BasicProperties::default().with_content_type("application/json".into()),
                    )
                    .await;
                if res.is_ok() {
                    transport = "rabbitmq".to_string();
                }
            }
        }

        let event = DomainEvent {
            id: Uuid::new_v4(),
            routing_key: routing_key.to_string(),
            tenant_id,
            payload,
            transport,
            published_at: Utc::now(),
        };

        let mut buf = self.history.write().await;
        if buf.len() >= 150 {
            buf.pop_back();
        }
        buf.push_front(event);
    }

    pub async fn recent_for_tenant(&self, tenant_id: Uuid, limit: usize) -> Vec<DomainEvent> {
        let buf = self.history.read().await;
        buf.iter()
            .filter(|e| e.tenant_id == Some(tenant_id))
            .take(limit)
            .cloned()
            .collect()
    }
}
