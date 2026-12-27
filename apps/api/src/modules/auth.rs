use axum::{
    extract::{Path, State},
    http::{header, HeaderMap},
    routing::{delete, get, post},
    Json, Router,
};
use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};
use sqlx::Row;
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    crypto::{
        generate_totp_secret, hash_password, sha256_hex, sign_access_token, sign_refresh_token,
        verify_password, verify_refresh_token, verify_totp_code,
    },
    error::{ApiError, ApiResult},
    infrastructure::db::{begin_tenant_tx, write_audit},
    middleware::auth::AuthContext,
    state::AppState,
};

#[derive(Deserialize, ToSchema)]
pub struct LoginRequest {
    pub tenant_slug: String,
    pub email: String,
    pub password: String,
    pub totp_code: Option<String>,
}

#[derive(Serialize, sqlx::FromRow)]
pub struct SessionDto {
    pub id: Uuid,
    pub device_label: Option<String>,
    pub ip_address: Option<String>,
    pub user_agent: Option<String>,
    pub last_seen_at: DateTime<Utc>,
    pub expires_at: DateTime<Utc>,
    pub revoked_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

#[derive(Serialize, sqlx::FromRow)]
pub struct LoginHistoryDto {
    pub id: Uuid,
    pub email: String,
    pub success: bool,
    pub failure_reason: Option<String>,
    pub ip_address: Option<String>,
    pub user_agent: Option<String>,
    pub suspicious: bool,
    pub created_at: DateTime<Utc>,
}

fn extract_client_meta(headers: &HeaderMap, trusted_proxy: bool) -> (Option<String>, Option<String>) {
    let ip = if trusted_proxy {
        headers
            .get("x-forwarded-for")
            .and_then(|v| v.to_str().ok())
            .and_then(|s| s.split(',').next())
            .or_else(|| headers.get("x-real-ip").and_then(|v| v.to_str().ok()))
            .map(|s| s.trim().to_string())
    } else {
        None
    };
    let ua = headers
        .get(header::USER_AGENT)
        .and_then(|v| v.to_str().ok())
        .map(|s| s.chars().take(250).collect());
    (ip, ua)
}

#[derive(Deserialize, ToSchema)]
pub struct RegisterTenantRequest {
    pub tenant_name: String,
    pub tenant_slug: String,
    pub industry_profile: Option<String>,
    pub country_code: Option<String>,
    pub default_currency: Option<String>,
    pub default_locale: Option<String>,
    pub full_name: String,
    pub email: String,
    pub password: String,
}

#[derive(Deserialize, ToSchema)]
pub struct RefreshRequest {
    pub refresh_token: String,
}

#[derive(Deserialize, ToSchema)]
pub struct TotpVerifyRequest {
    pub code: String,
}

#[derive(Serialize, ToSchema)]
pub struct UserProfile {
    pub id: Uuid,
    pub tenant_id: Uuid,
    pub tenant_slug: String,
    pub tenant_name: String,
    pub industry_profile: String,
    pub is_demo: bool,
    pub email: String,
    pub full_name: String,
    pub locale: String,
    pub is_super_admin: bool,
    pub totp_enabled: bool,
    pub roles: Vec<String>,
    pub permissions: Vec<String>,
}

#[derive(Serialize, ToSchema)]
pub struct AuthResponse {
    pub access_token: String,
    pub refresh_token: String,
    pub expires_in: i64,
    pub user: UserProfile,
}

#[derive(Serialize, ToSchema)]
pub struct TotpSetupResponse {
    pub secret: String,
    pub otpauth_url: String,
}

async fn load_roles_and_perms(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    user_id: Uuid,
) -> ApiResult<(Vec<String>, Vec<String>)> {
    let roles: Vec<String> = sqlx::query_scalar(
        r#"
        SELECT r.code
        FROM roles r
        JOIN user_roles ur ON ur.role_id = r.id
        WHERE ur.user_id = $1
        ORDER BY r.code
        "#,
    )
    .bind(user_id)
    .fetch_all(&mut **tx)
    .await?;

    let perms: Vec<String> = sqlx::query_scalar(
        r#"
        SELECT DISTINCT p.key
        FROM permissions p
        JOIN role_permissions rp ON rp.permission_id = p.id
        JOIN user_roles ur ON ur.role_id = rp.role_id
        WHERE ur.user_id = $1
        ORDER BY p.key
        "#,
    )
    .bind(user_id)
    .fetch_all(&mut **tx)
    .await?;

    Ok((roles, perms))
}

#[utoipa::path(
    post,
    path = "/api/v1/auth/login",
    request_body = LoginRequest,
    responses((status = 200, description = "Authenticated", body = AuthResponse))
)]
pub async fn login(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<LoginRequest>,
) -> ApiResult<Json<AuthResponse>> {
    let slug = req.tenant_slug.trim().to_lowercase();
    let email = req.email.trim().to_lowercase();
    if slug.is_empty() || email.is_empty() || req.password.is_empty() {
        return Err(ApiError::BadRequest("Tenant slug, email, and password are required".into()));
    }
    let (ip_address, user_agent) = extract_client_meta(&headers, state.config.trusted_proxy);

    let row = sqlx::query(
        "SELECT * FROM public.lookup_user_for_login($1, $2)",
    )
    .bind(&slug)
    .bind(&email)
    .fetch_optional(&state.pool)
    .await?
    .ok_or_else(|| ApiError::Unauthorized("Invalid tenant, email, or password".into()))?;

    let user_id: Uuid = row.get("user_id");
    let tenant_id: Uuid = row.get("tenant_id");
    let tenant_slug: String = row.get("tenant_slug");
    let tenant_name: String = row.get("tenant_name");
    let industry_profile: String = row.get("industry_profile");
    let is_demo: bool = row.get("is_demo");
    let password_hash: String = row.get("password_hash");
    let full_name: String = row.get("full_name");
    let locale: String = row.get("locale");
    let is_active: bool = row.get("is_active");
    let is_super_admin: bool = row.get("is_super_admin");
    let totp_enabled: bool = row.get("totp_enabled");

    if !is_active || !verify_password(&req.password, &password_hash) {
        let _ = sqlx::query("SELECT public.record_failed_login($1, $2, $3, $4, $5)")
            .bind(&slug)
            .bind(&email)
            .bind(if !is_active { "INACTIVE_USER" } else { "INVALID_PASSWORD" })
            .bind(ip_address.as_deref())
            .bind(user_agent.as_deref())
            .execute(&state.pool)
            .await;
        return Err(ApiError::Unauthorized("Invalid tenant, email, or password".into()));
    }

    // SEC-01: Enforce TOTP 2FA verification whenever enabled on the user account.
    if totp_enabled {
        let code = req.totp_code.as_deref().unwrap_or("").trim();
        if code.is_empty() {
            return Err(ApiError::Unauthorized(
                "TOTP_REQUIRED: 6-digit 2FA verification code required".into(),
            ));
        }
        let rl_key = format!("totp:{user_id}");
        if !state.redis.check_rate_limit(&rl_key, 10, 300).await {
            return Err(ApiError::TooManyRequests(
                "Too many 2FA attempts. Please wait 5 minutes.".into(),
            ));
        }
        let secret: Option<String> = sqlx::query_scalar("SELECT public.lookup_user_totp_for_login($1)")
            .bind(user_id)
            .fetch_one(&state.pool)
            .await?;
        let valid = secret.as_deref().map(|s| verify_totp_code(s, code)).unwrap_or(false);
        if !valid {
            let _ = sqlx::query("SELECT public.record_failed_login($1, $2, $3, $4, $5)")
                .bind(&slug)
                .bind(&email)
                .bind("INVALID_TOTP")
                .bind(ip_address.as_deref())
                .bind(user_agent.as_deref())
                .execute(&state.pool)
                .await;
            return Err(ApiError::Unauthorized("Invalid 6-digit 2FA verification code".into()));
        }
    }

    let mut tx = begin_tenant_tx(&state.pool, tenant_id, state.config.db_use_set_local_role).await?;
    let (roles, permissions) = load_roles_and_perms(&mut tx, user_id).await?;

    let (access_token, _jti) = sign_access_token(
        &state.config.jwt_secret,
        state.config.jwt_access_ttl_secs,
        user_id,
        tenant_id,
        &tenant_slug,
        &email,
        is_super_admin,
        roles.clone(),
        permissions.clone(),
    )?;

    let (refresh_token, refresh_jti, exp_ts) = sign_refresh_token(
        &state.config.jwt_refresh_secret,
        state.config.jwt_refresh_ttl_secs,
        user_id,
        tenant_id,
    )?;

    let token_hash = sha256_hex(&refresh_token);
    let expires_at = DateTime::<Utc>::from_timestamp(exp_ts, 0).unwrap_or_else(|| Utc::now() + Duration::days(7));
    let device_label = user_agent
        .as_deref()
        .map(|u| {
            if u.contains("Mobile") || u.contains("Android") || u.contains("iPhone") {
                "Mobile Device"
            } else if u.contains("Chrome") {
                "Chrome Browser"
            } else if u.contains("Firefox") {
                "Firefox Browser"
            } else {
                "API / Web Client"
            }
        })
        .unwrap_or("API Client");

    sqlx::query(
        "INSERT INTO refresh_sessions (tenant_id, user_id, token_hash, jti, expires_at, ip_address, user_agent, device_label) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
    )
    .bind(tenant_id)
    .bind(user_id)
    .bind(&token_hash)
    .bind(&refresh_jti)
    .bind(expires_at)
    .bind(ip_address.as_deref())
    .bind(user_agent.as_deref())
    .bind(device_label)
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        "INSERT INTO login_history (tenant_id, user_id, email, success, ip_address, user_agent, suspicious) VALUES ($1, $2, $3, TRUE, $4, $5, FALSE)",
    )
    .bind(tenant_id)
    .bind(user_id)
    .bind(&email)
    .bind(ip_address.as_deref())
    .bind(user_agent.as_deref())
    .execute(&mut *tx)
    .await?;

    sqlx::query("UPDATE users SET last_login_at = NOW() WHERE id = $1")
        .bind(user_id)
        .execute(&mut *tx)
        .await?;

    write_audit(
        &mut tx,
        tenant_id,
        Some(user_id),
        "auth.login",
        "user",
        Some(&user_id.to_string()),
        serde_json::json!({ "email": email, "tenant_slug": tenant_slug, "totp_verified": totp_enabled }),
        ip_address.as_deref(),
    )
    .await?;

    tx.commit().await?;

    state
        .mq
        .publish(
            "auth.user.logged_in",
            Some(tenant_id),
            serde_json::json!({ "user_id": user_id, "email": email }),
        )
        .await;

    Ok(Json(AuthResponse {
        access_token,
        refresh_token,
        expires_in: state.config.jwt_access_ttl_secs,
        user: UserProfile {
            id: user_id,
            tenant_id,
            tenant_slug,
            tenant_name,
            industry_profile,
            is_demo,
            email,
            full_name,
            locale,
            is_super_admin,
            totp_enabled,
            roles,
            permissions,
        },
    }))
}

