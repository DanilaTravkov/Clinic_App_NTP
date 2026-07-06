use axum::{
    Json, Router,
    body::Body,
    extract::{Path, State},
    http::{HeaderMap, HeaderValue, StatusCode, header},
    response::IntoResponse,
    routing::{get, post},
};
use chrono::Utc;
use reqwest::Client;
use rumqttc::{AsyncClient, Event, Incoming, MqttOptions, QoS};
use serde::{Deserialize, Serialize};
use sqlx::{PgPool, Row, postgres::PgPoolOptions};
use std::{net::SocketAddr, time::Duration};
use uuid::Uuid;

#[derive(Clone)]
struct AppState {
    db: PgPool,
    auth_url: String,
    patient_url: String,
    medical_url: String,
    client: Client,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Invoice {
    id: String,
    patient_id: String,
    appointment_id: String,
    amount: f64,
    status: String,
    issued_at: String,
}

#[derive(Debug, Deserialize)]
struct CreateInvoice {
    patient_id: String,
    appointment_id: String,
    amount: f64,
    status: String,
}

#[derive(Debug, Deserialize)]
struct AppointmentEvent {
    event: String,
    appointment_id: String,
    patient_id: String,
    doctor_id: String,
}

#[derive(Debug, Deserialize)]
struct ValidatedToken {
    valid: bool,
    claims: TokenClaims,
}

#[derive(Debug, Deserialize)]
struct TokenClaims {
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

    init_db(&db).await.expect("failed to initialize billing schema");
    let mqtt_broker = std::env::var("MQTT_BROKER_URL").unwrap_or_else(|_| "mqtt://mosquitto:1883".to_string());
    let (mqtt_host, mqtt_port) = parse_mqtt_broker(&mqtt_broker);
    let auto_invoice_amount = std::env::var("AUTO_INVOICE_AMOUNT")
        .ok()
        .and_then(|v| v.parse::<f64>().ok())
        .unwrap_or(100.0);

    tokio::spawn(run_mqtt_consumer(
        db.clone(),
        mqtt_host,
        mqtt_port,
        auto_invoice_amount,
    ));

    let state = AppState {
        db,
        auth_url: std::env::var("AUTH_SERVICE_URL").unwrap_or_else(|_| "http://auth-service:8081".to_string()),
        patient_url: std::env::var("PATIENT_SERVICE_URL").unwrap_or_else(|_| "http://patient-service:8082".to_string()),
        medical_url: std::env::var("MEDICAL_SERVICE_URL").unwrap_or_else(|_| "http://medical-service:8083".to_string()),
        client: Client::new(),
    };

    let app = Router::new()
        .route("/invoices", post(create_invoice))
        .route("/invoices/patient/:id", get(get_invoices_for_patient))
        .route("/invoices/me", get(get_my_invoices))
        .route("/invoices/:id/pay", post(pay_invoice))
        .route("/invoices/:id/pdf", get(get_invoice_pdf))
        .with_state(state);

    let addr = SocketAddr::from(([0, 0, 0, 0], 8084));
    let listener = tokio::net::TcpListener::bind(addr).await.unwrap();
    println!("billing-service listening on {}", addr);
    axum::serve(listener, app).await.unwrap();
}

async fn init_db(db: &PgPool) -> Result<(), sqlx::Error> {
    sqlx::query(
        "CREATE TABLE IF NOT EXISTS invoices (
            id TEXT PRIMARY KEY,
            patient_id TEXT NOT NULL,
            appointment_id TEXT NOT NULL,
            amount DOUBLE PRECISION NOT NULL,
            status TEXT NOT NULL,
            issued_at TEXT NOT NULL
        )",
    )
    .execute(db)
    .await?;

    sqlx::query(
        "CREATE UNIQUE INDEX IF NOT EXISTS invoices_appointment_id_unique
         ON invoices (appointment_id)",
    )
    .execute(db)
    .await?;
    Ok(())
}

async fn create_invoice(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<CreateInvoice>,
) -> Result<(StatusCode, Json<Invoice>), (StatusCode, String)> {
    let auth_header = extract_auth_header(&headers)?;
    validate_token(&state, auth_header).await?;
    ensure_patient_exists(&state, auth_header, &req.patient_id).await?;
    ensure_appointment_exists(&state, auth_header, &req.appointment_id).await?;

    let invoice = Invoice {
        id: Uuid::new_v4().to_string(),
        patient_id: req.patient_id,
        appointment_id: req.appointment_id,
        amount: req.amount,
        status: req.status,
        issued_at: Utc::now().to_rfc3339(),
    };

    let inserted = sqlx::query(
        "INSERT INTO invoices (id, patient_id, appointment_id, amount, status, issued_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (appointment_id) DO NOTHING",
    )
    .bind(&invoice.id)
    .bind(&invoice.patient_id)
    .bind(&invoice.appointment_id)
    .bind(invoice.amount)
    .bind(&invoice.status)
    .bind(&invoice.issued_at)
    .execute(&state.db)
    .await
    .map_err(internal_error)?;

    if inserted.rows_affected() == 0 {
        return Err((StatusCode::CONFLICT, "invoice already exists for appointment".to_string()));
    }

    Ok((StatusCode::CREATED, Json(invoice)))
}

