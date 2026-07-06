use axum::{
    Json, Router,
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    routing::get,
};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use sqlx::{PgPool, Row, postgres::PgPoolOptions};
use std::net::SocketAddr;
use uuid::Uuid;

#[derive(Clone)]
struct AppState {
    db: PgPool,
    auth_url: String,
    client: Client,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Patient {
    id: String,
    first_name: String,
    last_name: String,
    date_of_birth: String,
    phone: String,
    email: String,
    insurance_number: String,
}

#[derive(Debug, Deserialize)]
struct CreatePatient {
    first_name: String,
    last_name: String,
    date_of_birth: String,
    phone: String,
    email: String,
    insurance_number: String,
}

#[derive(Debug, Deserialize)]
struct ValidatedToken {
    valid: bool,
    claims: TokenClaims,
}

#[derive(Debug, Deserialize)]
struct TokenClaims {
    sub: String,
    email: String,
    role: String,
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

    init_db(&db).await.expect("failed to initialize patient schema");

    let state = AppState {
        db,
        auth_url: std::env::var("AUTH_SERVICE_URL").unwrap_or_else(|_| "http://auth-service:8081".to_string()),
        client: Client::new(),
    };

    let app = Router::new()
        .route("/patients", get(list_patients).post(create_patient))
        .route("/patients/me", axum::routing::get(get_my_patient))
        .route("/patients/:id", axum::routing::get(get_patient).put(update_patient).delete(delete_patient))
        .with_state(state);

    let addr = SocketAddr::from(([0, 0, 0, 0], 8082));
    let listener = tokio::net::TcpListener::bind(addr).await.unwrap();
    println!("patient-service listening on {}", addr);
    axum::serve(listener, app).await.unwrap();
}

async fn init_db(db: &PgPool) -> Result<(), sqlx::Error> {
    sqlx::query(
        "CREATE TABLE IF NOT EXISTS patients (
            id TEXT PRIMARY KEY,
            first_name TEXT NOT NULL,
            last_name TEXT NOT NULL,
            date_of_birth TEXT NOT NULL,
            phone TEXT NOT NULL,
            email TEXT NOT NULL,
            insurance_number TEXT NOT NULL
        )",
    )
    .execute(db)
    .await?;
    Ok(())
}

async fn create_patient(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<CreatePatient>,
) -> Result<(StatusCode, Json<Patient>), (StatusCode, String)> {
    let _ = validate_token(&state, &headers).await?;

    let patient = Patient {
        id: Uuid::new_v4().to_string(),
        first_name: req.first_name,
        last_name: req.last_name,
        date_of_birth: req.date_of_birth,
        phone: req.phone,
        email: req.email,
        insurance_number: req.insurance_number,
    };

    sqlx::query(
        "INSERT INTO patients (id, first_name, last_name, date_of_birth, phone, email, insurance_number)
         VALUES ($1, $2, $3, $4, $5, $6, $7)",
    )
    .bind(&patient.id)
    .bind(&patient.first_name)
    .bind(&patient.last_name)
    .bind(&patient.date_of_birth)
    .bind(&patient.phone)
    .bind(&patient.email)
    .bind(&patient.insurance_number)
    .execute(&state.db)
    .await
    .map_err(internal_error)?;

    Ok((StatusCode::CREATED, Json(patient)))
}