#[utoipa::path(
    post,
    path = "/api/v1/auth/register",
    request_body = RegisterTenantRequest,
    responses((status = 200, description = "New tenant onboarded", body = AuthResponse))
)]
pub async fn register_tenant(
    State(state): State<AppState>,
    Json(req): Json<RegisterTenantRequest>,
) -> ApiResult<Json<AuthResponse>> {
    if req.password.len() < 8 {
        return Err(ApiError::BadRequest("Password must be at least 8 characters".into()));
    }
    let slug: String = req
        .tenant_slug
        .trim()
        .to_lowercase()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' { c } else { '-' })
        .collect();
    let email = req.email.trim().to_lowercase();
    if slug.len() < 3 || req.tenant_name.trim().is_empty() || !email.contains('@') {
        return Err(ApiError::BadRequest("Valid organization name, slug (>=3), and email are required".into()));
    }

    let industry = req.industry_profile.unwrap_or_else(|| "AUTOMOTIVE_OSB".to_string());
    let currency = req.default_currency.unwrap_or_else(|| "TRY".to_string());
    let locale = req.default_locale.unwrap_or_else(|| "tr-TR".to_string());
    let country = req.country_code.unwrap_or_else(|| "TR".to_string());
    let password_hash = hash_password(&req.password)?;

    let tenant_id = Uuid::new_v4();
    let mut tx = begin_tenant_tx(&state.pool, tenant_id, state.config.db_use_set_local_role).await?;

    sqlx::query(
        r#"
        INSERT INTO tenants (id, slug, name, industry_profile, default_locale, default_currency, is_demo)
        VALUES ($1, $2, $3, $4, $5, $6, FALSE)
        "#,
    )
    .bind(tenant_id)
    .bind(&slug)
    .bind(req.tenant_name.trim())
    .bind(&industry)
    .bind(&locale)
    .bind(&currency)
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        r#"
        INSERT INTO subscriptions (tenant_id, plan_code, status, max_users, max_companies, max_warehouses, trial_ends_at, current_period_end)
        VALUES ($1, 'GROWTH', 'TRIAL', 25, 3, 10, NOW() + INTERVAL '14 days', NOW() + INTERVAL '14 days')
        "#,
    )
    .bind(tenant_id)
    .execute(&mut *tx)
    .await?;

    let company_id = Uuid::new_v4();
    sqlx::query(
        "INSERT INTO companies (id, tenant_id, code, legal_name, country_code, currency, osb_zone) VALUES ($1, $2, 'HQ', $3, $4, $5, 'Bursa OSB')",
    )
    .bind(company_id)
    .bind(tenant_id)
    .bind(req.tenant_name.trim())
    .bind(&country)
    .bind(&currency)
    .execute(&mut *tx)
    .await?;

    let branch_id = Uuid::new_v4();
    sqlx::query(
        "INSERT INTO branches (id, tenant_id, company_id, code, name, city) VALUES ($1, $2, $3, 'BR-01', 'Merkez Şube', 'Bursa')",
    )
    .bind(branch_id)
    .bind(tenant_id)
    .bind(company_id)
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        "INSERT INTO warehouses (tenant_id, company_id, branch_id, code, name, warehouse_type) VALUES ($1, $2, $3, 'WH-MAIN', 'Ana Depo', 'MAIN')",
    )
    .bind(tenant_id)
    .bind(company_id)
    .bind(branch_id)
    .execute(&mut *tx)
    .await?;

    // Seed default TDHP tax rates & core accounts
    for (code, name, rate, def) in [
        ("KDV20", "KDV %20 (Standart)", 20.0_f64, true),
        ("KDV10", "KDV %10 (İndirimli)", 10.0_f64, false),
        ("KDV0", "KDV %0 (İhracat İstisnası)", 0.0_f64, false),
    ] {
        sqlx::query(
            "INSERT INTO tax_rates (tenant_id, code, name, rate, country_code, is_default) VALUES ($1, $2, $3, $4, $5, $6)",
        )
        .bind(tenant_id)
        .bind(code)
        .bind(name)
        .bind(rate)
        .bind(&country)
        .bind(def)
        .execute(&mut *tx)
        .await?;
    }

    for (code, name, acct_type) in [
        ("100", "Kasa", "ASSET"),
        ("102", "Bankalar", "ASSET"),
        ("120", "Alıcılar", "ASSET"),
        ("153", "Ticari Mallar", "ASSET"),
        ("191", "İndirilecek KDV", "ASSET"),
        ("320", "Satıcılar", "LIABILITY"),
        ("391", "Hesaplanan KDV", "LIABILITY"),
        ("500", "Sermaye", "EQUITY"),
        ("600", "Yurtiçi Satışlar", "REVENUE"),
        ("601", "Yurtdışı Satışlar", "REVENUE"),
        ("770", "Genel Yönetim Giderleri", "EXPENSE"),
    ] {
        sqlx::query(
            "INSERT INTO accounts (tenant_id, code, name, account_type, currency, is_system) VALUES ($1, $2, $3, $4, $5, TRUE)",
        )
        .bind(tenant_id)
        .bind(code)
        .bind(name)
        .bind(acct_type)
        .bind(&currency)
        .execute(&mut *tx)
        .await?;
    }

    // Create Admin role with all non-super-admin permissions
    let role_id = Uuid::new_v4();
    sqlx::query(
        "INSERT INTO roles (id, tenant_id, code, name, description, is_system) VALUES ($1, $2, 'ADMIN', 'Organization Admin', 'Full tenant administration', TRUE)",
    )
    .bind(role_id)
    .bind(tenant_id)
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        "INSERT INTO role_permissions (tenant_id, role_id, permission_id) SELECT $1, $2, id FROM permissions WHERE key <> 'admin.tenants'",
    )
    .bind(tenant_id)
    .bind(role_id)
    .execute(&mut *tx)
    .await?;

    let user_id = Uuid::new_v4();
    sqlx::query(
        "INSERT INTO users (id, tenant_id, email, password_hash, full_name, locale) VALUES ($1, $2, $3, $4, $5, $6)",
    )
    .bind(user_id)
    .bind(tenant_id)
    .bind(&email)
    .bind(&password_hash)
    .bind(req.full_name.trim())
    .bind(&locale)
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        "INSERT INTO user_roles (tenant_id, user_id, role_id) VALUES ($1, $2, $3)",
    )
    .bind(tenant_id)
    .bind(user_id)
    .bind(role_id)
    .execute(&mut *tx)
    .await?;

    // Enable modules based on industry profile
    let mfg_enabled = industry != "GENERAL_TRADE";
    for (mkey, enabled) in [
        ("finance", true),
        ("sales", true),
        ("purchasing", true),
        ("inventory", true),
        ("crm", true),
        ("hr", true),
        ("reports", true),
        ("integrations", true),
        ("manufacturing", mfg_enabled),
    ] {
        sqlx::query(
            "INSERT INTO tenant_modules (tenant_id, module_key, enabled) VALUES ($1, $2, $3)",
        )
        .bind(tenant_id)
        .bind(mkey)
        .bind(enabled)
        .execute(&mut *tx)
        .await?;
    }

    let (roles, permissions) = load_roles_and_perms(&mut tx, user_id).await?;
    let (access_token, _) = sign_access_token(
        &state.config.jwt_secret,
        state.config.jwt_access_ttl_secs,
        user_id,
        tenant_id,
        &slug,
        &email,
        false,
        roles.clone(),
        permissions.clone(),
    )?;
    let (refresh_token, refresh_jti, exp_ts) = sign_refresh_token(
        &state.config.jwt_refresh_secret,
        state.config.jwt_refresh_ttl_secs,
        user_id,
        tenant_id,
    )?;
    let token_hash = sha256_hex(&refresh_token);
    let expires_at = DateTime::<Utc>::from_timestamp(exp_ts, 0).unwrap_or_else(|| Utc::now() + Duration::days(7));

    sqlx::query(
        "INSERT INTO refresh_sessions (tenant_id, user_id, token_hash, jti, expires_at) VALUES ($1, $2, $3, $4, $5)",
    )
    .bind(tenant_id)
    .bind(user_id)
    .bind(&token_hash)
    .bind(&refresh_jti)
    .bind(expires_at)
    .execute(&mut *tx)
    .await?;

    write_audit(
        &mut tx,
        tenant_id,
        Some(user_id),
        "tenant.registered",
        "tenant",
        Some(&tenant_id.to_string()),
        serde_json::json!({ "slug": slug, "industry_profile": industry }),
        None,
    )
    .await?;

    tx.commit().await?;

    state
        .mq
        .publish(
            "tenant.company.created",
            Some(tenant_id),
            serde_json::json!({ "tenant_slug": slug, "industry_profile": industry }),
        )
        .await;

    Ok(Json(AuthResponse {
        access_token,
        refresh_token,
        expires_in: state.config.jwt_access_ttl_secs,
        user: UserProfile {
            id: user_id,
            tenant_id,
            tenant_slug: slug,
            tenant_name: req.tenant_name.trim().to_string(),
            industry_profile: industry,
            is_demo: false,
            email,
            full_name: req.full_name.trim().to_string(),
            locale,
            is_super_admin: false,
            totp_enabled: false,
            roles,
            permissions,
        },
    }))
}

