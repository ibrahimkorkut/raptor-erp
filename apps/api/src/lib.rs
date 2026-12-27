pub mod config;
pub mod crypto;
pub mod error;
pub mod infrastructure;
pub mod middleware;
pub mod modules;
pub mod openapi;
pub mod state;

use axum::{
    http::{header, HeaderName, Method},
    middleware as axum_mw, Router,
};
use tower_http::{
    compression::CompressionLayer,
    cors::{AllowHeaders, AllowOrigin, CorsLayer},
    limit::RequestBodyLimitLayer,
    trace::TraceLayer,
};
use utoipa::OpenApi;
use utoipa_swagger_ui::SwaggerUi;

use crate::{
    middleware::security::{rate_limit_mw, security_headers_mw},
    openapi::ApiDoc,
    state::AppState,
};

pub fn build_router(state: AppState) -> Router {
    let origin = match state.config.cors_origin.parse::<axum::http::HeaderValue>() {
        Ok(v) if state.config.cors_origin.trim() != "*" => AllowOrigin::exact(v),
        _ => AllowOrigin::exact(axum::http::HeaderValue::from_static("http://localhost:3000")),
    };

    let cors = CorsLayer::new()
        .allow_origin(origin)
        .allow_methods([
            Method::GET,
            Method::POST,
            Method::PUT,
            Method::PATCH,
            Method::DELETE,
            Method::OPTIONS,
        ])
        .allow_headers(AllowHeaders::list([
            header::AUTHORIZATION,
            header::CONTENT_TYPE,
            header::ACCEPT,
            HeaderName::from_static("x-company-id"),
            HeaderName::from_static("x-branch-id"),
            HeaderName::from_static("x-api-key"),
            HeaderName::from_static("x-csrf-token"),
        ]));

    let api_v1 = Router::new()
        .merge(modules::health::router())
        .nest("/auth", modules::auth::router())
        .nest("/org", modules::organization::router())
        .nest("/rbac", modules::rbac::router())
        .nest("/modules", modules::modules_registry::router())
        .nest("/audit-logs", modules::audit::router())
        .nest("/approvals", modules::approvals::router())
        .nest("/notifications", modules::notifications::router())
        .nest("/search", modules::search::router())
        .nest("/workflows", modules::workflows::router())
        .nest("/copilot", modules::copilot::router())
        .nest("/bi", modules::bi::router())
        .nest("/connect", modules::connect::router())
        .nest("/industry-packs", modules::industry_packs::router())
        .nest("/industrial", modules::industrial::router())
        .nest("/dashboard", modules::dashboard::router())
        .nest("/inventory", modules::inventory::router())
        .nest("/sales", modules::sales::router())
        .nest("/purchasing", modules::purchasing::router())
        .nest("/finance", modules::finance::router())
        .nest("/crm", modules::crm::router())
        .nest("/hr", modules::hr::router())
        .nest("/manufacturing", modules::manufacturing::router())
        .nest("/reports", modules::reports::router())
        .nest("/integrations", modules::integrations::router())
        .nest("/saas", modules::saas::router())
        .nest("/chatter", modules::chatter::router())
        .nest("/pos", modules::pos::router())
        .nest("/projects", modules::projects::router())
        .nest("/helpdesk", modules::helpdesk::router())
        .nest("/maintenance", modules::maintenance::router())
        .nest("/quality", modules::quality::router())
        .nest("/documents", modules::documents::router())
        .nest("/studio", modules::studio::router())
        .nest("/discuss", modules::discuss::router())
        .nest("/calendar", modules::calendar::router())
        .nest("/marketing", modules::marketing::router())
        .nest("/repairs", modules::repairs::router())
        .nest("/events", modules::events::router())
        .nest("/ecommerce", modules::ecommerce::router());

    Router::new()
        .merge(SwaggerUi::new("/api/docs").url("/api/openapi.json", ApiDoc::openapi()))
        .nest("/api/v1", api_v1)
        .layer(RequestBodyLimitLayer::new(4 * 1024 * 1024))
        .layer(CompressionLayer::new())
        .layer(TraceLayer::new_for_http())
        .layer(cors)
        .layer(axum_mw::from_fn_with_state(state.clone(), rate_limit_mw))
        .layer(axum_mw::from_fn(security_headers_mw))
        .with_state(state)
}
