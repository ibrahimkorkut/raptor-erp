use axum::{
    extract::FromRequestParts,
    http::{header, request::Parts},
};
use uuid::Uuid;

use crate::{crypto::verify_access_token, error::ApiError, state::AppState};

/// Authenticated tenant-scoped principal extracted from verified Bearer JWT.
/// `tenant_id` is ALWAYS derived from the signed JWT — never trusted from client body/query.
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
    pub company_id: Option<Uuid>,
    pub branch_id: Option<Uuid>,
    pub ip_address: Option<String>,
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

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, Self::Rejection> {
        let auth_header = parts
            .headers
            .get(header::AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
            .ok_or_else(|| ApiError::Unauthorized("Missing Authorization header".to_string()))?;

        let token = auth_header
            .strip_prefix("Bearer ")
            .or_else(|| auth_header.strip_prefix("bearer "))
            .ok_or_else(|| ApiError::Unauthorized("Expected Bearer token".to_string()))?;

        let claims = verify_access_token(&state.config.jwt_secret, token)?;

        if state.redis.is_jti_revoked(&claims.jti).await {
            return Err(ApiError::Unauthorized("Session has been revoked".to_string()));
        }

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
        let ip_address = parts
            .headers
            .get("x-forwarded-for")
            .and_then(|v| v.to_str().ok())
            .and_then(|s| s.split(',').next())
            .map(|s| s.trim().to_string());

        Ok(AuthContext {
            user_id: claims.sub,
            tenant_id: claims.tenant_id,
            tenant_slug: claims.tenant_slug,
            email: claims.email,
            is_super_admin: claims.is_super_admin,
            roles: claims.roles,
            permissions: claims.permissions,
            jti: claims.jti,
            company_id,
            branch_id,
            ip_address,
        })
    }
}
