# Hospital / Clinic operations microservices platform


This project is a **microservice-based hospital/clinic management system (CRM)** designed to demonstrate a real-world microservices architecture.
The platform supports **patient management, appointments, medical records, and billing**, with strong separation of concerns between services.

The backend is implemented in **Rust**, following modern microservice principles:

* Independent services
* Separate databases
* Inter-service communication
* Authentication & authorization
* CRUD operations for all core entities

## System Architecture

```
[ Frontend ]
     |
[ API Gateway ]
     |
------------------------------------------------
| Auth Service | Patient Service | Medical Service | Billing Service |
------------------------------------------------
     |              |                |                  |
  Auth DB       Patient DB      Medical Records DB     Billing DB
```

##  Authentication & Authorization Service

Handles **user identity, authentication, and authorization** across the entire system.

### Responsibilities

* User registration and login
* Password hashing and verification
* JWT token generation and validation
* Role-based access control

### Core Entities

* **User**

  * id
  * email
  * password_hash
  * role
  * created_at

### Key Endpoints

* `POST /auth/register`
* `POST /auth/login`
* `GET /auth/validate-token`

### Database

* Relational (e.g. PostgreSQL)
* Stores only authentication-related data

### Notes

* Other services **never store passwords**
* JWT is validated by API Gateway or directly by services

## Patient Management Service

Manages **patients and their administrative data**.

### Responsibilities

* CRUD operations for patients
* Linking patients to appointments and medical records
* Storing contact and insurance information

### Core Entities

* **Patient**

  * id
  * first_name
  * last_name
  * date_of_birth
  * phone
  * email
  * insurance_number

### Key Endpoints

* `POST /patients`
* `GET /patients/{id}`
* `PUT /patients/{id}`
* `DELETE /patients/{id}`

### Database

* Relational database
* Optimized for structured patient data

### Inter-Service Communication

* Requests authentication validation from **Auth Service**
* Provides patient data to **Medical Records** and **Billing** services

## Medical Records & Appointments Service

Handles **medical history, appointments, and clinical data**.

### Responsibilities

* Scheduling appointments
* Storing diagnoses and treatments
* Uploading medical documents (optional images/PDFs)

### Core Entities

* **Appointment**

  * id
  * patient_id
  * doctor_id
  * date_time
  * status

* **MedicalRecord**

  * id
  * patient_id
  * diagnosis
  * treatment
  * notes
  * created_at

### Key Endpoints

* `POST /appointments`
* `GET /appointments/patient/{id}`
* `POST /medical-records`
* `GET /medical-records/patient/{id}`

### Database

* Can be **NoSQL** (e.g. MongoDB) to support flexible medical data
* Demonstrates mixed database usage

### Inter-Service Communication

* Fetches patient info from **Patient Service**
* Verifies doctor permissions via **Auth Service**

## Billing & Payments Service

Manages **invoices, payments, and financial data**.

### Responsibilities

* Generating invoices for appointments
* Tracking payment status
* Exporting invoices as PDFs

### Core Entities

* **Invoice**

  * id
  * patient_id
  * appointment_id
  * amount
  * status
  * issued_at

### Key Endpoints

* `POST /invoices`
* `GET /invoices/patient/{id}`
* `GET /invoices/{id}/pdf`

### Database

* Relational database
* Financial data stored separately for security and consistency

### Inter-Service Communication

* Requests appointment data from **Medical Service**
* Retrieves patient details from **Patient Service**

## Additional Implemented Features (Extra Points)

### ✔ API Gateway

* Central entry point for frontend
* Handles routing, authentication validation, and request forwarding

### ✔ PDF Generation

* Invoice PDFs generated in Billing Service

### ✔ Asynchronous Communication

* Events such as `APPOINTMENT_COMPLETED` are published via message broker

### ✔ Containerization

* Each service runs in its own Docker container
* Docker Compose for local development

## Technology Stack

* **Backend:** Rust (Actix-web / Axum)
* **Databases:** PostgreSQL + MongoDB
* **Frontend:** React
* **AWS:** Certain cloud services can be used for a scalable architecture
* **Containerization:** Docker & Docker Compose
* **Optional:** Python module for analytics or AI inference
