# CommunityHub — Requirements & Success Metrics

**Status:** Active Specification (aligned with `AGENTS.md`, `README.md`, `docs/audit.md`, and current implementation).  
**Implemented so far:** Repository scaffold (`frontend/`, `backend/`, `ml/`, CI with MySQL 8 integration tests + Gitleaks secret scan) and the **Auth + Multi-Tenant Complaints vertical slice** (Flyway `V1`–`V3`, JWT auth, `community_id` scoping, optimistic locking, status state machine, `Idempotency-Key`, pagination). **Every unmeasured numeric target, threshold, and SLA in this document remains marked `[PROPOSED]`.**

---

## 1. Purpose, Scope & Canonical Conventions

CommunityHub is a centralized web platform for apartment communities and residential societies to manage residents, visitors, complaints, maintenance billing, amenities, staff, parking, finances, documents, announcements, notifications, and ML/AI-assisted workflows.

### Canonical Baseline (from `AGENTS.md` & `docs/audit.md`)
- **Roles (exact enums):** `ADMIN`, `RESIDENT`, `GUARD`, `STAFF`, `COMMITTEE` (`ADMIN` and `COMMITTEE` are distinct roles).
- **Architecture:** React + Vite + TypeScript + Tailwind (`frontend/`) → Java 21 + Spring Boot modular monolith, package by feature (`backend/`) → MySQL 8 with Flyway; optional Python FastAPI + scikit-learn sidecar (`ml/`).
- **Auth & API rules:** JWT-derived user identity (never trust client-supplied `residentName`, `flatNumber`, or `role`), role **and** flat-ownership checks on every endpoint, DTOs only (never entities), Jakarta input validation, and one standardized error response format.
- **Implemented Complaint Categories (`ComplaintCategory`):** `{ UNCATEGORISED, PLUMBING, ELECTRICAL, LIFT_ELEVATOR, HOUSEKEEPING, PARKING_SECURITY, AMENITIES, BILLING_ADMIN }` (`UNCATEGORISED` is assigned on creation; admins cannot reset a categorised complaint back to `UNCATEGORISED`).
- **Implemented Complaint Statuses (`ComplaintStatus`):** `{ OPEN, IN_PROGRESS, RESOLVED, CLOSED }` with transitions `OPEN → IN_PROGRESS → RESOLVED → CLOSED` and `RESOLVED → IN_PROGRESS` (same-status updates allowed for category/notes edits).
- **Proposed Urgency Tiers (reconciling `week3.md` vs `week5.md` vs `week7.md`):** `{ LOW, MEDIUM, HIGH }` (`LOW` = 72h target, `MEDIUM` = 24h target, `HIGH` = 4h target — all **`[PROPOSED]`**). `CRITICAL` is deferred unless safety triage needs a 4th tier.
- **MVP AI Scope:** Local `scikit-learn` complaint category & urgency prediction (`ml/`) with human-in-the-loop override and deterministic fallback. External LLM calls and RAG FAQ are gated behind privacy/consent and cost rules (see §4.2 and §6).

### Priority Legend (MoSCoW)
- **Must:** Core MVP required for the 12-week working release.
- **Should:** High-value release candidate if Must scope is complete and tested.
- **Later:** Phase 2 / post-capstone extension; designed for extensibility, not built in MVP.

---

## 2. Target Users & Problems (All 5 Roles)

| Role Enum | Who They Are | Current Pain Points / Problems | Core Needs in CommunityHub |
| --- | --- | --- | --- |
| **`ADMIN`** | Apartment manager / society estate office administrator. | Resident, staff, parking, and payment records are fragmented across spreadsheets, paper registers, and WhatsApp; complaints slip through without SLA tracking; manual announcements get missed; hard to audit who updated what. | Single source of truth for flats, users, roles, bills, complaints, staff assignments, bookings, announcements, and audit logs; ML suggestions that reduce manual triage without losing override control. |
| **`RESIDENT`** | Flat owners and tenants living in the community. | Unclear complaint status after messaging a group; slow/missed visitor entry calls; confusion over pending maintenance dues or receipts; double-booked clubhouse/gym slots; burying of important society notices in chat noise. | Private view of **only their own flat's** bills, visitors, complaints, and bookings; quick complaint submission and live status updates; easy visitor pre-approval/response; conflict-free amenity booking; clear notices and policy docs. |
| **`GUARD`** | Security personnel at entry gates / lobby desk. | Paper visitor registers are slow, illegible, and hard to search; difficult to confirm whether a resident approved a delivery or guest; no clean handoff across shifts for inside-premises visitors or incidents. | Fast, mobile/tablet-friendly visitor check-in and check-out logging; clear approval status visibility (`PENDING` / `APPROVED` / `REJECTED`); minimal exposure of resident data (no bills, no private complaints). |
| **`STAFF`** | Maintenance technicians (plumbers, electricians, housekeeping, lift/facility staff). | Verbal or ad-hoc task assignments with unclear priority; no structured queue or history of past fixes; hard to communicate progress or completion back to admins and residents. | Clear list of **assigned tasks only**, ordered by urgency/SLA; simple status updates (`ASSIGNED` → `IN_PROGRESS` → `RESOLVED`) with work notes; works reliably on a phone screen with basic connectivity. |
| **`COMMITTEE`** | Elected association / RWA committee members overseeing governance and finances. | Lack of transparent summaries of maintenance collections, pending dues, expenses, and recurring maintenance bottlenecks; relying on admins to manually compile reports before meetings. | Read-only governance access to approved financial summaries, collection/expense reports, announcements, and aggregate operational dashboards — **without** unrestricted admin mutation rights or arbitrary resident PII dumps. |

