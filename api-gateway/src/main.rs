use axum::{
    Router,
    body::{Body, Bytes},
    extract::State,
    http::{HeaderMap, Method, StatusCode, Uri, header},
    response::IntoResponse,
    routing::any,
};
use reqwest::Client;
use std::net::SocketAddr;
use tower_http::cors::CorsLayer;

#[derive(Clone)]
struct AppState {
    client: Client,
    auth_url: String,
    patient_url: String,
    medical_url: String,
    billing_url: String,
}

#[tokio::main]
async fn main() {
    let state = AppState {
        client: Client::new(),
        auth_url: std::env::var("AUTH_SERVICE_URL").unwrap_or_else(|_| "http://auth-service:8081".to_string()),
        patient_url: std::env::var("PATIENT_SERVICE_URL").unwrap_or_else(|_| "http://patient-service:8082".to_string()),
        medical_url: std::env::var("MEDICAL_SERVICE_URL").unwrap_or_else(|_| "http://medical-service:8083".to_string()),
        billing_url: std::env::var("BILLING_SERVICE_URL").unwrap_or_else(|_| "http://billing-service:8084".to_string()),
    };

    let app = Router::new()
        .route("/auth", any(proxy_auth))
        .route("/auth/*path", any(proxy_auth))
        .route("/patients", any(proxy_patient))
        .route("/patients/*path", any(proxy_patient))
        .route("/appointments", any(proxy_medical))
        .route("/appointments/*path", any(proxy_medical))
        .route("/medical-records", any(proxy_medical))
        .route("/medical-records/*path", any(proxy_medical))
        .route("/invoices", any(proxy_billing))
        .route("/invoices/*path", any(proxy_billing))
        .with_state(state)
        .layer(
            CorsLayer::new()
                .allow_origin("http://localhost:5173".parse::<axum::http::HeaderValue>().unwrap())
                .allow_methods([
                    Method::GET,
                    Method::POST,
                    Method::PUT,
                    Method::DELETE,
                    Method::OPTIONS,
                    Method::PATCH,
                ])
                .allow_headers([
                    header::CONTENT_TYPE,
                    header::AUTHORIZATION,
                    header::COOKIE,
                    axum::http::HeaderName::from_static("x-bootstrap-key"),
                    axum::http::HeaderName::from_static("x-role-provision-key"),
                ])
                .allow_credentials(true),
        );

    let addr = SocketAddr::from(([0, 0, 0, 0], 8080));
    let listener = tokio::net::TcpListener::bind(addr).await.unwrap();
    println!("api-gateway listening on {}", addr);
    axum::serve(listener, app).await.unwrap();
}

async fn proxy_auth(
    State(state): State<AppState>,
    method: Method,
    uri: Uri,
    headers: HeaderMap,
    body: Bytes,
) -> impl IntoResponse {
    forward_request(&state, &state.auth_url, method, uri, headers, body, false).await
}

async fn proxy_patient(
    State(state): State<AppState>,
    method: Method,
    uri: Uri,
    headers: HeaderMap,
    body: Bytes,
) -> impl IntoResponse {
    forward_request(&state, &state.patient_url, method, uri, headers, body, true).await
}

async fn proxy_medical(
    State(state): State<AppState>,
    method: Method,
    uri: Uri,
    headers: HeaderMap,
    body: Bytes,
) -> impl IntoResponse {
    forward_request(&state, &state.medical_url, method, uri, headers, body, true).await
}

async fn proxy_billing(
    State(state): State<AppState>,
    method: Method,
    uri: Uri,
    headers: HeaderMap,
    body: Bytes,
) -> impl IntoResponse {
    forward_request(&state, &state.billing_url, method, uri, headers, body, true).await
}

async fn forward_request(
    state: &AppState,
    base_url: &str,
    method: Method,
    uri: Uri,
    headers: HeaderMap,
    body: Bytes,
    require_auth: bool,
) -> axum::response::Response {
    if require_auth && !validate_token(state, &headers).await {
        return (StatusCode::UNAUTHORIZED, "invalid or missing token").into_response();
    }

    let path_and_query = uri
        .path_and_query()
        .map(|pq| pq.as_str())
        .unwrap_or(uri.path());

    let target_url = format!("{}{}", base_url, path_and_query);
    let req_method = reqwest::Method::from_bytes(method.as_str().as_bytes()).unwrap_or(reqwest::Method::GET);

    let mut request = state.client.request(req_method, target_url);
    let cookie_token = extract_session_cookie_token(&headers);
    let has_auth = headers.get(header::AUTHORIZATION).is_some();

    for (name, value) in &headers {
        if name.as_str().eq_ignore_ascii_case("host") || name.as_str().eq_ignore_ascii_case("content-length") {
            continue;
        }
        request = request.header(name, value);
    }
    if !has_auth {
        if let Some(token) = cookie_token {
            request = request.header(header::AUTHORIZATION, format!("Bearer {}", token));
        }
    }

    match request.body(body).send().await {
        Ok(upstream) => {
            let status = StatusCode::from_u16(upstream.status().as_u16()).unwrap_or(StatusCode::BAD_GATEWAY);
            let mut response = axum::http::Response::builder().status(status);
            for (name, value) in upstream.headers() {
                response = response.header(name, value);
            }
            let body = upstream.bytes().await.unwrap_or_default();
            response.body(Body::from(body)).unwrap()
        }
        Err(_) => (StatusCode::BAD_GATEWAY, "upstream service unavailable").into_response(),
    }
}

async fn validate_token(state: &AppState, headers: &HeaderMap) -> bool {
    let has_auth = headers.get(header::AUTHORIZATION).is_some();
    let has_cookie = headers.get(header::COOKIE).is_some();
    if !has_auth && !has_cookie {
        return false;
    }

    let mut request = state.client.get(format!("{}/auth/validate-token", state.auth_url));
    if let Some(auth_header) = headers.get(header::AUTHORIZATION) {
        request = request.header(header::AUTHORIZATION, auth_header);
    }
    if let Some(cookie_header) = headers.get(header::COOKIE) {
        request = request.header(header::COOKIE, cookie_header);
    }

    match request.send().await {
        Ok(res) => res.status().is_success(),
        Err(_) => false,
    }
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
