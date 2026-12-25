# CommunityHub — System Architecture & Design Specification

**Status:** Active Architecture Spec (Auth + Multi-Tenant Complaints Slice Implemented; remaining modules planned)  
**Aligned with:** `AGENTS.md`, `README.md`, `docs/audit.md`, `docs/requirements.md`, and Flyway migrations `V1`–`V3`.  
**Note on targets & numbers:** All timeouts, limits, TTLs, and thresholds in this document are **`[PROPOSED]`** design defaults until measured against real running code and tests. No unverified benchmarks from draft weekly docs are carried over as achieved results.

---

## 1. Architecture Overview & Module Boundaries

CommunityHub uses a **Modular Monolith (`backend/`) + Local ML Sidecar (`ml/`) + Responsive SPA (`frontend/`) + MySQL 8 (Flyway)** topology.

- **Complaints Slice Implemented (`backend/`):** `health`, `community`, `auth` (BCrypt timing-equalised login, rate limiter, JWT issuer/audience/claim validation, `GET /api/v1/auth/me`, `resolveActivePrincipal` & `getActiveUserReference` service ports), `flat`, `complaint` (`community_id` scoped, `404` on foreign flat/complaint, `version` optimistic-lock check, `OPEN → IN_PROGRESS → RESOLVED → CLOSED` + `RESOLVED → IN_PROGRESS`, `Idempotency-Key`, stable `createdAt DESC, id DESC` sort), and `common` (`CorrelationIdFilter` safe regex + MDC, `GlobalExceptionHandler` logging 500s + `400`/`405`/`409`, `IdempotencyService`, `DevDataSeeder`).
- **Complaints Slice Implemented (`frontend/`):** `LoginView`, `ResidentView` (multi-flat selector, `Idempotency-Key` retry safety, separated load/submit errors, pagination, abort guard), `AdminView` (`version` sent on PATCH, status transition dropdown, `resolutionNotes` 2000-char textarea preserving notes when blank, unsaved drafts kept across filters/pages, pagination, abort guard), and `App.tsx` session verification via `GET /api/v1/auth/me`.
- **Database Schema (`V1`–`V3`):** `communities`, `users`, `flats`, `user_flats`, `complaints`, and `idempotency_keys`, with `community_id` foreign keys and `CHECK` constraints on `users.role`, `user_flats.occupancy_type`, `flats.status`, `complaints.category`, and `complaints.status`.

### Boundary Rules
- **Single ACID Database:** Only `backend/` reads or writes MySQL 8. `ml/` is **stateless** with zero direct database access.
- **Package by Feature:** Each domain inside `backend/src/main/java/com/communityhub/` owns its `controller`, `service`, `repository`, `entity`, `dto`, and domain exceptions.
- **Cross-Module Rule:** Feature A calls Feature B only through B's public `service` interface or Spring application events — **never** by injecting B's repository directly.
- **Thin Controllers & DTOs Only:** Controllers validate DTOs (`@Valid`), extract identity from JWT, delegate to services, and return response DTOs. JPA entities are never exposed over HTTP or WebSocket.
- **Externalized Config:** All secrets, DB credentials, JWT signing key, CORS origins, and `X-Internal-Token` live in `.env` (documented in `.env.example`).

### Component Diagram

```mermaid
flowchart TB
  subgraph Clients["Clients (Responsive Web: 360px to 1440px)"]
    UI_RES["Resident / Admin / Committee Web UI"]
    UI_OPS["Guard / Staff Mobile Web UI"]
  end

  subgraph Frontend["frontend/ (React + Vite + TypeScript + Tailwind)"]
    SPA["SPA Router, Auth Store, REST Client, STOMP WS Client"]
  end

  subgraph Backend["backend/ (Java 21 + Spring Boot 3 Modular Monolith)"]
    EDGE["Security Filter Chain (JWT, CORS, Rate Limit, Correlation ID, Error Advice)"]
    WS["WebSocket / STOMP Broker (JWT on CONNECT, Topic Auth Guard)"]

    subgraph CoreModules["Core Feature Modules (Phase 1 - Must)"]
      MOD_AUTH["auth (FR-00)"]
      MOD_RES["resident (FR-01)"]
      MOD_VIS["visitor (FR-02)"]
      MOD_CMP["complaint (FR-03)"]
      MOD_MNT["maintenance (FR-04)"]
      MOD_AMN["amenity (FR-05)"]
      MOD_ANN["announcement (FR-06)"]
      MOD_STF["staff (FR-07)"]
      MOD_NTF["notification (FR-11)"]
    end

    subgraph ExtModules["Extended Feature Modules (Phase 2 - Should)"]
      MOD_PRK["parking (FR-08)"]
      MOD_FIN["finance (FR-09)"]
      MOD_DOC["document (FR-10)"]
      MOD_AST["assistant / ml-client (FR-12)"]
    end

    SHARED["common (Audit, Idempotency, ErrorResponse, Pagination, StorageService)"]
  end

  subgraph ML["ml/ (Python 3.11 + FastAPI + scikit-learn)"]
    ML_API["Internal FastAPI (X-Internal-Token auth)"]
    ML_CLF["TF-IDF + LogisticRegression Pipeline (Local Artifact)"]
    ML_RAG["Future FAQ Retriever (PUBLIC_RESIDENT only - Phase 2)"]
  end

  subgraph Data["Data & Storage"]
    DB[("MySQL 8 + Flyway Migrations")]
    FS[("File Storage (Local Dev Disk / S3 Later)")]
  end

  UI_RES --> SPA
  UI_OPS --> SPA
  SPA -->|"HTTPS /api/v1/* (REST + JWT)"| EDGE
  SPA -->|"WSS /ws (STOMP + JWT)"| WS

  EDGE --> CoreModules
  EDGE --> ExtModules
  CoreModules --> SHARED
  ExtModules --> SHARED
  CoreModules --> WS
  MOD_CMP --> MOD_AST
  MOD_AST -->|"Internal HTTP + X-Internal-Token (1.5s timeout)"| ML_API
  ML_API --> ML_CLF
  ML_API -.->|"Phase 2 Should"| ML_RAG
  ML_API -->|"Fallback on timeout/error"| MOD_CMP

  SHARED --> DB
  CoreModules --> DB
  ExtModules --> DB
  MOD_DOC -.->|"Phase 2 Should"| FS
  MOD_CMP -.->|"Optional Attachments"| FS
```

