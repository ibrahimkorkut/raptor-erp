use std::{
    collections::HashMap,
    sync::Arc,
    time::{Duration, Instant},
};

use redis::{aio::ConnectionManager, AsyncCommands};
use tokio::sync::RwLock;

#[derive(Clone)]
pub struct RedisAdapter {
    conn: Option<ConnectionManager>,
    fallback: Arc<RwLock<HashMap<String, (String, Instant)>>>,
    rate_fallback: Arc<RwLock<HashMap<String, (u64, Instant)>>>,
}

impl RedisAdapter {
    pub async fn connect(url: Option<&str>) -> Self {
        let mut conn = None;
        if let Some(redis_url) = url {
            match redis::Client::open(redis_url) {
                Ok(client) => match tokio::time::timeout(
                    Duration::from_secs(2),
                    ConnectionManager::new(client),
                )
                .await
                {
                    Ok(Ok(cm)) => {
                        tracing::info!("Connected to Redis at {}", redis_url);
                        conn = Some(cm);
                    }
                    Ok(Err(e)) => {
                        tracing::warn!(error = %e, "Redis unreachable — using in-memory TTL fallback");
                    }
                    Err(_) => {
                        tracing::warn!("Redis connect timed out — using in-memory TTL fallback");
                    }
                },
                Err(e) => {
                    tracing::warn!(error = %e, "Invalid REDIS_URL — using in-memory TTL fallback");
                }
            }
        } else {
            tracing::info!("REDIS_URL not set — using in-memory TTL fallback");
        }

        Self {
            conn,
            fallback: Arc::new(RwLock::new(HashMap::new())),
            rate_fallback: Arc::new(RwLock::new(HashMap::new())),
        }
    }

    pub fn mode(&self) -> &'static str {
        if self.conn.is_some() {
            "redis"
        } else {
            "memory-fallback"
        }
    }

    pub async fn set_ex(&self, key: &str, value: &str, ttl_secs: u64) {
        if let Some(mut cm) = self.conn.clone() {
            let res: Result<(), _> = cm.set_ex(key, value, ttl_secs).await;
            if res.is_ok() {
                return;
            }
        }
        let mut map = self.fallback.write().await;
        map.insert(
            key.to_string(),
            (value.to_string(), Instant::now() + Duration::from_secs(ttl_secs)),
        );
    }

    pub async fn exists(&self, key: &str) -> bool {
        if let Some(mut cm) = self.conn.clone() {
            if let Ok(exists) = cm.exists::<_, bool>(key).await {
                return exists;
            }
        }
        let mut map = self.fallback.write().await;
        if let Some((_, exp)) = map.get(key) {
            if *exp > Instant::now() {
                return true;
            }
            map.remove(key);
        }
        false
    }

    pub async fn blacklist_jti(&self, jti: &str, ttl_secs: u64) {
        self.set_ex(&format!("revoked:jti:{jti}"), "1", ttl_secs).await;
    }

    pub async fn is_jti_revoked(&self, jti: &str) -> bool {
        self.exists(&format!("revoked:jti:{jti}")).await
    }

    /// Sliding window counter used for API rate limiting.
    pub async fn check_rate_limit(&self, key: &str, max_hits: u64, window_secs: u64) -> bool {
        if let Some(mut cm) = self.conn.clone() {
            let rkey = format!("ratelimit:{key}");
            if let Ok(count) = cm.incr::<_, _, u64>(&rkey, 1u64).await {
                if count == 1 {
                    let _: Result<(), _> = cm.expire(&rkey, window_secs as i64).await;
                }
                return count <= max_hits;
            }
        }
        let now = Instant::now();
        let mut map = self.rate_fallback.write().await;
        let entry = map
            .entry(key.to_string())
            .or_insert((0, now + Duration::from_secs(window_secs)));
        if entry.1 <= now {
            *entry = (1, now + Duration::from_secs(window_secs));
            return true;
        }
        entry.0 += 1;
        entry.0 <= max_hits
    }
}
