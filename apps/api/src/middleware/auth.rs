use axum::{
    extract::FromRequestParts,
    http::{header, request::Parts},
};
use chrono::{DateTime, Utc};
use sqlx::Row;
use uuid::Uuid;

use crate::{
    crypto::{sha256_hex, verify_access_token},
    error::ApiError,
    infrastructure::db::begin_tenant_tx,
    state::AppState,
};

/// Authenticated tenant-scoped principal extracted from verified Bearer JWT
/// or scoped `X-API-Key` header (SEC-05).
/// `tenant_id` is ALWAYS derived from the verified credential — never trusted from client body/query.
#[derive(Clone, Debug)]
pub struct AuthContext {
    pub user_id: Uuid,
    pub tenant_id: Uuid,
    pub tenant_slug: String,
    pub email: String,
    pub is_super_admin: bool,
    pub roles: Vec<String>,
    pub permissions: Vec<String>,
    pub jti: String,
    pub api_key_id: Option<Uuid>,
    pub company_id: Option<Uuid>,
    pub branch_id: Option<Uuid>,
    pub ip_address: Option<String>,
    pub user_agent: Option<String>,
}

/// Expand high-level API key scopes (e.g. `"read"`, `"*"`, `"inventory.read"`) into permissions.
pub fn expand_api_key_scopes(scopes: &[String]) -> (Vec<String>, Vec<String>) {
    let mut roles = Vec::new();
    let mut perms = Vec::new();
    for s in scopes {
        let lower = s.trim().to_lowercase();
        match lower.as_str() {
            "*" | "admin" => roles.push("ADMIN".to_string()),
            "read" => {
                for p in [
                    "dashboard.read",
                    "finance.read",
                    "sales.read",
                    "purchasing.read",
                    "inventory.read",
                    "crm.read",
                    "hr.read",
                    "hr.expenses.read",
                    "hr.attendance.read",
                    "hr.recruitment.read",
                    "manufacturing.read",
                    "reports.read",
                    "integrations.read",
                    "audit.read",
                    "settings.read",
                    "calendar.read",
                    "discuss.read",
                    "marketing.read",
                    "repairs.read",
                    "events.read",
                    "ecommerce.read",
                    "chatter.read",
                    "pos.read",
                    "projects.read",
                    "helpdesk.read",
                    "maintenance.read",
                    "quality.read",
                    "documents.read",
                    "studio.read",
                    "approvals.read",
                    "notifications.read",
                    "search.read",
                ] {
                    perms.push(p.to_string());
                }
            }
            other if !other.is_empty() => perms.push(other.to_string()),
            _ => {}
        }
    }
    (roles, perms)
}

impl AuthContext {
    pub fn has_permission(&self, perm: &str) -> bool {
        self.is_super_admin
            || self.roles.iter().any(|r| r == "ADMIN" || r == "OWNER")
            || self.permissions.iter().any(|p| p == perm)
    }
}

impl FromRequestParts<AppState> for AuthContext {
    type Rejection = ApiError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let company_id = parts
            .headers
            .get("x-company-id")
            .and_then(|v| v.to_str().ok())
            .and_then(|s| Uuid::parse_str(s).ok());
        let branch_id = parts
            .headers
            .get("x-branch-id")
            .and_then(|v| v.to_str().ok())
            .and_then(|s| Uuid::parse_str(s).ok());
        let ip_address = if state.config.trusted_proxy {
            parts
                .headers
                .get("x-forwarded-for")
                .and_then(|v| v.to_str().ok())
                .and_then(|s| s.split(',').next())
                .or_else(|| parts.headers.get("x-real-ip").and_then(|v| v.to_str().ok()))
                .map(|s| s.trim().to_string())
        } else {
            None
        };
        let user_agent = parts
            .headers
            .get(header::USER_AGENT)
            .and_then(|v| v.to_str().ok())
            .map(|s| s.chars().take(250).collect());

        // 1) Try Bearer JWT first
        if let Some(auth_val) = parts
            .headers
            .get(header::AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
        {
            if let Some(token) = auth_val
                .strip_prefix("Bearer ")
                .or_else(|| auth_val.strip_prefix("bearer "))
            {
                let claims = verify_access_token(&state.config.jwt_secret, token)?;
                if state.redis.is_jti_revoked(&claims.jti).await {
                    return Err(ApiError::Unauthorized("Session has been revoked".to_string()));
                }
                return Ok(AuthContext {
                    user_id: claims.sub,
                    tenant_id: claims.tenant_id,
                    tenant_slug: claims.tenant_slug,
                    email: claims.email,
                    is_super_admin: claims.is_super_admin,
                    roles: claims.roles,
                    permissions: claims.permissions,
                    jti: claims.jti,
                    api_key_id: None,
                    company_id,
                    branch_id,
                    ip_address,
                    user_agent,
                });
            }
            if let Some(raw_key) = auth_val
                .strip_prefix("ApiKey ")
                .or_else(|| auth_val.strip_prefix("apikey "))
            {
                return authenticate_api_key(
                    raw_key.trim(),
                    state,
                    company_id,
                    branch_id,
                    ip_address,
                    user_agent,
                )
                .await;
            }
        }

        // 2) Try X-API-Key header (SEC-05)
        if let Some(raw_key) = parts
            .headers
            .get("x-api-key")
            .and_then(|v| v.to_str().ok())
            .map(|s| s.trim())
            .filter(|s| !s.is_empty())
        {
            return authenticate_api_key(raw_key, state, company_id, branch_id, ip_address, user_agent)
                .await;
        }

        Err(ApiError::Unauthorized(
            "Missing Authorization Bearer token or X-API-Key header".to_string(),
        ))
    }
}

async fn authenticate_api_key(
    raw_key: &str,
    state: &AppState,
    company_id: Option<Uuid>,
    branch_id: Option<Uuid>,
    ip_address: Option<String>,
    user_agent: Option<String>,
) -> Result<AuthContext, ApiError> {
    let key_hash = sha256_hex(raw_key);
    let row = sqlx::query("SELECT * FROM public.lookup_api_key_for_auth($1)")
        .bind(&key_hash)
        .fetch_optional(&state.pool)
        .await?
        .ok_or_else(|| ApiError::Unauthorized("Invalid API key".to_string()))?;

    let revoked_at: Option<DateTime<Utc>> = row.get("revoked_at");
    if revoked_at.is_some() {
        return Err(ApiError::Unauthorized("API key has been revoked".to_string()));
    }

    let key_id: Uuid = row.get("id");
    let tenant_id: Uuid = row.get("tenant_id");
    let tenant_slug: String = row.get("tenant_slug");
    let name: String = row.get("name");
    let scopes: Vec<String> = row.get("scopes");
    let (roles, permissions) = expand_api_key_scopes(&scopes);

    // Best-effort update last_used_at inside tenant tx
    if let Ok(mut tx) =
        begin_tenant_tx(&state.pool, tenant_id, state.config.db_use_set_local_role).await
    {
        let _ = sqlx::query("UPDATE api_keys SET last_used_at = NOW() WHERE id = $1")
            .bind(key_id)
            .execute(&mut *tx)
            .await;
        let _ = tx.commit().await;
    }

    Ok(AuthContext {
        user_id: key_id,
        tenant_id,
        tenant_slug,
        email: format!("apikey:{}@internal", name.replace(' ', "_").to_lowercase()),
        is_super_admin: false,
        roles,
        permissions,
        jti: format!("apikey:{key_id}"),
        api_key_id: Some(key_id),
        company_id,
        branch_id,
        ip_address,
        user_agent,
    })
}