### Module Responsibilities

| Module / Package | FR ID | Responsibility | Allowed Outbound Dependencies |
| --- | --- | --- | --- |
| `common` | — | `ErrorResponse` advice, `CorrelationIdFilter`, `AuditService`, `IdempotencyService`, pagination DTO, `StorageService` port, UTC clock. | None (foundation) |
| `auth` | `FR-00` | Login, JWT issue/verify, refresh token rotation & revocation, logout, password hashing, Spring Security filter chain. | `common`, `resident` (user-flat lookup port) |
| `resident` | `FR-01` | Communities, towers, flats, occupancy assignments (`user_flats`), household profile, family members. | `common` |
| `visitor` | `FR-02` | Gate visitor logging, resident approve/reject state machine, pre-approval (`Should`), pending-expiry scheduler, WS event publish. | `common`, `resident`, `notification` |
| `complaint` | `FR-03` | Ticket CRUD, state machine, admin assign/override, ML triage client trigger + rule fallback, attachments (`Should`), WS event publish. | `common`, `resident`, `staff`, `assistant`, `notification` |
| `maintenance` | `FR-04` | Monthly maintenance bills, manual/offline payment recording (`@Transactional`), receipt generation. | `common`, `resident`, `notification` |
| `amenity` | `FR-05` | Amenity rules, availability query, conflict-free booking via DB unique lock, cancellation. | `common`, `resident`, `notification` |
| `announcement` | `FR-06` | Priority/category notices with audience scope & expiry, XSS-safe storage. | `common`, `notification` |
| `staff` | `FR-07` | Staff directory (linked to `GUARD`/`STAFF` users), shift attendance (`Should`). | `common` |
| `parking` | `FR-08` | Parking slot assignment, resident vehicle registry, guard plate lookup. | `common`, `resident` |
| `finance` | `FR-09` | Non-bill income/expense ledger, voiding with audit trail, aggregate committee summary queries. | `common`, `maintenance` (read service) |
| `document` | `FR-10` | Role-scoped metadata + safe file upload/download (`PUBLIC_RESIDENT`, `COMMITTEE_ONLY`, `STAFF_ONLY`, `ADMIN_ONLY`). | `common` |
| `notification` | `FR-11` | Persistent in-app notifications per `user_id`, unread counter, mark-read, WS dispatch adapter. | `common` |
| `assistant` | `FR-12` | Thin HTTP client to `ml/` with timeout + circuit fallback + keyword rules + `ai_audit_logs`; Phase 2 FAQ endpoint. | `common`, `document` (Phase 2 only) |

---

## 2. Data Model — ER Diagram & Table Definitions

**Schema conventions:**
- All changes go strictly through versioned **Flyway** migrations (`backend/src/main/resources/db/migration/V1__...sql`).
- Every core business table includes `community_id` (single community seeded in MVP, ready for multi-community later).
- Monetary amounts use **`DECIMAL(12,2)`** — never `FLOAT`/`DOUBLE`.
- Timestamps are stored in **UTC** (`DATETIME(3)` / `TIMESTAMP`).
- Historical financial, audit, and ticket rows are **never hard-deleted** (use status/soft-deactivation).

### Entity-Relationship Diagram