pub async fn refresh(
    State(state): State<AppState>,
    Json(req): Json<RefreshRequest>,
) -> ApiResult<Json<AuthResponse>> {
    let claims = verify_refresh_token(&state.config.jwt_refresh_secret, &req.refresh_token)?;
    let old_hash = sha256_hex(&req.refresh_token);

    let row = sqlx::query("SELECT * FROM public.lookup_refresh_session($1)")
        .bind(&old_hash)
        .fetch_optional(&state.pool)
        .await?
        .ok_or_else(|| ApiError::Unauthorized("Refresh session not found".into()))?;

    let revoked_at: Option<DateTime<Utc>> = row.get("revoked_at");
    let expires_at: DateTime<Utc> = row.get("expires_at");
    if revoked_at.is_some() || expires_at < Utc::now() {
        return Err(ApiError::Unauthorized("Refresh session expired or revoked".into()));
    }

    let tenant_id: Uuid = row.get("tenant_id");
    let user_id: Uuid = row.get("user_id");
    let old_jti: String = row.get("jti");

    let mut tx = begin_tenant_tx(&state.pool, tenant_id, state.config.db_use_set_local_role).await?;
    sqlx::query("UPDATE refresh_sessions SET revoked_at = NOW() WHERE token_hash = $1")
        .bind(&old_hash)
        .execute(&mut *tx)
        .await?;
    state.redis.blacklist_jti(&old_jti, state.config.jwt_refresh_ttl_secs as u64).await;

    let user_row = sqlx::query(
        r#"
        SELECT u.email, u.full_name, u.locale, u.is_super_admin, u.totp_enabled,
               t.slug, t.name, t.industry_profile, t.is_demo
        FROM users u JOIN tenants t ON t.id = u.tenant_id
        WHERE u.id = $1
        "#,
    )
    .bind(user_id)
    .fetch_one(&mut *tx)
    .await?;

    let email: String = user_row.get("email");
    let full_name: String = user_row.get("full_name");
    let locale: String = user_row.get("locale");
    let is_super_admin: bool = user_row.get("is_super_admin");
    let totp_enabled: bool = user_row.get("totp_enabled");
    let tenant_slug: String = user_row.get("slug");
    let tenant_name: String = user_row.get("name");
    let industry_profile: String = user_row.get("industry_profile");
    let is_demo: bool = user_row.get("is_demo");

    let (roles, permissions) = load_roles_and_perms(&mut tx, user_id).await?;
    let (access_token, _) = sign_access_token(
        &state.config.jwt_secret,
        state.config.jwt_access_ttl_secs,
        user_id,
        claims.tenant_id,
        &tenant_slug,
        &email,
        is_super_admin,
        roles.clone(),
        permissions.clone(),
    )?;
    let (refresh_token, new_jti, exp_ts) = sign_refresh_token(
        &state.config.jwt_refresh_secret,
        state.config.jwt_refresh_ttl_secs,
        user_id,
        tenant_id,
    )?;
    let new_hash = sha256_hex(&refresh_token);
    let new_exp = DateTime::<Utc>::from_timestamp(exp_ts, 0).unwrap_or_else(|| Utc::now() + Duration::days(7));

    sqlx::query(
        "INSERT INTO refresh_sessions (tenant_id, user_id, token_hash, jti, expires_at) VALUES ($1, $2, $3, $4, $5)",
    )
    .bind(tenant_id)
    .bind(user_id)
    .bind(&new_hash)
    .bind(&new_jti)
    .bind(new_exp)
    .execute(&mut *tx)
    .await?;

    tx.commit().await?;

    Ok(Json(AuthResponse {
        access_token,
        refresh_token,
        expires_in: state.config.jwt_access_ttl_secs,
        user: UserProfile {
            id: user_id,
            tenant_id,
            tenant_slug,
            tenant_name,
            industry_profile,
            is_demo,
            email,
            full_name,
            locale,
            is_super_admin,
            totp_enabled,
            roles,
            permissions,
        },
    }))
}