---

## 3. Functional Requirements & User Stories (All 12 README Features)

> **Cross-cutting prerequisite (`FR-00`, Must):** Authentication, JWT session handling, RBAC + ownership enforcement, and audit logging apply across **all 12 features** below.
> - **US-00.1 (`Must`):** *As any registered user*, I want to sign in with my credentials so that I receive a role-scoped session (`ADMIN`, `RESIDENT`, `GUARD`, `STAFF`, `COMMITTEE`).
>   - **AC:** Invalid credentials return a standardized `401` error without revealing whether email or password failed; valid login issues a signed JWT (password hashed with BCrypt/Argon2); expired/tampered tokens return `401`.
>   - **AC:** Every protected endpoint enforces **both** role permission and row-level ownership (e.g., `RESIDENT` can access only records bound to their assigned `flat_id` within their `community_id`).
>   - **AC:** Account logout / refresh-token revocation invalidates future refreshes; deactivated/moved-out users lose access immediately on next refresh/check.
>   - **AC:** Standard error format is returned on all `4xx`/`5xx` responses (`timestamp`, `status`, `error`, `message`, `path`, `correlationId`, optional `fieldErrors`).

| README # | Feature | Canonical ID | Priority Summary |
| ---: | --- | --- | --- |
| 1 | Resident Management | `FR-01` | Must |
| 2 | Visitor Management | `FR-02` | Must (QR/OTP: Later) |
| 3 | Complaint Management | `FR-03` | Must |
| 4 | Maintenance Management (Bills & Receipts) | `FR-04` | Must (Online Gateway: Later) |
| 5 | Amenity Booking | `FR-05` | Must |
| 6 | Announcements | `FR-06` | Must |
| 7 | Staff Management | `FR-07` | Must (Attendance: Should) |
| 8 | Parking Management | `FR-08` | Should (Visitor/Requests: Later) |
| 9 | Finance Management | `FR-09` | Should (Vendor Payables: Later) |
| 10 | Document Management | `FR-10` | Should |
| 11 | Notifications | `FR-11` | Must (In-app) / Later (Push/SMS) |
| 12 | AI-Powered Community Assistant | `FR-12` | Must (Classifier) / Should (RAG FAQ) / Later (Drafting, Summaries, Trends) |

> *Note on legacy IDs:* `docs/plan/week2.md` had unaligned `FR-01`–`FR-12` numbering that drifted in Weeks 4–9 (flagged as `C-21` in `docs/audit.md`). This table establishes the **canonical `FR-01`–`FR-12` mapping aligned 1:1 with the 12 README features**.

---

### Feature 1 — Resident Management (`FR-01`)
*Manage communities, towers, flats, owners, tenants, and household members.*

- **US-01.1 (`Must`) — Manage Towers, Flats & Resident Accounts:** *As an `ADMIN`*, I want to create, view, update, and deactivate tower, flat, and resident records (owner/tenant mapping) so that community occupancy data stays accurate.
  - **AC:** Admin can create a flat with unique `(community_id, tower_code, flat_number)` and assign one or more users with occupancy type (`OWNER` / `TENANT`).
  - **AC:** Duplicate flat numbers in the same tower return `409 Conflict` using the standard error format.
  - **AC:** Deactivating a resident revokes their active login access without deleting historical bills, complaints, or audit records.
  - **AC:** Non-`ADMIN` users calling mutation endpoints receive `403 Forbidden`.
- **US-01.2 (`Must`) — View Own Household Profile:** *As a `RESIDENT`*, I want to view my assigned flat details and update non-privileged contact fields so that my household record stays current.
  - **AC:** `RESIDENT` sees only their own flat's record; requesting another `flat_id` returns `403` (or `404` per IDOR policy).
  - **AC:** `RESIDENT` cannot change `role`, `flat_id`, `community_id`, or `occupancy_type`.
- **US-01.3 (`Should`) — Manage Family Members:** *As a `RESIDENT`*, I want to maintain family member entries linked to my flat so that the community directory reflects current occupants.
  - **AC:** Added/edited family members are scoped strictly to the caller's `flat_id` and validated for required name and relationship fields.
- **US-01.4 (`Later`) — Bulk CSV Resident Import:** *As an `ADMIN`*, I want to import resident records via CSV with validation preview so onboarding large societies is faster.
  - **AC:** Invalid rows are reported per line before commit; no partial corrupt state is persisted.