```mermaid
erDiagram
  communities ||--o{ towers : contains
  communities ||--o{ users : scopes
  communities ||--o{ amenities : owns
  communities ||--o{ announcements : publishes
  communities ||--o{ parking_slots : defines
  communities ||--o{ documents : stores
  communities ||--o{ finance_ledger : tracks

  towers ||--o{ flats : contains
  flats ||--o{ user_flats : assigns
  users ||--o{ user_flats : occupies
  flats ||--o{ family_members : lists
  flats ||--o{ parking_slots : allocated
  flats ||--o{ vehicles : registers

  users ||--o{ refresh_tokens : holds
  users ||--o| staff_profiles : links
  staff_profiles ||--o{ staff_attendance : logs

  flats ||--o{ visitors : receives
  users ||--o{ visitors : logs_or_decides
  flats ||--o{ visitor_passes : issues

  flats ||--o{ complaints : raises
  users ||--o{ complaints : creates_or_assigned
  complaints ||--o{ complaint_attachments : has
  complaints ||--o{ ai_audit_logs : records

  flats ||--o{ maintenance_bills : billed
  maintenance_bills ||--o{ payments : settled_by

  amenities ||--o{ amenity_bookings : scheduled
  flats ||--o{ amenity_bookings : books

  users ||--o{ notifications : receives
  users ||--o{ audit_logs : performs

  communities {
    bigint id PK
    varchar name
    varchar timezone
    datetime created_at
  }

  towers {
    bigint id PK
    bigint community_id FK
    varchar tower_code UK
    varchar name
  }

  flats {
    bigint id PK
    bigint community_id FK
    bigint tower_id FK
    varchar flat_number
    int floor_number
    varchar status
  }

  users {
    bigint id PK
    bigint community_id FK
    varchar email UK
    varchar password_hash
    varchar full_name
    varchar phone
    varchar role
    boolean active
    datetime created_at
  }

  user_flats {
    bigint id PK
    bigint user_id FK
    bigint flat_id FK
    varchar occupancy_type
    boolean primary_flat
    boolean active
  }

  refresh_tokens {
    bigint id PK
    bigint user_id FK
    varchar token_hash UK
    datetime expires_at
    datetime revoked_at
  }

  family_members {
    bigint id PK
    bigint flat_id FK
    varchar full_name
    varchar relationship
  }

  visitors {
    bigint id PK
    bigint community_id FK
    bigint flat_id FK
    varchar visitor_name
    varchar purpose
    varchar vehicle_number
    varchar status
    bigint logged_by_guard_id FK
    bigint decided_by_user_id FK
    datetime expected_from
    datetime expected_until
    datetime checked_in_at
    datetime checked_out_at
    datetime expires_at
    int version
    datetime created_at
  }

  visitor_passes {
    bigint id PK
    bigint flat_id FK
    varchar code_hash UK
    datetime valid_from
    datetime valid_until
    datetime used_at
  }

  complaints {
    bigint id PK
    bigint community_id FK
    bigint flat_id FK
    bigint created_by_user_id FK
    bigint assigned_staff_id FK
    varchar title
    text description
    varchar location_zone
    varchar status
    varchar predicted_category
    varchar predicted_urgency
    decimal confidence_score
    varchar routing_mode
    varchar final_category
    varchar final_urgency
    text resolution_notes
    datetime sla_due_at
    datetime resolved_at
    int version
    datetime created_at
  }

  complaint_attachments {
    bigint id PK
    bigint complaint_id FK
    varchar storage_key
    varchar content_type
    bigint size_bytes
    varchar sha256
  }

  ai_audit_logs {
    bigint id PK
    bigint complaint_id FK
    varchar model_version
    varchar predicted_category
    varchar predicted_urgency
    decimal confidence_score
    varchar final_category
    varchar final_urgency
    bigint overridden_by_user_id FK
    datetime created_at
  }

  maintenance_bills {
    bigint id PK
    bigint community_id FK
    bigint flat_id FK
    char billing_month
    decimal amount_due
    decimal amount_paid
    date due_date
    varchar status
    datetime created_at
  }

  payments {
    bigint id PK
    bigint bill_id FK
    decimal amount
    varchar method
    varchar reference_no UK
    varchar receipt_no UK
    bigint recorded_by_user_id FK
    datetime paid_at
  }

  amenities {
    bigint id PK
    bigint community_id FK
    varchar name
    int capacity
    boolean requires_approval
    boolean active
  }

  amenity_bookings {
    bigint id PK
    bigint community_id FK
    bigint amenity_id FK
    bigint flat_id FK
    bigint requested_by_user_id FK
    date slot_date
    varchar slot_window
    varchar status
    datetime created_at
  }

  announcements {
    bigint id PK
    bigint community_id FK
    bigint author_user_id FK
    varchar title
    text body
    varchar category
    varchar audience
    datetime published_at
    datetime expires_at
  }

  staff_profiles {
    bigint id PK
    bigint community_id FK
    bigint user_id FK
    varchar specialty
    varchar shift_name
    boolean active
  }

  staff_attendance {
    bigint id PK
    bigint staff_profile_id FK
    datetime check_in_at
    datetime check_out_at
  }

  parking_slots {
    bigint id PK
    bigint community_id FK
    varchar slot_code
    bigint flat_id FK
    varchar status
  }

  vehicles {
    bigint id PK
    bigint community_id FK
    bigint flat_id FK
    varchar plate_number
    varchar vehicle_type
  }

  finance_ledger {
    bigint id PK
    bigint community_id FK
    varchar entry_type
    varchar category
    decimal amount
    date entry_date
    varchar vendor_name
    varchar status
    bigint recorded_by_user_id FK
  }

  documents {
    bigint id PK
    bigint community_id FK
    varchar title
    varchar category
    varchar visibility
    varchar storage_key
    varchar content_type
    varchar sha256
    bigint uploaded_by_user_id FK
    datetime created_at
  }

  notifications {
    bigint id PK
    bigint community_id FK
    bigint recipient_user_id FK
    varchar event_type
    varchar title
    varchar body
    varchar reference_type
    bigint reference_id
    datetime read_at
    datetime created_at
  }

  audit_logs {
    bigint id PK
    bigint community_id FK
    bigint actor_user_id FK
    varchar action
    varchar entity_type
    bigint entity_id
    varchar correlation_id
    json metadata_json
    datetime created_at
  }

  idempotency_keys {
    bigint id PK
    varchar idempotency_key UK
    bigint user_id FK
    varchar endpoint
    int response_status
    json response_body
    datetime expires_at
    datetime created_at
  }
```

### Critical Constraints & Indexes

| Table | Unique / Integrity Constraint | Purpose |
| --- | --- | --- |
| `towers` | `UNIQUE (community_id, tower_code)` | Prevent duplicate tower codes inside a community. |
| `flats` | `UNIQUE (community_id, tower_id, flat_number)` | Prevent duplicate flat numbers per tower. |
| `users` | `UNIQUE (email)` | One login email per account (`role` ∈ `ADMIN`, `RESIDENT`, `GUARD`, `STAFF`, `COMMITTEE`). |
| `user_flats` | `UNIQUE (user_id, flat_id)` | Clean many-to-many mapping (supports owners with multiple flats & joint residents). |
| `maintenance_bills` | `UNIQUE (flat_id, billing_month)` | Prevent duplicate monthly bills (`billing_month` format `YYYY-MM`). |
| `payments` | `UNIQUE (reference_no)`, `UNIQUE (receipt_no)` | Payment idempotency and unique receipt tracking. |
| `amenity_bookings` | `UNIQUE (amenity_id, slot_date, slot_window, active_lock)` | **DB-level double-booking prevention** (nullable `active_lock = 1` when `PENDING_APPROVAL`/`CONFIRMED`, `NULL` when `CANCELLED`/`REJECTED`, so cancelled slots can be re-booked!). |
| `parking_slots` | `UNIQUE (community_id, slot_code)` | Prevent duplicate slot labels. |
| `vehicles` | `UNIQUE (community_id, plate_number)` | Detect duplicate plate registration. |
| `visitors` | Index `(community_id, flat_id, status)`, `(status, expires_at)` + `@Version` | Fast flat lookup, pending-expiry scheduler scan, and optimistic lock against concurrent approve/reject. |
| `complaints` | Index `(community_id, flat_id, status)`, `(assigned_staff_id, status)`, `(sla_due_at)` + `@Version` | Fast resident/staff/admin filtering and optimistic locking. |
| `idempotency_keys` | `UNIQUE (idempotency_key, user_id, endpoint)` | Deduplicate retried `POST` requests (e.g., double-click complaint/visitor creation). |