pub async fn logout(
    State(state): State<AppState>,
    auth: AuthContext,
) -> ApiResult<Json<serde_json::Value>> {
    state.redis.blacklist_jti(&auth.jti, state.config.jwt_access_ttl_secs as u64).await;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    write_audit(
        &mut tx,
        auth.tenant_id,
        Some(auth.user_id),
        "auth.logout",
        "user",
        Some(&auth.user_id.to_string()),
        serde_json::json!({}),
        auth.ip_address.as_deref(),
    )
    .await?;
    tx.commit().await?;

    state
        .mq
        .publish(
            "auth.session.revoked",
            Some(auth.tenant_id),
            serde_json::json!({ "user_id": auth.user_id }),
        )
        .await;

    Ok(Json(serde_json::json!({ "ok": true })))
}

pub async fn me(
    State(state): State<AppState>,
    auth: AuthContext,
) -> ApiResult<Json<UserProfile>> {
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query(
        r#"
        SELECT u.email, u.full_name, u.locale, u.is_super_admin, u.totp_enabled,
               t.slug, t.name, t.industry_profile, t.is_demo
        FROM users u JOIN tenants t ON t.id = u.tenant_id
        WHERE u.id = $1
        "#,
    )
    .bind(auth.user_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::NotFound("User not found".into()))?;
    let (roles, permissions) = load_roles_and_perms(&mut tx, auth.user_id).await?;
    tx.commit().await?;

    Ok(Json(UserProfile {
        id: auth.user_id,
        tenant_id: auth.tenant_id,
        tenant_slug: row.get("slug"),
        tenant_name: row.get("name"),
        industry_profile: row.get("industry_profile"),
        is_demo: row.get("is_demo"),
        email: row.get("email"),
        full_name: row.get("full_name"),
        locale: row.get("locale"),
        is_super_admin: row.get("is_super_admin"),
        totp_enabled: row.get("totp_enabled"),
        roles,
        permissions,
    }))
}

