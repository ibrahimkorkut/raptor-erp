use argon2::{
    password_hash::{rand_core::OsRng, PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Argon2,
};
use chrono::Utc;
use hmac::{Hmac, Mac};
use jsonwebtoken::{decode, encode, DecodingKey, EncodingKey, Header, Validation};
use rand::RngCore;
use serde::{Deserialize, Serialize};
use sha1::Sha1;
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::error::{ApiError, ApiResult};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AccessClaims {
    pub sub: Uuid,
    pub tenant_id: Uuid,
    pub tenant_slug: String,
    pub email: String,
    pub is_super_admin: bool,
    pub roles: Vec<String>,
    pub permissions: Vec<String>,
    pub jti: String,
    pub exp: usize,
    pub iat: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RefreshClaims {
    pub sub: Uuid,
    pub tenant_id: Uuid,
    pub jti: String,
    pub exp: usize,
    pub iat: usize,
}

pub fn hash_password(password: &str) -> ApiResult<String> {
    let salt = SaltString::generate(&mut OsRng);
    Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map(|h| h.to_string())
        .map_err(|e| ApiError::Internal(format!("Password hash failed: {e}")))
}

pub fn verify_password(password: &str, hash: &str) -> bool {
    PasswordHash::new(hash)
        .ok()
        .and_then(|parsed| Argon2::default().verify_password(password.as_bytes(), &parsed).ok())
        .is_some()
}

pub fn sha256_hex(input: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(input.as_bytes());
    hex::encode(hasher.finalize())
}

pub fn random_token_hex(bytes: usize) -> String {
    let mut buf = vec![0u8; bytes];
    rand::thread_rng().fill_bytes(&mut buf);
    hex::encode(buf)
}

pub fn sign_access_token(
    secret: &str,
    ttl_secs: i64,
    user_id: Uuid,
    tenant_id: Uuid,
    tenant_slug: &str,
    email: &str,
    is_super_admin: bool,
    roles: Vec<String>,
    permissions: Vec<String>,
) -> ApiResult<(String, String)> {
    let now = Utc::now().timestamp();
    let jti = Uuid::new_v4().to_string();
    let claims = AccessClaims {
        sub: user_id,
        tenant_id,
        tenant_slug: tenant_slug.to_string(),
        email: email.to_string(),
        is_super_admin,
        roles,
        permissions,
        jti: jti.clone(),
        iat: now as usize,
        exp: (now + ttl_secs) as usize,
    };
    let token = encode(
        &Header::default(),
        &claims,
        &EncodingKey::from_secret(secret.as_bytes()),
    )
    .map_err(|e| ApiError::Internal(format!("JWT sign failed: {e}")))?;
    Ok((token, jti))
}

pub fn verify_access_token(secret: &str, token: &str) -> ApiResult<AccessClaims> {
    decode::<AccessClaims>(
        token,
        &DecodingKey::from_secret(secret.as_bytes()),
        &Validation::default(),
    )
    .map(|data| data.claims)
    .map_err(|_| ApiError::Unauthorized("Invalid or expired access token".to_string()))
}

pub fn sign_refresh_token(
    secret: &str,
    ttl_secs: i64,
    user_id: Uuid,
    tenant_id: Uuid,
) -> ApiResult<(String, String, i64)> {
    let now = Utc::now().timestamp();
    let exp = now + ttl_secs;
    let jti = Uuid::new_v4().to_string();
    let claims = RefreshClaims {
        sub: user_id,
        tenant_id,
        jti: jti.clone(),
        iat: now as usize,
        exp: exp as usize,
    };
    let token = encode(
        &Header::default(),
        &claims,
        &EncodingKey::from_secret(secret.as_bytes()),
    )
    .map_err(|e| ApiError::Internal(format!("Refresh JWT sign failed: {e}")))?;
    Ok((token, jti, exp))
}

pub fn verify_refresh_token(secret: &str, token: &str) -> ApiResult<RefreshClaims> {
    decode::<RefreshClaims>(
        token,
        &DecodingKey::from_secret(secret.as_bytes()),
        &Validation::default(),
    )
    .map(|data| data.claims)
    .map_err(|_| ApiError::Unauthorized("Invalid or expired refresh token".to_string()))
}

/// Generate a RFC 6238 Base32 secret for TOTP 2FA.
pub fn generate_totp_secret() -> String {
    let mut bytes = [0u8; 20];
    rand::thread_rng().fill_bytes(&mut bytes);
    base32::encode(base32::Alphabet::Rfc4648 { padding: false }, &bytes)
}

/// Verify a 6-digit RFC 6238 TOTP code (±1 30s time-step drift tolerance).
pub fn verify_totp_code(secret_b32: &str, code: &str) -> bool {
    let Some(key) = base32::decode(base32::Alphabet::Rfc4648 { padding: false }, secret_b32) else {
        return false;
    };
    let trimmed = code.trim();
    if trimmed.len() != 6 || !trimmed.chars().all(|c| c.is_ascii_digit()) {
        return false;
    }
    let counter = (Utc::now().timestamp() / 30) as u64;
    for offset in [-1i64, 0, 1] {
        let step = (counter as i64 + offset) as u64;
        if totp_at_step(&key, step) == trimmed {
            return true;
        }
    }
    false
}

fn totp_at_step(key: &[u8], step: u64) -> String {
    type HmacSha1 = Hmac<Sha1>;
    let mut mac = HmacSha1::new_from_slice(key).expect("HMAC accepts any key length");
    mac.update(&step.to_be_bytes());
    let digest = mac.finalize().into_bytes();
    let offset = (digest[19] & 0x0f) as usize;
    let bin = ((digest[offset] as u32 & 0x7f) << 24)
        | ((digest[offset + 1] as u32) << 16)
        | ((digest[offset + 2] as u32) << 8)
        | (digest[offset + 3] as u32);
    format!("{:06}", bin % 1_000_000)
}