---

### Feature 2 — Visitor Management (`FR-02`)
*Register visitors, deliveries, and vehicles; allow residents to approve or reject requests.*

- **US-02.1 (`Must`) — Guard Logs Visitor Entry & Exit:** *As a `GUARD`*, I want to register an arriving visitor or delivery person (name, purpose, destination flat, optional vehicle number) and record exit time so gate logs are digital and searchable.
  - **AC:** `GUARD` can create a visitor entry linked to a valid `flat_id` with initial status `PENDING` (or `APPROVED` if pre-approved).
  - **AC:** Check-in and check-out timestamps are recorded in UTC by the server; exiting an already-checked-out visitor returns `409 Conflict`.
  - **AC:** `GUARD` sees only gate-relevant fields (flat number, visitor status, approval decision) — never resident bills or complaints.
- **US-02.2 (`Must`) — Resident Approves or Rejects Visitor:** *As a `RESIDENT`*, I want to view visitor requests for my flat and approve or reject them so only authorized visitors enter.
  - **AC:** `RESIDENT` sees **only** visitor entries targeting their own `flat_id`; attempts to act on another flat's visitor return `403`.
  - **AC:** Status transitions follow a strict state machine (`PENDING` → `APPROVED` / `REJECTED` → `CHECKED_IN` → `CHECKED_OUT`); invalid transitions return `409`.
  - **AC:** Decision timestamp and acting `user_id` are audited.
- **US-02.3 (`Should`) — Resident Pre-Approves Expected Visitor:** *As a `RESIDENT`*, I want to pre-register an expected guest with a time window so gate check-in is faster.
  - **AC:** Pre-approval requires guest name, expected start/end time (with end > start), and optional purpose; `GUARD` can match and check in within the valid window.
- **US-02.4 (`Later`) — QR-Code / OTP Visitor Passes:** *As a `RESIDENT`*, I want to share a time-bound 6-digit OTP or QR code with a guest so the guard can verify entry with one scan.
  - **AC:** Pass expires after its configured window, cannot be replayed after check-in, and is stored hashed/scoped to one `flat_id`. *(Moved to `Later` per `README.md` / `week1.md` / `week2.md`, resolving `audit.md` C-22.)*

---

### Feature 3 — Complaint Management (`FR-03`)
*Raise complaints, auto-suggest routing, assign to staff, and track resolution.*

- **US-03.1 (`Must`) — Resident Raises Complaint:** *As a `RESIDENT`*, I want to submit a complaint with title, description, and location zone so maintenance issues are formally tracked.
  - **AC:** `resident_id` and `community_id` are derived strictly from the authenticated JWT; optional `flatId` is accepted only if it belongs to the resident's active flats in the same community (`404` otherwise), defaulting to the primary flat.
  - **AC:** Input is validated (`title` required, max 120 chars; `description` optional/recommended, max 2000 chars; payload max 10 KB — all **`[PROPOSED]`**).
  - **AC:** Complaint is saved with initial status `OPEN` and an optional ML category/urgency suggestion (or `GENERAL` / `MEDIUM` rule fallback if ML is unavailable/times out).
- **US-03.2 (`Must`) — Resident Views Own Complaints:** *As a `RESIDENT`*, I want to track status and updates on complaints from my flat so I know when issues will be fixed.
  - **AC:** `RESIDENT` sees only complaints belonging to their own active `flat_id`s within their `community_id`. Accessing another flat's ticket returns `404 Not Found` (identical to a nonexistent ID).
- **US-03.3 (`Must`) — Admin Triages, Assigns & Overrides Complaints:** *As an `ADMIN`*, I want to filter complaints by status/category/urgency, override ML suggestions, and assign them to a `STAFF` user so issues reach the right team.
  - **AC:** Admin can update `category`, `urgency`, and `assigned_staff_id` (must be an active `STAFF` user).
  - **AC:** Overriding an ML prediction stores `{ticket_id, predicted_category, predicted_urgency, confidence, final_category, final_urgency, overridden_by, overridden_at}` in an audit log for future evaluation.
- **US-03.4 (`Must`) — Staff Updates Assigned Complaint Progress:** *As a `STAFF` member*, I want to view complaints assigned to me and update status with resolution notes so admins and residents see real progress.
  - **AC:** `STAFF` can view and update **only** complaints assigned to them; accessing unassigned or other staff's tickets returns `403`.
  - **AC:** Accessing another flat's complaint returns **`404 Not Found`** (identical to a nonexistent ID) to avoid leaking which complaint IDs exist.
  - **AC:** Multi-flat residents can select which of their own active flats a complaint belongs to; passing an unassigned/foreign `flatId` returns `404`.
  - **AC:** Status follows valid transitions (`OPEN` → `IN_PROGRESS` → `RESOLVED` → `CLOSED`, plus `RESOLVED` → `IN_PROGRESS`); invalid transitions return `409 Conflict`. Same-status updates are allowed for category/notes edits.
  - **AC:** Updates require matching optimistic-lock `version` (`409 Conflict` on stale version); omitting/null `resolutionNotes` preserves existing notes; blank text is rejected (`400`); resetting a categorised complaint back to `UNCATEGORISED` is rejected (`400`).