pub async fn setup_2fa(
    State(state): State<AppState>,
    auth: AuthContext,
) -> ApiResult<Json<TotpSetupResponse>> {
    let secret = generate_totp_secret();
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    sqlx::query("UPDATE users SET totp_secret = $1 WHERE id = $2")
        .bind(&secret)
        .bind(auth.user_id)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;

    let otpauth_url = format!(
        "otpauth://totp/RAPTOR-ERP:{}?secret={}&issuer=RAPTOR-ERP",
        auth.email, secret
    );
    Ok(Json(TotpSetupResponse { secret, otpauth_url }))
}

pub async fn verify_2fa(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<TotpVerifyRequest>,
) -> ApiResult<Json<serde_json::Value>> {
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let secret: Option<String> = sqlx::query_scalar("SELECT totp_secret FROM users WHERE id = $1")
        .bind(auth.user_id)
        .fetch_one(&mut *tx)
        .await?;
    let secret = secret.ok_or_else(|| ApiError::BadRequest("2FA setup not initialized".into()))?;
    if !verify_totp_code(&secret, &req.code) {
        return Err(ApiError::BadRequest("Invalid 6-digit verification code".into()));
    }
    sqlx::query("UPDATE users SET totp_enabled = TRUE WHERE id = $1")
        .bind(auth.user_id)
        .execute(&mut *tx)
        .await?;
    write_audit(
        &mut tx,
        auth.tenant_id,
        Some(auth.user_id),
        "auth.2fa_enabled",
        "user",
        Some(&auth.user_id.to_string()),
        serde_json::json!({}),
        auth.ip_address.as_deref(),
    )
    .await?;
    tx.commit().await?;
    Ok(Json(serde_json::json!({ "totp_enabled": true })))
}

