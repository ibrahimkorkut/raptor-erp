use crate::{error::{ApiError, ApiResult}, middleware::auth::AuthContext};

pub fn require_permission(auth: &AuthContext, perm: &str) -> ApiResult<()> {
    if auth.has_permission(perm) {
        Ok(())
    } else {
        Err(ApiError::Forbidden(format!("Missing required permission: {perm}")))
    }
}

pub fn require_super_admin(auth: &AuthContext) -> ApiResult<()> {
    if auth.is_super_admin {
        Ok(())
    } else {
        Err(ApiError::Forbidden("Super Admin access required".to_string()))
    }
}
