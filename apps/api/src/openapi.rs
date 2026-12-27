use utoipa::OpenApi;

use crate::modules::{
    auth::{AuthResponse, LoginRequest, RegisterTenantRequest, UserProfile},
    health::HealthResponse,
};

#[derive(OpenApi)]
#[openapi(
    info(
        title = "RAPTOR ERP API",
        version = "1.0.0",
        description = "Engineered in Bursa. Built for Business. Multi-tenant Enterprise SaaS ERP powered by Rust (Axum + SQLx) and PostgreSQL RLS."
    ),
    paths(
        crate::modules::health::health_check,
        crate::modules::auth::login,
        crate::modules::auth::register_tenant
    ),
    components(schemas(
        HealthResponse,
        LoginRequest,
        RegisterTenantRequest,
        AuthResponse,
        UserProfile
    ))
)]
pub struct ApiDoc;