---

## 3. REST API Contract & Role-Permission Matrix

### Global Conventions
- **Base URL:** `/api/v1` (public health endpoint: `GET /api/v1/health`).
- **Auth header:** `Authorization: Bearer <accessToken>` on all protected routes.
- **Idempotency header:** `Idempotency-Key: <UUID>` supported/required on `POST /complaints` and `POST /visitors` (TTL `[PROPOSED: 10 min]`).
- **Correlation header:** `X-Correlation-ID` accepted or generated per request, echoed in response headers, logs, and errors.
- **Pagination:** `?page=0&size=20&sort=createdAt,desc` (`size` capped at `100`). Returns `{ content, page, size, totalElements, totalPages }`.
- **Single Standardized Error Format (`ErrorResponse`):**

```json
{
  "timestamp": "2026-12-25T16:40:00Z",
  "status": 400,
  "error": "VALIDATION_ERROR",
  "message": "Request validation failed",
  "path": "/api/v1/complaints",
  "correlationId": "a1b2c3d4-...",
  "fieldErrors": [
    { "field": "title", "message": "must not be blank" }
  ]
}
```

### Core REST Endpoints

| Module | Method & Path | Key Request / Query | Response | Notes |
| --- | --- | --- | --- | --- |
| Health | `GET /api/v1/health` | — | `200 HealthResponse` | Public liveness check. |
| Auth (`FR-00`) | `POST /api/v1/auth/login` | `{ email, password }` | `200 TokenResponse` | Rate-limited (`[PROPOSED: 10/min]`). |
| Auth | `POST /api/v1/auth/refresh` | `{ refreshToken }` | `200 TokenResponse` | Rotates & revokes old refresh token. |
| Auth | `POST /api/v1/auth/logout` | `{ refreshToken }` | `204 No Content` | Revokes refresh token. |
| Auth | `GET /api/v1/auth/me` | — | `200 CurrentUserDto` | Role + active `flatIds`. |
| Resident (`FR-01`) | `GET/POST /api/v1/towers`, `/flats` | pagination / flat DTO | `200/201` | Unique tower/flat validation. |
| Resident | `GET/POST/PATCH /api/v1/residents` | status, tower, flat filters | `200/201` | Deactivation revokes tokens. |
| Resident | `GET/PATCH /api/v1/flats/{flatId}/profile` | non-privileged profile fields | `200 FlatProfileDto` | `RESIDENT` own flat only. |
| Resident | `GET/POST/DELETE /api/v1/flats/{flatId}/family` | family member DTO | `200/201/204` | Phase 2 (`Should`). |
| Visitor (`FR-02`) | `POST /api/v1/visitors` | `Idempotency-Key` + `{ flatId, visitorName, purpose, vehicleNumber? }` | `201 VisitorDto` | Guard logs arrival (`PENDING`). |
| Visitor | `POST /api/v1/visitors/pre-approve` | `{ visitorName, purpose, expectedFrom, expectedUntil }` | `201 VisitorDto` | `RESIDENT` own flat (`Should`). |
| Visitor | `GET /api/v1/visitors` | status, flatId, date filters | `200 Page<VisitorDto>` | Role-scoped projection (guard = gate fields only). |
| Visitor | `PATCH /api/v1/visitors/{id}/decision` | `{ decision: "APPROVE" \| "REJECT" }` | `200 VisitorDto` | `RESIDENT` own flat only; `@Version` lock. |
| Visitor | `PATCH /api/v1/visitors/{id}/check-in` | — | `200 VisitorDto` | Only from `APPROVED`. |
| Visitor | `PATCH /api/v1/visitors/{id}/check-out` | — | `200 VisitorDto` | Only from `CHECKED_IN`. |
| Complaint (`FR-03`) | `POST /api/v1/complaints` | `Idempotency-Key` + `{ title, description?, locationZone }` | `201 ComplaintDto` | `flatId` & `userId` derived from JWT only. |
| Complaint | `GET /api/v1/complaints` | status, category, urgency, flatId | `200 Page<ComplaintDto>` | Scoped by role & ownership. |
| Complaint | `GET /api/v1/complaints/{id}` | — | `200 ComplaintDto` | `RESIDENT` gets `404` for another flat's complaint or nonexistent ID. |
| Complaint | `PATCH /api/v1/complaints/{id}` | `{ category, status, resolutionNotes?, version }` | `200 ComplaintDto` | `ADMIN` only; checks `version` (`409`), transitions (`409`), preserves notes on `null`, blocks reset to `UNCATEGORISED` (`400`). |
| Complaint | `PATCH /api/v1/complaints/{id}/triage` | `{ finalCategory, finalUrgency, assignedStaffId? }` | `200 ComplaintDto` | Logs ML override to `ai_audit_logs`. |
| Complaint | `PATCH /api/v1/complaints/{id}/status` | `{ status, resolutionNotes? }` | `200 ComplaintDto` | State-machine validated. |
| Complaint | `POST /api/v1/complaints/{id}/attachments` | `multipart/form-data` | `201 AttachmentDto` | Phase 2 (`Should`); MIME/size checked. |
| Maintenance (`FR-04`) | `POST /api/v1/bills/generate` | `{ billingMonth, amountDue, dueDate, towerId? }` | `201 BatchBillResultDto` | Idempotent per `(flat_id, billing_month)`. |
| Maintenance | `GET /api/v1/bills` | billingMonth, status, flatId | `200 Page<BillDto>` | `RESIDENT` own flat only. |
| Maintenance | `POST /api/v1/bills/{billId}/payments` | `{ amount, method, referenceNo, paidAt }` | `201 PaymentReceiptDto` | Atomic tx; `409` on duplicate `referenceNo`. |
| Maintenance | `GET /api/v1/bills/{billId}/receipt` | — | `200 PaymentReceiptDto` | Ownership checked. |
| Amenity (`FR-05`) | `GET/POST/PATCH /api/v1/amenities` | amenity config DTO | `200/201` | Read all auth; write `ADMIN`. |
| Amenity | `GET /api/v1/amenities/{id}/availability` | `?date=YYYY-MM-DD` | `200 SlotAvailabilityDto` | Shows free/booked windows. |
| Amenity | `POST /api/v1/amenities/{id}/bookings` | `{ slotDate, slotWindow }` | `201 BookingDto` | `409` on DB unique slot conflict. |
| Amenity | `GET /api/v1/bookings`, `PATCH /api/v1/bookings/{id}/cancel` | — | `200` | `RESIDENT` own flat only. |
| Announcement (`FR-06`) | `GET /api/v1/announcements` | category, includeExpired | `200 Page<AnnouncementDto>` | Audience-filtered server-side. |
| Announcement | `POST/PATCH/DELETE /api/v1/announcements/{id?}` | announcement DTO | `201/200/204` | XSS-safe; `ADMIN` / `COMMITTEE`. |
| Staff (`FR-07`) | `GET/POST/PATCH /api/v1/staff` | specialty, active filters | `200/201` | No staff phone exposed to `RESIDENT`. |
| Staff | `POST /api/v1/staff/attendance/check-in` & `/check-out` | — | `200/201` | Phase 2 (`Should`). |
| Parking (`FR-08`) | `GET/POST/PATCH /api/v1/parking/slots` | status, flatId | `200/201` | Phase 2 (`Should`). |
| Parking | `GET/POST/DELETE /api/v1/vehicles`, `GET /api/v1/vehicles/lookup?plate=` | plate query | `200/201/204` | Guard lookup = flat + auth status only. |
| Finance (`FR-09`) | `GET/POST/PATCH /api/v1/finance/ledger` | entryType, category, range | `200/201` | Phase 2 (`Should`); void, don't delete. |
| Finance | `GET /api/v1/finance/summary` | `?from=&to=` | `200 FinanceSummaryDto` | Aggregate totals, no PII dump. |
| Document (`FR-10`) | `GET/POST /api/v1/documents`, `GET /api/v1/documents/{id}/download` | category, visibility | `200/201` | Phase 2 (`Should`); visibility enforced. |
| Notification (`FR-11`) | `GET /api/v1/notifications`, `PATCH /api/v1/notifications/{id}/read` | `?unreadOnly=true` | `200` | Recipient user only. |
| Assistant (`FR-12`) | *(Internal)* `POST ml:/api/v1/ml/triage` | `{ title, description, locationZone }` + `X-Internal-Token` | `200 TriagePrediction` | Allow-listed fields only; `1.5s` timeout. |
| Assistant | *(Internal)* `GET ml:/health` | — | `200 { status, service, modelVersion }` | Container liveness check. |
| Assistant | `POST /api/v1/assistant/faq` | `{ query }` | `200 FaqAnswerDto` | Phase 2 (`Should`); `PUBLIC_RESIDENT` only. |