- **US-03.5 (`Should`) — Complaint Image Attachments:** *As a `RESIDENT`*, I want to attach a photo when filing a complaint so technicians can diagnose faster.
  - **AC:** Restricted to allowed MIME types (`image/jpeg`, `image/png`, `image/webp`), max file size **`[PROPOSED: 5 MB]`**, sanitized filenames, stored outside web root, and authorized download checks matching ticket ownership.

---

### Feature 4 — Maintenance Management (`FR-04`)
*Generate monthly maintenance bills, track pending payments, payment history, and receipts.*

- **US-04.1 (`Must`) — Admin Generates Monthly Maintenance Bills:** *As an `ADMIN`*, I want to generate monthly maintenance bills for flats (amount, billing period, due date, line-item breakdown) so dues are tracked consistently.
  - **AC:** Unique constraint on `(flat_id, billing_month)` prevents duplicate monthly bills (`409 Conflict`).
  - **AC:** Amounts use decimal currency storage (`DECIMAL(12,2)`), never floating-point types; negative or zero amounts rejected (`400`).
- **US-04.2 (`Must`) — Resident Views Own Bills & Receipts:** *As a `RESIDENT`*, I want to view my flat's pending dues, payment history, and downloadable receipt summary so I know what I owe and what I have paid.
  - **AC:** `RESIDENT` sees **only** bills and payments for their own `flat_id`; requesting another flat's bill/receipt returns `403`.
- **US-04.3 (`Must`) — Admin Records Offline Payment & Issues Receipt:** *As an `ADMIN`*, I want to record a verified manual payment (UPI/bank/cheque/cash reference) against a bill so the ledger stays accurate.
  - **AC:** Payment recording runs inside an atomic DB transaction, validates against overpayment (unless advance credit is explicitly implemented), updates bill status (`PENDING` → `PARTIAL` / `PAID`), and generates a unique receipt number.
  - **AC:** Duplicate payment reference for the same bill returns `409 Conflict` (idempotency).
  - **AC:** `RESIDENT`, `GUARD`, and `STAFF` receive `403` on payment-recording endpoints.
- **US-04.4 (`Later`) — Online Payment Gateway Integration:** *As a `RESIDENT`*, I want to pay maintenance dues online directly in the app and receive an automatic receipt.
  - **AC:** Requires verified third-party gateway, signed webhook validation, idempotent reconciliation, and PCI-compliant handling (no raw card data stored).

---

### Feature 5 — Amenity Booking (`FR-05`)
*Reserve shared facilities (clubhouse, gym, badminton court, swimming pool, community hall).*

- **US-05.1 (`Must`) — Admin Configures Amenities & Slot Rules:** *As an `ADMIN`*, I want to create and manage amenities, operating hours, slot duration, capacity, and maintenance closures so residents see accurate availability.
  - **AC:** Non-`ADMIN` users cannot create, modify, or disable amenities (`403`).
- **US-05.2 (`Must`) — Resident Requests / Books Available Slot:** *As a `RESIDENT`*, I want to view availability and book an open amenity slot without double-booking conflicts.
  - **AC:** Database composite unique constraint prevents two active confirmed bookings for the same `(amenity_id, slot_date, slot_window)`; concurrent conflicting attempts return `409 Conflict` (never silent overwrite).
  - **AC:** Past dates/slots and disabled amenities are rejected (`400` / `409`).
- **US-05.3 (`Must`) — View & Cancel Own Bookings:** *As a `RESIDENT`*, I want to view and cancel my flat's upcoming bookings so unused slots become available to others.
  - **AC:** `RESIDENT` can view/cancel **only** their own flat's bookings; `ADMIN` can view/cancel any booking with an audit reason.
- **US-05.4 (`Should`) — Approval Workflow for High-Demand Facilities:** *As an `ADMIN`*, I want selected amenities (e.g., community hall) to require admin approval before confirmation.
  - **AC:** Booking starts as `PENDING_APPROVAL` and blocks/reserves upon approval while respecting conflict checks.

---

### Feature 6 — Announcements (`FR-06`)
*Publish community notices, meeting updates, and emergency announcements.*

- **US-06.1 (`Must`) — Admin / Committee Publishes Announcements:** *As an `ADMIN` (or authorized `COMMITTEE` member)*, I want to create, edit, schedule, or archive announcements with title, body, category (`GENERAL`, `MAINTENANCE`, `MEETING`, `EMERGENCY`), and optional expiry date.
  - **AC:** `RESIDENT`, `GUARD`, and `STAFF` receive `403` on create/edit/delete.
  - **AC:** Input is validated and HTML/script content is escaped/sanitized against XSS on both storage/render.
  - **AC:** Author ID and publish/update timestamps are recorded.