async fn list_patients(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Vec<Patient>>, (StatusCode, String)> {
    let _ = validate_token(&state, &headers).await?;

    let rows = sqlx::query(
        "SELECT id, first_name, last_name, date_of_birth, phone, email, insurance_number
         FROM patients
         ORDER BY last_name ASC, first_name ASC, email ASC",
    )
    .fetch_all(&state.db)
    .await
    .map_err(internal_error)?;

    let patients = rows
        .into_iter()
        .map(|row| Patient {
            id: row.get("id"),
            first_name: row.get("first_name"),
            last_name: row.get("last_name"),
            date_of_birth: row.get("date_of_birth"),
            phone: row.get("phone"),
            email: row.get("email"),
            insurance_number: row.get("insurance_number"),
        })
        .collect();

    Ok(Json(patients))
}

async fn get_patient(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<Patient>, (StatusCode, String)> {
    let _ = validate_token(&state, &headers).await?;

    let row = sqlx::query(
        "SELECT id, first_name, last_name, date_of_birth, phone, email, insurance_number
         FROM patients WHERE id = $1",
    )
    .bind(id)
    .fetch_optional(&state.db)
    .await
    .map_err(internal_error)?
    .ok_or((StatusCode::NOT_FOUND, "patient not found".to_string()))?;

    Ok(Json(Patient {
        id: row.get("id"),
        first_name: row.get("first_name"),
        last_name: row.get("last_name"),
        date_of_birth: row.get("date_of_birth"),
        phone: row.get("phone"),
        email: row.get("email"),
        insurance_number: row.get("insurance_number"),
    }))
}

async fn update_patient(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<CreatePatient>,
) -> Result<Json<Patient>, (StatusCode, String)> {
    let _ = validate_token(&state, &headers).await?;

    let updated = sqlx::query(
        "UPDATE patients
         SET first_name = $1, last_name = $2, date_of_birth = $3, phone = $4, email = $5, insurance_number = $6
         WHERE id = $7",
    )
    .bind(&req.first_name)
    .bind(&req.last_name)
    .bind(&req.date_of_birth)
    .bind(&req.phone)
    .bind(&req.email)
    .bind(&req.insurance_number)
    .bind(&id)
    .execute(&state.db)
    .await
    .map_err(internal_error)?;

    if updated.rows_affected() == 0 {
        return Err((StatusCode::NOT_FOUND, "patient not found".to_string()));
    }

    Ok(Json(Patient {
        id,
        first_name: req.first_name,
        last_name: req.last_name,
        date_of_birth: req.date_of_birth,
        phone: req.phone,
        email: req.email,
        insurance_number: req.insurance_number,
    }))
}

async fn delete_patient(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<StatusCode, (StatusCode, String)> {
    let _ = validate_token(&state, &headers).await?;

    let deleted = sqlx::query("DELETE FROM patients WHERE id = $1")
        .bind(id)
        .execute(&state.db)
        .await
        .map_err(internal_error)?;

    if deleted.rows_affected() == 0 {
        Err((StatusCode::NOT_FOUND, "patient not found".to_string()))
    } else {
        Ok(StatusCode::NO_CONTENT)
    }
}

async fn get_my_patient(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Patient>, (StatusCode, String)> {
    let claims = validate_token(&state, &headers).await?;

    let row = sqlx::query(
        "SELECT id, first_name, last_name, date_of_birth, phone, email, insurance_number
         FROM patients WHERE email = $1 LIMIT 1",
    )
    .bind(&claims.email)
    .fetch_optional(&state.db)
    .await
    .map_err(internal_error)?;

    if let Some(row) = row {
        return Ok(Json(Patient {
            id: row.get("id"),
            first_name: row.get("first_name"),
            last_name: row.get("last_name"),
            date_of_birth: row.get("date_of_birth"),
            phone: row.get("phone"),
            email: row.get("email"),
            insurance_number: row.get("insurance_number"),
        }));
    }

    if !claims.role.eq_ignore_ascii_case("patient") {
        return Err((StatusCode::NOT_FOUND, "patient profile not found".to_string()));
    }

    let patient = Patient {
        id: claims.sub,
        first_name: "Patient".to_string(),
        last_name: "User".to_string(),
        date_of_birth: "1990-01-01".to_string(),
        phone: "".to_string(),
        email: claims.email,
        insurance_number: "PENDING".to_string(),
    };

    sqlx::query(
        "INSERT INTO patients (id, first_name, last_name, date_of_birth, phone, email, insurance_number)
         VALUES ($1, $2, $3, $4, $5, $6, $7)",
    )
    .bind(&patient.id)
    .bind(&patient.first_name)
    .bind(&patient.last_name)
    .bind(&patient.date_of_birth)
    .bind(&patient.phone)
    .bind(&patient.email)
    .bind(&patient.insurance_number)
    .execute(&state.db)
    .await
    .map_err(internal_error)?;

    Ok(Json(Patient {
        id: patient.id,
        first_name: patient.first_name,
        last_name: patient.last_name,
        date_of_birth: patient.date_of_birth,
        phone: patient.phone,
        email: patient.email,
        insurance_number: patient.insurance_number,
    }))
}

async fn validate_token(state: &AppState, headers: &HeaderMap) -> Result<TokenClaims, (StatusCode, String)> {
    let auth_header = headers
        .get("authorization")
        .ok_or((StatusCode::UNAUTHORIZED, "missing authorization header".to_string()))?;

    let response = state
        .client
        .get(format!("{}/auth/validate-token", state.auth_url))
        .header("authorization", auth_header)
        .send()
        .await
        .map_err(|_| (StatusCode::BAD_GATEWAY, "auth service unavailable".to_string()))?;

    if !response.status().is_success() {
        return Err((StatusCode::UNAUTHORIZED, "invalid token".to_string()));
    }

    let token: ValidatedToken = response
        .json()
        .await
        .map_err(|_| (StatusCode::BAD_GATEWAY, "invalid auth response".to_string()))?;

    if !token.valid {
        return Err((StatusCode::UNAUTHORIZED, "invalid token".to_string()));
    }

    let _ = token.claims.role.as_str();
    Ok(token.claims)
}

fn internal_error(_: sqlx::Error) -> (StatusCode, String) {
    (StatusCode::INTERNAL_SERVER_ERROR, "database error".to_string())
}