### Role-Permission Matrix

Legend: **All** = community-wide | **Own Flat** = caller's assigned `flat_id` only | **Assigned** = assigned to caller | **Gate View** = minimal fields only | **Read** = read-only | **Summary** = aggregates only | **—** = `403 Forbidden`

| Resource / Action | `ADMIN` | `RESIDENT` | `GUARD` | `STAFF` | `COMMITTEE` |
| --- | :---: | :---: | :---: | :---: | :---: |
| Auth (`login`/`refresh`/`logout`/`me`) | All | All | All | All | All |
| Towers, Flats, Residents (write/deactivate) | All | — | — | — | — |
| Flat Profile (read/update contact) | All | Own Flat | — | — | — |
| Visitor Log Entry (create/check-in/out) | All | — | Gate View | — | — |
| Visitor Pre-Approval (`Should`) | All | Own Flat | — | — | — |
| Visitor Read List | All | Own Flat | Gate View | — | — |
| Visitor Approve / Reject | Override* | Own Flat | — | — | — |
| Complaint Create | — (or proxy*) | Own Flat | — | — | — |
| Complaint Read | All | Own Flat | — | Assigned | Summary |
| Complaint Triage / Assign / ML Override | All | — | — | — | — |
| Complaint Status Update & Notes | All | Reopen Own | — | Assigned | — |
| Maintenance Bills & Payments (create/record) | All | — | — | — | — |
| Maintenance Bills & Receipts (read) | All | Own Flat | — | — | Summary |
| Amenities Config (write) | All | — | — | — | — |
| Amenities Read & Availability | All | All | — | — | All |
| Amenity Booking (create/cancel) | All | Own Flat | — | — | — |
| Announcements (create/edit/archive) | All | — | — | — | All |
| Announcements (read active) | All | Audience | Audience | Audience | Audience |
| Staff Directory (write) | All | — | — | — | — |
| Staff Directory (read) | All | — | — | Self | Summary |
| Parking Slots (assign) | All | — | — | — | — |
| Vehicles (register/delete) | All | Own Flat | — | — | — |
| Vehicle Plate Lookup | All | Own Flat | Gate View | — | — |
| Finance Ledger (write/void) | All | — | — | — | — |
| Finance Summary Reports | All | — | — | — | Summary |
| Documents (upload/manage) | All | — | — | — | — |
| Documents (list/download) | All | `PUBLIC_RESIDENT` | `STAFF_ONLY`+Public | `STAFF_ONLY`+Public | `COMMITTEE_ONLY`+Public |
| Notifications (read/mark-read) | Own User | Own User | Own User | Own User | Own User |
| RAG FAQ Assistant (`Should`) | All | Public Docs | Public Docs | Public Docs | Public Docs |