- **US-06.2 (`Must`) — Users View Relevant Announcements:** *As any authenticated user*, I want to view active announcements for my community, with `EMERGENCY` notices pinned at the top.
  - **AC:** List is paginated and ordered by priority (`EMERGENCY` first) then `published_at DESC`; expired announcements are hidden from default feed.
  - **AC:** Audience scope (e.g., `ALL`, `RESIDENTS_ONLY`, `STAFF_ONLY`) is enforced server-side.

---

### Feature 7 — Staff Management (`FR-07`)
*Manage security guards, housekeeping, electricians, plumbers, attendance, and responsibilities.*

- **US-07.1 (`Must`) — Admin Manages Staff Directory:** *As an `ADMIN`*, I want to create, update, and deactivate staff profiles (role type, shift, specialty, assigned account) so I can assign complaints and gate duties.
  - **AC:** Only `ADMIN` can modify staff records (`403` otherwise); linked user account role must be `GUARD` or `STAFF`.
  - **AC:** Staff contact PII (e.g., phone) is **not** exposed to `RESIDENT` users.
- **US-07.2 (`Should`) — Staff Attendance Tracking:** *As an `ADMIN` or `STAFF`/`GUARD`*, I want to record daily shift check-in/check-out attendance so staffing coverage is transparent.
  - **AC:** Self check-in/out records server UTC timestamp and prevents duplicate open shifts; `ADMIN` can view paginated attendance logs.
- **US-07.3 (`Later`) — Automated Shift Rostering & Payroll Export:** *As an `ADMIN`*, I want to build recurring shift rosters and export attendance summaries for payroll.

---

### Feature 8 — Parking Management (`FR-08`)
*Maintain parking slots, resident vehicles, visitor parking, and parking requests.*

- **US-08.1 (`Should`) — Admin Assigns Parking Slots & Views Vehicles:** *As an `ADMIN`*, I want to define parking slots and assign them to flats so parking allocation is unambiguous.
  - **AC:** Slot code is unique per community; one slot cannot be assigned to two active flats simultaneously (`409 Conflict`).
- **US-08.2 (`Should`) — Resident Views Slot & Registers Own Vehicle:** *As a `RESIDENT`*, I want to view my assigned parking slot and register my flat's vehicles (plate number, type).
  - **AC:** `RESIDENT` sees/edits only their own flat's vehicles; duplicate plate validation warns/rejects (`409`).
  - **AC:** `GUARD` can look up a vehicle plate to verify the associated flat number and authorized status without seeing owner financial/personal data.
- **US-08.3 (`Later`) — Visitor Parking & Change Requests:** *As a `RESIDENT`*, I want to request an extra or visitor parking slot and track approval.

---

### Feature 9 — Finance Management (`FR-09`)
*Track maintenance collections, income, expenses, vendor payments, and financial reports.*

- **US-09.1 (`Should`) — Admin Records Community Income & Expenses:** *As an `ADMIN`*, I want to record non-bill income and operational expenses (category, amount, date, vendor name, notes) so society finances are transparent.
  - **AC:** Monetary fields use `DECIMAL(12,2)`; all mutations create an immutable audit log entry; only `ADMIN` can create/edit/void entries (voiding keeps history rather than hard-deleting).
- **US-09.2 (`Should`) — Committee Views Financial Summary Reports:** *As a `COMMITTEE` member (or `ADMIN`)*, I want to view monthly maintenance collection totals, pending dues totals, income vs. expense summaries, and overdue counts without individual resident PII leaks in aggregate views.
  - **AC:** `RESIDENT`, `GUARD`, and `STAFF` receive `403` on financial management reports.
  - **AC:** Totals are computed accurately from persisted bills, payments, and ledger entries (tested against known fixtures).
- **US-09.3 (`Later`) — Vendor Payment Workflows & CSV/PDF Ledger Exports:** *As a `COMMITTEE` member*, I want to approve vendor invoices and export audited monthly statements.

---

### Feature 10 — Document Management (`FR-10`)
*Store and share apartment rules, meeting minutes, notices, and community documents.*

- **US-10.1 (`Should`) — Admin Uploads & Categorizes Documents:** *As an `ADMIN`*, I want to upload or register community documents (bylaws, SOPs, meeting minutes) with visibility scope (`PUBLIC_RESIDENT`, `COMMITTEE_ONLY`, `STAFF_ONLY`, `ADMIN_ONLY`).
  - **AC:** File type allow-list (`application/pdf`, `image/png`, `image/jpeg`), max size **`[PROPOSED: 10 MB]`**, sanitized filename, checksum stored, and no executable uploads permitted.
