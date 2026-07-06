use argon2::{Argon2, PasswordHash, PasswordHasher, PasswordVerifier};
use axum::{
    Json, Router,
    extract::{Path, State},
    http::{HeaderMap, StatusCode, header},
    response::IntoResponse,
    routing::{get, post},
};
use chrono::Utc;
use jsonwebtoken::{DecodingKey, EncodingKey, Header, Validation, decode, encode};
use password_hash::SaltString;
use rand::rngs::OsRng;
use rand::{RngCore, thread_rng};
use serde::{Deserialize, Serialize};
use sqlx::{PgPool, Row, postgres::PgPoolOptions};
use std::net::SocketAddr;

#[derive(Clone)]
struct AppState {
    db: PgPool,
    jwt_secret: String,
    role_provision_bootstrap_key: String,
    cookie_secure: bool,
}

#[derive(Debug, Deserialize)]
struct RegisterRequest {
    email: String,
    password: String,
    role: Option<String>,
}

#[derive(Debug, Deserialize)]
struct LoginRequest {
    email: String,
    password: String,
}

#[derive(Debug, Serialize)]
struct AuthUserResponse {
    id: String,
    email: String,
    role: String,
    created_at: String,
}

#[derive(Debug, Serialize)]
struct LoginResponse {
    role: String,
}

#[derive(Debug, Serialize)]
struct ProvisionKeyResponse {
    key: String,
}

#[derive(Debug, Serialize)]
struct SessionResponse {
    authenticated: bool,
    id: Option<String>,
    email: Option<String>,
    role: Option<String>,
}

#[derive(Debug, Serialize)]
struct PublicUserResponse {
    id: String,
    email: String,
    role: String,
}

#[derive(Debug, Serialize, Deserialize)]
struct Claims {
    sub: String,
    email: String,
    role: String,
    exp: usize,
}

#[derive(Debug, Serialize)]
struct TokenValidationResponse {
    valid: bool,
    claims: Claims,
}

#[tokio::main]
async fn main() {
    let database_url = std::env::var("DATABASE_URL")
        .unwrap_or_else(|_| "postgres://hospital:hospital@postgres:5432/hospital_db".to_string());
    let db = PgPoolOptions::new()
        .max_connections(5)
        .connect(&database_url)
        .await
        .expect("failed to connect to postgres");

    init_db(&db).await.expect("failed to initialize auth schema");

    let state = AppState {
        db,
        jwt_secret: std::env::var("JWT_SECRET").unwrap_or_else(|_| "dev-secret-change-me".to_string()),
        role_provision_bootstrap_key: std::env::var("ROLE_PROVISION_BOOTSTRAP_KEY")
            .unwrap_or_else(|_| "change-me-bootstrap-key".to_string()),
        cookie_secure: std::env::var("COOKIE_SECURE")
            .unwrap_or_else(|_| "false".to_string())
            .eq_ignore_ascii_case("true"),
    };

    let app = Router::new()
        .route("/auth/register", post(register))
        .route("/auth/login", post(login))
        .route("/auth/logout", post(logout))
        .route("/auth/validate-token", get(validate_token))
        .route("/auth/session", get(session))
        .route("/auth/me", get(me))
        .route("/auth/doctors", get(list_doctors))
        .route("/auth/users/:id", get(get_user_by_id))
        .route("/auth/provision-keys", post(create_provision_key))
        .with_state(state);

    let addr = SocketAddr::from(([0, 0, 0, 0], 8081));
    let listener = tokio::net::TcpListener::bind(addr).await.unwrap();
    println!("auth-service listening on {}", addr);
    axum::serve(listener, app).await.unwrap();
}

async fn init_db(db: &PgPool) -> Result<(), sqlx::Error> {
    sqlx::query(
        "CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            email TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL,
            created_at TEXT NOT NULL
        )",
    )
    .execute(db)
    .await?;

    sqlx::query(
        "CREATE TABLE IF NOT EXISTS role_provision_keys (
            key TEXT PRIMARY KEY,
            created_at TEXT NOT NULL,
            active BOOLEAN NOT NULL
        )",
    )
    .execute(db)
    .await?;
    Ok(())
}