*\*Admin proxy actions (e.g., logging a complaint or overriding a visitor) must write an explicit `audit_logs` entry with reason.*

---

## 4. WebSocket Events (Visitor Approval & Complaint Updates)

**Proposed Transport:** **STOMP over WebSocket** at `/ws` (native WebSocket endpoint, optional SockJS fallback if needed).

### Security & Reliability Rules
1. **JWT on `CONNECT`:** Client passes `Authorization: Bearer <accessToken>` in STOMP `CONNECT` headers. Unauthenticated connections are rejected immediately.
2. **Server-Side Subscription Guard (`ChannelInterceptor`):** On every `SUBSCRIBE`, verify the user's role and ownership for the target destination (a `RESIDENT` subscribing to another flat's `/topic/flats/{otherFlatId}/visitors` is rejected).
3. **REST Remains Source of Truth:** WebSocket is a real-time push accelerator. On reconnect or page focus, clients re-fetch latest state via REST and deduplicate events using `eventId`.
4. **No Sensitive Leakage:** Gate topics carry only visitor name, flat number, purpose, and status — never resident bills, phone numbers, or complaint descriptions.

### Standard Event Envelope

```json
{
  "eventId": "evt-9f3c...",
  "eventType": "visitor.requested",
  "version": 1,
  "occurredAt": "2026-12-25T16:45:12Z",
  "correlationId": "a1b2c3d4-...",
  "payload": {}
}
```

### Destination & Event Catalog

| Event Type | Trigger | Authorized Destinations | Key Payload Fields |
| --- | --- | --- | --- |
| `visitor.requested` | `GUARD` logs new `PENDING` arrival | `/topic/flats/{flatId}/visitors`, `/topic/gates/{communityId}/visitors`, `/user/queue/notifications` | `visitorId`, `flatNumber`, `visitorName`, `purpose`, `status: PENDING`, `expiresAt` |
| `visitor.approved` | `RESIDENT` approves request | `/topic/flats/{flatId}/visitors`, `/topic/gates/{communityId}/visitors` | `visitorId`, `status: APPROVED`, `decidedAt` |
| `visitor.rejected` | `RESIDENT` rejects request | `/topic/flats/{flatId}/visitors`, `/topic/gates/{communityId}/visitors` | `visitorId`, `status: REJECTED`, `decidedAt` |
| `visitor.timeout` | Scheduler expires unanswered request | `/topic/flats/{flatId}/visitors`, `/topic/gates/{communityId}/visitors` | `visitorId`, `status: EXPIRED_NO_REPLY`, `expiredAt` |
| `visitor.checked_in` | `GUARD` marks approved visitor inside | `/topic/flats/{flatId}/visitors`, `/topic/gates/{communityId}/visitors` | `visitorId`, `status: CHECKED_IN`, `checkedInAt` |
| `visitor.checked_out` | `GUARD` marks visitor exited | `/topic/flats/{flatId}/visitors`, `/topic/gates/{communityId}/visitors` | `visitorId`, `status: CHECKED_OUT`, `checkedOutAt` |
| `complaint.created` | `RESIDENT` submits new ticket | `/topic/admin/{communityId}/complaints` | `complaintId`, `flatNumber`, `title`, `status: OPEN`, `routingMode` |
| `complaint.triaged` | ML suggestion or fallback recorded | `/topic/complaints/{complaintId}`, `/topic/admin/{communityId}/complaints` | `complaintId`, `predictedCategory`, `predictedUrgency`, `confidence`, `routingMode` |
| `complaint.assigned` | `ADMIN` assigns `STAFF` | `/topic/complaints/{complaintId}`, `/topic/admin/{communityId}/complaints`, `/user/queue/notifications` | `complaintId`, `assignedStaffId`, `assignedStaffName`, `slaDueAt`, `status: ASSIGNED` |
| `complaint.status_changed` | `STAFF`/`ADMIN` updates status | `/topic/complaints/{complaintId}`, `/topic/admin/{communityId}/complaints`, `/user/queue/notifications` | `complaintId`, `oldStatus`, `newStatus`, `updatedAt` |
| `complaint.overridden` | `ADMIN` overrides ML suggestion | `/topic/admin/{communityId}/complaints` | `complaintId`, `finalCategory`, `finalUrgency`, `overriddenBy` |

> **Client access rules for `/topic/complaints/{complaintId}`:** allowed only for the ticket's owner `RESIDENT`, assigned `STAFF`, or `ADMIN`.

---

## 5. Sequence Diagrams (Including Failure Paths)

### 5.1 Complaint Submission & ML Classification (`FR-03` + `FR-12`)

Covers happy path, **ML service down/timeout**, and **duplicate request** (double-click / retry).

```mermaid
sequenceDiagram
  autonumber
  participant R as Resident UI
  participant B as Spring Boot (complaint + assistant)
  participant DB as MySQL 8
  participant ML as Python FastAPI (ml/)
  participant WS as STOMP Broker

  R->>B: POST /api/v1/complaints (JWT, Idempotency-Key, title, description, locationZone)
  B->>B: Verify JWT (derive userId & flatId) + @Valid DTO

  B->>DB: Check idempotency_keys (key, userId, endpoint)
  alt Duplicate request (key already completed)
    DB-->>B: Existing response snapshot
    B-->>R: Return cached 201 ComplaintDto (no duplicate row)
  else New request
    B->>DB: TX: insert idempotency_key (in-progress) + insert complaints (status=OPEN)
    DB-->>B: Saved complaintId

    B->>ML: POST /api/v1/ml/triage (X-Internal-Token, allow-listed text only, 1.5s timeout)
    alt ML healthy and returns within 1.5s
      ML-->>B: 200 (category, urgency, confidence, modelVersion)
      alt confidence >= proposed threshold
        B->>B: Set routingMode = AI_AUTO (suggestion pre-filled)
      else low confidence
        B->>B: Set routingMode = LOW_CONF_REVIEW (flag Admin queue)
      end
    else ML down, HTTP 5xx, or timeout > 1.5s
      ML--xB: Timeout / Connection refused
      B->>B: Circuit fallback -> keyword/default rules (routingMode = RULE_FALLBACK)
    end

    B->>DB: TX: update complaint suggestion + insert ai_audit_logs + finalize idempotency_key
    DB-->>B: Committed
    B->>WS: Publish complaint.created + complaint.triaged to admin topic
    B-->>R: 201 Created (ComplaintDto with routingMode)
  end
```