- **US-10.2 (`Should`) — Role-Scoped Document Listing & Download:** *As an authenticated user*, I want to browse and download only the documents my role is permitted to access.
  - **AC:** Backend enforces visibility filter on both list and download endpoints; attempting to fetch an `ADMIN_ONLY` or `COMMITTEE_ONLY` document as `RESIDENT` returns `403`.
  - **AC:** Only `PUBLIC_RESIDENT` documents are eligible for any future RAG FAQ index (prevents cross-role PII leaks).

---

### Feature 11 — Notifications (`FR-11`)
*Notify users about visitor approvals, complaint updates, bills, bookings, and announcements.*

- **US-11.1 (`Must`) — In-App Notification Feed:** *As any authenticated user*, I want to see an unread count and list of my own notifications for key events (visitor request/decision, complaint assignment/status change, new bill/receipt, booking confirmation/cancellation, announcement) and mark them read.
  - **AC:** User sees **only** notifications where `recipient_user_id = current_user.id`; marking another user's notification read returns `403`.
  - **AC:** Notification generation does not break the primary transaction if notification dispatch fails (logged cleanly).
- **US-11.2 (`Later`) — Email, SMS & Push Channels:** *As a user*, I want opt-in email/SMS/push alerts for urgent events (visitor arrival, emergency notice, payment receipt).

---

### Feature 12 — AI-Powered Community Assistant (`FR-12`)
*Assist with complaint classification/urgency, FAQ answers, summarization, announcement drafting, and recurring issue detection — strictly human-in-the-loop.*

- **US-12.1 (`Must`) — ML Complaint Category & Urgency Suggestion (`ml/`):** *As the system*, when a resident submits a complaint, I want to request a predicted category, urgency level, and confidence score from the local Python FastAPI `scikit-learn` service so admins receive a pre-filled triage suggestion.
  - **AC:** Only allow-listed pre-creation text fields (`title`, `description`, `location_zone`) are sent to `ml/` — **never** `resident_name`, `email`, `phone`, `flat_number`, or post-creation columns (`assigned_staff`, `resolution_notes`).
  - **AC:** Request between `backend/` and `ml/` uses internal network routing + `X-Internal-Token` header from `.env`.
  - **AC:** Timeout (**`[PROPOSED: 1.5 s]`**) or `ml/` unavailability triggers graceful fallback to deterministic keyword/default rules (`routing_mode = RULE_FALLBACK`) without failing complaint creation.
  - **AC:** Low-confidence predictions (**threshold `[PROPOSED: TBD on validation set]`**) are flagged `LOW_CONF_REVIEW` for manual admin triage. Humans always retain final override control.
- **US-12.2 (`Should`) — Grounded Community Policy FAQ Assistant:** *As a `RESIDENT`*, I want to ask questions about approved community rules/amenities and receive answers cited strictly from `PUBLIC_RESIDENT` documents, or a safe refusal when out of scope.
  - **AC:** Retrieval index contains **only** `visibility = 'PUBLIC_RESIDENT'` documents — never private flat, visitor, bill, or complaint rows.
  - **AC:** Answers include source document citation; low-similarity queries return an abstention directing the user to the estate office.
  - **AC:** Prompt-injection attempts asking for other residents' data return zero private records.
- **US-12.3 (`Later`) — Complaint Summarization, Announcement Drafting & Recurring Issue Detection:** *As an `ADMIN`*, I want optional LLM-assisted summaries of long complaints, draft announcements, and trend alerts for repeated maintenance issues.
  - **AC:** Outputs require explicit human review/edit before publishing; external LLM calls require documented opt-in consent, strict PII redaction verified by tests, and configurable cost caps.

---

## 4. Non-Functional Requirements (All Targets `[PROPOSED]`)

### 4.1 Security
- **Authentication:** Stateless signed JWT (proposed: **15 min access + 7 day refresh token** with server-side revocation table, **`[PROPOSED]`**). Secret key >= 256-bit loaded from `.env`; never committed.
- **Passwords:** Hashed with BCrypt (cost >= 10, **`[PROPOSED]`**) or Argon2; minimum length >= 10 characters; login rate limiting (**`[PROPOSED: 10 req/min per IP/account]`**).
- **Authorization:** Default-deny Spring Security filter chain; role **and** resource-ownership checks on every endpoint (including `GET` lists, `GET /{id}`, updates, deletes, and file downloads). Server derives user/flat identity from JWT.
- **Input Validation & Injection Defense:** Jakarta Bean Validation (`@Valid`) on all request DTOs; parameterized JPA/SQL queries only; output encoding / XSS sanitization on user text; strict CORS origin allow-list (never `*` in staging/prod).
- **Service-to-Service Security:** `ml/` service not publicly exposed; requires shared `X-Internal-Token` from `.env`.
- **Secrets & Supply Chain:** `.env` gitignored; `.env.example` kept current with placeholders only; weak demo accounts restricted strictly to local `dev` profile (never seeded in staging/prod); automated secret scanning recommended in CI.
- **Auditability:** Record immutable audit entries for auth failures (no passwords logged), role changes, complaint overrides, visitor decisions, payments, and financial ledger edits, linked by `X-Correlation-ID`.