async fn register(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<RegisterRequest>,
) -> Result<(StatusCode, Json<AuthUserResponse>), (StatusCode, String)> {
    let existing = sqlx::query("SELECT 1 FROM users WHERE email = $1")
        .bind(&req.email)
        .fetch_optional(&state.db)
        .await
        .map_err(internal_error)?;

    if existing.is_some() {
        return Err((StatusCode::CONFLICT, "email already exists".to_string()));
    }

    let salt = SaltString::generate(&mut OsRng);
    let hash = Argon2::default()
        .hash_password(req.password.as_bytes(), &salt)
        .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "failed to hash password".to_string()))?
        .to_string();

    let id = uuid::Uuid::new_v4().to_string();
    let role = req.role.unwrap_or_else(|| "patient".to_string()).to_lowercase();

    if role == "doctor" || role == "admin" {
        let provision_key = headers
            .get("x-role-provision-key")
            .and_then(|v| v.to_str().ok())
            .ok_or((StatusCode::FORBIDDEN, "missing role provision key".to_string()))?;

        let exists = sqlx::query("SELECT 1 FROM role_provision_keys WHERE key = $1 AND active = TRUE")
            .bind(provision_key)
            .fetch_optional(&state.db)
            .await
            .map_err(internal_error)?;

        if exists.is_none() {
            return Err((StatusCode::FORBIDDEN, "invalid role provision key".to_string()));
        }
    } else if role != "patient" {
        return Err((StatusCode::BAD_REQUEST, "unsupported role".to_string()));
    }

    let created_at = Utc::now().to_rfc3339();

    sqlx::query("INSERT INTO users (id, email, password_hash, role, created_at) VALUES ($1, $2, $3, $4, $5)")
        .bind(&id)
        .bind(&req.email)
        .bind(&hash)
        .bind(&role)
        .bind(&created_at)
        .execute(&state.db)
        .await
        .map_err(internal_error)?;

    Ok((
        StatusCode::CREATED,
        Json(AuthUserResponse {
            id,
            email: req.email,
            role,
            created_at,
        }),
    ))
}

async fn login(
    State(state): State<AppState>,
    Json(req): Json<LoginRequest>,
) -> Result<impl IntoResponse, (StatusCode, String)> {
    let row = sqlx::query("SELECT id, email, password_hash, role FROM users WHERE email = $1")
        .bind(&req.email)
        .fetch_optional(&state.db)
        .await
        .map_err(internal_error)?
        .ok_or((StatusCode::UNAUTHORIZED, "invalid credentials".to_string()))?;

    let password_hash: String = row.get("password_hash");
    let parsed_hash = PasswordHash::new(&password_hash)
        .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "password data corrupted".to_string()))?;

    Argon2::default()
        .verify_password(req.password.as_bytes(), &parsed_hash)
        .map_err(|_| (StatusCode::UNAUTHORIZED, "invalid credentials".to_string()))?;

    let claims = Claims {
        sub: row.get("id"),
        email: row.get("email"),
        role: row.get("role"),
        exp: (Utc::now().timestamp() + 60 * 60 * 24) as usize,
    };

    let token = encode(
        &Header::default(),
        &claims,
        &EncodingKey::from_secret(state.jwt_secret.as_bytes()),
    )
    .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "failed to create token".to_string()))?;

    let cookie = build_session_cookie(&token, state.cookie_secure, 60 * 60 * 24);
    Ok((
        [(header::SET_COOKIE, cookie)],
        Json(LoginResponse {
            role: claims.role.clone(),
        }),
    ))
}

async fn logout(State(state): State<AppState>) -> Result<impl IntoResponse, (StatusCode, String)> {
    let cookie = build_session_cookie("", state.cookie_secure, 0);
    Ok(([(header::SET_COOKIE, cookie)], StatusCode::NO_CONTENT))
}

