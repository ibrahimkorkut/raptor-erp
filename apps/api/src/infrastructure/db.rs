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
    sqlx::query(
        r#"
        INSERT INTO audit_logs (tenant_id, actor_user_id, action, entity_type, entity_id, metadata, ip_address)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        "#,
    )
    .bind(tenant_id)
    .bind(actor_user_id)
    .bind(action)
    .bind(entity_type)
    .bind(entity_id)
    .bind(metadata)
    .bind(ip_address)
    .execute(&mut **tx)
    .await?;
    Ok(())
}
