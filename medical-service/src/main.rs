use axum::{
    Json, Router,
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    routing::{get, post},
};
use mongodb::{
    Client, Collection,
    bson::{doc, oid::ObjectId},
};
use reqwest::Client as HttpClient;
use rumqttc::{AsyncClient, MqttOptions, QoS};
use serde::{Deserialize, Serialize};
use std::{net::SocketAddr, time::Duration};
use uuid::Uuid;

#[derive(Clone)]
struct AppState {
    appointments: Collection<Appointment>,
    medical_records: Collection<MedicalRecord>,
    auth_url: String,
    patient_url: String,
    mqtt_host: String,
    mqtt_port: u16,
    client: HttpClient,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Appointment {
    #[serde(skip_serializing_if = "Option::is_none")]
    _id: Option<ObjectId>,
    id: String,
    patient_id: String,
    doctor_id: String,
    date_time: String,
    status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct MedicalRecord {
    #[serde(skip_serializing_if = "Option::is_none")]
    _id: Option<ObjectId>,
    id: String,
    patient_id: String,
    diagnosis: String,
    treatment: String,
    notes: String,
    created_at: String,
}

#[derive(Debug, Deserialize)]
struct CreateAppointment {
    patient_id: String,
    doctor_id: String,
    date_time: String,
    status: String,
}

#[derive(Debug, Deserialize)]
struct CreateMedicalRecord {
    patient_id: String,
    diagnosis: String,
    treatment: String,
    notes: String,
    created_at: String,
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

#[derive(Debug, Deserialize)]
struct AuthUser {
    id: String,
    email: String,
    role: String,
}

#[derive(Debug, Deserialize)]
struct PatientProfile {
    id: String,
    email: String,
}

#[tokio::main]
async fn main() {
    let mongodb_url = std::env::var("MONGODB_URL")
        .unwrap_or_else(|_| "mongodb://mongodb:27017/medical_db".to_string());
    let mongo = Client::with_uri_str(&mongodb_url)
        .await
        .expect("failed to connect to mongodb");
    let database = mongo.database("medical_db");

    let mqtt_broker = std::env::var("MQTT_BROKER_URL").unwrap_or_else(|_| "mqtt://mosquitto:1883".to_string());
    let (mqtt_host, mqtt_port) = parse_mqtt_broker(&mqtt_broker);

    let state = AppState {
        appointments: database.collection::<Appointment>("appointments"),
        medical_records: database.collection::<MedicalRecord>("medical_records"),
        auth_url: std::env::var("AUTH_SERVICE_URL").unwrap_or_else(|_| "http://auth-service:8081".to_string()),
        patient_url: std::env::var("PATIENT_SERVICE_URL").unwrap_or_else(|_| "http://patient-service:8082".to_string()),
        mqtt_host,
        mqtt_port,
        client: HttpClient::new(),
    };

    let app = Router::new()
        .route("/appointments", get(list_appointments).post(create_appointment))
        .route("/appointments/:id", get(get_appointment))
        .route("/appointments/patient/:id", get(get_appointments_for_patient))
        .route("/medical-records", post(create_medical_record))
        .route("/medical-records/patient/:id", get(get_medical_records_for_patient))
        .with_state(state);

    let addr = SocketAddr::from(([0, 0, 0, 0], 8083));
    let listener = tokio::net::TcpListener::bind(addr).await.unwrap();
    println!("medical-service listening on {}", addr);
    axum::serve(listener, app).await.unwrap();
}

async fn create_appointment(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<CreateAppointment>,
) -> Result<(StatusCode, Json<Appointment>), (StatusCode, String)> {
    let token = extract_auth_header(&headers)?;
    let claims = validate_token_claims(&state, token).await?;

    ensure_doctor_exists(&state, token, &req.doctor_id).await?;

    if claims.role.eq_ignore_ascii_case("patient") {
        ensure_patient_owned_by_email(&state, token, &req.patient_id, &claims.email).await?;
    } else if claims.role.eq_ignore_ascii_case("doctor") || claims.role.eq_ignore_ascii_case("admin") {
        ensure_patient_exists(&state, token, &req.patient_id).await?;
    } else {
        return Err((StatusCode::FORBIDDEN, "role cannot create appointments".to_string()));
    }

    let appointment = Appointment {
        _id: None,
        id: Uuid::new_v4().to_string(),
        patient_id: req.patient_id,
        doctor_id: req.doctor_id,
        date_time: req.date_time,
        status: req.status,
    };

    state
        .appointments
        .insert_one(appointment.clone())
        .await
        .map_err(mongo_error)?;

    if appointment.status.eq_ignore_ascii_case("completed") {
        let host = state.mqtt_host.clone();
        let port = state.mqtt_port;
        let payload = serde_json::json!({
            "event": "APPOINTMENT_COMPLETED",
            "appointment_id": appointment.id,
            "patient_id": appointment.patient_id,
            "doctor_id": appointment.doctor_id
        })
        .to_string();

        tokio::spawn(async move {
            if let Err(err) = publish_event(&host, port, payload).await {
                eprintln!("failed to publish event: {err}");
            }
        });
    }

    Ok((StatusCode::CREATED, Json(appointment)))
}

async fn list_appointments(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Vec<Appointment>>, (StatusCode, String)> {
    let token = extract_auth_header(&headers)?;
    validate_any_token(&state, token).await?;

    let mut cursor = state
        .appointments
        .find(doc! {})
        .await
        .map_err(mongo_error)?;

    let mut items = Vec::new();
    while cursor.advance().await.map_err(mongo_error)? {
        let item: Appointment = cursor.deserialize_current().map_err(|_| {
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                "failed to decode appointment".to_string(),
            )
        })?;
        items.push(item);
    }

    items.sort_by(|a, b| b.date_time.cmp(&a.date_time));
    Ok(Json(items))
}

async fn get_appointment(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<Appointment>, (StatusCode, String)> {
    let token = extract_auth_header(&headers)?;
    validate_any_token(&state, token).await?;

    let appt = state
        .appointments
        .find_one(doc! { "id": id })
        .await
        .map_err(mongo_error)?
        .ok_or((StatusCode::NOT_FOUND, "appointment not found".to_string()))?;

    Ok(Json(appt))
}

async fn get_appointments_for_patient(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<Vec<Appointment>>, (StatusCode, String)> {
    let token = extract_auth_header(&headers)?;
    validate_any_token(&state, token).await?;

    let mut cursor = state
        .appointments
        .find(doc! { "patient_id": id })
        .await
        .map_err(mongo_error)?;

    let mut items = Vec::new();
    while cursor.advance().await.map_err(mongo_error)? {
        let item: Appointment = cursor.deserialize_current().map_err(|_| {
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                "failed to decode appointment".to_string(),
            )
        })?;
        items.push(item);
    }

    Ok(Json(items))
}

async fn create_medical_record(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<CreateMedicalRecord>,
) -> Result<(StatusCode, Json<MedicalRecord>), (StatusCode, String)> {
    let token = extract_auth_header(&headers)?;
    validate_doctor_permissions(&state, token).await?;
    ensure_patient_exists(&state, token, &req.patient_id).await?;

    let record = MedicalRecord {
        _id: None,
        id: Uuid::new_v4().to_string(),
        patient_id: req.patient_id,
        diagnosis: req.diagnosis,
        treatment: req.treatment,
        notes: req.notes,
        created_at: req.created_at,
    };

    state
        .medical_records
        .insert_one(record.clone())
        .await
        .map_err(mongo_error)?;

    Ok((StatusCode::CREATED, Json(record)))
}

async fn get_medical_records_for_patient(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<Vec<MedicalRecord>>, (StatusCode, String)> {
    let token = extract_auth_header(&headers)?;
    validate_any_token(&state, token).await?;

    let mut cursor = state
        .medical_records
        .find(doc! { "patient_id": id })
        .await
        .map_err(mongo_error)?;

    let mut items = Vec::new();
    while cursor.advance().await.map_err(mongo_error)? {
        let item: MedicalRecord = cursor.deserialize_current().map_err(|_| {
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                "failed to decode medical record".to_string(),
            )
        })?;
        items.push(item);
    }

    Ok(Json(items))
}

fn extract_auth_header(headers: &HeaderMap) -> Result<&str, (StatusCode, String)> {
    headers
        .get("authorization")
        .and_then(|h| h.to_str().ok())
        .ok_or((StatusCode::UNAUTHORIZED, "missing authorization header".to_string()))
}

async fn validate_any_token(state: &AppState, auth_header: &str) -> Result<(), (StatusCode, String)> {
    let response = state
        .client
        .get(format!("{}/auth/validate-token", state.auth_url))
        .header("authorization", auth_header)
        .send()
        .await
        .map_err(|_| (StatusCode::BAD_GATEWAY, "auth service unavailable".to_string()))?;

    if response.status().is_success() {
        Ok(())
    } else {
        Err((StatusCode::UNAUTHORIZED, "invalid token".to_string()))
    }
}

async fn validate_token_claims(state: &AppState, auth_header: &str) -> Result<TokenClaims, (StatusCode, String)> {
    let response = state
        .client
        .get(format!("{}/auth/validate-token", state.auth_url))
        .header("authorization", auth_header)
        .send()
        .await
        .map_err(|_| (StatusCode::BAD_GATEWAY, "auth service unavailable".to_string()))?;

    let token: ValidatedToken = response
        .json()
        .await
        .map_err(|_| (StatusCode::BAD_GATEWAY, "invalid auth response".to_string()))?;

    if !token.valid {
        return Err((StatusCode::UNAUTHORIZED, "invalid token".to_string()));
    }

    Ok(token.claims)
}

async fn validate_doctor_permissions(state: &AppState, auth_header: &str) -> Result<(), (StatusCode, String)> {
    let claims = validate_token_claims(state, auth_header).await?;
    if claims.role.eq_ignore_ascii_case("doctor") || claims.role.eq_ignore_ascii_case("admin") {
        Ok(())
    } else {
        Err((StatusCode::FORBIDDEN, "doctor or admin role required".to_string()))
    }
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

async fn ensure_patient_owned_by_email(
    state: &AppState,
    auth_header: &str,
    patient_id: &str,
    email: &str,
) -> Result<(), (StatusCode, String)> {
    let response = state
        .client
        .get(format!("{}/patients/{}", state.patient_url, patient_id))
        .header("authorization", auth_header)
        .send()
        .await
        .map_err(|_| (StatusCode::BAD_GATEWAY, "patient service unavailable".to_string()))?;

    if !response.status().is_success() {
        return Err((StatusCode::NOT_FOUND, "patient not found".to_string()));
    }

    let patient: PatientProfile = response
        .json()
        .await
        .map_err(|_| (StatusCode::BAD_GATEWAY, "invalid patient response".to_string()))?;

    let _ = patient.id.as_str();
    if patient.email.eq_ignore_ascii_case(email) {
        Ok(())
    } else {
        Err((StatusCode::FORBIDDEN, "patient can only book for own profile".to_string()))
    }
}

async fn ensure_doctor_exists(
    state: &AppState,
    auth_header: &str,
    doctor_id: &str,
) -> Result<(), (StatusCode, String)> {
    let response = state
        .client
        .get(format!("{}/auth/users/{}", state.auth_url, doctor_id))
        .header("authorization", auth_header)
        .send()
        .await
        .map_err(|_| (StatusCode::BAD_GATEWAY, "auth service unavailable".to_string()))?;

    if !response.status().is_success() {
        return Err((StatusCode::NOT_FOUND, "doctor not found".to_string()));
    }

    let user: AuthUser = response
        .json()
        .await
        .map_err(|_| (StatusCode::BAD_GATEWAY, "invalid doctor response".to_string()))?;
    let _ = (user.id.as_str(), user.email.as_str());

    if user.role.eq_ignore_ascii_case("doctor") {
        Ok(())
    } else {
        Err((StatusCode::BAD_REQUEST, "selected user is not a doctor".to_string()))
    }
}

async fn publish_event(host: &str, port: u16, payload: String) -> Result<(), String> {
    let mut options = MqttOptions::new(format!("medical-service-{}", Uuid::new_v4()), host, port);
    options.set_keep_alive(Duration::from_secs(5));

    let (client, mut eventloop) = AsyncClient::new(options, 10);
    client
        .publish("appointments/events", QoS::AtLeastOnce, false, payload)
        .await
        .map_err(|e| e.to_string())?;

    for _ in 0..3 {
        eventloop.poll().await.map_err(|e| e.to_string())?;
    }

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

fn mongo_error(_: mongodb::error::Error) -> (StatusCode, String) {
    (StatusCode::INTERNAL_SERVER_ERROR, "database error".to_string())
}
