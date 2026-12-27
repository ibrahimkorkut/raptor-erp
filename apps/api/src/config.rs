use std::env;

const DEV_ACCESS_DEFAULT: &str = "dev-only-change-in-production-access-secret-key-2026";
const DEV_REFRESH_DEFAULT: &str = "dev-only-change-in-production-refresh-secret-key-2026";

pub fn validate_production_secrets(
    environment: &str,
    jwt_secret: &str,
    jwt_refresh_secret: &str,
) -> anyhow::Result<()> {
    if !environment.eq_ignore_ascii_case("production") {
        return Ok(());
    }
    let is_weak = |s: &str| {
        s.len() < 32
            || s.starts_with("dev-only-")
            || s.starts_with("change-this-")
            || s == DEV_ACCESS_DEFAULT
            || s == DEV_REFRESH_DEFAULT
    };
    if is_weak(jwt_secret) {
        anyhow::bail!("JWT_SECRET must be set to a strong value (>=32 chars) in production");
    }
    if is_weak(jwt_refresh_secret) {
        anyhow::bail!(
            "JWT_REFRESH_SECRET must be set to a strong value (>=32 chars) in production"
        );
    }
    if jwt_secret == jwt_refresh_secret {
        anyhow::bail!("JWT_SECRET and JWT_REFRESH_SECRET must be distinct in production");
    }
    Ok(())
}

#[derive(Clone, Debug)]
pub struct AppConfig {
    pub host: String,
    pub port: u16,
    pub environment: String,
    pub database_url: String,
    pub db_use_set_local_role: bool,
    pub trusted_proxy: bool,
    pub jwt_secret: String,
    pub jwt_refresh_secret: String,
    pub jwt_access_ttl_secs: i64,
    pub jwt_refresh_ttl_secs: i64,
    pub redis_url: Option<String>,
    pub rabbitmq_url: Option<String>,
    pub cors_origin: String,
    pub tcmb_xml_url: String,
}

impl AppConfig {
    pub fn from_env() -> anyhow::Result<Self> {
        let _ = dotenvy::dotenv();
        let _ = dotenvy::from_filename("apps/api/.env");

        let environment = env::var("ENVIRONMENT").unwrap_or_else(|_| "development".to_string());
        let database_url = env::var("DATABASE_URL")
            .map_err(|_| anyhow::anyhow!("DATABASE_URL environment variable is required"))?;
        let jwt_secret =
            env::var("JWT_SECRET").unwrap_or_else(|_| DEV_ACCESS_DEFAULT.to_string());
        let jwt_refresh_secret =
            env::var("JWT_REFRESH_SECRET").unwrap_or_else(|_| DEV_REFRESH_DEFAULT.to_string());

        validate_production_secrets(&environment, &jwt_secret, &jwt_refresh_secret)?;

        let cors_origin =
            env::var("CORS_ORIGIN").unwrap_or_else(|_| "http://localhost:3000".to_string());
        if environment.eq_ignore_ascii_case("production")
            && (cors_origin.trim() == "*" || cors_origin.parse::<axum::http::HeaderValue>().is_err())
        {
            anyhow::bail!("CORS_ORIGIN must be a valid explicit origin in production");
        }

        let db_use_set_local_role = env::var("DB_USE_SET_LOCAL_ROLE")
            .map(|v| v == "true" || v == "1")
            .unwrap_or(false);

        let trusted_proxy = env::var("TRUSTED_PROXY")
            .map(|v| v == "true" || v == "1")
            .unwrap_or(false);

        Ok(Self {
            host: env::var("HOST").unwrap_or_else(|_| "0.0.0.0".to_string()),
            port: env::var("PORT")
                .ok()
                .and_then(|v| v.parse().ok())
                .unwrap_or(8080),
            environment,
            database_url,
            db_use_set_local_role,
            trusted_proxy,
            jwt_secret,
            jwt_refresh_secret,
            jwt_access_ttl_secs: env::var("JWT_ACCESS_TTL_SECS")
                .ok()
                .and_then(|v| v.parse().ok())
                .unwrap_or(900),
            jwt_refresh_ttl_secs: env::var("JWT_REFRESH_TTL_SECS")
                .ok()
                .and_then(|v| v.parse().ok())
                .unwrap_or(604_800),
            redis_url: env::var("REDIS_URL").ok().filter(|s| !s.trim().is_empty()),
            rabbitmq_url: env::var("RABBITMQ_URL").ok().filter(|s| !s.trim().is_empty()),
            cors_origin,
            tcmb_xml_url: env::var("TCMB_XML_URL")
                .unwrap_or_else(|_| "https://www.tcmb.gov.tr/kurlar/today.xml".to_string()),
        })
    }
}