async fn create_provision_key(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<ProvisionKeyResponse>, (StatusCode, String)> {
    let provided = headers
        .get("x-bootstrap-key")
        .and_then(|v| v.to_str().ok())
        .ok_or((StatusCode::UNAUTHORIZED, "missing bootstrap key".to_string()))?;

    if provided != state.role_provision_bootstrap_key {
        return Err((StatusCode::UNAUTHORIZED, "invalid bootstrap key".to_string()));
    }

    let key = generate_provision_key();
    let created_at = Utc::now().to_rfc3339();

    sqlx::query("INSERT INTO role_provision_keys (key, created_at, active) VALUES ($1, $2, TRUE)")
        .bind(&key)
        .bind(created_at)
        .execute(&state.db)
        .await
        .map_err(internal_error)?;

    Ok(Json(ProvisionKeyResponse { key }))
}

async fn session(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<SessionResponse>, (StatusCode, String)> {
    let token = extract_bearer(&headers).or_else(|| extract_session_cookie_token(&headers));

    let Some(token) = token else {
        return Ok(Json(SessionResponse {
            authenticated: false,
            id: None,
            email: None,
            role: None,
        }));
    };

    match decode::<Claims>(
        &token,
        &DecodingKey::from_secret(state.jwt_secret.as_bytes()),
        &Validation::default(),
    ) {
        Ok(data) => Ok(Json(SessionResponse {
            authenticated: true,
            id: Some(data.claims.sub),
            email: Some(data.claims.email),
            role: Some(data.claims.role),
        })),
        Err(_) => Ok(Json(SessionResponse {
            authenticated: false,
            id: None,
            email: None,
            role: None,
        })),
    }
}

async fn validate_token(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<TokenValidationResponse>, (StatusCode, String)> {
    let token = extract_bearer(&headers)
        .or_else(|| extract_session_cookie_token(&headers))
        .ok_or((StatusCode::UNAUTHORIZED, "missing token".to_string()))?;

    let claims = decode::<Claims>(
        &token,
        &DecodingKey::from_secret(state.jwt_secret.as_bytes()),
        &Validation::default(),
    )
    .map_err(|_| (StatusCode::UNAUTHORIZED, "invalid token".to_string()))?
    .claims;

    Ok(Json(TokenValidationResponse { valid: true, claims }))
}

async fn me(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<PublicUserResponse>, (StatusCode, String)> {
    let claims = claims_from_headers(&state, &headers)?;
    Ok(Json(PublicUserResponse {
        id: claims.sub,
        email: claims.email,
        role: claims.role,
    }))
}

async fn list_doctors(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Vec<PublicUserResponse>>, (StatusCode, String)> {
    let _ = claims_from_headers(&state, &headers)?;

    let rows = sqlx::query("SELECT id, email, role FROM users WHERE role = 'doctor' ORDER BY email ASC")
        .fetch_all(&state.db)
        .await
        .map_err(internal_error)?;

    let doctors = rows
        .into_iter()
        .map(|row| PublicUserResponse {
            id: row.get("id"),
            email: row.get("email"),
            role: row.get("role"),
        })
        .collect::<Vec<_>>();

    Ok(Json(doctors))
}

async fn get_user_by_id(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<PublicUserResponse>, (StatusCode, String)> {
    let _ = claims_from_headers(&state, &headers)?;

    let row = sqlx::query("SELECT id, email, role FROM users WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.db)
        .await
        .map_err(internal_error)?
        .ok_or((StatusCode::NOT_FOUND, "user not found".to_string()))?;

    Ok(Json(PublicUserResponse {
        id: row.get("id"),
        email: row.get("email"),
        role: row.get("role"),
    }))
}

fn extract_bearer(headers: &HeaderMap) -> Option<String> {
    let value = headers.get("authorization")?.to_str().ok()?;
    value.strip_prefix("Bearer ").map(|token| token.to_string())
}

fn extract_session_cookie_token(headers: &HeaderMap) -> Option<String> {
    let cookie_header = headers.get(header::COOKIE)?.to_str().ok()?;
    for pair in cookie_header.split(';') {
        let mut parts = pair.trim().splitn(2, '=');
        let name = parts.next()?.trim();
        let value = parts.next()?.trim();
        if name == "session_token" && !value.is_empty() {
            return Some(value.to_string());
        }
    }
    None
}

fn build_session_cookie(token: &str, secure: bool, max_age: i64) -> String {
    format!(
        "session_token={}; Path=/; HttpOnly; SameSite=Lax; Max-Age={}; {}",
        token,
        max_age,
        if secure { "Secure" } else { "" }
    )
}

fn generate_provision_key() -> String {
    let mut bytes = [0_u8; 24];
    thread_rng().fill_bytes(&mut bytes);
    let mut out = String::from("pk_");
    for b in bytes {
        out.push_str(&format!("{b:02x}"));
    }
    out
}

fn claims_from_headers(state: &AppState, headers: &HeaderMap) -> Result<Claims, (StatusCode, String)> {
    let token = extract_bearer(headers)
        .or_else(|| extract_session_cookie_token(headers))
        .ok_or((StatusCode::UNAUTHORIZED, "missing token".to_string()))?;

    decode::<Claims>(
        &token,
        &DecodingKey::from_secret(state.jwt_secret.as_bytes()),
        &Validation::default(),
    )
    .map(|data| data.claims)
    .map_err(|_| (StatusCode::UNAUTHORIZED, "invalid token".to_string()))
}

fn internal_error(_: sqlx::Error) -> (StatusCode, String) {
    (StatusCode::INTERNAL_SERVER_ERROR, "database error".to_string())
}