### 5.2 Visitor Registration & Resident Approval (`FR-02`)

Covers happy path, **no resident reply (timeout)**, and **duplicate / concurrent requests**.

```mermaid
sequenceDiagram
  autonumber
  participant G as Guard Mobile UI
  participant B as Spring Boot (visitor)
  participant DB as MySQL 8
  participant WS as STOMP Broker
  participant R as Resident UI
  participant J as Expiry Scheduler

  G->>B: POST /api/v1/visitors (JWT GUARD, Idempotency-Key, flatId, visitorName, purpose)
  B->>B: Verify GUARD role + validate flatId in community

  B->>DB: Check idempotency_keys
  alt Duplicate guard submit (retry / double-tap)
    DB-->>B: Existing visitor entry
    B-->>G: Return cached 201 VisitorDto (no duplicate log)
  else New visitor arrival
    B->>DB: Insert visitors (status=PENDING, expires_at = now + 10m proposed) + notification
    DB-->>B: visitorId
    B->>WS: Publish visitor.requested to /topic/flats/{flatId}/visitors & gate topic
    B-->>G: 201 Created (PENDING)
    WS-->>R: Live approval prompt

    alt Resident approves in time
      R->>B: PATCH /api/v1/visitors/{id}/decision (JWT RESIDENT, APPROVE)
      B->>B: Verify RESIDENT owns flatId
      B->>DB: Update status PENDING -> APPROVED (WHERE version = v)
      alt Already decided / concurrent click
        DB-->>B: 0 rows updated (optimistic lock conflict)
        B-->>R: 409 Conflict (already processed)
      else First valid decision
        DB-->>B: Updated (APPROVED)
        B->>WS: Publish visitor.approved to flat & gate topics
        B-->>R: 200 OK (APPROVED)
        WS-->>G: Show Approved badge
        G->>B: PATCH /api/v1/visitors/{id}/check-in
        B->>DB: Update APPROVED -> CHECKED_IN (checked_in_at = UTC now)
        B->>WS: Publish visitor.checked_in
        B-->>G: 200 OK (CHECKED_IN)
      end
    else No resident reply before expires_at
      J->>DB: Find PENDING rows where expires_at <= UTC now
      J->>DB: Update status PENDING -> EXPIRED_NO_REPLY (WHERE version = v)
      J->>WS: Publish visitor.timeout to flat & gate topics
      WS-->>G: Alert: No reply (follow manual intercom/SOP; never auto-approve)
      WS-->>R: Notice: Request expired
    end
  end
```

---

## 6. Architecture & Technology Trade-Off Comparisons

*(Qualitative comparisons grounded in team constraints and `AGENTS.md` — no fabricated numeric scores.)*

### 6.1 Backend Topology: Modular Monolith + ML Sidecar vs Microservices vs Pure Java Monolith

| Criterion | **Modular Monolith + FastAPI Sidecar (`Selected`)** | Event-Driven Microservices (Kafka + K8s) | Pure Java Monolith + External LLM |
| --- | --- | --- | --- |
| **Team Velocity (4 students, 12 weeks)** | **High** — one Spring Boot build, one DB, clean parallel work for `ml/`. | **Low** — heavy DevOps/YAML/networking overhead. | **Highest initially**, slower for ML experimentation. |
| **ACID Integrity (bills, bookings)** | **Strong** — single MySQL 8 `@Transactional` & unique locks. | **Complex** — requires sagas & eventual consistency. | **Strong** — single MySQL 8. |
| **ML Ecosystem Fit** | **Strong** — native Python `scikit-learn` & reproducible pipelines. | **Strong**, but needs distributed registries/brokers. | **Weak** — Java lacks native NLP/scikit-learn tooling. |
| **Fault Isolation** | **Good** — `ml/` timeout/fallback keeps core app running. | **Very High**, but extra network/broker failure modes. | **Risky** — slow external APIs block worker threads unless async-tuned. |
| **Hosting Cost & Simplicity** | **Low** — single host / Docker Compose (`frontend`, `backend`, `ml`, `mysql`). | **High** — Kafka + K8s + multiple JVMs need much more RAM. | **Low**, plus variable external API fees. |

### 6.2 Complaint Classifier: Local `scikit-learn` vs External LLM API vs Fine-Tuned Transformer

| Criterion | **Local `scikit-learn` (`Selected MVP`)** | External LLM API (Zero/Few-Shot) | Fine-Tuned Transformer (e.g., DistilBERT) |
| --- | --- | --- | --- |
| **Privacy / PII Risk** | **Lowest** — resident text never leaves our server. | **High** — requires opt-in consent, strict scrubbing, & DPA review. | **Lowest** (if self-hosted). |
| **Latency & Availability** | **Fast & offline-capable** (CPU-only, no quota/outage dependency). | Higher latency, network & rate-limit dependent. | Moderate latency; heavier memory/CPU footprint. |
| **Cost** | **Zero** per-prediction API cost. | Ongoing token costs per complaint. | Compute cost for training & hosting larger container. |
| **Reproducibility** | **High** — deterministic seed, tiny model artifact, fast retrain. | **Low** — provider model drift & non-determinism. | **Moderate** — requires GPU/longer runs & careful versioning. |
| **Code-Mixed / Ambiguous Text** | Limited on unseen slang/paraphrases (mitigated with n-grams + human review). | **Strongest** semantic understanding out of the box. | **Strong** *if* sufficient labeled domain data exists. |
| **Upgrade Path** | Baseline first; only replace/hybridize later **if measured data proves gain**. | Consider later as opt-in for rare/ambiguous tickets. | Consider in Week 7+ only if dataset size justifies it. |