pub async fn list_sessions(
    State(state): State<AppState>,
    auth: AuthContext,
) -> ApiResult<Json<Vec<SessionDto>>> {
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, SessionDto>(
        r#"
        SELECT id, device_label, ip_address, user_agent, last_seen_at, expires_at, revoked_at, created_at
        FROM refresh_sessions
        WHERE user_id = $1
        ORDER BY created_at DESC
        LIMIT 30
        "#,
    )
    .bind(auth.user_id)
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn revoke_session(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
) -> ApiResult<Json<serde_json::Value>> {
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let jti: Option<String> = sqlx::query_scalar(
        "UPDATE refresh_sessions SET revoked_at = NOW() WHERE id = $1 AND user_id = $2 RETURNING jti",
    )
    .bind(id)
    .bind(auth.user_id)
    .fetch_optional(&mut *tx)
    .await?;
    let jti = jti.ok_or_else(|| ApiError::NotFound("Session not found".into()))?;
    write_audit(
        &mut tx,
        auth.tenant_id,
        Some(auth.user_id),
        "auth.session_revoked",
        "session",
        Some(&id.to_string()),
        serde_json::json!({}),
        auth.ip_address.as_deref(),
    )
    .await?;
    tx.commit().await?;
    state.redis.blacklist_jti(&jti, state.config.jwt_refresh_ttl_secs as u64).await;
    Ok(Json(serde_json::json!({ "ok": true })))
}

pub async fn revoke_all_sessions(
    State(state): State<AppState>,
    auth: AuthContext,
) -> ApiResult<Json<serde_json::Value>> {
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let jtis: Vec<String> = sqlx::query_scalar(
        "UPDATE refresh_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL RETURNING jti",
    )
    .bind(auth.user_id)
    .fetch_all(&mut *tx)
    .await?;
    write_audit(
        &mut tx,
        auth.tenant_id,
        Some(auth.user_id),
        "auth.sessions_revoked_all",
        "user",
        Some(&auth.user_id.to_string()),
        serde_json::json!({ "count": jtis.len() }),
        auth.ip_address.as_deref(),
    )
    .await?;
    tx.commit().await?;
    for j in &jtis {
        state.redis.blacklist_jti(j, state.config.jwt_refresh_ttl_secs as u64).await;
    }
    state.redis.blacklist_jti(&auth.jti, state.config.jwt_access_ttl_secs as u64).await;
    Ok(Json(serde_json::json!({ "ok": true, "revoked": jtis.len() })))
}

pub async fn list_login_history(
    State(state): State<AppState>,
    auth: AuthContext,
) -> ApiResult<Json<Vec<LoginHistoryDto>>> {
    let can_view_all = auth.has_permission("audit.read");
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = if can_view_all {
        sqlx::query_as::<_, LoginHistoryDto>(
            "SELECT id, email, success, failure_reason, ip_address, user_agent, suspicious, created_at FROM login_history ORDER BY created_at DESC LIMIT 100",
        )
        .fetch_all(&mut *tx)
        .await?
    } else {
        sqlx::query_as::<_, LoginHistoryDto>(
            "SELECT id, email, success, failure_reason, ip_address, user_agent, suspicious, created_at FROM login_history WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50",
        )
        .bind(auth.user_id)
        .fetch_all(&mut *tx)
        .await?
    };
    tx.commit().await?;
    Ok(Json(rows))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/login", post(login))
        .route("/register", post(register_tenant))
        .route("/refresh", post(refresh))
        .route("/logout", post(logout))
        .route("/me", get(me))
        .route("/2fa/setup", post(setup_2fa))
        .route("/2fa/verify", post(verify_2fa))
        .route("/sessions", get(list_sessions))
        .route("/sessions/revoke-all", post(revoke_all_sessions))
        .route("/sessions/{id}", delete(revoke_session))
        .route("/login-history", get(list_login_history))
}