### 4.2 Privacy
- **Data Minimization & Isolation:** `community_id` column on core tables for strict tenant boundary; `RESIDENT` sees only own `flat_id`; `GUARD` sees only gate fields; `STAFF` sees only assigned tickets; `COMMITTEE` sees aggregate finance/governance views.
- **Synthetic Data Only in Dev/Git:** No real resident names, phone numbers, emails, IDs, or payment details committed to Git or used during prototype development/testing.
- **External AI Boundary:** MVP ML runs **locally** inside `ml/` (`scikit-learn`). No resident text is sent to any third-party LLM API without explicit approval, consent notice, field allow-list, and tested PII scrubbing.
- **Log Redaction:** Structured logs must redact `Authorization` headers, passwords, JWTs, phone numbers, emails, and raw complaint bodies by default.
- **Retention & Deletion (`[PROPOSED]`):** Expired visitor pre-approvals purged/archived after 30 days; gate logs retained 180 days (or per local society policy); departed resident accounts deactivated with personal contact fields anonymized after legal/accounting retention period.

### 4.3 Performance (`[PROPOSED]`)
- **Core REST APIs (non-ML):** p95 <= 300 ms, p99 <= 600 ms under nominal prototype load (e.g., 20 concurrent users on local/staging hardware).
- **Complaint Creation with Local ML Call:** p95 <= 600 ms (ML inference timeout capped at 1.5 s; fallback completes in <= 50 ms after timeout/open circuit).
- **ML Inference Endpoint (`ml/`):** p95 <= 50 ms for `TF-IDF + LogisticRegression` on CPU.
- **Pagination:** All list endpoints enforce server-side pagination (default `pageSize = 20`, max `pageSize = 100`).
- **Frontend Load:** Production bundle initial load <= 3 s on simulated 4G connection (measured via Lighthouse/DevTools once built).

### 4.4 Availability & Reliability (`[PROPOSED]`)
- **Target Uptime (demo/staging):** >= 99.0% during active review/UAT windows (best-effort single-VM hosting).
- **Graceful Degradation:** Stopping or timing out `ml/` must **never** prevent residents from submitting complaints, viewing bills, approving visitors, or booking amenities.
- **Transactional Integrity:** Amenity slot reservations, bill generation, and payment recording use DB-level unique constraints and `@Transactional` rollback so partial or duplicate records cannot occur.
- **Health Checks & Recovery:** `GET /api/v1/health` (`backend/`) and `GET /health` (`ml/`) exposed for container orchestration; documented MySQL backup/restore check before UAT (**`[PROPOSED: RPO <= 24h, RTO <= 1h]`**).

### 4.5 Mobile Use & Usability (`[PROPOSED]`)
- **Responsive Design:** Primary workflows (`RESIDENT` complaints/visitors/bills, `GUARD` gate check-in/out, `STAFF` task queue) must be usable without horizontal scrolling at **360 px** (phone) through **1440 px** (desktop) viewports.
- **Touch Targets & Clarity:** Interactive buttons/controls >= 44×44 px on mobile views for guard/staff workflows; status badges use clear text labels alongside color (not color alone).
- **Accessibility:** Basic WCAG 2.1 AA goal for MVP forms (labels linked to inputs, keyboard navigation, readable contrast, clear validation error text next to fields).
- **Browsers:** Latest stable Chrome, Edge, Firefox, and mobile Safari/Chrome.

---

## 5. Success Metrics (ALL Targets `[PROPOSED]`)

> **Measurement rule:** No metric below has been measured yet. Each must be recorded from actual reproducible runs (committed test reports, load-test logs, or experiment CSVs with dataset hash + seed) before reporting any value as achieved.