async fn get_invoices_for_patient(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<Vec<Invoice>>, (StatusCode, String)> {
    let auth_header = extract_auth_header(&headers)?;
    validate_token(&state, auth_header).await?;

    let rows = sqlx::query(
        "SELECT id, patient_id, appointment_id, amount, status, issued_at
         FROM invoices WHERE patient_id = $1 ORDER BY issued_at DESC",
    )
    .bind(id)
    .fetch_all(&state.db)
    .await
    .map_err(internal_error)?;

    let invoices = rows
        .into_iter()
        .map(|row| Invoice {
            id: row.get("id"),
            patient_id: row.get("patient_id"),
            appointment_id: row.get("appointment_id"),
            amount: row.get("amount"),
            status: row.get("status"),
            issued_at: row.get("issued_at"),
        })
        .collect::<Vec<_>>();

    Ok(Json(invoices))
}

async fn get_my_invoices(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Vec<Invoice>>, (StatusCode, String)> {
    let auth_header = extract_auth_header(&headers)?;
    let claims = validate_token_claims(&state, auth_header).await?;

    let rows = sqlx::query(
        "SELECT i.id, i.patient_id, i.appointment_id, i.amount, i.status, i.issued_at
         FROM invoices i
         JOIN patients p ON p.id = i.patient_id
         WHERE lower(p.email) = lower($1)
         ORDER BY i.issued_at DESC",
    )
    .bind(claims.email)
    .fetch_all(&state.db)
    .await
    .map_err(internal_error)?;

    let invoices = rows
        .into_iter()
        .map(|row| Invoice {
            id: row.get("id"),
            patient_id: row.get("patient_id"),
            appointment_id: row.get("appointment_id"),
            amount: row.get("amount"),
            status: row.get("status"),
            issued_at: row.get("issued_at"),
        })
        .collect::<Vec<_>>();

    Ok(Json(invoices))
}

async fn pay_invoice(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<Invoice>, (StatusCode, String)> {
    let auth_header = extract_auth_header(&headers)?;
    let claims = validate_token_claims(&state, auth_header).await?;

    let row = sqlx::query(
        "SELECT i.id, i.patient_id, i.appointment_id, i.amount, i.status, i.issued_at, p.email as patient_email
         FROM invoices i
         JOIN patients p ON p.id = i.patient_id
         WHERE i.id = $1",
    )
    .bind(&id)
    .fetch_optional(&state.db)
    .await
    .map_err(internal_error)?
    .ok_or((StatusCode::NOT_FOUND, "invoice not found".to_string()))?;

    let patient_email: String = row.get("patient_email");
    if claims.role.eq_ignore_ascii_case("patient") && !patient_email.eq_ignore_ascii_case(&claims.email) {
        return Err((StatusCode::FORBIDDEN, "invoice does not belong to current patient".to_string()));
    }

    sqlx::query("UPDATE invoices SET status = 'paid' WHERE id = $1")
        .bind(&id)
        .execute(&state.db)
        .await
        .map_err(internal_error)?;

    Ok(Json(Invoice {
        id: row.get("id"),
        patient_id: row.get("patient_id"),
        appointment_id: row.get("appointment_id"),
        amount: row.get("amount"),
        status: "paid".to_string(),
        issued_at: row.get("issued_at"),
    }))
}

async fn get_invoice_pdf(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<impl IntoResponse, (StatusCode, String)> {
    let auth_header = extract_auth_header(&headers)?;
    validate_token(&state, auth_header).await?;

    let found = sqlx::query("SELECT 1 FROM invoices WHERE id = $1")
        .bind(&id)
        .fetch_optional(&state.db)
        .await
        .map_err(internal_error)?;

    if found.is_none() {
        return Err((StatusCode::NOT_FOUND, "invoice not found".to_string()));
    }

    let response = axum::http::Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "application/pdf")
        .header(
            header::CONTENT_DISPOSITION,
            HeaderValue::from_str(&format!("attachment; filename=invoice-{}.pdf", id)).unwrap(),
        )
        .body(Body::from(minimal_pdf_bytes()))
        .unwrap();

    Ok(response)
}

fn extract_auth_header(headers: &HeaderMap) -> Result<&str, (StatusCode, String)> {
    headers
        .get("authorization")
        .and_then(|h| h.to_str().ok())
        .ok_or((StatusCode::UNAUTHORIZED, "missing authorization header".to_string()))
}

async fn validate_token(state: &AppState, auth_header: &str) -> Result<(), (StatusCode, String)> {
    let _ = validate_token_claims(state, auth_header).await?;
    Ok(())
}

async fn validate_token_claims(state: &AppState, auth_header: &str) -> Result<TokenClaims, (StatusCode, String)> {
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

    Ok(token.claims)
}

async fn ensure_patient_exists(
    state: &AppState,
    auth_header: &str,
    patient_id: &str,
) -> Result<(), (StatusCode, String)> {
    let response = state
        .client
        .get(format!("{}/patients/{}", state.patient_url, patient_id))
        .header("authorization", auth_header)
        .send()
        .await
        .map_err(|_| (StatusCode::BAD_GATEWAY, "patient service unavailable".to_string()))?;

    if response.status().is_success() {
        Ok(())
    } else {
        Err((StatusCode::NOT_FOUND, "patient not found".to_string()))
    }
}

async fn ensure_appointment_exists(
    state: &AppState,
    auth_header: &str,
    appointment_id: &str,
) -> Result<(), (StatusCode, String)> {
    let response = state
        .client
        .get(format!("{}/appointments/{}", state.medical_url, appointment_id))
        .header("authorization", auth_header)
        .send()
        .await
        .map_err(|_| (StatusCode::BAD_GATEWAY, "medical service unavailable".to_string()))?;

    if response.status().is_success() {
        Ok(())
    } else {
        Err((StatusCode::NOT_FOUND, "appointment not found".to_string()))
    }
}

async fn run_mqtt_consumer(db: PgPool, host: String, port: u16, auto_invoice_amount: f64) {
    loop {
        let mut options = MqttOptions::new(format!("billing-service-{}", Uuid::new_v4()), host.clone(), port);
        options.set_keep_alive(Duration::from_secs(5));

        let (client, mut eventloop) = AsyncClient::new(options, 10);
        if let Err(err) = client.subscribe("appointments/events", QoS::AtLeastOnce).await {
            eprintln!("billing-service mqtt subscribe failed: {err}");
            tokio::time::sleep(Duration::from_secs(2)).await;
            continue;
        }

        loop {
            match eventloop.poll().await {
                Ok(Event::Incoming(Incoming::Publish(publish))) => {
                    let payload = match std::str::from_utf8(&publish.payload) {
                        Ok(value) => value,
                        Err(err) => {
                            eprintln!("billing-service mqtt invalid payload utf8: {err}");
                            continue;
                        }
                    };

                    let event: AppointmentEvent = match serde_json::from_str(payload) {
                        Ok(value) => value,
                        Err(err) => {
                            eprintln!("billing-service mqtt invalid payload json: {err}");
                            continue;
                        }
                    };

                    if !event.event.eq_ignore_ascii_case("APPOINTMENT_COMPLETED") {
                        continue;
                    }

                    if let Err(err) = create_invoice_from_event(
                        &db,
                        &event.patient_id,
                        &event.appointment_id,
                        auto_invoice_amount,
                    )
                    .await
                    {
                        eprintln!(
                            "billing-service mqtt invoice create failed for appointment {} (doctor {}): {}",
                            event.appointment_id, event.doctor_id, err
                        );
                    }
                }
                Ok(_) => {}
                Err(err) => {
                    eprintln!("billing-service mqtt connection lost: {err}");
                    break;
                }
            }
        }

        tokio::time::sleep(Duration::from_secs(2)).await;
    }
}

async fn create_invoice_from_event(
    db: &PgPool,
    patient_id: &str,
    appointment_id: &str,
    amount: f64,
) -> Result<(), sqlx::Error> {
    let id = Uuid::new_v4().to_string();
    let issued_at = Utc::now().to_rfc3339();

    sqlx::query(
        "INSERT INTO invoices (id, patient_id, appointment_id, amount, status, issued_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (appointment_id) DO NOTHING",
    )
    .bind(id)
    .bind(patient_id)
    .bind(appointment_id)
    .bind(amount)
    .bind("unpaid")
    .bind(issued_at)
    .execute(db)
    .await?;

    Ok(())
}

fn parse_mqtt_broker(url: &str) -> (String, u16) {
    let raw = url.strip_prefix("mqtt://").unwrap_or(url);
    let mut parts = raw.split(':');
    let host = parts.next().unwrap_or("mosquitto").to_string();
    let port = parts
        .next()
        .and_then(|p| p.parse::<u16>().ok())
        .unwrap_or(1883);
    (host, port)
}

fn minimal_pdf_bytes() -> &'static [u8] {
    b"%PDF-1.1\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n4 0 obj\n<< /Length 44 >>\nstream\nBT /F1 18 Tf 40 100 Td (Invoice PDF) Tj ET\nendstream\nendobj\n5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000010 00000 n \n0000000061 00000 n \n0000000118 00000 n \n0000000244 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n408\n%%EOF\n"
}

fn internal_error(_: sqlx::Error) -> (StatusCode, String) {
    (StatusCode::INTERNAL_SERVER_ERROR, "database error".to_string())
}