### 6.3 Real-Time Updates: STOMP WebSocket vs SSE vs HTTP Polling

| Criterion | **STOMP over WebSocket (`Proposed`)** | Server-Sent Events (SSE) | Short HTTP Polling |
| --- | --- | --- | --- |
| **Bidirectional / Multi-Topic** | Built-in topic routing (`/flat`, `/gate`, `/complaint`). | Server → client only; separate REST for commands (which we already use). | Extra repeated requests & lag. |
| **Complexity** | Medium (Spring STOMP + topic auth interceptor). | **Low** (plain HTTP, auto-reconnect). | **Lowest** (no socket state). |
| **Proxy / Firewall Support** | Needs WS upgrade config in reverse proxy. | Standard HTTP streaming. | Works everywhere. |

### 6.4 Future Policy FAQ Index (`Should`): MySQL `FULLTEXT`/BM25 vs Local FAISS vs ChromaDB

| Option | Pros | Cons | Decision |
| --- | --- | --- | --- |
| **MySQL `FULLTEXT` / BM25** | Zero extra infra; native `visibility = 'PUBLIC_RESIDENT'` SQL filter. | Keyword-only (misses synonyms). | Simplest first step for `Should` FAQ. |
| **Local FAISS on Disk** | Lightweight semantic retrieval; no extra server container. | Needs manual metadata filtering & index rebuild on doc upload. | Good semantic upgrade (matches `week4.md`). |
| **ChromaDB** | Built-in metadata filtering & persistence. | Extra server/dependency; not in MVP stack. | Defer unless measured FAQ recall demands it. |

---

## 7. Build Now vs Build Later (Phased Rollout)

| Phase | Scope Included | Deferred / Not Built in This Phase |
| --- | --- | --- |
| **Phase 1 — Build Now (MVP `Must`)** | • Scaffold: `frontend/`, `backend/`, `ml/`, MySQL 8 + Flyway, `.gitignore`, `.env.example`, `docker-compose.yml`, CI workflow.<br>• `FR-00` Auth (JWT + refresh/logout + RBAC + ownership + `ErrorResponse` + `audit_logs` + `idempotency_keys`).<br>• `FR-01` Towers, flats, residents, own-flat profile.<br>• `FR-02` Visitor log, resident approve/reject, expiry scheduler.<br>• `FR-03` Complaints, admin triage/override, staff assigned updates.<br>• `FR-04` Monthly bills, offline payment recording, receipts.<br>• `FR-05` Amenities & conflict-free booking (DB unique lock).<br>• `FR-06` Announcements.<br>• `FR-07` Staff directory.<br>• `FR-11` In-app notifications.<br>• `FR-12` Local `scikit-learn` classifier in `ml/` + fallback + `ai_audit_logs`.<br>• WebSocket events for **visitor approval** and **complaint updates** (with REST fallback). | No real payment gateway, no QR/OTP visitor passes, no external LLM calls, no DistilBERT, no Redis, no Kafka/K8s. |
| **Phase 2 — Build After Must Passes (`Should`)** | • `FR-01` Family members.<br>• `FR-02` Resident visitor pre-approval.<br>• `FR-03` Complaint photo attachments (`StorageService`).<br>• `FR-07` Staff attendance check-in/out.<br>• `FR-08` Parking slots, vehicles, guard plate lookup.<br>• `FR-09` Finance ledger & committee summary reports.<br>• `FR-10` Role-scoped document management.<br>• `FR-12` Grounded policy FAQ (`PUBLIC_RESIDENT` docs only). | External LLM only if approved with consent + tested PII redaction. |
| **Phase 3 — Build Later (`Later` / Out of Scope)** | • QR/OTP visitor passes (`visitor_passes`).<br>• Online payment gateway & webhook reconciliation.<br>• Email / SMS / push notifications.<br>• LLM drafting, complaint summaries, recurring issue detection.<br>• Bulk CSV import, shift rostering, vendor invoice workflows.<br>• Cloud S3 storage, native mobile apps, Telugu UI localization, multi-society SaaS billing, smart gates / IoT. | Re-evaluated post-capstone. |

---

## 8. Open Questions Before Finalising

Please confirm these choices before I lock this architecture and start writing any code:

1. **Real-time protocol:** Keep **STOMP over WebSocket** (as requested for visitor & complaint events), or would you prefer **SSE** (simpler, server-to-client only since mutations already use REST)?
2. **Complaint category & urgency enums:** Confirm whether the 6th class is **`LIFT_ELEVATOR`** or **`BILLING_ADMIN`** (or 7 classes), and whether urgency stays **`LOW / MEDIUM / HIGH`** (no `CRITICAL`).
3. **Visitor no-reply timeout:** Is **`10 minutes`** a good proposed TTL for `PENDING` → `EXPIRED_NO_REPLY`, and should the `GUARD` then escalate manually via intercom (never auto-approve)?
4. **Resident multi-flat JWT model:** Should a `RESIDENT` belong to **one active flat** in MVP, or support **multiple flats** via `flatIds` in JWT / active-flat switcher (already supported in `user_flats`)?
5. **File storage (`Should`):** OK to store complaint attachments and community docs on **local disk** behind `StorageService` (outside web root, gitignored) during development, keeping cloud object storage for `Later`?
6. **Admin complaint creation / visitor override:** Should `ADMIN` be allowed to file a complaint on behalf of a flat or override a visitor decision (with mandatory audit reason), or stay strictly `RESIDENT`-only for those actions?
7. **Git & next step:** Once approved, should I commit `AGENTS.md`, `docs/audit.md`, `docs/requirements.md`, and `docs/architecture.md` before starting `week1/scaffold`?