| Metric | Category | Target `[PROPOSED]` | How It Will Be Measured |
| --- | --- | --- | --- |
| **Complaint Classifier Macro-F1** | ML Quality | `>= 0.78` on held-out test set (must beat regex keyword floor) | Stratified 70/15/15 (group-aware by synthetic `resident_id` + deduplicated) split using `ml/` evaluation script with fixed seed and logged SHA-256 dataset hash; report Macro-F1, Weighted-F1, and confusion matrix. |
| **Per-Class Recall (Complaint Categories)** | ML Fairness / Safety | `>= 0.70` for every class (and `>= 0.85` for `HIGH` urgency once defined) | Per-class classification report on the **same locked held-out test set**; inspect minority classes (`AMENITIES`, `LIFT_ELEVATOR`, etc.) and code-mixed slice separately so strong majority classes cannot mask failures. |
| **Human Override Rate** | ML Usefulness | `<= 25%` of auto-suggested tickets (monitor drift) | Ratio of `ai_audit_logs` rows where `final_category != predicted_category` (or urgency changed) divided by total ML-suggested complaints during UAT/demo. |
| **Core API Response Time (p95 / p99)** | Performance | `p95 <= 300 ms`, `p99 <= 600 ms` (non-ML endpoints) | Load test (e.g., k6 or JMeter, 20 virtual users, 2 min steady state) against local/staging stack with seeded dataset; record environment specs alongside results. |
| **Complaint Create + ML Timeout Fallback Time** | Resilience / Perf | `p95 <= 600 ms` healthy; fallback completes `<= 1.5 s` + `<= 50 ms` when `ml/` down | Automated integration test stopping/delaying `ml/` and measuring HTTP response time + verifying `RULE_FALLBACK` persisted in MySQL. |
| **Complaint Resolution Time (Median & SLA %)** | Product / Ops | Track baseline first; aim for `>= 80%` resolved within tier SLA (`HIGH` 4h, `MEDIUM` 24h, `LOW` 72h) | Timestamp delta `resolved_at - created_at` grouped by urgency tier in SQL report / dashboard over UAT/pilot tickets (using real test timestamps, never synthetic fake claims). |
| **RBAC & Ownership Test Pass Rate** | Security | `100%` of defined negative & positive auth test cases pass | Automated JUnit/MockMvc test suite verifying each of the 5 roles against allowed, forbidden-role (`403`), cross-flat (`403`), and unauthenticated (`401`) cases. |
| **Booking Conflict Prevention** | Reliability | `0` duplicate active bookings under concurrent requests | Automated concurrency test firing simultaneous `POST` requests for identical `(amenity_id, slot_date, slot_window)` against real MySQL 8. |
| **Automated Test Coverage & Build** | Engineering | CI green on 100% of PRs; target `>= 70%` line coverage on `backend/` services & `ml/` core logic | GitHub Actions workflow running Maven tests (JaCoCo), Vitest/typecheck/build, and pytest (`pytest-cov`). |
| **RAG FAQ Faithfulness & Zero-Leak Rate** *(if `Should` built)* | AI Safety | `>= 0.85` cited-answer correctness on sample Q&A; `0` private-record leaks | Manual + scripted evaluation on approved `PUBLIC_RESIDENT` FAQ set plus adversarial prompt-injection test cases. |

---

## 6. Constraints & Out of Scope

### Constraints
1. **Team & Schedule:** 4-person student team delivering a 12-week capstone prototype with limited weekly hours; repo is currently at Week 1 (no application code yet).
2. **Privacy & Data Availability:** Real resident/visitor/payment data cannot be collected or committed; development and ML evaluation rely on **synthetic/sample data** only (which limits generalization to real societies — must be disclosed in model evaluation).
3. **Technology Stack:** Must stay within `AGENTS.md` stack (React + Vite + TypeScript + Tailwind; Java 21 + Spring Boot modular monolith; MySQL 8 + Flyway; Python FastAPI + `scikit-learn` in `ml/`).
4. **Local Tooling:** Docker is currently not installed on the local development machine used to initialize this repo (CI or teammate machines with Docker can run `docker-compose.yml` MySQL 8; local tests need H2 compatibility mode or local MySQL install).
5. **External Cost & API Limits:** Prototype targets free/low-cost local or single-VM hosting; no paid LLM APIs, managed vector DBs, or Redis clusters required for MVP.
6. **Human Accountability:** AI/ML suggestions are **advisory only**; the platform never autonomously makes security, financial, or safety-critical decisions.

### Out of Scope (Explicitly Excluded from 12-Week MVP)
- Native Android / iOS mobile applications (responsive web only).
- Live online payment gateway processing, PCI compliance, and bank reconciliation.
- Physical access-control hardware, smart gates, RFID/ANPR cameras, and IoT sensors.
- Emergency services integration (fire/medical/police dispatch).
- Formal accounting/GST/tax filing, legal compliance certification, or payroll processing.
- Full multi-society SaaS billing/onboarding portal (MVP seeds a single community while keeping `community_id` column ready).
- Fine-tuned transformer/LLM training (e.g., DistilBERT), managed cloud vector databases (Pinecone), Kafka/Kubernetes microservices, and Redis token-counter middleware — deferred unless future measured evidence justifies them.
- Full English + Telugu translated UI (code-mixed ticket text may be included as an **evaluation slice** for `ml/`, not promised as full UI localization).
- Real SMS/WhatsApp/push notification gateways (MVP uses in-app notifications only).
- QR-code / OTP visitor passes (`Later`, see `US-02.4`).

---

## 7. Open Decisions for Team Sign-Off

1. **Category enum:** Confirm whether the 6th complaint class is `LIFT_ELEVATOR` (with `BILLING_ADMIN` handled separately) or `BILLING_ADMIN`, or expand to 7 classes before labeling the synthetic dataset.
2. **Urgency enum:** Confirm 3 tiers (`LOW`, `MEDIUM`, `HIGH`) vs. adding `CRITICAL` as a 4th tier.
3. **Dataset scope:** Lock synthetic dataset size, annotation guidelines, and split script inside `ml/data/` (zero real PII) before recording Week 3 baseline metrics.
4. **Error response schema & API paths:** Finalize in a concise `docs/api-contract.md` before coding features.
