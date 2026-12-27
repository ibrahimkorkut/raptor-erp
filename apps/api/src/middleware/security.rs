use axum::{
    extract::{Request, State},
    http::{header::HeaderName, HeaderValue},
    middleware::Next,
    response::Response,
};

use crate::{error::ApiError, state::AppState};

pub async fn security_headers_mw(req: Request, next: Next) -> Response {
    let mut res = next.run(req).await;
    let headers = res.headers_mut();
    headers.insert(
        HeaderName::from_static("x-content-type-options"),
        HeaderValue::from_static("nosniff"),
    );
    headers.insert(
        HeaderName::from_static("x-frame-options"),
        HeaderValue::from_static("DENY"),
    );
    headers.insert(
        HeaderName::from_static("referrer-policy"),
        HeaderValue::from_static("strict-origin-when-cross-origin"),
    );
    headers.insert(
        HeaderName::from_static("permissions-policy"),
        HeaderValue::from_static("camera=(self), microphone=(), geolocation=()"),
    );
    // Explicitly strip any stack fingerprinting header (SEC-06)
    headers.remove("x-powered-by");
    res
}

pub async fn rate_limit_mw(
    State(state): State<AppState>,
    req: Request,
    next: Next,
) -> Result<Response, ApiError> {
    let ip = if state.config.trusted_proxy {
        req.headers()
            .get("x-forwarded-for")
            .and_then(|v| v.to_str().ok())
            .and_then(|s| s.split(',').next())
            .or_else(|| req.headers().get("x-real-ip").and_then(|v| v.to_str().ok()))
            .unwrap_or("proxy")
            .trim()
            .to_string()
    } else {
        "local".to_string()
    };

    let key = format!("global:{ip}");
    if !state.redis.check_rate_limit(&key, 600, 60).await {
        return Err(ApiError::TooManyRequests(
            "API rate limit exceeded. Please wait a moment.".to_string(),
        ));
    }
    Ok(next.run(req).await)
}
