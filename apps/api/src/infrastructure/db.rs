use serde_json::{Map, Value};
use sqlx::{PgPool, Postgres, Transaction};
use uuid::Uuid;

use crate::error::ApiResult;

/// Opens a PostgreSQL transaction scoped to a single tenant using
/// `SET LOCAL ROLE raptor_app` (when enabled) + `SET LOCAL app.current_tenant_id`.
///
/// Using `is_local = true` guarantees that tenant context is automatically cleared
/// when the transaction commits or rolls back — zero connection-pool leakage!
pub async fn begin_tenant_tx(
    pool: &PgPool,
    tenant_id: Uuid,
    use_set_local_role: bool,
) -> ApiResult<Transaction<'_, Postgres>> {
    let mut tx = pool.begin().await?;
    if use_set_local_role {
        sqlx::query("SET LOCAL ROLE raptor_app")
            .execute(&mut *tx)
            .await?;
    }
    sqlx::query("SELECT set_config('app.current_tenant_id', $1, true)")
        .bind(tenant_id.to_string())
        .execute(&mut *tx)
        .await?;
    Ok(tx)
}

/// Strip sensitive secret keys recursively before storing snapshots in `audit_logs`.
pub fn sanitize_audit_json(value: Value) -> Value {
    match value {
        Value::Object(map) => {
            let mut clean = Map::new();
            for (k, v) in map {
                let lk = k.to_lowercase();
                if lk.contains("password")
                    || lk.contains("secret")
                    || lk.contains("token")
                    || lk.contains("key_hash")
                    || lk.contains("api_key")
                {
                    clean.insert(k, Value::String("[REDACTED]".to_string()));
                } else {
                    clean.insert(k, sanitize_audit_json(v));
                }
            }
            Value::Object(clean)
        }
        Value::Array(items) => Value::Array(items.into_iter().map(sanitize_audit_json).collect()),
        other => other,
    }
}

/// Append an immutable entry into `audit_logs` within an existing tenant transaction.
pub async fn write_audit(
    tx: &mut Transaction<'_, Postgres>,
    tenant_id: Uuid,
    actor_user_id: Option<Uuid>,
    action: &str,
    entity_type: &str,
    entity_id: Option<&str>,
    metadata: serde_json::Value,
    ip_address: Option<&str>,
) -> ApiResult<()> {
    write_audit_diff(
        tx,
        tenant_id,
        actor_user_id,
        action,
        entity_type,
        entity_id,
        metadata,
        None,
        None,
        ip_address,
        None,
    )
    .await
}

/// Audit 2.0 helper supporting sanitized before/after JSON diffs & user-agent tracking.
#[allow(clippy::too_many_arguments)]
pub async fn write_audit_diff(
    tx: &mut Transaction<'_, Postgres>,
    tenant_id: Uuid,
    actor_user_id: Option<Uuid>,
    action: &str,
    entity_type: &str,
    entity_id: Option<&str>,
    metadata: Value,
    before_values: Option<Value>,
    after_values: Option<Value>,
    ip_address: Option<&str>,
    user_agent: Option<&str>,
) -> ApiResult<()> {
    let clean_meta = sanitize_audit_json(metadata);
    let clean_before = before_values.map(sanitize_audit_json);
    let clean_after = after_values.map(sanitize_audit_json);

    sqlx::query(
        r#"
        INSERT INTO audit_logs (
            tenant_id, actor_user_id, action, entity_type, entity_id,
            metadata, before_values, after_values, ip_address, user_agent
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        "#,
    )
    .bind(tenant_id)
    .bind(actor_user_id)
    .bind(action)
    .bind(entity_type)
    .bind(entity_id)
    .bind(clean_meta)
    .bind(clean_before)
    .bind(clean_after)
    .bind(ip_address)
    .bind(user_agent)
    .execute(&mut **tx)
    .await?;
    Ok(())
}
